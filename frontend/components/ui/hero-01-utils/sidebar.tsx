"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Clapperboard,
  Film,
  Home,
  LayoutGrid,
  LogOut,
  Radio,
  Search,
  Trophy,
  Tv,
  UserCircle2,
} from "lucide-react";
import { LogoutConfirmDialog } from "@/components/ui/logout-confirm-dialog";
import { useAuthSession } from "@/lib/auth-client";

const navItems = [
  { label: "Home", href: "/#home", icon: Home },
  { label: "Live", href: "/live", icon: Radio },
  { label: "Search", href: "/#top-picks", icon: Search },
  { label: "TV", href: "/#live-sports", icon: Tv },
  { label: "Movies", href: "/#top-picks", icon: Clapperboard },
  { label: "Sports", href: "/#live-sports", icon: Trophy },
  { label: "Originals", href: "/#live-sports", icon: Film },
  { label: "Plans", href: "/#plans", icon: LayoutGrid },
];

function PgaStreamMark({ className = "size-7" }: { className?: string }) {
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      viewBox="0 0 40 36"
      fill="currentColor"
      className={`${className} text-[#bdd0f2] drop-shadow-[0_2px_10px_rgba(155,191,239,0.45)]`}
    >
      <path d="m3 5 9.5 1.5L21 29l-4.9-4.4Z" opacity=".78" />
      <path d="m12.5 6.5 5.4 3.7L21 29Z" opacity=".38" />
      <path d="M32.5 5.3 38 3 21 29l2.8-12.1Z" />
      <path d="m32.5 5.3-8.7 11.6L21 29l2.1-17.3Z" opacity=".58" />
    </svg>
  );
}

export default function Sidebar() {
  const pathname = usePathname();
  const { session, isLoggedIn } = useAuthSession();
  const [activeNav, setActiveNav] = useState("Home");
  const [logoutOpen, setLogoutOpen] = useState(false);

  const activeProfile =
    session?.profiles?.find((p) => p.id === session.activeProfileId) ?? session?.profiles?.[0];
  const displayName = activeProfile?.name || session?.email?.split("@")[0] || "My Space";
  const avatarInitial = displayName.charAt(0).toUpperCase();

  return (
    <>
      {/* Desktop Left Minimal OTT Rail */}
      <aside className="group/sidebar fixed inset-y-0 left-0 z-50 hidden w-[72px] flex-col justify-between bg-[#0f1014]/75 py-6 backdrop-blur-md transition-[width,background-color] duration-300 ease-out hover:w-52 hover:bg-gradient-to-r hover:from-[#0f1014] hover:via-[#0f1014]/95 hover:to-[#0f1014]/80 md:flex">
        {/* Top Brand Mark */}
        <div className="flex flex-col px-3.5">
          <Link
            href="/"
            className="mb-8 flex items-center gap-3.5 rounded-lg px-2.5 py-2 text-white transition hover:opacity-90"
          >
            <PgaStreamMark className="size-7 shrink-0" />
            <span className="whitespace-nowrap text-xs font-bold tracking-[0.22em] text-[#e4f2ff] uppercase opacity-0 transition-opacity duration-200 group-hover/sidebar:opacity-100">
              PgaStream
            </span>
          </Link>

          {/* Navigation Links */}
          <nav className="flex w-full flex-col gap-1.5" aria-label="Sidebar navigation">
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive =
                pathname === "/live" ? item.href === "/live" : activeNav === item.label;
              return (
                <Link
                  key={item.label}
                  href={item.href}
                  onClick={() => setActiveNav(item.label)}
                  className={`relative flex items-center gap-4 rounded-lg px-3 py-2.5 text-[14px] tracking-tight transition-colors duration-150 ${
                    isActive
                      ? "font-semibold text-white"
                      : "font-medium text-[#8f98b2] hover:text-white"
                  }`}
                >
                  {isActive && (
                    <span
                      aria-hidden="true"
                      className="absolute left-0 top-1/2 h-4 w-[3px] -translate-y-1/2 rounded-r-full bg-white"
                    />
                  )}
                  <Icon
                    className={`size-[19px] shrink-0 transition-transform duration-200 ${
                      isActive ? "text-white" : "group-hover/sidebar:scale-105"
                    }`}
                  />
                  <span className="whitespace-nowrap opacity-0 -translate-x-1 transition-all duration-200 group-hover/sidebar:translate-x-0 group-hover/sidebar:opacity-100">
                    {item.label}
                  </span>
                </Link>
              );
            })}
          </nav>
        </div>

        {/* Bottom My Space & Logout */}
        <div className="flex flex-col gap-1 px-3.5">
          <Link
            href={isLoggedIn ? "/myspace" : "/login"}
            className="flex items-center gap-3.5 rounded-lg px-2.5 py-2.5 text-[14px] font-medium text-[#b4bed2] transition hover:text-white"
          >
            {isLoggedIn ? (
              <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-[#2563eb] text-[11px] font-bold text-white">
                {avatarInitial}
              </span>
            ) : (
              <UserCircle2 className="size-5 shrink-0 text-[#b4bed2]" />
            )}
            <span className="truncate whitespace-nowrap opacity-0 transition-opacity duration-200 group-hover/sidebar:opacity-100">
              {isLoggedIn ? displayName : "My Space"}
            </span>
          </Link>

          {isLoggedIn && (
            <button
              type="button"
              onClick={() => setLogoutOpen(true)}
              className="flex items-center gap-3.5 rounded-lg px-3 py-2 text-left text-[13px] font-medium text-[#8f98b2] transition hover:text-rose-400 cursor-pointer"
            >
              <LogOut className="size-[18px] shrink-0" />
              <span className="whitespace-nowrap opacity-0 transition-opacity duration-200 group-hover/sidebar:opacity-100">
                Log out
              </span>
            </button>
          )}
        </div>
      </aside>

      {/* Mobile Compact Header */}
      <header className="sticky top-0 z-50 flex h-14 items-center justify-between border-b border-white/8 bg-[#0f1014]/92 px-4 backdrop-blur-xl md:hidden">
        <Link href="/" className="flex items-center gap-2 text-white">
          <PgaStreamMark className="size-6" />
          <span className="text-xs font-bold tracking-[0.2em] text-[#e4f2ff] uppercase">
            PgaStream
          </span>
        </Link>

        <div className="flex items-center gap-2.5">
          {isLoggedIn ? (
            <>
              <Link
                href="/myspace"
                className="flex items-center gap-2 rounded-full bg-white/8 px-2.5 py-1 text-xs font-medium text-white"
              >
                <span className="flex size-5 items-center justify-center rounded-full bg-[#2563eb] text-[10px] font-bold">
                  {avatarInitial}
                </span>
                <span className="max-w-[90px] truncate">{displayName}</span>
              </Link>
              <button
                type="button"
                onClick={() => setLogoutOpen(true)}
                className="rounded-lg px-2.5 py-1.5 text-xs font-medium text-rose-300 transition hover:bg-white/8 cursor-pointer"
              >
                Log out
              </button>
            </>
          ) : (
            <>
              <Link
                href="/login"
                className="rounded-lg border border-white/15 px-3 py-1.5 text-xs font-medium text-white"
              >
                Sign in
              </Link>
              <Link
                href="/signup"
                className="rounded-lg bg-[#2563eb] px-3 py-1.5 text-xs font-semibold text-white"
              >
                Subscribe
              </Link>
            </>
          )}
        </div>
      </header>

      <LogoutConfirmDialog
        open={logoutOpen}
        onOpenChange={setLogoutOpen}
        email={session?.email}
      />
    </>
  );
}
