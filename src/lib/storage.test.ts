import { describe, expect, it } from 'vitest';
import { createDemoState, createInitialState } from './defaults';
import { compressStateString, decompressStateString } from './shareLink';
import { hasUserData, shouldRecoverLocalOverServer } from './storage';

describe('Render Ephemeral Storage & IndexedDB Protection', () => {
  it('detects empty default state vs user-populated state', () => {
    const empty = createInitialState();
    const demo = createDemoState();

    expect(hasUserData(empty)).toBe(false);
    expect(hasUserData(demo)).toBe(true);
  });

  it('recovers local IndexedDB data if server restarted blank (e.g. Render free sleep)', () => {
    const blankServer = createInitialState();
    const localWithTrip = createDemoState();

    expect(shouldRecoverLocalOverServer(blankServer, localWithTrip)).toBe(true);
  });

  it('does not overwrite non-empty server state with local state', () => {
    const liveServer = createDemoState();
    const local = createInitialState();

    expect(shouldRecoverLocalOverServer(liveServer, local)).toBe(false);
    expect(shouldRecoverLocalOverServer(liveServer, liveServer)).toBe(false);
  });

  it('keeps intentional reset clean when both server and local are blank', () => {
    const blankServer = createInitialState();
    const blankLocal = createInitialState();

    expect(shouldRecoverLocalOverServer(blankServer, blankLocal)).toBe(false);
  });

  it('compresses and decompresses share links reliably even via fflate fallback', async () => {
    const demo = createDemoState();
    const json = JSON.stringify(demo);
    const encoded = await compressStateString(json);
    expect(encoded.startsWith('gz.')).toBe(true);

    const decoded = await decompressStateString(encoded);
    expect(decoded).toBe(json);

    // Corrupt payload fails gracefully with null instead of throwing
    expect(await decompressStateString('gz.not-valid-base64!!!')).toBeNull();
  });
});
