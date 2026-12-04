import type { TripState } from '../types';
import { createInitialState } from './defaults';

const DB_NAME = 'friends-trip-expense-db';
const DB_VERSION = 1;
const STORE_NAME = 'trip_state';
const KEY = 'current';
const LS_FALLBACK_KEY = 'friends_trip_expense_manager_state_v1';
const LS_LAST_SYNC_KEY = 'friends_trip_last_sync_at';

// Pure in-memory fallback when both IndexedDB and localStorage are blocked (in-app / private mode)
let memoryCachedState: TripState | null = null;
let memoryLastSyncedAt: string | null = null;

export interface StorageDiagnostics {
  indexedDbSupported: boolean;
  indexedDbWritable: boolean;
  localStorageWritable: boolean;
  memoryFallbackOnly: boolean;
  lastSyncedAt: string | null;
}

export async function probeStorageSupport(): Promise<StorageDiagnostics> {
  const indexedDbSupported = typeof indexedDB !== 'undefined';
  let indexedDbWritable = false;
  let localStorageWritable = false;

  if (indexedDbSupported) {
    try {
      const db = await openIDB();
      db.close();
      indexedDbWritable = true;
    } catch {
      indexedDbWritable = false;
    }
  }

  try {
    const k = '__ft_probe__';
    localStorage.setItem(k, '1');
    localStorage.removeItem(k);
    localStorageWritable = true;
  } catch {
    localStorageWritable = false;
  }

  return {
    indexedDbSupported,
    indexedDbWritable,
    localStorageWritable,
    memoryFallbackOnly: !indexedDbWritable && !localStorageWritable,
    lastSyncedAt: getLastSyncedAt(),
  };
}

export function getLastSyncedAt(): string | null {
  if (memoryLastSyncedAt) return memoryLastSyncedAt;
  try {
    return localStorage.getItem(LS_LAST_SYNC_KEY);
  } catch {
    return null;
  }
}

export function setLastSyncedAt(iso: string): void {
  memoryLastSyncedAt = iso;
  try {
    localStorage.setItem(LS_LAST_SYNC_KEY, iso);
  } catch {
    // Ignore storage quota / private mode error
  }
}

function openIDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const timer = window.setTimeout(() => {
      reject(new Error('IndexedDB open timeout'));
    }, 2500);
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME);
        }
      };
      req.onsuccess = () => {
        window.clearTimeout(timer);
        resolve(req.result);
      };
      req.onerror = () => {
        window.clearTimeout(timer);
        reject(req.error ?? new Error('IndexedDB error'));
      };
      req.onblocked = () => {
        window.clearTimeout(timer);
        reject(new Error('IndexedDB blocked'));
      };
    } catch (err) {
      window.clearTimeout(timer);
      reject(err);
    }
  });
}

export async function readFromIndexedDB(): Promise<TripState | null> {
  try {
    const db = await openIDB();
    const res = await new Promise<TripState | null>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(KEY);
      req.onsuccess = () => resolve((req.result as TripState) ?? null);
      req.onerror = () => reject(req.error);
    });
    db.close();
    if (res) {
      memoryCachedState = res;
      return res;
    }
  } catch {
    // Fall through to localStorage / memory
  }
  try {
    const raw = localStorage.getItem(LS_FALLBACK_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as TripState;
      memoryCachedState = parsed;
      return parsed;
    }
  } catch {
    // Fall through to memory
  }
  return memoryCachedState;
}

export async function writeToIndexedDB(state: TripState): Promise<void> {
  memoryCachedState = state;
  try {
    const db = await openIDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const req = store.put(state, KEY);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
    db.close();
  } catch {
    // Fallback below
  }
  try {
    localStorage.setItem(LS_FALLBACK_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota / private mode errors
  }
}

export interface DbHealthInfo {
  ok: boolean;
  storage: string;
  sqliteVersion: string;
  dbPath: string;
  tables: {
    members: number;
    transactions: number;
    expenses: number;
    personal_expenses: number;
    audit_log?: number;
  };
}

export interface AuthStatus {
  authenticated: boolean;
  manager: 'saptarsi' | 'krisanu' | null;
  managerLabel: string | null;
  saptarsiConfigured: boolean;
  krisanuConfigured: boolean;
  pinsConfigured: boolean;
}

export interface LoadResult {
  state: TripState;
  backend: 'sqlite' | 'indexeddb' | 'memory';
  dbInfo?: DbHealthInfo;
  lastSyncedAt: string | null;
  recoveredFromLocal?: boolean;
  recoveredFromShareLink?: boolean;
  pendingLocalRecovery?: boolean;
  offlineCached?: boolean;
  serverUnreachable?: boolean;
  loadError?: string;
}

export function hasUserData(state: TripState): boolean {
  const initial = createInitialState();
  const hasEntries =
    state.transactions.length > 0 ||
    state.expenses.length > 0 ||
    (state.personalExpenses?.length ?? 0) > 0;
  if (hasEntries) return true;

  const defaultNames = initial.members.map((m) => m.name).join('|');
  const currentNames = state.members.map((m) => m.name).join('|');
  if (defaultNames !== currentNames) return true;

  if (
    state.config.hotelPerPerson !== initial.config.hotelPerPerson ||
    state.config.carPerPerson !== initial.config.carPerPerson
  ) {
    return true;
  }

  return false;
}

export function shouldRecoverLocalOverServer(
  serverState: TripState,
  localState: TripState | null,
): localState is TripState {
  if (!localState || !isValidTripState(localState)) return false;
  return !hasUserData(serverState) && hasUserData(localState);
}

async function fetchWithTimeout(
  url: string,
  options: RequestInit = {},
  timeoutMs = 12000,
): Promise<Response> {
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = controller
    ? window.setTimeout(() => controller.abort(), timeoutMs)
    : null;
  try {
    return await fetch(url, {
      ...options,
      signal: controller?.signal,
    });
  } finally {
    if (timer !== null) window.clearTimeout(timer);
  }
}

export async function fetchDbHealth(): Promise<DbHealthInfo | undefined> {
  try {
    const res = await fetchWithTimeout(`/api/health?_t=${Date.now()}`, { cache: 'no-store' }, 8000);
    if (res.ok) {
      return (await res.json()) as DbHealthInfo;
    }
  } catch {
    // Ignore when running offline
  }
  return undefined;
}

function normalizeState(state: TripState): TripState {
  return {
    ...state,
    personalExpenses: Array.isArray(state.personalExpenses)
      ? state.personalExpenses
      : [],
  };
}

export async function fetchAuthStatus(): Promise<AuthStatus> {
  try {
    const res = await fetchWithTimeout(
      `/api/auth/me?_t=${Date.now()}`,
      { cache: 'no-store', credentials: 'same-origin' },
      8000,
    );
    if (res.ok) {
      return (await res.json()) as AuthStatus;
    }
  } catch {
    // Offline fallback
  }
  return {
    authenticated: false,
    manager: null,
    managerLabel: null,
    saptarsiConfigured: false,
    krisanuConfigured: false,
    pinsConfigured: false,
  };
}

export async function loginManager(
  manager: 'saptarsi' | 'krisanu',
  pin: string,
): Promise<{ ok: boolean; status?: AuthStatus; error?: string }> {
  try {
    const res = await fetchWithTimeout(
      '/api/auth/login',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ manager, pin }),
      },
      12000,
    );
    const data = await res.json();
    if (!res.ok) {
      return { ok: false, error: data?.error || 'Sign-in failed' };
    }
    const status = await fetchAuthStatus();
    return { ok: true, status };
  } catch {
    return { ok: false, error: 'Network timeout connecting to server.' };
  }
}

export async function logoutManager(): Promise<AuthStatus> {
  try {
    await fetchWithTimeout(
      '/api/auth/logout',
      { method: 'POST', credentials: 'same-origin' },
      8000,
    );
  } catch {
    // Ignore
  }
  return fetchAuthStatus();
}

export type ServerFetchProgress = (info: {
  waking: boolean;
  attempt: number;
  maxAttempts: number;
}) => void;

async function fetchServerStateWithRetry(
  maxAttempts = 4,
  onProgress?: ServerFetchProgress,
): Promise<{ state: TripState | null; reason?: string }> {
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const res = await fetchWithTimeout(
        `/api/state?_t=${Date.now()}`,
        { cache: 'no-store', credentials: 'same-origin' },
        12000,
      );
      if (res.ok) {
        return { state: normalizeState((await res.json()) as TripState) };
      }
      if (res.status >= 500 && attempt < maxAttempts) {
        onProgress?.({ waking: true, attempt, maxAttempts });
        await new Promise((r) => setTimeout(r, 2000 * attempt));
        continue;
      }
      return { state: null, reason: `Server returned HTTP ${res.status}` };
    } catch (err) {
      if (attempt < maxAttempts) {
        onProgress?.({ waking: true, attempt, maxAttempts });
        await new Promise((r) => setTimeout(r, 2000 * attempt));
        continue;
      }
      const msg = err instanceof Error && err.name === 'AbortError'
        ? 'Server wake-up timed out'
        : 'Network unreachable';
      return { state: null, reason: msg };
    }
  }
  return { state: null, reason: 'Server did not respond in time' };
}

export async function loadInitialState(
  isAuthenticated = false,
  sharedLinkState: TripState | null = null,
  onProgress?: ServerFetchProgress,
  maxAttempts = 4,
): Promise<LoadResult> {
  // Read-only viewers NEVER block on IndexedDB first; fetch live server state in parallel
  const [serverRes, localRaw] = await Promise.all([
    fetchServerStateWithRetry(maxAttempts, onProgress),
    readFromIndexedDB().catch(() => null),
  ]);

  const localState =
    localRaw && isValidTripState(localRaw) ? normalizeState(localRaw) : null;
  const serverState = serverRes.state;

  if (serverState) {
    const syncTime = new Date().toISOString();
    setLastSyncedAt(syncTime);

    // 1. Manager local recovery when ephemeral Render server restarted blank
    if (isAuthenticated && shouldRecoverLocalOverServer(serverState, localState)) {
      const saved = await persistState(localState);
      const health = await fetchDbHealth();
      if (saved.backend === 'sqlite') {
        return {
          state: saved.state ?? localState,
          backend: 'sqlite',
          dbInfo: health,
          lastSyncedAt: syncTime,
          recoveredFromLocal: true,
        };
      }
    }

    if (!isAuthenticated && shouldRecoverLocalOverServer(serverState, localState)) {
      // For read-only visitors, do NOT hide server state unless they previously signed in;
      // still flag pendingLocalRecovery so a manager on this device sees the prompt.
      const health = await fetchDbHealth();
      return {
        state: localState,
        backend: 'sqlite',
        dbInfo: health,
        lastSyncedAt: syncTime,
        pendingLocalRecovery: true,
      };
    }

    // 2. If server is blank AND visitor opened a #trip=... share link, display shared snapshot
    if (!hasUserData(serverState) && sharedLinkState && hasUserData(sharedLinkState)) {
      if (isAuthenticated) {
        await persistState(sharedLinkState);
      }
      await writeToIndexedDB(sharedLinkState);
      const health = await fetchDbHealth();
      return {
        state: sharedLinkState,
        backend: 'sqlite',
        dbInfo: health,
        lastSyncedAt: syncTime,
        recoveredFromShareLink: true,
      };
    }

    const health = await fetchDbHealth();
    await writeToIndexedDB(serverState);
    return {
      state: serverState,
      backend: 'sqlite',
      dbInfo: health,
      lastSyncedAt: syncTime,
    };
  }

  // Server failed / offline fallbacks (never silently pretend ₹0 is live!)
  if (sharedLinkState && hasUserData(sharedLinkState)) {
    memoryCachedState = sharedLinkState;
    return {
      state: sharedLinkState,
      backend: 'memory',
      lastSyncedAt: getLastSyncedAt(),
      recoveredFromShareLink: true,
      serverUnreachable: true,
    };
  }

  if (localState) {
    return {
      state: localState,
      backend: 'indexeddb',
      lastSyncedAt: getLastSyncedAt(),
      offlineCached: true,
      serverUnreachable: true,
    };
  }

  const initial = createInitialState();
  memoryCachedState = initial;
  return {
    state: initial,
    backend: 'memory',
    lastSyncedAt: getLastSyncedAt(),
    serverUnreachable: true,
    loadError:
      serverRes.reason ||
      'Unable to reach the server right now. Tap Retry to wake the server.',
  };
}

export async function persistState(
  state: TripState,
): Promise<{ backend: 'sqlite' | 'indexeddb' | 'unauthorized'; state?: TripState; error?: string }> {
  const stamped: TripState = {
    ...state,
    updatedAt: new Date().toISOString(),
  };

  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const res = await fetchWithTimeout(
        '/api/state',
        {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'same-origin',
          body: JSON.stringify(stamped),
        },
        12000,
      );
      if (res.status === 401) {
        const errData = await res.json().catch(() => ({}));
        return {
          backend: 'unauthorized',
          error: errData?.error || 'Manager sign-in required.',
        };
      }
      if (res.ok) {
        const serverSaved = normalizeState((await res.json()) as TripState);
        setLastSyncedAt(new Date().toISOString());
        await writeToIndexedDB(serverSaved);
        return { backend: 'sqlite', state: serverSaved };
      }
      if (res.status >= 500 && attempt === 0) {
        await new Promise((r) => setTimeout(r, 1500));
        continue;
      }
      break;
    } catch {
      if (attempt === 0) {
        await new Promise((r) => setTimeout(r, 1500));
        continue;
      }
    }
  }
  await writeToIndexedDB(stamped);
  return { backend: 'indexeddb', error: 'Server unreachable; saved locally only.' };
}

export function isValidTripState(data: unknown): data is TripState {
  if (!data || typeof data !== 'object') return false;
  const obj = data as Partial<TripState>;
  return Boolean(
    obj.config &&
      typeof obj.config.hotelPerPerson === 'number' &&
      typeof obj.config.carPerPerson === 'number' &&
      Array.isArray(obj.members) &&
      obj.members.length === 7 &&
      Array.isArray(obj.transactions) &&
      Array.isArray(obj.expenses),
  );
}
