import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { config } from '../config/env.js';
import { s3Storage } from '../core/storage/s3.client.js';
import { catalogRepository } from '../modules/catalog/catalog.repository.js';
import { catalogService } from '../modules/catalog/catalog.service.js';
import type { ContentRecord } from '../modules/catalog/catalog.types.js';

const POLL_INTERVAL_MS = 3_000;
const UPLOAD_INTERVAL_MS = 1_000;
const RETRY_SPAWN_DELAY_MS = 2_500;
const RTMP_BASE_URL = (process.env.RTMP_INGEST_BASE_URL || 'rtmp://127.0.0.1:1935/live').replace(
  /\/+$/,
  ''
);

interface FileSignature {
  size: number;
  mtimeMs: number;
}

interface ActiveIngestSession {
  key: string;
  contentId: string;
  liveSession: number;
  streamKey: string;
  sessionDir: string;
  ffmpeg: ChildProcess | null;
  uploadTimer: NodeJS.Timeout;
  respawnTimer: NodeJS.Timeout | null;
  uploadInFlight: boolean;
  stopped: boolean;
  markedLive: boolean;
  nextStartNumber: number;
  uploadedFiles: Map<string, FileSignature>;
}

const SEG_NUM_REGEX = /^seg_(\d+)\.ts$/i;

function resolveTempSessionDir(contentId: string, liveSession: number): string {
  const safeId = contentId.replace(/[^a-zA-Z0-9_-]/g, '_');
  return path.join(os.tmpdir(), 'pgastream-live', safeId, `s${liveSession}`);
}

class LiveIngestWorker {
  private pollTimer: NodeJS.Timeout | null = null;
  private pollInFlight = false;
  private readonly sessions = new Map<string, ActiveIngestSession>();

  public start(): void {
    if (this.pollTimer) return;
    this.pollTimer = setInterval(() => {
      void this.reconcileSessions();
    }, POLL_INTERVAL_MS);
    void this.reconcileSessions();
    console.log(`[LiveIngest] Started (poll=${POLL_INTERVAL_MS}ms, rtmp=${RTMP_BASE_URL})`);
  }

  public async stop(): Promise<void> {
    if (this.pollTimer) {
      clearInterval(this.pollTimer);
      this.pollTimer = null;
    }
    const keys = [...this.sessions.keys()];
    await Promise.all(keys.map((key) => this.stopSession(key)));
    console.log('[LiveIngest] Stopped');
  }

  private async reconcileSessions(): Promise<void> {
    if (this.pollInFlight) return;
    this.pollInFlight = true;

    try {
      const activeDocs = await catalogRepository.listActiveLiveStreams();
      const activeKeys = new Set<string>();

      for (const doc of activeDocs) {
        if (!doc.streamKey || doc.liveSession < 1) continue;
        const key = `${doc.id}:s${doc.liveSession}`;
        activeKeys.add(key);

        const existing = this.sessions.get(key);
        if (existing && existing.streamKey !== doc.streamKey) {
          // Stream key was rotated while channel was active; restart pull with the new key
          await this.stopSession(key);
          this.startSession(doc);
          continue;
        }
        if (!existing) {
          this.startSession(doc);
        }
      }

      for (const key of this.sessions.keys()) {
        if (!activeKeys.has(key)) {
          await this.stopSession(key);
        }
      }
    } catch (err: any) {
      console.warn('[LiveIngest] Reconcile warning:', err?.message || err);
    } finally {
      this.pollInFlight = false;
    }
  }

  private startSession(doc: ContentRecord): void {
    if (!doc.streamKey) return;
    const key = `${doc.id}:s${doc.liveSession}`;
    const sessionDir = resolveTempSessionDir(doc.id, doc.liveSession);

    const session: ActiveIngestSession = {
      key,
      contentId: doc.id,
      liveSession: doc.liveSession,
      streamKey: doc.streamKey,
      sessionDir,
      ffmpeg: null,
      uploadTimer: setInterval(() => {
        void this.syncSessionFiles(session);
      }, UPLOAD_INTERVAL_MS),
      respawnTimer: null,
      uploadInFlight: false,
      stopped: false,
      markedLive: doc.liveState === 'LIVE',
      nextStartNumber: 0,
      uploadedFiles: new Map(),
    };
    session.uploadTimer.unref?.();
    this.sessions.set(key, session);

    fs.promises
      .mkdir(sessionDir, { recursive: true })
      .then(() => {
        if (!session.stopped) {
          this.spawnPullProcess(session);
        }
      })
      .catch((err) => {
        console.warn(`[LiveIngest] Could not create temp dir for ${key}:`, err?.message || err);
      });
  }

  private spawnPullProcess(session: ActiveIngestSession): void {
    if (session.stopped) return;

    const rtmpUrl = `${RTMP_BASE_URL}/${session.streamKey}`;
    const args = [
      '-hide_banner',
      '-loglevel',
      'error',
      '-i',
      rtmpUrl,
      '-c:v',
      'libx264',
      '-preset',
      'veryfast',
      '-tune',
      'zerolatency',
      '-g',
      '60',
      '-keyint_min',
      '60',
      '-sc_threshold',
      '0',
      '-c:a',
      'aac',
      '-ar',
      '48000',
      '-b:a',
      '128k',
      '-f',
      'hls',
      '-hls_time',
      '2',
      '-hls_list_size',
      '6',
      '-hls_flags',
      'delete_segments+independent_segments+temp_file',
      '-start_number',
      String(session.nextStartNumber),
      '-hls_segment_filename',
      'seg_%05d.ts',
      'master.m3u8',
    ];

    const proc = spawn(config.streaming.ffmpegPath, args, {
      cwd: session.sessionDir,
      stdio: ['ignore', 'ignore', 'pipe'],
    });
    session.ffmpeg = proc;

    let stderrBuf = '';
    proc.stderr?.on('data', (chunk: Buffer) => {
      stderrBuf += chunk.toString('utf-8');
      if (stderrBuf.length > 2000) stderrBuf = stderrBuf.slice(-2000);
    });

    proc.on('error', (err) => {
      console.warn(`[LiveIngest] FFmpeg spawn error (${session.key}):`, err.message);
    });

    proc.on('close', () => {
      session.ffmpeg = null;
      if (session.stopped) return;

      // Avoid spamming logs while waiting for OBS/camera to start pushing RTMP
      if (stderrBuf.trim() && !/connection refused|404|not found|end of file/i.test(stderrBuf)) {
        console.warn(`[LiveIngest] FFmpeg exited (${session.key}): ${stderrBuf.trim()}`);
      }

      session.respawnTimer = setTimeout(() => {
        session.respawnTimer = null;
        this.spawnPullProcess(session);
      }, RETRY_SPAWN_DELAY_MS);
      session.respawnTimer.unref?.();
    });
  }

  private async syncSessionFiles(session: ActiveIngestSession): Promise<void> {
    if (session.stopped || session.uploadInFlight) return;
    session.uploadInFlight = true;

    try {
      const entries = await fs.promises.readdir(session.sessionDir).catch(() => [] as string[]);
      if (entries.length === 0) return;

      const s3Prefix = `live/${session.contentId}/s${session.liveSession}`;
      const segments = entries
        .filter((name) => /\.(?:ts|m4s)$/i.test(name) && !name.endsWith('.tmp'))
        .sort();

      // Upload segments FIRST so master.m3u8 never references an unuploaded chunk
      for (const fileName of segments) {
        if (session.stopped) return;
        const fullPath = path.join(session.sessionDir, fileName);
        const stat = await fs.promises.stat(fullPath).catch(() => null);
        if (!stat || stat.size <= 0) continue;

        const prev = session.uploadedFiles.get(fileName);
        if (prev && prev.size === stat.size && prev.mtimeMs === stat.mtimeMs) continue;

        const data = await fs.promises.readFile(fullPath).catch(() => null);
        if (!data || data.length <= 0) continue;

        await s3Storage.putObjectBuffer(
          `${s3Prefix}/${fileName}`,
          data,
          fileName.endsWith('.m4s') ? 'video/iso.segment' : 'video/MP2T',
          'public, max-age=300'
        );
        session.uploadedFiles.set(fileName, { size: stat.size, mtimeMs: stat.mtimeMs });

        const numMatch = SEG_NUM_REGEX.exec(fileName);
        if (numMatch) {
          const nextNum = Number(numMatch[1]) + 1;
          if (nextNum > session.nextStartNumber) {
            session.nextStartNumber = nextNum;
          }
        }
      }

      // Upload master.m3u8 AFTER segments
      if (entries.includes('master.m3u8') && !session.stopped) {
        const manifestPath = path.join(session.sessionDir, 'master.m3u8');
        const stat = await fs.promises.stat(manifestPath).catch(() => null);
        if (stat && stat.size > 0) {
          const prev = session.uploadedFiles.get('master.m3u8');
          if (!prev || prev.size !== stat.size || prev.mtimeMs !== stat.mtimeMs) {
            const manifest = await fs.promises.readFile(manifestPath).catch(() => null);
            if (manifest && manifest.length > 0) {
              await s3Storage.putObjectBuffer(
                `${s3Prefix}/master.m3u8`,
                manifest,
                'application/vnd.apple.mpegurl',
                'no-store, max-age=0'
              );
              session.uploadedFiles.set('master.m3u8', {
                size: stat.size,
                mtimeMs: stat.mtimeMs,
              });
            }
          }

          if (!session.markedLive) {
            const res = await catalogService.markLiveIngestReady(
              session.contentId,
              session.liveSession
            );
            if (res.transitioned || res.item.liveState === 'LIVE') {
              session.markedLive = true;
              console.log(`[LiveIngest] Channel ON AIR: ${session.key}`);
            }
          }
        }
      }
    } catch (err: any) {
      console.warn(`[LiveIngest] Upload warning (${session.key}):`, err?.message || err);
    } finally {
      session.uploadInFlight = false;
    }
  }

  private async stopSession(key: string): Promise<void> {
    const session = this.sessions.get(key);
    if (!session) return;
    this.sessions.delete(key);
    session.stopped = true;
    clearInterval(session.uploadTimer);
    if (session.respawnTimer) {
      clearTimeout(session.respawnTimer);
      session.respawnTimer = null;
    }
    if (session.ffmpeg) {
      try {
        session.ffmpeg.kill('SIGKILL');
      } catch {
        // Already exited
      }
      session.ffmpeg = null;
    }
    await fs.promises.rm(session.sessionDir, { recursive: true, force: true }).catch(() => undefined);
    console.log(`[LiveIngest] Cleaned session ${key}`);
  }
}

export const liveIngestWorker = new LiveIngestWorker();
