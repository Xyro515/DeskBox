import { buildApp } from "./server.js";

const app = await buildApp();

async function shutdown(signal: NodeJS.Signals) {
  app.log.info({ signal }, "Shutting down");
  await app.close();
  process.exit(0);
}

process.once("SIGINT", () => void shutdown("SIGINT"));
process.once("SIGTERM", () => void shutdown("SIGTERM"));

await app.listen({ host: process.env.PHONEBOX_HOST ?? "127.0.0.1", port: Number(process.env.PHONEBOX_PORT ?? 8787) });
