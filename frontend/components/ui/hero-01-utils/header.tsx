"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { LogOut, Menu, MonitorSmartphone, X } from "lucide-react";

const API_BASE = process.env.NEXT_PUBLIC_API_URL || "http://localhost:3000";

export interface NavigationSection {
  title: string;
  href: string;
  isActive?: boolean;
}

interface HeaderProps {
  navigationData: NavigationSection[];
}

interface SessionUser {
  email: string;
  plan: "FREE" | "VIP" | "PREMIUM";
  activeDevices: string[];
}

export default function Header({ navigationData }: HeaderProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [session, setSession] = useState<SessionUser | null>(null);
  const [loggingOut, setLoggingOut] = useState(false);

  useEffect(() => {
    const token = localStorage.getItem("pgastream_access_token");
    if (!token) return;

    fetch(`${API_BASE}/api/v1/auth/me`, {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then(async (res) => {
        if (!res.ok) {
          localStorage.removeItem("pgastream_access_token");
          return null;
        }
        return res.json();
      })
      .then((json) => {
        if (json?.data?.user) {
          setSession({
            email: json.data.user.email,
            plan: json.data.user.plan,
            activeDevices: json.data.activeDevices || [],
          });
        }
      })
      .catch(() => {
        // Backend offline: stay in guest header state gracefully
      });
  }, []);

  async function handleLogout() {
    const token = localStorage.getItem("pgastream_access_token");
    setLoggingOut(true);
    try {
      if (token) {
        await fetch(`${API_BASE}/api/v1/auth/logout`, {
          method: "POST",
          headers: { Authorization: `Bearer ${token}` },
        });
      }
    } finally {
      localStorage.removeItem("pgastream_access_token");
      setSession(null);
      setLoggingOut(false);
    }
  }

  return (
    <header className="sticky top-0 z-40 border-b border-[#d8e9f9]/15 bg-[#081225]/75 backdrop-blur-xl">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
        <Link href="/" className="flex items-center gap-2.5 text-[#f3f6fc]">
          <svg
            aria-hidden="true"
            width="28"
            height="26"
            viewBox="0 0 40 36"
            fill="currentColor"
            className="text-[#bdd0f2] drop-shadow-[0_1px_6px_rgba(155,191,239,0.45)]"
          >
            <path d="m3 5 9.5 1.5L21 29l-4.9-4.4Z" opacity=".78" />
            <path d="m12.5 6.5 5.4 3.7L21 29Z" opacity=".38" />
            <path d="M32.5 5.3 38 3 21 29l2.8-12.1Z" />
            <path d="m32.5 5.3-8.7 11.6L21 29l2.1-17.3Z" opacity=".58" />
          </svg>
          <span className="text-sm font-semibold tracking-[0.22em] uppercase">PgaStream</span>
        </Link>

        <nav className="hidden items-center gap-1 md:flex" aria-label="Main navigation">
          {navigationData.map((item) => (
            <a
              key={item.title}
              href={item.href}
              className={`rounded-lg px-3.5 py-2 text-sm transition-colors ${
                item.isActive
                  ? "bg-[#d8e9f9]/10 font-medium text-[#f3f6fc]"
                  : "text-[#c7d3e4] hover:bg-[#d8e9f9]/8 hover:text-[#f3f6fc]"
              }`}
            >
              {item.title}
            </a>
          ))}
        </nav>

        <div className="hidden items-center gap-2.5 md:flex">
          {session ? (
            <>
              <div className="flex items-center gap-2 rounded-xl border border-[#d8e9f9]/20 bg-[#0b1933]/80 px-3 py-1.5 text-xs text-[#c7d3e4]">
                <MonitorSmartphone className="size-3.5 text-[#bdd0f2]" />
                <span className="max-w-[150px] truncate text-[#f3f6fc]">{session.email}</span>
                <span className="rounded bg-[#bdd0f2]/20 px-1.5 py-0.5 text-[10px] font-semibold text-[#e4f2ff]">
                  {session.plan}
                </span>
              </div>
              <button
                type="button"
                disabled={loggingOut}
                onClick={handleLogout}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#d8e9f9]/20 bg-[#0b1933]/75 px-3.5 py-2 text-xs font-medium text-[#f3f6fc] transition hover:bg-[#d8e9f9]/12 cursor-pointer"
              >
                <LogOut className="size-3.5" />
                {loggingOut ? "Signing out..." : "Logout"}
              </button>
            </>
          ) : (
            <>
              <Link
                href="/login"
                className="rounded-xl border border-[#d8e9f9]/20 bg-[#c8ddf4]/8 px-4 py-2 text-sm font-medium text-[#f3f6fc] transition hover:border-[#b7cde5]/50 hover:bg-[#cde1f8]/15"
              >
                Sign in
              </Link>
              <Link
                href="/signup"
                className="rounded-xl border border-[#c8def7] bg-gradient-to-b from-[#e2ebfa] via-[#c5d5ed] to-[#99b1d6] px-4 py-2 text-sm font-semibold text-[#172941] shadow-[inset_0_1px_1px_rgba(223,241,255,0.7),0_4px_14px_rgba(154,180,213,0.25)] transition hover:brightness-105"
              >
                Start Free
              </Link>
            </>
          )}
        </div>

        <button
          type="button"
          aria-label="Toggle menu"
          onClick={() => setMenuOpen((prev) => !prev)}
          className="inline-flex size-9 items-center justify-center rounded-lg border border-[#d8e9f9]/20 text-[#f3f6fc] md:hidden"
        >
          {menuOpen ? <X className="size-5" /> : <Menu className="size-5" />}
        </button>
      </div>

      {menuOpen && (
        <div className="border-t border-[#d8e9f9]/15 bg-[#081225]/95 px-4 py-4 md:hidden">
          <div className="flex flex-col gap-1">
            {navigationData.map((item) => (
              <a
                key={item.title}
                href={item.href}
                onClick={() => setMenuOpen(false)}
                className="rounded-lg px-3 py-2 text-sm text-[#c7d3e4] hover:bg-[#d8e9f9]/10 hover:text-[#f3f6fc]"
              >
                {item.title}
              </a>
            ))}
          </div>
          <div className="mt-4 flex gap-2">
            {session ? (
              <button
                type="button"
                onClick={handleLogout}
                className="w-full rounded-xl border border-[#d8e9f9]/20 bg-[#0b1933] py-2.5 text-sm font-medium text-[#f3f6fc]"
              >
                Logout ({session.email})
              </button>
            ) : (
              <>
                <Link
                  href="/login"
                  className="flex-1 rounded-xl border border-[#d8e9f9]/20 py-2.5 text-center text-sm font-medium text-[#f3f6fc]"
                >
                  Sign in
                </Link>
                <Link
                  href="/signup"
                  className="flex-1 rounded-xl border border-[#c8def7] bg-gradient-to-b from-[#e2ebfa] to-[#99b1d6] py-2.5 text-center text-sm font-semibold text-[#172941]"
                >
                  Start Free
                </Link>
              </>
            )}
          </div>
        </div>
      )}
    </header>
  );
}
