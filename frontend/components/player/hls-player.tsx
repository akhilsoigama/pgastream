"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from "react";
import Link from "next/link";
import { Button, Chip, Dropdown, Label, Separator } from "@heroui/react";
import Hls from "hls.js";
import {
  AlertCircle,
  ArrowLeft,
  Check,
  ChevronDown,
  ChevronUp,
  FastForward,
  Loader2,
  Maximize,
  MessageSquareText,
  Minimize,
  MonitorPlay,
  Pause,
  Play,
  Radio,
  Rewind,
  RotateCcw,
  SkipForward,
  Volume1,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { cn } from "@/lib/utils";
import type { StudioContentItem } from "@/types/catalog.types";

interface QualityOption {
  index: number;
  label: string;
  height: number;
}

interface TrackOption {
  index: number;
  label: string;
}

interface HlsPlayerProps {
  src: string;
  mode: "vod" | "live";
  expiresInSeconds: number;
  title: string;
  subtitle?: string;
  backHref?: string;
  nextTitle?: StudioContentItem | null;
  moreTitles?: StudioContentItem[];
  onRefreshToken: () => Promise<string | null>;
}

function formatTime(rawSeconds: number): string {
  if (!Number.isFinite(rawSeconds) || rawSeconds < 0) return "0:00";
  const total = Math.floor(rawSeconds);
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;
  if (hours > 0) {
    return `${hours}:${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
  }
  return `${minutes}:${String(seconds).padStart(2, "0")}`;
}

export function HlsPlayer({
  src,
  mode,
  expiresInSeconds,
  title,
  subtitle,
  backHref = "/",
  nextTitle = null,
  moreTitles = [],
  onRefreshToken,
}: HlsPlayerProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const hlsRef = useRef<Hls | null>(null);
  const seekBarRef = useRef<HTMLDivElement | null>(null);
  const hideTimerRef = useRef<number | null>(null);
  const clickTimerRef = useRef<number | null>(null);

  const resumeStateRef = useRef<{ time: number; wasPaused: boolean }>({
    time: 0,
    wasPaused: false,
  });

  const [activeSrc, setActiveSrc] = useState(src);
  const [isLoading, setIsLoading] = useState(true);
  const [isPlaying, setIsPlaying] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [bufferedEnd, setBufferedEnd] = useState(0);
  const [isSeeking, setIsSeeking] = useState(false);
  const [seekPreviewTime, setSeekPreviewTime] = useState(0);
  const [showRemaining, setShowRemaining] = useState(true);

  const [volume, setVolume] = useState(1);
  const [isMuted, setIsMuted] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);

  const [controlsVisible, setControlsVisible] = useState(true);
  const [isHoveringControls, setIsHoveringControls] = useState(false);
  const [qualityMenuOpen, setQualityMenuOpen] = useState(false);
  const [tracksMenuOpen, setTracksMenuOpen] = useState(false);
  const [moreDrawerOpen, setMoreDrawerOpen] = useState(false);

  const [qualities, setQualities] = useState<QualityOption[]>([]);
  const [selectedQuality, setSelectedQuality] = useState(-1); // -1 = Auto
  const [audioTracks, setAudioTracks] = useState<TrackOption[]>([]);
  const [selectedAudioTrack, setSelectedAudioTrack] = useState(0);
  const [subtitleTracks, setSubtitleTracks] = useState<TrackOption[]>([]);
  const [selectedSubtitleTrack, setSelectedSubtitleTrack] = useState(-1); // -1 = Off

  const menuOpen = qualityMenuOpen || tracksMenuOpen || moreDrawerOpen;
  const keepControlsVisible =
    !isPlaying || isLoading || Boolean(errorMsg) || isSeeking || isHoveringControls || menuOpen;

  const scheduleHideControls = useCallback(() => {
    if (hideTimerRef.current !== null) {
      window.clearTimeout(hideTimerRef.current);
      hideTimerRef.current = null;
    }
    if (keepControlsVisible) {
      setControlsVisible(true);
      return;
    }
    hideTimerRef.current = window.setTimeout(() => {
      setControlsVisible(false);
    }, 3000);
  }, [keepControlsVisible]);

  useEffect(() => {
    setControlsVisible(true);
    scheduleHideControls();
    return () => {
      if (hideTimerRef.current !== null) window.clearTimeout(hideTimerRef.current);
    };
  }, [scheduleHideControls]);

  useEffect(() => {
    setActiveSrc(src);
  }, [src]);

  // Silent token refresh before the 15-minute signed URL expires
  useEffect(() => {
    const refreshDelayMs = Math.max(30_000, (expiresInSeconds - 180) * 1000);
    const timer = window.setTimeout(async () => {
      const video = videoRef.current;
      if (video) {
        resumeStateRef.current = {
          time: mode === "vod" && !Number.isNaN(video.currentTime) ? video.currentTime : 0,
          wasPaused: video.paused,
        };
      }
      const nextUrl = await onRefreshToken();
      if (nextUrl) {
        setActiveSrc(nextUrl);
      }
    }, refreshDelayMs);

    return () => window.clearTimeout(timer);
  }, [activeSrc, expiresInSeconds, mode, onRefreshToken]);

  // Sync HLS source, levels, audio tracks, and subtitles
  useEffect(() => {
    const video = videoRef.current;
    if (!video || !activeSrc) return;

    setIsLoading(true);
    setErrorMsg(null);
    setQualities([]);
    setSelectedQuality(-1);
    setAudioTracks([]);
    setSubtitleTracks([]);
    setSelectedSubtitleTrack(-1);

    const restoreAndPlay = () => {
      const { time, wasPaused } = resumeStateRef.current;
      if (mode === "vod" && time > 0) {
        video.currentTime = time;
      }
      resumeStateRef.current = { time: 0, wasPaused: false };
      setIsLoading(false);
      if (!wasPaused) {
        void video.play().catch(() => undefined);
      }
    };

    const syncTracks = (hls: Hls) => {
      const seenHeights = new Set<number>();
      const levelList: QualityOption[] = [];
      hls.levels.forEach((level, index) => {
        if (level.height && !seenHeights.has(level.height)) {
          seenHeights.add(level.height);
          levelList.push({ index, label: `${level.height}p`, height: level.height });
        }
      });
      levelList.sort((a, b) => b.height - a.height);
      setQualities(levelList);

      const audioList: TrackOption[] = hls.audioTracks.map((track, index) => ({
        index,
        label: track.name || track.lang?.toUpperCase() || `Audio ${index + 1}`,
      }));
      setAudioTracks(audioList);
      setSelectedAudioTrack(hls.audioTrack >= 0 ? hls.audioTrack : 0);

      const subList: TrackOption[] = hls.subtitleTracks.map((track, index) => ({
        index,
        label: track.name || track.lang?.toUpperCase() || `Subtitles ${index + 1}`,
      }));
      setSubtitleTracks(subList);
      setSelectedSubtitleTrack(hls.subtitleTrack);
    };

    if (Hls.isSupported()) {
      const hls = new Hls({
        enableWorker: true,
        lowLatencyMode: mode === "live",
      });
      hlsRef.current = hls;

      hls.loadSource(activeSrc);
      hls.attachMedia(video);

      hls.on(Hls.Events.MANIFEST_PARSED, () => {
        syncTracks(hls);
        restoreAndPlay();
      });

      hls.on(Hls.Events.AUDIO_TRACKS_UPDATED, () => syncTracks(hls));
      hls.on(Hls.Events.SUBTITLE_TRACKS_UPDATED, () => syncTracks(hls));

      hls.on(Hls.Events.ERROR, (_event, data) => {
        if (!data.fatal) return;

        if (data.type === Hls.ErrorTypes.NETWORK_ERROR) {
          setErrorMsg("Unable to load video stream. Check that the gateway is running.");
          hls.destroy();
          hlsRef.current = null;
          setIsLoading(false);
        } else if (data.type === Hls.ErrorTypes.MEDIA_ERROR) {
          hls.recoverMediaError();
        } else {
          setErrorMsg("Playback encountered an error.");
          hls.destroy();
          hlsRef.current = null;
          setIsLoading(false);
        }
      });

      return () => {
        hls.destroy();
        hlsRef.current = null;
      };
    }

    if (video.canPlayType("application/vnd.apple.mpegurl")) {
      video.src = activeSrc;
      video.addEventListener("loadedmetadata", restoreAndPlay);
      return () => {
        video.removeEventListener("loadedmetadata", restoreAndPlay);
      };
    }

    setErrorMsg("Your browser does not support video streaming.");
    setIsLoading(false);
  }, [activeSrc, mode]);

  // Keep fullscreen state in sync with browser Esc/F11
  useEffect(() => {
    const onFullscreenChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener("fullscreenchange", onFullscreenChange);
    return () => document.removeEventListener("fullscreenchange", onFullscreenChange);
  }, []);

  const togglePlay = useCallback(() => {
    const video = videoRef.current;
    if (!video || errorMsg) return;
    if (video.paused) {
      void video.play().catch(() => undefined);
    } else {
      video.pause();
    }
    setControlsVisible(true);
    scheduleHideControls();
  }, [errorMsg, scheduleHideControls]);

  const seekBy = useCallback(
    (deltaSeconds: number) => {
      const video = videoRef.current;
      if (!video || mode === "live" || !Number.isFinite(video.duration)) return;
      const target = Math.max(0, Math.min(video.duration, video.currentTime + deltaSeconds));
      video.currentTime = target;
      setCurrentTime(target);
      setControlsVisible(true);
      scheduleHideControls();
    },
    [mode, scheduleHideControls]
  );

  const toggleMute = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;
    const nextMuted = !video.muted && video.volume > 0 ? true : false;
    video.muted = nextMuted;
    if (!nextMuted && video.volume === 0) {
      video.volume = 0.6;
      setVolume(0.6);
    }
    setIsMuted(nextMuted);
    setControlsVisible(true);
    scheduleHideControls();
  }, [scheduleHideControls]);

  const toggleFullscreen = useCallback(async () => {
    const container = containerRef.current;
    if (!container) return;
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else {
        await container.requestFullscreen();
      }
    } catch {
      // Browser blocked fullscreen
    }
    setControlsVisible(true);
    scheduleHideControls();
  }, [scheduleHideControls]);

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      if (tag === "input" || tag === "textarea" || tag === "select" || target?.isContentEditable) {
        return;
      }

      if (e.key === "Escape") {
        if (moreDrawerOpen) setMoreDrawerOpen(false);
        return;
      }
      if (e.key === " " || e.key.toLowerCase() === "k") {
        e.preventDefault();
        togglePlay();
      } else if (e.key === "ArrowLeft" || e.key.toLowerCase() === "j") {
        e.preventDefault();
        seekBy(-10);
      } else if (e.key === "ArrowRight" || e.key.toLowerCase() === "l") {
        e.preventDefault();
        seekBy(10);
      } else if (e.key.toLowerCase() === "m") {
        e.preventDefault();
        toggleMute();
      } else if (e.key.toLowerCase() === "f") {
        e.preventDefault();
        void toggleFullscreen();
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [moreDrawerOpen, seekBy, toggleFullscreen, togglePlay, toggleMute]);

  useEffect(() => {
    return () => {
      if (clickTimerRef.current !== null) window.clearTimeout(clickTimerRef.current);
    };
  }, []);

  function handleVolumeChange(nextVolume: number) {
    const video = videoRef.current;
    if (!video) return;
    const clamped = Math.max(0, Math.min(1, nextVolume));
    video.volume = clamped;
    video.muted = clamped === 0;
    setVolume(clamped);
    setIsMuted(clamped === 0);
  }

  function handleSelectQuality(index: number) {
    const hls = hlsRef.current;
    if (!hls) return;
    hls.currentLevel = index;
    setSelectedQuality(index);
  }

  function handleSelectAudioTrack(index: number) {
    const hls = hlsRef.current;
    if (!hls) return;
    hls.audioTrack = index;
    setSelectedAudioTrack(index);
  }

  function handleSelectSubtitleTrack(index: number) {
    const hls = hlsRef.current;
    if (!hls) return;
    hls.subtitleTrack = index;
    setSelectedSubtitleTrack(index);
  }

  function getTimeFromClientX(clientX: number): number {
    const bar = seekBarRef.current;
    if (!bar || duration <= 0) return 0;
    const rect = bar.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    return ratio * duration;
  }

  function handleSeekPointerDown(e: ReactPointerEvent<HTMLDivElement>) {
    if (mode === "live" || duration <= 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const nextTime = getTimeFromClientX(e.clientX);
    setIsSeeking(true);
    setSeekPreviewTime(nextTime);
    setControlsVisible(true);
  }

  function handleSeekPointerMove(e: ReactPointerEvent<HTMLDivElement>) {
    if (!isSeeking || mode === "live" || duration <= 0) return;
    setSeekPreviewTime(getTimeFromClientX(e.clientX));
  }

  function handleSeekPointerUp(e: ReactPointerEvent<HTMLDivElement>) {
    if (!isSeeking) return;
    const nextTime = getTimeFromClientX(e.clientX);
    const video = videoRef.current;
    if (video) {
      video.currentTime = nextTime;
    }
    setCurrentTime(nextTime);
    setIsSeeking(false);
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // Ignore if pointer capture already released
    }
    scheduleHideControls();
  }

  function handleSurfaceClick() {
    if (moreDrawerOpen) {
      setMoreDrawerOpen(false);
      return;
    }
    if (!controlsVisible) {
      setControlsVisible(true);
      scheduleHideControls();
      return;
    }
    if (clickTimerRef.current !== null) window.clearTimeout(clickTimerRef.current);
    clickTimerRef.current = window.setTimeout(() => {
      togglePlay();
      clickTimerRef.current = null;
    }, 180);
  }

  function handleSurfaceDoubleClick() {
    if (clickTimerRef.current !== null) {
      window.clearTimeout(clickTimerRef.current);
      clickTimerRef.current = null;
    }
    void toggleFullscreen();
  }

  function handleJumpToLive() {
    const video = videoRef.current;
    const hls = hlsRef.current;
    if (!video) return;
    if (hls?.liveSyncPosition !== undefined && hls.liveSyncPosition !== null) {
      video.currentTime = hls.liveSyncPosition;
    } else if (video.seekable.length > 0) {
      video.currentTime = video.seekable.end(video.seekable.length - 1);
    }
    void video.play().catch(() => undefined);
  }

  async function handleRetry() {
    setErrorMsg(null);
    setIsLoading(true);
    const refreshed = await onRefreshToken();
    if (refreshed) {
      setActiveSrc(refreshed);
    } else {
      setErrorMsg("Could not refresh playback session.");
      setIsLoading(false);
    }
  }

  const displayTime = isSeeking ? seekPreviewTime : currentTime;
  const progressPct =
    mode === "live"
      ? 100
      : duration > 0
      ? Math.max(0, Math.min(100, (displayTime / duration) * 100))
      : 0;
  const bufferedPct =
    mode === "live"
      ? 100
      : duration > 0
      ? Math.max(0, Math.min(100, (bufferedEnd / duration) * 100))
      : 0;

  const activeQualityLabel =
    selectedQuality === -1
      ? "Auto"
      : qualities.find((q) => q.index === selectedQuality)?.label ?? "Auto";

  const timestampLabel =
    mode === "live"
      ? "LIVE"
      : duration > 0
      ? showRemaining
        ? formatTime(Math.max(0, duration - displayTime))
        : `${formatTime(displayTime)} / ${formatTime(duration)}`
      : "0:00";

  const VolumeIcon = isMuted || volume === 0 ? VolumeX : volume < 0.5 ? Volume1 : Volume2;

  return (
    <div
      ref={containerRef}
      onPointerMove={() => {
        setControlsVisible(true);
        scheduleHideControls();
      }}
      onPointerLeave={() => {
        if (!keepControlsVisible) setControlsVisible(false);
      }}
      className={cn(
        "dark relative h-full w-full overflow-hidden bg-black text-white select-none",
        !controlsVisible && isPlaying && "cursor-none"
      )}
    >
      <video
        ref={videoRef}
        playsInline
        aria-label={title}
        onClick={handleSurfaceClick}
        onDoubleClick={handleSurfaceDoubleClick}
        onPlay={() => setIsPlaying(true)}
        onPause={() => setIsPlaying(false)}
        onPlaying={() => setIsLoading(false)}
        onWaiting={() => setIsLoading(true)}
        onCanPlay={() => setIsLoading(false)}
        onLoadedMetadata={(e) => {
          const el = e.currentTarget;
          if (Number.isFinite(el.duration)) setDuration(el.duration);
        }}
        onDurationChange={(e) => {
          const el = e.currentTarget;
          if (Number.isFinite(el.duration)) setDuration(el.duration);
        }}
        onTimeUpdate={(e) => {
          const el = e.currentTarget;
          if (!isSeeking) setCurrentTime(el.currentTime);
          if (el.buffered.length > 0) {
            setBufferedEnd(el.buffered.end(el.buffered.length - 1));
          }
        }}
        className="size-full bg-black object-contain"
      />

      {/* Buffering Spinner */}
      {isLoading && !errorMsg && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/25">
          <Loader2 className="size-10 animate-spin text-white/90" />
        </div>
      )}

      {/* Error State Overlay */}
      {errorMsg && (
        <div className="absolute inset-0 z-40 flex flex-col items-center justify-center gap-4 bg-black/90 px-6 text-center">
          <AlertCircle className="size-10 text-rose-400" />
          <p className="max-w-md text-sm font-medium text-white">{errorMsg}</p>
          <div className="flex items-center gap-2.5">
            <Button
              type="button"
              variant="secondary"
              onPress={() => void handleRetry()}
              className="h-10 rounded-full bg-white px-5 text-xs font-semibold text-black hover:bg-white/90"
            >
              <RotateCcw className="size-3.5" />
              Retry Playback
            </Button>
            <Link
              href={backHref}
              className="inline-flex h-10 items-center gap-1.5 rounded-full bg-white/10 px-5 text-xs font-medium text-white hover:bg-white/20"
            >
              <ArrowLeft className="size-3.5" />
              Back
            </Link>
          </div>
        </div>
      )}

      {/* Top Gradient Header Bar */}
      <header
        onPointerEnter={() => setIsHoveringControls(true)}
        onPointerLeave={() => setIsHoveringControls(false)}
        className={cn(
          "absolute inset-x-0 top-0 z-20 flex flex-wrap items-center justify-between gap-4 bg-gradient-to-b from-black/85 via-black/45 to-transparent px-4 pt-5 pb-14 transition-opacity duration-300 sm:px-7 sm:pt-6",
          controlsVisible || keepControlsVisible
            ? "pointer-events-auto opacity-100"
            : "pointer-events-none opacity-0"
        )}
      >
        <div className="flex min-w-0 items-center gap-3 sm:gap-4">
          <Link
            href={backHref}
            aria-label="Back to home"
            className="grid size-10 shrink-0 place-items-center rounded-full text-white/90 transition hover:bg-white/12 hover:text-white"
          >
            <ArrowLeft className="size-5" strokeWidth={2.2} />
          </Link>
          <div className="min-w-0">
            <h1 className="truncate text-base font-bold tracking-tight text-white sm:text-xl">
              {title}
            </h1>
            {subtitle && (
              <p className="mt-0.5 truncate text-xs font-medium text-white/65 sm:text-[13px]">
                {subtitle}
              </p>
            )}
          </div>
        </div>

        <div className="flex items-center gap-1 sm:gap-2">
          {/* Quality Selector */}
          <Dropdown isOpen={qualityMenuOpen} onOpenChange={setQualityMenuOpen}>
            <Dropdown.Trigger className="inline-flex! h-9 items-center gap-2 rounded-lg px-2.5 text-xs font-semibold text-white/90 transition hover:bg-white/12 hover:text-white sm:px-3 sm:text-[13px]">
              <MonitorPlay className="size-[17px]" strokeWidth={1.9} />
              <span className="hidden sm:inline">Quality</span>
              <span className="font-normal text-white/60">{activeQualityLabel}</span>
            </Dropdown.Trigger>
            <Dropdown.Popover
              placement="bottom end"
              className="min-w-[168px] rounded-xl border border-white/12 bg-[#14161c]/95 p-1 text-white backdrop-blur-xl"
            >
              <Dropdown.Menu
                onAction={(key) => handleSelectQuality(Number(key))}
              >
                <Dropdown.Item
                  id="-1"
                  textValue="Auto"
                  className="rounded-lg text-xs text-white data-[hovered=true]:bg-white/10"
                >
                  <span className="flex w-full items-center justify-between gap-3">
                    <Label className="text-white">Auto</Label>
                    {selectedQuality === -1 && <Check className="size-3.5 text-white" />}
                  </span>
                </Dropdown.Item>
                {qualities.map((q) => (
                  <Dropdown.Item
                    key={q.index}
                    id={String(q.index)}
                    textValue={q.label}
                    className="rounded-lg text-xs text-white data-[hovered=true]:bg-white/10"
                  >
                    <span className="flex w-full items-center justify-between gap-3">
                      <Label className="text-white">{q.label}</Label>
                      {selectedQuality === q.index && <Check className="size-3.5 text-white" />}
                    </span>
                  </Dropdown.Item>
                ))}
              </Dropdown.Menu>
            </Dropdown.Popover>
          </Dropdown>

          {/* Audio & Subtitles Selector */}
          <Dropdown isOpen={tracksMenuOpen} onOpenChange={setTracksMenuOpen}>
            <Dropdown.Trigger className="inline-flex! h-9 items-center gap-2 rounded-lg px-2.5 text-xs font-semibold text-white/90 transition hover:bg-white/12 hover:text-white sm:px-3 sm:text-[13px]">
              <MessageSquareText className="size-[17px]" strokeWidth={1.9} />
              <span className="hidden md:inline">Audio &amp; Subtitles</span>
            </Dropdown.Trigger>
            <Dropdown.Popover
              placement="bottom end"
              className="min-w-[220px] rounded-xl border border-white/12 bg-[#14161c]/95 p-1 text-white backdrop-blur-xl"
            >
              <div className="px-2.5 pt-2 pb-1 text-[10px] font-semibold tracking-wider text-white/50 uppercase">
                Audio
              </div>
              <Dropdown.Menu
                onAction={(key) => {
                  const raw = String(key);
                  if (raw.startsWith("audio:")) {
                    handleSelectAudioTrack(Number(raw.slice(6)));
                  } else if (raw.startsWith("sub:")) {
                    handleSelectSubtitleTrack(Number(raw.slice(4)));
                  }
                }}
              >
                {(audioTracks.length > 0 ? audioTracks : [{ index: 0, label: "Default" }]).map(
                  (track) => (
                    <Dropdown.Item
                      key={`audio-${track.index}`}
                      id={`audio:${track.index}`}
                      textValue={`Audio ${track.label}`}
                      className="rounded-lg text-xs text-white data-[hovered=true]:bg-white/10"
                    >
                      <span className="flex w-full items-center justify-between gap-3">
                        <Label className="text-white">{track.label}</Label>
                        {selectedAudioTrack === track.index && (
                          <Check className="size-3.5 text-white" />
                        )}
                      </span>
                    </Dropdown.Item>
                  )
                )}
                <Separator className="my-1 bg-white/10" />
                <Dropdown.Item
                  id="sub:-1"
                  textValue="Subtitles Off"
                  className="rounded-lg text-xs text-white data-[hovered=true]:bg-white/10"
                >
                  <span className="flex w-full items-center justify-between gap-3">
                    <Label className="text-white">Subtitles: Off</Label>
                    {selectedSubtitleTrack === -1 && <Check className="size-3.5 text-white" />}
                  </span>
                </Dropdown.Item>
                {subtitleTracks.map((track) => (
                  <Dropdown.Item
                    key={`sub-${track.index}`}
                    id={`sub:${track.index}`}
                    textValue={`Subtitle ${track.label}`}
                    className="rounded-lg text-xs text-white data-[hovered=true]:bg-white/10"
                  >
                    <span className="flex w-full items-center justify-between gap-3">
                      <Label className="text-white">Subtitles: {track.label}</Label>
                      {selectedSubtitleTrack === track.index && (
                        <Check className="size-3.5 text-white" />
                      )}
                    </span>
                  </Dropdown.Item>
                ))}
              </Dropdown.Menu>
            </Dropdown.Popover>
          </Dropdown>

          {/* Up Next (real catalog title) */}
          {nextTitle && (
            <Link
              href={`/watch/${encodeURIComponent(nextTitle.id)}`}
              className="inline-flex h-9 items-center gap-2 rounded-lg px-2.5 text-xs font-semibold text-white/90 transition hover:bg-white/12 hover:text-white sm:px-3 sm:text-[13px]"
            >
              <SkipForward className="size-[17px]" strokeWidth={1.9} />
              <span className="hidden lg:inline">Up Next</span>
            </Link>
          )}
        </div>
      </header>

      {/* Bottom More Titles Drawer */}
      {moreDrawerOpen && moreTitles.length > 0 && (
        <div
          onPointerEnter={() => setIsHoveringControls(true)}
          onPointerLeave={() => setIsHoveringControls(false)}
          className="absolute inset-x-0 bottom-[108px] z-30 bg-gradient-to-t from-black/95 via-black/90 to-black/70 px-4 pt-4 pb-4 backdrop-blur-md sm:px-7"
        >
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-white">More Titles</h2>
            <Button
              type="button"
              isIconOnly
              size="sm"
              variant="ghost"
              aria-label="Close more titles"
              onPress={() => setMoreDrawerOpen(false)}
              className="size-8 rounded-full text-white/75 hover:bg-white/12 hover:text-white"
            >
              <X className="size-4" />
            </Button>
          </div>
          <div className="fy-scroll flex gap-3 overflow-x-auto pb-2">
            {moreTitles.map((item) => {
              const liveNow = item.type === "live" && (item.liveState === "LIVE" || item.isLive);
              return (
                <Link
                  key={item.id}
                  href={`/watch/${encodeURIComponent(item.id)}`}
                  onClick={() => setMoreDrawerOpen(false)}
                  className="group relative flex w-44 shrink-0 flex-col gap-1.5 rounded-xl bg-white/[0.04] p-2 transition hover:bg-white/[0.1]"
                >
                  <div className="relative aspect-video w-full overflow-hidden rounded-lg bg-[#111520]">
                    <img
                      src={item.poster}
                      alt={item.title}
                      className="size-full object-cover transition duration-300 group-hover:scale-105"
                    />
                    {liveNow && (
                      <Chip
                        size="sm"
                        variant="soft"
                        className="absolute top-1.5 left-1.5 h-5 bg-rose-600 px-1.5 text-[9px] font-bold text-white"
                      >
                        LIVE
                      </Chip>
                    )}
                  </div>
                  <p className="truncate text-xs font-semibold text-white">{item.title}</p>
                  <p className="truncate text-[11px] text-white/60">
                    {liveNow ? "Live Broadcast" : item.plan}
                  </p>
                </Link>
              );
            })}
          </div>
        </div>
      )}

      {/* Bottom Controls Gradient Bar */}
      <footer
        onPointerEnter={() => setIsHoveringControls(true)}
        onPointerLeave={() => setIsHoveringControls(false)}
        className={cn(
          "absolute inset-x-0 bottom-0 z-20 bg-gradient-to-t from-black/92 via-black/55 to-transparent px-4 pt-14 pb-4 transition-opacity duration-300 sm:px-7 sm:pb-6",
          controlsVisible || keepControlsVisible
            ? "pointer-events-auto opacity-100"
            : "pointer-events-none opacity-0"
        )}
      >
        {/* Full-Width Scrub Timeline + Timestamp */}
        <div className="mb-3 flex items-center gap-4">
          <div
            ref={seekBarRef}
            role="slider"
            tabIndex={mode === "live" ? -1 : 0}
            aria-label="Seek timeline"
            aria-valuemin={0}
            aria-valuemax={mode === "live" ? 100 : Math.floor(duration)}
            aria-valuenow={mode === "live" ? 100 : Math.floor(displayTime)}
            onPointerDown={handleSeekPointerDown}
            onPointerMove={handleSeekPointerMove}
            onPointerUp={handleSeekPointerUp}
            onKeyDown={(e) => {
              if (e.key === "ArrowLeft") {
                e.preventDefault();
                seekBy(-10);
              } else if (e.key === "ArrowRight") {
                e.preventDefault();
                seekBy(10);
              }
            }}
            className={cn(
              "group relative flex h-6 flex-1 items-center",
              mode === "live" ? "cursor-default" : "cursor-pointer touch-none"
            )}
          >
            <div className="relative h-[3px] w-full rounded-full bg-white/25 transition-all group-hover:h-[5px]">
              {/* Buffered Progress */}
              <div
                className="absolute inset-y-0 left-0 rounded-full bg-white/40"
                style={{ width: `${bufferedPct}%` }}
              />
              {/* Played Progress */}
              <div
                className={cn(
                  "absolute inset-y-0 left-0 rounded-full",
                  mode === "live" ? "bg-rose-500" : "bg-white"
                )}
                style={{ width: `${progressPct}%` }}
              />
              {/* Circular Thumb */}
              {mode === "vod" && (
                <span
                  className="pointer-events-none absolute top-1/2 size-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white shadow-[0_0_12px_rgba(255,255,255,0.65)] transition-transform group-hover:scale-125"
                  style={{ left: `${progressPct}%` }}
                />
              )}
            </div>
          </div>

          {mode === "live" ? (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onPress={handleJumpToLive}
              className="h-7 shrink-0 gap-1.5 rounded-full bg-rose-500/20 px-2.5 text-[11px] font-bold tracking-wider text-rose-300 hover:bg-rose-500/30"
            >
              <Radio className="size-3 animate-pulse" />
              {timestampLabel}
            </Button>
          ) : (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              aria-label="Toggle remaining or total time"
              onPress={() => setShowRemaining((prev) => !prev)}
              className="h-7 shrink-0 min-w-0 rounded-md px-1.5 text-xs font-semibold tracking-wide text-white/95 tabular-nums hover:bg-white/10 sm:text-[13px]"
            >
              {timestampLabel}
            </Button>
          )}
        </div>

        {/* Control Buttons Row */}
        <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2">
          {/* Left: Skip Back / Play / Skip Forward / Volume */}
          <div className="flex items-center gap-1 sm:gap-2.5">
            {mode === "vod" && (
              <Button
                type="button"
                variant="ghost"
                aria-label="Rewind 10 seconds"
                onPress={() => seekBy(-10)}
                className="h-10 min-w-0 gap-1 rounded-full px-2.5 text-white/90 hover:bg-white/12 hover:text-white"
              >
                <Rewind className="size-5 fill-current" />
                <span className="text-[11px] font-bold tabular-nums">10</span>
              </Button>
            )}

            <Button
              type="button"
              isIconOnly
              variant="ghost"
              aria-label={isPlaying ? "Pause" : "Play"}
              onPress={togglePlay}
              className="size-11 rounded-full text-white hover:bg-white/12"
            >
              {isPlaying ? (
                <Pause className="size-6 fill-current" />
              ) : (
                <Play className="size-6 translate-x-0.5 fill-current" />
              )}
            </Button>

            {mode === "vod" && (
              <Button
                type="button"
                variant="ghost"
                aria-label="Forward 10 seconds"
                onPress={() => seekBy(10)}
                className="h-10 min-w-0 gap-1 rounded-full px-2.5 text-white/90 hover:bg-white/12 hover:text-white"
              >
                <span className="text-[11px] font-bold tabular-nums">10</span>
                <FastForward className="size-5 fill-current" />
              </Button>
            )}

            <div className="group/vol flex items-center gap-1.5">
              <Button
                type="button"
                isIconOnly
                variant="ghost"
                aria-label={isMuted || volume === 0 ? "Unmute" : "Mute"}
                onPress={toggleMute}
                className="size-10 rounded-full text-white/90 hover:bg-white/12 hover:text-white"
              >
                <VolumeIcon className="size-5" />
              </Button>
              <input
                type="range"
                aria-label="Volume"
                min={0}
                max={1}
                step={0.05}
                value={isMuted ? 0 : volume}
                onChange={(e) => handleVolumeChange(Number(e.target.value))}
                className="hidden h-1 w-0 cursor-pointer appearance-none rounded-full bg-white/30 accent-white opacity-0 transition-all duration-200 group-hover/vol:w-20 group-hover/vol:opacity-100 focus:w-20 focus:opacity-100 sm:block"
              />
            </div>
          </div>

          {/* Center: More Titles Trigger (matches Episodes ^ slot) */}
          <div className="flex justify-center">
            {moreTitles.length > 0 && (
              <Button
                type="button"
                variant="ghost"
                onPress={() => setMoreDrawerOpen((prev) => !prev)}
                className="h-9 gap-1.5 rounded-full px-3.5 text-xs font-semibold text-white/75 hover:bg-white/10 hover:text-white sm:text-[13px]"
              >
                <span>More Titles</span>
                {moreDrawerOpen ? (
                  <ChevronDown className="size-4" />
                ) : (
                  <ChevronUp className="size-4" />
                )}
              </Button>
            )}
          </div>

          {/* Right: Fullscreen Toggle */}
          <div className="flex items-center justify-end">
            <Button
              type="button"
              isIconOnly
              variant="ghost"
              aria-label={isFullscreen ? "Exit fullscreen" : "Enter fullscreen"}
              onPress={() => void toggleFullscreen()}
              className="size-10 rounded-full text-white/90 hover:bg-white/12 hover:text-white"
            >
              {isFullscreen ? <Minimize className="size-5" /> : <Maximize className="size-5" />}
            </Button>
          </div>
        </div>
      </footer>
    </div>
  );
}
