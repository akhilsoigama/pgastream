"use client";

import { useEffect, useState, type CSSProperties } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { SplitOtpInput } from "@/components/ui/split-field";
import {
  VesperGlassAuth,
  VesperGlassShell,
  type AuthMode,
  type AuthProvider,
  type AuthRequest,
} from "@/components/ui/vesper-glass-auth";
import { API_BASE, fetchCurrentSession, setStoredTokens } from "@/lib/auth-client";

interface PgaStreamAuthScreenProps {
  initialMode: "signin" | "signup";
}

/** Keep SplitOtpInput's CSS variables aligned with the VesperGlass dark-navy glass theme */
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

async function postAuth(path: string, payload: Record<string, unknown>, fallbackError: string) {
  let res: Response;
  try {
    res = await fetch(`${API_BASE}/api/v1/auth${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
  } catch {
    throw new Error("Unable to reach PgaStream server. Please check if backend is running.");
  }
  const json = await res.json();
  if (!res.ok) {
    throw new Error(json.message || fallbackError);
  }
  return json;
}

export function PgaStreamAuthScreen({ initialMode }: PgaStreamAuthScreenProps) {
  const router = useRouter();
  const [checkingSession, setCheckingSession] = useState(true);
  const [activeView, setActiveView] = useState<"signin" | "signup">(initialMode);
  const [pendingOtpEmail, setPendingOtpEmail] = useState<string | null>(null);
  const [pendingPurpose, setPendingPurpose] = useState<"auth" | "reset">("auth");
  const [resetNewPassword, setResetNewPassword] = useState("");
  const [resetPasswordReady, setResetPasswordReady] = useState(false);
  const [otpPreview, setOtpPreview] = useState<string | null>(null);
  const [otpError, setOtpError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const params = new URLSearchParams(window.location.search);
    const oauthError = params.get("error");
    if (oauthError) {
      toast.error(oauthError);
      window.history.replaceState(null, "", window.location.pathname);
    }

    fetchCurrentSession().then((result) => {
      if (!active) return;
      if (result.status === "authenticated" || result.status === "offline-token") {
        toast.info("You are already signed in. Logout first to switch accounts.");
        router.replace("/");
        return;
      }
      setCheckingSession(false);
    });
    return () => {
      active = false;
    };
  }, [router]);

  function handleModeChange(next: AuthMode) {
    setOtpError(null);
    if (next === "signin" || next === "signup") {
      setActiveView(next);
      if (typeof window !== "undefined") {
        window.history.replaceState(null, "", next === "signup" ? "/signup" : "/login");
      }
    }
  }

  async function handleSubmit(request: AuthRequest): Promise<string> {
    setOtpError(null);

    try {
      if (request.mode === "signup") {
        const json = await postAuth(
          "/register",
          {
            name: request.name,
            email: request.email,
            password: request.password,
          },
          "Registration failed"
        );
        const msg = json.message || "Account created. Enter the 6-digit OTP to verify.";
        setOtpPreview(json.data?.otpPreview ?? null);
        setPendingPurpose("auth");
        setPendingOtpEmail(request.email);
        toast.success(msg);
        return msg;
      }

      if (request.mode === "signin") {
        const json = await postAuth(
          "/login",
          {
            email: request.email,
            password: request.password,
            deviceId: "web-browser",
            requireOtp: true,
          },
          "Sign in failed"
        );

        if (json.data?.otpRequired) {
          const msg = json.message || "Password verified. Enter the 6-digit OTP sent to your email.";
          setOtpPreview(json.data?.otpPreview ?? null);
          setPendingPurpose("auth");
          setPendingOtpEmail(request.email);
          toast.success(msg);
          return msg;
        }

        const accessToken = json.data?.tokens?.accessToken;
        const refreshToken = json.data?.tokens?.refreshToken;
        if (accessToken) {
          setStoredTokens(accessToken, refreshToken);
        }
        const msg = `Welcome back, ${json.data.user.email} (${json.data.user.plan} plan).`;
        toast.success(msg);
        router.replace("/");
        return msg;
      }

      const json = await postAuth("/send-otp", { email: request.email }, "Could not send OTP");
      const msg = "OTP sent. Enter a new password and verify the 6-digit code.";
      setOtpPreview(json.data?.otpPreview ?? null);
      setPendingPurpose("reset");
      setResetNewPassword("");
      setResetPasswordReady(false);
      setPendingOtpEmail(request.email);
      toast.success(msg);
      return msg;
    } catch (error) {
      const msg = error instanceof Error && error.message ? error.message : "Authentication failed.";
      toast.error(msg);
      throw new Error(msg);
    }
  }

  async function handleSocial(provider: AuthProvider): Promise<string> {
    if (provider === "google") {
      window.location.assign(`${API_BASE}/api/v1/auth/google`);
      return "Redirecting to Google Sign-In...";
    }
    const msg = "Apple OAuth is coming soon — please continue with Google or Email & OTP.";
    toast.info(msg);
    return msg;
  }

  async function handleVerifyOtp(otp: string): Promise<boolean> {
    if (!pendingOtpEmail) return false;
    setOtpError(null);

    try {
      if (pendingPurpose === "reset") {
        await postAuth(
          "/reset-password",
          {
            email: pendingOtpEmail,
            otp,
            newPassword: resetNewPassword,
          },
          "Invalid or expired OTP."
        );
        toast.success("Password updated! Sign in with your new password.");
        return true;
      }

      const json = await postAuth(
        "/verify-otp",
        {
          email: pendingOtpEmail,
          otp,
          deviceId: "web-browser",
        },
        "Invalid or expired OTP."
      );

      const accessToken = json.data?.tokens?.accessToken;
      const refreshToken = json.data?.tokens?.refreshToken;
      if (accessToken) {
        setStoredTokens(accessToken, refreshToken);
      }

      const welcomeMsg =
        activeView === "signup"
          ? `Account verified! Welcome to PgaStream, ${json.data.user.email}.`
          : `Signed in as ${json.data.user.email} (${json.data.user.plan} plan).`;
      toast.success(welcomeMsg);
      return true;
    } catch (error) {
      const msg = error instanceof Error && error.message ? error.message : "Invalid or expired OTP.";
      setOtpError(msg);
      toast.error(msg);
      return false;
    }
  }

  async function handleResendOtp() {
    if (!pendingOtpEmail) return;
    setOtpError(null);
    try {
      const json = await postAuth(
        "/send-otp",
        { email: pendingOtpEmail },
        "Please wait before requesting another OTP."
      );
      setOtpPreview(json.data?.otpPreview ?? null);
      toast.success("A new 6-digit OTP has been sent to your email.");
    } catch (error) {
      const msg =
        error instanceof Error && error.message
          ? error.message
          : "Please wait before requesting another OTP.";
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
        <div className="rounded-2xl border border-white/15 bg-white/5 px-6 py-4 text-sm text-[#bdd0f2] backdrop-blur-xl">
          Checking session...
        </div>
      ) : pendingOtpEmail ? (
        <VesperGlassShell
          brandName="PgaStream"
          title={pendingPurpose === "reset" ? ["Reset", "password"] : ["Verify", "email"]}
          subtitle={
            pendingPurpose === "reset" && !resetPasswordReady
              ? `Create a new password for ${pendingOtpEmail}, then enter the 6-digit OTP.`
              : `Enter the 6-digit OTP sent to ${pendingOtpEmail}.`
          }
          tiltStrength={0.7}
          glareStrength={0.75}
        >
          {pendingPurpose === "reset" && !resetPasswordReady ? (
            <form
              className="vg-form"
              onSubmit={(e) => {
                e.preventDefault();
                if (resetNewPassword.length < 8) {
                  toast.error("Password must be at least 8 characters.");
                  return;
                }
                setResetPasswordReady(true);
              }}
            >
              <div className="vg-field">
                <label className="vg-label" htmlFor="reset-new-password">
                  New password
                </label>
                <span className="vg-input-wrap">
                  <input
                    id="reset-new-password"
                    type="password"
                    minLength={8}
                    required
                    placeholder="At least 8 characters"
                    value={resetNewPassword}
                    onChange={(e) => setResetNewPassword(e.target.value)}
                  />
                </span>
              </div>
              <button type="submit" className="vg-submit">
                <span>Continue to OTP</span>
              </button>
              <p className="vg-switch">
                <button
                  type="button"
                  onClick={() => {
                    setPendingOtpEmail(null);
                    setPendingPurpose("auth");
                    setResetNewPassword("");
                    setOtpPreview(null);
                  }}
                  className="vg-text-button"
                >
                  Back to Sign in
                </button>
              </p>
            </form>
          ) : (
            <SplitOtpInput
              length={6}
              label="Verification code"
              submitLabel={pendingPurpose === "reset" ? "Update Password" : "Verify OTP"}
              wrongCodeMessage={otpError || "That code did not match. Try again."}
              backLabel={
                pendingPurpose === "reset"
                  ? "Change new password"
                  : activeView === "signup"
                    ? "Back to Sign up"
                    : "Back to Sign in"
              }
              onVerify={handleVerifyOtp}
              onResend={handleResendOtp}
              onBack={() => {
                if (pendingPurpose === "reset") {
                  setResetPasswordReady(false);
                  setOtpError(null);
                  return;
                }
                setPendingOtpEmail(null);
                setOtpPreview(null);
                setOtpError(null);
              }}
              onDone={() => {
                setPendingOtpEmail(null);
                setOtpPreview(null);
                if (pendingPurpose === "reset") {
                  setPendingPurpose("auth");
                  setResetNewPassword("");
                  setResetPasswordReady(false);
                  setActiveView("signin");
                  return;
                }
                router.replace("/");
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
          )}
        </VesperGlassShell>
      ) : (
        <VesperGlassAuth
          key={initialMode}
          initialMode={initialMode}
          brandName="PgaStream"
          tiltStrength={0.7}
          glareStrength={0.75}
          onModeChange={handleModeChange}
          onSubmit={handleSubmit}
          onSocial={handleSocial}
        />
      )}
    </main>
  );
}
