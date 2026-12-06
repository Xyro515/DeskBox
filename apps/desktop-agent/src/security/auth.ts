import { timingSafeEqual } from "node:crypto";
import type { FastifyRequest, FastifyReply } from "fastify";
import { config } from "../config.js";

export async function requireToken(request: FastifyRequest, reply: FastifyReply) {
  const header = request.headers.authorization ?? "";
  const supplied = header.startsWith("Bearer ") ? header.slice(7) : "";
  const a = Buffer.from(supplied);
  const b = Buffer.from(config.token);
  const valid = a.length === b.length && timingSafeEqual(a, b);
  if (!valid) return reply.code(401).send({ error: "unauthorized" });
}
