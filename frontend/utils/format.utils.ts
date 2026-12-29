export function slugifyTitle(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export function getInitial(value?: string | null, fallback = "U"): string {
  const trimmed = value?.trim();
  if (!trimmed) return fallback;
  return trimmed.charAt(0).toUpperCase();
}
