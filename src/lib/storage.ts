import type { TripState } from '../types';
import { createInitialState } from './defaults';

const DB_NAME = 'friends-trip-expense-db';
const DB_VERSION = 1;
const STORE_NAME = 'trip_state';
const KEY = 'current';
const LS_FALLBACK_KEY = 'friends_trip_expense_manager_state_v1';

function openIDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function readFromIndexedDB(): Promise<TripState | null> {
  try {
    const db = await openIDB();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(KEY);
      req.onsuccess = () => resolve((req.result as TripState) ?? null);
      req.onerror = () => reject(req.error);
    });
  } catch {
    try {
      const raw = localStorage.getItem(LS_FALLBACK_KEY);
      return raw ? (JSON.parse(raw) as TripState) : null;
    } catch {
      return null;
    }
  }
}

export async function writeToIndexedDB(state: TripState): Promise<void> {
  try {
    const db = await openIDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const req = store.put(state, KEY);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  } catch {
    // Fallback below
  }
  try {
    localStorage.setItem(LS_FALLBACK_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota errors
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
  backend: 'sqlite' | 'indexeddb';
  dbInfo?: DbHealthInfo;
  recoveredFromLocal?: boolean;
  recoveredFromShareLink?: boolean;
  pendingLocalRecovery?: boolean;
  serverUnreachable?: boolean;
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

export async function fetchDbHealth(): Promise<DbHealthInfo | undefined> {
  try {
    const res = await fetch(`/api/health?_t=${Date.now()}`, { cache: 'no-store' });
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
    const res = await fetch(`/api/auth/me?_t=${Date.now()}`, { cache: 'no-store' });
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
    const res = await fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ manager, pin }),
    });
    const data = await res.json();
    if (!res.ok) {
      return { ok: false, error: data?.error || 'Sign-in failed' };
    }
    const status = await fetchAuthStatus();
    return { ok: true, status };
  } catch {
    return { ok: false, error: 'Network error connecting to server.' };
  }
}

export async function logoutManager(): Promise<AuthStatus> {
  try {
    await fetch('/api/auth/logout', { method: 'POST' });
  } catch {
    // Ignore
  }
  return fetchAuthStatus();
}

async function fetchServerStateWithRetry(retries = 2): Promise<TripState | null> {
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const res = await fetch(`/api/state?_t=${Date.now()}`, { cache: 'no-store' });
      if (res.ok) {
        return normalizeState((await res.json()) as TripState);
      }
      // Retry on transient Render cold-start 502/503/504
      if (res.status >= 502 && res.status <= 504 && attempt < retries) {
        await new Promise((r) => setTimeout(r, 1500 * (attempt + 1)));
        continue;
      }
      return null;
    } catch {
      if (attempt < retries) {
        await new Promise((r) => setTimeout(r, 1500 * (attempt + 1)));
        continue;
      }
      return null;
    }
  }
  return null;
}

export async function loadInitialState(
  isAuthenticated = false,
  sharedLinkState: TripState | null = null,
): Promise<LoadResult> {
  const localRaw = await readFromIndexedDB();
  const localState = localRaw && isValidTripState(localRaw) ? normalizeState(localRaw) : null;
  const serverState = await fetchServerStateWithRetry(2);

  if (serverState) {
    // 1. If server restarted blank (e.g. Render free sleep) and local IndexedDB has user data
    if (shouldRecoverLocalOverServer(serverState, localState)) {
      if (isAuthenticated) {
        const saved = await persistState(localState);
        const health = await fetchDbHealth();
        if (saved.backend === 'sqlite') {
          return {
            state: localState,
            backend: 'sqlite',
            dbInfo: health,
            recoveredFromLocal: true,
          };
        }
      }
      const health = await fetchDbHealth();
      return {
        state: localState,
        backend: 'sqlite',
        dbInfo: health,
        pendingLocalRecovery: true,
      };
    }

    // 2. If server is blank AND visitor opened a #trip=... share link, show shared snapshot!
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
        recoveredFromShareLink: true,
      };
    }

    const health = await fetchDbHealth();
    await writeToIndexedDB(serverState);
    return { state: serverState, backend: 'sqlite', dbInfo: health };
  }

  if (sharedLinkState && hasUserData(sharedLinkState)) {
    return {
      state: sharedLinkState,
      backend: 'indexeddb',
      recoveredFromShareLink: true,
      serverUnreachable: true,
    };
  }

  if (localState) {
    return { state: localState, backend: 'indexeddb', serverUnreachable: true };
  }

  const initial = createInitialState();
  await writeToIndexedDB(initial);
  return { state: initial, backend: 'indexeddb', serverUnreachable: true };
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
      const res = await fetch('/api/state', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(stamped),
      });
      if (res.status === 401) {
        const errData = await res.json().catch(() => ({}));
        return {
          backend: 'unauthorized',
          error: errData?.error || 'Manager sign-in required.',
        };
      }
      if (res.ok) {
        const serverSaved = normalizeState((await res.json()) as TripState);
        await writeToIndexedDB(serverSaved);
        return { backend: 'sqlite', state: serverSaved };
      }
      if (res.status >= 502 && res.status <= 504 && attempt === 0) {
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
