import { createHash, randomBytes } from "node:crypto";
import {
  consumePairingCode as consumePairingCodeRow,
  deleteExpiredPairingCodes,
  db,
  findPairedToken,
  isPairingCodeConsumed,
  insertPairedToken,
  insertPairingCode
} from "../database/db.js";

export const pairingCodeTtlMs = 2 * 60 * 1000;

function hashSecret(secret: string) {
  return createHash("sha256").update(secret).digest("hex");
}

export function createPairingCode(now = Date.now()) {
  const code = randomBytes(16).toString("hex");
  deleteExpiredPairingCodes.run(now);
  insertPairingCode.run(hashSecret(code), now + pairingCodeTtlMs);
  return { code, expiresAt: now + pairingCodeTtlMs };
}

const redeemAndIssueToken = db.transaction((code: string, now: number) => {
  if (consumePairingCodeRow.run(now, hashSecret(code), now).changes !== 1) return null;
  const token = randomBytes(32).toString("hex");
  insertPairedToken.run(hashSecret(token), now);
  return token;
});

export function redeemPairingCode(code: unknown, now = Date.now()): string | null {
  if (typeof code !== "string" || !/^[a-f0-9]{32}$/i.test(code)) return null;
  return redeemAndIssueToken(code, now);
}

export function isPairingCodeRedeemed(code: unknown) {
  if (typeof code !== "string" || !/^[a-f0-9]{32}$/i.test(code)) return false;
  return isPairingCodeConsumed.get(hashSecret(code)) !== undefined;
}

export function isPairedTokenValid(token: string) {
  if (!/^[a-f0-9]{64}$/.test(token)) return false;
  return findPairedToken.get(hashSecret(token)) !== undefined;
}
