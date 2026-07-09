import { HTTPException } from "hono/http-exception";

// 書込系・外部フェッチ系エンドポイントをユーザー単位で制限する。
// バインディング未設定（ローカルテスト等）の場合は素通しにする。
export async function enforceRateLimit(limiter: RateLimit | undefined, scope: string, userId: string) {
  if (!limiter) return;
  const { success } = await limiter.limit({ key: `${scope}:${userId}` });
  if (!success) {
    throw new HTTPException(429, { message: "リクエストが多すぎます。しばらく待ってから再試行してください" });
  }
}
