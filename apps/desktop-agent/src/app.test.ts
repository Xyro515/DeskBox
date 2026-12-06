import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import { createPairingCode } from "./modules/pairing.js";

delete process.env.PHONEBOX_TOKEN;

describe("desktop agent", () => {
  let app: FastifyInstance;

  beforeAll(async () => {
    const { buildApp } = await import("./server.js");
    app = await buildApp();
  });

  afterAll(async () => {
    await app.close();
  });

  it("health_route_is_available_without_auth", async () => {
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/health"
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({
      ok: true,
      name: "DeskBox Agent"
    });
  });

  it("allows the live route to authenticate through its WebSocket message", async () => {
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/live"
    });

    expect(response.statusCode).not.toBe(401);
  });

  it("requires authentication for the Wi-Fi speed test", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/speed-test"
    });

    expect(response.statusCode).toBe(401);
  });

  it("exchanges a valid pairing code once without a bearer token", async () => {
    const { code } = createPairingCode();
    const before = await app.inject({
      method: "POST",
      url: "/api/v1/pairing/status",
      payload: { code }
    });
    const first = await app.inject({
      method: "POST",
      url: "/api/v1/pairing/exchange",
      payload: { code }
    });
    const second = await app.inject({
      method: "POST",
      url: "/api/v1/pairing/exchange",
      payload: { code }
    });
    const after = await app.inject({
      method: "POST",
      url: "/api/v1/pairing/status",
      payload: { code }
    });

    expect(before.statusCode).toBe(200);
    expect(before.json()).toEqual({ paired: false });
    expect(first.statusCode).toBe(200);
    const token = first.json().token as string;
    expect(token).toMatch(/^[a-f0-9]{64}$/);
    expect(after.statusCode).toBe(200);
    expect(after.json()).toEqual({ paired: true });
    const authenticated = await app.inject({
      method: "GET",
      url: "/api/v1/audit",
      headers: { authorization: `Bearer ${token}` }
    });
    expect(second.statusCode).toBe(400);
    expect(authenticated.statusCode).toBe(200);
  });
});
