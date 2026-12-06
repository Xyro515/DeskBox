import type { ApiErrorCode } from "@phonebox/shared";
import type { FastifyReply } from "fastify";

export function sendApiError(
  reply: FastifyReply,
  statusCode: number,
  code: ApiErrorCode,
  message: string,
) {
  return reply.code(statusCode).send({ error: { code, message } });
}
