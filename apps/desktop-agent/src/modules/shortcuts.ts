import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import type { Shortcut } from "@phonebox/shared";
import { deleteCustomShortcut, getCustomShortcut, getCustomShortcuts, insertCustomShortcut } from "../database/db.js";
import { randomUUID } from "node:crypto";

const definitions: Record<string, { label: string; description: string; command: string; args: string[] }> = {
  "open-notepad": { label: "Notepad", description: "Open Windows Notepad", command: "notepad.exe", args: [] },
  "open-calculator": { label: "Calculator", description: "Open Windows Calculator", command: "calc.exe", args: [] },
  "open-vscode": { label: "VS Code", description: "Open Visual Studio Code", command: "code", args: [] }
};

export type AvailableApplication = { label: string; target: string };

export function collectApplicationShortcuts(roots: string[]): AvailableApplication[] {
  const found = new Map<string, AvailableApplication>();
  const visit = (directory: string) => {
    for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
      const target = path.join(directory, entry.name);
      if (entry.isDirectory()) {
        visit(target);
      } else if (entry.isFile() && path.extname(entry.name).toLowerCase() === ".lnk") {
        found.set(target.toLowerCase(), {
          label: path.basename(entry.name, path.extname(entry.name)),
          target
        });
      }
    }
  };

  for (const root of roots) {
    if (fs.existsSync(root)) visit(root);
  }

  return [...found.values()].sort((a, b) => a.label.localeCompare(b.label));
}

export function listAvailableApplications(): AvailableApplication[] {
  const roots = [
    process.env.USERPROFILE && path.join(process.env.USERPROFILE, "Desktop"),
    process.env.PUBLIC && path.join(process.env.PUBLIC, "Desktop"),
    process.env.APPDATA && path.join(process.env.APPDATA, "Microsoft", "Windows", "Start Menu", "Programs"),
    process.env.PROGRAMDATA && path.join(process.env.PROGRAMDATA, "Microsoft", "Windows", "Start Menu", "Programs")
  ].filter((root): root is string => Boolean(root));

  return collectApplicationShortcuts(roots);
}

export function listShortcuts(): Shortcut[] {
  const builtins = Object.entries(definitions).map(([id, v]) => ({ id, label: v.label, description: v.description }));
  const custom = getCustomShortcuts.all() as Array<{ id: string; kind: string; label: string; target: string }>;
  return [...builtins, ...custom.map(item => ({ id: item.id, label: item.label, description: `${item.kind}: ${item.target}` }))];
}

export function runShortcut(id: string): boolean {
  const action = definitions[id];
  if (action) {
    const child = spawn(action.command, action.args, { detached: true, stdio: "ignore", shell: false });
    child.unref();
    return true;
  }

  const custom = getCustomShortcut.get(id) as { kind: "application" | "folder" | "url"; target: string } | undefined;
  if (!custom) return false;
  if (custom.kind === "application") {
    const targetExtension = path.extname(custom.target).toLowerCase();
    if (!fs.existsSync(custom.target) || ![".exe", ".lnk"].includes(targetExtension)) return false;
    const command = targetExtension === ".lnk" ? "explorer.exe" : custom.target;
    const args = targetExtension === ".lnk" ? [custom.target] : [];
    const child = spawn(command, args, { detached: true, stdio: "ignore", shell: false });
    child.unref();
    return true;
  }
  if (custom.kind === "folder") {
    try {
      if (!fs.statSync(custom.target).isDirectory()) return false;
    } catch {
      return false;
    }
    const child = spawn("explorer.exe", [custom.target], { detached: true, stdio: "ignore", shell: false });
    child.unref();
    return true;
  }
  try {
    const url = new URL(custom.target);
    if (url.protocol !== "http:" && url.protocol !== "https:") return false;
    const child = spawn("rundll32.exe", ["url.dll,FileProtocolHandler", url.toString()], { detached: true, stdio: "ignore", shell: false });
    child.unref();
    return true;
  } catch {
    return false;
  }
}

export function getShortcutTargetError(kind: "application" | "folder" | "url", rawTarget: string): string | null {
  const target = rawTarget.trim();
  if (!target || target.length > 2048) return "Enter a target path or URL.";

  if (kind === "url") {
    try {
      const url = new URL(target);
      return url.protocol === "http:" || url.protocol === "https:" ? null : "URL shortcuts must use http:// or https://.";
    } catch {
      return "Enter a complete URL starting with http:// or https://.";
    }
  }

  if (!path.isAbsolute(target)) return "Enter an absolute Windows path, such as C:\\Users\\you\\Desktop\\App.lnk.";
  let stat: fs.Stats;
  try {
    stat = fs.statSync(target);
  } catch {
    return `The Windows agent cannot find this path: ${target}`;
  }

  if (kind === "folder") {
    return stat.isDirectory() ? null : "Folder shortcuts must point to an existing folder.";
  }
  if (!stat.isFile()) return "Application shortcuts must point to an executable or .lnk shortcut file.";
  const extension = path.extname(target).toLowerCase();
  if (extension !== ".exe" && extension !== ".lnk") {
    return "Application shortcuts must point to an existing .exe or Windows .lnk file.";
  }
  return null;
}

export function createCustomShortcut(input: { kind: "application" | "folder" | "url"; label: string; target: string }): Shortcut | null {
  const label = input.label.trim();
  const target = input.target.trim();
  if (!label || label.length > 80 || getShortcutTargetError(input.kind, target)) return null;
  const id = randomUUID();
  const now = new Date().toISOString();
  insertCustomShortcut.run(id, input.kind, label, target, now, now);
  return { id, label, description: `${input.kind}: ${target}` };
}

export function removeCustomShortcut(id: string): boolean {
  if (Object.hasOwn(definitions, id)) return false;
  return deleteCustomShortcut.run(id).changes > 0;
}
