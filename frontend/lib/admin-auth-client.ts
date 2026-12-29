"use client";

import { API_BASE } from "@/lib/auth-client";

export const ADMIN_TOKEN_KEY = "pgastream_admin_token";
export const ADMIN_REFRESH_TOKEN_KEY = "pgastream_admin_refresh_token";

let refreshAdminInFlight: Promise<string | null> | null = null;

export interface AdminUser {
  id: string;
  email: string;
  role: "ADMIN";
  plan: "FREE" | "VIP" | "PREMIUM";
  activeDevices?: string[];
}

export type AdminSessionResult =
  | { status: "unauthenticated"; admin: null }
  | { status: "authenticated"; admin: AdminUser };

export function getAdminToken(): string | null {
  if (typeof window === "undefined") return null;
  return localStorage.getItem(ADMIN_TOKEN_KEY);
}

export function getAdminRefreshToken(): string | null {
  if (typeof window === "undefined") return null;
  return localStorage.getItem(ADMIN_REFRESH_TOKEN_KEY);
}

export function setAdminToken(token: string): void {
  if (typeof window === "undefined") return;
  localStorage.setItem(ADMIN_TOKEN_KEY, token);
}

export function setAdminTokens(accessToken: string, refreshToken?: string): void {
  if (typeof window === "undefined") return;
  localStorage.setItem(ADMIN_TOKEN_KEY, accessToken);
  if (refreshToken) {
    localStorage.setItem(ADMIN_REFRESH_TOKEN_KEY, refreshToken);
  }
}

export function clearAdminToken(): void {
  if (typeof window === "undefined") return;
  localStorage.removeItem(ADMIN_TOKEN_KEY);
  localStorage.removeItem(ADMIN_REFRESH_TOKEN_KEY);
}

/**
 * Single-flight admin refresh helper so concurrent 401s share one refresh-token rotation.
 */
export async function refreshAdminAccessToken(): Promise<string | null> {
  if (refreshAdminInFlight) return refreshAdminInFlight;

  const refreshToken = getAdminRefreshToken();
  if (!refreshToken) return null;

  refreshAdminInFlight = (async () => {
    try {
      const res = await fetch(`${API_BASE}/api/v1/admin/auth/refresh`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ refreshToken }),
      });

      if (!res.ok) {
        if (res.status === 401 || res.status === 403 || res.status === 404) {
          clearAdminToken();
        }
        return null;
      }

      const json = await res.json();
      const nextAccess = json?.data?.accessToken as string | undefined;
      const nextRefresh = json?.data?.refreshToken as string | undefined;
      if (!nextAccess) return null;

      setAdminTokens(nextAccess, nextRefresh);
      return nextAccess;
    } catch {
      return null;
    } finally {
      refreshAdminInFlight = null;
    }
  })();

  return refreshAdminInFlight;
}

export async function fetchAdminSession(): Promise<AdminSessionResult> {
  let token = getAdminToken();
  if (!token) {
    token = await refreshAdminAccessToken();
  }
  if (!token) {
    return { status: "unauthenticated", admin: null };
  }

  try {
    let res = await fetch(`${API_BASE}/api/v1/admin/auth/me`, {
      headers: { Authorization: `Bearer ${token}` },
    });

    if (res.status === 401) {
      const refreshed = await refreshAdminAccessToken();
      if (refreshed) {
        res = await fetch(`${API_BASE}/api/v1/admin/auth/me`, {
          headers: { Authorization: `Bearer ${refreshed}` },
        });
      }
    }

    if (!res.ok) {
      if (res.status === 401 || res.status === 403 || res.status === 404) {
        clearAdminToken();
      }
      return { status: "unauthenticated", admin: null };
    }

    const json = await res.json();
    const user = json?.data?.user;
    if (!user || user.role !== "ADMIN") {
      clearAdminToken();
      return { status: "unauthenticated", admin: null };
    }

    return {
      status: "authenticated",
      admin: {
        id: user.id,
        email: user.email,
        role: "ADMIN",
        plan: user.plan,
        activeDevices: json.data.activeDevices ?? [],
      },
    };
  } catch {
    return { status: "unauthenticated", admin: null };
  }
}

export async function logoutAdminSession(): Promise<void> {
  const token = getAdminToken();
  try {
    if (token) {
      await fetch(`${API_BASE}/api/v1/admin/auth/logout`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
      });
    }
  } catch {
    // Clear local admin session even if backend is offline
  } finally {
    clearAdminToken();
  }
}
