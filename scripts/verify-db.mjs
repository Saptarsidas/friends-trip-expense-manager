import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { DB_PATH, getFullState } from '../server/db.js';
import { createDatabaseBackup, rollbackMigration, runMigrations } from '../server/migrations.js';

const TABLES = [
  'trip_config',
  'members',
  'transactions',
  'expenses',
  'personal_expenses',
];

function snapshotStats(db) {
  const counts = {};
  for (const t of TABLES) {
    counts[t] = db.prepare(`SELECT COUNT(*) AS c FROM ${t}`).get().c;
  }
  const cfg = db
    .prepare('SELECT hotel_per_person, car_per_person FROM trip_config WHERE id = 1')
    .get();
  const txSum = db
    .prepare('SELECT COALESCE(SUM(amount), 0) AS total FROM transactions')
    .get().total;
  const expSum = db
    .prepare('SELECT COALESCE(SUM(amount), 0) AS total FROM expenses')
    .get().total;
  const pexpSum = db
    .prepare('SELECT COALESCE(SUM(amount), 0) AS total FROM personal_expenses')
    .get().total;

  return {
    counts,
    hotelPerPerson: cfg?.hotel_per_person ?? 0,
    carPerPerson: cfg?.car_per_person ?? 0,
    txSum,
    expSum,
    pexpSum,
  };
}

// 1. Read live DB stats before verification
const liveDb = new DatabaseSync(DB_PATH);
const beforeLive = snapshotStats(liveDb);
const backupCopyPath = createDatabaseBackup(DB_PATH, 'verify', liveDb);
assert.ok(backupCopyPath && fs.existsSync(backupCopyPath), 'Backup file must be created');

// 2. Verify reversible migration (down -> up) on the isolated backup copy
const copyDb = new DatabaseSync(backupCopyPath);
const beforeCopy = snapshotStats(copyDb);

runMigrations(copyDb, null);
rollbackMigration(copyDb, 1);
const afterRollback = snapshotStats(copyDb);
assert.deepEqual(afterRollback, beforeCopy, 'Rollback must leave all 5 tables and totals unchanged');

runMigrations(copyDb, null);
const afterReapply = snapshotStats(copyDb);
assert.deepEqual(afterReapply, beforeCopy, 'Re-applying migration must leave all 5 tables and totals unchanged');
copyDb.close();

// Clean up temporary verification copy + any WAL sidecars
for (const suffix of ['', '-wal', '-shm']) {
  const f = `${backupCopyPath}${suffix}`;
  if (fs.existsSync(f)) fs.unlinkSync(f);
}

// 3. Re-verify live DB stats & formula invariants
const afterLive = snapshotStats(liveDb);
assert.deepEqual(afterLive, beforeLive, 'Live DB row counts and totals must be unchanged');
assert.equal(afterLive.counts.members, 7, 'Must keep all 7 members');
assert.equal(afterLive.hotelPerPerson, 3000, 'Hotel per person must remain ₹3,000');
assert.equal(afterLive.carPerPerson, 2000, 'Car per person must remain ₹2,000');

const fullState = getFullState();
assert.equal(fullState.members.length, 7);

const auditExists = liveDb
  .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='audit_log'")
  .get();
assert.ok(auditExists, 'audit_log table must exist');
liveDb.close();

console.log(
  JSON.stringify(
    {
      verified: true,
      dbPath: path.basename(DB_PATH),
      counts: afterLive.counts,
      totals: {
        hotelBudget: afterLive.hotelPerPerson * afterLive.counts.members,
        carBudget: afterLive.carPerPerson * afterLive.counts.members,
        totalTripBudget:
          (afterLive.hotelPerPerson + afterLive.carPerPerson) * afterLive.counts.members,
        transactionsSum: afterLive.txSum,
        expensesSum: afterLive.expSum,
        personalExpensesSum: afterLive.pexpSum,
      },
    },
    null,
    2,
  ),
);
