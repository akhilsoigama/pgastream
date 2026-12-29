"use client";

import { Spinner } from "@heroui/react";
import { cn } from "@/lib/utils";

interface LoadingStateProps {
  label?: string;
  fullScreen?: boolean;
  className?: string;
}

export function LoadingState({
  label = "Loading...",
  fullScreen = false,
  className,
}: LoadingStateProps) {
  return (
    <div
      className={cn(
        "flex items-center justify-center gap-2.5 text-sm text-slate-400",
        fullScreen ? "min-h-screen w-full bg-[#090d16]" : "py-10 w-full",
        className
      )}
    >
      <Spinner size="sm" color="current" />
      <span>{label}</span>
    </div>
  );
}
