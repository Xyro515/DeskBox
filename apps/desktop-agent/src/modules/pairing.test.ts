import { describe, expect, it } from "vitest";
import { createPairingCode, isPairedTokenValid, pairingCodeTtlMs, redeemPairingCode } from "./pairing.js";

describe("one-time pairing codes", () => {
  it("issues a persistent per-device token and can only be redeemed once", () => {
    const { code } = createPairingCode();
    const token = redeemPairingCode(code);

    expect(token).toMatch(/^[a-f0-9]{64}$/);
    if (token === null) throw new Error("Expected a token from a valid pairing code.");
    expect(isPairedTokenValid(token)).toBe(true);
    expect(redeemPairingCode(code)).toBeNull();
  });

  it("rejects expired and malformed codes", () => {
    const now = Date.now();
    const { code } = createPairingCode(now - pairingCodeTtlMs);

    expect(redeemPairingCode(code, now)).toBeNull();
    expect(redeemPairingCode("not-a-pairing-code", now)).toBeNull();
  });
});
