import { timingSafeEqual } from "node:crypto";
import type { FastifyRequest, FastifyReply } from "fastify";
import { config } from "../config.js";
import { isPairedTokenValid } from "../modules/pairing.js";

export function isValidToken(supplied: unknown): supplied is string {
  if (typeof supplied !== "string") return false;
  const expected = config.token;
  const a = Buffer.from(supplied);
  const b = Buffer.from(expected ?? "");
  const validLegacyToken = b.length > 0 && a.length === b.length && timingSafeEqual(a, b);
  return validLegacyToken || isPairedTokenValid(supplied);
}

export async function requireToken(request: FastifyRequest, reply: FastifyReply) {
  const header = request.headers.authorization ?? "";
  const supplied = header.startsWith("Bearer ") ? header.slice(7) : "";
  if (!isValidToken(supplied)) return reply.code(401).send({ error: "unauthorized" });
}
