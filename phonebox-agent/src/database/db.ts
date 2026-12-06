import os from "node:os";
import path from "node:path";
import { ReportRepository } from "../reports/repository.js";
import { openDatabase } from "./open.js";

const databasePath = path.join(os.homedir(), ".phonebox-lite", "reports.db");

export const db = openDatabase(databasePath);
export const reportRepository = new ReportRepository(db);
