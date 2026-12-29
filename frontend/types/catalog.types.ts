import type { SubscriptionPlan } from "./auth.types";

export type ContentType = "movie" | "series" | "live";
export type RailPlacement = "billboard" | "top-picks" | "new-on-pgastream";

export type ContentStatus =
  | "DRAFT"
  | "UPLOADING"
  | "PROCESSING"
  | "TRANSCODING"
  | "READY"
  | "FAILED"
  | "DELETED";

export type LiveState = "OFFLINE" | "STARTING" | "LIVE";

export interface StudioContentItem {
  id: string;
  title: string;
  type: ContentType;
  plan: SubscriptionPlan;
  rail: RailPlacement;
  tag: string;
  poster: string;
  isLive: boolean;
  top10: boolean;
  status?: ContentStatus;
  liveState?: LiveState;
  liveSession?: number;
  liveErrorReason?: string | null;
  liveManifestKey?: string | null;
  streamKey?: string | null;
  uploadVersion?: number;
  transcodeAttempt?: number;
  retryCount?: number;
  hlsManifestKey?: string | null;
  errorReason?: string | null;
  catalogVersion?: number;
}

export interface JobProgressData {
  contentId: string;
  status: ContentStatus;
  liveState: LiveState;
  liveSession: number;
  stage: string;
  percent: number;
  uploadVersion: number;
  transcodeAttempt: number;
  errorReason?: string;
  updatedAt: string;
}

export interface InitMultipartUploadResponse {
  contentId: string;
  uploadId: string;
  rawObjectKey: string;
  uploadVersion: number;
  partSizeBytes: number;
  expectedPartCount: number;
  expectedFileSize: number;
}
