import crypto from 'node:crypto';
import path from 'node:path';
import { config } from '../../config/env.js';
import { esClient } from '../../core/elasticsearch/elasticsearch.client.js';
import { s3Storage } from '../../core/storage/s3.client.js';
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from '../../shared/errors/appError.js';
import { authRepository } from '../auth/auth.repository.js';
import type { SubscriptionPlan } from '../auth/auth.types.js';
import { catalogFilterService } from './catalog-filter.service.js';
import { buildCatalogEventPayload, catalogRepository } from './catalog.repository.js';
import type {
  CatalogEventPayload,
  ContentRecord,
  ContentType,
  RailPlacement,
} from './catalog.types.js';
import { verifyLiveManifestAndFirstSegment } from './m3u8-validator.js';

export const MULTIPART_CHUNK_SIZE_BYTES = 10 * 1024 * 1024; // 10 MB
export const MAX_MULTIPART_PARTS = 10_000;
export const MAX_POSTER_FILE_BYTES = 5 * 1024 * 1024; // 5 MB
export const LIVE_STARTING_TIMEOUT_MS = 180_000; // 3 minutes

const ALLOWED_POSTER_EXTENSIONS: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
};

const PLAN_RANK: Record<SubscriptionPlan, number> = {
  FREE: 0,
  VIP: 1,
  PREMIUM: 2,
};

function generateStreamKey(): string {
  return crypto.randomBytes(16).toString('hex');
}

function isInternalClientIp(rawIp?: string): boolean {
  if (!rawIp) return false;
  const ip = rawIp.trim().replace(/^::ffff:/i, '');
  if (ip === '127.0.0.1' || ip === '::1' || ip === 'localhost') return true;
  if (ip.startsWith('10.') || ip.startsWith('192.168.')) return true;
  const m172 = /^172\.(\d+)\./.exec(ip);
  if (m172) {
    const second = Number(m172[1]);
    return second >= 16 && second <= 31;
  }
  return false;
}

export interface IngestAuthInput {
  action: string;
  path: string;
  ip?: string;
  protocol?: string;
}

export interface CreateCatalogInput {
  title: string;
  type: ContentType;
  plan: SubscriptionPlan;
  rail: RailPlacement;
  poster: string;
  tag: string;
  top10?: boolean;
}

export interface InitUploadInput {
  fileName: string;
  fileSize: number;
  contentType?: string;
}

export interface PosterUploadUrlInput {
  fileName: string;
  fileSize: number;
  contentType: 'image/jpeg' | 'image/png' | 'image/webp';
}

function slugify(raw: string): string {
  const cleaned = raw
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return cleaned || 'title';
}

function canPlanAccess(userPlan: SubscriptionPlan, requiredPlan: SubscriptionPlan): boolean {
  return PLAN_RANK[userPlan] >= PLAN_RANK[requiredPlan];
}

function extractSafeExtension(fileName: string): string {
  const ext = path.extname(fileName).toLowerCase().replace(/[^a-z0-9.]/g, '');
  return ext && ext.length <= 10 ? ext : '.mp4';
}

/**
 * Generates a path-embedded Nginx secure_link URL:
 * /media/<exp>/<sig>/<mode>/<contentId>/<ver>/master.m3u8
 * Canonical string: "$exp/$mode/$contentId/$ver/$secret" (base64url MD5, no '=' padding).
 */
export function signStreamPath(mode: 'vod' | 'live', contentId: string, ver: string) {
  const exp = Math.floor(Date.now() / 1000) + config.streaming.signedUrlTtlSeconds;
  const canonical = `${exp}/${mode}/${contentId}/${ver}/${config.streaming.secureLinkSecret}`;
  const sig = crypto.createHash('md5').update(canonical).digest('base64url');
  const baseUrl = config.streaming.mediaBaseUrl.replace(/\/+$/, '');

  return {
    playbackUrl: `${baseUrl}/${exp}/${sig}/${mode}/${contentId}/${ver}/master.m3u8`,
    expiresAt: new Date(exp * 1000).toISOString(),
    expiresInSeconds: config.streaming.signedUrlTtlSeconds,
    mode,
    ver,
  };
}

class CatalogService {
  public async listForAdmin(): Promise<ContentRecord[]> {
    return catalogRepository.listForAdmin();
  }

  public async createPosterUploadUrl(input: PosterUploadUrlInput) {
    const ext = ALLOWED_POSTER_EXTENSIONS[input.contentType];
    if (!ext) {
      throw new BadRequestError('Only JPEG, PNG, and WebP poster images are allowed');
    }
    if (input.fileSize < 1 || input.fileSize > MAX_POSTER_FILE_BYTES) {
      throw new BadRequestError('Poster image must be 5 MB or smaller');
    }

    const fileName = `${crypto.randomUUID()}${ext}`;
    const key = `posters/${fileName}`;
    const expiresInSeconds = 300;
    const uploadUrl = await s3Storage.getPosterUploadPresignedUrl(
      key,
      input.contentType,
      expiresInSeconds
    );
    const origin = new URL(config.streaming.mediaBaseUrl).origin;

    return {
      uploadUrl,
      posterUrl: `${origin}/posters/${fileName}`,
      key,
      expiresInSeconds,
    };
  }

  public async createItem(input: CreateCatalogInput): Promise<ContentRecord> {
    const now = new Date();
    const id = `${slugify(input.title)}-${crypto.randomBytes(3).toString('hex')}`;
    const isLiveType = input.type === 'live';

    const record: ContentRecord = {
      id,
      title: input.title.trim(),
      type: input.type,
      plan: input.plan,
      rail: input.rail,
      poster: input.poster.trim(),
      tag: input.tag.trim(),
      top10: Boolean(input.top10),
      status: isLiveType ? 'READY' : 'DRAFT',
      isLive: false,
      liveState: 'OFFLINE',
      liveSession: 0,
      liveStartingUntil: null,
      liveManifestKey: null,
      liveErrorReason: null,
      streamKey: isLiveType ? generateStreamKey() : null,
      rawObjectKey: null,
      expectedFileSize: null,
      expectedPartCount: null,
      multipartUploadId: null,
      uploadVersion: 0,
      transcodeAttempt: 0,
      retryCount: 0,
      hlsManifestKey: null,
      workerId: null,
      workerLeaseUntil: null,
      errorReason: null,
      catalogVersion: 1,
      deletedAt: null,
      createdAt: now,
      updatedAt: now,
    };

    return catalogRepository.create(record);
  }

  public async initMultipartUpload(id: string, input: InitUploadInput) {
    const existing = await catalogRepository.findById(id);
    if (!existing || existing.status === 'DELETED') {
      throw new NotFoundError('Catalog item');
    }
    if (existing.type === 'series') {
      throw new BadRequestError('Episode video uploads are not available yet for series');
    }
    if (existing.type === 'live') {
      throw new BadRequestError('Live streams do not use file uploads; use Set Live instead');
    }
    if (existing.status === 'PROCESSING' || existing.status === 'TRANSCODING') {
      throw new ConflictError('A video is already being processed for this title');
    }
    if (existing.status === 'UPLOADING') {
      throw new ConflictError('An upload is already in progress; abort it before starting a new one');
    }

    const expectedPartCount = Math.ceil(input.fileSize / MULTIPART_CHUNK_SIZE_BYTES);
    if (expectedPartCount < 1 || expectedPartCount > MAX_MULTIPART_PARTS) {
      throw new BadRequestError(`File requires ${expectedPartCount} parts (max ${MAX_MULTIPART_PARTS})`);
    }

    const nextUploadVersion = existing.uploadVersion + 1;
    const ext = extractSafeExtension(input.fileName);
    const rawObjectKey = `raw/${existing.id}/v${nextUploadVersion}/source${ext}`;
    const contentType = input.contentType || 'video/mp4';

    const uploadId = await s3Storage.createMultipartUpload(rawObjectKey, contentType);

    const updated = await catalogRepository.conditionalUpdate(
      {
        id: existing.id,
        status: existing.status,
        uploadVersion: existing.uploadVersion,
      },
      {
        $set: {
          status: 'UPLOADING',
          rawObjectKey,
          expectedFileSize: input.fileSize,
          expectedPartCount,
          multipartUploadId: uploadId,
          errorReason: null,
        },
        $inc: {
          uploadVersion: 1,
        },
      }
    );

    if (!updated) {
      await s3Storage.abortMultipartUpload(rawObjectKey, uploadId).catch(() => undefined);
      throw new ConflictError('Catalog item state changed concurrently; please retry');
    }

    return {
      contentId: updated.id,
      uploadId,
      rawObjectKey,
      uploadVersion: updated.uploadVersion,
      partSizeBytes: MULTIPART_CHUNK_SIZE_BYTES,
      expectedPartCount,
      expectedFileSize: input.fileSize,
    };
  }

  public async getUploadPartUrl(id: string, partNumber: number) {
    const doc = await catalogRepository.findById(id);
    if (!doc || doc.status === 'DELETED') {
      throw new NotFoundError('Catalog item');
    }
    if (doc.status !== 'UPLOADING' || !doc.multipartUploadId || !doc.rawObjectKey || !doc.expectedPartCount) {
      throw new ConflictError('No active multipart upload for this title');
    }
    if (partNumber < 1 || partNumber > doc.expectedPartCount) {
      throw new BadRequestError(`partNumber must be between 1 and ${doc.expectedPartCount}`);
    }

    const url = await s3Storage.getUploadPartPresignedUrl(
      doc.rawObjectKey,
      doc.multipartUploadId,
      partNumber,
      900
    );

    return {
      partNumber,
      url,
      expiresInSeconds: 900,
    };
  }

  /**
   * Exact safe order:
   * 1) Paginated ListParts (verify part count & contiguous 1..N)
   * 2) CompleteMultipartUpload
   * 3) HeadObject (verify final ContentLength === expectedFileSize)
   * 4) Transactional Outbox: PROCESSING + transcodeAttempt++ + catalogVersion++ + catalog.video.uploaded
   */
  public async completeMultipartUpload(id: string): Promise<ContentRecord> {
    const doc = await catalogRepository.findById(id);
    if (!doc || doc.status === 'DELETED') {
      throw new NotFoundError('Catalog item');
    }
    if (
      doc.status !== 'UPLOADING' ||
      !doc.multipartUploadId ||
      !doc.rawObjectKey ||
      !doc.expectedPartCount ||
      !doc.expectedFileSize
    ) {
      throw new ConflictError('No active multipart upload to complete');
    }

    const parts = await s3Storage.listAllUploadedParts(doc.rawObjectKey, doc.multipartUploadId);
    if (parts.length !== doc.expectedPartCount) {
      throw new BadRequestError(
        `Upload incomplete: received ${parts.length} of ${doc.expectedPartCount} parts`
      );
    }
    for (let i = 0; i < parts.length; i++) {
      if (parts[i].partNumber !== i + 1 || parts[i].size <= 0) {
        throw new BadRequestError(`Missing or empty part number ${i + 1}`);
      }
    }

    await s3Storage.completeMultipartUpload(doc.rawObjectKey, doc.multipartUploadId, parts);

    const head = await s3Storage.headObject(doc.rawObjectKey);
    if (!head || head.contentLength !== doc.expectedFileSize) {
      throw new BadRequestError(
        `Uploaded file size mismatch (expected ${doc.expectedFileSize}, got ${head?.contentLength ?? 0})`
      );
    }

    const result = await catalogRepository.mutateWithOutbox(
      {
        id: doc.id,
        status: 'UPLOADING',
        uploadVersion: doc.uploadVersion,
        multipartUploadId: doc.multipartUploadId,
      },
      {
        $set: {
          status: 'PROCESSING',
          multipartUploadId: null,
          retryCount: 0,
          workerId: null,
          workerLeaseUntil: null,
          errorReason: null,
        },
        $inc: {
          transcodeAttempt: 1,
        },
      },
      {
        topic: 'catalog.video.uploaded',
        eventType: 'VIDEO_UPLOADED',
      }
    );

    if (!result.matched || !result.doc) {
      throw new ConflictError('Upload completion conflicted with another state update');
    }

    await catalogFilterService.setJobProgress(result.doc.id, {
      stage: 'QUEUED',
      percent: 0,
      uploadVersion: result.doc.uploadVersion,
      transcodeAttempt: result.doc.transcodeAttempt,
      updatedAt: new Date().toISOString(),
    });

    return result.doc;
  }

  public async abortMultipartUpload(id: string): Promise<ContentRecord> {
    const doc = await catalogRepository.findById(id);
    if (!doc || doc.status === 'DELETED') {
      throw new NotFoundError('Catalog item');
    }
    if (doc.status !== 'UPLOADING') {
      throw new ConflictError('No active upload to abort');
    }

    if (doc.rawObjectKey && doc.multipartUploadId) {
      await s3Storage
        .abortMultipartUpload(doc.rawObjectKey, doc.multipartUploadId)
        .catch(() => undefined);
    }

    const nextStatus = doc.hlsManifestKey ? 'READY' : 'DRAFT';
    const updated = await catalogRepository.conditionalUpdate(
      { id: doc.id, status: 'UPLOADING', multipartUploadId: doc.multipartUploadId },
      {
        $set: {
          status: nextStatus,
          multipartUploadId: null,
          expectedFileSize: null,
          expectedPartCount: null,
        },
      }
    );

    if (!updated) {
      throw new ConflictError('Upload state changed concurrently');
    }
    return updated;
  }

  public async getProgress(id: string) {
    const doc = await catalogRepository.findById(id);
    if (!doc || doc.status === 'DELETED') {
      throw new NotFoundError('Catalog item');
    }

    const redisProgress = await catalogFilterService.getJobProgress(id);
    if (redisProgress) {
      return {
        contentId: doc.id,
        status: doc.status,
        liveState: doc.liveState,
        liveSession: doc.liveSession,
        ...redisProgress,
      };
    }

    return {
      contentId: doc.id,
      status: doc.status,
      liveState: doc.liveState,
      liveSession: doc.liveSession,
      stage: doc.status,
      percent: doc.status === 'READY' ? 100 : 0,
      uploadVersion: doc.uploadVersion,
      transcodeAttempt: doc.transcodeAttempt,
      ...(doc.errorReason ? { errorReason: doc.errorReason } : {}),
      updatedAt: doc.updatedAt.toISOString(),
    };
  }

  public async retryTranscode(id: string): Promise<ContentRecord> {
    const doc = await catalogRepository.findById(id);
    if (!doc || doc.status === 'DELETED') {
      throw new NotFoundError('Catalog item');
    }
    if (doc.type !== 'movie') {
      throw new BadRequestError('Only movie uploads can be retried');
    }
    if (!doc.rawObjectKey) {
      throw new BadRequestError('No uploaded raw video found to retry');
    }

    const result = await catalogRepository.mutateWithOutbox(
      {
        id: doc.id,
        type: 'movie',
        status: 'FAILED',
      },
      {
        $set: {
          status: 'PROCESSING',
          retryCount: 0,
          workerId: null,
          workerLeaseUntil: null,
          errorReason: null,
        },
        $inc: {
          transcodeAttempt: 1,
        },
      },
      {
        topic: 'catalog.video.uploaded',
        eventType: 'VIDEO_RETRY',
      }
    );

    if (!result.matched || !result.doc) {
      throw new ConflictError('Only FAILED movie jobs can be retried');
    }

    await catalogFilterService.setJobProgress(result.doc.id, {
      stage: 'QUEUED',
      percent: 0,
      uploadVersion: result.doc.uploadVersion,
      transcodeAttempt: result.doc.transcodeAttempt,
      updatedAt: new Date().toISOString(),
    });

    return result.doc;
  }

  /**
   * Idempotent Live Toggle:
   * Start matches { isLive: false } so double-clicking Set Live never increments liveSession twice.
   */
  public async toggleLive(id: string, isLive: boolean) {
    const existing = await catalogRepository.findById(id);
    if (!existing || existing.status === 'DELETED') {
      throw new NotFoundError('Catalog item');
    }
    if (existing.type !== 'live') {
      throw new BadRequestError('Only live broadcast items can toggle live status');
    }

    if (isLive) {
      const updates: Record<string, unknown> = {
        isLive: true,
        liveState: 'STARTING',
        liveStartingUntil: new Date(Date.now() + LIVE_STARTING_TIMEOUT_MS),
        liveManifestKey: null,
        liveErrorReason: null,
      };
      if (!existing.streamKey) {
        updates.streamKey = generateStreamKey();
      }

      const result = await catalogRepository.mutateWithOutbox(
        {
          id: existing.id,
          type: 'live',
          isLive: false,
          status: { $ne: 'DELETED' },
        },
        {
          $set: updates,
          $inc: {
            liveSession: 1,
          },
        },
        {
          topic: 'catalog.content.updated',
          eventType: 'LIVE_STARTING',
        }
      );

      if (!result.matched || !result.doc) {
        const latest = await catalogRepository.findById(id);
        return { item: latest ?? existing, alreadyInState: true };
      }
      return { item: result.doc, alreadyInState: false };
    }

    const result = await catalogRepository.mutateWithOutbox(
      {
        id: existing.id,
        type: 'live',
        isLive: true,
        status: { $ne: 'DELETED' },
      },
      {
        $set: {
          isLive: false,
          liveState: 'OFFLINE',
          liveStartingUntil: null,
        },
      },
      {
        topic: 'catalog.content.updated',
        eventType: 'LIVE_STOPPED',
      }
    );

    if (!result.matched || !result.doc) {
      const latest = await catalogRepository.findById(id);
      return { item: latest ?? existing, alreadyInState: true };
    }
    return { item: result.doc, alreadyInState: false };
  }

  public async rotateStreamKey(id: string): Promise<ContentRecord> {
    const existing = await catalogRepository.findById(id);
    if (!existing || existing.status === 'DELETED') {
      throw new NotFoundError('Catalog item');
    }
    if (existing.type !== 'live') {
      throw new BadRequestError('Only live streams have a stream key');
    }

    const updated = await catalogRepository.conditionalUpdate(
      { id: existing.id, type: 'live', status: { $ne: 'DELETED' } },
      { $set: { streamKey: generateStreamKey() } }
    );
    if (!updated) {
      throw new NotFoundError('Catalog item');
    }
    return updated;
  }

  /**
   * Authorizes MediaMTX RTMP publish/read requests.
   * - Publish allowed only for valid active streamKey while channel is STARTING or LIVE.
   * - Read allowed only from loopback/Docker private network for the active streamKey.
   */
  public async verifyIngestAuth(input: IngestAuthInput): Promise<{ allowed: boolean; contentId?: string }> {
    const match = /^\/?live\/([a-f0-9]{32})$/i.exec(input.path.trim());
    if (!match) {
      return { allowed: false };
    }
    const streamKey = match[1].toLowerCase();

    if (input.action === 'read') {
      if (!isInternalClientIp(input.ip)) {
        return { allowed: false };
      }
      const doc = await catalogRepository.findByStreamKey(streamKey);
      if (!doc || !doc.isLive || (doc.liveState !== 'STARTING' && doc.liveState !== 'LIVE')) {
        return { allowed: false };
      }
      return { allowed: true, contentId: doc.id };
    }

    if (input.action === 'publish') {
      const doc = await catalogRepository.findByStreamKey(streamKey);
      if (!doc || !doc.isLive || (doc.liveState !== 'STARTING' && doc.liveState !== 'LIVE')) {
        return { allowed: false };
      }
      return { allowed: true, contentId: doc.id };
    }

    return { allowed: false };
  }

  public async softDelete(id: string): Promise<ContentRecord> {
    const result = await catalogRepository.mutateWithOutbox(
      {
        id,
        status: { $ne: 'DELETED' },
      },
      {
        $set: {
          status: 'DELETED',
          deletedAt: new Date(),
          isLive: false,
          liveState: 'OFFLINE',
          liveStartingUntil: null,
        },
      },
      {
        topic: 'catalog.content.updated',
        eventType: 'CONTENT_DELETED',
      }
    );

    if (!result.matched || !result.doc) {
      throw new NotFoundError('Catalog item');
    }

    // Best-effort immediate Redis tombstone; Outbox -> Sync Worker guarantees durable sync
    const payload = buildCatalogEventPayload(
      result.doc,
      `sync-del-${result.doc.id}-${result.doc.catalogVersion}`,
      'CONTENT_DELETED',
      new Date()
    );
    await catalogFilterService.syncEvent(payload).catch((err) => {
      console.warn('[Catalog] Best-effort Redis delete tombstone warning:', err?.message || err);
    });

    return result.doc;
  }

  /**
   * Internal Ingest Hook / Live Sweeper transition: STARTING -> LIVE (fenced by liveSession).
   * Requires BOTH valid relative .m3u8 AND at least one non-empty .ts/.m4s segment in object storage.
   */
  public async markLiveIngestReady(contentId: string, liveSession: number) {
    const doc = await catalogRepository.findById(contentId);
    if (!doc || doc.status === 'DELETED') {
      throw new NotFoundError('Catalog item');
    }
    if (doc.type !== 'live') {
      throw new BadRequestError('Content item is not a live stream');
    }
    if (!doc.isLive || doc.liveState !== 'STARTING' || doc.liveSession !== liveSession) {
      return { transitioned: false, reason: 'Live session is not in STARTING state', item: doc };
    }

    const manifestKey = `live/${contentId}/s${liveSession}/master.m3u8`;
    const check = await verifyLiveManifestAndFirstSegment(manifestKey);
    if (!check.ok) {
      return { transitioned: false, reason: check.reason || 'Live feed not ready', item: doc };
    }

    const result = await catalogRepository.mutateWithOutbox(
      {
        id: contentId,
        type: 'live',
        status: { $ne: 'DELETED' },
        isLive: true,
        liveState: 'STARTING',
        liveSession,
      },
      {
        $set: {
          liveState: 'LIVE',
          liveStartingUntil: null,
          liveManifestKey: manifestKey,
          liveErrorReason: null,
        },
      },
      {
        topic: 'catalog.content.updated',
        eventType: 'LIVE_ON_AIR',
      }
    );

    if (!result.matched || !result.doc) {
      return { transitioned: false, reason: 'Live state changed concurrently', item: doc };
    }
    return { transitioned: true, item: result.doc };
  }

  public async listPublicCatalog(): Promise<ContentRecord[]> {
    const cached = await catalogFilterService.getPublicListCache();
    if (cached) return cached;

    const items = await catalogRepository.listPublicPlayable();
    await catalogFilterService.setPublicListCache(items);
    return items;
  }

  public async searchPublicCatalog(query: string): Promise<ContentRecord[]> {
    const trimmed = query.trim();

    if (config.elasticsearch.enabled) {
      try {
        const res = await esClient.search<CatalogEventPayload>({
          index: 'contents',
          size: 50,
          query: {
            bool: {
              must: trimmed ? [{ match: { title: { query: trimmed, fuzziness: 'AUTO' } } }] : [],
              must_not: [{ term: { status: 'DELETED' } }],
              should: [
                {
                  bool: {
                    must: [{ term: { type: 'movie' } }, { term: { status: 'READY' } }],
                  },
                },
                {
                  bool: {
                    must: [
                      { term: { type: 'live' } },
                      { term: { isLive: true } },
                      { term: { liveState: 'LIVE' } },
                    ],
                  },
                },
              ],
              minimum_should_match: 1,
            },
          },
        });

        const ids = res.hits.hits.map((h) => h._id).filter((v): v is string => Boolean(v));
        if (ids.length === 0) return [];
        const all = await catalogRepository.listPublicPlayable();
        const byId = new Map(all.map((item) => [item.id, item]));
        return ids.map((id) => byId.get(id)).filter((v): v is ContentRecord => Boolean(v));
      } catch {
        // Fallback to MongoDB when ES is offline or index not created yet
      }
    }

    return catalogRepository.searchPublicFallback(trimmed);
  }

  /**
   * Authoritative Playback & Refresh Check:
   * - L1 Cuckoo check (bypassed while hydrating)
   * - ALWAYS verifies live MongoDB content status/liveState AND live DB user plan
   * - Returns 15m path-embedded secure_link URL
   */
  public async getPlaybackAccess(contentId: string, userId: string) {
    const mightExist = await catalogFilterService.mightContain(contentId);
    const content = await catalogRepository.findById(contentId);
    if (!content || content.status === 'DELETED') {
      throw new NotFoundError('Catalog item');
    }

    if (!mightExist) {
      // Self-heal note: MongoDB is source of truth; proceed normally if content actually exists
    }

    const user = await authRepository.findById(userId);
    if (!user) {
      throw new NotFoundError('User');
    }
    if (!canPlanAccess(user.plan, content.plan)) {
      throw new ForbiddenError(`Requires ${content.plan} subscription plan`);
    }

    if (content.type === 'live') {
      if (!content.isLive || content.liveState !== 'LIVE' || !content.liveManifestKey) {
        const msg =
          content.liveState === 'STARTING'
            ? 'Live stream is starting, please retry shortly'
            : 'Live stream is currently offline';
        throw new ConflictError(msg);
      }
      return {
        contentId: content.id,
        title: content.title,
        type: content.type,
        plan: content.plan,
        ...signStreamPath('live', content.id, `s${content.liveSession}`),
      };
    }

    if (content.type === 'movie') {
      if (content.status !== 'READY' || !content.hlsManifestKey) {
        throw new ConflictError('Video is not ready for playback yet');
      }
      const parts = content.hlsManifestKey.split('/');
      const ver = parts.length >= 4 ? parts[2] : `v${content.uploadVersion}-a${content.transcodeAttempt}`;
      return {
        contentId: content.id,
        title: content.title,
        type: content.type,
        plan: content.plan,
        ...signStreamPath('vod', content.id, ver),
      };
    }

    throw new BadRequestError('Episode playback is not available yet for series');
  }
}

export const catalogService = new CatalogService();
