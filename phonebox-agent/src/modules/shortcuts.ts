import { spawn } from "node:child_process";
import type { Shortcut } from "@phonebox/shared";

const definitions: Record<
  string,
  { label: string; description: string; command: string; args: string[] }
> = {
  "open-notepad": {
    label: "Notepad",
    description: "Open Windows Notepad",
    command: "notepad.exe",
    args: [],
  },
  "open-calculator": {
    label: "Calculator",
    description: "Open Windows Calculator",
    command: "calc.exe",
    args: [],
  },
  "open-vscode": {
    label: "VS Code",
    description: "Open Visual Studio Code",
    command: "code",
    args: [],
  },
};

export function listShortcuts(): Shortcut[] {
  return Object.entries(definitions).map(([id, v]) => ({
    id,
    label: v.label,
    description: v.description,
  }));
}

export function runShortcut(id: string): boolean {
  const action = definitions[id];
  if (!action) return false;
  // No shell, no user-provided command or arguments.
  const child = spawn(action.command, action.args, {
    detached: true,
    stdio: "ignore",
    shell: false,
  });
  child.unref();
  return true;
}
