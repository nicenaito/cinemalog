import { DrizzleQueryError } from "drizzle-orm/errors";
import type { Context } from "hono";
import { HTTPException } from "hono/http-exception";
import type { ContentfulStatusCode } from "hono/utils/http-status";
import type { z } from "zod";

export function describeError(error: unknown): string {
  if (!(error instanceof DrizzleQueryError)) return String(error);

  const { cause } = error;
  return cause instanceof Error ? `DrizzleQueryError: ${cause.message}` : "DrizzleQueryError";
}

/** `{ error, code }` 形式のエラーレスポンスを投げる。app.onError が JSON に変換する。 */
export class ApiError extends HTTPException {
  readonly code: string;

  constructor(status: ContentfulStatusCode, message: string, code: string) {
    super(status, { message });
    this.code = code;
  }
}

export const badRequest = (message: string, code = "invalid_request") => new ApiError(400, message, code);
export const notFound = (message = "見つかりませんでした", code = "not_found") => new ApiError(404, message, code);
export const forbidden = (message = "この操作は許可されていません", code = "forbidden") => new ApiError(403, message, code);

function firstIssueMessage(error: z.ZodError): string {
  return error.issues[0]?.message || "入力内容が正しくありません";
}

export async function parseJson<S extends z.ZodType>(c: Context, schema: S): Promise<z.output<S>> {
  const body = await c.req.json().catch(() => undefined);
  const parsed = schema.safeParse(body);
  if (!parsed.success) throw badRequest(firstIssueMessage(parsed.error));
  return parsed.data;
}

export function parseWith<S extends z.ZodType>(schema: S, value: unknown): z.output<S> {
  const parsed = schema.safeParse(value);
  if (!parsed.success) throw badRequest(firstIssueMessage(parsed.error));
  return parsed.data;
}
