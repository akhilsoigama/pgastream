import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { Consumer } from 'kafkajs';
import { config } from '../config/env.js';
import { dbClient } from '../core/database/db.client.js';
import { kafkaClient } from '../core/kafka/kafka.client.js';
import { s3Storage } from '../core/storage/s3.client.js';
import { catalogFilterService } from '../modules/catalog/catalog-filter.service.js';
import { catalogRepository } from '../modules/catalog/catalog.repository.js';
import type { CatalogEventPayload, ContentRecord } from '../modules/catalog/catalog.types.js';
import { validateRelativeM3u8 } from '../modules/catalog/m3u8-validator.js';

export const TRANSCODE_MAX_RETRIES = 2; // 1 initial + 2 retries = 3 total automatic runs
const LEASE_DURATION_MS = 120_000; // 2 minutes
const HEARTBEAT_INTERVAL_MS = 30_000; // 30s lease renewal

function parseHmsToSeconds(hms: string): number {
  const parts = hms.split(':').map(Number);
  if (parts.length !== 3 || parts.some((n) => Number.isNaN(n))) return 0;
  return parts[0] * 3600 + parts[1] * 60 + parts[2];
}

async function listLocalFilesRecursive(dir: string): Promise<string[]> {
  const results: string[] = [];
  const entries = await fs.promises.readdir(dir, { withFileTypes: true });
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...(await listLocalFilesRecursive(full)));
    } else if (entry.isFile()) {
      results.push(full);
    }
  }
  return results;
}

class TranscoderWorker {
  private readonly workerId = `transcoder-${os.hostname()}-${process.pid}-${crypto.randomBytes(2).toString('hex')}`;
  private consumer: Consumer | null = null;

  public async start(): Promise<void> {
    if (this.consumer) return;
    await kafkaClient.ensureKafkaTopics();

    const consumer = kafkaClient.createConsumer('transcoder-workers');
    await consumer.connect();
    await consumer.subscribe({ topic: 'catalog.video.uploaded', fromBeginning: false });

    await consumer.run({
      autoCommit: false,
      eachMessage: async ({ topic, partition, message }) => {
        const nextOffset = String(Number(message.offset) + 1);
        const raw = message.value?.toString('utf-8');
        if (!raw) {
          await consumer.commitOffsets([{ topic, partition, offset: nextOffset }]);
          return;
        }

        let event: CatalogEventPayload;
        try {
          event = JSON.parse(raw) as CatalogEventPayload;
        } catch {
          console.error('[Transcoder] Dropping malformed JSON message at offset', message.offset);
          await consumer.commitOffsets([{ topic, partition, offset: nextOffset }]);
          return;
        }

        if (event.type !== 'movie' || (event.eventType !== 'VIDEO_UPLOADED' && event.eventType !== 'VIDEO_RETRY')) {
          await consumer.commitOffsets([{ topic, partition, offset: nextOffset }]);
          return;
        }

        await this.processJob(event);
        await consumer.commitOffsets([{ topic, partition, offset: nextOffset }]);
      },
    });

    this.consumer = consumer;
    console.log(`[Transcoder] Started (workerId=${this.workerId})`);
  }

  public async stop(): Promise<void> {
    if (this.consumer) {
      await this.consumer.disconnect().catch(() => undefined);
      this.consumer = null;
    }
    console.log('[Transcoder] Stopped');
  }

  private async processJob(event: CatalogEventPayload): Promise<void> {
    const claimed = await catalogRepository.conditionalUpdate(
      {
        id: event.contentId,
        type: 'movie',
        status: 'PROCESSING',
        uploadVersion: event.uploadVersion,
        transcodeAttempt: event.transcodeAttempt,
      },
      {
        $set: {
          status: 'TRANSCODING',
          workerId: this.workerId,
          workerLeaseUntil: new Date(Date.now() + LEASE_DURATION_MS),
        },
      }
    );

    if (!claimed || !claimed.rawObjectKey) {
      // Idempotent skip: already claimed by another worker, finished, or stale retry event
      return;
    }

    const workDir = path.join(
      os.tmpdir(),
      'pgastream-transcode',
      `${claimed.id}-v${claimed.uploadVersion}-a${claimed.transcodeAttempt}`
    );
    const inputPath = path.join(workDir, 'input' + path.extname(claimed.rawObjectKey));
    const hlsDir = path.join(workDir, 'hls');
    const variantDir = path.join(hlsDir, '720p');

    let leaseLost = false;
    let activeFfmpeg: ReturnType<typeof spawn> | null = null;

    // Fenced heartbeat: must match workerId + uploadVersion + transcodeAttempt
    const heartbeatTimer = setInterval(() => {
      catalogRepository
        .conditionalUpdate(
          {
            id: claimed.id,
            status: 'TRANSCODING',
            workerId: this.workerId,
            uploadVersion: claimed.uploadVersion,
            transcodeAttempt: claimed.transcodeAttempt,
          },
          {
            $set: { workerLeaseUntil: new Date(Date.now() + LEASE_DURATION_MS) },
          }
        )
        .then((renewed) => {
          if (!renewed) {
            leaseLost = true;
            activeFfmpeg?.kill('SIGKILL');
          }
        })
        .catch(() => {
          // Transient DB hiccup; next tick or sweeper handles expiry
        });
    }, HEARTBEAT_INTERVAL_MS);
    heartbeatTimer.unref?.();

    try {
      await fs.promises.mkdir(variantDir, { recursive: true });
      await catalogFilterService.setJobProgress(claimed.id, {
        stage: 'DOWNLOADING',
        percent: 5,
        uploadVersion: claimed.uploadVersion,
        transcodeAttempt: claimed.transcodeAttempt,
        updatedAt: new Date().toISOString(),
      });

      await s3Storage.downloadObjectToFile(claimed.rawObjectKey, inputPath);
      if (leaseLost) return;

      await this.runFfmpegHls(inputPath, variantDir, claimed, (proc) => {
        activeFfmpeg = proc;
      });
      activeFfmpeg = null;
      if (leaseLost) return;

      // Strictly relative master playlist (works across Safari, hls.js, CDNs)
      const masterContent = [
        '#EXTM3U',
        '#EXT-X-VERSION:3',
        '#EXT-X-STREAM-INF:BANDWIDTH=2800000,RESOLUTION=1280x720',
        '720p/index.m3u8',
        '',
      ].join('\n');
      const masterPath = path.join(hlsDir, 'master.m3u8');
      await fs.promises.writeFile(masterPath, masterContent, 'utf-8');

      // Validate EVERY generated .m3u8 file before uploading/marking READY
      const localFiles = await listLocalFilesRecursive(hlsDir);
      for (const filePath of localFiles) {
        if (filePath.endsWith('.m3u8')) {
          const text = await fs.promises.readFile(filePath, 'utf-8');
          const validation = validateRelativeM3u8(text);
          if (!validation.valid) {
            throw new Error(
              `Manifest validation failed for ${path.basename(filePath)}: ${validation.errors.join('; ')}`
            );
          }
        }
      }

      if (leaseLost) return;

      await catalogFilterService.setJobProgress(claimed.id, {
        stage: 'UPLOADING_HLS',
        percent: 90,
        uploadVersion: claimed.uploadVersion,
        transcodeAttempt: claimed.transcodeAttempt,
        updatedAt: new Date().toISOString(),
      });

      const prefix = `hls/${claimed.id}/v${claimed.uploadVersion}-a${claimed.transcodeAttempt}`;
      for (const filePath of localFiles) {
        if (leaseLost) return;
        const relPosix = path.relative(hlsDir, filePath).split(path.sep).join('/');
        const objectKey = `${prefix}/${relPosix}`;
        const body = await fs.promises.readFile(filePath);
        const isManifest = relPosix.endsWith('.m3u8');
        await s3Storage.putObjectBuffer(
          objectKey,
          body,
          isManifest ? 'application/vnd.apple.mpegurl' : 'video/mp2t',
          isManifest ? 'public, max-age=60' : 'public, max-age=31536000, immutable'
        );
      }

      if (leaseLost) return;

      const hlsManifestKey = `${prefix}/master.m3u8`;
      const readyResult = await catalogRepository.mutateWithOutbox(
        {
          id: claimed.id,
          status: 'TRANSCODING',
          workerId: this.workerId,
          uploadVersion: claimed.uploadVersion,
          transcodeAttempt: claimed.transcodeAttempt,
        },
        {
          $set: {
            status: 'READY',
            hlsManifestKey,
            workerId: null,
            workerLeaseUntil: null,
            errorReason: null,
          },
        },
        {
          topic: 'catalog.video.ready',
          eventType: 'VIDEO_READY',
        }
      );

      if (readyResult.matched) {
        await catalogFilterService.setJobProgress(claimed.id, {
          stage: 'READY',
          percent: 100,
          uploadVersion: claimed.uploadVersion,
          transcodeAttempt: claimed.transcodeAttempt,
          updatedAt: new Date().toISOString(),
        });
      }
    } catch (err: any) {
      if (leaseLost) return;
      const errorReason =
        err?.code === 'ENOENT'
          ? 'FFmpeg binary not found (install ffmpeg or set FFMPEG_PATH)'
          : err?.message || String(err);
      await this.handleFailure(claimed, errorReason);
    } finally {
      clearInterval(heartbeatTimer);
      await fs.promises.rm(workDir, { recursive: true, force: true }).catch(() => undefined);
    }
  }

  private runFfmpegHls(
    inputPath: string,
    variantDir: string,
    claimed: ContentRecord,
    onSpawn: (proc: ReturnType<typeof spawn>) => void
  ): Promise<void> {
    return new Promise((resolve, reject) => {
      const playlistPath = path.join(variantDir, 'index.m3u8');
      const segmentPattern = path.join(variantDir, 'seg_%04d.ts');

      const args = [
        '-y',
        '-i',
        inputPath,
        '-vf',
        'scale=-2:720',
        '-c:v',
        'libx264',
        '-preset',
        'veryfast',
        '-crf',
        '23',
        '-c:a',
        'aac',
        '-b:a',
        '128k',
        '-f',
        'hls',
        '-hls_time',
        '4',
        '-hls_playlist_type',
        'vod',
        '-hls_base_url',
        '',
        '-hls_segment_filename',
        segmentPattern,
        playlistPath,
      ];

      const proc = spawn(config.streaming.ffmpegPath, args, { stdio: ['ignore', 'ignore', 'pipe'] });
      onSpawn(proc);

      let durationSec = 0;
      let lastReportedAt = 0;
      let stderrTail = '';

      proc.stderr?.on('data', (chunk: Buffer) => {
        const text = chunk.toString('utf-8');
        stderrTail = (stderrTail + text).slice(-1000);

        if (!durationSec) {
          const durMatch = /Duration:\s*(\d{2}:\d{2}:\d{2}\.\d+)/.exec(text);
          if (durMatch) durationSec = parseHmsToSeconds(durMatch[1]);
        }

        const timeMatch = /time=(\d{2}:\d{2}:\d{2}\.\d+)/.exec(text);
        if (timeMatch && durationSec > 0 && Date.now() - lastReportedAt > 2_000) {
          lastReportedAt = Date.now();
          const currentSec = parseHmsToSeconds(timeMatch[1]);
          const percent = Math.min(88, Math.max(10, Math.round(10 + (currentSec / durationSec) * 78)));
          void catalogFilterService.setJobProgress(claimed.id, {
            stage: 'TRANSCODING',
            percent,
            uploadVersion: claimed.uploadVersion,
            transcodeAttempt: claimed.transcodeAttempt,
            updatedAt: new Date().toISOString(),
          });
        }
      });

      proc.on('error', reject);
      proc.on('close', (code) => {
        if (code === 0) {
          resolve();
        } else {
          reject(new Error(`FFmpeg exited with code ${code}: ${stderrTail.trim().slice(-240)}`));
        }
      });
    });
  }

  /**
   * Unified MAX_RETRIES = 2 check (check retryCount < 2 BEFORE incrementing):
   * Fail #1 (0 < 2) -> retryCount=1, transcodeAttempt+1, PROCESSING + Outbox retry
   * Fail #2 (1 < 2) -> retryCount=2, transcodeAttempt+1, PROCESSING + Outbox retry
   * Fail #3 (2 >= 2) -> FAILED (no 4th automatic run)
   */
  private async handleFailure(claimed: ContentRecord, errorReason: string): Promise<void> {
    const retried = await dbClient.withTransaction(async (session) => {
      const retryAttempt = await catalogRepository.mutateWithOutboxInSession(
        session,
        {
          id: claimed.id,
          status: 'TRANSCODING',
          workerId: this.workerId,
          uploadVersion: claimed.uploadVersion,
          transcodeAttempt: claimed.transcodeAttempt,
          retryCount: { $lt: TRANSCODE_MAX_RETRIES },
        },
        {
          $set: {
            status: 'PROCESSING',
            workerId: null,
            workerLeaseUntil: null,
            errorReason,
          },
          $inc: {
            retryCount: 1,
            transcodeAttempt: 1,
          },
        },
        {
          topic: 'catalog.video.uploaded',
          eventType: 'VIDEO_RETRY',
        }
      );

      if (retryAttempt.matched) {
        return { retried: true, doc: retryAttempt.doc };
      }

      const contents = await dbClient.getContentsCollection();
      if (!contents) return { retried: false, doc: null };

      const failedDoc = await contents.findOneAndUpdate(
        {
          id: claimed.id,
          status: 'TRANSCODING',
          workerId: this.workerId,
          uploadVersion: claimed.uploadVersion,
          transcodeAttempt: claimed.transcodeAttempt,
          retryCount: { $gte: TRANSCODE_MAX_RETRIES },
        },
        {
          $set: {
            status: 'FAILED',
            workerId: null,
            workerLeaseUntil: null,
            errorReason,
            updatedAt: new Date(),
          },
        },
        { session, returnDocument: 'after' }
      );
      return { retried: false, doc: failedDoc };
    });

    await catalogFilterService.setJobProgress(claimed.id, {
      stage: retried.retried ? 'RETRY_QUEUED' : 'FAILED',
      percent: 0,
      uploadVersion: claimed.uploadVersion,
      transcodeAttempt: retried.doc?.transcodeAttempt ?? claimed.transcodeAttempt,
      errorReason,
      updatedAt: new Date().toISOString(),
    });
  }
}

export const transcoderWorker = new TranscoderWorker();
