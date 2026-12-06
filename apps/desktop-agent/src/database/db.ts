import Database from "better-sqlite3";
import os from "node:os";
import path from "node:path";

const dbPath = path.join(os.homedir(), ".phonebox-lite", "reports.db");
import fs from "node:fs";
fs.mkdirSync(path.dirname(dbPath), { recursive: true });
export const db = new Database(dbPath);
db.pragma("journal_mode = WAL");
db.exec(`
  CREATE TABLE IF NOT EXISTS reports (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    timestamp TEXT NOT NULL,
    cpu_percent REAL NOT NULL,
    memory_percent REAL NOT NULL,
    disk_percent REAL,
    uptime_seconds INTEGER
  );
`);
const reportColumns = db.prepare("PRAGMA table_info(reports)").all() as Array<{ name: string }>;
const columnNames = new Set(reportColumns.map(column => column.name));
if (!columnNames.has("disk_percent")) db.exec("ALTER TABLE reports ADD COLUMN disk_percent REAL");
if (!columnNames.has("uptime_seconds")) db.exec("ALTER TABLE reports ADD COLUMN uptime_seconds INTEGER");

db.exec(`
  CREATE TABLE IF NOT EXISTS shortcuts (
    id TEXT PRIMARY KEY,
    kind TEXT NOT NULL,
    label TEXT NOT NULL,
    target TEXT NOT NULL,
    enabled INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
`);

db.exec(`
  CREATE TABLE IF NOT EXISTS audit_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    timestamp TEXT NOT NULL,
    action TEXT NOT NULL,
    result TEXT NOT NULL,
    remote_address TEXT
  );
`);
db.exec(`
  CREATE TABLE IF NOT EXISTS pairing_codes (
    code_hash TEXT PRIMARY KEY,
    expires_at INTEGER NOT NULL,
    consumed_at INTEGER
  );
`);
const pairingCodeColumns = db.prepare("PRAGMA table_info(pairing_codes)").all() as Array<{ name: string }>;
if (!pairingCodeColumns.some(column => column.name === "consumed_at")) {
  db.exec("ALTER TABLE pairing_codes ADD COLUMN consumed_at INTEGER");
}
db.exec(`
  CREATE TABLE IF NOT EXISTS paired_tokens (
    token_hash TEXT PRIMARY KEY,
    created_at INTEGER NOT NULL
  );
`);
export const insertReport = db.prepare(
  "INSERT INTO reports (timestamp, cpu_percent, memory_percent, disk_percent, uptime_seconds) VALUES (?, ?, ?, ?, ?)"
);
export const getReports = db.prepare(
  "SELECT id, timestamp, cpu_percent AS cpuPercent, memory_percent AS memoryPercent, disk_percent AS diskPercent, uptime_seconds AS uptimeSeconds FROM reports ORDER BY id DESC LIMIT 1000"
);

export const insertCustomShortcut = db.prepare(
  "INSERT INTO shortcuts (id, kind, label, target, enabled, created_at, updated_at) VALUES (?, ?, ?, ?, 1, ?, ?)"
);
export const getCustomShortcuts = db.prepare(
  "SELECT id, kind, label, target, enabled, created_at AS createdAt, updated_at AS updatedAt FROM shortcuts WHERE enabled = 1 ORDER BY created_at ASC"
);
export const getCustomShortcut = db.prepare(
  "SELECT id, kind, label, target FROM shortcuts WHERE id = ? AND enabled = 1"
);
export const deleteCustomShortcut = db.prepare("DELETE FROM shortcuts WHERE id = ?");
export const insertAudit = db.prepare(
  "INSERT INTO audit_log (timestamp, action, result, remote_address) VALUES (?, ?, ?, ?)"
);
export const getAudit = db.prepare(
  "SELECT id, timestamp, action, result, remote_address AS remoteAddress FROM audit_log ORDER BY id DESC LIMIT 100"
);
export const insertPairingCode = db.prepare(
  "INSERT INTO pairing_codes (code_hash, expires_at) VALUES (?, ?)"
);
export const deleteExpiredPairingCodes = db.prepare(
  "DELETE FROM pairing_codes WHERE expires_at <= ?"
);
export const consumePairingCode = db.prepare(
  "UPDATE pairing_codes SET consumed_at = ? WHERE code_hash = ? AND expires_at > ? AND consumed_at IS NULL"
);
export const isPairingCodeConsumed = db.prepare(
  "SELECT 1 AS paired FROM pairing_codes WHERE code_hash = ? AND consumed_at IS NOT NULL"
);
export const insertPairedToken = db.prepare(
  "INSERT INTO paired_tokens (token_hash, created_at) VALUES (?, ?)"
);
export const findPairedToken = db.prepare(
  "SELECT 1 AS paired FROM paired_tokens WHERE token_hash = ?"
);
