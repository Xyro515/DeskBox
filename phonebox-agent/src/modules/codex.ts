import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import type { CodexSummary } from "@phonebox/shared";

export async function getCodexSummary(): Promise<CodexSummary> {
  const codexHome = path.join(os.homedir(), ".codex");
  const sessionsDir = path.join(codexHome, "sessions");
  try {
    const entries = await fs.readdir(sessionsDir, { withFileTypes: true });
    const files = await Promise.all(
      entries
        .filter(
          (e) =>
            e.isFile() &&
            (e.name.endsWith(".jsonl") || e.name.endsWith(".json")),
        )
        .map(async (e) => {
          const full = path.join(sessionsDir, e.name);
          const stat = await fs.stat(full);
          return {
            name: e.name,
            modifiedAt: stat.mtime.toISOString(),
            sizeBytes: stat.size,
          };
        }),
    );
    return {
      available: true,
      sessionsDirectoryFound: true,
      recentSessionFiles: files
        .sort((a, b) => b.modifiedAt.localeCompare(a.modifiedAt))
        .slice(0, 8),
      note: "File metadata only. No prompts, conversation contents, credentials or token files are read.",
    };
  } catch {
    return {
      available: false,
      sessionsDirectoryFound: false,
      recentSessionFiles: [],
      note: "Codex session directory was not found or is not accessible. No credentials were inspected.",
    };
  }
}
