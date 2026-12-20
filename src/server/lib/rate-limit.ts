import { ApiError } from "./http";

/** レート制限を超えていれば 429 を投げる。バインディングが無い環境では素通しする。 */
export async function enforceRateLimit(limiter: RateLimit | undefined, key: string): Promise<void> {
  if (!limiter) return;
  const { success } = await limiter.limit({ key });
  if (!success) throw new ApiError(429, "リクエストが多すぎます。しばらく待ってからやり直してください", "rate_limited");
}

export function clientIp(request: Request): string {
  return request.headers.get("cf-connecting-ip") ?? "unknown";
}
