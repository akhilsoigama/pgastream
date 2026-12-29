"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Button, buttonVariants, Chip, Input, TextField } from "@heroui/react";
import { ChevronRight, Play, Radio, Search, X } from "lucide-react";
import { toast } from "sonner";
import Sidebar from "@/components/ui/hero-01-utils/sidebar";
import HeroSection, { type BillboardSlide } from "@/components/ui/hero-01-utils/hero";
import Footer from "@/components/ui/hero-01-utils/footer";
import { LogoutConfirmDialog } from "@/components/ui/logout-confirm-dialog";
import { useDebounce } from "@/hooks/use-debounce";
import { useAuthSession } from "@/lib/auth-client";
import {
  usePublicCatalogQuery,
  usePublicCatalogSearchQuery,
} from "@/queries/use-public-catalog";
import type { StudioContentItem } from "@/types/catalog.types";
import { cn } from "@/lib/utils";

const billboardSlides: BillboardSlide[] = [
  {
    id: "ipl-mega",
    title: "IPL 2026: Mumbai vs Chennai",
    tag: "Live Match • Free For You",
    meta: "2026 • U/A • Hindi, English • 4K HDR",
    description:
      "Catch every over, big wicket, and last-ball finish live from a packed stadium with crisp picture and stadium sound.",
    genres: ["Cricket", "Live Sports", "4K HDR", "Dolby Atmos"],
    image: "/images/hero-stadium.jpg",
    ctaLabel: "Watch Now",
  },
  {
    id: "shadow-protocol",
    title: "Shadow Protocol",
    tag: "New Season • VIP",
    meta: "2026 • U/A 16+ • Hindi, Tamil • 8 Episodes",
    description:
      "When a global satellite grid goes dark, one covert analyst races across neon skylines to stop a worldwide blackout.",
    genres: ["Action", "Thriller", "Espionage", "Original Series"],
    image: "/images/poster-thriller.jpg",
    ctaLabel: "Watch Now",
  },
  {
    id: "cosmic-horizon",
    title: "Cosmic Horizon",
    tag: "Blockbuster Premiere • PREMIUM",
    meta: "2026 • U/A 13+ • English • 2h 24m",
    description:
      "Beyond the outer rim of the sapphire nebula, a stranded explorer discovers an ancient signal that rewrites human history.",
    genres: ["Sci-Fi", "Adventure", "Space", "Dolby Atmos"],
    image: "/images/poster-scifi.jpg",
    ctaLabel: "Watch Now",
  },
  {
    id: "cricket-highlights",
    title: "T20 Super Over Classics",
    tag: "Trending Replay • Free For You",
    meta: "2026 • U • Multi-Language • 60fps",
    description:
      "Relive the sharpest yorkers, last-ball sixes, and nerve-wracking super overs under blazing stadium lights.",
    genres: ["Cricket", "Highlights", "Sports"],
    image: "/images/poster-cricket.jpg",
    ctaLabel: "Watch Now",
  },
  {
    id: "premier-league",
    title: "European Derby Night",
    tag: "Live Replay • VIP",
    meta: "2026 • U • English • 4K UHD",
    description:
      "Rain-soaked turf, roaring stands, and 90 minutes of relentless football action streamed in ultra-low latency.",
    genres: ["Football", "Sports", "Championship"],
    image: "/images/poster-football.jpg",
    ctaLabel: "Watch Now",
  },
];

interface PosterCardItem {
  id?: string;
  title: string;
  tag: string;
  top10?: boolean;
  poster: string;
  playable?: boolean;
  isLive?: boolean;
}

function toPosterCard(item: StudioContentItem): PosterCardItem {
  const isLiveNow = item.type === "live" && (item.liveState === "LIVE" || item.isLive);
  return {
    id: item.id,
    title: item.title,
    tag: isLiveNow ? `LIVE • ${item.plan}` : item.tag || item.plan,
    top10: item.top10,
    poster: item.poster,
    playable: true,
    isLive: isLiveNow,
  };
}

function toBillboardSlide(item: StudioContentItem): BillboardSlide {
  const isLiveNow = item.type === "live" && (item.liveState === "LIVE" || item.isLive);
  return {
    id: item.id,
    title: item.title,
    tag: isLiveNow ? `Live Now • ${item.plan}` : `${item.tag || item.plan}`,
    meta: isLiveNow ? "Live Broadcast • Streaming Now" : `${item.plan} Plan • Ready to Watch`,
    description: isLiveNow
      ? `Watch ${item.title} live right now on PgaStream.`
      : `Stream ${item.title} on demand anytime on PgaStream.`,
    genres: [item.type === "live" ? "Live Sports" : "Movie", item.plan],
    image: item.poster,
    ctaLabel: isLiveNow ? "Watch Live" : "Watch Now",
    playable: true,
    isLive: isLiveNow,
  };
}

const topPicks: PosterCardItem[] = [
  {
    title: "Mahayoddha",
    tag: "FREE FOR YOU",
    poster: "/images/poster-vertical-drama.jpg",
  },
  {
    title: "Grand Stage Nights",
    tag: "FREE FOR YOU",
    top10: true,
    poster: "/images/poster-vertical-comedy.jpg",
  },
  {
    title: "Midnight Fog",
    tag: "FREE FOR YOU",
    poster: "/images/poster-vertical-mystery.jpg",
  },
  {
    title: "Mumbai Noir",
    tag: "FREE FOR YOU",
    top10: true,
    poster: "/images/poster-vertical-action.jpg",
  },
  {
    title: "Shadow Protocol",
    tag: "VIP",
    poster: "/images/poster-thriller.jpg",
  },
  {
    title: "Cosmic Horizon",
    tag: "FREE FOR YOU",
    poster: "/images/poster-scifi.jpg",
  },
  {
    title: "IPL 2026 Finale",
    tag: "FINALE WEEK",
    top10: true,
    poster: "/images/poster-cricket.jpg",
  },
];

const newOnPgaStream: PosterCardItem[] = [
  {
    title: "Underworld Chase",
    tag: "NEW EPISODES",
    top10: true,
    poster: "/images/poster-vertical-action.jpg",
  },
  {
    title: "European Derby",
    tag: "LIVE 4K",
    poster: "/images/poster-football.jpg",
  },
  {
    title: "The Lantern Trail",
    tag: "FREE FOR YOU",
    poster: "/images/poster-vertical-mystery.jpg",
  },
  {
    title: "Spotlight Gala",
    tag: "FINALE WEEK",
    top10: true,
    poster: "/images/poster-vertical-comedy.jpg",
  },
  {
    title: "Empire of Ashes",
    tag: "VIP",
    poster: "/images/poster-vertical-drama.jpg",
  },
  {
    title: "Stadium Mega Night",
    tag: "FREE FOR YOU",
    poster: "/images/hero-stadium.jpg",
  },
  {
    title: "Deep Space 9",
    tag: "4K DOLBY",
    poster: "/images/poster-scifi.jpg",
  },
];

function PortraitRail({
  id,
  heading,
  items,
  isLoggedIn,
  plan,
  moreHref,
}: {
  id: string;
  heading: string;
  items: PosterCardItem[];
  isLoggedIn: boolean;
  plan?: string;
  moreHref?: string;
}) {
  return (
    <section id={id} className="mx-auto max-w-[1440px] px-4 pt-6 md:pl-24 md:pr-8">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-lg font-bold tracking-tight text-white sm:text-xl">{heading}</h2>
        {moreHref ? (
          <Link
            href={moreHref}
            className="inline-flex items-center gap-0.5 text-xs font-medium text-[#8f98b2] transition hover:text-white"
          >
            More <ChevronRight className="size-4" />
          </Link>
        ) : isLoggedIn ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onPress={() => toast.info(`Browsing all titles in ${heading}`)}
            className="h-7 gap-0.5 px-2 text-xs font-medium text-[#8f98b2] hover:bg-white/5 hover:text-white"
          >
            More <ChevronRight className="size-4" />
          </Button>
        ) : (
          <Link
            href="/login"
            className="inline-flex items-center gap-0.5 text-xs font-medium text-[#8f98b2] transition hover:text-white"
          >
            More <ChevronRight className="size-4" />
          </Link>
        )}
      </div>

      <div className="flex gap-3 overflow-x-auto pb-3 [scrollbar-width:none]">
        {items.map((item) => {
          const cardContent = (
            <>
              <img
                src={item.poster}
                alt={item.title}
                className="size-full object-cover transition duration-500 group-hover:scale-105 group-hover:brightness-90"
              />

              {/* Bottom Dark Vignette */}
              <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/20 to-transparent" />

              {/* Top-Left Live Indicator */}
              {item.isLive && (
                <span className="absolute top-2 left-2 inline-flex items-center gap-1 rounded-md bg-rose-600/95 px-2 py-0.5 text-[10px] font-bold tracking-wider text-white shadow">
                  <Radio className="size-3 animate-pulse" />
                  LIVE
                </span>
              )}

              {/* Top-Right Stacked TOP 10 Badge */}
              {item.top10 && (
                <span className="absolute top-0 right-2 flex flex-col items-center rounded-b-md bg-gradient-to-b from-[#6d28d9] to-[#db2777] px-1.5 py-1 text-center leading-none text-white shadow-lg">
                  <span className="text-[8px] font-bold tracking-wider">TOP</span>
                  <span className="mt-0.5 text-[11px] font-extrabold">10</span>
                </span>
              )}

              {/* Hover Play Icon */}
              <div className="absolute inset-0 flex items-center justify-center opacity-0 transition duration-200 group-hover:opacity-100">
                <span className="flex size-11 items-center justify-center rounded-full bg-black/55 text-white ring-1 ring-white/40 backdrop-blur-md">
                  <Play className="size-5 fill-current translate-x-0.5" />
                </span>
              </div>

              {/* Bottom Poster Title + FREE FOR YOU / Tag Pill */}
              <div className="absolute inset-x-2.5 bottom-2.5 flex flex-col items-center text-center">
                <p className="line-clamp-1 text-xs font-bold tracking-wide text-white drop-shadow-[0_2px_4px_rgba(0,0,0,0.95)] sm:text-sm">
                  {item.title}
                </p>
                <span className="mt-1.5 rounded bg-black/75 px-2 py-0.5 text-[9px] font-bold tracking-wider text-amber-300 uppercase ring-1 ring-white/15 backdrop-blur-sm">
                  {item.tag}
                </span>
              </div>
            </>
          );

          const cardClassName =
            "group relative aspect-[3/4] w-[150px] shrink-0 overflow-hidden rounded-xl bg-[#111520] text-left ring-1 ring-white/[0.06] transition duration-300 hover:z-10 hover:scale-[1.03] hover:ring-2 hover:ring-white/35 sm:w-[170px] lg:w-[186px]";

          if (item.playable && item.id) {
            return (
              <Link
                key={`${id}-${item.id}`}
                href={`/watch/${encodeURIComponent(item.id)}`}
                className={cardClassName}
              >
                {cardContent}
              </Link>
            );
          }

          return isLoggedIn ? (
            <Button
              key={`${id}-${item.title}`}
              type="button"
              variant="ghost"
              onPress={() =>
                toast.success(`Playing "${item.title}"${plan ? ` (${plan} plan)` : ""}`)
              }
              className={cn(cardClassName, "h-auto min-w-0 p-0")}
            >
              {cardContent}
            </Button>
          ) : (
            <Link key={`${id}-${item.title}`} href="/login" className={cardClassName}>
              {cardContent}
            </Link>
          );
        })}
      </div>
    </section>
  );
}

export default function AgencyHeroSection() {
  const { session, isLoggedIn } = useAuthSession();
  const [logoutOpen, setLogoutOpen] = useState(false);
  const [searchText, setSearchText] = useState("");
  const debouncedSearch = useDebounce(searchText, 250);

  const catalogQuery = usePublicCatalogQuery();
  const searchQuery = usePublicCatalogSearchQuery(debouncedSearch);
  const liveCatalog = catalogQuery.data ?? [];

  const { activeSlides, liveNowRail, topPicksRail, newRail } = useMemo(() => {
    if (liveCatalog.length === 0) {
      return {
        activeSlides: billboardSlides,
        liveNowRail: [] as PosterCardItem[],
        topPicksRail: topPicks,
        newRail: newOnPgaStream,
      };
    }

    const billboardItems = liveCatalog.filter((i) => i.rail === "billboard");
    const liveItems = liveCatalog.filter((i) => i.type === "live" && (i.liveState === "LIVE" || i.isLive));
    const topPickItems = liveCatalog.filter((i) => i.rail === "top-picks");
    const newestItems = liveCatalog.filter((i) => i.rail === "new-on-pgastream");

    return {
      activeSlides: (billboardItems.length > 0 ? billboardItems : liveCatalog.slice(0, 5)).map(
        toBillboardSlide
      ),
      liveNowRail: liveItems.map(toPosterCard),
      topPicksRail: (topPickItems.length > 0 ? topPickItems : liveCatalog).map(toPosterCard),
      newRail: (newestItems.length > 0 ? newestItems : liveCatalog).map(toPosterCard),
    };
  }, [liveCatalog]);

  const searchResults = (searchQuery.data ?? []).map(toPosterCard);
  const isSearching = debouncedSearch.trim().length > 0;

  return (
    <div className="min-h-screen w-full bg-[#0b0e14] text-white">
      <Sidebar />

      <main className="pb-12">
        <HeroSection slides={activeSlides} />

        {/* Storefront Search Bar */}
        <section className="mx-auto max-w-[1440px] px-4 pt-6 md:pl-24 md:pr-8">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <TextField
              aria-label="Search movies and live sports"
              value={searchText}
              onChange={setSearchText}
              className="w-full sm:max-w-md"
            >
              <div className="relative">
                <Search className="pointer-events-none absolute top-1/2 left-3.5 z-10 size-4 -translate-y-1/2 text-slate-400" />
                <Input
                  placeholder="Search movies and live sports..."
                  fullWidth
                  className="h-11 rounded-full border border-white/12 bg-[#111520] pl-10 pr-10 text-sm text-white placeholder:text-slate-400"
                />
                {searchText && (
                  <Button
                    type="button"
                    variant="ghost"
                    isIconOnly
                    aria-label="Clear search"
                    onPress={() => setSearchText("")}
                    className="absolute top-1/2 right-1.5 size-8 min-w-0 -translate-y-1/2 rounded-full p-0 text-slate-400 hover:bg-white/10 hover:text-white"
                  >
                    <X className="size-4" />
                  </Button>
                )}
              </div>
            </TextField>

            {liveCatalog.length > 0 && (
              <p className="text-xs text-slate-400">
                {liveCatalog.length} {liveCatalog.length === 1 ? "title" : "titles"} ready to watch
              </p>
            )}
          </div>
        </section>

        {isSearching ? (
          searchResults.length > 0 ? (
            <PortraitRail
              id="search-results"
              heading={`Results for "${debouncedSearch.trim()}"`}
              items={searchResults}
              isLoggedIn={isLoggedIn}
              plan={session?.plan}
            />
          ) : (
            <section className="mx-auto max-w-[1440px] px-4 pt-6 md:pl-24 md:pr-8">
              <div className="rounded-2xl border border-white/10 bg-[#111520] px-5 py-8 text-center">
                <p className="text-sm font-medium text-white">
                  {searchQuery.isLoading ? "Searching..." : "No matching titles found"}
                </p>
                <p className="mt-1 text-xs text-slate-400">
                  Try another title or clear your search.
                </p>
              </div>
            </section>
          )
        ) : (
          <>
            {liveNowRail.length > 0 && (
              <PortraitRail
                id="live-now"
                heading="Live Now"
                items={liveNowRail}
                isLoggedIn={isLoggedIn}
                plan={session?.plan}
                moreHref="/live"
              />
            )}

            <PortraitRail
              id="top-picks"
              heading="Top Picks For You"
              items={topPicksRail}
              isLoggedIn={isLoggedIn}
              plan={session?.plan}
            />
            <PortraitRail
              id="live-sports"
              heading="New on PgaStream"
              items={newRail}
              isLoggedIn={isLoggedIn}
              plan={session?.plan}
            />
          </>
        )}

        {/* Subscription Plans Strip */}
        <section id="plans" className="mx-auto max-w-[1440px] px-4 pt-8 md:pl-24 md:pr-8">
          <div className="flex flex-col items-start justify-between gap-4 rounded-2xl border border-white/[0.08] bg-gradient-to-r from-[#141925] via-[#10141f] to-[#0b0e14] p-5 sm:flex-row sm:items-center">
            <div>
              <p className="text-xs font-semibold tracking-wider text-blue-400 uppercase">
                PgaStream Plans
              </p>
              <h3 className="mt-1 text-base font-semibold text-white sm:text-lg">
                Free (1 Screen) • VIP ₹149 (2 Screens) • Premium ₹299 (4 Screens • 4K)
              </h3>
              <p className="mt-0.5 text-xs text-[#8f98b2]">
                Stream live sports, originals, and blockbuster movies across your devices. Cancel anytime.
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-2.5">
              {isLoggedIn ? (
                <>
                  <Chip
                    size="sm"
                    variant="soft"
                    className="h-9 rounded-lg border border-emerald-400/25 bg-emerald-500/12 px-3.5 text-xs font-semibold text-emerald-200"
                  >
                    {session?.plan ?? "Active"}
                  </Chip>
                  <Button
                    type="button"
                    variant="outline"
                    onPress={() => setLogoutOpen(true)}
                    className="h-9 rounded-lg border-rose-400/30 bg-rose-500/12 px-4 text-xs font-semibold text-rose-200 hover:bg-rose-500/22 hover:text-white"
                  >
                    Log out
                  </Button>
                </>
              ) : (
                <>
                  <Link
                    href="/login"
                    className={cn(
                      buttonVariants({ variant: "outline" }),
                      "h-9 rounded-lg border-white/15 bg-white/[0.06] px-4 text-xs font-semibold text-white hover:bg-white/12"
                    )}
                  >
                    Sign in
                  </Link>
                  <Link
                    href="/signup"
                    className="inline-flex h-9 items-center rounded-lg bg-gradient-to-r from-[#095ae5] to-[#e11d74] px-5 text-xs font-semibold text-white transition hover:brightness-110"
                  >
                    Subscribe Now
                  </Link>
                </>
              )}
            </div>
          </div>
        </section>
      </main>

      <Footer />

      <LogoutConfirmDialog
        open={logoutOpen}
        onOpenChange={setLogoutOpen}
        email={session?.email}
      />
    </div>
  );
}
