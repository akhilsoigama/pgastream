"use client";

import { useEffect, useState } from "react";

export const API_BASE = process.env.NEXT_PUBLIC_API_URL || "http://localhost:3000";
export const ACCESS_TOKEN_KEY = "pgastream_access_token";
export const REFRESH_TOKEN_KEY = "pgastream_refresh_token";
export const AUTH_CHANGE_EVENT = "pgastream-auth-changed";

let refreshUserInFlight: Promise<string | null> | null = null;

export interface UserProfile {
  id: string;
  name: string;
  isKids: boolean;
}

export interface SessionUser {
  id?: string;
  email: string;
  authProvider?: "local" | "google";
  hasPassword?: boolean;
  plan: "FREE" | "VIP" | "PREMIUM";
  activeProfileId?: string;
  profiles?: UserProfile[];
  activeDevices?: string[];
}

export type SessionCheckResult =
  | { status: "guest"; user: null }
  | { status: "authenticated"; user: SessionUser }
  | { status: "offline-token"; user: null };

export function getStoredAccessToken(): string | null {
  if (typeof window === "undefined") return null;
  return localStorage.getItem(ACCESS_TOKEN_KEY);
}

export function getStoredRefreshToken(): string | null {
  if (typeof window === "undefined") return null;
  return localStorage.getItem(REFRESH_TOKEN_KEY);
}

export function setStoredAccessToken(token: string): void {
  if (typeof window === "undefined") return;
  localStorage.setItem(ACCESS_TOKEN_KEY, token);
  window.dispatchEvent(new Event(AUTH_CHANGE_EVENT));
}

export function setStoredTokens(accessToken: string, refreshToken?: string): void {
  if (typeof window === "undefined") return;
  localStorage.setItem(ACCESS_TOKEN_KEY, accessToken);
  if (refreshToken) {
    localStorage.setItem(REFRESH_TOKEN_KEY, refreshToken);
  }
  window.dispatchEvent(new Event(AUTH_CHANGE_EVENT));
}

export function clearStoredAccessToken(): void {
  if (typeof window === "undefined") return;
  localStorage.removeItem(ACCESS_TOKEN_KEY);
  localStorage.removeItem(REFRESH_TOKEN_KEY);
  window.dispatchEvent(new Event(AUTH_CHANGE_EVENT));
}

/**
 * Single-flight refresh helper so concurrent 401 calls share one token rotation request.
 */
export async function refreshUserAccessToken(): Promise<string | null> {
  if (refreshUserInFlight) return refreshUserInFlight;

  const refreshToken = getStoredRefreshToken();
  if (!refreshToken) return null;

  refreshUserInFlight = (async () => {
    try {
      const res = await fetch(`${API_BASE}/api/v1/auth/refresh`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ refreshToken }),
      });

      if (!res.ok) {
        if (res.status === 401 || res.status === 403 || res.status === 404) {
          clearStoredAccessToken();
        }
        return null;
      }

      const json = await res.json();
      const nextAccess = json?.data?.accessToken as string | undefined;
      const nextRefresh = json?.data?.refreshToken as string | undefined;
      if (!nextAccess) return null;

      setStoredTokens(nextAccess, nextRefresh);
      return nextAccess;
    } catch {
      return null;
    } finally {
      refreshUserInFlight = null;
    }
  })();

  return refreshUserInFlight;
}

export async function fetchCurrentSession(): Promise<SessionCheckResult> {
  let token = getStoredAccessToken();
  if (!token) {
    token = await refreshUserAccessToken();
  }
  if (!token) {
    return { status: "guest", user: null };
  }

  try {
    let res = await fetch(`${API_BASE}/api/v1/auth/me`, {
      headers: { Authorization: `Bearer ${token}` },
    });

    if (res.status === 401) {
      const refreshed = await refreshUserAccessToken();
      if (refreshed) {
        res = await fetch(`${API_BASE}/api/v1/auth/me`, {
          headers: { Authorization: `Bearer ${refreshed}` },
        });
      }
    }

    if (res.ok) {
      const json = await res.json();
      if (json?.data?.user) {
        return {
          status: "authenticated",
          user: {
            id: json.data.user.id,
            email: json.data.user.email,
            authProvider: json.data.user.authProvider,
            hasPassword: Boolean(json.data.user.hasPassword),
            plan: json.data.user.plan,
            activeProfileId: json.data.user.activeProfileId,
            profiles: json.data.user.profiles,
            activeDevices: json.data.activeDevices ?? [],
          },
        };
      }
    }

    if (res.status === 401 || res.status === 403 || res.status === 404) {
      clearStoredAccessToken();
      return { status: "guest", user: null };
    }

    return { status: "offline-token", user: null };
  } catch {
    return { status: "offline-token", user: null };
  }
}

export async function logoutCurrentSession(): Promise<void> {
  const token = getStoredAccessToken();
  try {
    if (token) {
      await fetch(`${API_BASE}/api/v1/auth/logout`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
      });
    }
  } catch {
    // Clear local session even if backend is temporarily unreachable
  } finally {
    clearStoredAccessToken();
  }
}

export function useAuthSession() {
  const [session, setSession] = useState<SessionUser | null>(null);
  const [hasToken, setHasToken] = useState(false);

  useEffect(() => {
    let active = true;

    async function sync() {
      const token = getStoredAccessToken();
      if (!token) {
        if (active) {
          setHasToken(false);
          setSession(null);
        }
        return;
      }

      if (active) setHasToken(true);
      const result = await fetchCurrentSession();
      if (!active) return;

      if (result.status === "authenticated") {
        setSession(result.user);
        setHasToken(true);
      } else if (result.status === "guest") {
        setSession(null);
        setHasToken(false);
      }
    }

    void sync();

    const onAuthChange = () => {
      void sync();
    };
    window.addEventListener(AUTH_CHANGE_EVENT, onAuthChange);
    window.addEventListener("storage", onAuthChange);
    return () => {
      active = false;
      window.removeEventListener(AUTH_CHANGE_EVENT, onAuthChange);
      window.removeEventListener("storage", onAuthChange);
    };
  }, []);

  return { session, isLoggedIn: Boolean(session || hasToken) };
}
