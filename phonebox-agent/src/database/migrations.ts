import type Database from "better-sqlite3";

type Migration = {
  version: number;
  sql: string;
};

const migrations: Migration[] = [
  {
    version: 1,
    sql: `
      CREATE TABLE IF NOT EXISTS metric_minutes (
        timestamp TEXT PRIMARY KEY,
        cpu_min REAL NOT NULL,
        cpu_average REAL NOT NULL,
        cpu_max REAL NOT NULL,
        memory_min REAL NOT NULL,
        memory_average REAL NOT NULL,
        memory_max REAL NOT NULL,
        system_disk_percent REAL NOT NULL,
        uptime_seconds REAL NOT NULL,
        sample_count INTEGER NOT NULL CHECK (sample_count > 0)
      );

      CREATE TABLE IF NOT EXISTS shortcuts (
        id TEXT PRIMARY KEY,
        kind TEXT NOT NULL CHECK (kind IN ('application', 'folder', 'url')),
        label TEXT NOT NULL,
        target TEXT NOT NULL,
        enabled INTEGER NOT NULL DEFAULT 1 CHECK (enabled IN (0, 1)),
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS shortcut_execution_log (
        id TEXT PRIMARY KEY,
        shortcut_id TEXT NOT NULL,
        status TEXT NOT NULL CHECK (status IN ('success', 'failed')),
        code TEXT,
        message TEXT NOT NULL,
        timestamp TEXT NOT NULL,
        FOREIGN KEY (shortcut_id) REFERENCES shortcuts(id) ON DELETE CASCADE
      );
    `,
  },
  {
    version: 2,
    sql: `
      CREATE TABLE IF NOT EXISTS app_settings (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      );

      INSERT OR IGNORE INTO app_settings (key, value)
      VALUES ('report_retention_days', '30');
    `,
  },
];

export function runMigrations(database: Database.Database): void {
  database.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version INTEGER PRIMARY KEY,
      applied_at TEXT NOT NULL
    );
  `);

  const applied = database.prepare(
    "SELECT 1 FROM schema_migrations WHERE version = ?",
  );
  const record = database.prepare(
    "INSERT INTO schema_migrations (version, applied_at) VALUES (?, ?)",
  );
  const applyMigration = database.transaction((migration: Migration) => {
    database.exec(migration.sql);
    record.run(migration.version, new Date().toISOString());
  });

  for (const migration of migrations) {
    if (!applied.get(migration.version)) applyMigration(migration);
  }
}
