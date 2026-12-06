import assert from "node:assert/strict";
import { describe, it } from "node:test";
import Fastify from "fastify";
import { requireToken, validateToken } from "./auth.js";

const expectedToken = "expected-token-that-is-at-least-24-characters";

async function protectedApp() {
  const app = Fastify();
  app.addHook("preHandler", (request, reply) =>
    requireToken(request, reply, expectedToken),
  );
  app.get("/private", async () => ({ ok: true }));
  return app;
}

describe("REST authentication", () => {
  it("rest_rejects_wrong_length_token", async () => {
    const app = await protectedApp();

    const response = await app.inject({
      method: "GET",
      url: "/private",
      headers: { authorization: "Bearer short" },
    });

    assert.equal(validateToken("short", expectedToken), false);
    assert.equal(response.statusCode, 401);
    assert.deepEqual(response.json(), {
      error: { code: "unauthorized", message: "Authentication required" },
    });
    await app.close();
  });

  it("rest_rejects_wrong_value_token", async () => {
    const app = await protectedApp();
    const wrongToken = "x".repeat(expectedToken.length);

    const response = await app.inject({
      method: "GET",
      url: "/private",
      headers: { authorization: `Bearer ${wrongToken}` },
    });

    assert.equal(validateToken(wrongToken, expectedToken), false);
    assert.equal(response.statusCode, 401);
    assert.equal(response.json().error.code, "unauthorized");
    await app.close();
  });
});
