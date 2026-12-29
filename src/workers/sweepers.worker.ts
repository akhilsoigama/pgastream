import path from 'node:path';
import { dbClient } from '../core/database/db.client.js';
import { s3Storage } from '../core/storage/s3.client.js';
import { catalogRepository } from '../modules/catalog/catalog.repository.js';
import { catalogService } from '../modules/catalog/catalog.service.js';
import type { ContentRecord } from '../modules/catalog/catalog.types.js';
import { TRANSCODE_MAX_RETRIES } from './transcoder.worker.js';

const LEASE_SWEEP_INTERVAL_MS = 30_000; // 30s
const LIVE_SWEEP_INTERVAL_MS = 5_000; // 5s (STARTING rows only)
const CLEANUP_SWEEP_INTERVAL_MS = 60 * 60 * 1000; // 1h
const CLEANUP_AGE_GRACE_MS = 24 * 60 * 60 * 1000; // 24h

const VOD_VER_REGEX = /^v(\d+)-a(\d+)$/;
const LIVE_VER_REGEX = /^s(\d+)$/;

function manifestFolderPrefix(manifestKey: string | null): string | null {
  if (!manifestKey) return null;
  return `${path.posix.dirname(manifestKey)}/`;
}

class SweepersWorker {
  private leaseTimer: NodeJS.Timeout | null = null;
  private liveTimer: NodeJS.Timeout | null = null;
  private cleanupTimer: NodeJS.Timeout | null = null;
  private leaseInFlight = false;
  private liveInFlight = false;
  private cleanupInFlight = false;

  public start(): void {
    if (!this.leaseTimer) {
      this.leaseTimer = setInterval(() => {
        void this.sweepExpiredTranscodeLeases();
      }, LEASE_SWEEP_INTERVAL_MS);
    }
    if (!this.liveTimer) {
      this.liveTimer = setInterval(() => {
        void this.sweepStartingLiveStreams();
      }, LIVE_SWEEP_INTERVAL_MS);
    }
    if (!this.cleanupTimer) {
      this.cleanupTimer = setInterval(() => {
        void this.sweepOldObjectPrefixes();
      }, CLEANUP_SWEEP_INTERVAL_MS);
    }
    console.log('[Sweepers] Started (lease=30s, live=5s, cleanup=1h)');
  }

  public stop(): void {
    if (this.leaseTimer) clearInterval(this.leaseTimer);
    if (this.liveTimer) clearInterval(this.liveTimer);
    if (this.cleanupTimer) clearInterval(this.cleanupTimer);
    this.leaseTimer = null;
    this.liveTimer = null;
    this.cleanupTimer = null;
    console.log('[Sweepers] Stopped');
  }

  /**
   * Atomic expired-lease sweeper inside MongoDB transaction (zero dual-write, zero multi-sweeper race).
   */
  public async sweepExpiredTranscodeLeases(): Promise<number> {
    if (this.leaseInFlight) return 0;
    this.leaseInFlight = true;
    let recovered = 0;

    try {
      const now = new Date();
      for (let i = 0; i < 20; i++) {
        const result = await dbClient.withTransaction(async (session) => {
          const retryRes = await catalogRepository.mutateWithOutboxInSession(
            session,
            {
              status: 'TRANSCODING',
              workerLeaseUntil: { $lt: now },
              retryCount: { $lt: TRANSCODE_MAX_RETRIES },
            },
            {
              $set: {
                status: 'PROCESSING',
                workerId: null,
                workerLeaseUntil: null,
                errorReason: 'Previous worker lease expired; requeued',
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

          if (retryRes.matched) return 'REQUEUED' as const;

          const contents = await dbClient.getContentsCollection();
          if (!contents) return 'NONE' as const;

          const failedDoc = await contents.findOneAndUpdate(
            {
              status: 'TRANSCODING',
              workerLeaseUntil: { $lt: now },
              retryCount: { $gte: TRANSCODE_MAX_RETRIES },
            },
            {
              $set: {
                status: 'FAILED',
                workerId: null,
                workerLeaseUntil: null,
                errorReason: 'Worker lease expired after max retries',
                updatedAt: now,
              },
            },
            { session, returnDocument: 'after' }
          );
          return failedDoc ? ('FAILED' as const) : ('NONE' as const);
        });

        if (result === 'NONE') break;
        recovered++;
      }
    } catch (err: any) {
      console.warn('[Sweepers] Lease sweep warning:', err?.message || err);
    } finally {
      this.leaseInFlight = false;
    }
    return recovered;
  }

  /**
   * 5s STARTING-only monitor:
   * - Timeout after 3m -> fenced OFFLINE (matching liveSession) + Outbox LIVE_STOPPED
   * - Otherwise checks .m3u8 + first .ts segment as backup if webhook missed
   */
  public async sweepStartingLiveStreams(): Promise<void> {
    if (this.liveInFlight) return;
    this.liveInFlight = true;

    try {
      const starting = await catalogRepository.listStartingLiveStreams();
      const now = new Date();

      for (const doc of starting) {
        if (doc.liveStartingUntil && doc.liveStartingUntil.getTime() < now.getTime()) {
          await catalogRepository.mutateWithOutbox(
            {
              id: doc.id,
              type: 'live',
              status: { $ne: 'DELETED' },
              isLive: true,
              liveState: 'STARTING',
              liveSession: doc.liveSession,
              liveStartingUntil: { $lt: now },
            },
            {
              $set: {
                isLive: false,
                liveState: 'OFFLINE',
                liveStartingUntil: null,
                liveErrorReason: 'Ingest feed did not start within 3 minutes',
              },
            },
            {
              topic: 'catalog.content.updated',
              eventType: 'LIVE_STOPPED',
            }
          );
          continue;
        }

        await catalogService.markLiveIngestReady(doc.id, doc.liveSession).catch(() => undefined);
      }
    } catch (err: any) {
      console.warn('[Sweepers] Live monitor warning:', err?.message || err);
    } finally {
      this.liveInFlight = false;
    }
  }

  /**
   * Safe cross-system prefix cleanup:
   * Deletes hls/<cid>/<vX-aY>/ or live/<cid>/<sN>/ ONLY when:
   * 1) Prefix !== active hlsManifestKey / liveManifestKey folder
   * 2) Attempt is strictly older than current DB monotonic counter (or soft-deleted >= 24h)
   * 3) max(LastModified) across ALL objects in the folder is >= 24h old
   */
  public async sweepOldObjectPrefixes(): Promise<number> {
    if (this.cleanupInFlight) return 0;
    this.cleanupInFlight = true;
    let deletedFolders = 0;

    try {
      const docs = await catalogRepository.listAllNonDeletedForCleanup();
      const byId = new Map<string, ContentRecord>(docs.map((d) => [d.id, d]));
      const nowMs = Date.now();

      for (const rootPrefix of ['hls/', 'live/'] as const) {
        const objects = await s3Storage.listObjectsByPrefix(rootPrefix);
        const folders = new Map<string, { keys: string[]; maxLastModifiedMs: number }>();

        for (const obj of objects) {
          const parts = obj.key.split('/');
          if (parts.length < 4) continue;
          const folderPrefix = `${parts[0]}/${parts[1]}/${parts[2]}/`;
          const modMs = obj.lastModified.getTime();
          const existing = folders.get(folderPrefix);
          if (!existing) {
            folders.set(folderPrefix, { keys: [obj.key], maxLastModifiedMs: modMs });
          } else {
            existing.keys.push(obj.key);
            if (modMs > existing.maxLastModifiedMs) {
              existing.maxLastModifiedMs = modMs;
            }
          }
        }

        for (const [folderPrefix, info] of folders.entries()) {
          if (nowMs - info.maxLastModifiedMs < CLEANUP_AGE_GRACE_MS) {
            continue;
          }

          const [, contentId, verSegment] = folderPrefix.split('/');
          const doc = byId.get(contentId);
          if (!doc) continue; // Fail-safe: never delete unknown prefixes without DB record

          const activeHlsPrefix = manifestFolderPrefix(doc.hlsManifestKey);
          const activeLivePrefix = manifestFolderPrefix(doc.liveManifestKey);
          if (folderPrefix === activeHlsPrefix || folderPrefix === activeLivePrefix) {
            continue;
          }

          let eligible = false;
          if (doc.status === 'DELETED') {
            if (doc.deletedAt && nowMs - doc.deletedAt.getTime() >= CLEANUP_AGE_GRACE_MS) {
              eligible = true;
            }
          } else if (rootPrefix === 'hls/') {
            const match = VOD_VER_REGEX.exec(verSegment);
            if (match) {
              const folderUploadVer = Number(match[1]);
              const folderAttempt = Number(match[2]);
              eligible =
                folderUploadVer < doc.uploadVersion ||
                (folderUploadVer === doc.uploadVersion && folderAttempt < doc.transcodeAttempt);
            }
          } else if (rootPrefix === 'live/') {
            const match = LIVE_VER_REGEX.exec(verSegment);
            if (match) {
              const folderSession = Number(match[1]);
              eligible = folderSession < doc.liveSession;
            }
          }

          if (!eligible) continue;

          await s3Storage.deleteObjects(info.keys);
          deletedFolders++;
        }
      }
    } catch (err: any) {
      console.warn('[Sweepers] Cleanup sweep warning:', err?.message || err);
    } finally {
      this.cleanupInFlight = false;
    }

    return deletedFolders;
  }
}

export const sweepersWorker = new SweepersWorker();
