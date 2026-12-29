"use client";

import { useMemo } from "react";
import Link from "next/link";
import { Button, Chip } from "@heroui/react";
import { Play, Radio, RefreshCw, Tv } from "lucide-react";
import { LoadingState } from "@/components/common/loading-state";
import Footer from "@/components/ui/hero-01-utils/footer";
import Sidebar from "@/components/ui/hero-01-utils/sidebar";
import { cn } from "@/lib/utils";
import { usePublicCatalogQuery } from "@/queries/use-public-catalog";

export default function LivePage() {
  const catalogQuery = usePublicCatalogQuery();

  const liveStreams = useMemo(
    () =>
      (catalogQuery.data ?? []).filter(
        (item) => item.type === "live" && (item.liveState === "LIVE" || item.isLive)
      ),
    [catalogQuery.data]
  );

  const featured = liveStreams[0] ?? null;

  return (
    <div className="min-h-screen w-full bg-[#0b0e14] text-white">
      <Sidebar />

      <main className="mx-auto max-w-[1440px] px-4 pt-6 pb-16 md:pl-24 md:pr-8 md:pt-8">
        <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
          <div>
            <div className="flex items-center gap-2.5">
              <h1 className="text-2xl font-bold tracking-tight text-white sm:text-3xl">
                Live Streams
              </h1>
              {liveStreams.length > 0 && (
                <Chip
                  size="sm"
                  variant="soft"
                  className="h-6 bg-rose-500/20 px-2.5 text-[11px] font-bold text-rose-300"
                >
                  <Radio className="mr-1 inline size-3 animate-pulse" />
                  {liveStreams.length} On Air
                </Chip>
              )}
            </div>
            <p className="mt-1 text-sm text-[#8f98b2]">
              Watch live sports, events, and broadcasts streaming right now.
            </p>
          </div>

          <Button
            type="button"
            variant="outline"
            isDisabled={catalogQuery.isFetching}
            onPress={() => void catalogQuery.refetch()}
            className="h-9 gap-2 rounded-full border-white/15 bg-white/[0.05] px-4 text-xs font-medium text-white hover:bg-white/10"
          >
            <RefreshCw className={cn("size-3.5", catalogQuery.isFetching && "animate-spin")} />
            Refresh
          </Button>
        </div>

        {catalogQuery.isLoading ? (
          <div className="flex min-h-[360px] items-center justify-center rounded-2xl border border-white/10 bg-[#111520]">
            <LoadingState label="Checking live channels..." />
          </div>
        ) : liveStreams.length === 0 ? (
          <section className="flex min-h-[380px] flex-col items-center justify-center gap-4 rounded-2xl border border-white/10 bg-gradient-to-b from-[#131824] to-[#0e121b] px-6 text-center">
            <span className="grid size-14 place-items-center rounded-2xl bg-white/[0.06] text-slate-300">
              <Tv className="size-7" />
            </span>
            <div className="space-y-1">
              <h2 className="text-lg font-semibold text-white">No live streams right now</h2>
              <p className="max-w-md text-sm text-[#8f98b2]">
                When a broadcast goes live, it will show up here automatically.
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
              <Link
                href="/"
                className="inline-flex h-10 items-center rounded-full bg-gradient-to-r from-[#095ae5] to-[#e11d74] px-6 text-sm font-semibold text-white hover:brightness-110"
              >
                Browse Movies
              </Link>
              <Button
                type="button"
                variant="outline"
                isDisabled={catalogQuery.isFetching}
                onPress={() => void catalogQuery.refetch()}
                className="h-10 rounded-full border-white/15 bg-white/[0.05] px-5 text-sm font-medium text-white hover:bg-white/10"
              >
                Check Again
              </Button>
            </div>
          </section>
        ) : (
          <div className="space-y-8">
            {/* Featured Live Spotlight */}
            {featured && (
              <section className="relative overflow-hidden rounded-2xl border border-white/10 bg-[#111520]">
                <div className="relative aspect-[16/9] max-h-[440px] w-full">
                  <img
                    src={featured.poster}
                    alt={featured.title}
                    className="size-full object-cover"
                  />
                  <div className="absolute inset-0 bg-gradient-to-r from-black/92 via-black/55 to-black/20" />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-transparent to-transparent" />

                  <div className="absolute inset-x-0 bottom-0 flex max-w-2xl flex-col gap-3 p-6 sm:p-8">
                    <div className="flex flex-wrap items-center gap-2">
                      <Chip
                        size="sm"
                        variant="soft"
                        className="h-6 bg-rose-600 px-2.5 text-[10px] font-bold tracking-wider text-white"
                      >
                        <Radio className="mr-1 inline size-3 animate-pulse" />
                        LIVE NOW
                      </Chip>
                      <Chip
                        size="sm"
                        variant="soft"
                        className="h-6 bg-white/15 px-2.5 text-[10px] font-semibold text-white backdrop-blur"
                      >
                        {featured.plan}
                      </Chip>
                    </div>

                    <h2 className="text-2xl font-bold tracking-tight text-white sm:text-4xl">
                      {featured.title}
                    </h2>
                    <p className="text-sm text-white/70">
                      Streaming live on PgaStream. Join the broadcast now.
                    </p>

                    <div className="pt-1">
                      <Link
                        href={`/watch/${encodeURIComponent(featured.id)}`}
                        className="inline-flex h-11 items-center gap-2 rounded-lg bg-gradient-to-r from-[#095ae5] via-[#6d3cf6] to-[#e11d74] px-7 text-sm font-semibold text-white shadow-lg transition hover:brightness-110"
                      >
                        <Play className="size-4 fill-current" />
                        Watch Live
                      </Link>
                    </div>
                  </div>
                </div>
              </section>
            )}

            {/* All Live Channels Grid */}
            <section>
              <h2 className="mb-4 text-lg font-bold tracking-tight text-white sm:text-xl">
                On Air Now
              </h2>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                {liveStreams.map((stream) => (
                  <Link
                    key={stream.id}
                    href={`/watch/${encodeURIComponent(stream.id)}`}
                    className="group overflow-hidden rounded-xl border border-white/[0.08] bg-[#111520] transition duration-200 hover:border-white/25 hover:bg-[#161c2a]"
                  >
                    <div className="relative aspect-video w-full overflow-hidden bg-black">
                      <img
                        src={stream.poster}
                        alt={stream.title}
                        className="size-full object-cover transition duration-500 group-hover:scale-105"
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-transparent" />
                      <span className="absolute top-2.5 left-2.5 inline-flex items-center gap-1 rounded-md bg-rose-600/95 px-2 py-0.5 text-[10px] font-bold tracking-wider text-white shadow">
                        <Radio className="size-3 animate-pulse" />
                        LIVE
                      </span>
                      <div className="absolute inset-0 flex items-center justify-center opacity-0 transition group-hover:opacity-100">
                        <span className="grid size-12 place-items-center rounded-full bg-black/60 text-white ring-1 ring-white/40 backdrop-blur-md">
                          <Play className="size-5 translate-x-0.5 fill-current" />
                        </span>
                      </div>
                    </div>

                    <div className="flex items-start justify-between gap-2 p-3.5">
                      <div className="min-w-0">
                        <h3 className="truncate text-sm font-semibold text-white">
                          {stream.title}
                        </h3>
                        <p className="mt-0.5 text-xs text-[#8f98b2]">
                          {stream.tag || "Live Broadcast"}
                        </p>
                      </div>
                      <Chip
                        size="sm"
                        variant="soft"
                        className="h-5 shrink-0 rounded bg-white/10 px-2 text-[10px] font-semibold text-white"
                      >
                        {stream.plan}
                      </Chip>
                    </div>
                  </Link>
                ))}
              </div>
            </section>
          </div>
        )}
      </main>

      <Footer />
    </div>
  );
}
