"use client";

import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import type { CSSProperties, FormEvent, InputHTMLAttributes, PropsWithChildren, ReactNode } from "react";

export type AuthMode = "signin" | "signup" | "reset";
export type AuthProvider = "google" | "apple";
export type AuthRequest =
  | { mode: "signin"; email: string; password: string; remember: boolean }
  | { mode: "signup"; name: string; email: string; password: string; acceptedTerms: true }
  | { mode: "reset"; email: string };

type AuthResult = void | string | Promise<void | string>;

export interface VesperGlassAuthProps {
  initialMode?: AuthMode;
  brandName?: string;
  className?: string;
  /** Pointer tilt from 0 (flat) to 1 (full travel). Defaults to 0.7. */
  tiltStrength?: number;
  /** Pointer-driven glass highlights, from 0 to 1. Defaults to 0.75. */
  glareStrength?: number;
  onModeChange?: (mode: AuthMode) => void;
  onSubmit?: (request: AuthRequest) => AuthResult;
  onSocial?: (provider: AuthProvider, mode: "signin" | "signup") => AuthResult;
}

function getCopy(brandName: string) {
  return {
    signin: {
      title: ["Welcome", "back"],
      subtitle: "Sign in to start streaming.",
      action: "Sign in",
      footer: `New to ${brandName}?`,
      switchLabel: "Sign up",
    },
    signup: {
      title: ["Create", "account"],
      subtitle: `Join ${brandName} in seconds.`,
      action: "Create account",
      footer: "Already have an account?",
      switchLabel: "Sign in",
    },
    reset: {
      title: ["Verify", "account"],
      subtitle: "Enter your email to receive a 6-digit OTP.",
      action: "Send OTP",
      footer: "Remember your password?",
      switchLabel: "Sign in",
    },
  };
}

type FieldProps = {
  label: string;
  icon: FieldIcon;
} & Pick<InputHTMLAttributes<HTMLInputElement>, "name" | "type" | "autoComplete" | "placeholder" | "pattern" | "title" | "defaultValue" | "disabled">;

function Field({ label, icon, type = "text", ...input }: FieldProps) {
  const id = useId();
  const [visible, setVisible] = useState(false);
  const secret = type === "password";

  return (
    <div className="vg-field">
      <label className="vg-label" htmlFor={id}>{label}</label>
      <span className="vg-input-wrap">
        <AuthIcon name={icon}/>
        <input id={id} {...input} required type={secret && visible ? "text" : type}/>
        {secret && (
          <button type="button" className="vg-eye" aria-label={`${visible ? "Hide" : "Show"} ${label.toLowerCase()}`}
            aria-controls={id} disabled={input.disabled} onClick={() => setVisible(!visible)}>
            <AuthIcon name={visible ? "eyeOff" : "eye"}/>
          </button>
        )}
      </span>
    </div>
  );
}

type TransitionPhase = "idle" | "exit" | "enter";
type Notice = { text: string; isError: boolean } | null;
const swapAt = 490;
const finishAt = 1020;

export function VesperGlassAuth({
  initialMode = "signin",
  brandName = "PgaStream",
  className = "",
  tiltStrength,
  glareStrength,
  onModeChange,
  onSubmit,
  onSocial,
}: VesperGlassAuthProps) {
  const [mode, setMode] = useState<AuthMode>(initialMode);
  const [phase, setPhase] = useState<TransitionPhase>("idle");
  const [height, setHeight] = useState<number>();
  const [notice, setNotice] = useState<Notice>(null);
  const [busy, setBusy] = useState<"form" | AuthProvider | null>(null);
  const [secretVersion, clearSecrets] = useState(0);
  const [remember, setRemember] = useState(true);
  const drafts = useRef({ name: "", email: "" });
  const timers = useRef<number[]>([]);
  const locked = useRef(false);
  const mounted = useRef(true);
  const restoreFocus = useRef(false);
  const content = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const form = useRef<HTMLFormElement>(null);
  const titleId = useId();
  const text = getCopy(brandName)[mode];
  const switching = phase !== "idle";

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      timers.current.forEach(window.clearTimeout);
    };
  }, []);

  useLayoutEffect(() => {
    const node = content.current;
    if (!node) return;
    const measure = () => setHeight(node.offsetHeight);
    measure();
    if (typeof ResizeObserver === "undefined") {
      window.addEventListener("resize", measure);
      return () => window.removeEventListener("resize", measure);
    }
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, [mode, notice]);

  // Apply before restoring focus, including in hosts using React 18.
  useLayoutEffect(() => { content.current?.toggleAttribute("inert", switching); }, [switching]);

  useLayoutEffect(() => {
    if (switching || !restoreFocus.current) return;
    restoreFocus.current = false;
    if (document.activeElement === document.body || content.current?.contains(document.activeElement)) {
      heading.current?.focus({ preventScroll: true });
    }
  }, [mode, switching]);

  function switchMode(next: AuthMode) {
    if (locked.current || switching || next === mode) return;
    if (form.current) {
      const values = new FormData(form.current);
      drafts.current.email = String(values.get("email") ?? "");
      if (values.has("name")) drafts.current.name = String(values.get("name"));
    }
    restoreFocus.current = true;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setNotice(null);
      setMode(next);
      onModeChange?.(next);
      return;
    }
    locked.current = true;
    setPhase("exit");
    timers.current = [
      window.setTimeout(() => {
        setNotice(null);
        setMode(next);
        onModeChange?.(next);
        setPhase("enter");
      }, swapAt),
      window.setTimeout(() => {
        locked.current = false;
        timers.current = [];
        setPhase("idle");
      }, finishAt),
    ];
  }

  async function runAction(action: "form" | AuthProvider, task: () => AuthResult, fallback: string) {
    if (locked.current || switching) return;
    locked.current = true;
    setBusy(action);
    setNotice(null);
    try {
      const message = await task();
      if (mounted.current) {
        clearSecrets(version => version + 1);
        setNotice({ text: message || fallback, isError: false });
      }
    } catch (error) {
      if (mounted.current) {
        const message = error instanceof Error && error.message ? error.message : "Something went wrong. Please try again.";
        setNotice({ text: message, isError: true });
      }
    } finally {
      locked.current = false;
      if (mounted.current) setBusy(null);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (locked.current || switching) return;
    const values = new FormData(event.currentTarget);
    const email = String(values.get("email") ?? "").trim();
    const password = String(values.get("password") ?? "");
    let request: AuthRequest;
    if (mode === "signup") {
      const confirmation = event.currentTarget.elements.namedItem("confirmation") as HTMLInputElement;
      if (confirmation.value !== password) {
        confirmation.setCustomValidity("Enter the same password in both fields.");
        confirmation.reportValidity();
        return;
      }
      request = { mode, email, password, name: String(values.get("name") ?? "").trim(), acceptedTerms: true };
    } else if (mode === "signin") {
      request = { mode, email, password, remember };
    } else {
      request = { mode, email };
    }
    const fallback = onSubmit
      ? { signin: "Signed in.", signup: "Account created.", reset: "Check your email for the next step." }[mode]
      : { signin: "Sign-in preview complete.", signup: "Account creation preview complete.", reset: "Password reset preview complete." }[mode];
    void runAction("form", () => onSubmit?.(request), fallback);
  }

  function social(provider: AuthProvider) {
    if (mode === "reset") return;
    const name = provider === "google" ? "Google" : "Apple";
    const fallback = onSocial ? `${name} sign-in request completed.` : `${name} sign-in preview complete.`;
    void runAction(provider, () => onSocial?.(provider, mode), fallback);
  }

  return (
    <TiltStage tiltStrength={tiltStrength} glareStrength={glareStrength}>
      <style>{glassStyles}</style>
      <section className={`vg-card ${className}`.trim()} aria-labelledby={titleId}
        data-phase={phase} data-mode={mode} data-switching={switching}>
        <GlassOptics/>
        <div className="vg-viewport" style={{ height }}>
          <div ref={content} className="vg-content">
            <header className="vg-head">
              <div className="vg-emblem"><VesperMark/><span>{brandName}</span></div>
              <h1 ref={heading} className="vg-title" id={titleId} tabIndex={-1}>{text.title[0]} <em>{text.title[1]}</em></h1>
              <p className="vg-subtitle">{text.subtitle}</p>
            </header>
            <form ref={form} key={mode} className="vg-form" aria-label={text.action} aria-busy={busy === "form"}
              onSubmit={submit} onInput={event => {
                const confirmation = event.currentTarget.elements.namedItem("confirmation") as HTMLInputElement | null;
                confirmation?.setCustomValidity("");
                if (notice) setNotice(null);
              }}>
              {mode === "signup" && <Field label="Full name" icon="person" name="name" autoComplete="name" placeholder="Your full name" pattern={".*\\S.*"} title="Enter your full name." defaultValue={drafts.current.name} disabled={!!busy}/>}
              <Field label="Email address" icon="mail" name="email" type="email" autoComplete={mode === "signin" ? "username" : "email"} placeholder="you@example.com" defaultValue={drafts.current.email} disabled={!!busy}/>
              {mode === "signin" && <Field key={secretVersion} label="Password" icon="lock" name="password" type="password" autoComplete="current-password" placeholder="Enter your password" disabled={!!busy}/>}
              {mode === "signup" && (
                <div className="vg-pair" key={secretVersion}>
                  <Field label="Password" icon="lock" name="password" type="password" autoComplete="new-password" placeholder="Password" disabled={!!busy}/>
                  <Field label="Confirm password" icon="lock" name="confirmation" type="password" autoComplete="new-password" placeholder="Confirm" disabled={!!busy}/>
                </div>
              )}
              {mode !== "reset" && (
                <div className="vg-options">
                  {mode === "signin" ? <>
                    <label className="vg-check"><input type="checkbox" name="remember" checked={remember}
                      onChange={event => setRemember(event.target.checked)} disabled={!!busy}/><span>Remember me</span></label>
                    <button type="button" className="vg-text-button" onClick={() => switchMode("reset")} disabled={!!busy}>Forgot password?</button>
                  </> : (
                    <label className="vg-check"><input type="checkbox" name="terms" required disabled={!!busy}/><span>I agree to the terms of use</span></label>
                  )}
                </div>
              )}
              <button type="submit" className="vg-submit" disabled={!!busy}>
                <span>{busy === "form" ? "Please wait…" : text.action}</span><AuthIcon name="arrow"/>
              </button>
            </form>
            {notice && <p className="vg-status" role={notice.isError ? "alert" : "status"} data-error={notice.isError}>{notice.text}</p>}
            {mode !== "reset" && <>
              <div className="vg-divider"><span>or continue with</span></div>
              <div className="vg-socials">
                {(["google", "apple"] as const).map(provider => {
                  const name = provider === "google" ? "Google" : "Apple";
                  return <button key={provider} type="button" className="vg-social" aria-label={`Continue with ${name}`}
                    disabled={!!busy} aria-busy={busy === provider} onClick={() => social(provider)}>
                    <ProviderMark provider={provider}/><span>{busy === provider ? "Connecting…" : name}</span>
                  </button>;
                })}
              </div>
            </>}
            <p className="vg-switch">{text.footer}{" "}
              <button className="vg-text-button" type="button" disabled={!!busy}
                onClick={() => switchMode(mode === "signin" ? "signup" : "signin")}>{text.switchLabel}</button>
            </p>
          </div>
        </div>
      </section>
    </TiltStage>
  );
}

export interface VesperGlassShellProps extends PropsWithChildren {
  brandName?: string;
  title: [string, string];
  subtitle: string;
  className?: string;
  tiltStrength?: number;
  glareStrength?: number;
}

export function VesperGlassShell({
  brandName = "PgaStream",
  title,
  subtitle,
  className = "",
  tiltStrength,
  glareStrength,
  children,
}: VesperGlassShellProps) {
  const titleId = useId();
  return (
    <TiltStage tiltStrength={tiltStrength} glareStrength={glareStrength}>
      <style>{glassStyles}</style>
      <section className={`vg-card ${className}`.trim()} aria-labelledby={titleId}>
        <GlassOptics />
        <div className="vg-viewport">
          <div className="vg-content">
            <header className="vg-head">
              <div className="vg-emblem"><VesperMark /><span>{brandName}</span></div>
              <h1 className="vg-title" id={titleId}>{title[0]} <em>{title[1]}</em></h1>
              <p className="vg-subtitle">{subtitle}</p>
            </header>
            {children}
          </div>
        </div>
      </section>
    </TiltStage>
  );
}

export default VesperGlassAuth;

interface TiltStageProps extends PropsWithChildren {
  tiltStrength?: number;
  glareStrength?: number;
}

const poseProperties = ["--vg-pitch", "--vg-yaw", "--vg-light-x", "--vg-light-y", "--vg-light-pitch", "--vg-light-yaw"];

function normalizedStrength(value: number) {
  return Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : 0;
}

function TiltStage({ children, tiltStrength = 0.7, glareStrength = 0.75 }: TiltStageProps) {
  const ref = useRef<HTMLDivElement>(null);
  const lastPoint = useRef<{ x: number; y: number } | null>(null);
  const tilt = normalizedStrength(tiltStrength);
  const glare = normalizedStrength(glareStrength);

  useLayoutEffect(() => {
    const stage = ref.current!;
    let frame = 0;

    function reset() {
      cancelAnimationFrame(frame);
      frame = 0;
      lastPoint.current = null;
      for (const name of poseProperties) stage.style.removeProperty(name);
    }

    if (tilt === 0 && glare === 0) {
      reset();
      return;
    }

    const canFollow = window.matchMedia("(any-hover: hover) and (any-pointer: fine) and (prefers-reduced-motion: no-preference)");

    function draw() {
      frame = 0;
      const point = lastPoint.current;
      if (!point) return;
      // Measure the stationary stage. The projected edges move under the pointer.
      const rect = stage.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const u = Math.max(0, Math.min(1, (point.x - rect.left) / rect.width));
      const v = Math.max(0, Math.min(1, (point.y - rect.top) / rect.height));
      const pitch = (.5 - v) * 18;
      const yaw = (u - .5) * 26;
      stage.style.setProperty("--vg-pitch", (pitch * tilt).toFixed(2) + "deg");
      stage.style.setProperty("--vg-yaw", (yaw * tilt).toFixed(2) + "deg");
      stage.style.setProperty("--vg-light-pitch", (pitch * glare).toFixed(2) + "deg");
      stage.style.setProperty("--vg-light-yaw", (yaw * glare).toFixed(2) + "deg");
      stage.style.setProperty("--vg-light-x", (27 + (u * 100 - 27) * glare).toFixed(1) + "%");
      stage.style.setProperty("--vg-light-y", (33 + (v * 100 - 33) * glare).toFixed(1) + "%");
    }

    function move(event: PointerEvent) {
      if (event.pointerType === "touch" || !canFollow.matches) {
        reset();
        return;
      }
      lastPoint.current = { x: event.clientX, y: event.clientY };
      if (!frame) frame = requestAnimationFrame(draw);
    }

    // Keep a hovered card in sync when the host adjusts either strength live.
    if (canFollow.matches) draw();
    else reset();
    stage.addEventListener("pointermove", move);
    stage.addEventListener("pointerleave", reset);
    stage.addEventListener("pointercancel", reset);
    window.addEventListener("blur", reset);
    canFollow.addEventListener("change", reset);
    return () => {
      cancelAnimationFrame(frame);
      stage.removeEventListener("pointermove", move);
      stage.removeEventListener("pointerleave", reset);
      stage.removeEventListener("pointercancel", reset);
      window.removeEventListener("blur", reset);
      canFollow.removeEventListener("change", reset);
    };
  }, [tilt, glare]);

  return <div className="vg-stage" ref={ref} style={{ "--vg-glare-strength": glare } as CSSProperties}>{children}</div>;
}

// Fixed-radius corners and a 45-degree cut stay true as the form changes height.
function lensPath(w: number, h: number, cut: number, inset = 1) {
  const x = w - inset, y = h - inset;
  const radius = Math.max(4, 25 - inset);
  const bevel = 7;
  const notch = cut + inset * (Math.SQRT2 - 1);
  return [
    `M ${notch + bevel} ${inset}`, `H ${x - radius}`, `Q ${x} ${inset} ${x} ${inset + radius}`,
    `V ${h - notch - bevel}`, `Q ${x} ${h - notch} ${x - bevel} ${h - notch + bevel}`,
    `L ${w - notch + bevel} ${y - bevel}`, `Q ${w - notch} ${y} ${w - notch - bevel} ${y}`,
    `H ${inset + radius}`, `Q ${inset} ${y} ${inset} ${y - radius}`,
    `V ${notch + bevel}`, `Q ${inset} ${notch} ${inset + bevel} ${notch - bevel}`,
    `L ${notch - bevel} ${inset + bevel}`, `Q ${notch} ${inset} ${notch + bevel} ${inset} Z`,
  ].join(" ");
}

const fragment = "M 17 2 H 47 Q 56 2 49 9 L 10 48 Q 2 56 2 46 V 18 Q 2 2 17 2 Z";

function GlassOptics() {
  const ref = useRef<HTMLDivElement>(null);
  const id = "vesper-" + useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const [[width, height], setSize] = useState([450, 540]);
  useLayoutEffect(() => {
    const element = ref.current!;
    const measure = () => {
      const w = element.clientWidth, h = element.clientHeight;
      setSize(previous => previous[0] === w && previous[1] === h ? previous : [w, h]);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const cut = Math.min(69, width * 0.155);
  const perimeter = lensPath(width, height, cut);
  const bevel = Math.min(14, width * .029);
  const innerEdge = lensPath(width, height, cut, bevel);
  const lensEdge = perimeter + " " + innerEdge;
  return (
    <div className="vg-optics" ref={ref} aria-hidden="true" style={{ "--vg-shard-size": (cut - 6) + "px" } as CSSProperties}>
      <svg className="vg-defs" width="0" height="0" focusable="false">
        <defs>
          <clipPath id={id + "-shape"}><path d={perimeter} /></clipPath>
          <clipPath id={id + "-core"}><path d={innerEdge} /></clipPath>
          <clipPath id={id + "-edge"}><path d={lensEdge} clipRule="evenodd" /></clipPath>
          <linearGradient id={id + "-rim"} x1="0" y1="0" x2="1" y2="1" gradientUnits="objectBoundingBox">
            <stop stopColor="#e2f3ff" stopOpacity=".95" /><stop offset=".15" stopColor="#c1d6ee" stopOpacity=".64" />
            <stop offset=".37" stopColor="#8598b0" stopOpacity=".24" /><stop offset=".52" stopColor="#d4ebff" stopOpacity=".74" />
            <stop offset=".68" stopColor="#556984" stopOpacity=".14" /><stop offset=".87" stopColor="#abc7eb" stopOpacity=".65" />
            <stop offset="1" stopColor="#ddf0ff" stopOpacity=".95" />
          </linearGradient>
          <linearGradient id={id + "-gem"} x1=".08" y1="0" x2=".86" y2="1" gradientUnits="objectBoundingBox">
            <stop stopColor="#e1f2ff" stopOpacity=".42" /><stop offset=".17" stopColor="#b6d4f9" stopOpacity=".29" />
            <stop offset=".41" stopColor="#334e79" stopOpacity=".45" /><stop offset=".70" stopColor="#779bd1" stopOpacity=".22" />
            <stop offset=".84" stopColor="#d1e1f6" stopOpacity=".80" /><stop offset="1" stopColor="#d9eeff" stopOpacity=".36" />
          </linearGradient>
        </defs>
      </svg>
      <svg className="vg-back-rim" width="100%" height="100%" focusable="false">
        <path d={perimeter} fill="none" stroke="#091831" strokeWidth="3.2" />
        <path d={perimeter} fill="none" stroke={`url(#${id}-rim)`} strokeWidth="1" opacity=".65" />
      </svg>
      <div className="vg-shell" style={{ clipPath: `url(#${id}-core)` }} />
      <div
        className="vg-bent-light"
        style={{
          clipPath: `url(#${id}-edge)`,
          backdropFilter: "blur(8px) saturate(130%)",
          WebkitBackdropFilter: "blur(8px) saturate(130%)",
        }}
      />
      <svg className="vg-glaze" width="100%" height="100%" focusable="false">
        <path d={perimeter} fill={`url(#${id}-gem)`} opacity=".21" />
        <path d={lensEdge} fillRule="evenodd" fill={`url(#${id}-gem)`} opacity=".48" />
        <path className="vg-bevel-glint" d={lensPath(width, height, cut, bevel * .34)} fill="none"
          stroke={`url(#${id}-rim)`} strokeWidth={bevel * .28} opacity=".48" />
      </svg>
      <div className="vg-face" style={{ clipPath: `url(#${id}-shape)` }}>
        <div className="vg-reflections" />
      </div>
      <div className="vg-refraction" style={{ clipPath: `url(#${id}-edge)` }} />
      <svg className="vg-rim" width="100%" height="100%" focusable="false">
        <path d={perimeter} fill="none" stroke={`url(#${id}-rim)`} strokeWidth="1.45" />
        <path d={innerEdge} fill="none" stroke={`url(#${id}-rim)`} strokeOpacity=".34" strokeWidth=".8" />
      </svg>
      {(["tl", "br"] as const).map(corner => (
        <div key={corner} className={`vg-shard vg-shard--${corner}`}>
          <svg viewBox="0 0 56 56" focusable="false">
            <path d={fragment} fill={`url(#${id}-gem)`} stroke={`url(#${id}-rim)`} strokeWidth="1.25" />
            <path d="M 6 35 V 18 Q 6 6 18 6 H 34" fill="none" stroke="#e5f5ff" strokeOpacity=".37" strokeWidth=".75" />
          </svg>
        </div>
      ))}
      <div className="vg-ripple-mask" style={{ clipPath: `url(#${id}-shape)` }}><div className="vg-ripple" /></div>
    </div>
  );
}

const strokeIcons = {
  mail: <><rect x="3" y="5" width="18" height="14" rx="3"/><path d="m4.5 7 6.4 5a1.8 1.8 0 0 0 2.2 0l6.4-5"/></>,
  lock: <><rect x="4.5" y="10" width="15" height="11" rx="3"/><path d="M8 10V7a4 4 0 1 1 8 0v3m-4 4v3"/></>,
  person: <><circle cx="12" cy="8" r="3.5"/><path d="M4.5 20v-1.3c0-3 3.4-5.4 7.5-5.4s7.5 2.4 7.5 5.4V20"/></>,
  eye: <><path d="M2 12s3.4-6.4 10-6.4S22 12 22 12s-3.4 6.4-10 6.4S2 12 2 12Z"/><circle cx="12" cy="12" r="2.5"/></>,
  eyeOff: <><path d="m3 3 18 18M9.6 5.9A12 12 0 0 1 12 5.6c6.6 0 10 6.4 10 6.4a16 16 0 0 1-3.1 3.8M6.1 7A17.4 17.4 0 0 0 2 12s3.4 6.4 10 6.4a11.6 11.6 0 0 0 5.1-1.3"/></>,
  arrow: <><path d="M4 12h15m-6-6 6 6-6 6"/></>,
} satisfies Record<string, ReactNode>;

type FieldIcon = "mail" | "lock" | "person";

export function AuthIcon({ name }: { name: keyof typeof strokeIcons }) {
  return <svg aria-hidden="true" focusable="false" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round">{strokeIcons[name]}</svg>;
}

function VesperMark() {
  return (
    <svg aria-hidden="true" focusable="false" width="32" height="30" viewBox="0 0 40 36" fill="currentColor">
      <path d="m3 5 9.5 1.5L21 29l-4.9-4.4Z" opacity=".78"/>
      <path d="m12.5 6.5 5.4 3.7L21 29Z" opacity=".38"/>
      <path d="M32.5 5.3 38 3 21 29l2.8-12.1Z"/>
      <path d="m32.5 5.3-8.7 11.6L21 29l2.1-17.3Z" opacity=".58"/>
    </svg>
  );
}

function ProviderMark({ provider }: { provider: "google" | "apple" }) {
  return (
    <svg aria-hidden="true" focusable="false" width="17" height="17" viewBox="0 0 24 24" fill="currentColor">
      {provider === "google" ? (
        <path d="M21.81 12.23c0-.71-.06-1.4-.18-2.07H12v3.92h5.5a4.7 4.7 0 0 1-2.04 3.08v2.56h3.3c1.93-1.78 3.05-4.4 3.05-7.49ZM12 22.2c2.75 0 5.06-.91 6.75-2.48l-3.3-2.56c-.92.62-2.1.98-3.45.98-2.66 0-4.92-1.8-5.73-4.21H2.86v2.64A10.2 10.2 0 0 0 12 22.2ZM6.27 13.93a6.13 6.13 0 0 1 0-3.86V7.43H2.86a10.2 10.2 0 0 0 0 9.14l3.41-2.64ZM12 5.86c1.5 0 2.84.52 3.9 1.52l2.93-2.93A9.81 9.81 0 0 0 12 1.8a10.2 10.2 0 0 0-9.14 5.63l3.41 2.64A6.05 6.05 0 0 1 12 5.86Z"/>
      ) : (
        <path d="M17.5 12.62c.02 3.07 2.69 4.1 2.72 4.11-.02.08-.43 1.47-1.41 2.91-.85 1.25-1.73 2.5-3.13 2.52-1.38.03-1.82-.81-3.41-.81-1.58 0-2.08.79-3.39.85-1.35.05-2.39-1.36-3.25-2.6-1.76-2.54-3.1-7.2-1.3-10.33a5.03 5.03 0 0 1 4.26-2.59c1.33-.03 2.59.9 3.4.9.82 0 2.34-1.11 3.95-.94.68.03 2.55.28 3.75 2.04-.1.06-2.24 1.3-2.19 3.94ZM14.89 4.97c.71-.86 1.18-2.05 1.05-3.24-1.02.04-2.25.68-2.98 1.54-.66.76-1.23 1.97-1.08 3.13 1.13.08 2.29-.57 3.01-1.43Z"/>
      )}
    </svg>
  );
}

const glassStyles = `
/* Inherit the closest host theme. Without an explicit theme, follow the device. */
:where(.light, [data-theme="light"]) { --vg-color-scheme: light; }
:where(.dark, [data-theme="dark"]) { --vg-color-scheme: dark; }

.vg-stage {
  width: min(100%, 480px);
  min-width: 0;
  color-scheme: var(--vg-color-scheme, light dark);
  perspective: 920px;
  perspective-origin: center;
}
.vg-card {
  --vg-pearl: light-dark(#162b47, #f3f6fc);
  --vg-silver-blue: light-dark(#354f78, #bdd0f2);
  --vg-muted: light-dark(#374c67, #c7d3e4);
  --vg-focus: light-dark(#174c8c, #d4e4ff);
  --vg-link: light-dark(#214570, #c3d9f6);
  --vg-link-hover: light-dark(#102f57, #e4f2ff);
  --vg-icon: light-dark(#425c79, #b9cadb);
  --vg-line: light-dark(#354f7261, #d8e9f935);
  position: relative;
  width: 100%;
  transform: rotateX(var(--vg-pitch, 0deg)) rotateY(var(--vg-yaw, 0deg));
  transition: transform 240ms cubic-bezier(.2,.72,.25,1);
  color: var(--vg-pearl);
  font: 400 14px/1.45 "Inter", "Segoe UI", sans-serif;
  -webkit-font-smoothing: antialiased;
}

.vg-card, .vg-card *, .vg-card *::before, .vg-card *::after { box-sizing: border-box; }
:where(.vg-card) :where(button, input) { font: inherit; }
.vg-card button, .vg-card label, .vg-card input { -webkit-tap-highlight-color: transparent; }
.vg-card button { cursor: pointer; }
.vg-card button:disabled { cursor: wait; }
.vg-card ::selection { color: #101f37; background: #c8dafa; }

.vg-optics, .vg-back-rim, .vg-bent-light, .vg-shell, .vg-glaze, .vg-face, .vg-refraction, .vg-rim, .vg-ripple-mask { position: absolute; inset: 0; pointer-events: none; }
.vg-optics { z-index: 0; }
.vg-back-rim { overflow: visible; }
.vg-back-rim path:first-child { stroke: light-dark(#7e93af, #091831); }
.vg-bevel-glint { filter: blur(1.4px); }
.vg-defs { position: absolute; }
.vg-shell {
  background:
    radial-gradient(ellipse at 51% 48%, light-dark(#edf5ffcc, #091830a8), transparent 79%),
    linear-gradient(125deg, light-dark(#d9e6f5bb, #233c6238), light-dark(#dce8f6c4, #10223c6e) 44%, light-dark(#c8d9edbb, #0b173068) 72%, light-dark(#f3f8ffae, #24395150));
  -webkit-backdrop-filter: blur(3.5px) saturate(119%);
  backdrop-filter: blur(3.5px) saturate(119%);
}
.vg-shell::after {
  content: ""; position: absolute; inset: 0; opacity: .016;
  background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='120' height='120' viewBox='0 0 120 120'%3E%3Cfilter id='a'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='.8' numOctaves='3' stitchTiles='stitch'/%3E%3C/filter%3E%3Cpath fill='white' opacity='.85' filter='url(%23a)' d='M0 0h120v120H0z'/%3E%3C/svg%3E");
}
.vg-face { overflow: hidden; }
.vg-reflections {
  position: absolute; inset: 0;
  opacity: var(--vg-glare-strength, 1);
  /* The edges take a full reflection while the center keeps the type legible. */
  mask-image: radial-gradient(ellipse 55% 65% at 50% 49%, #0006 12%, #000a 61%, #000 99%);
}
.vg-reflections::before, .vg-reflections::after {
  content: "";
  position: absolute;
  inset: -27%;
  transition: transform 240ms cubic-bezier(.2,.72,.25,1);
}
.vg-reflections::before {
  background:
    radial-gradient(ellipse 92% 113% at 3% -10%, transparent 55%, #789bc722 58%, #c4d9f447 61.2%, #edf6ff80 62.3%, #b7d6ff39 62.8%, #24364f28 63.8%, transparent 68%),
    linear-gradient(118deg, transparent 24%, #b5cbea21 30%, #e6f1ff3b 34.3%, #34507810 34.8%, transparent 42%);
  transform: translate(calc((50% - var(--vg-light-x, 27%)) * .41), calc((50% - var(--vg-light-y, 33%)) * .23))
    rotate(calc(var(--vg-light-yaw, 0deg) * -.34));
}
.vg-reflections::after {
  background: radial-gradient(ellipse 94% 77% at 103% 110%, transparent 54%, #0b183b38 58.5%, #89aed53d 60.2%, #e2efff62 60.8%, #a3b8dc21 62.3%, transparent 65.5%);
  transform: translate(calc((var(--vg-light-x, 27%) - 50%) * .28), calc((var(--vg-light-y, 33%) - 50%) * .18))
    rotate(calc(var(--vg-light-pitch, 0deg) * .45));
}
.vg-refraction {
  opacity: var(--vg-glare-strength, 1);
  background:
    radial-gradient(ellipse 47% 34% at var(--vg-light-x, 27%) var(--vg-light-y, 33%), #eef9ff99, #9fbde832 47%, transparent 100%),
    radial-gradient(ellipse 40% 29% at calc(100% - var(--vg-light-x, 27%)) calc(100% - var(--vg-light-y, 33%)), #c9ddfb4a, transparent),
    linear-gradient(125deg, #daeaff12, #12284e29 43%, #d8ecff14 83%, transparent);
}
.vg-shard {
  position: absolute;
  width: var(--vg-shard-size);
  height: var(--vg-shard-size);
  filter: drop-shadow(0 3px 7px #050f1e70);
}
.vg-shard svg { display: block; width: 100%; height: 100%; }
.vg-shard--tl { left: 0; top: 0; }
.vg-shard--br { right: 0; bottom: 0; }
.vg-shard--br svg { transform: rotate(180deg); }
.vg-ripple-mask { overflow: hidden; }
.vg-ripple {
  position: absolute;
  top: 50%; left: 50%;
  width: 40px; height: 40px;
  margin: -20px;
  border-radius: 50%;
  opacity: 0;
  background: radial-gradient(circle closest-side, transparent 60%, #9fc5f813 72%, #bbd5f444 83%, transparent 91%, #cce6ff43 95%, transparent);
}

/* Composite the controls on one front plane so a pressed button keeps its hit target. */
.vg-viewport {
  position: relative;
  z-index: 1;
  isolation: isolate;
  transition: height 420ms cubic-bezier(.22, 1, .36, 1);
}
.vg-card[data-switching="true"] .vg-viewport { overflow: hidden; }
.vg-content { padding: 33px 39px 32px; }
.vg-head { text-align: center; margin: 0 0 24px; }
.vg-emblem {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  color: light-dark(#2c4868, #ccddee);
  margin: 0 0 15px;
}
.vg-emblem svg { width: 24px; height: 23px; filter: drop-shadow(0 1px 4px #9bbfef59); }
.vg-emblem span { font-size: 10px; font-weight: 600; letter-spacing: .27em; text-transform: uppercase; }
.vg-title {
  margin: 0;
  font: 400 clamp(44px, 6vw, 56px)/1.02 "Instrument Serif", Georgia, serif;
  letter-spacing: -.036em;
  text-wrap: balance;
}
.vg-title em { font-weight: 400; color: var(--vg-silver-blue); }
.vg-title:focus { outline: none; }
.vg-subtitle { margin: 8px 0 0; color: var(--vg-muted); font-size: 13px; }
.vg-form { display: grid; gap: 14px; }
.vg-field { display: grid; min-width: 0; gap: 6px; }
.vg-label { color: var(--vg-pearl); font-size: 12px; font-weight: 550; }
.vg-pair, .vg-socials { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }
.vg-input-wrap {
  min-width: 0;
  display: flex;
  align-items: center;
  position: relative;
  color: var(--vg-icon);
  border: 1px solid var(--vg-line);
  border-top-color: light-dark(#6c83a185, #d8e9f839);
  border-radius: 10px;
  background: linear-gradient(168deg, #d7edff0b, #e0f2ff05), light-dark(#f4f8ff99, #07132670);
  box-shadow: inset 0 1px 3px #060d1738, 0 1px #d8edff07;
  transition: border-color 160ms, background-color 160ms, box-shadow 160ms;
}
.vg-input-wrap:focus-within { border-color: var(--vg-focus); background-color: light-dark(#f7fbffb8, #182c477a); box-shadow: 0 0 0 3px light-dark(#436ea52b, #afcef721); }
.vg-input-wrap > svg { flex: none; width: 16px; height: 16px; margin-left: 13px; }
.vg-input-wrap input {
  width: 100%; min-width: 0; height: 42px;
  border: 0; border-radius: inherit; outline: none;
  color: var(--vg-pearl); background: transparent;
  padding: 0 11px 0 10px; caret-color: var(--vg-silver-blue);
  font-size: 13px;
}
.vg-card input::placeholder { color: light-dark(#52637b, #afbdcd); opacity: 1; }
.vg-card input::-ms-reveal { display: none; }
.vg-card input:-webkit-autofill { -webkit-text-fill-color: var(--vg-pearl); box-shadow: 0 0 0 60px light-dark(#edf4fd, #222c3b) inset; }
.vg-eye {
  flex-shrink: 0; align-self: stretch;
  display: grid; place-items: center;
  width: 38px; padding: 0;
  border: none; border-radius: 7px; color: var(--vg-icon); background: transparent;
}
.vg-eye svg { width: 16px; height: 16px; }
.vg-options { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 2px 8px; margin: -5px 0 -4px; font-size: 12px; }
.vg-check { min-height: 30px; display: inline-flex; align-items: center; gap: 8px; color: var(--vg-pearl); cursor: pointer; }
.vg-check input {
  flex-shrink: 0; appearance: none; width: 15px; height: 15px; margin: 0;
  border: 1px solid light-dark(#5e7490, #a4b6caa8); border-radius: 4px;
  background-color: light-dark(#f2f7ffbd, #192331); cursor: pointer;
}
.vg-check input:checked {
  background: #b2c9e3 url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16'%3E%3Cpath d='m3.8 8 2.6 2.6 5.8-5.8' fill='none' stroke='%23192d48' stroke-width='1.7' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E") center / 14px;
}
.vg-text-button {
  padding: 5px 0; border: none; border-radius: 2px;
  font-size: inherit; font-weight: 550;
  color: var(--vg-link); background: transparent;
  text-underline-offset: 3px;
}
.vg-text-button:hover { color: var(--vg-link-hover); text-decoration: underline; }
.vg-submit {
  position: relative;
  display: flex; align-items: center; justify-content: center; gap: 10px;
  min-height: 45px; padding: 9px 18px; overflow: hidden;
  border: 1px solid light-dark(#28466a, #c8def7); border-radius: 11px;
  color: light-dark(#f1f6ff, #172941); font-weight: 650;
  background: linear-gradient(165deg, light-dark(#3e587d, #e2ebfa) 0, light-dark(#304a6e, #c5d5ed) 32%, light-dark(#1e3657, #99b1d6) 68%, light-dark(#344e71, #b9cce8) 100%);
  box-shadow: inset 0 1px 1px #dff1ffb0, inset 0 -2px 3px #61758f48, 0 3px 14px #9ab4d529, 0 6px 17px #060d1842;
  transition: transform 120ms ease-out, filter 150ms ease-out, box-shadow 180ms;
}
.vg-submit svg { width: 16px; height: 16px; transition: transform 180ms; }
.vg-submit::before {
  content: ""; position: absolute; pointer-events: none; inset: 0;
  background: linear-gradient(109deg, transparent 22%, #daefff43 45%, transparent 66%);
  transform: translateX(-80%); transition: transform 500ms ease-out;
}
.vg-submit:hover::before { transform: translateX(80%); }
.vg-submit:hover svg { transform: translateX(2px); }
.vg-submit:active, .vg-social:active, .vg-text-button:active { transform: scale(.98); }
.vg-divider { display: flex; align-items: center; gap: 12px; margin: 18px 0 12px; color: var(--vg-pearl); }
.vg-divider span { font-size: 10px; text-transform: uppercase; letter-spacing: .12em; }
.vg-divider::before, .vg-divider::after { content: ""; flex: 1; height: 1px; background: linear-gradient(90deg, transparent, var(--vg-line)); }
.vg-divider::after { transform: rotate(180deg); }
.vg-social {
  display: flex; align-items: center; justify-content: center; gap: 8px;
  min-height: 40px; padding: 8px 12px;
  border: 1px solid var(--vg-line); border-top-color: light-dark(#7890ae75, #d4e7f94d); border-radius: 9px;
  color: var(--vg-pearl); font-size: 13px; font-weight: 550;
  background: linear-gradient(165deg, light-dark(#f8fbff8c, #c8ddf414), light-dark(#cbdced3d, #c3dbf607));
  box-shadow: inset 0 1px #ffffff08;
  transition: background-color 150ms, border-color 150ms, transform 120ms;
}
.vg-social:hover, .vg-eye:hover { background-color: light-dark(#f8fbff80, #cde1f813); color: var(--vg-link-hover); }
.vg-social:hover { border-color: light-dark(#526f93bb, #b7cde588); }
.vg-social svg { width: 16px; height: 16px; }
.vg-switch { text-align: center; color: var(--vg-muted); margin: 15px 0 0; font-size: 12px; }
.vg-switch button { margin-left: 3px; }
.vg-card :is(button, input[type=checkbox]):focus-visible { outline: 2px solid var(--vg-focus); outline-offset: 3px; }
.vg-status { padding: 9px 12px; margin: 12px 0 0; border-left: 2px solid var(--vg-silver-blue); color: var(--vg-pearl); font-size: 12px; background: light-dark(#eff6ff66, #9ecbff09); }
.vg-status[data-error=true] { border-color: light-dark(#a34438, #ffa897); }
.vg-card[data-mode=reset] .vg-switch { margin-top: 22px; }

.vg-card[data-switching=true] .vg-shard--tl { animation: vg-dock-tl 1020ms both; }
.vg-card[data-switching=true] .vg-shard--br { animation: vg-dock-br 1020ms both; }
.vg-card[data-switching=true] .vg-shard svg { animation: vg-flare 1020ms both; }
.vg-card[data-switching=true] .vg-ripple { animation: vg-wave 1020ms both; }
.vg-card[data-phase=exit] .vg-content { animation: vg-dissolve 220ms cubic-bezier(.4,0,1,1) both; }
.vg-card[data-phase=enter] :is(.vg-head, .vg-form > *, .vg-divider, .vg-socials, .vg-switch) {
  animation: vg-reveal 330ms cubic-bezier(.22,1,.36,1) both;
}
.vg-card[data-phase=enter] .vg-form > :nth-child(1) { animation-delay: 35ms; }
.vg-card[data-phase=enter] .vg-form > :nth-child(2) { animation-delay: 65ms; }
.vg-card[data-phase=enter] .vg-form > :nth-child(3) { animation-delay: 95ms; }
.vg-card[data-phase=enter] .vg-form > :nth-child(n+4) { animation-delay: 125ms; }
.vg-card[data-phase=enter] :is(.vg-divider, .vg-socials, .vg-switch) { animation-delay: 155ms; }
@keyframes vg-dock-tl {
  0%, 12% { left: 0; top: 0; transform: translate(0,0); animation-timing-function: cubic-bezier(.49,0,.18,1); }
  45%, 55% { left: 50%; top: 50%; transform: translate(-50%,-50%); animation-timing-function: cubic-bezier(.52,0,.18,1); }
  91%, 100% { left: 0; top: 0; transform: translate(0,0); }
}
@keyframes vg-dock-br {
  0%, 12% { right: 0; bottom: 0; transform: translate(0,0); animation-timing-function: cubic-bezier(.49,0,.18,1); }
  45%, 55% { right: 50%; bottom: 50%; transform: translate(50%,50%); animation-timing-function: cubic-bezier(.52,0,.18,1); }
  91%, 100% { right: 0; bottom: 0; transform: translate(0,0); }
}
@keyframes vg-flare {
  0%, 100% { filter: none; }
  28%, 65% { filter: brightness(1.66) saturate(1.24) drop-shadow(0 0 7px #bfdaff99); }
}
@keyframes vg-wave {
  0%, 47% { transform: scale(.35); opacity: 0; }
  53% { opacity: .8; }
  90%, 100% { transform: scale(18); opacity: 0; }
}
@keyframes vg-dissolve { to { opacity: 0; filter: blur(8px); transform: scale(.99); } }
@keyframes vg-reveal { from { opacity: 0; filter: blur(5px); transform: translateY(7px); } }

@media (max-width: 520px) {
  .vg-content { padding: 30px clamp(20px, 6.1vw, 30px) 27px; }
  .vg-input-wrap input { font-size: 16px; }
  .vg-pair input { padding-left: 6px; padding-right: 0; }
  .vg-pair .vg-eye { width: 32px; }
  .vg-pair .vg-input-wrap > svg { margin-left: 8px; width: 14px; }
}
@media (max-width: 460px) {
  .vg-pair { grid-template-columns: 1fr; gap: 14px; }
  .vg-pair .vg-input-wrap > svg { margin-left: 13px; width: 16px; }
}
@media (hover: none) {
  .vg-card { transform: none; }
}
@media (prefers-reduced-motion: reduce) {
  .vg-card { transform: none; transition: none; }
  .vg-shard { translate: none; }
  .vg-back-rim { transform: none; }
  .vg-card *, .vg-card *::before, .vg-card *::after { animation: none !important; transition: none !important; }
}
@media (forced-colors: active) {
  .vg-card { transform: none; border: 1px solid CanvasText; background: Canvas; color: CanvasText; }
  .vg-optics { display: none; }
  .vg-card .vg-check input { appearance: auto; }
  .vg-card :is(.vg-input-wrap, .vg-submit, .vg-social) { border: 1px solid ButtonText; }
}

@font-face {
  font-family: 'Instrument Serif';
  font-style: normal;
  font-display: swap;
  font-weight: 400;
  src: url("data:font/woff2;base64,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");
`;
