import type { SubscriptionPlan } from "@/types/auth.types";
import type { ContentType, RailPlacement, StudioContentItem } from "@/types/catalog.types";

export interface SelectOption<T extends string = string> {
  label: string;
  value: T;
}

export const PLAN_FILTER_OPTIONS: SelectOption<"ALL" | SubscriptionPlan>[] = [
  { label: "All Plans", value: "ALL" },
  { label: "Free", value: "FREE" },
  { label: "VIP", value: "VIP" },
  { label: "Premium", value: "PREMIUM" },
];

export const PLAN_TIER_OPTIONS: SelectOption<SubscriptionPlan>[] = [
  { label: "Free", value: "FREE" },
  { label: "VIP", value: "VIP" },
  { label: "Premium", value: "PREMIUM" },
];

export const CONTENT_TYPE_OPTIONS: SelectOption<ContentType>[] = [
  { label: "Movie", value: "movie" },
  { label: "Series", value: "series" },
  { label: "Live Match", value: "live" },
];

export const RAIL_PLACEMENT_OPTIONS: SelectOption<RailPlacement>[] = [
  { label: "Billboard", value: "billboard" },
  { label: "Top Picks", value: "top-picks" },
  { label: "New on PgaStream", value: "new-on-pgastream" },
];

export const PLAN_FILTER_LABELS: Record<string, string> = {
  ALL: "All Plans",
  FREE: "Free",
  VIP: "VIP",
  PREMIUM: "Premium",
};

export const TYPE_LABELS: Record<string, string> = {
  movie: "Movie",
  series: "Series",
  live: "Live Match",
};

export const RAIL_LABELS: Record<string, string> = {
  billboard: "Billboard",
  "top-picks": "Top Picks",
  "new-on-pgastream": "New on PgaStream",
};

export const PLAN_BADGE_STYLES: Record<SubscriptionPlan, string> = {
  FREE: "border-white/15 bg-white/5 text-slate-300",
  VIP: "border-amber-400/30 bg-amber-500/12 text-amber-300",
  PREMIUM: "border-violet-400/30 bg-violet-500/15 text-violet-300",
};

export const INITIAL_STUDIO_CATALOG: StudioContentItem[] = [
  {
    id: "ipl-mega",
    title: "IPL 2026: Mumbai vs Chennai",
    type: "live",
    plan: "FREE",
    rail: "billboard",
    tag: "Live Match • Free For You",
    poster: "/images/hero-stadium.jpg",
    isLive: true,
    top10: true,
  },
  {
    id: "shadow-protocol",
    title: "Shadow Protocol",
    type: "series",
    plan: "VIP",
    rail: "top-picks",
    tag: "New Season • VIP",
    poster: "/images/poster-thriller.jpg",
    isLive: false,
    top10: true,
  },
  {
    id: "cosmic-horizon",
    title: "Cosmic Horizon",
    type: "movie",
    plan: "PREMIUM",
    rail: "top-picks",
    tag: "Blockbuster • 4K",
    poster: "/images/poster-scifi.jpg",
    isLive: false,
    top10: false,
  },
  {
    id: "mahayoddha",
    title: "Mahayoddha",
    type: "series",
    plan: "FREE",
    rail: "top-picks",
    tag: "FREE FOR YOU",
    poster: "/images/poster-vertical-drama.jpg",
    isLive: false,
    top10: false,
  },
  {
    id: "grand-stage-nights",
    title: "Grand Stage Nights",
    type: "series",
    plan: "FREE",
    rail: "top-picks",
    tag: "FREE FOR YOU",
    poster: "/images/poster-vertical-comedy.jpg",
    isLive: false,
    top10: true,
  },
  {
    id: "mumbai-noir",
    title: "Mumbai Noir",
    type: "movie",
    plan: "FREE",
    rail: "new-on-pgastream",
    tag: "NEW EPISODES",
    poster: "/images/poster-vertical-action.jpg",
    isLive: false,
    top10: true,
  },
];
