import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import type { CodexSummary } from "@phonebox/shared";

export async function getCodexSummary(): Promise<CodexSummary> {
  const codexHome = path.join(os.homedir(), ".codex");
  const sessionsDir = path.join(codexHome, "sessions");
  try {
    const files: CodexSummary["recentSessionFiles"] = [];

    async function scan(directory: string) {
      const entries = await fs.readdir(directory, { withFileTypes: true });
      await Promise.all(entries.map(async entry => {
        const full = path.join(directory, entry.name);
        if (entry.isDirectory()) {
          await scan(full);
        } else if (entry.isFile() && (entry.name.endsWith(".jsonl") || entry.name.endsWith(".json"))) {
          const stat = await fs.stat(full);
          files.push({
            name: path.relative(sessionsDir, full).replace(/\\/g, "/"),
            modifiedAt: stat.mtime.toISOString(),
            sizeBytes: stat.size
          });
        }
      }));
    }

    await scan(sessionsDir);
    return {
      available: true,
      sessionsDirectoryFound: true,
      recentSessionFiles: files.sort((a, b) => b.modifiedAt.localeCompare(a.modifiedAt)).slice(0, 8),
      note: "File metadata only. No prompts, conversation contents, credentials or token files are read."
    };
  } catch {
    return {
      available: false,
      sessionsDirectoryFound: false,
      recentSessionFiles: [],
      note: "Codex session directory was not found or is not accessible. No credentials were inspected."
    };
  }
}
