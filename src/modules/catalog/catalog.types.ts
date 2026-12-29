import type { SubscriptionPlan } from '../auth/auth.types.js';

export type ContentType = 'movie' | 'series' | 'live';
export type RailPlacement = 'billboard' | 'top-picks' | 'new-on-pgastream';

export type ContentStatus =
  | 'DRAFT'
  | 'UPLOADING'
  | 'PROCESSING'
  | 'TRANSCODING'
  | 'READY'
  | 'FAILED'
  | 'DELETED';

export type LiveState = 'OFFLINE' | 'STARTING' | 'LIVE';

export interface ContentRecord {
  id: string;
  title: string;
  type: ContentType;
  plan: SubscriptionPlan;
  rail: RailPlacement;
  poster: string;
  tag: string;
  top10: boolean;
  status: ContentStatus;
  isLive: boolean;
  liveState: LiveState;
  liveSession: number;
  liveStartingUntil: Date | null;
  liveManifestKey: string | null;
  liveErrorReason: string | null;
  /** Admin-only secret RTMP publish key (NEVER returned by public APIs or Kafka events). */
  streamKey?: string | null;
  rawObjectKey: string | null;
  expectedFileSize: number | null;
  expectedPartCount: number | null;
  multipartUploadId: string | null;
  uploadVersion: number;
  transcodeAttempt: number;
  retryCount: number;
  hlsManifestKey: string | null;
  workerId: string | null;
  workerLeaseUntil: Date | null;
  errorReason: string | null;
  catalogVersion: number;
  deletedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export type OutboxTopic =
  | 'catalog.video.uploaded'
  | 'catalog.video.ready'
  | 'catalog.content.updated'
  | 'catalog.dlq';

export type OutboxEventType =
  | 'VIDEO_UPLOADED'
  | 'VIDEO_RETRY'
  | 'VIDEO_READY'
  | 'LIVE_STARTING'
  | 'LIVE_ON_AIR'
  | 'LIVE_STOPPED'
  | 'CONTENT_UPDATED'
  | 'CONTENT_DELETED';

export type OutboxEventStatus = 'PENDING' | 'SENT' | 'DEAD';

export interface CatalogEventPayload {
  eventId: string;
  eventType: OutboxEventType;
  contentId: string;
  type: ContentType;
  status: ContentStatus;
  isLive: boolean;
  liveState: LiveState;
  liveSession: number;
  uploadVersion: number;
  transcodeAttempt: number;
  catalogVersion: number;
  hlsManifestKey: string | null;
  liveManifestKey: string | null;
  title: string;
  plan: SubscriptionPlan;
  rail: RailPlacement;
  poster: string;
  tag: string;
  top10: boolean;
  occurredAt: string;
}

export interface OutboxEventRecord {
  eventId: string;
  topic: OutboxTopic;
  partitionKey: string;
  eventType: OutboxEventType;
  catalogVersion: number;
  payload: CatalogEventPayload;
  status: OutboxEventStatus;
  attempts: number;
  nextRetryAt: Date;
  lastError: string | null;
  createdAt: Date;
  sentAt: Date | null;
}
