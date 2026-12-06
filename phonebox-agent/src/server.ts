import { buildApp } from "./app.js";
import { config } from "./config.js";

const app = await buildApp({ logger: true });

const shutdown = async () => {
  await app.close();
  process.exit(0);
};

process.once("SIGINT", shutdown);
process.once("SIGTERM", shutdown);

await app.listen({ host: config.host, port: config.port });
