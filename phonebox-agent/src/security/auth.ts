import { timingSafeEqual } from "node:crypto";
import type { FastifyRequest, FastifyReply } from "fastify";

export async function requireToken(
  request: FastifyRequest,
  reply: FastifyReply,
  expectedToken: string,
) {
  const header = request.headers.authorization ?? "";
  const supplied = header.startsWith("Bearer ") ? header.slice(7) : "";
  if (!validateToken(supplied, expectedToken)) {
    return reply.code(401).send({
      error: { code: "unauthorized", message: "Authentication required" },
    });
  }
}

export function validateToken(supplied: string, expected: string): boolean {
  const a = Buffer.from(supplied);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}
