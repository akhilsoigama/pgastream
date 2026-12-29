"use client";

import {
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import {
  Button,
  Chip,
  Dropdown,
  Input,
  Label,
  ListBox,
  Modal,
  Select,
  Separator,
  Table,
  Tabs,
  TextField,
} from "@heroui/react";
import { zodResolver } from "@hookform/resolvers/zod";
import {
  AnimatePresence,
  MotionConfig,
  animate,
  motion,
  useAnimate,
  useMotionValue,
  useReducedMotion,
  useSpring,
} from "motion/react";
import {
  AlertCircle,
  ArrowUpRight,
  Bell,
  Check,
  Clapperboard,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  FileVideo,
  Film,
  Flag,
  ImagePlus,
  KeyRound,
  LayoutDashboard,
  Loader2,
  LogOut,
  Moon,
  MoreHorizontal,
  Palette,
  Plus,
  Radio,
  RefreshCw,
  RotateCcw,
  Search,
  Settings,
  Sun,
  Trash2,
  Upload,
  UserRound,
} from "lucide-react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { FERNLY_STUDIO_STYLES } from "@/components/admin/fernly-studio-styles";
import { EmptyState } from "@/components/common/empty-state";
import { LoadingState } from "@/components/common/loading-state";
import { FormCheckbox, FormInput, FormSelect } from "@/components/form";
import { LogoutConfirmDialog } from "@/components/ui/logout-confirm-dialog";
import {
  CONTENT_TYPE_OPTIONS,
  PLAN_BADGE_STYLES,
  PLAN_FILTER_OPTIONS,
  PLAN_TIER_OPTIONS,
  RAIL_LABELS,
  RAIL_PLACEMENT_OPTIONS,
  TYPE_LABELS,
} from "@/constants/studio.constants";
import { useDebounce } from "@/hooks/use-debounce";
import { useDisclosure } from "@/hooks/use-disclosure";
import { logoutAdminSession } from "@/lib/admin-auth-client";
import {
  abortMovieUpload,
  uploadMovieMultipart,
  uploadPosterThumbnail,
  type MultipartUploadProgress,
} from "@/lib/admin-catalog-client";
import { cn } from "@/lib/utils";
import {
  ADMIN_CATALOG_QUERY_KEY,
  useActiveJobProgressQuery,
  useAdminCatalogQuery,
  useCreateCatalogMutation,
  useDeleteCatalogMutation,
  useRetryTranscodeMutation,
  useRotateStreamKeyMutation,
  useToggleLiveMutation,
} from "@/queries/use-admin-catalog";
import { useAdminSessionQuery } from "@/queries/use-admin-session";
import { createContentSchema, type CreateContentFormValues } from "@/schemas/catalog.schema";
import type { SubscriptionPlan } from "@/types/auth.types";
import type { ContentType, JobProgressData, StudioContentItem } from "@/types/catalog.types";
import { getInitial } from "@/utils/format.utils";

type StudioTab = "overview" | "catalog" | "live" | "settings";
type StudioTheme = "light" | "dark";

const THEME_STORAGE_KEY = "pgastream_studio_theme";
const ACCENT_STORAGE_KEY = "pgastream_studio_accent";

const ACCENTS = [
  { id: "#1d7347", label: "Forest" },
  { id: "#1f4fa8", label: "Ocean" },
  { id: "#0f766e", label: "Teal" },
  { id: "#b1491d", label: "Ember" },
] as const;

const RTMP_SERVER_URL =
  process.env.NEXT_PUBLIC_RTMP_INGEST_URL || "rtmp://127.0.0.1:1935/live";

const POSTER_PRESETS = [
  { label: "Action", path: "/images/poster-vertical-action.jpg" },
  { label: "Drama", path: "/images/poster-vertical-drama.jpg" },
  { label: "Comedy", path: "/images/poster-vertical-comedy.jpg" },
  { label: "Mystery", path: "/images/poster-vertical-mystery.jpg" },
  { label: "Thriller", path: "/images/poster-thriller.jpg" },
  { label: "Sci-Fi", path: "/images/poster-scifi.jpg" },
  { label: "Cricket", path: "/images/poster-cricket.jpg" },
  { label: "Stadium", path: "/images/hero-stadium.jpg" },
] as const;

const NAV_MAIN: { id: StudioTab; label: string; icon: typeof LayoutDashboard }[] = [
  { id: "overview", label: "Dashboard", icon: LayoutDashboard },
  { id: "catalog", label: "Catalog", icon: Clapperboard },
  { id: "live", label: "Live Streams", icon: Radio },
];

const NAV_GENERAL: { id: StudioTab; label: string; icon: typeof Settings }[] = [
  { id: "settings", label: "Settings", icon: Settings },
];

const E_OUT: [number, number, number, number] = [0.22, 1, 0.36, 1];
const E_INOUT: [number, number, number, number] = [0.65, 0, 0.35, 1];

function getPlanBadgeClass(plan: SubscriptionPlan, isDark: boolean): string {
  if (isDark) return PLAN_BADGE_STYLES[plan];
  if (plan === "VIP") {
    return "border border-amber-500/30 bg-amber-50 text-amber-800";
  }
  if (plan === "PREMIUM") {
    return "border border-violet-500/30 bg-violet-50 text-violet-800";
  }
  return "border border-black/10 bg-[#eef1ef] text-[#3f4842]";
}

function formatFileSize(bytes: number): string {
  if (bytes >= 1024 * 1024 * 1024) {
    return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function getStatusMeta(
  item: StudioContentItem,
  progressPercent?: number
): { label: string; className: string; dotClassName: string } {
  if (item.type === "live") {
    if (item.liveState === "STARTING") {
      return {
        label: "Starting",
        className: "bg-amber-500/15 text-amber-600 dark:text-amber-300",
        dotClassName: "bg-amber-500 animate-pulse",
      };
    }
    if (item.liveState === "LIVE" || item.isLive) {
      return {
        label: "Live",
        className: "bg-rose-500/15 text-rose-600 dark:text-rose-300",
        dotClassName: "bg-rose-500 animate-pulse",
      };
    }
    return {
      label: "Offline",
      className: "bg-black/8 text-[#646d67] dark:bg-white/10 dark:text-slate-300",
      dotClassName: "bg-[#8d9a92]",
    };
  }

  switch (item.status) {
    case "READY":
      return {
        label: "Ready",
        className: "bg-[var(--fy-soft)] text-[var(--fy-text)]",
        dotClassName: "bg-[var(--fy-700)]",
      };
    case "PROCESSING":
    case "TRANSCODING":
      return {
        label: progressPercent !== undefined ? `Processing ${progressPercent}%` : "Processing",
        className: "bg-amber-500/15 text-amber-700 dark:text-amber-300",
        dotClassName: "bg-amber-500 animate-pulse",
      };
    case "UPLOADING":
      return {
        label: "Uploading",
        className: "bg-blue-500/15 text-blue-700 dark:text-blue-300",
        dotClassName: "bg-blue-500 animate-pulse",
      };
    case "FAILED":
      return {
        label: "Failed",
        className: "bg-[var(--fy-rose-bg)] text-[var(--fy-rose)]",
        dotClassName: "bg-[var(--fy-rose)]",
      };
    default:
      return {
        label: "Draft",
        className: "bg-black/8 text-[#646d67] dark:bg-white/10 dark:text-slate-300",
        dotClassName: "bg-[#8d9a92]",
      };
  }
}

function useCountUp(to: number): number {
  const reduce = useReducedMotion();
  const [value, setValue] = useState(reduce ? to : 0);
  const current = useRef(reduce ? to : 0);

  useEffect(() => {
    if (reduce) {
      current.current = to;
      setValue(to);
      return;
    }
    const controls = animate(current.current, to, {
      duration: 0.9,
      ease: E_OUT,
      onUpdate: (x) => {
        current.current = x;
        setValue(x);
      },
    });
    return () => controls.stop();
  }, [to, reduce]);

  return Math.round(value);
}

function MagneticButton({
  children,
  className,
  onPress,
  isDisabled,
}: {
  children: ReactNode;
  className?: string;
  onPress: () => void;
  isDisabled?: boolean;
}) {
  const reduce = useReducedMotion();
  const mx = useMotionValue(0);
  const my = useMotionValue(0);
  const x = useSpring(mx, { stiffness: 260, damping: 26, mass: 0.6 });
  const y = useSpring(my, { stiffness: 260, damping: 26, mass: 0.6 });

  return (
    <motion.div
      style={{ x, y }}
      onPointerMove={(e) => {
        if (reduce || e.pointerType !== "mouse" || isDisabled) return;
        const r = e.currentTarget.getBoundingClientRect();
        mx.set((e.clientX - r.left - r.width / 2) * 0.22);
        my.set((e.clientY - r.top - r.height / 2) * 0.28);
      }}
      onPointerLeave={() => {
        mx.set(0);
        my.set(0);
      }}
    >
      <Button
        type="button"
        isDisabled={isDisabled}
        onPress={onPress}
        className={cn(
          "h-11 rounded-full px-5 text-sm font-medium whitespace-nowrap transition-colors",
          className
        )}
      >
        {children}
      </Button>
    </motion.div>
  );
}

function StatCard({
  title,
  value,
  note,
  hero,
  area,
  onOpen,
}: {
  title: string;
  value: number;
  note: string;
  hero?: boolean;
  area: string;
  onOpen: () => void;
}) {
  const count = useCountUp(value);
  return (
    <motion.article
      style={{ gridArea: area }}
      whileHover={{ y: -3, transition: { duration: 0.35, ease: E_OUT } }}
      className={cn(
        "relative flex min-h-[150px] min-w-0 flex-col rounded-[20px] p-4 sm:p-5 xl:min-h-[164px]",
        hero ? "fy-hero" : "fy-card"
      )}
    >
      <div className="flex items-start justify-between gap-2.5">
        <h2 className="text-[14.5px] font-medium tracking-[-0.015em] sm:text-[16px]">{title}</h2>
        <Button
          type="button"
          variant="ghost"
          isIconOnly
          aria-label={`Open ${title}`}
          onPress={onOpen}
          className={cn(
            "size-8 min-w-0 shrink-0 rounded-full p-0 transition-transform duration-300 hover:rotate-45 sm:size-9",
            hero
              ? "bg-[#f1f8f3] text-[var(--fy-950)] hover:bg-[var(--fy-400)]"
              : "border border-current/70 bg-transparent hover:bg-[var(--fy-fg)] hover:text-[var(--fy-card)]"
          )}
        >
          <ArrowUpRight className="size-4 sm:size-[18px]" />
        </Button>
      </div>
      <p className="mb-1.5 mt-auto pt-3 text-[40px] font-semibold leading-none tracking-[-0.04em] tabular-nums sm:text-[46px]">
        {count}
      </p>
      <p
        className={cn(
          "text-[12px] sm:text-[13px]",
          hero ? "text-[#b9e6cb]" : "fy-text-muted"
        )}
      >
        {note}
      </p>
    </motion.article>
  );
}

interface BarDatum {
  short: string;
  label: string;
  count: number;
  pct: number;
  kind: "plan" | "mid" | "light" | "dark";
}

function CatalogBarsCard({ items }: { items: StudioContentItem[] }) {
  const cardRef = useRef<HTMLElement | null>(null);
  const barRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const tipRef = useRef<HTMLDivElement | null>(null);
  const [sel, setSel] = useState(0);
  const [pos, setPos] = useState({ x: 0, y: 0 });
  const [ready, setReady] = useState(false);

  const bars = useMemo<BarDatum[]>(() => {
    const total = Math.max(1, items.length);
    const raw: { short: string; label: string; count: number; baseKind: BarDatum["kind"] }[] = [
      { short: "M", label: "Movies", count: items.filter((i) => i.type === "movie").length, baseKind: "dark" },
      { short: "S", label: "Series", count: items.filter((i) => i.type === "series").length, baseKind: "mid" },
      { short: "L", label: "Live", count: items.filter((i) => i.type === "live").length, baseKind: "light" },
      { short: "F", label: "Free", count: items.filter((i) => i.plan === "FREE").length, baseKind: "mid" },
      { short: "V", label: "VIP", count: items.filter((i) => i.plan === "VIP").length, baseKind: "light" },
      { short: "P", label: "Premium", count: items.filter((i) => i.plan === "PREMIUM").length, baseKind: "dark" },
      { short: "T", label: "Top 10", count: items.filter((i) => i.top10).length, baseKind: "mid" },
    ];
    return raw.map((r) => ({
      short: r.short,
      label: r.label,
      count: r.count,
      pct: items.length === 0 ? 0 : Math.round((r.count / total) * 100),
      kind: r.count === 0 ? "plan" : r.baseKind,
    }));
  }, [items]);

  useLayoutEffect(() => {
    const place = () => {
      const c = cardRef.current;
      const b = barRefs.current[sel];
      const t = tipRef.current;
      if (!c || !b || !t) return;
      const cr = c.getBoundingClientRect();
      const br = b.getBoundingClientRect();
      setPos({
        x: br.left + br.width / 2 - cr.left - t.offsetWidth / 2,
        y: br.top - cr.top - t.offsetHeight - 12,
      });
    };
    place();
    const c = cardRef.current;
    if (!c) return;
    const ro = new ResizeObserver(place);
    ro.observe(c);
    return () => ro.disconnect();
  }, [sel, ready, bars]);

  useEffect(() => {
    const timer = window.setTimeout(() => setReady(true), 250);
    return () => window.clearTimeout(timer);
  }, []);

  const active = bars[sel] ?? bars[0];

  return (
    <motion.section
      ref={cardRef}
      style={{ gridArea: "an" }}
      aria-label="Catalog Breakdown"
      className="fy-card relative flex min-w-0 flex-col rounded-[20px] p-4 sm:p-5"
    >
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-[18px] font-medium tracking-[-0.02em]">Catalog Breakdown</h2>
        <span className="fy-text-faint text-xs">By type, plan &amp; featured</span>
      </div>
      <ol className="mt-6 grid min-h-[170px] flex-1 grid-cols-7 gap-2 sm:gap-3 xl:min-h-[156px]">
        {bars.map((bar, i) => {
          const barHeight = bar.count === 0 ? 28 : Math.max(24, bar.pct);
          return (
            <li key={bar.label} className="grid min-w-0 grid-rows-[1fr_auto] gap-2.5">
              <button
                ref={(el) => {
                  barRefs.current[i] = el;
                }}
                type="button"
                aria-label={`${bar.label}: ${bar.count} titles (${bar.pct}%)`}
                onPointerEnter={() => setSel(i)}
                onFocus={() => setSel(i)}
                onClick={() => setSel(i)}
                style={{ height: `${barHeight}%` }}
                className="relative min-h-10 w-full cursor-pointer self-end overflow-hidden rounded-full outline-none focus-visible:ring-2 focus-visible:ring-[var(--fy-600)]"
              >
                <motion.span
                  initial={{ y: "101%" }}
                  animate={{ y: "0%" }}
                  transition={{ duration: 0.75, ease: E_OUT, delay: 0.1 + i * 0.05 }}
                  className={cn(
                    "absolute inset-0 rounded-[inherit] transition-[filter] hover:brightness-110",
                    bar.kind === "plan"
                      ? "fy-hatch"
                      : bar.kind === "mid"
                      ? "bg-[var(--fy-700)]"
                      : bar.kind === "light"
                      ? "bg-[var(--fy-400)]"
                      : "bg-[var(--fy-strong)]"
                  )}
                />
              </button>
              <span
                aria-hidden="true"
                className={cn(
                  "truncate text-center text-xs",
                  sel === i ? "font-semibold" : "fy-text-faint"
                )}
              >
                {bar.label}
              </span>
            </li>
          );
        })}
      </ol>
      <motion.div
        ref={tipRef}
        aria-hidden="true"
        animate={{ x: pos.x, y: pos.y, opacity: ready ? 1 : 0 }}
        transition={{ duration: 0.28, ease: E_OUT }}
        className="fy-stem pointer-events-none absolute left-0 top-0 z-[2] whitespace-nowrap rounded-[7px] border border-[var(--fy-border)] bg-[var(--fy-card)] px-2.5 py-1 text-[11px] font-semibold shadow-sm"
      >
        {active.label}: {active.count} ({active.pct}%)
      </motion.div>
    </motion.section>
  );
}

function ReadinessGauge({
  ready,
  processing,
  pending,
}: {
  ready: number;
  processing: number;
  pending: number;
}) {
  const raw = useId();
  const pid = `fy-hatch-${raw.replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const total = Math.max(1, ready + processing + pending);
  const readyPct = ready + processing + pending === 0 ? 0 : Math.round((ready / total) * 100);
  const displayedPct = useCountUp(readyPct);

  const share = (count: number) =>
    ready + processing + pending === 0 ? 0 : (count / total) * 100;

  let offset = 0;
  const segs = (
    [
      { k: "ready", len: share(ready), stroke: "var(--fy-700)" },
      { k: "processing", len: share(processing), stroke: "var(--fy-strong)" },
      { k: "pending", len: share(pending), stroke: `url(#${pid})` },
    ] as const
  ).map((s) => {
    const seg = { ...s, off: -offset };
    offset += s.len;
    return seg;
  });

  const arcPath = "M32 120a98 98 0 0 1 196 0";

  return (
    <div className="relative mx-auto mt-3 grid w-full max-w-[290px] flex-1 place-items-end">
      <svg viewBox="0 0 260 142" className="h-auto w-full overflow-visible" aria-hidden="true">
        <defs>
          <pattern id={pid} patternUnits="userSpaceOnUse" width="8" height="8">
            <rect width="8" height="8" style={{ fill: "var(--fy-card)" }} />
            <path d="M-2 2l4-4M0 8l8-8M6 10l4-4" style={{ stroke: "var(--fy-hatch)", strokeWidth: 2 }} />
          </pattern>
        </defs>
        <path
          d={arcPath}
          pathLength={100}
          fill="none"
          strokeWidth={44}
          strokeLinecap="round"
          style={{ stroke: "var(--fy-muted)" }}
        />
        {[...segs].reverse().map((s, i) => (
          <motion.path
            key={s.k}
            d={arcPath}
            pathLength={100}
            fill="none"
            strokeWidth={44}
            strokeLinecap="round"
            style={{ stroke: s.stroke }}
            initial={{ strokeDasharray: "0 100", strokeDashoffset: 0, opacity: 0 }}
            animate={{
              strokeDasharray: `${s.len} 100`,
              strokeDashoffset: s.off,
              opacity: s.len < 0.5 ? 0 : 1,
            }}
            transition={{ duration: 0.9, ease: E_INOUT, delay: 0.15 + (2 - i) * 0.06 }}
          />
        ))}
      </svg>
      <p className="absolute inset-x-0 bottom-0 grid justify-items-center">
        <span className="text-[44px] font-semibold leading-none tracking-[-0.05em] tabular-nums xl:text-[48px]">
          {displayedPct}%
        </span>
        <span className="fy-text-muted mt-1 text-[13px]">Ready to Stream</span>
      </p>
    </div>
  );
}

function SidebarNav({
  activeTab,
  onSelect,
  catalogCount,
  liveCount,
  readyPct,
  workspaceEmail,
}: {
  activeTab: StudioTab;
  onSelect: (tab: StudioTab) => void;
  catalogCount: number;
  liveCount: number;
  readyPct: number;
  workspaceEmail: string;
}) {
  const reduce = useReducedMotion();
  const [railRef, animateRail] = useAnimate<HTMLSpanElement>();
  const refs = useRef<Partial<Record<StudioTab, HTMLButtonElement | null>>>({});
  const lastY = useRef<number | null>(null);

  useLayoutEffect(() => {
    const el = refs.current[activeTab];
    const rail = railRef.current;
    if (!el || !rail) return;
    const y = el.offsetTop + (el.offsetHeight - 40) / 2;
    if (lastY.current === null || reduce) {
      animateRail(rail, { y, opacity: 1 }, { duration: 0 });
    } else {
      animateRail(rail, { y }, { duration: 0.4, ease: E_INOUT });
    }
    lastY.current = y;
  }, [activeTab, reduce, animateRail, railRef]);

  const renderGroup = (
    title: string,
    items: { id: StudioTab; label: string; icon: typeof LayoutDashboard }[],
    mt?: boolean
  ) => (
    <nav className={mt ? "mt-5" : ""} aria-label={title}>
      <p className="fy-text-faint px-7 pb-3 text-xs font-medium uppercase tracking-[0.06em]">
        {title}
      </p>
      <ul>
        {items.map((item) => {
          const active = item.id === activeTab;
          const Icon = item.icon;
          return (
            <li key={item.id}>
              <Button
                ref={(el) => {
                  refs.current[item.id] = el;
                }}
                type="button"
                variant="ghost"
                fullWidth
                aria-current={active ? "page" : undefined}
                onPress={() => onSelect(item.id)}
                className={cn(
                  "h-11 justify-start gap-3.5 rounded-none bg-transparent px-7 text-[15px] hover:bg-transparent",
                  active
                    ? "font-semibold text-[var(--fy-fg)]"
                    : "font-normal text-[var(--fy-fg-muted)] hover:text-[var(--fy-fg)]"
                )}
              >
                <Icon
                  className={cn("size-5 shrink-0", active && "text-[var(--fy-mark)]")}
                  strokeWidth={1.8}
                />
                <span className="truncate">{item.label}</span>
                {item.id === "catalog" && (
                  <span className="ml-auto rounded-md bg-[var(--fy-950)] px-[7px] py-0.5 text-[10.5px] font-semibold text-[#f0f7f2] tabular-nums">
                    {catalogCount}
                  </span>
                )}
                {item.id === "live" && liveCount > 0 && (
                  <span className="ml-auto rounded-md bg-rose-600 px-[7px] py-0.5 text-[10.5px] font-semibold text-white tabular-nums">
                    {liveCount}
                  </span>
                )}
              </Button>
            </li>
          );
        })}
      </ul>
    </nav>
  );

  return (
    <motion.aside
      initial={{ opacity: 0, x: -18 }}
      animate={{ opacity: 1, x: 0 }}
      transition={{ duration: 0.55, ease: E_OUT }}
      className="fy-surface fy-scroll hidden h-full w-[228px] flex-none flex-col overflow-y-auto overscroll-contain rounded-[26px] pb-[18px] pt-[22px] lg:flex xl:w-[252px]"
    >
      <div className="flex items-center gap-3 px-[26px]">
        <span className="grid size-10 shrink-0 place-items-center rounded-[12px] bg-[var(--fy-700)] text-[#f2f8f4]">
          <Clapperboard className="size-5" strokeWidth={2} />
        </span>
        <div className="min-w-0">
          <p className="truncate text-[20px] font-semibold leading-tight tracking-[-0.03em]">
            PgaStream
          </p>
          <p className="fy-text-faint truncate text-[11px] font-medium">Studio</p>
        </div>
      </div>

      <div className="relative mt-8">
        <span
          ref={railRef}
          aria-hidden="true"
          className="pointer-events-none absolute left-0 top-0 z-[1] h-10 w-[5px] origin-center rounded-r-md bg-[var(--fy-700)] opacity-0"
        />
        {renderGroup("Menu", NAV_MAIN)}
        {renderGroup("General", NAV_GENERAL, true)}
      </div>

      <div className="mt-6 px-4">
        <Link
          href="/"
          className="fy-text-muted flex h-10 items-center justify-between rounded-xl border border-[var(--fy-border)] px-3.5 text-xs font-medium transition hover:bg-[var(--fy-soft)] hover:text-[var(--fy-fg)]"
        >
          <span>View Storefront</span>
          <ExternalLink className="size-3.5" />
        </Link>
      </div>

      <div className="fy-swirl mx-[18px] mt-auto rounded-[20px] px-4 pb-4 pt-[18px]">
        <span className="grid size-[26px] place-items-center rounded-full bg-[#eef6f1] text-[#071a10]">
          <Flag className="size-3.5" strokeWidth={2} />
        </span>
        <p className="mt-3 max-w-[10em] text-[18px] font-semibold leading-[1.15] tracking-[-0.02em]">
          Catalog readiness
        </p>
        <p className="mt-1.5 text-xs text-[#b9d4c3]">
          {readyPct}% ready · {liveCount} live now
        </p>
        <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-[rgb(238_246_241/0.18)]">
          <motion.div
            className="h-full origin-left rounded-full bg-[#eef6f1]"
            initial={{ scaleX: 0 }}
            animate={{ scaleX: readyPct / 100 }}
            transition={{ duration: 0.8, ease: E_OUT }}
          />
        </div>
        <Button
          type="button"
          fullWidth
          onPress={() => onSelect("catalog")}
          className="mt-4 h-10 rounded-full bg-[var(--fy-800)] text-[13.5px] font-semibold text-[#eef6f1] hover:bg-[var(--fy-700)]"
        >
          Open catalog
        </Button>
        <p className="mt-3 truncate text-center text-[11px] text-[#b9d4c3]/80">{workspaceEmail}</p>
      </div>
    </motion.aside>
  );
}

export default function AdminStudioPage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const sessionQuery = useAdminSessionQuery();
  const isAuthenticated = sessionQuery.data?.status === "authenticated";

  const catalogQuery = useAdminCatalogQuery(isAuthenticated);
  const progressQuery = useActiveJobProgressQuery(catalogQuery.data);
  const createMutation = useCreateCatalogMutation();
  const toggleLiveMutation = useToggleLiveMutation();
  const retryMutation = useRetryTranscodeMutation();
  const deleteMutation = useDeleteCatalogMutation();
  const rotateKeyMutation = useRotateStreamKeyMutation();

  const logoutModal = useDisclosure(false);
  const addModal = useDisclosure(false);
  const uploadModal = useDisclosure(false);
  const streamSetupModal = useDisclosure(false);

  const [theme, setTheme] = useState<StudioTheme>("light");
  const [accent, setAccent] = useState<string>(ACCENTS[0].id);
  const [activeTab, setActiveTab] = useState<StudioTab>("overview");
  const [filterType, setFilterType] = useState<"all" | ContentType>("all");
  const [filterPlan, setFilterPlan] = useState<"ALL" | SubscriptionPlan>("ALL");
  const [search, setSearch] = useState("");
  const debouncedSearch = useDebounce(search, 200);

  const [uploadTarget, setUploadTarget] = useState<StudioContentItem | null>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [uploadProgress, setUploadProgress] = useState<MultipartUploadProgress | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [isDraggingVideo, setIsDraggingVideo] = useState(false);
  const [isDraggingPoster, setIsDraggingPoster] = useState(false);
  const [isUploadingPoster, setIsUploadingPoster] = useState(false);
  const [streamSetupTarget, setStreamSetupTarget] = useState<StudioContentItem | null>(null);
  const [showStreamKey, setShowStreamKey] = useState(false);
  const uploadAbortRef = useRef<AbortController | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const posterInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    try {
      const savedTheme = localStorage.getItem(THEME_STORAGE_KEY);
      if (savedTheme === "dark" || savedTheme === "light") setTheme(savedTheme);
      const savedAccent = localStorage.getItem(ACCENT_STORAGE_KEY);
      if (savedAccent && ACCENTS.some((a) => a.id === savedAccent)) setAccent(savedAccent);
    } catch {
      // Ignore storage errors
    }
  }, []);

  // Sync light/dark theme and accent to <html> so HeroUI portals (modals, selects, dropdowns) match
  useEffect(() => {
    const root = document.documentElement;
    const prevHadDark = root.classList.contains("dark");
    const prevDataTheme = root.getAttribute("data-theme");
    const prevColorScheme = root.style.colorScheme;
    const prevAccent = root.style.getPropertyValue("--fy-a");

    return () => {
      root.classList.toggle("dark", prevHadDark);
      if (prevDataTheme === null) root.removeAttribute("data-theme");
      else root.setAttribute("data-theme", prevDataTheme);
      root.style.colorScheme = prevColorScheme;
      if (prevAccent) root.style.setProperty("--fy-a", prevAccent);
      else root.style.removeProperty("--fy-a");
    };
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle("dark", theme === "dark");
    root.setAttribute("data-theme", theme);
    root.style.colorScheme = theme;
    root.style.setProperty("--fy-a", accent);
  }, [theme, accent]);

  function updateTheme(next: StudioTheme) {
    setTheme(next);
    try {
      localStorage.setItem(THEME_STORAGE_KEY, next);
    } catch {
      // Ignore
    }
  }

  function updateAccent(next: string) {
    setAccent(next);
    try {
      localStorage.setItem(ACCENT_STORAGE_KEY, next);
    } catch {
      // Ignore
    }
    const label = ACCENTS.find((a) => a.id === next)?.label ?? "Accent";
    toast.success(`Theme accent set to ${label}.`);
  }

  const form = useForm<CreateContentFormValues>({
    resolver: zodResolver(createContentSchema),
    defaultValues: {
      title: "",
      type: "movie",
      plan: "FREE",
      rail: "top-picks",
      poster: "/images/poster-vertical-action.jpg",
      tag: "FREE FOR YOU",
      top10: false,
    },
  });

  const selectedCreateType = form.watch("type");
  const selectedPoster = form.watch("poster");
  const previewTitle = form.watch("title");
  const previewPlan = form.watch("plan");
  const previewTag = form.watch("tag");
  const previewTop10 = form.watch("top10");
  const previewRail = form.watch("rail");

  useEffect(() => {
    if (sessionQuery.isSuccess && sessionQuery.data.status !== "authenticated") {
      router.replace("/admin/login");
    }
  }, [router, sessionQuery.data, sessionQuery.isSuccess]);

  if (sessionQuery.isLoading || sessionQuery.data?.status !== "authenticated") {
    return <LoadingState fullScreen label="Loading studio..." />;
  }

  const admin = sessionQuery.data.admin;
  const isDark = theme === "dark";
  const items = catalogQuery.data ?? [];
  const progressMap: Record<string, JobProgressData> = progressQuery.data ?? {};

  const filteredItems = items.filter((item) => {
    const matchesTab = activeTab === "live" ? item.type === "live" || item.isLive : true;
    const matchesType = filterType === "all" || item.type === filterType;
    const matchesPlan = filterPlan === "ALL" || item.plan === filterPlan;
    const matchesQuery = item.title.toLowerCase().includes(debouncedSearch.trim().toLowerCase());
    return matchesTab && matchesType && matchesPlan && matchesQuery;
  });

  const readyCount = items.filter(
    (i) => (i.type === "movie" && i.status === "READY") || (i.type === "live" && i.liveState === "LIVE")
  ).length;
  const liveCount = items.filter((i) => i.liveState === "LIVE" || i.isLive).length;
  const processingCount = items.filter(
    (i) =>
      i.status === "PROCESSING" ||
      i.status === "TRANSCODING" ||
      i.status === "UPLOADING" ||
      i.liveState === "STARTING"
  ).length;
  const attentionCount = items.filter((i) => i.status === "DRAFT" || i.status === "FAILED").length;
  const readyPct = items.length === 0 ? 0 : Math.round((readyCount / items.length) * 100);

  const featuredLive =
    items.find((i) => i.type === "live" && i.liveState === "LIVE") ??
    items.find((i) => i.type === "live" && i.liveState === "STARTING") ??
    items.find((i) => i.type === "live") ??
    null;

  const portalDialogClass = isDark
    ? "border border-[#243029] bg-[#172019] text-[#e7eee9]"
    : "border border-[#e3e7e4] bg-[#fdfdfc] text-[#131a15]";
  const portalPopoverClass = isDark
    ? "border border-[#243029] bg-[#172019] text-[#e7eee9]"
    : "border border-[#e3e7e4] bg-[#fdfdfc] text-[#131a15]";

  const heading =
    activeTab === "overview"
      ? "Dashboard"
      : activeTab === "live"
      ? "Live Streams"
      : activeTab === "settings"
      ? "Settings"
      : "Catalog";

  const subheading =
    activeTab === "overview"
      ? "Everything your studio is publishing and broadcasting."
      : activeTab === "live"
      ? "Start, monitor, and stop live broadcasts."
      : activeTab === "settings"
      ? "Your studio appearance and account controls."
      : "Upload videos, monitor processing, and manage storefront titles.";

  async function handleCreateContent(values: CreateContentFormValues) {
    try {
      const created = await createMutation.mutateAsync(values);
      form.reset();
      addModal.close();
      toast.success(`"${created.title}" saved to catalog.`);
      if (created.type === "movie") {
        openUploadModal(created);
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to save title.");
    }
  }

  async function handleToggleLive(item: StudioContentItem) {
    if (item.type !== "live") return;
    try {
      await toggleLiveMutation.mutateAsync({ id: item.id, isLive: !item.isLive });
      toast.success(!item.isLive ? "Live session starting." : "Live stream stopped.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to update live stream.");
    }
  }

  async function handleRetryItem(item: StudioContentItem) {
    try {
      await retryMutation.mutateAsync(item.id);
      toast.success(`Retrying "${item.title}".`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to retry processing.");
    }
  }

  async function handleDeleteItem(item: StudioContentItem) {
    try {
      await deleteMutation.mutateAsync(item.id);
      toast.success(`Removed "${item.title}".`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to delete title.");
    }
  }

  function openUploadModal(item: StudioContentItem) {
    setUploadTarget(item);
    setSelectedFile(null);
    setUploadProgress(null);
    setIsUploading(false);
    uploadModal.open();
  }

  async function handlePosterFile(file: File | null | undefined) {
    if (!file || isUploadingPoster) return;
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      toast.error("Please drop a JPEG, PNG, or WebP image.");
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      toast.error("Poster image must be 5 MB or smaller.");
      return;
    }

    setIsUploadingPoster(true);
    try {
      const { posterUrl } = await uploadPosterThumbnail(file);
      form.setValue("poster", posterUrl, { shouldValidate: true });
      toast.success("Poster uploaded.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not upload poster.");
    } finally {
      setIsUploadingPoster(false);
      if (posterInputRef.current) posterInputRef.current.value = "";
    }
  }

  function handleVideoFile(file: File | null | undefined) {
    if (!file || isUploading) return;
    const isVideo =
      file.type.startsWith("video/") || /\.(mp4|mkv|mov|webm|avi|m4v)$/i.test(file.name);
    if (!isVideo) {
      toast.error("Please drop a video file (MP4, MKV, MOV, or WebM).");
      return;
    }
    setSelectedFile(file);
    setUploadProgress(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
  }

  async function handleStartUpload() {
    if (!uploadTarget || !selectedFile) return;
    const controller = new AbortController();
    uploadAbortRef.current = controller;
    setIsUploading(true);

    try {
      await uploadMovieMultipart(
        uploadTarget.id,
        selectedFile,
        (progress) => setUploadProgress(progress),
        controller.signal
      );
      toast.success(`"${uploadTarget.title}" uploaded and queued for processing.`);
      await queryClient.invalidateQueries({ queryKey: ADMIN_CATALOG_QUERY_KEY });
      uploadModal.close();
      setUploadTarget(null);
      setSelectedFile(null);
      setUploadProgress(null);
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") {
        toast.info("Upload cancelled.");
      } else {
        toast.error(err instanceof Error ? err.message : "Upload failed.");
      }
      await queryClient.invalidateQueries({ queryKey: ADMIN_CATALOG_QUERY_KEY });
    } finally {
      uploadAbortRef.current = null;
      setIsUploading(false);
    }
  }

  async function handleCancelUpload() {
    if (uploadAbortRef.current) {
      uploadAbortRef.current.abort();
      return;
    }
    if (uploadTarget?.status === "UPLOADING") {
      try {
        await abortMovieUpload(uploadTarget.id);
        await queryClient.invalidateQueries({ queryKey: ADMIN_CATALOG_QUERY_KEY });
        toast.info("Pending upload aborted.");
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "Could not abort upload.");
      }
    }
    uploadModal.close();
  }

  async function handleCopyEmail() {
    await navigator.clipboard?.writeText(admin.email);
    toast.success("Email copied.");
  }

  function openStreamSetupModal(item: StudioContentItem) {
    setStreamSetupTarget(item);
    setShowStreamKey(false);
    streamSetupModal.open();
  }

  async function handleCopyValue(value: string, label: string) {
    await navigator.clipboard?.writeText(value);
    toast.success(`${label} copied.`);
  }

  async function handleRotateStreamKey() {
    if (!streamSetupTarget) return;
    try {
      const updated = await rotateKeyMutation.mutateAsync(streamSetupTarget.id);
      setStreamSetupTarget(updated);
      toast.success("Stream key updated.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not update stream key.");
    }
  }

  const rootStyle = { "--fy-a": accent } as CSSProperties;

  return (
    <MotionConfig reducedMotion="user">
      <div
        data-theme={theme}
        style={rootStyle}
        className={cn("fy-admin min-h-screen w-full", isDark && "fy-dark dark")}
      >
        <style>{FERNLY_STUDIO_STYLES}</style>

        <div className="mx-auto flex min-h-[100dvh] w-full max-w-[100rem] gap-3.5 p-2.5 sm:p-3.5 lg:h-[100dvh] lg:min-h-0 lg:overflow-hidden">
          <SidebarNav
            activeTab={activeTab}
            onSelect={setActiveTab}
            catalogCount={items.length}
            liveCount={liveCount}
            readyPct={readyPct}
            workspaceEmail={admin.email}
          />

          <div className="flex min-w-0 flex-1 flex-col gap-2.5 sm:gap-3.5 lg:min-h-0">
            {/* Floating Rounded Top Header */}
            <motion.header
              initial={{ opacity: 0, y: -12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.45, ease: E_OUT }}
              className="fy-surface relative z-30 flex items-center gap-2 rounded-[22px] p-2.5 sm:gap-3 sm:rounded-[26px] sm:px-4 sm:py-3"
            >
              <span className="grid size-10 shrink-0 place-items-center rounded-[12px] bg-[var(--fy-700)] text-[#f2f8f4] lg:hidden">
                <Clapperboard className="size-5" />
              </span>

              <TextField
                aria-label="Search titles"
                value={search}
                onChange={(val) => {
                  setSearch(val);
                  if (val.trim() && activeTab === "overview") {
                    setActiveTab("catalog");
                  }
                }}
                className="min-w-0 flex-1 sm:max-w-[380px]"
              >
                <div className="relative">
                  <Search className="pointer-events-none absolute top-1/2 left-4 z-10 size-4 -translate-y-1/2 text-[var(--fy-fg)]" />
                  <Input
                    placeholder="Search titles..."
                    fullWidth
                    className="h-11 rounded-full border-0 bg-[var(--fy-card)] pl-11 pr-4 text-sm text-[var(--fy-fg)] shadow-sm sm:h-12"
                  />
                </div>
              </TextField>

              <div className="ml-auto flex items-center gap-1.5 sm:gap-2.5">
                <Button
                  type="button"
                  variant="ghost"
                  isIconOnly
                  aria-label={isDark ? "Switch to light theme" : "Switch to dark theme"}
                  onPress={() => updateTheme(isDark ? "light" : "dark")}
                  className="size-11 rounded-full bg-[var(--fy-card)] text-[var(--fy-fg)] shadow-sm hover:bg-[var(--fy-soft)] sm:size-12"
                >
                  {isDark ? <Sun className="size-[18px]" /> : <Moon className="size-[18px]" />}
                </Button>

                <Button
                  type="button"
                  variant="ghost"
                  isIconOnly
                  aria-label="View live streams"
                  onPress={() => setActiveTab(attentionCount > 0 ? "catalog" : "live")}
                  className="relative size-11 rounded-full bg-[var(--fy-card)] text-[var(--fy-fg)] shadow-sm hover:bg-[var(--fy-soft)] sm:size-12"
                >
                  <Bell className="size-[18px]" />
                  {(attentionCount > 0 || liveCount > 0) && (
                    <span className="absolute right-3 top-3 size-2 rounded-full bg-[var(--fy-rose)] ring-2 ring-[var(--fy-card)]" />
                  )}
                </Button>

                <Dropdown>
                  <Dropdown.Trigger className="inline-flex! h-11 items-center gap-2.5 rounded-full bg-[var(--fy-card)] px-2 pr-3 text-left shadow-sm transition hover:bg-[var(--fy-soft)] sm:h-12">
                    <span className="grid size-8 shrink-0 place-items-center rounded-full bg-[var(--fy-soft)] text-xs font-semibold text-[var(--fy-text)] sm:size-9">
                      {getInitial(admin.email, "A")}
                    </span>
                    <span className="hidden min-w-0 xl:grid">
                      <span className="truncate text-sm font-medium leading-tight">Studio Admin</span>
                      <span className="fy-text-muted max-w-[160px] truncate text-xs">
                        {admin.email}
                      </span>
                    </span>
                  </Dropdown.Trigger>

                  <Dropdown.Popover placement="bottom end" className={cn("w-56", portalPopoverClass)}>
                    <div className="px-2.5 py-2">
                      <p className="truncate text-xs font-medium">{admin.email}</p>
                    </div>
                    <Separator className="bg-[var(--fy-border)]" />
                    <Dropdown.Menu
                      onAction={(key) => {
                        if (key === "settings") setActiveTab("settings");
                        if (key === "copy") void handleCopyEmail();
                        if (key === "storefront") router.push("/");
                        if (key === "logout") logoutModal.open();
                      }}
                    >
                      <Dropdown.Item id="settings" textValue="Settings">
                        <Settings className="size-3.5" />
                        <Label>Settings</Label>
                      </Dropdown.Item>
                      <Dropdown.Item id="copy" textValue="Copy Email">
                        <Copy className="size-3.5" />
                        <Label>Copy Email</Label>
                      </Dropdown.Item>
                      <Dropdown.Item id="storefront" textValue="View Storefront">
                        <ExternalLink className="size-3.5" />
                        <Label>View Storefront</Label>
                      </Dropdown.Item>
                      <Dropdown.Item id="logout" variant="danger" textValue="Log out">
                        <LogOut className="size-3.5" />
                        <Label>Log out</Label>
                      </Dropdown.Item>
                    </Dropdown.Menu>
                  </Dropdown.Popover>
                </Dropdown>
              </div>
            </motion.header>

            {/* Floating Rounded Main Workspace */}
            <main className="fy-surface fy-scroll min-w-0 flex-1 rounded-[22px] px-3 pb-28 pt-6 sm:rounded-[26px] sm:px-6 lg:min-h-0 lg:overflow-y-auto lg:pb-6">
              {/* View Heading + Pill CTAs */}
              <div className="mb-5 flex flex-wrap items-end justify-between gap-4 px-1 sm:mb-6 sm:px-0">
                <div>
                  <h1 className="text-[30px] font-semibold leading-[1.1] tracking-[-0.035em] sm:text-[36px]">
                    {heading}
                  </h1>
                  <p className="fy-text-muted mt-1.5 text-sm sm:text-[15px]">{subheading}</p>
                </div>

                {activeTab !== "settings" && (
                  <div className="flex w-full flex-wrap gap-2.5 sm:w-auto">
                    <MagneticButton className="fy-primary" onPress={addModal.open}>
                      <Plus className="size-4" />
                      Add Title
                    </MagneticButton>
                    <MagneticButton
                      className="fy-ghost"
                      onPress={() => setActiveTab(activeTab === "live" ? "catalog" : "live")}
                    >
                      <Radio className="size-4" />
                      {activeTab === "live" ? "Open Catalog" : "Live Control"}
                    </MagneticButton>
                  </div>
                )}
              </div>

              <AnimatePresence mode="wait">
                <motion.div
                  key={activeTab}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  transition={{ duration: 0.25, ease: E_OUT }}
                  className="lg:flex lg:min-h-[calc(100%-86px)] lg:flex-col"
                >
                  {activeTab === "overview" ? (
                    <div className="fy-grid">
                      <StatCard
                        area="s1"
                        hero
                        title="Total Titles"
                        value={items.length}
                        note="Movies, series & live events"
                        onOpen={() => setActiveTab("catalog")}
                      />
                      <StatCard
                        area="s2"
                        title="Ready to Stream"
                        value={readyCount}
                        note={`${readyPct}% of catalog playable`}
                        onOpen={() => setActiveTab("catalog")}
                      />
                      <StatCard
                        area="s3"
                        title="Live Now"
                        value={liveCount}
                        note="Active broadcasts"
                        onOpen={() => setActiveTab("live")}
                      />
                      <StatCard
                        area="s4"
                        title="Needs Attention"
                        value={attentionCount}
                        note="Draft & failed titles"
                        onOpen={() => setActiveTab("catalog")}
                      />

                      <CatalogBarsCard items={items} />

                      {/* Broadcast Control Card (Fernly Reminders slot) */}
                      <section
                        style={{ gridArea: "re" }}
                        className="fy-card flex flex-col rounded-[20px] p-4 sm:p-5"
                      >
                        <h2 className="text-[18px] font-medium tracking-[-0.02em]">Broadcast Control</h2>
                        {featuredLive ? (
                          <>
                            <p className="mt-5 text-[21px] font-semibold leading-[1.15] tracking-[-0.025em] text-[var(--fy-text)]">
                              {featuredLive.title}
                            </p>
                            <p className="fy-text-muted mb-5 mt-2 text-sm">
                              Status:{" "}
                              <span className="font-semibold text-[var(--fy-fg)]">
                                {getStatusMeta(featuredLive).label}
                              </span>
                              {featuredLive.liveSession ? ` · Session s${featuredLive.liveSession}` : ""}
                            </p>
                            <Button
                              type="button"
                              fullWidth
                              isDisabled={toggleLiveMutation.isPending}
                              onPress={() => void handleToggleLive(featuredLive)}
                              className={cn(
                                "mt-auto h-12 rounded-full text-[15px] font-medium text-[#f2f8f4]",
                                featuredLive.isLive
                                  ? "bg-[linear-gradient(180deg,#d24b4b,#9f2525)]"
                                  : "fy-primary"
                              )}
                            >
                              <Radio className="size-4" />
                              {featuredLive.isLive ? "Stop Broadcast" : "Start Broadcast"}
                            </Button>
                          </>
                        ) : (
                          <>
                            <p className="fy-text-muted mt-5 text-sm">
                              No live channels added yet. Create a live event to broadcast here.
                            </p>
                            <Button
                              type="button"
                              fullWidth
                              onPress={() => {
                                form.setValue("type", "live");
                                addModal.open();
                              }}
                              className="fy-primary mt-auto h-12 rounded-full text-[15px] font-medium"
                            >
                              <Plus className="size-4" />
                              Add Live Channel
                            </Button>
                          </>
                        )}
                      </section>

                      {/* Right Side Rail (Storefront Shelves + Swirl Studio Pulse) */}
                      <div className="fy-side">
                        <section
                          style={{ gridArea: "pr" }}
                          className="fy-card fy-grow flex flex-col rounded-[20px] p-4 sm:p-5"
                        >
                          <div className="flex items-center justify-between gap-3">
                            <h2 className="text-[18px] font-medium tracking-[-0.02em]">
                              Storefront Titles
                            </h2>
                            <Button
                              type="button"
                              size="sm"
                              onPress={addModal.open}
                              className="fy-chip h-8 rounded-full px-3 text-xs font-medium"
                            >
                              <Plus className="size-3.5" />
                              New
                            </Button>
                          </div>
                          {items.length === 0 ? (
                            <p className="fy-text-faint mt-4 text-sm">No titles yet.</p>
                          ) : (
                            <ul className="fy-scroll mt-4 grid max-h-[244px] gap-3.5 overflow-y-auto pr-1">
                              {items.slice(0, 6).map((item) => (
                                <li key={item.id} className="flex items-center gap-3.5">
                                  <span
                                    aria-hidden="true"
                                    className={cn(
                                      "fy-pico",
                                      item.type === "live"
                                        ? "fy-pico-live"
                                        : item.type === "series"
                                        ? "fy-pico-series"
                                        : "fy-pico-movie"
                                    )}
                                  />
                                  <span className="min-w-0">
                                    <span className="block truncate text-[14.5px] font-medium leading-snug">
                                      {item.title}
                                    </span>
                                    <span className="fy-text-faint block text-xs">
                                      {RAIL_LABELS[item.rail] ?? item.rail} · {item.plan}
                                    </span>
                                  </span>
                                </li>
                              ))}
                            </ul>
                          )}
                        </section>

                        <section
                          style={{ gridArea: "tr" }}
                          className="fy-swirl flex min-h-[200px] flex-col rounded-[20px] p-4 sm:p-5"
                        >
                          <h2 className="text-[18px] font-medium tracking-[-0.02em]">
                            Active Pipeline
                          </h2>
                          <p className="mt-auto pt-3 text-center text-[44px] font-semibold leading-none tracking-[-0.03em] tabular-nums">
                            {processingCount}
                          </p>
                          <p className="mt-1.5 text-center text-xs text-[#b9d4c3]">
                            {processingCount === 1
                              ? "title processing right now"
                              : "titles processing right now"}
                          </p>
                          <div className="mt-4 flex justify-center gap-2.5">
                            <Button
                              type="button"
                              onPress={() => setActiveTab("catalog")}
                              className="h-10 rounded-full bg-[#f1f8f3] px-5 text-xs font-semibold text-[var(--fy-950)] hover:bg-[var(--fy-400)]"
                            >
                              View Queue
                            </Button>
                          </div>
                        </section>
                      </div>

                      {/* Recent Titles (Fernly Team Collaboration slot) */}
                      <section
                        style={{ gridArea: "tm" }}
                        className="fy-card rounded-[20px] p-4 sm:p-5"
                      >
                        <div className="flex items-center justify-between gap-3">
                          <h2 className="text-[18px] font-medium tracking-[-0.02em]">
                            Recent Titles
                          </h2>
                          <Button
                            type="button"
                            size="sm"
                            onPress={() => setActiveTab("catalog")}
                            className="fy-chip h-8 rounded-full px-3 text-xs font-medium"
                          >
                            View all
                          </Button>
                        </div>
                        {items.length === 0 ? (
                          <p className="fy-text-faint mt-4 text-sm">
                            Add your first movie, series, or live broadcast.
                          </p>
                        ) : (
                          <ul className="mt-4 grid gap-3">
                            {items.slice(0, 4).map((item) => {
                              const statusMeta = getStatusMeta(
                                item,
                                progressMap[item.id]?.percent
                              );
                              return (
                                <li key={item.id} className="flex items-center gap-3.5">
                                  <img
                                    src={item.poster}
                                    alt={item.title}
                                    className="h-12 w-9 shrink-0 rounded-lg object-cover ring-1 ring-black/10 dark:ring-white/10"
                                  />
                                  <span className="grid min-w-0 flex-1">
                                    <span className="truncate text-[15px] font-medium">
                                      {item.title}
                                    </span>
                                    <span className="fy-text-faint truncate text-xs">
                                      {TYPE_LABELS[item.type] ?? item.type} · {item.plan} ·{" "}
                                      {RAIL_LABELS[item.rail] ?? item.rail}
                                    </span>
                                  </span>
                                  <Chip
                                    size="sm"
                                    variant="soft"
                                    className={cn("text-[11px] font-semibold", statusMeta.className)}
                                  >
                                    {statusMeta.label}
                                  </Chip>
                                </li>
                              );
                            })}
                          </ul>
                        )}
                      </section>

                      {/* Semi-Circle Catalog Readiness Gauge */}
                      <section
                        style={{ gridArea: "pg" }}
                        className="fy-card flex flex-col rounded-[20px] p-4 sm:p-5"
                      >
                        <h2 className="text-[18px] font-medium tracking-[-0.02em]">
                          Catalog Progress
                        </h2>
                        <ReadinessGauge
                          ready={readyCount}
                          processing={processingCount}
                          pending={attentionCount}
                        />
                        <ul className="fy-text-muted mt-5 flex flex-wrap justify-center gap-x-4 gap-y-2 text-[13px]">
                          <li className="inline-flex items-center gap-2">
                            <span className="size-3.5 rounded-full bg-[var(--fy-700)]" />
                            Ready ({readyCount})
                          </li>
                          <li className="inline-flex items-center gap-2">
                            <span className="size-3.5 rounded-full bg-[var(--fy-strong)]" />
                            Processing ({processingCount})
                          </li>
                          <li className="inline-flex items-center gap-2">
                            <span className="fy-sw-hatch size-3.5 rounded-full" />
                            Draft / Failed ({attentionCount})
                          </li>
                        </ul>
                      </section>
                    </div>
                  ) : activeTab === "settings" ? (
                    <div className="grid max-w-3xl gap-4">
                      <section className="fy-card rounded-[20px] p-5 sm:p-6">
                        <div className="flex items-center gap-3">
                          <span className="grid size-10 place-items-center rounded-full bg-[var(--fy-soft)] text-[var(--fy-text)]">
                            <Palette className="size-5" />
                          </span>
                          <div>
                            <h2 className="text-[19px] font-semibold tracking-[-0.02em]">
                              Appearance
                            </h2>
                            <p className="fy-text-muted text-sm">
                              Switch theme and accent color across your studio.
                            </p>
                          </div>
                        </div>

                        <div className="mt-6 space-y-6">
                          <div>
                            <p className="fy-text-muted text-xs font-semibold uppercase tracking-[0.06em]">
                              Theme
                            </p>
                            <div className="mt-3 flex flex-wrap gap-2.5">
                              {(
                                [
                                  { id: "light", label: "Light", icon: Sun },
                                  { id: "dark", label: "Dark", icon: Moon },
                                ] as const
                              ).map((opt) => {
                                const Icon = opt.icon;
                                const active = theme === opt.id;
                                return (
                                  <Button
                                    key={opt.id}
                                    type="button"
                                    onPress={() => updateTheme(opt.id)}
                                    className={cn(
                                      "h-11 rounded-full px-5 text-sm font-medium",
                                      active ? "fy-primary" : "fy-ghost"
                                    )}
                                  >
                                    <Icon className="size-4" />
                                    {opt.label}
                                  </Button>
                                );
                              })}
                            </div>
                          </div>

                          <div>
                            <p className="fy-text-muted text-xs font-semibold uppercase tracking-[0.06em]">
                              Accent Color
                            </p>
                            <div className="mt-3 flex flex-wrap gap-2.5">
                              {ACCENTS.map((opt) => {
                                const active = accent === opt.id;
                                return (
                                  <Button
                                    key={opt.id}
                                    type="button"
                                    variant="ghost"
                                    onPress={() => updateAccent(opt.id)}
                                    className={cn(
                                      "h-11 rounded-full pl-2 pr-4 text-sm font-medium",
                                      active
                                        ? "bg-[var(--fy-soft)] text-[var(--fy-fg)] ring-2 ring-[var(--fy-600)]"
                                        : "bg-[var(--fy-muted)] text-[var(--fy-fg-muted)] hover:text-[var(--fy-fg)]"
                                    )}
                                  >
                                    <span
                                      className="grid size-7 place-items-center rounded-full text-white"
                                      style={{ background: opt.id }}
                                    >
                                      {active && <Check className="size-4" strokeWidth={2.6} />}
                                    </span>
                                    {opt.label}
                                  </Button>
                                );
                              })}
                            </div>
                          </div>
                        </div>
                      </section>

                      <section className="fy-card rounded-[20px] p-5 sm:p-6">
                        <div className="flex items-center gap-3">
                          <span className="grid size-10 place-items-center rounded-full bg-[var(--fy-soft)] text-[var(--fy-text)]">
                            <UserRound className="size-5" />
                          </span>
                          <div className="min-w-0">
                            <h2 className="text-[19px] font-semibold tracking-[-0.02em]">
                              Account
                            </h2>
                            <p className="fy-text-muted truncate text-sm">{admin.email}</p>
                          </div>
                        </div>
                        <div className="mt-5 flex flex-wrap gap-2.5">
                          <Button
                            type="button"
                            onPress={() => void handleCopyEmail()}
                            className="fy-ghost h-10 rounded-full px-4 text-sm font-medium"
                          >
                            <Copy className="size-4" />
                            Copy Email
                          </Button>
                          <Button
                            type="button"
                            onPress={logoutModal.open}
                            className="h-10 rounded-full bg-[var(--fy-rose-bg)] px-4 text-sm font-medium text-[var(--fy-rose)] hover:opacity-90"
                          >
                            <LogOut className="size-4" />
                            Log out
                          </Button>
                        </div>
                      </section>
                    </div>
                  ) : (
                    <section className="fy-card rounded-[20px] p-4 sm:p-5">
                      <div className="mb-4 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                        <div>
                          <div className="flex items-center gap-2.5">
                            <h2 className="text-[18px] font-medium tracking-[-0.02em]">
                              {activeTab === "live" ? "Live Channels" : "Catalog Inventory"}
                            </h2>
                            <Chip
                              size="sm"
                              variant="soft"
                              className="h-6 bg-[var(--fy-soft)] px-2 text-[11px] font-semibold text-[var(--fy-text)] tabular-nums"
                            >
                              {filteredItems.length}
                            </Chip>
                          </div>
                          <p className="fy-text-muted mt-0.5 text-xs">
                            Manage titles, upload videos, retry failed jobs, and toggle live streams.
                          </p>
                        </div>

                        <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
                          <Tabs
                            selectedKey={filterType}
                            onSelectionChange={(key) =>
                              setFilterType(String(key) as "all" | ContentType)
                            }
                            variant="primary"
                            className="w-fit"
                          >
                            <Tabs.ListContainer className="fy-surface rounded-full border border-[var(--fy-border)] p-1">
                              <Tabs.List aria-label="Content type filter" className="gap-1 p-0">
                                {(
                                  [
                                    { id: "all", label: "All" },
                                    { id: "movie", label: "Movies" },
                                    { id: "series", label: "Series" },
                                    { id: "live", label: "Live" },
                                  ] as const
                                ).map((tab) => (
                                  <Tabs.Tab
                                    key={tab.id}
                                    id={tab.id}
                                    className={cn(
                                      "h-8 w-auto rounded-full px-3.5 text-xs font-medium whitespace-nowrap transition-colors",
                                      filterType === tab.id
                                        ? "text-[#f2f8f4]"
                                        : "text-[var(--fy-fg-muted)] hover:text-[var(--fy-fg)]"
                                    )}
                                  >
                                    {tab.label}
                                    <Tabs.Indicator className="rounded-full bg-[var(--fy-700)] shadow-none" />
                                  </Tabs.Tab>
                                ))}
                              </Tabs.List>
                            </Tabs.ListContainer>
                          </Tabs>

                          <div className="w-full sm:w-36">
                            <Select
                              aria-label="Filter by plan"
                              value={filterPlan}
                              onChange={(val) =>
                                val !== null && setFilterPlan(String(val) as "ALL" | SubscriptionPlan)
                              }
                              variant="secondary"
                              fullWidth
                            >
                              <Select.Trigger className="fy-surface h-10 rounded-full border border-[var(--fy-border)] px-3.5 text-xs font-medium text-[var(--fy-fg)]">
                                <Select.Value />
                                <Select.Indicator />
                              </Select.Trigger>
                              <Select.Popover className={cn("rounded-xl shadow-xl", portalPopoverClass)}>
                                <ListBox>
                                  {PLAN_FILTER_OPTIONS.map((opt) => (
                                    <ListBox.Item key={opt.value} id={opt.value} textValue={opt.label}>
                                      {opt.label}
                                      <ListBox.ItemIndicator />
                                    </ListBox.Item>
                                  ))}
                                </ListBox>
                              </Select.Popover>
                            </Select>
                          </div>
                        </div>
                      </div>

                      {catalogQuery.isLoading ? (
                        <LoadingState label="Loading catalog..." />
                      ) : catalogQuery.isError ? (
                        <EmptyState
                          icon={AlertCircle}
                          title="Could not load catalog"
                          description={
                            catalogQuery.error instanceof Error
                              ? catalogQuery.error.message
                              : "Check that the backend API and database are running."
                          }
                          action={
                            <Button
                              type="button"
                              size="sm"
                              onPress={() => void catalogQuery.refetch()}
                              className="fy-ghost rounded-full px-4"
                            >
                              Try Again
                            </Button>
                          }
                        />
                      ) : filteredItems.length === 0 ? (
                        <EmptyState
                          icon={Film}
                          title="No matching titles"
                          description="Try clearing your search or switching filters."
                          action={
                            <Button
                              type="button"
                              size="sm"
                              onPress={() => {
                                setSearch("");
                                setFilterType("all");
                                setFilterPlan("ALL");
                              }}
                              className="fy-ghost rounded-full px-4"
                            >
                              Reset Filters
                            </Button>
                          }
                        />
                      ) : (
                        <Table variant="secondary" className="fy-table">
                          <Table.ScrollContainer>
                            <Table.Content aria-label="Catalog inventory" className="text-[13px]">
                              <Table.Header>
                                <Table.Column isRowHeader>Title</Table.Column>
                                <Table.Column>Type</Table.Column>
                                <Table.Column>Plan</Table.Column>
                                <Table.Column>Rail</Table.Column>
                                <Table.Column>Status</Table.Column>
                                <Table.Column className="text-right">Actions</Table.Column>
                              </Table.Header>
                              <Table.Body>
                                {filteredItems.map((item) => {
                                  const progress = progressMap[item.id];
                                  const statusMeta = getStatusMeta(item, progress?.percent);
                                  const issueText =
                                    item.type === "live" ? item.liveErrorReason : item.errorReason;

                                  return (
                                    <Table.Row key={item.id} id={item.id}>
                                      <Table.Cell>
                                        <div className="flex items-center gap-3.5 py-0.5">
                                          <img
                                            src={item.poster}
                                            alt={item.title}
                                            className="h-14 w-10 shrink-0 rounded-lg object-cover ring-1 ring-black/10 dark:ring-white/10"
                                          />
                                          <div className="min-w-0">
                                            <div className="flex items-center gap-2">
                                              <p className="truncate font-semibold">{item.title}</p>
                                              {item.top10 && (
                                                <Chip
                                                  size="sm"
                                                  variant="soft"
                                                  className="bg-pink-500/15 text-[10px] font-semibold text-pink-600 dark:text-pink-300"
                                                >
                                                  TOP 10
                                                </Chip>
                                              )}
                                            </div>
                                            <p className="fy-text-muted text-[11px]">{item.tag}</p>
                                            {item.type === "series" && (
                                              <p className="fy-text-faint mt-0.5 text-[11px]">
                                                Episode video uploads coming soon.
                                              </p>
                                            )}
                                            {issueText && (
                                              <p
                                                title={issueText}
                                                className="mt-0.5 max-w-[260px] truncate text-[11px] text-[var(--fy-rose)]"
                                              >
                                                {issueText}
                                              </p>
                                            )}
                                          </div>
                                        </div>
                                      </Table.Cell>
                                      <Table.Cell className="fy-text-muted">
                                        {TYPE_LABELS[item.type] ?? item.type}
                                      </Table.Cell>
                                      <Table.Cell>
                                        <Chip
                                          size="sm"
                                          variant="soft"
                                          className={cn(
                                            "font-semibold",
                                            getPlanBadgeClass(item.plan, isDark)
                                          )}
                                        >
                                          {item.plan}
                                        </Chip>
                                      </Table.Cell>
                                      <Table.Cell className="fy-text-muted">
                                        {RAIL_LABELS[item.rail] ?? item.rail}
                                      </Table.Cell>
                                      <Table.Cell>
                                        <div className="flex flex-col items-start gap-1.5">
                                          <Chip
                                            size="sm"
                                            variant="soft"
                                            className={cn("h-6 text-[11px] font-semibold", statusMeta.className)}
                                          >
                                            <span
                                              className={cn(
                                                "mr-1.5 inline-block size-1.5 rounded-full",
                                                statusMeta.dotClassName
                                              )}
                                            />
                                            {statusMeta.label}
                                          </Chip>
                                          {(item.status === "PROCESSING" ||
                                            item.status === "TRANSCODING") && (
                                            <div
                                              role="progressbar"
                                              aria-valuemin={0}
                                              aria-valuemax={100}
                                              aria-valuenow={progress?.percent ?? 0}
                                              className="h-1.5 w-24 overflow-hidden rounded-full bg-[var(--fy-muted)]"
                                            >
                                              <div
                                                className="h-full rounded-full bg-[var(--fy-600)] transition-all duration-300"
                                                style={{ width: `${Math.max(8, progress?.percent ?? 0)}%` }}
                                              />
                                            </div>
                                          )}
                                        </div>
                                      </Table.Cell>
                                      <Table.Cell className="text-right">
                                        <div className="inline-flex items-center justify-end gap-1.5">
                                          {item.type === "live" && (
                                            <>
                                              <Button
                                                type="button"
                                                size="sm"
                                                onPress={() => openStreamSetupModal(item)}
                                                className="fy-chip h-8 rounded-full px-3 text-[11px] font-medium"
                                              >
                                                <KeyRound className="size-3" />
                                                Stream Key
                                              </Button>
                                              <Button
                                                type="button"
                                                size="sm"
                                                isDisabled={toggleLiveMutation.isPending}
                                                onPress={() => void handleToggleLive(item)}
                                                className={cn(
                                                  "h-8 rounded-full px-3 text-[11px] font-medium",
                                                  item.isLive
                                                    ? "bg-[var(--fy-rose-bg)] text-[var(--fy-rose)]"
                                                    : "fy-primary"
                                                )}
                                              >
                                                <Radio className="size-3" />
                                                {item.isLive ? "Stop" : "Go Live"}
                                              </Button>
                                            </>
                                          )}
                                          {item.type === "movie" && item.status === "FAILED" && (
                                            <Button
                                              type="button"
                                              size="sm"
                                              isDisabled={retryMutation.isPending}
                                              onPress={() => void handleRetryItem(item)}
                                              className="h-8 rounded-full bg-amber-500/15 px-3 text-[11px] font-medium text-amber-700 hover:bg-amber-500/25 dark:text-amber-300"
                                            >
                                              <RotateCcw className="size-3" />
                                              Retry
                                            </Button>
                                          )}
                                          {item.type === "movie" &&
                                            item.status !== "PROCESSING" &&
                                            item.status !== "TRANSCODING" && (
                                              <Button
                                                type="button"
                                                size="sm"
                                                onPress={() => openUploadModal(item)}
                                                className="fy-chip h-8 rounded-full px-3 text-[11px] font-medium"
                                              >
                                                <Upload className="size-3" />
                                                {item.status === "READY" ? "Replace" : "Upload"}
                                              </Button>
                                            )}
                                          <Dropdown>
                                            <Dropdown.Trigger
                                              aria-label={`More actions for ${item.title}`}
                                              className="inline-flex! size-8 items-center justify-center rounded-full text-[var(--fy-fg-muted)] transition hover:bg-[var(--fy-soft)] hover:text-[var(--fy-fg)]"
                                            >
                                              <MoreHorizontal className="size-4" />
                                            </Dropdown.Trigger>
                                            <Dropdown.Popover
                                              placement="bottom end"
                                              className={portalPopoverClass}
                                            >
                                              <Dropdown.Menu
                                                onAction={(key) => {
                                                  if (key === "toggle") void handleToggleLive(item);
                                                  if (key === "stream-key") openStreamSetupModal(item);
                                                  if (key === "upload") openUploadModal(item);
                                                  if (key === "retry") void handleRetryItem(item);
                                                  if (key === "delete") void handleDeleteItem(item);
                                                }}
                                              >
                                                {item.type === "live" ? (
                                                  <Dropdown.Item id="stream-key" textValue="Stream Setup">
                                                    <KeyRound className="size-3.5" />
                                                    <Label>Stream Setup</Label>
                                                  </Dropdown.Item>
                                                ) : null}
                                                {item.type === "live" ? (
                                                  <Dropdown.Item id="toggle" textValue="Toggle live">
                                                    <Radio className="size-3.5" />
                                                    <Label>{item.isLive ? "Stop Live" : "Start Live"}</Label>
                                                  </Dropdown.Item>
                                                ) : null}
                                                {item.type === "movie" &&
                                                item.status !== "PROCESSING" &&
                                                item.status !== "TRANSCODING" ? (
                                                  <Dropdown.Item id="upload" textValue="Upload Video">
                                                    <Upload className="size-3.5" />
                                                    <Label>
                                                      {item.status === "READY" ? "Replace Video" : "Upload Video"}
                                                    </Label>
                                                  </Dropdown.Item>
                                                ) : null}
                                                {item.type === "movie" && item.status === "FAILED" ? (
                                                  <Dropdown.Item id="retry" textValue="Retry Processing">
                                                    <RotateCcw className="size-3.5" />
                                                    <Label>Retry Processing</Label>
                                                  </Dropdown.Item>
                                                ) : null}
                                                <Dropdown.Item
                                                  id="delete"
                                                  variant="danger"
                                                  textValue="Delete Title"
                                                >
                                                  <Trash2 className="size-3.5" />
                                                  <Label>Delete Title</Label>
                                                </Dropdown.Item>
                                              </Dropdown.Menu>
                                            </Dropdown.Popover>
                                          </Dropdown>
                                        </div>
                                      </Table.Cell>
                                    </Table.Row>
                                  );
                                })}
                              </Table.Body>
                            </Table.Content>
                          </Table.ScrollContainer>
                        </Table>
                      )}
                    </section>
                  )}
                </motion.div>
              </AnimatePresence>
            </main>
          </div>
        </div>

        {/* Mobile Floating Bottom Pill TabBar */}
        <nav
          aria-label="Primary mobile navigation"
          className="fixed inset-x-0 bottom-3 z-40 flex justify-center px-4 lg:hidden"
        >
          <ul className="grid w-full max-w-[360px] grid-cols-4 gap-1 rounded-full border border-[var(--fy-border)] bg-[var(--fy-card)] p-1.5 shadow-xl">
            {[...NAV_MAIN, ...NAV_GENERAL].map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <li key={item.id}>
                  <Button
                    type="button"
                    variant="ghost"
                    fullWidth
                    onPress={() => setActiveTab(item.id)}
                    className={cn(
                      "relative h-12 min-w-0 flex-col gap-0.5 rounded-full bg-transparent p-0 text-[10.5px] font-semibold",
                      active ? "text-[#f2f8f4]" : "text-[var(--fy-fg-muted)]"
                    )}
                  >
                    {active && (
                      <motion.span
                        layoutId="fy-mobile-pill"
                        className="fy-primary absolute inset-0 rounded-full"
                        transition={{ type: "spring", bounce: 0, duration: 0.4 }}
                      />
                    )}
                    <Icon className="relative size-[18px]" strokeWidth={1.8} />
                    <span className="relative truncate">{item.label.split(" ")[0]}</span>
                  </Button>
                </li>
              );
            })}
          </ul>
        </nav>

        {/* Add Title Modal */}
        <Modal.Backdrop isOpen={addModal.isOpen} onOpenChange={addModal.setIsOpen} variant="blur">
          <Modal.Container placement="center" size="lg">
            <Modal.Dialog
              className={cn(
                "flex max-h-[calc(100dvh-2rem)] w-full max-w-3xl flex-col overflow-hidden rounded-[24px] p-0 shadow-2xl",
                portalDialogClass
              )}
            >
              <Modal.CloseTrigger
                className={cn(
                  "z-10",
                  isDark
                    ? "text-[#9ba69f] hover:bg-white/10 hover:text-[#e7eee9]"
                    : "text-[#646d67] hover:bg-black/5 hover:text-[#131a15]"
                )}
              />
              <Modal.Header
                className={cn(
                  "shrink-0 border-b px-6 py-5",
                  isDark ? "border-[#243029]" : "border-[#e3e7e4]"
                )}
              >
                <Modal.Heading className="text-lg font-semibold tracking-[-0.02em]">
                  Add Movie, Series or Live Stream
                </Modal.Heading>
                <p
                  className={cn(
                    "mt-1 text-xs",
                    isDark ? "text-[#9ba69f]" : "text-[#646d67]"
                  )}
                >
                  Enter title details, pick a poster, and choose where it appears.
                </p>
              </Modal.Header>

              <form
                onSubmit={form.handleSubmit(handleCreateContent)}
                className="flex min-h-0 flex-1 flex-col overflow-hidden"
              >
                <Modal.Body className="fy-scroll grid min-h-0 flex-1 grid-cols-1 gap-6 overflow-y-auto px-6 py-5 md:grid-cols-[1fr_200px]">
                  <div className="space-y-4">
                    <FormInput
                      control={form.control}
                      name="title"
                      label="Title"
                      tone={theme}
                      placeholder="e.g. IND vs AUS Live Final"
                    />

                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                      <FormSelect
                        control={form.control}
                        name="type"
                        label="Type"
                        tone={theme}
                        options={CONTENT_TYPE_OPTIONS}
                      />
                      <FormSelect
                        control={form.control}
                        name="plan"
                        label="Plan Tier"
                        tone={theme}
                        options={PLAN_TIER_OPTIONS}
                      />
                      <FormSelect
                        control={form.control}
                        name="rail"
                        label="Home Rail"
                        tone={theme}
                        options={RAIL_PLACEMENT_OPTIONS}
                      />
                    </div>

                    <div className="space-y-2">
                      <p
                        className={cn(
                          "text-xs font-semibold tracking-[0.01em]",
                          isDark ? "text-slate-200" : "text-[#3f4842]"
                        )}
                      >
                        Poster Thumbnail
                      </p>
                      <input
                        ref={posterInputRef}
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        className="hidden"
                        onChange={(e) => {
                          void handlePosterFile(e.target.files?.[0]);
                        }}
                      />
                      <div
                        role="region"
                        aria-label="Poster thumbnail dropzone"
                        onDragEnter={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          if (!isUploadingPoster) setIsDraggingPoster(true);
                        }}
                        onDragOver={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          if (!isUploadingPoster) setIsDraggingPoster(true);
                        }}
                        onDragLeave={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                            setIsDraggingPoster(false);
                          }
                        }}
                        onDrop={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          setIsDraggingPoster(false);
                          void handlePosterFile(e.dataTransfer.files?.[0]);
                        }}
                        style={
                          isDraggingPoster
                            ? {
                                borderColor: accent,
                                backgroundColor: `color-mix(in srgb, ${accent} 10%, transparent)`,
                              }
                            : undefined
                        }
                        className={cn(
                          "flex flex-col items-center justify-between gap-3 rounded-2xl border border-dashed px-4 py-3.5 transition-colors sm:flex-row",
                          isDark
                            ? "border-white/20 bg-white/[0.03]"
                            : "border-[#c7d0ca] bg-[#f5f7f5]"
                        )}
                      >
                        <div className="flex items-center gap-3">
                          <span
                            className={cn(
                              "grid size-10 shrink-0 place-items-center rounded-xl",
                              isDark ? "bg-white/[0.06]" : "bg-white shadow-xs"
                            )}
                          >
                            {isUploadingPoster ? (
                              <Loader2
                                className="size-5 animate-spin"
                                style={{ color: accent }}
                              />
                            ) : (
                              <ImagePlus className="size-5" style={{ color: accent }} />
                            )}
                          </span>
                          <div className="min-w-0 text-left">
                            <p className="text-xs font-semibold">
                              {isUploadingPoster
                                ? "Uploading poster..."
                                : isDraggingPoster
                                ? "Release to upload poster"
                                : "Drop poster image here"}
                            </p>
                            <p
                              className={cn(
                                "text-[11px]",
                                isDark ? "text-[#9ba69f]" : "text-[#646d67]"
                              )}
                            >
                              JPEG, PNG, or WebP up to 5 MB
                            </p>
                          </div>
                        </div>
                        <Button
                          type="button"
                          size="sm"
                          variant="secondary"
                          isDisabled={isUploadingPoster}
                          onPress={() => posterInputRef.current?.click()}
                          className="h-8 shrink-0 rounded-full px-3.5 text-xs font-medium"
                        >
                          <Upload className="size-3.5" />
                          Browse
                        </Button>
                      </div>
                    </div>

                    <div className="space-y-2">
                      <p
                        className={cn(
                          "text-xs font-semibold tracking-[0.01em]",
                          isDark ? "text-slate-200" : "text-[#3f4842]"
                        )}
                      >
                        Quick Poster Picker
                      </p>
                      <div className="grid grid-cols-4 gap-2 sm:grid-cols-8">
                        {POSTER_PRESETS.map((preset) => {
                          const active = selectedPoster === preset.path;
                          return (
                            <Button
                              key={preset.path}
                              type="button"
                              variant="ghost"
                              aria-label={`Select ${preset.label} poster`}
                              onPress={() =>
                                form.setValue("poster", preset.path, { shouldValidate: true })
                              }
                              className={cn(
                                "relative h-14 w-full min-w-0 overflow-hidden rounded-lg p-0 transition",
                                active
                                  ? "scale-[1.03] ring-2"
                                  : "opacity-65 ring-1 ring-black/15 hover:opacity-100 dark:ring-white/15"
                              )}
                              style={active ? { outlineColor: accent, boxShadow: `0 0 0 2px ${accent}` } : undefined}
                            >
                              <img
                                src={preset.path}
                                alt={preset.label}
                                className="size-full object-cover"
                              />
                            </Button>
                          );
                        })}
                      </div>
                    </div>

                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <FormInput
                        control={form.control}
                        name="poster"
                        label="Poster Path or URL"
                        tone={theme}
                      />
                      <FormInput
                        control={form.control}
                        name="tag"
                        label="Badge Label"
                        tone={theme}
                      />
                    </div>

                    <FormCheckbox
                      control={form.control}
                      name="top10"
                      label="Feature in Top 10"
                      tone={theme}
                      className="pt-1"
                    />

                    {selectedCreateType === "series" && (
                      <div
                        className={cn(
                          "flex items-start gap-2 rounded-xl border px-3 py-2.5 text-xs",
                          isDark
                            ? "border-amber-400/25 bg-amber-500/10 text-amber-200"
                            : "border-amber-500/30 bg-amber-50 text-amber-900"
                        )}
                      >
                        <AlertCircle className="mt-0.5 size-4 shrink-0 text-amber-500" />
                        <p>Series saves details only. Episode video uploads are not available yet.</p>
                      </div>
                    )}
                  </div>

                  {/* Live Poster Card Preview */}
                  <div className="hidden flex-col gap-2 md:sticky md:top-0 md:flex md:self-start">
                    <p
                      className={cn(
                        "text-xs font-semibold tracking-[0.01em]",
                        isDark ? "text-slate-200" : "text-[#3f4842]"
                      )}
                    >
                      Card Preview
                    </p>
                    <div className="relative aspect-[3/4] w-full overflow-hidden rounded-2xl bg-[#111520] ring-1 ring-black/10 dark:ring-white/15">
                      <img
                        src={selectedPoster || "/images/poster-vertical-action.jpg"}
                        alt={previewTitle || "Poster preview"}
                        className="size-full object-cover"
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/20 to-transparent" />
                      {previewTop10 && (
                        <span className="absolute top-0 right-2 flex flex-col items-center rounded-b-md bg-gradient-to-b from-[#6d28d9] to-[#db2777] px-1.5 py-1 text-center leading-none text-white shadow-lg">
                          <span className="text-[8px] font-bold tracking-wider">TOP</span>
                          <span className="mt-0.5 text-[11px] font-extrabold">10</span>
                        </span>
                      )}
                      <div className="absolute inset-x-2.5 bottom-2.5 text-center">
                        <p className="line-clamp-2 text-xs font-bold text-white drop-shadow">
                          {previewTitle?.trim() || "Untitled"}
                        </p>
                        <span className="mt-1.5 inline-block rounded bg-black/75 px-2 py-0.5 text-[9px] font-bold tracking-wider text-amber-300 uppercase">
                          {previewTag?.trim() || "NEW"}
                        </span>
                      </div>
                    </div>
                    <p
                      className={cn(
                        "text-center text-[11px]",
                        isDark ? "text-[#9ba69f]" : "text-[#646d67]"
                      )}
                    >
                      {TYPE_LABELS[selectedCreateType] ?? selectedCreateType} · {previewPlan} ·{" "}
                      {RAIL_LABELS[previewRail] ?? previewRail}
                    </p>
                  </div>
                </Modal.Body>

                <Modal.Footer
                  className={cn(
                    "shrink-0 gap-2.5 border-t px-6 py-4",
                    isDark ? "border-[#243029] bg-[#111712]/60" : "border-[#e3e7e4] bg-[#f5f6f5]"
                  )}
                >
                  <Button
                    type="button"
                    variant="outline"
                    onPress={addModal.close}
                    className={cn(
                      "h-10 rounded-full px-5 text-sm font-medium",
                      isDark
                        ? "border-[#243029] text-[#e7eee9] hover:bg-white/5"
                        : "border-[#cfd6d1] bg-white text-[#131a15] hover:bg-[#ebeeec]"
                    )}
                  >
                    Cancel
                  </Button>
                  <Button
                    type="submit"
                    isDisabled={createMutation.isPending || isUploadingPoster}
                    className="h-10 rounded-full px-6 text-sm font-semibold text-white"
                    style={{ background: accent }}
                  >
                    {createMutation.isPending
                      ? "Saving..."
                      : isUploadingPoster
                      ? "Uploading Poster..."
                      : "Save Title"}
                  </Button>
                </Modal.Footer>
              </form>
            </Modal.Dialog>
          </Modal.Container>
        </Modal.Backdrop>

        {/* Movie Video Upload Modal */}
        <Modal.Backdrop
          isOpen={uploadModal.isOpen}
          onOpenChange={(open) => {
            if (!open && !isUploading) uploadModal.close();
          }}
          variant="blur"
        >
          <Modal.Container placement="center" size="md">
            <Modal.Dialog
              className={cn(
                "flex max-h-[calc(100dvh-2rem)] flex-col overflow-hidden rounded-[24px] p-0 shadow-2xl",
                portalDialogClass
              )}
            >
              <Modal.CloseTrigger
                className={cn(
                  "z-10",
                  isDark
                    ? "text-[#9ba69f] hover:bg-white/10 hover:text-[#e7eee9]"
                    : "text-[#646d67] hover:bg-black/5 hover:text-[#131a15]"
                )}
              />
              <Modal.Header
                className={cn(
                  "shrink-0 border-b px-6 py-5",
                  isDark ? "border-[#243029]" : "border-[#e3e7e4]"
                )}
              >
                <Modal.Heading className="text-lg font-semibold tracking-[-0.02em]">
                  Upload Video
                </Modal.Heading>
                <p className={cn("mt-1 text-xs", isDark ? "text-[#9ba69f]" : "text-[#646d67]")}>
                  {uploadTarget ? uploadTarget.title : "Select a movie file to upload in chunks."}
                </p>
              </Modal.Header>

              <Modal.Body className="fy-scroll min-h-0 flex-1 space-y-4 overflow-y-auto px-6 py-5">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="video/*"
                  className="hidden"
                  onChange={(e) => {
                    handleVideoFile(e.target.files?.[0]);
                  }}
                />

                <div
                  role="region"
                  aria-label="Video file dropzone"
                  onDragEnter={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    if (!isUploading) setIsDraggingVideo(true);
                  }}
                  onDragOver={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    if (!isUploading) setIsDraggingVideo(true);
                  }}
                  onDragLeave={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                      setIsDraggingVideo(false);
                    }
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setIsDraggingVideo(false);
                    handleVideoFile(e.dataTransfer.files?.[0]);
                  }}
                  style={
                    isDraggingVideo
                      ? {
                          borderColor: accent,
                          backgroundColor: `color-mix(in srgb, ${accent} 10%, transparent)`,
                        }
                      : undefined
                  }
                  className={cn(
                    "flex flex-col items-center justify-center gap-3 rounded-2xl border border-dashed px-4 py-7 text-center transition-colors",
                    isDark
                      ? "border-white/20 bg-white/[0.03]"
                      : "border-[#c7d0ca] bg-[#f5f7f5]"
                  )}
                >
                  <FileVideo className="size-8" style={{ color: accent }} />
                  {selectedFile ? (
                    <div className="space-y-1">
                      <p className="text-xs font-medium">{selectedFile.name}</p>
                      <p className="text-[11px] opacity-70">
                        {formatFileSize(selectedFile.size)} (
                        {Math.max(1, Math.ceil(selectedFile.size / (10 * 1024 * 1024)))} parts)
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-1">
                      <p className="text-xs font-semibold">
                        {isDraggingVideo ? "Release to select video" : "Drop video file here"}
                      </p>
                      <p className="text-[11px] opacity-70">MP4, MKV, MOV, or WebM</p>
                    </div>
                  )}
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    isDisabled={isUploading}
                    onPress={() => fileInputRef.current?.click()}
                    className="rounded-full"
                  >
                    <Upload className="size-3.5" />
                    {selectedFile ? "Change File" : "Choose Video File"}
                  </Button>
                </div>

                {uploadProgress && (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="opacity-80">
                        {uploadProgress.stage === "initializing"
                          ? "Preparing upload..."
                          : uploadProgress.stage === "verifying"
                          ? "Verifying uploaded parts..."
                          : uploadProgress.stage === "done"
                          ? "Queued for processing"
                          : `Uploading part ${uploadProgress.uploadedParts} of ${uploadProgress.totalParts}`}
                      </span>
                      <span className="font-semibold tabular-nums">{uploadProgress.percent}%</span>
                    </div>
                    <div
                      role="progressbar"
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-valuenow={uploadProgress.percent}
                      className="h-2 w-full overflow-hidden rounded-full bg-black/10 dark:bg-white/10"
                    >
                      <div
                        className="h-full rounded-full transition-all duration-200"
                        style={{ width: `${uploadProgress.percent}%`, background: accent }}
                      />
                    </div>
                  </div>
                )}
              </Modal.Body>

              <Modal.Footer
                className={cn(
                  "shrink-0 gap-2.5 border-t px-6 py-4",
                  isDark ? "border-[#243029] bg-[#111712]/60" : "border-[#e3e7e4] bg-[#f5f6f5]"
                )}
              >
                <Button
                  type="button"
                  variant="outline"
                  onPress={() => void handleCancelUpload()}
                  className={cn(
                    "h-10 rounded-full px-5 text-sm font-medium",
                    isDark
                      ? "border-[#243029] text-[#e7eee9] hover:bg-white/5"
                      : "border-[#cfd6d1] bg-white text-[#131a15] hover:bg-[#ebeeec]"
                  )}
                >
                  {isUploading || uploadTarget?.status === "UPLOADING" ? "Cancel Upload" : "Close"}
                </Button>
                <Button
                  type="button"
                  isDisabled={!selectedFile || isUploading}
                  onPress={() => void handleStartUpload()}
                  className="h-10 rounded-full px-6 text-sm font-semibold text-white"
                  style={{ background: accent }}
                >
                  {isUploading ? "Uploading..." : "Start Upload"}
                </Button>
              </Modal.Footer>
            </Modal.Dialog>
          </Modal.Container>
        </Modal.Backdrop>

        {/* Live Stream Setup Modal */}
        <Modal.Backdrop
          isOpen={streamSetupModal.isOpen}
          onOpenChange={streamSetupModal.setIsOpen}
          variant="blur"
        >
          <Modal.Container placement="center" size="md">
            <Modal.Dialog
              className={cn(
                "flex max-h-[calc(100dvh-2rem)] flex-col overflow-hidden rounded-[24px] p-0 shadow-2xl",
                portalDialogClass
              )}
            >
              <Modal.CloseTrigger
                className={cn(
                  "z-10",
                  isDark
                    ? "text-[#9ba69f] hover:bg-white/10 hover:text-[#e7eee9]"
                    : "text-[#646d67] hover:bg-black/5 hover:text-[#131a15]"
                )}
              />
              <Modal.Header
                className={cn(
                  "shrink-0 border-b px-6 py-5",
                  isDark ? "border-[#243029]" : "border-[#e3e7e4]"
                )}
              >
                <Modal.Heading className="text-lg font-semibold tracking-[-0.02em]">
                  Stream Setup
                </Modal.Heading>
                <p className={cn("mt-1 text-xs", isDark ? "text-[#9ba69f]" : "text-[#646d67]")}>
                  {streamSetupTarget ? streamSetupTarget.title : "Live broadcast settings"}
                </p>
              </Modal.Header>

              <Modal.Body className="fy-scroll min-h-0 flex-1 space-y-4 overflow-y-auto px-6 py-5">
                {streamSetupTarget && (
                  <>
                    <div className="space-y-1.5">
                      <p className="text-xs font-semibold opacity-80">Server URL</p>
                      <div className="flex items-center gap-2">
                        <div
                          className={cn(
                            "flex-1 truncate rounded-xl border px-3 py-2 font-mono text-xs",
                            isDark
                              ? "border-[#243029] bg-[#111712] text-[#e7eee9]"
                              : "border-[#d8dfda] bg-[#f5f7f5] text-[#131a15]"
                          )}
                        >
                          {RTMP_SERVER_URL}
                        </div>
                        <Button
                          type="button"
                          size="sm"
                          variant="secondary"
                          onPress={() => void handleCopyValue(RTMP_SERVER_URL, "Server URL")}
                          className="h-9 shrink-0 rounded-full px-3.5 text-xs"
                        >
                          <Copy className="size-3.5" />
                          Copy
                        </Button>
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between">
                        <p className="text-xs font-semibold opacity-80">Stream Key</p>
                        {streamSetupTarget.streamKey && (
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            onPress={() => setShowStreamKey((prev) => !prev)}
                            className="h-6 rounded-full px-2 text-[11px]"
                          >
                            {showStreamKey ? (
                              <>
                                <EyeOff className="size-3" />
                                Hide
                              </>
                            ) : (
                              <>
                                <Eye className="size-3" />
                                Show
                              </>
                            )}
                          </Button>
                        )}
                      </div>

                      {streamSetupTarget.streamKey ? (
                        <div className="flex items-center gap-2">
                          <div
                            className={cn(
                              "flex-1 truncate rounded-xl border px-3 py-2 font-mono text-xs",
                              isDark
                                ? "border-[#243029] bg-[#111712] text-[#e7eee9]"
                                : "border-[#d8dfda] bg-[#f5f7f5] text-[#131a15]"
                            )}
                          >
                            {showStreamKey
                              ? streamSetupTarget.streamKey
                              : "••••••••••••••••••••••••••••••••"}
                          </div>
                          <Button
                            type="button"
                            size="sm"
                            variant="secondary"
                            onPress={() =>
                              void handleCopyValue(
                                streamSetupTarget.streamKey || "",
                                "Stream key"
                              )
                            }
                            className="h-9 shrink-0 rounded-full px-3.5 text-xs"
                          >
                            <Copy className="size-3.5" />
                            Copy
                          </Button>
                        </div>
                      ) : (
                        <p className="text-xs opacity-70">
                          No stream key yet. Generate one to start broadcasting from OBS.
                        </p>
                      )}
                    </div>

                    <div
                      className={cn(
                        "rounded-xl border px-3.5 py-3 text-xs leading-relaxed",
                        isDark
                          ? "border-[#243029] bg-[#111712] text-[#c7d1cb]"
                          : "border-[#e3e7e4] bg-[#f5f7f5] text-[#49524c]"
                      )}
                    >
                      <p className="font-semibold">
                        Status: {getStatusMeta(streamSetupTarget).label}
                        {streamSetupTarget.liveSession
                          ? ` · Session s${streamSetupTarget.liveSession}`
                          : ""}
                      </p>
                      <p className="mt-1 opacity-80">
                        Click Go Live first, then paste the Server URL and Stream Key in OBS
                        Settings &gt; Stream and press Start Streaming.
                      </p>
                    </div>
                  </>
                )}
              </Modal.Body>

              <Modal.Footer
                className={cn(
                  "shrink-0 justify-between gap-2.5 border-t px-6 py-4",
                  isDark ? "border-[#243029] bg-[#111712]/60" : "border-[#e3e7e4] bg-[#f5f6f5]"
                )}
              >
                <Button
                  type="button"
                  variant="outline"
                  isDisabled={rotateKeyMutation.isPending}
                  onPress={() => void handleRotateStreamKey()}
                  className={cn(
                    "h-10 rounded-full px-4 text-xs font-medium",
                    isDark
                      ? "border-[#243029] text-[#e7eee9] hover:bg-white/5"
                      : "border-[#cfd6d1] bg-white text-[#131a15] hover:bg-[#ebeeec]"
                  )}
                >
                  <RefreshCw className="size-3.5" />
                  {streamSetupTarget?.streamKey ? "Rotate Key" : "Generate Key"}
                </Button>
                <Button
                  type="button"
                  onPress={streamSetupModal.close}
                  className="h-10 rounded-full px-6 text-sm font-semibold text-white"
                  style={{ background: accent }}
                >
                  Done
                </Button>
              </Modal.Footer>
            </Modal.Dialog>
          </Modal.Container>
        </Modal.Backdrop>

        <LogoutConfirmDialog
          open={logoutModal.isOpen}
          onOpenChange={logoutModal.setIsOpen}
          email={admin.email}
          title="Log out of Studio?"
          redirectTo="/admin/login"
          tone={theme}
          onLogout={logoutAdminSession}
        />
      </div>
    </MotionConfig>
  );
}
