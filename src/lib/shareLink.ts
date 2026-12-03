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

async function compressString(text: string): Promise<string> {
  const rawBytes = new TextEncoder().encode(text);
  if (typeof CompressionStream !== 'undefined') {
    try {
      const cs = new CompressionStream('gzip');
      const writer = cs.writable.getWriter();
      writer.write(rawBytes);
      writer.close();
      const buf = await new Response(cs.readable).arrayBuffer();
      return `gz.${bytesToBase64Url(new Uint8Array(buf))}`;
    } catch {
      // Fallback to raw base64url
    }
  }
  return `raw.${bytesToBase64Url(rawBytes)}`;
}

async function decompressString(encoded: string): Promise<string | null> {
  try {
    if (encoded.startsWith('gz.') && typeof DecompressionStream !== 'undefined') {
      const bytes = base64UrlToBytes(encoded.slice(3));
      const ds = new DecompressionStream('gzip');
      const writer = ds.writable.getWriter();
      writer.write(bytes as unknown as BufferSource);
      writer.close();
      const buf = await new Response(ds.readable).arrayBuffer();
      return new TextDecoder().decode(buf);
    }
    if (encoded.startsWith('raw.')) {
      const bytes = base64UrlToBytes(encoded.slice(4));
      return new TextDecoder().decode(bytes);
    }
  } catch {
    return null;
  }
  return null;
}

export async function buildShareUrl(state: TripState): Promise<string> {
  const payload = await compressString(JSON.stringify(state));
  const url = new URL(window.location.href);
  url.hash = `trip=${payload}`;
  return url.toString();
}

export async function readStateFromUrlHash(): Promise<TripState | null> {
  try {
    const hash = window.location.hash;
    if (!hash || !hash.includes('trip=')) return null;
    const match = hash.match(/trip=([^&]+)/);
    if (!match) return null;
    const json = await decompressString(decodeURIComponent(match[1]));
    if (!json) return null;
    const parsed = JSON.parse(json);
    if (!isValidTripState(parsed)) return null;
    return {
      ...parsed,
      personalExpenses: Array.isArray(parsed.personalExpenses)
        ? parsed.personalExpenses
        : [],
    };
  } catch {
    return null;
  }
}
