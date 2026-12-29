"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { Button, buttonVariants } from "@heroui/react";
import { AlertCircle, ArrowLeft, Crown, Lock, Radio, RotateCcw } from "lucide-react";
import { LoadingState } from "@/components/common/loading-state";
import { HlsPlayer } from "@/components/player/hls-player";
import {
  PlaybackApiError,
  requestPlaybackAccess,
  type PlaybackAccess,
} from "@/lib/catalog-client";
import { cn } from "@/lib/utils";
import { usePublicCatalogQuery } from "@/queries/use-public-catalog";

export default function WatchPage() {
  const params = useParams<{ id: string }>();
  const contentId = params?.id ? decodeURIComponent(String(params.id)) : "";
  const catalogQuery = usePublicCatalogQuery();

  const [access, setAccess] = useState<PlaybackAccess | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorState, setErrorState] = useState<{ status: number; message: string } | null>(null);

  const loadPlayback = useCallback(async (silent = false) => {
    if (!contentId) return;
    if (!silent) {
      setLoading(true);
      setErrorState(null);
    }
    try {
      const data = await requestPlaybackAccess(contentId, false);
      setAccess(data);
      setErrorState(null);
    } catch (err) {
      if (err instanceof PlaybackApiError) {
        setErrorState({ status: err.status, message: err.message });
      } else {
        setErrorState({
          status: 500,
          message: err instanceof Error ? err.message : "Could not load stream.",
        });
      }
    } finally {
      if (!silent) setLoading(false);
    }
  }, [contentId]);

  useEffect(() => {
    void loadPlayback(false);
  }, [loadPlayback]);

  const isWaitingForLiveStart =
    errorState?.status === 409 && /starting/i.test(errorState.message);

  // Auto-poll every 3s while a live channel is in STARTING state
  useEffect(() => {
    if (!isWaitingForLiveStart) return;
    const timer = window.setInterval(() => {
      void loadPlayback(true);
    }, 3000);
    return () => window.clearInterval(timer);
  }, [isWaitingForLiveStart, loadPlayback]);

  const handleRefreshToken = useCallback(async (): Promise<string | null> => {
    try {
      const refreshed = await requestPlaybackAccess(contentId, true);
      setAccess(refreshed);
      return refreshed.playbackUrl;
    } catch (err) {
      if (err instanceof PlaybackApiError) {
        setErrorState({ status: err.status, message: err.message });
      }
      return null;
    }
  }, [contentId]);

  const moreTitles = useMemo(
    () => (catalogQuery.data ?? []).filter((item) => item.id !== contentId),
    [catalogQuery.data, contentId]
  );
  const nextTitle = moreTitles[0] ?? null;

  if (loading) {
    return (
      <div className="fixed inset-0 flex items-center justify-center bg-black text-white">
        <LoadingState label="Preparing video..." />
      </div>
    );
  }

  if (errorState || !access) {
    return (
      <div className="fixed inset-0 flex flex-col items-center justify-center bg-black px-6 text-center text-white">
        <Link
          href="/"
          className={cn(
            buttonVariants({ variant: "ghost", size: "sm" }),
            "absolute top-6 left-6 h-10 gap-2 rounded-full bg-white/[0.08] px-4 text-xs font-medium text-white hover:bg-white/15"
          )}
        >
          <ArrowLeft className="size-4" />
          Back
        </Link>

        <div className="flex max-w-md flex-col items-center gap-4">
          {isWaitingForLiveStart ? (
            <Radio className="size-10 animate-pulse text-rose-400" />
          ) : errorState?.status === 401 ? (
            <Lock className="size-10 text-blue-400" />
          ) : errorState?.status === 403 ? (
            <Crown className="size-10 text-amber-400" />
          ) : (
            <AlertCircle className="size-10 text-rose-400" />
          )}
          <div className="space-y-1.5">
            <h1 className="text-xl font-bold text-white">
              {isWaitingForLiveStart
                ? "Starting live broadcast..."
                : errorState?.status === 401
                ? "Sign in to watch"
                : errorState?.status === 403
                ? "Upgrade required"
                : errorState?.status === 409
                ? "Stream unavailable right now"
                : "Unable to play this title"}
            </h1>
            <p className="text-sm text-white/60">
              {isWaitingForLiveStart
                ? "We are connecting to the live feed. Playback will start automatically."
                : errorState?.message || "Please try again shortly."}
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2.5">
            {errorState?.status === 401 ? (
              <Link
                href="/login"
                className="inline-flex h-10 items-center rounded-full bg-gradient-to-r from-[#095ae5] to-[#e11d74] px-6 text-sm font-semibold text-white hover:brightness-110"
              >
                Sign in
              </Link>
            ) : (
              <Button
                type="button"
                onPress={() => void loadPlayback()}
                className="h-10 rounded-full bg-white px-5 text-sm font-semibold text-black hover:bg-white/90"
              >
                <RotateCcw className="size-4" />
                Try Again
              </Button>
            )}
            <Link
              href="/"
              className={cn(
                buttonVariants({ variant: "outline" }),
                "h-10 rounded-full border-white/20 px-5 text-sm font-medium text-white hover:bg-white/10"
              )}
            >
              Browse Titles
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <main className="fixed inset-0 bg-black text-white">
      <HlsPlayer
        src={access.playbackUrl}
        mode={access.mode}
        expiresInSeconds={access.expiresInSeconds}
        title={access.title}
        subtitle={`${access.mode === "live" ? "Live Broadcast" : "Movie"} · ${access.plan} plan`}
        backHref="/"
        nextTitle={nextTitle}
        moreTitles={moreTitles}
        onRefreshToken={handleRefreshToken}
      />
    </main>
  );
}
