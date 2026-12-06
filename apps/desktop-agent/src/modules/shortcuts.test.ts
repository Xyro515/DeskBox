import { randomUUID } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { deleteCustomShortcut, insertCustomShortcut } from "../database/db.js";
import { collectApplicationShortcuts, getShortcutTargetError, runShortcut } from "./shortcuts.js";

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "phonebox-shortcuts-"));
const linkPath = path.join(tempDir, "Desktop App.lnk");
fs.writeFileSync(linkPath, "test shortcut");

afterAll(() => {
  fs.rmSync(tempDir, { recursive: true, force: true });
});

describe("shortcut target validation", () => {
  it("accepts an existing Windows shortcut file", () => {
    expect(getShortcutTargetError("application", linkPath)).toBeNull();
  });

  it("rejects a missing application path with a useful message", () => {
    const error = getShortcutTargetError("application", path.join(tempDir, "missing.exe"));
    expect(error).toMatch(/cannot find this path/i);
  });

  it("requires folder shortcuts to target a directory", () => {
    expect(getShortcutTargetError("folder", tempDir)).toBeNull();
    expect(getShortcutTargetError("folder", linkPath)).toMatch(/existing folder/i);
  });

  it("accepts only complete HTTP(S) URLs", () => {
    expect(getShortcutTargetError("url", "https://example.com")).toBeNull();
    expect(getShortcutTargetError("url", "example.com")).toMatch(/complete URL/i);
  });

  it("finds application links recursively and ignores other files", () => {
    const nestedDir = path.join(tempDir, "Riot Games");
    fs.mkdirSync(nestedDir);
    const valorantLink = path.join(nestedDir, "VALORANT.lnk");
    fs.writeFileSync(valorantLink, "test shortcut");
    fs.writeFileSync(path.join(tempDir, "readme.txt"), "not an app shortcut");

    expect(collectApplicationShortcuts([tempDir])).toEqual([
      { label: "Desktop App", target: linkPath },
      { label: "VALORANT", target: valorantLink }
    ]);
  });

  it("looks up custom shortcuts by ID before launching", () => {
    const id = randomUUID();
    const now = new Date().toISOString();
    insertCustomShortcut.run(id, "application", "Missing app", path.join(tempDir, "missing.exe"), now, now);
    try {
      expect(runShortcut(id)).toBe(false);
    } finally {
      deleteCustomShortcut.run(id);
    }
  });
});
