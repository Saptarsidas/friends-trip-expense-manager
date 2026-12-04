import { gunzipSync, gzipSync, strFromU8, strToU8 } from 'fflate';
import type { TripState } from '../types';
import { isValidTripState } from './storage';

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlToBytes(b64url: string): Uint8Array {
  const b64 = b64url.replace(/-/g, '+').replace(/_/g, '/');
  const pad = b64.length % 4 === 0 ? '' : '='.repeat(4 - (b64.length % 4));
  const binary = atob(b64 + pad);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export async function compressStateString(text: string): Promise<string> {
  const rawBytes = strToU8(text);
  if (typeof CompressionStream !== 'undefined') {
    try {
      const cs = new CompressionStream('gzip');
      const writer = cs.writable.getWriter();
      writer.write(rawBytes as unknown as BufferSource);
      writer.close();
      const buf = await new Response(cs.readable).arrayBuffer();
      return `gz.${bytesToBase64Url(new Uint8Array(buf))}`;
    } catch {
      // Fall back to fflate
    }
  }
  try {
    const compressed = gzipSync(rawBytes);
    return `gz.${bytesToBase64Url(compressed)}`;
  } catch {
    return `raw.${bytesToBase64Url(rawBytes)}`;
  }
}

export async function decompressStateString(encoded: string): Promise<string | null> {
  try {
    if (encoded.startsWith('gz.')) {
      const bytes = base64UrlToBytes(encoded.slice(3));
      if (typeof DecompressionStream !== 'undefined') {
        try {
          const ds = new DecompressionStream('gzip');
          const writer = ds.writable.getWriter();
          writer.write(bytes as unknown as BufferSource);
          writer.close();
          const buf = await new Response(ds.readable).arrayBuffer();
          return new TextDecoder().decode(buf);
        } catch {
          // Fall back to fflate below
        }
      }
      const inflated = gunzipSync(bytes);
      return strFromU8(inflated);
    }
    if (encoded.startsWith('raw.')) {
      const bytes = base64UrlToBytes(encoded.slice(4));
      return strFromU8(bytes);
    }
  } catch {
    return null;
  }
  return null;
}

export async function buildShareUrl(state: TripState): Promise<string> {
  const payload = await compressStateString(JSON.stringify(state));
  const url = new URL(window.location.href);
  url.hash = `trip=${payload}`;
  return url.toString();
}

export interface ShareLinkResult {
  state: TripState | null;
  hadHash: boolean;
  error?: string;
}

export async function readStateFromUrlHash(): Promise<ShareLinkResult> {
  try {
    const hash = window.location.hash;
    if (!hash || !hash.includes('trip=')) {
      return { state: null, hadHash: false };
    }
    const match = hash.match(/trip=([^&]+)/);
    if (!match || !match[1]) {
      return { state: null, hadHash: true, error: 'Share link is empty.' };
    }
    const json = await decompressStateString(decodeURIComponent(match[1]));
    if (!json) {
      return {
        state: null,
        hadHash: true,
        error: 'Share link could not be decoded (possibly truncated when copied).',
      };
    }
    const parsed: unknown = JSON.parse(json);
    if (!isValidTripState(parsed)) {
      return {
        state: null,
        hadHash: true,
        error: 'Share link contains invalid trip data.',
      };
    }
    return {
      state: {
        ...parsed,
        personalExpenses: Array.isArray(parsed.personalExpenses)
          ? parsed.personalExpenses
          : [],
      },
      hadHash: true,
    };
  } catch {
    return {
      state: null,
      hadHash: true,
      error: 'Share link is corrupted or incomplete.',
    };
  }
}
