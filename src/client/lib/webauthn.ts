import { WebAuthnError } from "@simplewebauthn/browser";
import { ApiError } from "@/api/client";

/** パスキー操作やAPIの失敗を、画面に出す短いメッセージにする。キャンセルは null。 */
export function passkeyErrorMessage(error: unknown): string | null {
  if (error instanceof ApiError) return error.message;
  if (error instanceof WebAuthnError) {
    if (error.code === "ERROR_CEREMONY_ABORTED") return null;
    if (error.code === "ERROR_AUTHENTICATOR_PREVIOUSLY_REGISTERED") return "このパスキーはすでに登録されています";
  }
  if (error instanceof Error && error.name === "NotAllowedError") return null;
  return "パスキーの操作に失敗しました。もう一度お試しください";
}
