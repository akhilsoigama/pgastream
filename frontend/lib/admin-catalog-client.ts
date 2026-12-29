"use client";

import { getAdminToken, refreshAdminAccessToken } from "@/lib/admin-auth-client";
import { API_BASE } from "@/lib/auth-client";
import type { CreateContentFormValues } from "@/schemas/catalog.schema";
import type {
  InitMultipartUploadResponse,
  JobProgressData,
  StudioContentItem,
} from "@/types/catalog.types";

const MAX_PART_RETRIES = 3;

async function adminRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  let token = getAdminToken();
  if (!token) {
    token = await refreshAdminAccessToken();
  }
  if (!token) {
    throw new Error("Please sign in again.");
  }

  const makeHeaders = (authToken: string) => {
    const headers = new Headers(init.headers);
    headers.set("Authorization", `Bearer ${authToken}`);
    if (init.body && !headers.has("Content-Type")) {
      headers.set("Content-Type", "application/json");
    }
    return headers;
  };

  let res = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers: makeHeaders(token),
  });

  if (res.status === 401) {
    const refreshed = await refreshAdminAccessToken();
    if (refreshed) {
      res = await fetch(`${API_BASE}${path}`, {
        ...init,
        headers: makeHeaders(refreshed),
      });
    }
  }

  const json = await res.json().catch(() => null);
  if (!res.ok) {
    throw new Error(json?.message || `Request failed (${res.status})`);
  }
  return json.data as T;
}

export async function listAdminCatalog(): Promise<StudioContentItem[]> {
  return adminRequest<StudioContentItem[]>("/api/v1/admin/catalog");
}

export async function createAdminCatalogItem(
  values: CreateContentFormValues
): Promise<StudioContentItem> {
  return adminRequest<StudioContentItem>("/api/v1/admin/catalog", {
    method: "POST",
    body: JSON.stringify(values),
  });
}

const ALLOWED_POSTER_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);
const MAX_POSTER_BYTES = 5 * 1024 * 1024;

export async function uploadPosterThumbnail(
  file: File
): Promise<{ posterUrl: string; key: string }> {
  if (!ALLOWED_POSTER_TYPES.has(file.type)) {
    throw new Error("Please drop a JPEG, PNG, or WebP image.");
  }
  if (file.size < 1 || file.size > MAX_POSTER_BYTES) {
    throw new Error("Poster image must be 5 MB or smaller.");
  }

  const signed = await adminRequest<{
    uploadUrl: string;
    posterUrl: string;
    key: string;
    expiresInSeconds: number;
  }>("/api/v1/admin/catalog/poster/upload-url", {
    method: "POST",
    body: JSON.stringify({
      fileName: file.name,
      fileSize: file.size,
      contentType: file.type,
    }),
  });

  const putRes = await fetch(signed.uploadUrl, {
    method: "PUT",
    headers: { "Content-Type": file.type },
    body: file,
  });

  if (!putRes.ok) {
    const errBody = await putRes.text().catch(() => "");
    const codeMatch = /<Code>([^<]+)<\/Code>/i.exec(errBody);
    const msgMatch = /<Message>([^<]+)<\/Message>/i.exec(errBody);
    const detail = [codeMatch?.[1], msgMatch?.[1]].filter(Boolean).join(": ");
    throw new Error(`Poster upload failed (${putRes.status})${detail ? ` - ${detail}` : ""}`);
  }

  return { posterUrl: signed.posterUrl, key: signed.key };
}

export async function initMovieUpload(
  contentId: string,
  file: File
): Promise<InitMultipartUploadResponse> {
  return adminRequest<InitMultipartUploadResponse>(
    `/api/v1/admin/catalog/${encodeURIComponent(contentId)}/upload/init`,
    {
      method: "POST",
      body: JSON.stringify({
        fileName: file.name,
        fileSize: file.size,
        contentType: file.type || "video/mp4",
      }),
    }
  );
}

export async function getUploadPartUrl(
  contentId: string,
  partNumber: number
): Promise<{ partNumber: number; url: string; expiresInSeconds: number }> {
  return adminRequest(
    `/api/v1/admin/catalog/${encodeURIComponent(contentId)}/upload/part-url`,
    {
      method: "POST",
      body: JSON.stringify({ partNumber }),
    }
  );
}

export async function completeMovieUpload(contentId: string): Promise<StudioContentItem> {
  return adminRequest<StudioContentItem>(
    `/api/v1/admin/catalog/${encodeURIComponent(contentId)}/upload/complete`,
    { method: "POST" }
  );
}

export async function abortMovieUpload(contentId: string): Promise<StudioContentItem> {
  return adminRequest<StudioContentItem>(
    `/api/v1/admin/catalog/${encodeURIComponent(contentId)}/upload/abort`,
    { method: "POST" }
  );
}

export async function fetchJobProgress(contentId: string): Promise<JobProgressData> {
  return adminRequest<JobProgressData>(
    `/api/v1/admin/catalog/${encodeURIComponent(contentId)}/progress`
  );
}

export async function retryMovieTranscode(contentId: string): Promise<StudioContentItem> {
  return adminRequest<StudioContentItem>(
    `/api/v1/admin/catalog/${encodeURIComponent(contentId)}/retry`,
    { method: "POST" }
  );
}

export async function toggleLiveStatus(
  contentId: string,
  isLive: boolean
): Promise<StudioContentItem> {
  return adminRequest<StudioContentItem>(
    `/api/v1/admin/catalog/${encodeURIComponent(contentId)}/live`,
    {
      method: "PATCH",
      body: JSON.stringify({ isLive }),
    }
  );
}

export async function rotateLiveStreamKey(contentId: string): Promise<StudioContentItem> {
  return adminRequest<StudioContentItem>(
    `/api/v1/admin/catalog/${encodeURIComponent(contentId)}/live/rotate-key`,
    { method: "POST" }
  );
}

export async function deleteAdminCatalogItem(contentId: string): Promise<StudioContentItem> {
  return adminRequest<StudioContentItem>(
    `/api/v1/admin/catalog/${encodeURIComponent(contentId)}`,
    { method: "DELETE" }
  );
}

export interface MultipartUploadProgress {
  uploadedParts: number;
  totalParts: number;
  percent: number;
  stage: "initializing" | "uploading" | "verifying" | "done";
}

export async function uploadMovieMultipart(
  contentId: string,
  file: File,
  onProgress: (progress: MultipartUploadProgress) => void,
  signal?: AbortSignal
): Promise<StudioContentItem> {
  onProgress({ uploadedParts: 0, totalParts: 1, percent: 0, stage: "initializing" });
  const init = await initMovieUpload(contentId, file);
  const { partSizeBytes, expectedPartCount } = init;

  for (let partNumber = 1; partNumber <= expectedPartCount; partNumber++) {
    if (signal?.aborted) {
      await abortMovieUpload(contentId).catch(() => undefined);
      throw new DOMException("Upload cancelled", "AbortError");
    }

    const start = (partNumber - 1) * partSizeBytes;
    const end = Math.min(file.size, start + partSizeBytes);
    const chunk = file.slice(start, end);

    let uploaded = false;
    let lastError: unknown = null;

    for (let attempt = 1; attempt <= MAX_PART_RETRIES; attempt++) {
      try {
        const { url } = await getUploadPartUrl(contentId, partNumber);
        const putRes = await fetch(url, {
          method: "PUT",
          body: chunk,
          signal,
        });
        if (!putRes.ok) {
          const errBody = await putRes.text().catch(() => "");
          const codeMatch = /<Code>([^<]+)<\/Code>/i.exec(errBody);
          const msgMatch = /<Message>([^<]+)<\/Message>/i.exec(errBody);
          const detail = [codeMatch?.[1], msgMatch?.[1]].filter(Boolean).join(": ");
          throw new Error(`Chunk ${partNumber} failed (${putRes.status})${detail ? ` - ${detail}` : ""}`);
        }
        uploaded = true;
        break;
      } catch (err) {
        if (signal?.aborted) {
          await abortMovieUpload(contentId).catch(() => undefined);
          throw new DOMException("Upload cancelled", "AbortError");
        }
        lastError = err;
      }
    }

    if (!uploaded) {
      throw lastError instanceof Error ? lastError : new Error(`Chunk ${partNumber} failed`);
    }

    onProgress({
      uploadedParts: partNumber,
      totalParts: expectedPartCount,
      percent: Math.round((partNumber / expectedPartCount) * 95),
      stage: "uploading",
    });
  }

  onProgress({
    uploadedParts: expectedPartCount,
    totalParts: expectedPartCount,
    percent: 97,
    stage: "verifying",
  });

  const completed = await completeMovieUpload(contentId);
  onProgress({
    uploadedParts: expectedPartCount,
    totalParts: expectedPartCount,
    percent: 100,
    stage: "done",
  });
  return completed;
}
