import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import Fastify, { type FastifyInstance } from "fastify";
import websocket from "@fastify/websocket";
import WebSocket from "ws";
import type { MetricSnapshot, ServerLiveEvent } from "@phonebox/shared";
import { LiveHub } from "./hub.js";
import { registerLiveRoutes } from "./routes.js";

const token = "expected-token-that-is-at-least-24-characters";
const openApps: FastifyInstance[] = [];

afterEach(async () => {
  await Promise.all(openApps.splice(0).map((app) => app.close()));
});

async function startServer(authTimeoutMs = 100): Promise<{
  url: string;
  hub: LiveHub;
}> {
  const app = Fastify();
  openApps.push(app);
  await app.register(websocket);
  const hub = new LiveHub();
  registerLiveRoutes(app, hub, { expectedToken: token, authTimeoutMs });
  await app.listen({ host: "127.0.0.1", port: 0 });
  const address = app.server.address();
  assert.ok(address && typeof address === "object");
  return { url: `ws://127.0.0.1:${address.port}/api/v1/live`, hub };
}

function connect(url: string): Promise<WebSocket> {
  return new Promise((resolve, reject) => {
    const socket = new WebSocket(url);
    socket.once("open", () => resolve(socket));
    socket.once("error", reject);
  });
}

function nextMessage(socket: WebSocket): Promise<ServerLiveEvent> {
  return new Promise((resolve, reject) => {
    socket.once("message", (data) => {
      try {
        resolve(JSON.parse(data.toString()) as ServerLiveEvent);
      } catch (error) {
        reject(error);
      }
    });
  });
}

function closed(socket: WebSocket): Promise<number> {
  return new Promise((resolve) => {
    socket.once("close", (code) => resolve(code));
  });
}

async function expectRejected(authToken: string): Promise<void> {
  const { url } = await startServer();
  const socket = await connect(url);
  const close = closed(socket);
  socket.send(
    JSON.stringify({ contractVersion: 1, type: "auth", token: authToken }),
  );
  assert.equal(await close, 1008);
}

describe("live authentication", () => {
  it("websocket_rejects_wrong_length_token", async () => {
    await expectRejected("short");
  });

  it("websocket_rejects_wrong_value_token", async () => {
    await expectRejected("x".repeat(token.length));
  });

  it("websocket_times_out_without_auth", async () => {
    const { url } = await startServer(25);
    const socket = await connect(url);

    assert.equal(await closed(socket), 1008);
  });

  it("authenticated_client_receives_metric_event", async () => {
    const { url, hub } = await startServer();
    const socket = await connect(url);
    const readyMessage = nextMessage(socket);
    socket.send(JSON.stringify({ contractVersion: 1, type: "auth", token }));
    const ready = await readyMessage;
    assert.equal(ready.type, "ready");
    assert.equal(ready.contractVersion, 1);

    const metric: MetricSnapshot = {
      contractVersion: 1,
      timestamp: "2026-12-06T12:00:00.000Z",
      cpuPercent: 10,
      memoryPercent: 40,
      memoryUsedBytes: 8_000,
      memoryTotalBytes: 16_000,
      systemDiskPercent: 70,
      uptimeSeconds: 100,
    };
    const message = nextMessage(socket);
    hub.broadcast({ contractVersion: 1, type: "metric", data: metric });

    assert.deepEqual(await message, {
      contractVersion: 1,
      type: "metric",
      data: metric,
    });
    socket.close();
  });
});
