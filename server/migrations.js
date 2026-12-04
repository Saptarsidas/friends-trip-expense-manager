import fs from 'node:fs';
import path from 'node:path';

export const MIGRATIONS = [
  {
    version: 1,
    name: '001_add_audit_log',
    up(db) {
      db.exec(`
        CREATE TABLE IF NOT EXISTS audit_log (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          actor TEXT NOT NULL,
          action TEXT NOT NULL,
          summary TEXT NOT NULL,
          details_json TEXT DEFAULT '',
          created_at TEXT NOT NULL
        );
      `);
    },
    down(db) {
      db.exec('DROP TABLE IF EXISTS audit_log;');
    },
  },
];

export function createDatabaseBackup(dbPath, label = 'auto', dbInstance = null) {
  if (!dbPath || !fs.existsSync(dbPath)) return null;
  const backupsDir = path.join(path.dirname(dbPath), 'backups');
  fs.mkdirSync(backupsDir, { recursive: true });
  const ts = new Date().toISOString().replace(/[:.]/g, '-');
  const backupPath = path.join(backupsDir, `trip-${label}-${ts}.sqlite3`);

  if (dbInstance) {
    try {
      dbInstance.exec('PRAGMA wal_checkpoint(TRUNCATE);');
    } catch {
      // Best-effort WAL flush
    }
    const escaped = backupPath.replace(/'/g, "''");
    dbInstance.exec(`VACUUM INTO '${escaped}';`);
    return backupPath;
  }

  fs.copyFileSync(dbPath, backupPath);
  return backupPath;
}

export function runMigrations(db, dbPath) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      applied_at TEXT NOT NULL
    );
  `);

  const appliedRows = db.prepare('SELECT version FROM schema_migrations').all();
  const applied = new Set(appliedRows.map((r) => r.version));
  const pending = MIGRATIONS.filter((m) => !applied.has(m.version));

  if (pending.length === 0) return { appliedCount: 0, backupPath: null };

  const backupPath = createDatabaseBackup(dbPath, 'pre-migration', db);

  for (const mig of pending) {
    db.exec('BEGIN IMMEDIATE');
    try {
      mig.up(db);
      db.prepare(
        'INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)',
      ).run(mig.version, mig.name, new Date().toISOString());
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
  }

  return { appliedCount: pending.length, backupPath };
}

export function rollbackMigration(db, version) {
  const mig = MIGRATIONS.find((m) => m.version === version);
  if (!mig) throw new Error(`Unknown migration version: ${version}`);

  db.exec('BEGIN IMMEDIATE');
  try {
    mig.down(db);
    db.prepare('DELETE FROM schema_migrations WHERE version = ?').run(version);
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}
