"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Check, Crown, LogOut, Plus } from "lucide-react";
import { toast } from "sonner";
import Sidebar from "@/components/ui/hero-01-utils/sidebar";
import { LogoutConfirmDialog } from "@/components/ui/logout-confirm-dialog";
import {
  API_BASE,
  AUTH_CHANGE_EVENT,
  fetchCurrentSession,
  getStoredAccessToken,
  useAuthSession,
} from "@/lib/auth-client";

const PLAN_DEVICE_LIMIT: Record<"FREE" | "VIP" | "PREMIUM", number> = {
  FREE: 1,
  VIP: 2,
  PREMIUM: 4,
};

export default function MySpacePage() {
  const router = useRouter();
  const { session, isLoggedIn } = useAuthSession();
  const [checking, setChecking] = useState(true);
  const [logoutOpen, setLogoutOpen] = useState(false);
  const [addingProfile, setAddingProfile] = useState(false);
  const [newName, setNewName] = useState("");
  const [isKids, setIsKids] = useState(false);
  const [savingProfile, setSavingProfile] = useState(false);
  const [accountPassword, setAccountPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [savingPassword, setSavingPassword] = useState(false);

  useEffect(() => {
    let active = true;
    fetchCurrentSession().then((res) => {
      if (!active) return;
      if (res.status === "guest") {
        router.replace("/login");
        return;
      }
      setChecking(false);
    });
    return () => {
      active = false;
    };
  }, [router]);

  async function handleAddProfile(e: FormEvent) {
    e.preventDefault();
    const trimmed = newName.trim();
    if (trimmed.length < 2) {
      toast.error("Profile name must be at least 2 characters.");
      return;
    }

    const token = getStoredAccessToken();
    if (!token) {
      router.replace("/login");
      return;
    }

    setSavingProfile(true);
    try {
      const res = await fetch(`${API_BASE}/api/v1/auth/profiles`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ name: trimmed, isKids }),
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.message || "Could not create profile.");
      }
      setNewName("");
      setIsKids(false);
      setAddingProfile(false);
      window.dispatchEvent(new Event(AUTH_CHANGE_EVENT));
      toast.success(`Profile "${trimmed}" added.`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not create profile.");
    } finally {
      setSavingProfile(false);
    }
  }

  async function handleSetPassword(e: FormEvent) {
    e.preventDefault();
    if (accountPassword.length < 8) {
      toast.error("Password must be at least 8 characters.");
      return;
    }
    if (accountPassword !== confirmPassword) {
      toast.error("Passwords do not match.");
      return;
    }

    const token = getStoredAccessToken();
    if (!token) {
      router.replace("/login");
      return;
    }

    setSavingPassword(true);
    try {
      const res = await fetch(`${API_BASE}/api/v1/auth/set-password`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ password: accountPassword }),
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.message || "Could not set password.");
      }
      setAccountPassword("");
      setConfirmPassword("");
      window.dispatchEvent(new Event(AUTH_CHANGE_EVENT));
      toast.success("Password saved! You can now sign in manually with Email & Password too.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not set password.");
    } finally {
      setSavingPassword(false);
    }
  }

  if (checking || !isLoggedIn) {
    return (
      <div className="min-h-screen w-full bg-[#0f1014] flex items-center justify-center text-sm text-slate-400">
        Loading My Space...
      </div>
    );
  }

  const plan = session?.plan ?? "FREE";
  const profiles = session?.profiles ?? [];
  const activeProfileId = session?.activeProfileId ?? profiles[0]?.id;
  const maxDevices = PLAN_DEVICE_LIMIT[plan];
  const activeDevices = session?.activeDevices?.length ?? 1;

  return (
    <div className="min-h-screen w-full bg-[#0f1014] text-white">
      <Sidebar />

      <main className="mx-auto max-w-5xl px-5 pt-10 pb-20 md:pl-24">
        <Link
          href="/"
          className="inline-flex items-center gap-2 text-xs font-medium text-[#8f98b2] transition hover:text-white"
        >
          <ArrowLeft className="size-4" />
          Back to Home
        </Link>

        {/* JioHotstar-style Account Header */}
        <section className="mt-6 flex flex-col justify-between gap-6 border-b border-white/10 pb-8 sm:flex-row sm:items-center">
          <div>
            <div className="flex items-center gap-2.5">
              <h1 className="text-2xl font-bold tracking-tight text-white sm:text-3xl">
                {plan === "FREE" ? "PgaStream Free" : `PgaStream ${plan}`}
              </h1>
              <span className="inline-flex items-center gap-1 rounded-md bg-white/10 px-2 py-0.5 text-[11px] font-semibold text-amber-300">
                <Crown className="size-3" />
                {plan}
              </span>
            </div>
            <p className="mt-1.5 text-sm text-[#8f98b2]">
              {session?.email || "Active Account"} • {activeDevices} of {maxDevices}{" "}
              {maxDevices === 1 ? "device" : "devices"} active
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <Link
              href="/#plans"
              className="rounded-lg bg-gradient-to-r from-[#095ae5] via-[#6d3cf6] to-[#e11d74] px-5 py-2.5 text-xs font-semibold text-white transition hover:brightness-110"
            >
              {plan === "FREE" ? "Subscribe" : "Manage Plan"}
            </Link>
            <button
              type="button"
              onClick={() => setLogoutOpen(true)}
              className="inline-flex items-center gap-2 rounded-lg border border-white/15 bg-white/6 px-4 py-2.5 text-xs font-semibold text-white transition hover:border-rose-400/40 hover:bg-rose-500/15 hover:text-rose-200 cursor-pointer"
            >
              <LogOut className="size-3.5" />
              Log out
            </button>
          </div>
        </section>

        {/* Profiles Row */}
        <section className="mt-10">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-white">Profiles</h2>
            <span className="text-xs text-[#8f98b2]">{profiles.length} / 5</span>
          </div>

          <div className="mt-5 flex flex-wrap gap-6">
            {profiles.map((prof) => {
              const isSelected = prof.id === activeProfileId;
              const initial = prof.name.charAt(0).toUpperCase();
              return (
                <div key={prof.id} className="flex flex-col items-center gap-2.5">
                  <div
                    className={`relative flex size-20 items-center justify-center rounded-2xl text-2xl font-bold transition sm:size-24 ${
                      prof.isKids
                        ? "bg-gradient-to-br from-amber-400 to-orange-500 text-slate-950"
                        : "bg-gradient-to-br from-[#095ae5] to-[#6d3cf6] text-white"
                    } ${isSelected ? "ring-2 ring-white ring-offset-2 ring-offset-[#0f1014]" : "opacity-85"}`}
                  >
                    {initial}
                    {isSelected && (
                      <span className="absolute -right-1.5 -bottom-1.5 flex size-6 items-center justify-center rounded-full bg-white text-[#0f1014] shadow">
                        <Check className="size-3.5 stroke-[3]" />
                      </span>
                    )}
                  </div>
                  <div className="text-center">
                    <p className="text-sm font-medium text-white">{prof.name}</p>
                    {prof.isKids && (
                      <p className="text-[10px] font-semibold tracking-wider text-amber-300 uppercase">
                        Kids
                      </p>
                    )}
                  </div>
                </div>
              );
            })}

            {profiles.length < 5 && (
              <button
                type="button"
                onClick={() => setAddingProfile((prev) => !prev)}
                className="flex flex-col items-center gap-2.5 text-[#8f98b2] transition hover:text-white cursor-pointer"
              >
                <div className="flex size-20 items-center justify-center rounded-2xl border border-dashed border-white/20 bg-white/4 transition hover:border-white/40 hover:bg-white/8 sm:size-24">
                  <Plus className="size-7" />
                </div>
                <span className="text-sm font-medium">Add</span>
              </button>
            )}
          </div>

          {addingProfile && (
            <form
              onSubmit={handleAddProfile}
              className="mt-6 flex max-w-md flex-col gap-4 rounded-xl border border-white/10 bg-[#16181f] p-5"
            >
              <h3 className="text-sm font-semibold text-white">Create Profile</h3>
              <input
                type="text"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="Profile name (e.g. Kids, Family)"
                maxLength={30}
                required
                className="h-10 rounded-lg border border-white/15 bg-[#0f1014] px-3 text-sm text-white outline-none focus:border-[#3b82f6]"
              />
              <label className="flex items-center gap-2.5 text-xs text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={isKids}
                  onChange={(e) => setIsKids(e.target.checked)}
                  className="size-4 accent-[#2563eb]"
                />
                Kids Profile (Age-appropriate content)
              </label>
              <div className="flex justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setAddingProfile(false)}
                  className="rounded-lg border border-white/15 px-4 py-2 text-xs font-medium text-slate-300 hover:bg-white/8 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingProfile}
                  className="rounded-lg bg-[#2563eb] px-4 py-2 text-xs font-semibold text-white hover:brightness-110 cursor-pointer disabled:opacity-60"
                >
                  {savingProfile ? "Saving..." : "Save Profile"}
                </button>
              </div>
            </form>
          )}
        </section>
        {/* Password Setup for Google Accounts */}
        {session && (
          <section className="mt-12 border-t border-white/10 pt-8">
            <h2 className="text-base font-semibold text-white">Sign-in Password</h2>
            {session.hasPassword ? (
              <p className="mt-1.5 text-sm text-[#8f98b2]">
                Email &amp; password sign-in is enabled for <span className="text-white">{session.email}</span>.
              </p>
            ) : (
              <form
                onSubmit={handleSetPassword}
                className="mt-4 flex max-w-md flex-col gap-3 rounded-xl border border-white/10 bg-[#16181f] p-5"
              >
                <p className="text-xs leading-relaxed text-[#8f98b2]">
                  Set a password to sign in manually with your email &amp; password in addition to Google.
                </p>
                <input
                  type="password"
                  value={accountPassword}
                  onChange={(e) => setAccountPassword(e.target.value)}
                  placeholder="New password (min 8 characters)"
                  minLength={8}
                  required
                  className="h-10 rounded-lg border border-white/15 bg-[#0f1014] px-3 text-sm text-white outline-none focus:border-[#3b82f6]"
                />
                <input
                  type="password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Confirm password"
                  minLength={8}
                  required
                  className="h-10 rounded-lg border border-white/15 bg-[#0f1014] px-3 text-sm text-white outline-none focus:border-[#3b82f6]"
                />
                <button
                  type="submit"
                  disabled={savingPassword}
                  className="mt-1 self-start rounded-lg bg-[#2563eb] px-5 py-2 text-xs font-semibold text-white transition hover:brightness-110 cursor-pointer disabled:opacity-60"
                >
                  {savingPassword ? "Saving..." : "Save Password"}
                </button>
              </form>
            )}
          </section>
        )}
      </main>

      <LogoutConfirmDialog
        open={logoutOpen}
        onOpenChange={setLogoutOpen}
        email={session?.email}
      />
    </div>
  );
}
