import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import type { FastifyInstance } from "fastify";

process.env.PHONEBOX_TOKEN = "test-token-that-is-at-least-24-characters";

const { buildApp } = await import("./app.js");

describe("buildApp", () => {
  let app: FastifyInstance | undefined;

  afterEach(async () => {
    await app?.close();
    app = undefined;
  });

  it("health_route_is_available_without_auth", async () => {
    app = await buildApp();

    const response = await app.inject({
      method: "GET",
      url: "/api/v1/health",
    });

    assert.equal(response.statusCode, 200);
    assert.deepEqual(response.json(), {
      ok: true,
      name: "PhoneBox Lite Agent",
    });
  });
});
