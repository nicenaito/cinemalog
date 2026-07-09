import { HTTPException } from "hono/http-exception";
import type { z, ZodTypeAny } from "zod";

export async function parseJson<S extends ZodTypeAny>(request: Request, schema: S): Promise<z.output<S>> {
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    const issues = parsed.error.issues.map((issue) => issue.message).filter(Boolean);
    throw new HTTPException(400, { message: issues.join(", ") || "Invalid request" });
  }
  return parsed.data;
}

export function parseQuery<S extends ZodTypeAny>(query: Record<string, string | undefined>, schema: S): z.output<S> {
  const parsed = schema.safeParse(query);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`);
    throw new HTTPException(400, { message: issues.join(", ") || "Invalid query" });
  }
  return parsed.data;
}

export function jsonError(error: unknown, method?: string, path?: string) {
  if (error instanceof HTTPException) {
    return { status: error.status, body: { error: error.message } };
  }
  // webhook URL等の機密を含み得るため、エラー本文はメッセージのみ構造化ログへ
  console.error(JSON.stringify({ level: "error", method, path, error: error instanceof Error ? error.message : String(error) }));
  return { status: 500, body: { error: "Internal server error" } };
}
