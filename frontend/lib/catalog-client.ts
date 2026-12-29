"use client";

import { API_BASE, getStoredAccessToken, refreshUserAccessToken } from "@/lib/auth-client";
import type { StudioContentItem } from "@/types/catalog.types";

export interface PlaybackAccess {
  contentId: string;
  title: string;
  type: "movie" | "series" | "live";
  plan: "FREE" | "VIP" | "PREMIUM";
  playbackUrl: string;
  expiresAt: string;
  expiresInSeconds: number;
  mode: "vod" | "live";
  ver: string;
}

export class PlaybackApiError extends Error {
  public readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

export async function listPublicCatalog(): Promise<StudioContentItem[]> {
  const res = await fetch(`${API_BASE}/api/v1/catalog`);
  const json = await res.json().catch(() => null);
  if (!res.ok) {
    throw new Error(json?.message || "Failed to load catalog");
  }
  return (json?.data ?? []) as StudioContentItem[];
}

export async function searchPublicCatalog(query: string): Promise<StudioContentItem[]> {
  const params = new URLSearchParams({ q: query });
  const res = await fetch(`${API_BASE}/api/v1/catalog/search?${params.toString()}`);
  const json = await res.json().catch(() => null);
  if (!res.ok) {
    throw new Error(json?.message || "Failed to search catalog");
  }
  return (json?.data ?? []) as StudioContentItem[];
}

export async function requestPlaybackAccess(
  contentId: string,
  refresh = false
): Promise<PlaybackAccess> {
  let token = getStoredAccessToken();
  if (!token) {
    token = await refreshUserAccessToken();
  }
  if (!token) {
    throw new PlaybackApiError("Please sign in to watch this title.", 401);
  }

  const endpoint = refresh
    ? `/api/v1/catalog/${encodeURIComponent(contentId)}/play/refresh`
    : `/api/v1/catalog/${encodeURIComponent(contentId)}/play`;

  let res = await fetch(`${API_BASE}${endpoint}`, {
    method: refresh ? "POST" : "GET",
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });

  if (res.status === 401) {
    const refreshed = await refreshUserAccessToken();
    if (refreshed) {
      res = await fetch(`${API_BASE}${endpoint}`, {
        method: refresh ? "POST" : "GET",
        headers: {
          Authorization: `Bearer ${refreshed}`,
        },
      });
    }
  }

  const json = await res.json().catch(() => null);
  if (!res.ok) {
    throw new PlaybackApiError(
      json?.message || `Unable to start playback (${res.status})`,
      res.status
    );
  }

  return json.data as PlaybackAccess;
}
