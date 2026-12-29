"use client";

import { useEffect, useState, type CSSProperties, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button, buttonVariants, Input, Label, TextField } from "@heroui/react";
import { ArrowLeft, Lock, Mail, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { LoadingState } from "@/components/common/loading-state";
import { SplitOtpInput } from "@/components/ui/split-field";
import { VesperGlassShell } from "@/components/ui/vesper-glass-auth";
import { fetchAdminSession, setAdminTokens } from "@/lib/admin-auth-client";
import { API_BASE } from "@/lib/auth-client";
import { cn } from "@/lib/utils";

const glassTokenOverrides = {
  colorScheme: "dark",
  "--foreground": "#f3f6fc",
  "--ring": "#bdd0f2",
  "--destructive": "#fda4af",
  "--success": "#6ee7b7",
  "--color-foreground": "#f3f6fc",
  "--color-ring": "#bdd0f2",
  "--color-destructive": "#fda4af",
} as CSSProperties;

async function postAdminAuth(path: string, payload: Record<string, unknown>, fallbackError: string) {
  let res: Response;
  try {
    res = await fetch(`${API_BASE}/api/v1/admin/auth${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
  } catch {
    throw new Error("Unable to reach PgaStream server. Please verify backend is running.");
  }
  const json = await res.json();
  if (!res.ok) {
    throw new Error(json.message || fallbackError);
  }
  return json;
}

export default function AdminLoginPage() {
  const router = useRouter();
  const [checkingSession, setCheckingSession] = useState(true);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [pendingOtpEmail, setPendingOtpEmail] = useState<string | null>(null);
  const [otpPreview, setOtpPreview] = useState<string | null>(null);
  const [otpError, setOtpError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetchAdminSession().then((res) => {
      if (!active) return;
      if (res.status === "authenticated") {
        toast.info("Already signed in to Admin Studio.");
        router.replace("/admin");
        return;
      }
      setCheckingSession(false);
    });
    return () => {
      active = false;
    };
  }, [router]);

  async function handleLoginSubmit(e: FormEvent) {
    e.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    setOtpError(null);

    try {
      const json = await postAdminAuth(
        "/login",
        {
          email: email.trim(),
          password,
          deviceId: "admin-studio-web",
        },
        "Admin sign in failed."
      );
      setOtpPreview(json.data?.otpPreview ?? null);
      setPendingOtpEmail(email.trim());
      toast.success(json.message || "Admin credentials verified. Enter the 6-digit OTP.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Admin sign in failed.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleVerifyOtp(otp: string): Promise<boolean> {
    if (!pendingOtpEmail) return false;
    setOtpError(null);

    try {
      const json = await postAdminAuth(
        "/verify-otp",
        {
          email: pendingOtpEmail,
          otp,
          deviceId: "admin-studio-web",
        },
        "Invalid or expired OTP."
      );
      const token = json.data?.tokens?.accessToken;
      const refreshToken = json.data?.tokens?.refreshToken;
      if (token) {
        setAdminTokens(token, refreshToken);
      }
      toast.success(`Welcome to Admin Studio, ${json.data.user.email}.`);
      return true;
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Invalid or expired OTP.";
      setOtpError(msg);
      toast.error(msg);
      return false;
    }
  }

  async function handleResendOtp() {
    if (!pendingOtpEmail) return;
    setOtpError(null);
    try {
      const json = await postAdminAuth(
        "/send-otp",
        { email: pendingOtpEmail },
        "Please wait before requesting another OTP."
      );
      setOtpPreview(json.data?.otpPreview ?? null);
      toast.success("Fresh Admin OTP sent.");
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Could not resend OTP.";
      setOtpError(msg);
      toast.error(msg);
    }
  }

  return (
    <main
      data-theme="dark"
      className="dark relative min-h-screen w-full flex flex-col items-center justify-center gap-5 px-4 py-10 text-slate-100 overflow-x-hidden"
      style={{
        ...glassTokenOverrides,
        background:
          "radial-gradient(circle at 18% 18%, #1e3a5f 0%, transparent 48%), radial-gradient(circle at 82% 82%, #172b4d 0%, transparent 45%), #081225",
      }}
    >
      {checkingSession ? (
        <LoadingState label="Checking admin session..." />
      ) : pendingOtpEmail ? (
        <VesperGlassShell
          brandName="PgaStream Admin"
          title={["Verify", "admin"]}
          subtitle={`Enter the 6-digit OTP sent to ${pendingOtpEmail}.`}
          tiltStrength={0.6}
          glareStrength={0.65}
        >
          <SplitOtpInput
            length={6}
            label="Admin verification code"
            submitLabel="Enter Studio"
            wrongCodeMessage={otpError || "That code did not match. Try again."}
            backLabel="Back to Admin Sign in"
            onVerify={handleVerifyOtp}
            onResend={handleResendOtp}
            onBack={() => {
              setPendingOtpEmail(null);
              setOtpPreview(null);
              setOtpError(null);
            }}
            onDone={() => {
              setPendingOtpEmail(null);
              setOtpPreview(null);
              router.replace("/admin");
            }}
            extraNote={
              otpPreview ? (
                <div className="rounded-lg border border-blue-400/30 bg-blue-500/15 px-3 py-2 text-center text-xs text-blue-200">
                  Local Dev OTP:{" "}
                  <span className="ml-1 font-mono font-semibold text-white">{otpPreview}</span>
                </div>
              ) : null
            }
          />
        </VesperGlassShell>
      ) : (
        <VesperGlassShell
          brandName="PgaStream Admin"
          title={["Admin", "Studio"]}
          subtitle="Authorized staff only. Sign in with your admin email and OTP."
          tiltStrength={0.6}
          glareStrength={0.65}
        >
          <form className="space-y-4" onSubmit={handleLoginSubmit}>
            <TextField
              type="email"
              isRequired
              value={email}
              onChange={setEmail}
              isDisabled={submitting}
              fullWidth
              className="flex flex-col gap-1.5"
            >
              <Label className="text-xs font-medium text-[#c8d8f6]">Admin email</Label>
              <div className="relative">
                <Mail className="pointer-events-none absolute top-1/2 left-3 z-10 size-4 -translate-y-1/2 text-slate-400" />
                <Input
                  autoComplete="username"
                  placeholder="admin@pgastream.local"
                  variant="secondary"
                  fullWidth
                  className="h-10 border border-white/15 bg-white/6 pl-9 text-white placeholder:text-slate-400"
                />
              </div>
            </TextField>

            <TextField
              type="password"
              isRequired
              minLength={8}
              value={password}
              onChange={setPassword}
              isDisabled={submitting}
              fullWidth
              className="flex flex-col gap-1.5"
            >
              <Label className="text-xs font-medium text-[#c8d8f6]">Password</Label>
              <div className="relative">
                <Lock className="pointer-events-none absolute top-1/2 left-3 z-10 size-4 -translate-y-1/2 text-slate-400" />
                <Input
                  autoComplete="current-password"
                  placeholder="Enter your password"
                  variant="secondary"
                  fullWidth
                  className="h-10 border border-white/15 bg-white/6 pl-9 text-white placeholder:text-slate-400"
                />
              </div>
            </TextField>

            <Button
              type="submit"
              isDisabled={submitting}
              fullWidth
              className="h-10 bg-gradient-to-r from-[#095ae5] via-[#6d3cf6] to-[#e11d74] font-semibold text-white hover:brightness-110"
            >
              <ShieldCheck className="size-4" />
              {submitting ? "Verifying..." : "Continue to OTP"}
            </Button>

            <div className="pt-1 text-center">
              <Link
                href="/"
                className={cn(
                  buttonVariants({ variant: "ghost", size: "sm" }),
                  "text-[#b7c7e8] hover:bg-white/10 hover:text-white"
                )}
              >
                <ArrowLeft className="size-3.5" />
                Back to PgaStream
              </Link>
            </div>
          </form>
        </VesperGlassShell>
      )}
    </main>
  );
}
