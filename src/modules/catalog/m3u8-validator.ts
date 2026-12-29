import path from 'node:path';
import { s3Storage } from '../../core/storage/s3.client.js';

const SCHEME_REGEX = /^[a-zA-Z][a-zA-Z0-9+.-]*:/;
const URI_ATTR_REGEX = /URI="([^"]*)"/gi;

export interface M3u8ValidationResult {
  valid: boolean;
  errors: string[];
  references: string[];
}

export function isRelativeMediaUri(rawUri: string): boolean {
  const uri = rawUri.trim();
  if (!uri) return false;
  if (uri.startsWith('/') || uri.startsWith('//')) return false;
  if (uri.includes('\\')) return false;
  if (SCHEME_REGEX.test(uri)) return false;

  let decoded = uri;
  try {
    decoded = decodeURIComponent(uri);
  } catch {
    return false;
  }

  const cleanPath = decoded.split(/[?#]/)[0];
  if (cleanPath.startsWith('/') || cleanPath.includes('\\')) return false;
  const segments = cleanPath.split('/');
  if (segments.some((seg) => seg === '..')) return false;

  return true;
}

/**
 * Validates that EVERY segment, variant playlist, and #EXT-X-* URI="..." attribute
 * (EXT-X-KEY, EXT-X-MAP, EXT-X-MEDIA, etc.) uses strictly relative paths so the
 * Nginx path-embedded token prefix is preserved across Safari, hls.js, and CDNs.
 */
export function validateRelativeM3u8(manifestText: string): M3u8ValidationResult {
  const errors: string[] = [];
  const references: string[] = [];
  const lines = manifestText.split(/\r?\n/);

  const firstNonEmpty = lines.find((line) => line.trim().length > 0)?.trim();
  if (firstNonEmpty !== '#EXTM3U') {
    errors.push('Manifest must start with #EXTM3U');
    return { valid: false, errors, references };
  }

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line) continue;

    if (line.startsWith('#')) {
      URI_ATTR_REGEX.lastIndex = 0;
      let match: RegExpExecArray | null;
      while ((match = URI_ATTR_REGEX.exec(line)) !== null) {
        const attrUri = match[1];
        if (!isRelativeMediaUri(attrUri)) {
          errors.push(`Line ${i + 1}: non-relative tag URI "${attrUri}"`);
        }
      }
      continue;
    }

    if (!isRelativeMediaUri(line)) {
      errors.push(`Line ${i + 1}: non-relative media URI "${line}"`);
    } else {
      references.push(line);
    }
  }

  return {
    valid: errors.length === 0,
    errors,
    references,
  };
}

function resolvePosixRelative(manifestKey: string, relRef: string): string {
  const dir = path.posix.dirname(manifestKey);
  return path.posix.join(dir, relRef.split(/[?#]/)[0]);
}

/**
 * Joint verification for live STARTING -> LIVE transition:
 * Ensures master.m3u8 exists, has strictly relative URIs, AND at least one referenced
 * .ts/.m4s segment exists in object storage with ContentLength > 0.
 */
export async function verifyLiveManifestAndFirstSegment(
  manifestKey: string
): Promise<{ ok: boolean; reason?: string }> {
  const masterText = await s3Storage.getObjectText(manifestKey);
  if (!masterText) {
    return { ok: false, reason: 'Live manifest not found yet' };
  }

  const masterCheck = validateRelativeM3u8(masterText);
  if (!masterCheck.valid) {
    return { ok: false, reason: `Invalid live manifest: ${masterCheck.errors[0]}` };
  }

  if (masterCheck.references.length === 0) {
    return { ok: false, reason: 'Live manifest has no playlist or segment entries yet' };
  }

  const firstRef = masterCheck.references[0];
  let segmentKey: string | null = null;

  if (firstRef.endsWith('.m3u8')) {
    const variantKey = resolvePosixRelative(manifestKey, firstRef);
    const variantText = await s3Storage.getObjectText(variantKey);
    if (!variantText) {
      return { ok: false, reason: 'Variant live playlist not found yet' };
    }
    const variantCheck = validateRelativeM3u8(variantText);
    if (!variantCheck.valid) {
      return { ok: false, reason: `Invalid variant playlist: ${variantCheck.errors[0]}` };
    }
    const firstSeg = variantCheck.references.find((r) => /\.(?:ts|m4s)$/i.test(r));
    if (!firstSeg) {
      return { ok: false, reason: 'No .ts/.m4s segment listed in variant playlist yet' };
    }
    segmentKey = resolvePosixRelative(variantKey, firstSeg);
  } else if (/\.(?:ts|m4s)$/i.test(firstRef)) {
    segmentKey = resolvePosixRelative(manifestKey, firstRef);
  }

  if (!segmentKey) {
    return { ok: false, reason: 'No valid .ts/.m4s segment reference found' };
  }

  const segHead = await s3Storage.headObject(segmentKey);
  if (!segHead || segHead.contentLength <= 0) {
    return { ok: false, reason: 'First live segment missing or empty' };
  }

  return { ok: true };
}
