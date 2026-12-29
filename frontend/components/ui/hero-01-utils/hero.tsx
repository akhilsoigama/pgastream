"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Button } from "@heroui/react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { Check, ChevronRight, Play, Plus } from "lucide-react";
import { toast } from "sonner";
import { useAuthSession } from "@/lib/auth-client";

export interface BillboardSlide {
  id: string;
  title: string;
  tag: string;
  meta: string;
  description: string;
  genres: string[];
  image: string;
  ctaLabel?: string;
  playable?: boolean;
  isLive?: boolean;
}

interface HeroSectionProps {
  slides: BillboardSlide[];
}

export default function HeroSection({ slides }: HeroSectionProps) {
  const { session, isLoggedIn } = useAuthSession();
  const [activeIndex, setActiveIndex] = useState(0);
  const [watchlist, setWatchlist] = useState<Record<string, boolean>>({});
  const reduced = useReducedMotion() ?? false;

  const current = slides[activeIndex] ?? slides[0];
  const inWatchlist = Boolean(watchlist[current.id]);

  useEffect(() => {
    if (reduced || slides.length <= 1) return;
    const timer = setInterval(() => {
      setActiveIndex((prev) => (prev + 1) % slides.length);
    }, 6500);
    return () => clearInterval(timer);
  }, [slides.length, reduced]);

  function toggleWatchlist(id: string) {
    setWatchlist((prev) => ({ ...prev, [id]: !prev[id] }));
  }

  return (
    <section
      id="home"
      className="relative flex min-h-[76vh] w-full items-end overflow-hidden bg-[#0b0e14] md:min-h-[82vh]"
    >
      {/* Full-Bleed Cinema Billboard Backdrop */}
      <AnimatePresence mode="wait">
        <motion.div
          key={current.id}
          initial={reduced ? false : { opacity: 0.35, scale: 1.03 }}
          animate={{ opacity: 1, scale: 1 }}
          exit={reduced ? undefined : { opacity: 0.25 }}
          transition={{ duration: reduced ? 0 : 0.6, ease: "easeOut" }}
          className="absolute inset-0"
        >
          <img
            src={current.image}
            alt={current.title}
            className="size-full object-cover object-center"
          />
        </motion.div>
      </AnimatePresence>

      {/* Signature Left + Bottom Cinema Vignette */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#0b0e14] via-[#0b0e14]/75 to-transparent"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#0b0e14] via-[#0b0e14]/25 to-transparent"
      />

      {/* Foreground Content + Bottom-Right Thumbnail Switcher */}
      <div className="relative z-10 mx-auto flex w-full max-w-7xl flex-col justify-between gap-8 px-5 pt-28 pb-10 md:flex-row md:items-end md:pl-24 md:pr-10">
        {/* Left Show Metadata */}
        <div className="max-w-xl">
          <h1 className="text-3xl font-bold tracking-tight text-white sm:text-5xl">
            {current.title}
          </h1>

          <p className="mt-2.5 text-sm font-semibold text-[#3b82f6]">
            {current.tag}
          </p>

          <p className="mt-2 text-sm font-medium text-white/90">
            {current.meta}
          </p>

          <p className="mt-3 line-clamp-3 text-sm leading-relaxed text-[#b4bed2]">
            {current.description}
          </p>

          <p className="mt-3 text-xs font-medium text-white/85">
            {current.genres.join("  |  ")}
          </p>

          <div className="mt-6 flex items-center gap-3">
            {current.playable ? (
              <Link
                href={`/watch/${encodeURIComponent(current.id)}`}
                className="inline-flex h-12 min-w-[210px] items-center justify-center gap-2.5 rounded-lg bg-gradient-to-r from-[#095ae5] via-[#6d3cf6] to-[#e11d74] px-8 text-sm font-semibold text-white shadow-[0_8px_28px_-6px_rgba(225,29,116,0.45)] transition hover:brightness-110 sm:min-w-[240px]"
              >
                <Play className="size-4 fill-current" />
                {current.ctaLabel || (current.isLive ? "Watch Live" : "Watch Now")}
              </Link>
            ) : isLoggedIn ? (
              <Button
                type="button"
                onPress={() =>
                  toast.success(
                    `Now streaming "${current.title}"${session ? ` (${session.plan} plan)` : ""}`
                  )
                }
                className="h-12 min-w-[210px] gap-2.5 rounded-lg bg-gradient-to-r from-[#095ae5] via-[#6d3cf6] to-[#e11d74] px-8 text-sm font-semibold text-white shadow-[0_8px_28px_-6px_rgba(225,29,116,0.45)] transition hover:brightness-110 sm:min-w-[240px]"
              >
                <Play className="size-4 fill-current" />
                {current.ctaLabel || "Watch Now"}
              </Button>
            ) : (
              <Link
                href="/login"
                className="inline-flex h-12 min-w-[210px] items-center justify-center gap-2.5 rounded-lg bg-gradient-to-r from-[#095ae5] via-[#6d3cf6] to-[#e11d74] px-8 text-sm font-semibold text-white shadow-[0_8px_28px_-6px_rgba(225,29,116,0.5)] transition hover:brightness-110 sm:min-w-[240px]"
              >
                <Play className="size-4 fill-current" />
                {current.ctaLabel || "Watch Now"}
              </Link>
            )}

            <Button
              type="button"
              variant="ghost"
              isIconOnly
              aria-label={inWatchlist ? "Remove from Watchlist" : "Add to Watchlist"}
              onPress={() => toggleWatchlist(current.id)}
              className={`size-12 rounded-lg backdrop-blur-md transition ${
                inWatchlist
                  ? "border border-emerald-400/40 bg-emerald-500/25 text-emerald-300"
                  : "bg-white/12 text-white hover:bg-white/22"
              }`}
            >
              {inWatchlist ? <Check className="size-5" /> : <Plus className="size-5" />}
            </Button>
          </div>
        </div>

        {/* Bottom-Right Thumbnail Switcher Carousel */}
        <div className="flex items-center gap-2 self-start md:self-end">
          <div className="flex items-center gap-2 overflow-x-auto py-1 [scrollbar-width:none]">
            {slides.map((slide, idx) => {
              const isSelected = idx === activeIndex;
              return (
                <Button
                  key={slide.id}
                  type="button"
                  variant="ghost"
                  onPress={() => setActiveIndex(idx)}
                  aria-label={`Select ${slide.title}`}
                  className={`relative h-12 w-20 min-w-0 shrink-0 overflow-hidden rounded-md p-0 transition-all sm:h-13 sm:w-22 ${
                    isSelected
                      ? "ring-2 ring-white scale-105 brightness-110"
                      : "opacity-60 hover:opacity-95"
                  }`}
                >
                  <img
                    src={slide.image}
                    alt={slide.title}
                    className="size-full object-cover"
                  />
                </Button>
              );
            })}
          </div>
          <Button
            type="button"
            variant="ghost"
            isIconOnly
            aria-label="Next featured title"
            onPress={() => setActiveIndex((prev) => (prev + 1) % slides.length)}
            className="size-10 shrink-0 rounded-full text-white/80 hover:bg-white/15 hover:text-white"
          >
            <ChevronRight className="size-5" />
          </Button>
        </div>
      </div>
    </section>
  );
}
