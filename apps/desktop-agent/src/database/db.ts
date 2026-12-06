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
    memory_percent REAL NOT NULL
  );
`);
export const insertReport = db.prepare(
  "INSERT INTO reports (timestamp, cpu_percent, memory_percent) VALUES (?, ?, ?)"
);
export const getReports = db.prepare(
  "SELECT id, timestamp, cpu_percent AS cpuPercent, memory_percent AS memoryPercent FROM reports ORDER BY id DESC LIMIT 100"
);
