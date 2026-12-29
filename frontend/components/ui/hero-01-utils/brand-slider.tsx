"use client";

import { Film, Flame, Layers, Shield, Tv, Zap } from "lucide-react";
import { motion, useReducedMotion } from "motion/react";

export interface BrandList {
  image?: string;
  lightimg?: string;
  name: string;
  tag?: string;
}

interface BrandSliderProps {
  brandList: BrandList[];
}

const iconMap = [Zap, Film, Tv, Shield, Layers, Flame];

export default function BrandSlider({ brandList }: BrandSliderProps) {
  const reduced = useReducedMotion() ?? false;
  const items = [...brandList, ...brandList];

  return (
    <section
      aria-label="Platform capabilities"
      className="mx-auto max-w-6xl px-4 py-6 sm:px-6"
    >
      <div className="overflow-hidden rounded-2xl border border-[#d8e9f9]/15 bg-[#0b1933]/55 py-4 backdrop-blur-md">
        <motion.div
          className="flex w-max items-center gap-6 px-4"
          animate={reduced ? undefined : { x: ["0%", "-50%"] }}
          transition={
            reduced
              ? undefined
              : { duration: 24, repeat: Infinity, ease: "linear" }
          }
        >
          {items.map((brand, idx) => {
            const Icon = iconMap[idx % iconMap.length];
            return (
              <div
                key={`${brand.name}-${idx}`}
                className="flex shrink-0 items-center gap-2.5 rounded-xl border border-[#d8e9f9]/12 bg-[#081225]/60 px-4 py-2 text-xs text-[#c7d3e4]"
              >
                <Icon className="size-4 text-[#bdd0f2]" />
                <span className="font-medium text-[#f3f6fc]">{brand.name}</span>
                {brand.tag && (
                  <span className="text-[10px] text-[#9fb4d1]">• {brand.tag}</span>
                )}
              </div>
            );
          })}
        </motion.div>
      </div>
    </section>
  );
}
