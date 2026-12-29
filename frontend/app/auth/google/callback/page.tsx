"use client";

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { API_BASE, setStoredTokens } from "@/lib/auth-client";

export default function GoogleCallbackPage() {
  const router = useRouter();
  const handled = useRef(false);

  useEffect(() => {
    if (handled.current) return;
    handled.current = true;

    const params = new URLSearchParams(window.location.search);
    const error = params.get("error");
    const ticket = params.get("ticket");

    if (error) {
      toast.error(error);
      router.replace("/login");
      return;
    }

    if (!ticket) {
      toast.error("Invalid Google Sign-In callback.");
      router.replace("/login");
      return;
    }

    fetch(`${API_BASE}/api/v1/auth/google/exchange`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ticket }),
    })
      .then(async (res) => {
        const json = await res.json();
        if (!res.ok) {
          throw new Error(json.message || "Google Sign-In verification failed.");
        }
        const accessToken = json.data?.tokens?.accessToken;
        const refreshToken = json.data?.tokens?.refreshToken;
        if (accessToken) {
          setStoredTokens(accessToken, refreshToken);
        }
        toast.success(
          `Signed in with Google as ${json.data.user.email} (${json.data.user.plan} plan).`
        );
        router.replace("/");
      })
      .catch((err) => {
        const msg = err instanceof Error ? err.message : "Google Sign-In failed.";
        toast.error(msg);
        router.replace("/login");
      });
  }, [router]);

  return (
    <main
      className="min-h-screen w-full flex items-center justify-center px-4 text-slate-100"
      style={{
        background:
          "radial-gradient(circle at 18% 18%, #1e3a5f 0%, transparent 48%), radial-gradient(circle at 82% 82%, #172b4d 0%, transparent 45%), #081225",
      }}
    >
      <div className="rounded-2xl border border-white/15 bg-white/5 px-6 py-4 text-sm text-[#bdd0f2] backdrop-blur-xl">
        Completing Google Sign-In...
      </div>
    </main>
  );
}
