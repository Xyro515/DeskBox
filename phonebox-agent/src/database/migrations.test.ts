import assert from "node:assert/strict";
import { describe, it } from "node:test";
import Database from "better-sqlite3";
import { runMigrations } from "./migrations.js";

describe("database migrations", () => {
  it("migrations_are_idempotent", () => {
    const database = new Database(":memory:");

    runMigrations(database);
    runMigrations(database);

    const tables = database
      .prepare(
        "SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name",
      )
      .all() as Array<{ name: string }>;
    const versions = database
      .prepare("SELECT version FROM schema_migrations ORDER BY version")
      .all() as Array<{ version: number }>;

    assert.deepEqual(
      tables.map(({ name }) => name),
      [
        "app_settings",
        "metric_minutes",
        "schema_migrations",
        "shortcut_execution_log",
        "shortcuts",
      ],
    );
    assert.deepEqual(versions, [{ version: 1 }, { version: 2 }]);

    database.close();
  });

  it("adopts_compatible_legacy_shortcuts_table", () => {
    const database = new Database(":memory:");
    database.exec(`
      CREATE TABLE shortcuts (
        id TEXT PRIMARY KEY,
        kind TEXT NOT NULL,
        label TEXT NOT NULL,
        target TEXT NOT NULL,
        enabled INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
    `);

    assert.doesNotThrow(() => runMigrations(database));
    assert.deepEqual(
      database.prepare("SELECT version FROM schema_migrations").all(),
      [{ version: 1 }, { version: 2 }],
    );

    database.close();
  });

  it("creates_default_report_retention_setting", () => {
    const database = new Database(":memory:");

    runMigrations(database);

    assert.deepEqual(
      database
        .prepare("SELECT value FROM app_settings WHERE key = ?")
        .get("report_retention_days"),
      { value: "30" },
    );
    database.close();
  });
});
