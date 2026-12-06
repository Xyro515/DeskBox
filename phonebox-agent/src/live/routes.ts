import { ClientLiveEventSchema } from "@phonebox/shared";
import type { FastifyInstance } from "fastify";
import type WebSocket from "ws";
import { validateToken } from "../security/auth.js";
import type { LiveHub } from "./hub.js";

export function registerLiveRoutes(
  app: FastifyInstance,
  hub: LiveHub,
  options: { expectedToken: string; authTimeoutMs?: number },
): void {
  app.get("/api/v1/live", { websocket: true }, (socket) => {
    const client = socket as WebSocket;
    let authenticated = false;
    const timer = setTimeout(
      () => client.close(1008, "auth required"),
      options.authTimeoutMs ?? 3_000,
    );

    client.on("message", (raw) => {
      if (authenticated) return;
      let parsed: ReturnType<typeof ClientLiveEventSchema.safeParse>;
      try {
        parsed = ClientLiveEventSchema.safeParse(JSON.parse(raw.toString()));
      } catch {
        client.close(1008, "invalid message");
        return;
      }
      if (
        !parsed.success ||
        !validateToken(parsed.data.token, options.expectedToken)
      ) {
        client.close(1008, "unauthorized");
        return;
      }

      authenticated = true;
      clearTimeout(timer);
      hub.add(client);
      client.send(
        JSON.stringify({
          contractVersion: 1,
          type: "ready",
          timestamp: new Date().toISOString(),
        }),
      );
    });

    client.on("close", () => {
      clearTimeout(timer);
      hub.remove(client);
    });
  });
}
