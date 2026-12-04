import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { loadLocalEnv } from './auth.js';
import { createDatabaseBackup, runMigrations } from './migrations.js';

loadLocalEnv();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const DATA_DIR = path.join(ROOT_DIR, 'data');
export const DB_PATH = process.env.DB_PATH
  ? path.resolve(ROOT_DIR, process.env.DB_PATH)
  : path.join(DATA_DIR, 'trip.sqlite3');
const LEGACY_DB_PATH = path.join(DATA_DIR, 'trip.db');

fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });

export const db = new DatabaseSync(DB_PATH);

db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;

  CREATE TABLE IF NOT EXISTS trip_config (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    trip_name TEXT NOT NULL,
    hotel_manager_id TEXT NOT NULL,
    car_manager_id TEXT NOT NULL,
    hotel_duration_days INTEGER NOT NULL,
    hotel_per_person REAL NOT NULL,
    car_duration_days INTEGER NOT NULL,
    car_per_person REAL NOT NULL,
    last_edited_by TEXT DEFAULT '',
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS members (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    sort_order INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS transactions (
    id TEXT PRIMARY KEY,
    sender_id TEXT NOT NULL REFERENCES members(id) ON DELETE CASCADE,
    receiver_id TEXT NOT NULL REFERENCES members(id) ON DELETE CASCADE,
    amount REAL NOT NULL CHECK (amount >= 0),
    method TEXT NOT NULL CHECK (method IN ('Cash', 'UPI', 'Bank')),
    date TEXT NOT NULL,
    purpose TEXT NOT NULL CHECK (purpose IN ('Hotel', 'Car', 'Other')),
    transaction_id TEXT DEFAULT '',
    notes TEXT DEFAULT '',
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS expenses (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    amount REAL NOT NULL CHECK (amount >= 0),
    paid_by_id TEXT NOT NULL REFERENCES members(id) ON DELETE CASCADE,
    pool TEXT NOT NULL CHECK (pool IN ('Hotel', 'Car')),
    category TEXT NOT NULL,
    date TEXT NOT NULL,
    method TEXT NOT NULL CHECK (method IN ('Cash', 'UPI', 'Bank')),
    description TEXT DEFAULT '',
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS personal_expenses (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    amount REAL NOT NULL CHECK (amount >= 0),
    category TEXT NOT NULL,
    date TEXT NOT NULL,
    method TEXT NOT NULL CHECK (method IN ('Cash', 'UPI', 'Bank')),
    notes TEXT DEFAULT '',
    created_at TEXT NOT NULL
  );
`);

try {
  db.exec("ALTER TABLE trip_config ADD COLUMN last_edited_by TEXT DEFAULT ''");
} catch {
  // Column already exists
}

runMigrations(db, DB_PATH);

export function defaultState() {
  return {
    version: 2,
    updatedAt: new Date().toISOString(),
    config: {
      tripName: 'FRIENDS TRIP EXPENSE MANAGER',
      hotelManagerId: 'm3',
      carManagerId: 'm1',
      hotelDurationDays: 3,
      hotelPerPerson: 3000,
      carDurationDays: 4,
      carPerPerson: 2000,
    },
    members: [
      { id: 'm1', name: 'Saptarsi (Me)', sortOrder: 1 },
      { id: 'm2', name: 'Ankan', sortOrder: 2 },
      { id: 'm3', name: 'Krisanu', sortOrder: 3 },
      { id: 'm4', name: 'Aman', sortOrder: 4 },
      { id: 'm5', name: 'Sagnik', sortOrder: 5 },
      { id: 'm6', name: 'Arnab', sortOrder: 6 },
      { id: 'm7', name: 'Akash', sortOrder: 7 },
    ],
    transactions: [],
    expenses: [],
    personalExpenses: [],
  };
}

function migrateFromLegacyIfNeeded() {
  const countRow = db.prepare('SELECT COUNT(*) AS cnt FROM members').get();
  if (countRow && countRow.cnt > 0) return;

  if (fs.existsSync(LEGACY_DB_PATH)) {
    try {
      const legacyDb = new DatabaseSync(LEGACY_DB_PATH, { readOnly: true });
      const row = legacyDb.prepare('SELECT state_json FROM app_state WHERE id = 1').get();
      legacyDb.close();
      if (row && row.state_json) {
        const parsed = JSON.parse(row.state_json);
        if (isValidState(parsed)) {
          saveFullState(parsed);
          return;
        }
      }
    } catch {
      // Fall back to fresh default seed
    }
  }

  saveFullState(defaultState());
}

export function isValidState(obj) {
  return Boolean(
    obj &&
      typeof obj === 'object' &&
      obj.config &&
      Array.isArray(obj.members) &&
      obj.members.length === 7 &&
      Array.isArray(obj.transactions) &&
      Array.isArray(obj.expenses),
  );
}

export function getFullState() {
  const cfg = db.prepare('SELECT * FROM trip_config WHERE id = 1').get();
  if (!cfg) {
    const initial = defaultState();
    saveFullState(initial);
    return initial;
  }

  const members = db
    .prepare('SELECT id, name, sort_order AS sortOrder FROM members ORDER BY sort_order ASC')
    .all();

  const transactions = db
    .prepare(`
      SELECT
        id,
        sender_id AS senderId,
        receiver_id AS receiverId,
        amount,
        method,
        date,
        purpose,
        transaction_id AS transactionId,
        notes,
        created_at AS createdAt
      FROM transactions
      ORDER BY date DESC, created_at DESC
    `)
    .all();

  const expenses = db
    .prepare(`
      SELECT
        id,
        name,
        amount,
        paid_by_id AS paidById,
        pool,
        category,
        date,
        method,
        description,
        created_at AS createdAt
      FROM expenses
      ORDER BY date DESC, created_at DESC
    `)
    .all();

  const personalExpenses = db
    .prepare(`
      SELECT
        id,
        name,
        amount,
        category,
        date,
        method,
        notes,
        created_at AS createdAt
      FROM personal_expenses
      ORDER BY date DESC, created_at DESC
    `)
    .all();

  return {
    version: 2,
    updatedAt: cfg.updated_at,
    lastEditedBy: cfg.last_edited_by || undefined,
    config: {
      tripName: cfg.trip_name,
      hotelManagerId: cfg.hotel_manager_id,
      carManagerId: cfg.car_manager_id,
      hotelDurationDays: cfg.hotel_duration_days,
      hotelPerPerson: cfg.hotel_per_person,
      carDurationDays: cfg.car_duration_days,
      carPerPerson: cfg.car_per_person,
    },
    members,
    transactions,
    expenses,
    personalExpenses,
  };
}

export function saveFullState(state) {
  const updatedAt = new Date().toISOString();
  const cfg = state.config;
  const personal = Array.isArray(state.personalExpenses) ? state.personalExpenses : [];

  db.exec('BEGIN IMMEDIATE');
  try {
    db.prepare(`
      INSERT INTO trip_config (
        id, trip_name, hotel_manager_id, car_manager_id,
        hotel_duration_days, hotel_per_person, car_duration_days, car_per_person,
        last_edited_by, updated_at
      ) VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        trip_name = excluded.trip_name,
        hotel_manager_id = excluded.hotel_manager_id,
        car_manager_id = excluded.car_manager_id,
        hotel_duration_days = excluded.hotel_duration_days,
        hotel_per_person = excluded.hotel_per_person,
        car_duration_days = excluded.car_duration_days,
        car_per_person = excluded.car_per_person,
        last_edited_by = excluded.last_edited_by,
        updated_at = excluded.updated_at
    `).run(
      cfg.tripName || 'FRIENDS TRIP EXPENSE MANAGER',
      cfg.hotelManagerId || 'm3',
      cfg.carManagerId || 'm1',
      Number(cfg.hotelDurationDays) || 3,
      Number(cfg.hotelPerPerson) ?? 3000,
      Number(cfg.carDurationDays) || 4,
      Number(cfg.carPerPerson) ?? 2000,
      state.lastEditedBy ?? '',
      updatedAt,
    );

    const upsertMember = db.prepare(`
      INSERT INTO members (id, name, sort_order) VALUES (?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET name = excluded.name, sort_order = excluded.sort_order
    `);
    for (const m of state.members) {
      upsertMember.run(m.id, m.name, m.sortOrder);
    }

    db.exec('DELETE FROM transactions');
    const insertTx = db.prepare(`
      INSERT INTO transactions (
        id, sender_id, receiver_id, amount, method, date, purpose, transaction_id, notes, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const t of state.transactions) {
      insertTx.run(
        t.id,
        t.senderId,
        t.receiverId,
        Number(t.amount),
        t.method,
        t.date,
        t.purpose,
        t.transactionId ?? '',
        t.notes ?? '',
        t.createdAt || updatedAt,
      );
    }

    db.exec('DELETE FROM expenses');
    const insertExp = db.prepare(`
      INSERT INTO expenses (
        id, name, amount, paid_by_id, pool, category, date, method, description, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const e of state.expenses) {
      insertExp.run(
        e.id,
        e.name,
        Number(e.amount),
        e.paidById,
        e.pool,
        e.category,
        e.date,
        e.method,
        e.description ?? '',
        e.createdAt || updatedAt,
      );
    }

    db.exec('DELETE FROM personal_expenses');
    const insertPexp = db.prepare(`
      INSERT INTO personal_expenses (
        id, name, amount, category, date, method, notes, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const p of personal) {
      insertPexp.run(
        p.id,
        p.name,
        Number(p.amount),
        p.category,
        p.date,
        p.method,
        p.notes ?? '',
        p.createdAt || updatedAt,
      );
    }

    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  return getFullState();
}

export function appendAuditEntry(actor, action, summary, details = {}) {
  try {
    db.prepare(
      `INSERT INTO audit_log (actor, action, summary, details_json, created_at)
       VALUES (?, ?, ?, ?, ?)`,
    ).run(
      actor || 'System',
      action,
      summary,
      JSON.stringify(details),
      new Date().toISOString(),
    );
  } catch {
    // Do not fail primary save if audit insert encounters an issue
  }
}

export function getAuditLog(limit = 60) {
  return db
    .prepare(
      `SELECT id, actor, action, summary, details_json AS detailsJson, created_at AS createdAt
       FROM audit_log
       ORDER BY id DESC
       LIMIT ?`,
    )
    .all(limit);
}

export function createSnapshotBackup() {
  return createDatabaseBackup(DB_PATH, 'manual', db);
}

export function getHealthStats() {
  const versionRow = db.prepare('SELECT sqlite_version() AS version').get();
  const membersCnt = db.prepare('SELECT COUNT(*) AS cnt FROM members').get().cnt;
  const txCnt = db.prepare('SELECT COUNT(*) AS cnt FROM transactions').get().cnt;
  const expCnt = db.prepare('SELECT COUNT(*) AS cnt FROM expenses').get().cnt;
  const pexpCnt = db.prepare('SELECT COUNT(*) AS cnt FROM personal_expenses').get().cnt;
  const auditCnt = db.prepare('SELECT COUNT(*) AS cnt FROM audit_log').get().cnt;

  return {
    ok: true,
    storage: 'sqlite3',
    sqliteVersion: versionRow?.version ?? '3',
    dbPath: DB_PATH,
    tables: {
      members: membersCnt,
      transactions: txCnt,
      expenses: expCnt,
      personal_expenses: pexpCnt,
      audit_log: auditCnt,
    },
  };
}

migrateFromLegacyIfNeeded();
