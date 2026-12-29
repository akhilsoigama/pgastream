export const FERNLY_STUDIO_STYLES = `
.fy-admin {
  --fy-950: color-mix(in srgb, var(--fy-a) 46%, #000);
  --fy-800: color-mix(in srgb, var(--fy-a) 76%, #000);
  --fy-700: var(--fy-a);
  --fy-600: color-mix(in oklab, var(--fy-a) 86%, #fff);
  --fy-400: color-mix(in oklab, var(--fy-a) 60%, #fff);
  --fy-100: color-mix(in oklab, var(--fy-a) 13%, #fff);

  --fy-bg: #e9ebe9;
  --fy-muted: #f5f6f5;
  --fy-card: #fdfdfc;
  --fy-fg: #131a15;
  --fy-fg-muted: #646d67;
  --fy-border: #e3e7e4;
  --fy-faint: #6c756f;
  --fy-hatch: #8d9a92;
  --fy-text: var(--fy-800);
  --fy-mark: var(--fy-700);
  --fy-strong: var(--fy-950);
  --fy-line: var(--fy-950);
  --fy-soft: var(--fy-100);
  --fy-amber: #b06d0a;
  --fy-amber-bg: #fdf3e2;
  --fy-rose: #c23b3b;
  --fy-rose-bg: #fdeceb;
  --fy-shadow: 0 1px 2px rgb(19 26 21 / 0.04), 0 8px 24px -12px rgb(19 26 21 / 0.10);
  --fy-pop: 0 0 0 1px var(--fy-border), 0 24px 60px -20px rgb(19 26 21 / 0.28);
  --fy-deep: color-mix(in srgb, var(--fy-950) 55%, #000);
  --fy-swirl: color-mix(in srgb, var(--fy-400) 22%, transparent);

  color: var(--fy-fg);
  background: var(--fy-bg);
  font-variant-numeric: tabular-nums;
  -webkit-font-smoothing: antialiased;
  color-scheme: light;

  /* Align HeroUI v3 semantic vars with Studio Light palette */
  --background: #e9ebe9;
  --foreground: #131a15;
  --surface: #fdfdfc;
  --surface-foreground: #131a15;
  --muted: #646d67;
  --border: #e3e7e4;
  --accent: var(--fy-700);
  --focus: var(--fy-600);
}

.fy-admin.fy-dark {
  --fy-bg: #0a0e0b;
  --fy-muted: #111712;
  --fy-card: #172019;
  --fy-fg: #e7eee9;
  --fy-fg-muted: #9ba69f;
  --fy-border: #243029;
  --fy-faint: #8d9891;
  --fy-hatch: #5f6d65;
  --fy-text: var(--fy-400);
  --fy-mark: var(--fy-400);
  --fy-strong: color-mix(in oklab, var(--fy-400) 38%, #eef4f0);
  --fy-line: color-mix(in oklab, var(--fy-400) 60%, transparent);
  --fy-soft: color-mix(in oklab, var(--fy-a) 24%, #172019);
  --fy-amber: #f0b45a;
  --fy-amber-bg: rgb(240 180 90 / 0.12);
  --fy-rose: #f39191;
  --fy-rose-bg: rgb(243 145 145 / 0.12);
  --fy-shadow: 0 1px 2px rgb(0 0 0 / 0.3), 0 14px 30px -16px rgb(0 0 0 / 0.7);
  --fy-pop: 0 0 0 1px var(--fy-border), 0 24px 60px -20px rgb(0 0 0 / 0.8);
  color-scheme: dark;

  /* Align HeroUI v3 semantic vars with Studio Dark palette */
  --background: #0a0e0b;
  --foreground: #e7eee9;
  --surface: #172019;
  --surface-foreground: #e7eee9;
  --muted: #9ba69f;
  --border: #243029;
  --accent: var(--fy-400);
  --focus: var(--fy-400);
}

.fy-admin .fy-scroll {
  scrollbar-width: thin;
  scrollbar-color: color-mix(in srgb, var(--fy-hatch) 55%, transparent) transparent;
}

.fy-admin .fy-primary {
  color: #f2f8f4 !important;
  background: linear-gradient(180deg, var(--fy-700), var(--fy-950)) !important;
}
.fy-admin .fy-primary:hover {
  background: linear-gradient(180deg, var(--fy-600), var(--fy-800)) !important;
}

.fy-admin .fy-ghost {
  color: var(--fy-fg) !important;
  background: var(--fy-card) !important;
  box-shadow: inset 0 0 0 1.5px var(--fy-line);
}
.fy-admin .fy-ghost:hover {
  background: var(--fy-soft) !important;
}

.fy-admin .fy-chip {
  color: var(--fy-fg) !important;
  background: transparent !important;
  box-shadow: inset 0 0 0 1.5px var(--fy-line);
}
.fy-admin .fy-chip:hover {
  background: var(--fy-soft) !important;
}

.fy-admin .fy-hero {
  color: #f1f8f3;
  background: linear-gradient(135deg, var(--fy-800) 0%, var(--fy-950) 100%);
  box-shadow: 0 14px 30px -16px color-mix(in srgb, var(--fy-950) 70%, transparent);
}
.fy-admin .fy-hero::after {
  content: "";
  position: absolute;
  inset: 0;
  border-radius: inherit;
  pointer-events: none;
  background: radial-gradient(
    90% 80% at 100% 100%,
    color-mix(in srgb, var(--fy-400) 28%, transparent),
    transparent 60%
  );
}

.fy-admin .fy-swirl {
  position: relative;
  isolation: isolate;
  overflow: hidden;
  color: #eef6f1;
  background: var(--fy-deep);
}
.fy-admin .fy-swirl::before {
  content: "";
  position: absolute;
  inset: -40%;
  z-index: -1;
  background:
    repeating-radial-gradient(circle at 78% 70%, transparent 0 14px, var(--fy-swirl) 15px 16px),
    radial-gradient(70% 60% at 85% 85%, var(--fy-700), transparent 70%),
    radial-gradient(60% 50% at 10% 0%, var(--fy-950), transparent 70%);
}

.fy-admin .fy-hatch {
  background: repeating-linear-gradient(-45deg, var(--fy-hatch) 0 2.4px, transparent 2.4px 8px);
  box-shadow: inset 0 0 0 1.5px color-mix(in srgb, var(--fy-hatch) 35%, transparent);
}
.fy-admin .fy-sw-hatch {
  background: repeating-linear-gradient(-45deg, var(--fy-hatch) 0 2px, transparent 2px 5px);
  box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--fy-hatch) 40%, transparent);
}
.fy-admin .fy-stem::after {
  content: "";
  position: absolute;
  left: 50%;
  top: 100%;
  width: 1px;
  height: 10px;
  transform: translateX(-50%);
  background: var(--fy-hatch);
}

.fy-admin .fy-grid {
  display: grid;
  gap: 12px;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  grid-template-areas:
    "s1 s2"
    "s3 s4"
    "an an"
    "re re"
    "pr pr"
    "tm tm"
    "pg pg"
    "tr tr";
}
.fy-admin .fy-side {
  display: contents;
}
@media (min-width: 768px) {
  .fy-admin .fy-grid {
    gap: 16px;
    grid-template-areas:
      "s1 s2"
      "s3 s4"
      "an an"
      "re pr"
      "tm tm"
      "pg tr";
  }
}
@media (min-width: 1280px) {
  .fy-admin .fy-grid {
    grid-template-columns: repeat(12, minmax(0, 1fr));
    grid-template-areas:
      "s1 s1 s1 s2 s2 s2 s3 s3 s3 s4 s4 s4"
      "an an an an an an re re re sd sd sd"
      "tm tm tm tm tm pg pg pg pg sd sd sd";
  }
  .fy-admin .fy-side {
    display: flex;
    flex-direction: column;
    gap: 16px;
    grid-area: sd;
    min-width: 0;
  }
  .fy-admin .fy-side > .fy-grow {
    flex: 1;
  }
}

.fy-admin .fy-pico {
  position: relative;
  flex: none;
  width: 28px;
  height: 28px;
  border-radius: 8px;
}
.fy-admin .fy-pico-movie {
  border-radius: 4px;
  background: repeating-linear-gradient(-60deg, transparent 0 4px, #3b5bdb 4px 7px, transparent 7px 9px);
}
.fy-admin .fy-pico-live {
  border-radius: 50%;
  background: conic-gradient(#e03131 0 38%, #ff8787 0 68%, #c92a2a 0);
}
.fy-admin .fy-pico-series {
  background:
    linear-gradient(#f08c3c, #f08c3c) 50% 0 / 6px 11px no-repeat,
    linear-gradient(#4ab6e8, #4ab6e8) 50% 100% / 6px 11px no-repeat,
    linear-gradient(#e64980, #e64980) 0 50% / 11px 6px no-repeat,
    linear-gradient(#40c057, #40c057) 100% 50% / 11px 6px no-repeat;
}

.fy-admin .fy-card {
  background: var(--fy-card);
  color: var(--fy-fg);
  box-shadow: var(--fy-shadow);
}
.fy-admin .fy-surface {
  background: var(--fy-muted);
}
.fy-admin .fy-text-muted {
  color: var(--fy-fg-muted);
}
.fy-admin .fy-text-faint {
  color: var(--fy-faint);
}
.fy-admin .fy-border {
  border-color: var(--fy-border);
}

/* Crisp Fernly-styled HeroUI Table */
.fy-admin .fy-table {
  border: 1px solid var(--fy-border);
  border-radius: 16px;
  overflow: hidden;
  background: var(--fy-card);
}
.fy-admin .fy-table table {
  width: 100%;
  border-collapse: collapse;
}
.fy-admin .fy-table thead {
  background: var(--fy-muted);
}
.fy-admin .fy-table thead th {
  padding: 11px 16px;
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: var(--fy-faint);
  border-bottom: 1px solid var(--fy-border);
  white-space: nowrap;
}
.fy-admin .fy-table tbody tr {
  border-bottom: 1px solid var(--fy-border);
  transition: background-color 160ms ease;
}
.fy-admin .fy-table tbody tr:last-child {
  border-bottom: 0;
}
.fy-admin .fy-table tbody tr:hover {
  background: color-mix(in srgb, var(--fy-soft) 52%, transparent);
}
.fy-admin .fy-table tbody td {
  padding: 12px 16px;
  vertical-align: middle;
  color: var(--fy-fg);
}

@media (prefers-reduced-motion: reduce) {
  .fy-admin *, .fy-admin *::before, .fy-admin *::after {
    transition-duration: 0.01ms !important;
    animation: none !important;
  }
}
`;
