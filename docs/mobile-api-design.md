# シネハコ（Cinehako）モバイルアプリ向けサーバー API v1 設計書

最終更新: 2026-12-30  
ステータス: 設計書（確定: architect 設計判断の清書・外部仕様原文確認・残論点決定済み）  
設計判断元: `.agent-input/mobile-api-architect.md`（Sonnet / architect、2026-12-21）

本書は、Sonnet（`architect`）が決定したモバイルアプリ向けサーバー API v1 の設計判断を、実装者（Codex）がそのまま実装できる粒度でまとめた設計書である。外部仕様について公式原文で確認した事項は該当箇所に根拠 URL と確認結果を記載し、原文確認・現行コード照合・実装中に追加決定した 6 点は本文へ反映のうえ第 12 節「決定事項（2026-12-21 architect）」に記録している。また、2026-12-26 に追加決定された書き込みレート制限の拡大、退会 API（`DELETE /api/me`・`DELETE /api/v1/me`）、期限切れ Web セッションの掃除を本文へ反映のうえ第 13 節「2026-12-26 追加決定」に記録している。

---

## 1. 概要と決定事項

### 1.1 目的と位置づけ

シネハコ（Cinehako）のネイティブモバイルアプリ（iOS: Swift、Android: Kotlin）から利用するバージョン付き JSON API（`/api/v1/*`）およびネイティブパスキー連携用の well-known エンドポイント（`/.well-known/*`）を提供する。  
既存の Cloudflare Workers / Hono / D1 + Drizzle / SimpleWebAuthn 構成のまま 1 Worker に同居させ、既存の Web 用 API（`/api/*`）とは名前空間と認証方式（Web: Cookie セッション、v1: Bearer トークン）を完全に分離しつつ、業務ロジックを `src/server/services/` に抽出して共有する。

### 1.2 ユーザー決定事項（2026-12-21）

| 項目 | 決定内容 |
|---|---|
| アプリ形態 | iOS（Swift）と Android（Kotlin）のネイティブアプリを別々に開発する。アプリ本体は別リポジトリで後から作成する |
| 今回の対応範囲 | **サーバー側 API まで**（`/api/v1/*`、`/.well-known/*`、OpenAPI 仕様生成、関連テスト・ドキュメント） |
| 公開ドメイン | `workers.dev` のまま運用する（`cinehako.<サブドメイン>.workers.dev`。サブドメイン名は未確定） |
| 機能範囲 | **現行 Web と同じ機能**。2026-12-26 に書き込み系の `429` と退会を Web・v1 共通で追加した（第 13 節）。全端末ログアウトも両方で提供する（§6.4） |

### 1.3 設計判断サマリ

| 領域 | 決定内容 |
|---|---|
| 名前空間 | `/api/v1/*` を新設。既存 `/api/*` は Web 専用として据え置く（`bsm_contents_club` と同じ方式） |
| v1 互換性 | v1 内はエンドポイント・フィールド・enum 値の**追加のみ**許可。削除・改名・型変更・必須化・意味変更は禁止（必要なら `/api/v2`）。ストア審査等で旧版アプリが残るため、v1 は v2 公開後も当面維持（維持期間は後日決定） |
| フレームワーク | `@hono/zod-openapi`（`^1.6.3`、`bsm_contents_club` と同版）の `OpenAPIHono` |
| 共有ロジック | 業務ロジックを `src/server/services/` に抽出し、Web の `src/server/routes/*.ts` と v1 の `src/server/v1/routes/*.ts` は薄いアダプタ（入力検証 → service 呼び出し → 応答整形）にする |
| WebAuthn 層の分離 | `src/server/lib/webauthn.ts` から Hono `Context` と Cookie への依存を外す。`cl_challenge` Cookie の読み書きは Web 側ルートに残す |
| スキーマ定義 | 入力の検証規則は `src/shared/schemas.ts` を再利用し、v1 のスキーマとルート定義は `src/server/v1/schemas.ts` で明示定義。`docs/api/openapi.json` の一致検査で契約を固定する |
| アプリ認証 | パスキー認証後に Bearer トークン（`cat_` + 32 バイト乱数 base64url）を発行。新テーブル `app_tokens` に SHA-256（hex）のみ保存。有効期限 90 日固定（延長なし）、`lastUsedAt` は 1 時間以上古いときだけ更新 |
| 認証境界分離 | v1 は Cookie を読まず（`Authorization: Bearer` のみ）、Web の `/api/*` は Bearer を読まない（`cl_session` Cookie のみ）。v1 は `csrf()` の対象外、`secureHeaders` と `Cache-Control: no-store` は適用 |
| ネイティブパスキー設定 | 環境変数 `WEBAUTHN_RP_ID` / `IOS_APP_IDS` / `ANDROID_PACKAGE_NAME` / `ANDROID_CERT_SHA256` を使用。Worker から `/.well-known/apple-app-site-association` と `/.well-known/assetlinks.json` を配信 |
| OpenAPI 運用 | `scripts/generate-openapi.ts` で `docs/api/openapi.json` を生成してコミット。`src/server/v1/openapi.test.ts` で一致検査（CI の `npm test` で自動実行）。`/api/v1/openapi.json` は HTTP 配信しない |
| バインディング・費用 | 新規クラウドリソース・バインディングは作らない（費用増なし）。既存の `AUTH_RATE_LIMITER` / `WRITE_RATE_LIMITER` を再利用 |

#### 却下した案と理由

| 論点 | 却下案 | 却下理由 |
|---|---|---|
| ロジック共有 | v1 から Web ルートを内部呼び出しする | Cookie / `Context` 依存で契約が混ざる |
| ロジック共有 | Web と v1 でロジックを複製する | 二重管理になる |
| 認証統合 | 既存 Web の `/api/*` で Bearer も受け付ける | 認証境界と `csrf()` 適用範囲が曖昧になる |
| チャレンジ照合 | `clientDataJSON` 内のチャレンジ値から DB を引く | 未検証データの事前パースが必要になり、`kind` と ID の取り違え検査が弱い |
| トークン保存 | 既存 `sessions` テーブルを流用する | 信頼境界の混在、ライフサイクルの違い（Web は延長あり）、`deviceName` / `lastUsedAt` が必要。前例 `bsm_contents_club` でも別テーブル |
| トークン更新 | リフレッシュトークン導入 | 複雑化に見合わない（パスキー再ログインは 1 操作で済む） |
| トークン更新 | スライディング延長 | D1 書き込みが増え、端末紛失・盗難時の寿命も延びる |

### 1.4 v1 互換性ルールとクライアント前提

1. **サーバー側（v1 固定ルール）**:
   - エンドポイント・レスポンスフィールド・enum 値の**追加のみ**許可する。
   - 既存フィールドの削除・改名・型変更・必須化・意味変更は禁止する（破壊的変更が必要な場合は `/api/v2` を新設）。
   - ストア審査・アップデート遅延により旧版アプリが残存するため、v1 は v2 公開後も当面維持する（廃止期間は後日決定）。
2. **ネイティブアプリ側（Swift / Kotlin）の前提**:
   - JSON デコード時に未知のフィールドを無視すること。
   - 未知の enum 値（`deviceType` やエラー `code` 等）を受け取ってもクラッシュせずフォールバックすること。

### 1.5 ディレクトリ構成

```text
src/server/
  index.ts                          # Hono エントリポイント（secureHeaders / no-store 共通、v1 と Web を分離、/.well-known マウント）
  env.ts                            # 環境変数型定義（4 種のネイティブパスキー設定を追加）
  db/
    schema.ts                       # app_tokens テーブルを追加
  lib/
    webauthn.ts                     # Hono Context / Cookie 非依存へリファクタリング
    app-origins.ts                  # [新規] WEBAUTHN_RP_ID・Android フィンガープリント→origin 変換・resolveAppRelyingParty
    session.ts                      # 既存（randomToken / hashToken を services/auth.ts から再利用）
  services/
    auth.ts                         # [新規] registerUser / findUser / issueAppToken / authenticateAppToken / revokeAppToken
    me.ts                           # [新規] updateDisplayName / listPasskeys / addPasskey / renamePasskey / deletePasskey
    checkins.ts                     # [拡張] createCheckin / updateCheckin / deleteCheckin / addReaction / removeReaction
  routes/
    auth.ts                         # 既存 Web ルート（service 呼び出し＋cl_challenge Cookie 管理の薄いアダプタ、挙動不変）
    me.ts                           # 既存 Web ルート（service 呼び出し＋cl_challenge Cookie 管理の薄いアダプタ、挙動不変）
    checkins.ts                     # 既存 Web ルート（service 呼び出しの薄いアダプタ、挙動不変）
    well-known.ts                   # [新規] /.well-known/apple-app-site-association, /.well-known/assetlinks.json
  v1/
    app.ts                          # [新規] v1App (OpenAPIHono) 構築・bearerAuth・getV1OpenApiDocument()
    schemas.ts                      # [新規] v1 用 Zod / OpenAPI スキーマ定義
    middleware/
      require-app-token.ts          # [新規] Bearer 専用認証ミドルウェア
    routes/
      auth.ts                       # [新規] /auth/config, /auth/register/*, /auth/login/*, DELETE /auth/session
      me.ts                         # [新規] /me, /me/passkeys*
      users.ts                      # [新規] /users/{id}
      movies.ts                     # [新規] /movies/preview
      checkins.ts                   # [新規] /checkins*, /checkins/{id}/reactions*
scripts/
  generate-openapi.ts               # [新規] docs/api/openapi.json 生成スクリプト
docs/api/
  openapi.json                      # [新規] コミット対象の生成済み OpenAPI 3.0.3 仕様
migrations/
  0001_*.sql                        # [新規] npm run db:generate で自動生成（手書き禁止）
test/
  setup.ts                          # テスト環境 Env 型に 4 種の環境変数を追加
  helpers.ts                        # createTestAppToken 追加、clearDatabase に app_tokens 追加
  webauthn-authenticator.ts         # [新規] ソフトウェア認証器（ES256 / none attestation）
```

---

## 2. 認証方式・トークン・ミドルウェア分離

パスキー認証後に Bearer トークンを発行する。v1 は Cookie を一切読まず、Web の `/api/*` は Bearer を一切読まない。

### 2.1 チャレンジの受け渡し

- `POST /api/v1/auth/register/options`、`POST /api/v1/auth/login/options`、`POST /api/v1/me/passkeys/options` は、Cookie を発行せずレスポンスボディに `{ challengeId, options }` を返す。
  - `options`: `@simplewebauthn/server` の出力をそのまま返す（Android の Credential Manager の `requestJson`、iOS の `ASAuthorizationPlatformPublicKeyCredentialProvider` に渡せる形式）。
  - `challengeId`: `crypto.randomUUID()` で生成した `auth_challenges.id`。
- 対応する `*/verify` エンドポイントはリクエストボディに `challengeId` を必須項目として含める。`challengeId` の欠落は他の必須項目と同じく入力検証で `400 invalid_request` とし、`400 challenge_expired` は `challengeId` が送られたうえで不存在・期限切れ・再利用・`kind` 不一致のときにのみ返す（Web 側の `cl_challenge` Cookie 欠落は従来どおり `400 challenge_expired`）。
- 既存の `auth_challenges` テーブルをそのまま使う（有効期限 5 分、`DELETE ... WHERE id = ? AND kind = ? RETURNING *` による 1 回消費、`kind` 一致検査）。
- 安全性と検査条件:
  - チャレンジ値そのものが認証器の署名（`clientDataJSON`）に含まれるため、Cookie による結び付けが無くても他人のチャレンジで検証を通過させることはできない。
  - **新規登録 (`POST /api/v1/auth/register/verify`)**: `challenge.displayName` が non-null かつ `challenge.userId` が存在する行だけを受け付ける（パスキー追加用チャレンジの流用を拒否）。
  - **パスキー追加 (`POST /api/v1/me/passkeys/verify`)**: `challenge.userId === Bearer 認証済みユーザーの id` かつ `challenge.displayName === null` を検査する（新規登録用チャレンジや他人チャレンジの流用を拒否）。
- Web の `cl_challenge` Cookie 方式は変更しない。

### 2.2 アプリトークン仕様

| 項目 | 仕様 |
|---|---|
| 形式 | `cat_` + 32 バイト乱数のパディングなし base64url（既存 `randomToken(32)` を利用。合計 47 文字） |
| 保存 | 新テーブル `app_tokens`。平文トークンは DB・ログに一切保存せず、既存 `hashToken` による SHA-256（小文字 64 文字 hex）のみ保存 |
| 認証ヘッダー | `Authorization: Bearer <token>` のみ。Cookie (`cl_session`) は一切読まない |
| 有効期限 | **90 日固定**（`90 * 24 * 60 * 60 * 1000` ms）、スライディング延長なし。期限切れは `401 unauthenticated` を返し、パスキーで再ログインする |
| `lastUsedAt` 更新 | D1 書き込み削減のため、`lastUsedAt` が `null` または現在時刻から **1 時間以上古い**（`now - lastUsedAt >= 60 * 60 * 1000`）ときだけ更新する |
| ログアウト | `DELETE /api/v1/auth/session` → 有効なトークンのみ削除して `204 No Content`。期限切れ・無効トークンは `401 unauthenticated`（クライアントは `401` を「すでにログアウト済み」とみなしてローカルのトークンを破棄する。期限切れ行はログイン時の掃除で削除される） |
| 全端末ログアウト | `DELETE /api/v1/me/sessions` → 呼び出し元を含む本人の全アプリトークンと全 Web セッションを失効させて `204 No Content`。Web の設定画面から実行しても同じ範囲を失効させる（§6.4） |
| 掃除（クリーンアップ） | アプリトークン発行時（新規登録・ログイン完了時）に、期限切れの `app_tokens` と期限切れの `auth_challenges` を削除する |
| `401` ヘッダー | `401` レスポンスに `WWW-Authenticate: Bearer` を付与する |
| クライアント側保存責務 | アプリ側は `accessToken` を **iOS Keychain / Android Keystore** に安全に保存する（平文ファイル・UserDefaults・SharedPreferences への保存は不可） |
| 端末一覧・個別失効 API | 今回は作らない（Web にも無いため）。将来追加できるよう `deviceName` と `lastUsedAt` をカラムとして持つ |

### 2.3 認証シーケンス

#### (1) 新規登録（`POST /api/v1/auth/register/options` → `/verify`）

```mermaid
sequenceDiagram
    participant App as ネイティブアプリ
    participant API as Worker (/api/v1/auth/register/*)
    participant RL as AUTH_RATE_LIMITER
    participant D1 as Cloudflare D1

    App->>API: POST /api/v1/auth/register/options { displayName, registrationCode? }
    API->>RL: limit({ key: "auth:v1:<IP>" })
    API->>API: 招待コード検証 (REGISTRATION_CODE)
    API->>D1: 期限切れ auth_challenges 削除 & 新規チャレンジ INSERT (kind="registration", userId, displayName)
    API-->>App: 200 { challengeId, options }

    App->>App: OS パスキー作成 (iOS ASAuthorization / Android Credential Manager)

    App->>API: POST /api/v1/auth/register/verify { challengeId, response, deviceName? }
    API->>RL: limit({ key: "auth:v1:<IP>" })
    API->>D1: DELETE auth_challenges WHERE id=challengeId AND kind="registration" RETURNING *
    API->>API: verifyRegistrationResponse(expectedRPID, expectedOrigin=[https://<rpID>, ...androidOrigins])
    API->>API: challenge.displayName & challenge.userId 確認
    API->>D1: db.batch([INSERT users, INSERT passkeys])
    API->>D1: 期限切れ app_tokens / auth_challenges 削除 & INSERT app_tokens (SHA-256 hash, +90d)
    API-->>App: 201 { accessToken, tokenType: "Bearer", expiresAt, user }
```

#### (2) ログイン（`POST /api/v1/auth/login/options` → `/verify`）

```mermaid
sequenceDiagram
    participant App as ネイティブアプリ
    participant API as Worker (/api/v1/auth/login/*)
    participant RL as AUTH_RATE_LIMITER
    participant D1 as Cloudflare D1

    App->>API: POST /api/v1/auth/login/options {}
    API->>RL: limit({ key: "auth:v1:<IP>" })
    API->>D1: 期限切れ auth_challenges 削除 & 新規チャレンジ INSERT (kind="authentication")
    API-->>App: 200 { challengeId, options }

    App->>App: OS パスキー認証 (discoverable credential)

    App->>API: POST /api/v1/auth/login/verify { challengeId, response, deviceName? }
    API->>RL: limit({ key: "auth:v1:<IP>" })
    API->>D1: DELETE auth_challenges WHERE id=challengeId AND kind="authentication" RETURNING *
    API->>D1: SELECT passkeys WHERE id=response.id
    API->>API: verifyAuthenticationResponse(expectedRPID, expectedOrigin)
    API->>D1: UPDATE passkeys SET counter=?, last_used_at=now
    API->>D1: SELECT users WHERE id=passkey.userId
    API->>D1: 期限切れ app_tokens / auth_challenges 削除 & INSERT app_tokens (SHA-256 hash, +90d)
    API-->>App: 200 { accessToken, tokenType: "Bearer", expiresAt, user }
```

#### (3) 保護エンドポイントへのリクエスト（`requireAppToken`）とログアウト

```mermaid
sequenceDiagram
    participant App as ネイティブアプリ
    participant MW as requireAppToken
    participant D1 as Cloudflare D1
    participant Handler as v1 ルートハンドラ

    App->>MW: Request + Authorization: Bearer cat_...
    Note over MW: Cookie (cl_session) は一切読まない
    alt Authorization ヘッダー欠落・Bearer 形式不正
        MW-->>App: 401 (WWW-Authenticate: Bearer) { error, code: "unauthenticated" }
    end
    MW->>MW: hashToken(token) (SHA-256 hex)
    MW->>D1: SELECT app_tokens INNER JOIN users WHERE token_hash=? AND expires_at > now
    alt 行なし（不存在・失効済み・期限切れ）
        MW-->>App: 401 (WWW-Authenticate: Bearer) { error, code: "unauthenticated" }
    end
    opt lastUsedAt == null または now - lastUsedAt >= 1h
        MW->>D1: UPDATE app_tokens SET last_used_at = now WHERE id = ?
    end
    MW->>MW: c.set("user", authUser)
    MW->>Handler: next()
    Handler-->>App: レスポンス
```

### 2.4 ミドルウェア `requireAppToken` の仕様

- 配置: `src/server/v1/middleware/require-app-token.ts`
- `Authorization` ヘッダー解析:
  - `c.req.header("authorization")` を取得し、`/^Bearer\s+(\S+)$/i` にマッチするトークン文字列を抽出する。
  - `getCookie` は一切呼び出さない。
  - 未指定・形式不正（`Basic ...`、トークン空、空白含む等）は `401` を返す。
- 認証処理:
  - `services/auth.ts` の `authenticateAppToken(db, token)` を呼び出す。
  - `null` が返った場合（DB に一致行なし、または `expiresAt <= now`）は `401` を返す。
- `401` 応答と `WWW-Authenticate: Bearer`:
  - `401` 応答には必ず `WWW-Authenticate: Bearer` ヘッダーを付与し、ボディは `{ error: "ログインしてください", code: "unauthenticated" }` とする。
  - `requireAppToken` では `c.header("WWW-Authenticate", "Bearer")` を設定してから `ApiError(401, ...)` を投げる。また `v1App.onError` でも `401` の `HTTPException`（`ApiError` を含む）に対して `WWW-Authenticate: Bearer` を付与し、`400` / `415` の `HTTPException`（不正な JSON や `Content-Type`）は `400 invalid_request` にそろえる。
- コンテキスト設定:
  - `c.set("user", authUser)` を設定する（既存 `AuthUser = { id: string; displayName: string; createdAt: Date }` と同一型）。
  - `DELETE /api/v1/auth/session` でトークンを取り出せるよう、`c.set("appToken", token)` を設定する。

### 2.5 `src/server/index.ts` におけるミドルウェア適用順と分離設計

`src/server/index.ts` では次の順でミドルウェアとルートを登録する。

1. Worker に入ったリクエストに HTTPS を適用する。ローカル開発ホストの HTTP は許可する。
2. `/.well-known/*` に `secureHeaders()` を適用し、アプリ連携ルートを登録する。
3. `/api/*` に `secureHeaders()`、`Cache-Control: no-store`、64 KiB のボディ上限を適用する。Web と v1 が共有する。
4. v1 アプリをマウントし、v1 内で公開ルート、Bearer 認証、認証済みルート、404 の順に処理する。
5. Web ルートを登録する。Web の `csrf()` と `requireUser` は `skipV1` で v1 を除外する。
6. 画面へのリクエストを `ASSETS` に渡す。未定義の API とアプリ連携パスは JSON を返す。

**重要な設計・実装上の注意点**:
- **`/api/v1` と `/api/v1/` と未定義パスの扱い**:
  - `v1App` 内で認証不要ルート（`GET /auth/config`、`POST /auth/register/*`、`POST /auth/login/*`）を先に登録し、その直後に `v1App.use("*", requireAppToken)` を登録して認証済みルート群とフォールバック `v1App.all("*", ...)`（`404 { error: "見つかりませんでした", code: "not_found" }`）を置く。
  - これにより、`/api/v1`、`/api/v1/`、`/api/v1/unknown` いずれも**未認証なら `401`（`WWW-Authenticate: Bearer` 付き）、認証済みなら `404`** を返し、Web の `csrf()` や `requireUser` へ fallthrough しない。
  - 注意: Hono の `app.route("/api/v1", v1App)` で `/api/v1`（末尾スラッシュなし）のリクエストが `v1App` 内の `use("*")` / `all("*")` に到達することをテストで必ず検証すること。
- **CSRF**: v1 は Cookie を使わず Bearer トークン（ブラウザが自動付与しない）のみのため CSRF 対策不要。`skipV1(csrf())` により別オリジンの `Origin` ヘッダーが付いた JSON POST でも v1 では弾かれない。
- **CORS**: ネイティブアプリ前提のため追加しない。
- **エラーハンドリング**: `v1App` 内でスローされた `ApiError` や `HTTPException` は `{ error, code }` 形式の JSON に変換する。D1 クエリエラーのログにはエラー種別と原因を記録する。
- **レート制限**: 新規バインディングは作らず既存 2 バインディングを利用する。
  - **認証系 POST**（`/api/v1/auth/register/options`, `/register/verify`, `/login/options`, `/login/verify`）: `AUTH_RATE_LIMITER` をキー `auth:v1:<IP>` で適用（Web の `auth:<IP>` と別枠、上限は同じ 10 回 / 60 秒）。
  - **書き込み・OGP 取得系**（`PATCH /me`, `DELETE /me`, `POST /me/passkeys/options`, `POST /me/passkeys/verify`, `PATCH /me/passkeys/{id}`, `DELETE /me/passkeys/{id}`, `POST /movies/preview`, `POST /checkins`, `PATCH /checkins/{id}`, `DELETE /checkins/{id}`, `POST /checkins/{id}/reactions`, `DELETE /checkins/{id}/reactions/{emoji}`）: `WRITE_RATE_LIMITER` をキー `write:<userId>` で適用（Web と合算で 30 回 / 60 秒）。`GET` 系とログアウト（`DELETE /auth/session`）は対象外。
  - **全端末ログアウト**（`DELETE /me/sessions`）は `WRITE_RATE_LIMITER` を専用キー `revoke:<userId>` で適用する（Web と合算で 30 回 / 60 秒）。通常の書き込み枠を使い切っていても実行できる。
  - CGNAT 環境で複数ユーザーが IP を共有する可能性があるため、運用開始後に `rate_limited` のログを観測し、必要があれば上限やキー方針を調整する。

---

## 3. ネイティブのパスキー設定と `/.well-known/*` 配信

### 3.1 RP ID と許可オリジン

#### 設計仕様

- **ネイティブアプリはリクエスト先ホスト名を RP ID にしてはならない**（Cloudflare Workers の Preview URL 等で接続先ホスト名が変わると RP ID が不一致になるため）。
- 新規環境変数 **`WEBAUTHN_RP_ID`**（任意）を追加する:
  - **設定時**（空白除去後に空でない場合）:
    - v1 の `rpID` を `WEBAUTHN_RP_ID` に固定する。
    - v1 の許可 `origins` は `["https://<WEBAUTHN_RP_ID>", ...androidOrigins]` とする。
  - **未設定時**:
    - Web と同じくリクエスト URL から決める（`rpID = url.hostname`、`origins = [url.origin, ...androidOrigins]`）。これによりローカル開発（`http://localhost:5173`）やテスト（`http://localhost`）が追加設定なしで動作する。
- **Web の `/api/*`** は引き続きリクエスト先ホスト名・オリジンから決める（ローカル開発と公開 URL を同じコードで扱うため）。
- 本番で `WEBAUTHN_RP_ID` を Web 本番ドメイン（例: `cinehako.<サブドメイン>.workers.dev`）と揃えることで、**Web で作成したパスキーをアプリでも、アプリで作成したパスキーを Web でもそのまま使える**。

#### 外部仕様の公式原文確認結果（RP ID・PSL・Related Origin Requests）

1. **WebAuthn の RP ID 規則**（確認済み）:
   - 根拠 URL: https://www.w3.org/TR/webauthn-3/#rp-id
   - 確認結果:
     - RP ID はスキーム（`https://`）やポート番号を含まない有効なドメイン文字列（valid domain string）でなければならない。
     - ブラウザからの呼び出しでは、RP ID は呼び出し元オリジンの effective domain と一致するか、その **registrable domain suffix**（Public Suffix を除く親ドメイン、eTLD+1 以上）でなければならない。違反時は `SecurityError` となる。
     - Public Suffix（例: `com`、`co.uk`、`workers.dev`）自体は RP ID に指定できない。
2. **`workers.dev` と Public Suffix List（PSL）**（確認済み）:
   - 根拠 URL: https://publicsuffix.org/list/public_suffix_list.dat （GitHub ミラー: https://github.com/publicsuffix/list/blob/main/public_suffix_list.dat ）
   - 確認結果:
     - `public_suffix_list.dat` の Private Domains（Cloudflare, Inc. セクション）に `workers.dev` が単独エントリとして収載されている（`pages.dev`、`r2.dev` 等と並列）。
     - したがって、`workers.dev` 自体は RP ID にできないが、`<サブドメイン>.workers.dev` が registrable domain（eTLD+1）となり、**`cinehako.<サブドメイン>.workers.dev` は有効な RP ID として使用可能**である（設計判断と一致）。
3. **ドメイン変更リスクと Related Origin Requests（ROR）**（確認済み）:
   - 根拠 URL:
     - https://www.w3.org/TR/webauthn-3/#sctn-validating-origin
     - https://developer.apple.com/documentation/authenticationservices/supporting-passkeys
     - https://developer.android.com/identity/credential-manager/prerequisites
   - 確認結果:
     - Related Origin Requests（`https://<RP_ID>/.well-known/webauthn`）は **Web ブラウザ間（クロスドメイン）** で複数オリジンから同一 RP ID のパスキーを使うための仕組み（Safari 18+ / Chrome 128+ 等が対応）であり、ネイティブアプリ（iOS `ASAuthorization` / Android Credential Manager）のドメイン関連付け機構ではない。
     - ネイティブアプリはそれぞれ Associated Domains（`/.well-known/apple-app-site-association`）と Digital Asset Links（`/.well-known/assetlinks.json`）で RP ID ドメインと直接紐づけるため、**サブドメイン変更・Worker 名変更・独自ドメイン移行によって RP ID が変わると、既存パスキーが全員使えなくなる**（設計判断の見立てどおり）。
     - `workers.dev` のサブドメインが確定するまで、`WEBAUTHN_RP_ID` は未設定のまま運用する。

### 3.2 iOS: `/.well-known/apple-app-site-association`

#### 配信仕様

- パス: `GET /.well-known/apple-app-site-association`（拡張子なし）
- ステータス・ヘッダー:
  - 設定済み: `200 OK`、`Content-Type: application/json; charset=utf-8`（または `application/json`）、`Cache-Control: public, max-age=300`、リダイレクトなし、非署名プレーン JSON。
  - 未設定（`IOS_APP_IDS` 未設定、またはトリム後に有効要素が 0 件）: `404 Not Found`、`{ "error": "見つかりませんでした", "code": "not_found" }`。
- 環境変数: `IOS_APP_IDS`（カンマ区切り。例: `ABCDE12345.com.example.cinehako,ABCDE12345.com.example.cinehako.dev`。本番版・開発版を複数指定可能。前後の空白はトリムし空要素は無視）。
- レスポンス JSON 形式:
  ```json
  {
    "webcredentials": {
      "apps": [
        "<TeamID>.<BundleID>"
      ]
    }
  }
  ```

#### 外部仕様の公式原文確認結果（Apple AASA・CDN・`?mode=developer`）

- 根拠 URL:
  - https://developer.apple.com/documentation/xcode/supporting-associated-domains
  - https://developer.apple.com/documentation/authenticationservices/supporting-passkeys
- 確認結果:
  - **`webcredentials` 形式**: `{"webcredentials":{"apps":["<TeamID>.<BundleID>", ...]}}` で一致（10 文字の Team ID + `.` + Bundle ID）。
  - **配信要件**: HTTPS（有効な TLS 証明書）、`Content-Type: application/json`、拡張子なし、HTTP リダイレクト不可（直接 `200 OK`）、非署名プレーン JSON（iOS 9 時代の署名付き形式は非推奨・不要）、非圧縮サイズ **128 KB 以下**。設計判断と一致。
  - **Apple CDN と `?mode=developer` の条件**:
    - iOS 14+ / macOS 11+ では、本番配信アプリは Apple 管理の CDN（`app-site-association.cdn-apple.com`）経由で AASA を取得・キャッシュするため、更新反映に最大 24 時間以上かかる場合がある。
    - 開発中に CDN キャッシュを回避してサーバーへ直接取得させるには、アプリ側の Associated Domains に `webcredentials:<host>?mode=developer` を指定する。
    - **`?mode=developer` が有効になる条件**:
      1. アプリが **開発用プロビジョニングプロファイル（Development-signed）** で署名されていること（App Store / AdHoc 等の配布用署名では動作しない。App Store 提出前には `?mode=developer` を外すこと）。
      2. テスト実機側で「設定 > デベロッパ > **Associated Domains Development**」を ON にすること。
    - 補足: iOS でのパスキー利用には iOS 16 / iPadOS 16 以降、および端末の画面ロック（Face ID / Touch ID / パスコード）有効化が必要。AASA やドメイン設定変更後はアプリの再インストールが必要になることがある。

### 3.3 Android: `/.well-known/assetlinks.json`

#### 配信仕様

- パス: `GET /.well-known/assetlinks.json`
- ステータス・ヘッダー:
  - 設定済み: HTTP `200 OK`、`Content-Type: application/json`（または `application/json; charset=utf-8`）、`Cache-Control: public, max-age=300`、リダイレクトなし。
  - 未設定（`ANDROID_PACKAGE_NAME` が未設定/空、または `ANDROID_CERT_SHA256` が未設定/有効なフィンガープリントが 0 件）: `404 Not Found`、`{ "error": "見つかりませんでした", "code": "not_found" }`。
- 環境変数:
  - `ANDROID_PACKAGE_NAME`（単一文字列、前後トリム。例: `com.example.cinehako`）
  - `ANDROID_CERT_SHA256`（カンマ区切り、`AA:BB:...` 形式。debug 鍵・アップロード鍵・Play App Signing 配布鍵を複数指定可能。不正値の要素は無視して警告ログを出力する）
- レスポンス JSON 形式:
  ```json
  [
    {
      "relation": [
        "delegate_permission/common.handle_all_urls",
        "delegate_permission/common.get_login_creds"
      ],
      "target": {
        "namespace": "android_app",
        "package_name": "<ANDROID_PACKAGE_NAME>",
        "sha256_cert_fingerprints": [
          "AA:BB:..."
        ]
      }
    }
  ]
  ```
  - `delegate_permission/common.handle_all_urls` はサーバー側の許可宣言にとどまり、Android アプリ側の `intent-filter` に `android:autoVerify="true"` を記述しない限り URL はアプリに横取りされない。**アプリ側で `autoVerify` を付けるかは別途判断する**。
- **Android 許可オリジンの導出規則**:
  - 同じ `ANDROID_CERT_SHA256` から WebAuthn 検証用の許可オリジンを導出する:
    1. 各エントリをトリムし、コロン（`:`）を除去した 16 進文字列にする（大文字・小文字どちらも許容）。
    2. 厳密に 64 桁の 16 進文字列（32 バイト = SHA-256 ダイジェスト長）であることを検証する（コロン付きの場合は 2 桁ごとのコロン区切り、またはコロンなし 64 桁を受け付け、それ以外の不正値は警告ログを出して除外する）。
    3. 32 バイトの `Uint8Array` に変換し、パディング（`=`）なしの base64url（43 文字）にエンコードする。
    4. 先頭に `android:apk-key-hash:` を前置する（例: `android:apk-key-hash:<43文字のbase64url>`）。
  - `assetlinks.json` に出力する `sha256_cert_fingerprints` は大文字のコロン区切り（`AA:BB:...`、95 文字）へ正規化し、重複を除去する。
  - 導出した Android オリジンは **`verifyRegistrationResponse` / `verifyAuthenticationResponse` の `expectedOrigin` 配列に v1 の検証時のみ追加**する（`@simplewebauthn/server` の `expectedOrigin` は `string | string[]` に対応）。Web の `/api/*` には追加しない。
- **Play App Signing に関する注意**:
  - Google Play App Signing を利用すると、Google Play が配布用アプリ署名鍵で再署名するため、ローカルのアップロード鍵と実際にユーザー端末へ届く APK の署名鍵が異なる。Google Play Console（Release > Setup > App signing）のアプリ署名鍵・アップロード鍵・開発用 debug 鍵の必要なフィンガープリントをカンマ区切りで `ANDROID_CERT_SHA256` に設定する。

#### 外部仕様の公式原文確認結果（Android `assetlinks.json`・Statement List API）

- 根拠 URL:
  - https://developer.android.com/identity/passkeys/create-passkeys （`android:apk-key-hash:` 形式）
  - https://developer.android.com/identity/credential-manager/prerequisites （Credential Manager 前提条件・DAL）
  - https://developers.google.com/digital-asset-links/v1/statements （Statement List API）
- 確認結果:
  - **配信要件**: `https://<domain>/.well-known/assetlinks.json` を HTTPS（有効な証明書）・`Content-Type: application/json`・リダイレクトなしの HTTP `200 OK` で公開し、`robots.txt` 等でクローラーをブロックしないこと。
  - **`relation` の要件**: Android / Google の Credential Manager・Passkeys 公式ドキュメントでは、パスキー利用時のドメイン所有権検証のため `delegate_permission/common.handle_all_urls` と `delegate_permission/common.get_login_creds` の 2 要素を併記する構成が案内されている（第 12 節 #1 の決定により 2 要素併記を採用）。
  - **Google Statement List API による確認手順**:
    - エンドポイント: `GET https://digitalassetlinks.googleapis.com/v1/statements:list`
    - クエリ例:
      ```text
      https://digitalassetlinks.googleapis.com/v1/statements:list?source.web.site=https://<host>&relation=delegate_permission/common.handle_all_urls
      https://digitalassetlinks.googleapis.com/v1/statements:list?source.web.site=https://<host>&relation=delegate_permission/common.get_login_creds
      ```
    - レスポンスの `statements` 配列に自アプリの `package_name` と `sha256_cert_fingerprints` が返ることで、Google 側の取得・解釈が正常であることを確認できる。

### 3.4 `wrangler.jsonc` と環境変数・配信設定

- **`wrangler.jsonc` の変更**:
  - `assets.run_worker_first` は `["/*", "!/assets/*", "!/theme-init.js", "!/favicon.svg"]`。API と `/.well-known/*` は Worker が直接処理し、画面は `ASSETS` バインディングで配信する。
  - `preview_urls` は `false` とし、アプリの配信先には公開 HTTPS URL を使う。
- **`src/server/routes/well-known.ts`（新規）**:
  - `secureHeaders()` を適用し、認証なしで配信する。公開 URL の HTTP GET・HEAD は HTTPS に `301` で転送する。
  - 正常時（`200`）は `Cache-Control: public, max-age=300` と `Content-Type: application/json; charset=utf-8` を付与する。
  - 未設定時は `404` JSON（`{ error: "見つかりませんでした", code: "not_found" }`）を返す。
- **環境変数（4 種）の運用**:
  - `WEBAUTHN_RP_ID` / `IOS_APP_IDS` / `ANDROID_PACKAGE_NAME` / `ANDROID_CERT_SHA256` はいずれも秘密情報ではない。
  - CI（`.github/workflows/deploy.yml`）の `wrangler deploy` は `wrangler.jsonc` の内容でダッシュボード上の plain vars を上書きするため、値が確定したら `wrangler.jsonc` の `vars` に記載してコミットする。値が未確定の間は未設定（= 無効）とする。
- **型定義の更新**:
  - `src/server/env.ts` の `Bindings` および `test/setup.ts` の `Cloudflare.Env` に上記 4 つの任意文字列プロパティを追加する。

---

## 4. データモデルとマイグレーション

### 4.1 新規テーブル `app_tokens`

`src/server/db/schema.ts` に以下を追加する（既存 `createdAt` ヘルパーを使用）。

```ts
export const appTokens = sqliteTable(
  "app_tokens",
  {
    id: text("id").primaryKey(),
    /** Bearer トークンの SHA-256(hex)。平文トークンは保存しない */
    tokenHash: text("token_hash").notNull().unique(),
    userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    deviceName: text("device_name"),
    createdAt: createdAt(),
    lastUsedAt: integer("last_used_at", { mode: "timestamp_ms" }),
    expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => [
    index("app_tokens_user_idx").on(table.userId),
    index("app_tokens_expires_idx").on(table.expiresAt),
  ],
);
```

| カラム名 | SQLite 型 / Drizzle 定義 | NULL | デフォルト | 用途・制約 |
|---|---|---|---|---|
| `id` | `text` | NOT NULL | - | PK（`crypto.randomUUID()`） |
| `token_hash` | `text` | NOT NULL | - | UNIQUE。平文トークン（`cat_...`）の SHA-256（小文字 64 文字 hex） |
| `user_id` | `text` | NOT NULL | - | FK → `users.id`（`ON DELETE CASCADE`） |
| `device_name` | `text` | NULL 可 | `NULL` | クライアントが任意で送る端末名（最大 40 文字） |
| `created_at` | `integer` (`timestamp_ms`) | NOT NULL | `unixepoch('subsec') * 1000` | 発行日時（UTC ms） |
| `last_used_at` | `integer` (`timestamp_ms`) | NULL 可 | `NULL` | 最終利用日時（UTC ms）。初回は `null`、以後 1 時間以上経過したリクエストで更新 |
| `expires_at` | `integer` (`timestamp_ms`) | NOT NULL | - | 有効期限（発行日時 + 90 日、延長なし） |

**インデックス**:
- `token_hash`: UNIQUE インデックス（毎リクエストの認証ルックアップ用）
- `app_tokens_user_idx` (`user_id`): ユーザー単位の参照・将来の端末管理用
- `app_tokens_expires_idx` (`expires_at`): ログイン時の期限切れ一括削除用

### 4.2 既存テーブルの流用

以下の既存テーブルはスキーマ変更なしで Web・v1 の双方から利用する:
- `users` / `passkeys` / `auth_challenges` / `movies` / `checkins` / `reactions`
- `sessions`: Web 専用（v1 の認証では参照しない。全端末ログアウトと退会でのみ削除する）

### 4.3 マイグレーション生成・適用手順

1. `src/server/db/schema.ts` を編集後、`npm run db:generate` を実行して `migrations/0001_*.sql` および `migrations/meta/*` を生成する。**`migrations/` 配下の SQL は手で書き換えない。**
2. 生成された SQL が `CREATE TABLE app_tokens` とインデックス作成のみであり、既存テーブルへの破壊的変更がないことを目視確認する。
3. ローカル検証は `npm run db:migrate:local`、テストは `vitest.config.ts` が `migrations/` を自動読み込みして適用する。
4. `test/helpers.ts` の `clearDatabase` に `await db.delete(appTokens);` を追加する（`users` 削除より前）。
5. 本番適用は `release-manager` がユーザー承認後に実施する（`main` push による GitHub Actions 経由、または `npm run deploy`）。

---

## 5. 共有サービス層・`lib/webauthn.ts` リファクタリング設計

Web（`/api/*`）と v1（`/api/v1/*`）で業務ロジックを共有し、各ルートファイルは「入力検証 → service 呼び出し → 応答整形」だけの薄いアダプタにする。

### 5.1 `src/server/lib/webauthn.ts`

Hono `Context` と `hono/cookie` への依存を完全に外し、純粋な DB + RelyingParty 引数の関数にする。

```ts
export type RelyingParty = {
  rpID: string;
  origins: string | string[];
};

export function startRegistration(
  db: Database,
  rp: Pick<RelyingParty, "rpID">,
  target: { userId: string; userName: string; displayName?: string },
): Promise<{ options: PublicKeyCredentialCreationOptionsJSON; challengeId: string }>;

export function finishRegistration(
  db: Database,
  rp: RelyingParty,
  challengeId: string,
  response: RegistrationResponseJSON,
): Promise<{
  challenge: typeof authChallenges.$inferSelect;
  passkey: {
    id: string;
    userId: string;
    publicKey: string;
    counter: number;
    transports: string | null;
    deviceType: "singleDevice" | "multiDevice";
    backedUp: boolean;
  };
}>;

export function startAuthentication(
  db: Database,
  rp: Pick<RelyingParty, "rpID">,
): Promise<{ options: PublicKeyCredentialRequestOptionsJSON; challengeId: string }>;

export function finishAuthentication(
  db: Database,
  rp: RelyingParty,
  challengeId: string,
  response: AuthenticationResponseJSON,
): Promise<{ userId: string }>;
```

- `storeChallenge` / `consumeChallenge` から Cookie 操作を削除し、`storeChallenge` は `challengeId`（`crypto.randomUUID()`）を返す。`consumeChallenge(db, id, kind)`（および `finishRegistration` / `finishAuthentication`）の `challengeId` の型は `string` とし、不存在・`kind` 不一致・期限切れのときに `400 challenge_expired` を投げる（v1 で `challengeId` が欠落している場合はルート側の入力検証で `400 invalid_request` となる。Web 側は `takeChallengeCookie` が `cl_challenge` Cookie の欠落時に従来どおり `400 challenge_expired` を投げる）。
- `verifyRegistrationResponse` / `verifyAuthenticationResponse` には `expectedRPID: rp.rpID`、`expectedOrigin: rp.origins` を渡す。
- 新規登録とパスキー追加は `userVerification: "required"` とし、検証でも `requireUserVerification: true` を指定する。ログインは `preferred` とし、本人確認なしで認証が成立した場合はユーザー ID をログに記録する。
- 既存の `registrationResponseSchema`、`authenticationResponseSchema`（`credentialResponseSchema` ベース、`clientExtensionResults` は省略可で既定 `{}`）、`defaultPasskeyName`、`assertRegistrationCode` は引き続き `lib/webauthn.ts` からエクスポートして Web・v1 で共有する。
- Web 側専用の `relyingParty`（リクエスト URL から `{ rpID: url.hostname, origins: url.origin }` を返す）および `cl_challenge` Cookie の読み書き（`setChallengeCookie` / `takeChallengeCookie` 等）は Web 側ルート（または Web 用ヘルパー）に配置し、既存 Web の挙動（`path: "/api"`, `httpOnly: true`, `sameSite: "Strict"`, `maxAge: 300`, `deleteCookie`）を完全に維持する。

### 5.2 `src/server/lib/app-origins.ts`（新規）

```ts
/** ANDROID_CERT_SHA256 をパースし、正規化済みフィンガープリント配列と android:apk-key-hash オリジン配列を返す */
export function parseAndroidCertFingerprints(raw: string | undefined): {
  fingerprints: string[]; // "AA:BB:..." 形式（大文字・重複排除）
  origins: string[];      // "android:apk-key-hash:<base64url>" 形式（重複排除）
};

/** IOS_APP_IDS をパースし、空要素を除いた配列を返す */
export function parseIosAppIds(raw: string | undefined): string[];

/** v1 の WebAuthn 検証に使う RP ID と許可オリジン一覧を決定する */
export function resolveAppRelyingParty(c: Context<Env>): { rpID: string; origins: string[] };
```

- `parseAndroidCertFingerprints`:
  - カンマで分割し、前後空白をトリム。空要素はスキップ。
  - コロン区切り 32 オクテット（`^([0-9a-fA-F]{2}:){31}[0-9a-fA-F]{2}$`）またはコロンなし 64 桁 16 進（`^[0-9a-fA-F]{64}$`）を受理する。
  - 上記に一致しない要素は無視し、`console.warn(JSON.stringify({ event: "invalid_android_cert_sha256", value }))` のように警告ログを出力する。
  - 受理した値は大文字のコロン区切り形式へ正規化し、32 バイトをパディングなし base64url に変換して `android:apk-key-hash:` を前置する。重複は除去する。
- `resolveAppRelyingParty(c)`:
  - `const { origins: androidOrigins } = parseAndroidCertFingerprints(c.env.ANDROID_CERT_SHA256);`
  - `const configuredRpId = c.env.WEBAUTHN_RP_ID?.trim();`
  - `configuredRpId` が存在する場合: `{ rpID: configuredRpId, origins: ["https://" + configuredRpId, ...androidOrigins] }`
  - 未設定の場合: `const url = new URL(c.req.url);` → `{ rpID: url.hostname, origins: [url.origin, ...androidOrigins] }`

### 5.3 `src/server/services/auth.ts`（新規）

| 関数 | 責務 |
|---|---|
| `registerUser(db, { userId, displayName, passkey, passkeyName })` | `db.batch` で `users` と `passkeys`（`lastUsedAt: now`）を同時作成し、作成した `user`（`{ id, displayName, createdAt }`）を返す |
| `findUser(db, userId)` | `users` から該当ユーザーを取得する（Web・v1 のログイン検証後に使用） |
| `issueAppToken(db, userId, deviceName?)` | 期限切れの `app_tokens` と `auth_challenges` を削除した上で、`cat_` + `randomToken(32)` を生成し、`hashToken` でハッシュ化して `app_tokens`（有効期限 90 日、`lastUsedAt: null`）へ保存。`{ token, expiresAt }` を返す |
| `authenticateAppToken(db, token)` | `hashToken(token)` で `app_tokens` INNER JOIN `users`（`expiresAt > now`）を検索。見つからなければ `null`。見つかった場合、`!row.lastUsedAt \|\| now - row.lastUsedAt >= 1時間` のときのみ `lastUsedAt` を更新し、`AuthUser` を返す |
| `revokeAppToken(db, token)` | `hashToken(token)` に一致する `app_tokens` 行を削除する |

定数:
- `APP_TOKEN_PREFIX = "cat_"`
- `APP_TOKEN_TTL_MS = 90 * 24 * 60 * 60 * 1000`
- `APP_TOKEN_LAST_USED_INTERVAL_MS = 60 * 60 * 1000`

### 5.4 `src/server/services/me.ts`（新規）

| 関数 | 責務 |
|---|---|
| `updateDisplayName(db, user, displayName)` | `users.displayName` と `updatedAt` を更新し、`Me` を返す |
| `listPasskeys(db, userId)` | `passkeys` を `createdAt` 昇順で取得し、`Passkey[]`（`publicKey` は含めない）を返す |
| `addPasskey(db, passkey, name)` | `passkeys` へ 1 件追加し、登録した `Passkey` メタ情報（`id`, `name`, `deviceType`, `backedUp`, `createdAt`, `lastUsedAt`。`publicKey` 等は含めない）を返す（Web ルートは従来どおりボディなし `201`、v1 ルートは戻り値を `201` JSON で返す） |
| `renamePasskey(db, userId, passkeyId, name)` | 本人所有のパスキー名を更新。見つからなければ `404 not_found` |
| `deletePasskey(db, userId, passkeyId)` | 現行 `routes/me.ts` の「最後の 1 つは消さない 1 文 SQL（`count(*) > 1`）」をそのまま移植。削除成功時は完了、未削除時に存在確認して無ければ `404 not_found`、最後の 1 つなら `409 last_passkey` |

### 5.5 `src/server/services/checkins.ts`（拡張）

既存の `summarizeReactions` / `listCheckins` / `getCheckin` に加え、現行 `src/server/routes/checkins.ts` の業務ロジックを以下として抽出する:

| 関数 | 責務 |
|---|---|
| `createCheckin(db, { userId, input, movieCacheTtlSeconds })` | 鑑賞日範囲検査（`1900-01-01`〜今日 JST）→ `getOrFetchMovie` → `checkins` INSERT → `checkin_created` ログ出力 → `getCheckin` で作成済みチェックインを返す |
| `updateCheckin(db, { userId, checkinId, input })` | 鑑賞日範囲検査 → 本人確認（不存在 `404`、他人 `403`）→ `checkins` UPDATE（`updatedAt: new Date()`）→ `getCheckin` で更新後チェックインを返す |
| `deleteCheckin(db, { userId, checkinId })` | 本人確認（不存在 `404`、他人 `403`）→ `checkins` DELETE（`reactions` は FK cascade 削除） |
| `addReaction(db, { userId, checkinId, emoji })` | チェックイン存在確認（不存在 `404`）→ `reactions` INSERT `onConflictDoNothing()` → `{ reactions: ReactionSummary[] }` を返す |
| `removeReaction(db, { userId, checkinId, emoji })` | チェックイン存在確認（不存在 `404`）→ 本人の当該リアクション DELETE → `{ reactions: ReactionSummary[] }` を返す |

### 5.6 Web 既存ルートの整理

- `src/server/routes/auth.ts`、`src/server/routes/me.ts`、`src/server/routes/checkins.ts` を上記サービス呼び出しへ切り替える。
- v1 初版導入時点では Web 側の URL・リクエスト・レスポンス・ステータスコード・エラーコード・Cookie 仕様・レート制限キー（`auth:<IP>` / `write:<userId>`）は**一切変えない**方針とした。後続の 2026-12-26 追加決定による Web 側への変更点は、書き込み系ルートへの `429 rate_limited` 追加と退会 `DELETE /api/me` の新設の **2 点のみ**であり（第 13 節参照）、既存テスト（`auth.test.ts` / `me.test.ts` / `checkins.test.ts`）が無修正でそのまま通ることは維持する。

---

## 6. API v1 エンドポイント仕様

ベースパス: `/api/v1`（OpenAPI ドキュメント上は `servers: [{ url: "/api/v1" }]`、各パスは `/auth/config` 等）。

### 6.1 共通規約

- **通信とボディ上限**: 公開 URL の API リクエストは HTTPS を使用する。HTTP は `403 https_required`、64 KiB を超えるボディは `413 payload_too_large` を返す。いずれも Worker の共通処理で返す。
- **データ型**:
  - 日時: ISO 8601 UTC 文字列（`.toISOString()`）
  - 日付（`watchedOn`）: `YYYY-MM-DD` 文字列（基準タイムゾーンは JST、`1900-01-01`〜今日 JST）
  - ID: 文字列（UUID v4、ただし `Passkey.id` は WebAuthn credential ID の base64url 文字列）
- **エラーレスポンス形式**: Web と同じ `{ "error": string, "code": string }`。v1 の `401` 応答にはすべて `WWW-Authenticate: Bearer` ヘッダーを付与する（`unauthenticated` に加え、`authentication_failed`・`unknown_passkey`・`unknown_user` を含む）。

#### エラーコード一覧

| `code` | HTTP ステータス | 意味・発生箇所 |
|---|---|---|
| `unauthenticated` | 401 | Bearer トークン欠落・形式不正・不存在・失効済み・期限切れ |
| `invalid_request` | 400 | リクエストボディ・クエリ・パスパラメータ・カーソルの検証エラー（`challengeId` など必須項目の欠落や不正 JSON を含む）、鑑賞日範囲外 |
| `challenge_expired` | 400 | `challengeId` が送られたうえでの不存在・期限切れ（5 分超過）・再利用・`kind` 不一致（`challengeId` の欠落は `400 invalid_request`） |
| `registration_failed` | 400 | パスキー登録時の本人確認、署名・オリジン・RP ID 検証の失敗、またはチャレンジ種別の不整合 |
| `authentication_failed` | 401 | パスキー認証の署名・オリジン・RP ID 検証失敗 |
| `unknown_passkey` | 401 | 未登録のパスキー ID でログイン試行 |
| `unknown_user` | 401 | パスキーに紐づくユーザーが存在しない |
| `invalid_registration_code` | 403 | 招待コードの不一致・未指定、または新規登録を受け付けていない |
| `https_required` | 403 | 公開 URL に HTTP で接続した |
| `forbidden` | 403 | 他人のチェックインに対する編集・削除 |
| `not_found` | 404 | ユーザー・チェックイン・パスキー・未定義 `/api/v1/*` パスが見つからない |
| `last_passkey` | 409 | 最後の 1 つのパスキーを削除しようとした |
| `payload_too_large` | 413 | リクエストボディが 64 KiB を超えた |
| `ogp_failed` | 422 | 映画.com の OGP 取得に失敗（キャッシュも無い場合） |
| `rate_limited` | 429 | レート制限超過（`AUTH_RATE_LIMITER` / `WRITE_RATE_LIMITER`） |

#### カーソルページネーション（`GET /api/v1/checkins`）

- 既存 `src/server/lib/cursor.ts` および `src/server/services/checkins.ts` と同一仕様。
- 並び順: `createdAt DESC, id DESC`（同時刻の行も `id` で順序固定し取りこぼしなし）。
- クエリ: `cursor`（任意、最大 400 文字）、`limit`（整数 1〜50、既定 20）、`userId`（任意、1〜100 文字）。
- 不正カーソルは `400 invalid_request`。次ページが無いときは `nextCursor: null`。

#### レート制限一覧

| 対象エンドポイント | バインディング | キー | 上限 |
|---|---|---|---|
| `POST /api/v1/auth/register/options`<br>`POST /api/v1/auth/register/verify`<br>`POST /api/v1/auth/login/options`<br>`POST /api/v1/auth/login/verify` | `AUTH_RATE_LIMITER` | `auth:v1:<cf-connecting-ip ?? "unknown">` | 10 回 / 60 秒（Web の `auth:<IP>` と別枠） |
| `PATCH /api/v1/me`<br>`DELETE /api/v1/me`<br>`POST /api/v1/me/passkeys/options`<br>`POST /api/v1/me/passkeys/verify`<br>`PATCH /api/v1/me/passkeys/{id}`<br>`DELETE /api/v1/me/passkeys/{id}`<br>`POST /api/v1/movies/preview`<br>`POST /api/v1/checkins`<br>`PATCH /api/v1/checkins/{id}`<br>`DELETE /api/v1/checkins/{id}`<br>`POST /api/v1/checkins/{id}/reactions`<br>`DELETE /api/v1/checkins/{id}/reactions/{emoji}` | `WRITE_RATE_LIMITER` | `write:<userId>` | 30 回 / 60 秒（Web と合算） |
| `DELETE /api/v1/me/sessions` | `WRITE_RATE_LIMITER` | `revoke:<userId>` | 30 回 / 60 秒（Web と合算） |

※ `GET` 系およびログアウト（`DELETE /api/v1/auth/session`）は対象外。

### 6.2 共通レスポンススキーマ

`src/shared/types.ts` と一致する構造を `src/server/v1/schemas.ts` で明示定義する。

```ts
// ErrorResponse
{ error: string; code: string }

// UserSummary
{ id: string; displayName: string }

// Me
{ id: string; displayName: string; createdAt: string /* ISO 8601 */ }

// AuthResponse (register/verify, login/verify)
{
  accessToken: string;       // "cat_" + 32B base64url
  tokenType: "Bearer";
  expiresAt: string;         // ISO 8601 UTC (+90日)
  user: Me;
}

// PasskeyDeviceType (名前付き enum コンポーネント)
"singleDevice" | "multiDevice"

// Passkey
{
  id: string;
  name: string;
  deviceType: PasskeyDeviceType;
  backedUp: boolean;
  createdAt: string;
  lastUsedAt: string | null;
}

// UserProfile
{ id: string; displayName: string; createdAt: string; checkinCount: number }

// Movie
{
  id: string;
  url: string;
  title: string;
  imageUrl: string | null;
  description: string | null;
}

// ReactionSummary
{ emoji: string; count: number; mine: boolean }

// Checkin
{
  id: string;
  user: UserSummary;
  movie: Movie;
  theaterName: string;
  rating: number | null;     // 1〜5 または null
  review: string;
  watchedOn: string;         // YYYY-MM-DD
  createdAt: string;
  updatedAt: string;
  reactions: ReactionSummary[];
}

// CheckinPage
{ items: Checkin[]; nextCursor: string | null }
```

### 6.3 エンドポイント一覧（全 24 本）

| # | メソッド | パス（`/api/v1` 配下） | 認証 | レート制限 | 概要 |
|---|---|---|---|---|---|
| 1 | `GET` | `/auth/config` | 不要 | なし | 招待コード要否の取得 |
| 2 | `POST` | `/auth/register/options` | 不要 | `auth:v1:<IP>` | 新規登録用 WebAuthn オプション生成 |
| 3 | `POST` | `/auth/register/verify` | 不要 | `auth:v1:<IP>` | 新規登録検証・ユーザー/パスキー/トークン発行 |
| 4 | `POST` | `/auth/login/options` | 不要 | `auth:v1:<IP>` | ログイン用 WebAuthn オプション生成 |
| 5 | `POST` | `/auth/login/verify` | 不要 | `auth:v1:<IP>` | ログイン検証・トークン発行 |
| 6 | `DELETE` | `/auth/session` | Bearer | なし | 現在のトークン失効（ログアウト） |
| 7 | `GET` | `/me` | Bearer | なし | 自分の情報取得 |
| 8 | `PATCH` | `/me` | Bearer | `write:<userId>` | 表示名変更 |
| 9 | `DELETE` | `/me` | Bearer | `write:<userId>` | 退会（アカウント削除） |
| 10 | `GET` | `/me/passkeys` | Bearer | なし | 自分のパスキー一覧 |
| 11 | `POST` | `/me/passkeys/options` | Bearer | `write:<userId>` | パスキー追加用オプション生成 |
| 12 | `POST` | `/me/passkeys/verify` | Bearer | `write:<userId>` | パスキー追加検証・保存 |
| 13 | `PATCH` | `/me/passkeys/{id}` | Bearer | `write:<userId>` | パスキー名変更 |
| 14 | `DELETE` | `/me/passkeys/{id}` | Bearer | `write:<userId>` | パスキー削除（最後の 1 つは 409） |
| 15 | `GET` | `/users/{id}` | Bearer | なし | ユーザープロフィールとチェックイン数 |
| 16 | `POST` | `/movies/preview` | Bearer | `write:<userId>` | 映画.com 作品情報（OGP）取得 |
| 17 | `GET` | `/checkins` | Bearer | なし | タイムライン一覧（カーソル、`userId` 絞り込み可） |
| 18 | `POST` | `/checkins` | Bearer | `write:<userId>` | チェックイン投稿 |
| 19 | `GET` | `/checkins/{id}` | Bearer | なし | チェックイン詳細 |
| 20 | `PATCH` | `/checkins/{id}` | Bearer | `write:<userId>` | チェックイン編集（本人のみ） |
| 21 | `DELETE` | `/checkins/{id}` | Bearer | `write:<userId>` | チェックイン削除（本人のみ） |
| 22 | `POST` | `/checkins/{id}/reactions` | Bearer | `write:<userId>` | リアクション追加（冪等） |
| 23 | `DELETE` | `/checkins/{id}/reactions/{emoji}` | Bearer | `write:<userId>` | リアクション取り消し |
| 24 | `DELETE` | `/me/sessions` | Bearer | `revoke:<userId>` | 全端末ログアウト |

### 6.4 各エンドポイント詳細

#### 認証系（`src/server/v1/routes/auth.ts`）

##### 1. `GET /api/v1/auth/config`
- 認証: 不要
- レスポンス (`200 OK`): `{ "registrationCodeRequired": boolean }`。`REGISTRATION_CODE` が未設定かつ `REGISTRATION_OPEN` が文字列 `true` の場合のみ `false`。招待コードの値は返さない。

##### 2. `POST /api/v1/auth/register/options`
- 認証: 不要 / レート制限: `AUTH_RATE_LIMITER` (`auth:v1:<IP>`)
- リクエストボディ:
  - `displayName`: `displayNameSchema`（trim、1〜40 文字）
  - `registrationCode`: `string`（任意、最大 200 文字）
- 招待コードを設定している場合は一致を求める。未設定の場合は `REGISTRATION_OPEN=true` のときだけ登録を受け付ける。
- 処理は `assertRegistrationCode(c.env, input.registrationCode)` で登録条件を確認してから `startRegistration` を呼ぶ。
- レスポンス (`200 OK`): `{ "challengeId": string, "options": object }`（`options` は SimpleWebAuthn の `PublicKeyCredentialCreationOptionsJSON` そのまま）
- エラー: `400 invalid_request`, `403 invalid_registration_code`, `429 rate_limited`

##### 3. `POST /api/v1/auth/register/verify`
- 認証: 不要 / レート制限: `AUTH_RATE_LIMITER` (`auth:v1:<IP>`)
- リクエストボディ:
  - `challengeId`: `string`（必須、min 1, max 100）
  - `response`: `RegistrationResponseJSON`（`registrationResponseSchema` を共有。`id`, `rawId`, `type: "public-key"`, `response: { clientDataJSON, ... }`, `clientExtensionResults` は省略可）
  - `deviceName`: `string`（任意、trim、1〜40 文字。`app_tokens.deviceName` と `passkeys.name` に使用。未指定時は `passkeys.name` に `defaultPasskeyName(c.req.header("user-agent"))`、`app_tokens.deviceName` に `null`）
- 処理:
  1. `finishRegistration(db, resolveAppRelyingParty(c), challengeId, response)`
  2. `!challenge.displayName || !challenge.userId` なら `400 registration_failed`
  3. `registerUser(db, { userId: challenge.userId, displayName: challenge.displayName, passkey, passkeyName: deviceName ?? defaultPasskeyName(c.req.header("user-agent")) })`
  4. `issueAppToken(db, user.id, deviceName)`
- レスポンス (`201 Created`):
  ```json
  {
    "accessToken": "cat_...",
    "tokenType": "Bearer",
    "expiresAt": "2027-03-21T00:00:00.000Z",
    "user": {
      "id": "uuid",
      "displayName": "映画好き",
      "createdAt": "2026-12-21T00:00:00.000Z"
    }
  }
  ```
- エラー: `400 invalid_request`, `400 challenge_expired`, `400 registration_failed`, `429 rate_limited`

##### 4. `POST /api/v1/auth/login/options`
- 認証: 不要 / レート制限: `AUTH_RATE_LIMITER` (`auth:v1:<IP>`)
- リクエストボディ: サーバーはボディを読まない。OpenAPI には空オブジェクト（`{}`）のボディを任意（`required: false`）で記載し、クライアントは `{}` を送る
- 処理: `startAuthentication(db, resolveAppRelyingParty(c))`
- レスポンス (`200 OK`): `{ "challengeId": string, "options": object }`（`options` は SimpleWebAuthn の `PublicKeyCredentialRequestOptionsJSON` そのまま）
- エラー: `429 rate_limited` のみ

##### 5. `POST /api/v1/auth/login/verify`
- 認証: 不要 / レート制限: `AUTH_RATE_LIMITER` (`auth:v1:<IP>`)
- リクエストボディ:
  - `challengeId`: `string`（必須、min 1, max 100）
  - `response`: `AuthenticationResponseJSON`（`authenticationResponseSchema` を共有。`clientExtensionResults` は省略可）
  - `deviceName`: `string`（任意、trim、1〜40 文字。`app_tokens.deviceName` に保存）
- 処理:
  1. `finishAuthentication(db, resolveAppRelyingParty(c), challengeId, response)`
  2. `findUser(db, userId)` → 見つからなければ `401 unknown_user`
  3. `issueAppToken(db, user.id, deviceName)`
- レスポンス (`200 OK`): `POST /api/v1/auth/register/verify` と同形の `AuthResponse`
- エラー: `400 invalid_request`, `400 challenge_expired`, `401 unknown_passkey`, `401 authentication_failed`, `401 unknown_user`, `429 rate_limited`

##### 6. `DELETE /api/v1/auth/session`
- 認証: Bearer 必須（`requireAppToken`）
- 処理: `revokeAppToken(db, currentToken)` で現在のトークン行を削除
- レスポンス: 成功時のみ `204 No Content`（ボディなし）
- エラー: `401 unauthenticated`（`WWW-Authenticate: Bearer`）。**期限切れ・無効トークンでも `401` を返す**
- クライアント側の扱い: クライアントは `401` を「すでにログアウト済み」とみなしてローカル（Keychain / Keystore）のトークンを破棄すればよい。期限切れとなった DB 行はログイン時（新規登録・ログインのトークン発行時）の掃除処理で削除される

---

#### マイアカウント・パスキー系（`src/server/v1/routes/me.ts`）

##### 7. `GET /api/v1/me`
- 認証: Bearer 必須
- レスポンス (`200 OK`): `Me`（`{ id, displayName, createdAt }`）
- エラー: `401 unauthenticated`

##### 8. `PATCH /api/v1/me`
- 認証: Bearer 必須 / レート制限: `WRITE_RATE_LIMITER` (`write:<userId>`)
- リクエストボディ: `{ "displayName": displayNameSchema }`（trim、1〜40 文字）
- 処理: `updateDisplayName(db, user, displayName)`
- レスポンス (`200 OK`): 更新後の `Me`
- エラー: `400 invalid_request`, `401 unauthenticated`, `429 rate_limited`

##### 9. `DELETE /api/v1/me`
- 認証: Bearer 必須 / レート制限: `WRITE_RATE_LIMITER` (`write:<userId>`)
- OpenAPI `operationId`: `deleteMe`
- リクエストボディ: なし
- 処理: `deleteAccount(db, user.id)`（`db.batch` で `auth_challenges`（`userId` 一致）と `users` を削除。パスキー・セッション・アプリトークン・チェックイン・リアクションは FK cascade 削除。構造化ログに `event: "account_deleted"` を出力）
- レスポンス: `204 No Content`（ボディなし）。全端末の Web セッションおよびアプリトークンが失効する（以降の呼び出しは `401 unauthenticated`）
- エラー: `401 unauthenticated`, `429 rate_limited`

##### 10. `GET /api/v1/me/passkeys`
- 認証: Bearer 必須
- 処理: `listPasskeys(db, user.id)`
- レスポンス (`200 OK`): `{ "items": Passkey[] }`（`publicKey` は返さない）
- エラー: `401 unauthenticated`

##### 11. `POST /api/v1/me/passkeys/options`
- 認証: Bearer 必須 / レート制限: `WRITE_RATE_LIMITER` (`write:<userId>`)
- リクエストボディ: サーバーはボディを読まない（OpenAPI には空オブジェクト `{}` のボディを任意 `required: false` で記載）
- 処理: `startRegistration(db, resolveAppRelyingParty(c), { userId: user.id, userName: user.displayName })`（`displayName` なし＝パスキー追加用チャレンジ、既存パスキーを `excludeCredentials` に設定）
- レスポンス (`200 OK`): `{ "challengeId": string, "options": object }`
- エラー: `401 unauthenticated`, `429 rate_limited`

##### 12. `POST /api/v1/me/passkeys/verify`
- 認証: Bearer 必須 / レート制限: `WRITE_RATE_LIMITER` (`write:<userId>`)
- リクエストボディ:
  - `challengeId`: `string`（必須、min 1, max 100）
  - `response`: `RegistrationResponseJSON`（`registrationResponseSchema` を共有）
  - `name`: `string`（任意、trim、1〜40 文字。未指定時は `defaultPasskeyName(c.req.header("user-agent"))`）
- 処理:
  1. `finishRegistration(db, resolveAppRelyingParty(c), challengeId, response)`
  2. `challenge.userId !== user.id || challenge.displayName !== null` なら `400 registration_failed`
  3. `addPasskey(db, passkey, name ?? defaultPasskeyName(c.req.header("user-agent")))`
- レスポンス (`201 Created`): 登録した `Passkey` のメタ情報（`GET /api/v1/me/passkeys` の一覧要素と同一スキーマ。`publicKey` などは含めない）
  ```json
  {
    "id": "credential-id-base64url",
    "name": "iPhone 16 Pro",
    "deviceType": "multiDevice",
    "backedUp": true,
    "createdAt": "2026-12-21T00:00:00.000Z",
    "lastUsedAt": null
  }
  ```
- エラー: `400 invalid_request`, `400 challenge_expired`, `400 registration_failed`, `401 unauthenticated`, `429 rate_limited`

##### 13. `PATCH /api/v1/me/passkeys/{id}`
- 認証: Bearer 必須 / レート制限: `WRITE_RATE_LIMITER` (`write:<userId>`)
- パスパラメータ: `id`（パスキー credential ID）
- リクエストボディ: `{ "name": string }`（trim、1〜40 文字）
- 処理: `renamePasskey(db, user.id, id, name)`
- レスポンス: `204 No Content`
- エラー: `400 invalid_request`, `401 unauthenticated`, `404 not_found`（不存在・他人所有）, `429 rate_limited`

##### 14. `DELETE /api/v1/me/passkeys/{id}`
- 認証: Bearer 必須 / レート制限: `WRITE_RATE_LIMITER` (`write:<userId>`)
- パスパラメータ: `id`（パスキー credential ID）
- 処理: `deletePasskey(db, user.id, id)`（最後の 1 つは削除不可）
- レスポンス: `204 No Content`
- エラー: `401 unauthenticated`, `404 not_found`（不存在・他人所有）, `409 last_passkey`, `429 rate_limited`

---

#### ユーザー・映画情報系（`src/server/v1/routes/users.ts`, `movies.ts`）

##### 15. `GET /api/v1/users/{id}`
- 認証: Bearer 必須
- パスパラメータ: `id`（ユーザー ID）
- レスポンス (`200 OK`): `UserProfile`（`{ id, displayName, createdAt, checkinCount }`）
- エラー: `401 unauthenticated`, `404 not_found`

##### 16. `POST /api/v1/movies/preview`
- 認証: Bearer 必須 / レート制限: `WRITE_RATE_LIMITER` (`write:<userId>`)
- リクエストボディ: `{ "url": movieUrlSchema }`（https・`eiga.com` 配下のみ、ポート・認証情報不可、クエリ・ハッシュ除去）
- 処理: `getOrFetchMovie(db, url, c.env.MOVIE_CACHE_TTL_SECONDS)`
- OGP の取得はリダイレクト込みで最大 8 秒とし、応答の先頭 1 MiB を解析する。`imageUrl` は `eiga.com`・そのサブドメイン・`eiga.k-img.com` の HTTPS URL を採用し、該当する画像が無ければ `null` を返す。
- レスポンス (`200 OK`): `Movie`（`{ id, url, title, imageUrl, description }`）
- エラー: `400 invalid_request`, `401 unauthenticated`, `422 ogp_failed`, `429 rate_limited`

---

#### チェックイン・リアクション系（`src/server/v1/routes/checkins.ts`）

##### 17. `GET /api/v1/checkins`
- 認証: Bearer 必須
- クエリパラメータ:
  - `cursor`: `string`（任意、max 400）
  - `limit`: `integer`（任意、1〜50、既定 20）
  - `userId`: `string`（任意、min 1, max 100）
- 処理: `decodeCursor` → `listCheckins(db, { viewerId: user.id, cursor, limit, userId })`
- レスポンス (`200 OK`): `CheckinPage`（`{ items: Checkin[], nextCursor: string | null }`）
- エラー: `400 invalid_request`, `401 unauthenticated`

##### 18. `POST /api/v1/checkins`
- 認証: Bearer 必須 / レート制限: `WRITE_RATE_LIMITER` (`write:<userId>`)
- リクエストボディ（`checkinInputSchema` を再利用）:
  - `movieUrl`: `movieUrlSchema`（必須）
  - `theaterName`: `string`（必須、trim、1〜120 文字）
  - `watchedOn`: `string`（必須、`YYYY-MM-DD`、`1900-01-01`〜今日 JST）
  - `rating`: `integer | null`（任意、1〜5 または `null`、既定 `null`）
  - `review`: `string`（任意、trim、0〜2000 文字、既定 `""`）
- 処理: `createCheckin(db, { userId: user.id, input, movieCacheTtlSeconds: c.env.MOVIE_CACHE_TTL_SECONDS })`
- レスポンス (`201 Created`): `Checkin`
- エラー: `400 invalid_request`, `401 unauthenticated`, `422 ogp_failed`, `429 rate_limited`

##### 19. `GET /api/v1/checkins/{id}`
- 認証: Bearer 必須
- パスパラメータ: `id`（チェックイン ID）
- 処理: `getCheckin(db, id, user.id)`
- レスポンス (`200 OK`): `Checkin`
- エラー: `401 unauthenticated`, `404 not_found`

##### 20. `PATCH /api/v1/checkins/{id}`
- 認証: Bearer 必須・本人のみ / レート制限: `WRITE_RATE_LIMITER` (`write:<userId>`)
- パスパラメータ: `id`（チェックイン ID）
- リクエストボディ（`checkinUpdateSchema` を再利用。`movieUrl` は編集不可）:
  - `theaterName`: `string`（必須、trim、1〜120 文字）
  - `watchedOn`: `string`（必須、`YYYY-MM-DD`、`1900-01-01`〜今日 JST）
  - `rating`: `integer | null`（任意、1〜5 または `null`、既定 `null`）
  - `review`: `string`（任意、trim、0〜2000 文字、既定 `""`）
- 処理: `updateCheckin(db, { userId: user.id, checkinId: id, input })`
- レスポンス (`200 OK`): 更新後の `Checkin`
- エラー: `400 invalid_request`, `401 unauthenticated`, `403 forbidden`, `404 not_found`, `429 rate_limited`

##### 21. `DELETE /api/v1/checkins/{id}`
- 認証: Bearer 必須・本人のみ / レート制限: `WRITE_RATE_LIMITER` (`write:<userId>`)
- パスパラメータ: `id`（チェックイン ID）
- 処理: `deleteCheckin(db, { userId: user.id, checkinId: id })`（紐づくリアクションもカスケード削除）
- レスポンス: `204 No Content`
- エラー: `401 unauthenticated`, `403 forbidden`, `404 not_found`, `429 rate_limited`

##### 22. `POST /api/v1/checkins/{id}/reactions`
- 認証: Bearer 必須 / レート制限: `WRITE_RATE_LIMITER` (`write:<userId>`)
- パスパラメータ: `id`（チェックイン ID）
- リクエストボディ（`reactionInputSchema` を再利用）:
  - `emoji`: `emojiSchema`（必須、1〜32 文字、単一の RGI 絵文字。ZWJ 結合・肌色修飾・国旗を 1 つとして扱い、数字や `#` は拒否）
- 処理: `addReaction(db, { userId: user.id, checkinId: id, emoji })`（重複時は無視）
- レスポンス (`200 OK`): `{ "reactions": ReactionSummary[] }`
- エラー: `400 invalid_request`, `401 unauthenticated`, `404 not_found`, `429 rate_limited`

##### 23. `DELETE /api/v1/checkins/{id}/reactions/{emoji}`
- 認証: Bearer 必須 / レート制限: `WRITE_RATE_LIMITER` (`write:<userId>`)
- パスパラメータ:
  - `id`: チェックイン ID
  - `emoji`: 絵文字 1 文字（URL パスでは UTF-8 パーセントエンコードして送信。Hono がデコードした値を `emojiSchema` で検証）
- 処理: `removeReaction(db, { userId: user.id, checkinId: id, emoji })`
- レスポンス (`200 OK`): `{ "reactions": ReactionSummary[] }`
- エラー: `400 invalid_request`, `401 unauthenticated`, `404 not_found`, `429 rate_limited`

#### 全端末ログアウト（`src/server/v1/routes/me.ts`）

##### 24. `DELETE /api/v1/me/sessions`

- 認証は Bearer 必須。パラメータとリクエストボディは不要。OpenAPI の `operationId` は `revokeAllSessions`。
- 本人の全 Web セッション、全アプリトークン、未使用のパスキー追加チャレンジを同じ D1 バッチで削除する。アカウント、パスキー、投稿は保持する。
- 成功時は本文なしの `204 No Content`。呼び出し元を含め、失効前に発行されたセッションとトークンは以降 `401` になる。失効後に完了したパスキーログインでは、新しい認証情報を発行する。
- 未認証は `401 unauthenticated`（`WWW-Authenticate: Bearer`）、専用枠 `revoke:<userId>` の超過は `429 rate_limited`。いずれも失効処理は行わない。
- クライアントは `204` を受け取ったら、端末に保存したトークンを破棄してログイン画面に戻る。`401` の場合も保存済みトークンを破棄し、再ログインしてからの再実行を案内する。

---

## 7. OpenAPI 生成と契約固定

### 7.1 `src/server/v1/app.ts` と OpenAPI 設定

- パッケージ追加（`package.json`）:
  - `dependencies`: `"@hono/zod-openapi": "^1.6.3"`（`bsm_contents_club` と同版。Zod v4 対応）
  - `devDependencies`: `"tsx": "4.23.12"`（`bsm_contents_club` と同じ固定版）
  - `scripts`: `"openapi:generate": "tsx scripts/generate-openapi.ts"`
- `src/server/v1/app.ts`:
  - `OpenAPIHono<Env>` で `v1App` を構築し、`defaultHook` で Zod 検証失敗時に `{ error: result.error.issues[0]?.message ?? "入力内容が正しくありません", code: "invalid_request" }`（400）を返す。
  - セキュリティスキーム `bearerAuth` を登録:
    ```ts
    v1App.openAPIRegistry.registerComponent("securitySchemes", "bearerAuth", {
      type: "http",
      scheme: "bearer",
      description: "POST /api/v1/auth/register/verify または /login/verify で発行されるアプリ用アクセストークン",
    });
    ```
  - `getV1OpenApiDocument()` をエクスポート:
    ```ts
    export function getV1OpenApiDocument() {
      return v1App.getOpenAPIDocument({
        openapi: "3.0.3",
        info: {
          title: "Cinehako Mobile API",
          version: "1.0.0",
        },
        servers: [{ url: "/api/v1" }],
      });
    }
    ```
- **HTTP 非配信**: `/api/v1/openapi.json` エンドポイントは設けない。ネイティブアプリ側は Git にコミットされた `docs/api/openapi.json` を参照する。

### 7.2 Swift / Kotlin コード生成向けのスキーマ規約と注意点

`bsm_contents_club` と同様に、OpenAPI から Swift / Kotlin の型・クライアントコードを生成しやすい形状を維持し、`src/server/v1/openapi.test.ts` で自動検証する:

1. **nullable は使用箇所に置く**: `components.schemas` の各トップレベル定義に `nullable: true` を付けず、参照するプロパティ側で表現する。
2. **string enum は名前付きコンポーネントにする**: 例として `PasskeyDeviceType`（`["singleDevice", "multiDevice"]`）等を `#/components/schemas/<Name>` として登録し、インライン enum や `enum` 内への `null` / boolean 混入を禁止する。
3. **`allOf` の制限**: `allOf` は nullable な `$ref` ラッパー（`{ allOf: [{ $ref: "#/components/schemas/..." }], nullable: true }`）のみ許可する。
4. **OpenAPI でそのまま表現できない Zod スキーマの扱い**:
   - `movieUrlSchema`（`pipe` → `transform` → `refine` の連鎖）は、OpenAPI 上では通常の `type: "string"`（`format: "uri"` または文字列、`maxLength: 2048`）として出力し、https・`eiga.com` 配下のみ・クエリ/ハッシュ除去等の制約は `description` に明記する（OpenAPI の変換エラーや不正確なスキーマ出力を避ける）。
   - `emojiSchema`（Unicode v フラグ付きの `^\p{RGI_Emoji}$`）は、OpenAPI 3.0（ECMA-262 互換サブセット）や Swift/Kotlin 生成ツールで `v` フラグ構文が解釈できないため、**`pattern` を出力せず** `description` に「単一の RGI 絵文字（ZWJ 結合・肌色修飾・国旗を含む 1 絵文字）」と明記する。ランタイム検証自体は引き続き `src/shared/schemas.ts` の `movieUrlSchema` / `emojiSchema` を使用する。

### 7.3 生成スクリプトと一致検証テスト

- `scripts/generate-openapi.ts`:
  - `getV1OpenApiDocument()` を呼び、`JSON.stringify(doc, null, 2) + "\n"` で `docs/api/openapi.json` へ書き出す（親ディレクトリ `docs/api/` が無ければ自動作成）。
  - `tsconfig.json` の `include` に `"scripts/generate-openapi.ts"` を追加し、`npm run typecheck` の型検査対象に含める。
- `src/server/v1/openapi.test.ts`:
  - workerd（`@cloudflare/vitest-plugin`）環境で `docs/api/openapi.json` を静的 JSON import し、`JSON.parse(JSON.stringify(getV1OpenApiDocument()))` との完全一致を検証する（CI の `npm test` で自動実行）。
  - あわせて上記 7.2 の Swift / Kotlin 生成向け形状ルール（`nullable` 配置、名前付き enum、`allOf` 制約）を全ノード再帰検査する。

---

## 8. 変更対象ファイル一覧

### 新規作成

- `src/server/v1/app.ts`
- `src/server/v1/schemas.ts`
- `src/server/v1/middleware/require-app-token.ts`
- `src/server/v1/routes/auth.ts`
- `src/server/v1/routes/me.ts`
- `src/server/v1/routes/users.ts`
- `src/server/v1/routes/movies.ts`
- `src/server/v1/routes/checkins.ts`
- `src/server/services/auth.ts`
- `src/server/services/me.ts`
- `src/server/routes/well-known.ts`
- `src/server/lib/app-origins.ts`
- `scripts/generate-openapi.ts`
- `docs/api/openapi.json`
- `migrations/0001_*.sql`（および `migrations/meta/*`、`npm run db:generate` で生成・手書き禁止）
- テスト一式:
  - `test/webauthn-authenticator.ts`
  - `src/server/v1/auth.test.ts`
  - `src/server/v1/me.test.ts`
  - `src/server/v1/checkins.test.ts`
  - `src/server/v1/openapi.test.ts`
  - `src/server/lib/app-origins.test.ts`
  - `src/server/routes/well-known.test.ts`

### 変更

- `src/server/index.ts`
- `src/server/db/schema.ts`（`appTokens` 追加）
- `src/server/env.ts`（4 環境変数追加）
- `src/server/lib/webauthn.ts`（Hono Context / Cookie 依存の除去）
- `src/server/routes/auth.ts`（service 呼び出しの薄い形、挙動不変）
- `src/server/routes/me.ts`（service 呼び出しの薄い形、挙動不変）
- `src/server/routes/checkins.ts`（service 呼び出しの薄い形、挙動不変）
- `src/server/services/checkins.ts`（作成・編集・削除・リアクション追加/削除を抽出）
- `wrangler.jsonc`（`assets.run_worker_first` で API とアプリ連携ファイルを Worker へ転送）
- `package.json` / `package-lock.json`（`@hono/zod-openapi`、`tsx`、`openapi:generate`）
- `tsconfig.json`（`include` に `scripts/generate-openapi.ts` を追加）
- `test/setup.ts`（4 環境変数の型追加）
- `test/helpers.ts`（`createTestAppToken` 追加、`clearDatabase` に `app_tokens` 追加）
- `docs/specification.md`
- `README.md`

---

## 9. 受け入れ条件とテスト計画

### 9.1 受け入れ条件

1. Bearer トークンだけで v1 の全機能が Web と同じ挙動で使える
2. Cookie 方式と Bearer 方式が完全に分離されている（v1 は Cookie 無視、`/api/*` は Bearer 無視）
3. アプリからパスキーで新規登録・ログインでき、Web で作ったパスキーもアプリで使える
4. `/.well-known` の 2 ファイルが設定済みなら正しい JSON、未設定なら 404 を返す
5. `docs/api/openapi.json` が最新で、CI（`npm test`）が一致を検査する
6. 既存の Web API とテストが無修正で通る（2026-12-26 追加決定による Web 側への変更点は、書き込み系ルートへの `429 rate_limited` 追加と退会 `DELETE /api/me` の新設の 2 点のみ。追加の受け入れ条件は第 13 節参照）
7. `npm run typecheck` / `npm test` / `npm run build` がすべて通る

### 9.2 追加する自動テスト

#### (1) `src/server/v1/auth.test.ts`
- `*/options` が `{ challengeId, options }` を返し、`Set-Cookie`（`cl_challenge` 等）を付与しないこと
- `challengeId` 欠落で `400 invalid_request`
- `challengeId` が送られたうえでの不存在・期限切れ・再利用で `400 challenge_expired`
- `POST /api/v1/auth/login/options` はボディを読まないこと（空ボディや任意のボディでも `200`、エラーは `429 rate_limited` のみ）
- `kind` 違い（`authentication` チャレンジを `register/verify` へ渡す等）および新規登録/パスキー追加の取り違えの拒否
- 未登録パスキーで `401 unknown_passkey`
- 招待コード（`REGISTRATION_CODE`）設定時の不一致/未指定 `403 invalid_registration_code`、一致で `200`
- 招待コード未設定時は、`REGISTRATION_OPEN=true` で登録可、未指定で `403 invalid_registration_code`
- 認証系レート制限が Web の `auth:<IP>` と別枠（`auth:v1:<IP>`）でカウントされること（テスト間の IP 衝突を避けるため専用サブネット IP を使用）
- DB（`app_tokens`）には平文ではなく SHA-256 ハッシュのみ保存されること、トークンが `cat_` プレフィックス付きであること
- `DELETE /api/v1/auth/session` で有効なトークンは `204` で失効すること、期限切れトークンや無効トークンで `DELETE /api/v1/auth/session` および保護 API を呼ぶと `401 unauthenticated`（`WWW-Authenticate: Bearer` 付き）になること
- `lastUsedAt` の 1 時間間引きルール（1 時間以内は更新されず、1 時間以上経過後に更新されること）
- 認証境界の完全分離: Cookie のみで v1 呼び出し → `401`、Bearer のみで Web `/api/*` 呼び出し → `401`
- `/api/v1`、`/api/v1/`、`/api/v1/<未定義パス>` が未認証なら `401`、認証済みなら `404`（Web の `csrf()` / `requireUser` へ落ちない）
- v1 レスポンスにも `secureHeaders` と `Cache-Control: no-store` が付くこと
- 別オリジンの `Origin` ヘッダー付き JSON POST が v1 では `csrf()` に阻まれないこと（同時に Web `/api/*` の CSRF 保護は維持）

#### (2) WebAuthn 成功パス（`test/webauthn-authenticator.ts` + `src/server/v1/auth.test.ts` 等）
- ソフトウェア認証器 `test/webauthn-authenticator.ts`（WebCrypto の ES256 / P-256 鍵ペアを生成し、`clientDataJSON`・`authenticatorData`・DER 署名・`none` attestation の CBOR `attestationObject` を組み立てる）を実装する。
- `https://<RP_ID>`（iOS / Web 相当）および `android:apk-key-hash:...`（Android 相当）での新規登録成功（`201`）とログイン成功（`200`）。
- 許可リスト外の origin を持つレスポンスの拒否（`400 registration_failed` / `401 authentication_failed`）。
- `WEBAUTHN_RP_ID` 固定時、リクエスト先ホスト名が異なっていても（Preview URL 相当）設定済み RP ID と許可 origin で検証が成功すること。
- Web で作成したパスキーを使って v1 ログインが成功すること（およびその逆）。

#### (3) `src/server/lib/app-origins.test.ts`
- `ANDROID_CERT_SHA256` のパース・変換: コロン有無、大文字/小文字、カンマ区切り複数値、重複排除、不正値の除外と警告ログ。
- `android:apk-key-hash:` 形式の期待値一致。
- `resolveAppRelyingParty`: `WEBAUTHN_RP_ID` 設定時 / 未設定時それぞれの `rpID` と `origins`。

#### (4) `src/server/routes/well-known.test.ts`
- `/.well-known/apple-app-site-association`: `IOS_APP_IDS` 単数・複数設定時の JSON 形式・HTTP `200`・`Content-Type: application/json`・リダイレクトなし・`Cache-Control: public, max-age=300`、未設定時の `404` JSON。
- `/.well-known/assetlinks.json`: `ANDROID_PACKAGE_NAME` + `ANDROID_CERT_SHA256` 単数・複数設定時の JSON 形式（`relation` が `["delegate_permission/common.handle_all_urls", "delegate_permission/common.get_login_creds"]` の 2 要素であること）・HTTP `200`・`Content-Type: application/json`・リダイレクトなし・`Cache-Control: public, max-age=300`、いずれか未設定時または不正値のみ時の `404` JSON。

#### (5) `src/server/v1/me.test.ts`・`src/server/v1/checkins.test.ts`
- `GET/PATCH /api/v1/me`、パスキー一覧・追加（`POST /api/v1/me/passkeys/verify` が `201` で `GET /me/passkeys` と同一スキーマの `Passkey` メタ情報を返し、`publicKey` を含まないこと）・名前変更・削除（最後の 1 つ `409 last_passkey`、他人パスキー `404`）。
- `GET /api/v1/users/{id}`、`POST /api/v1/movies/preview`。
- `GET/POST/GET/{id}/PATCH/{id}/DELETE/{id}` のチェックイン CRUD、他人の編集・削除が `403 forbidden`、カーソルページング（同時刻の重複・欠落なし、`userId` 絞り込み）、鑑賞日範囲エラー `400`。
- リアクション追加・重複・取り消し（絵文字の UTF-8 パスエンコード、ZWJ 絵文字、不正文字 `400`）。

#### (6) `src/server/v1/openapi.test.ts`
- `getV1OpenApiDocument()` とコミット済み `docs/api/openapi.json` の完全一致。
- Swift / Kotlin コード生成向けの形状チェック（nullable 使用箇所配置、名前付き string enum、`allOf` 制約、`emoji` / `movieUrl` の扱い）。

#### (7) 既存テスト回帰
- `src/server/routes/auth.test.ts`、`me.test.ts`、`checkins.test.ts` を無修正で全件パスさせる。

### 9.3 手動・E2E 検証（Antigravity 担当）

- `wrangler dev`（または Preview 環境）で `/.well-known/apple-app-site-association` および `/.well-known/assetlinks.json` へアクセスし、SPA の `index.html` ではなく正しい JSON（または未設定時 `404` JSON）が返ることを実動確認する。

---

## 10. リスクと運用・承認事項

### 10.1 リスク一覧

1. **RP ID 固定とドメイン変更リスク**: `workers.dev` のサブドメイン変更・Worker 名変更・独自ドメイン移行により RP ID が変わると、既存パスキーが全員使えなくなる。サブドメイン確定まで `WEBAUTHN_RP_ID` は未設定にする。
2. **Android 証明書フィンガープリントの取り違え**: Play App Signing 配布鍵・アップロード鍵・debug 鍵がそれぞれ異なるため、抜け漏れがあると本番または開発ビルドでパスキー検証が失敗する。
3. **AASA の Apple CDN キャッシュ**: 本番変更の反映に遅延が生じる。開発時は `?mode=developer` + 開発署名 + 実機「Associated Domains Development」ON を使用する。
4. **service 抽出によるリグレッション**: 既存 Web テストを先に流し、段階的に移行して挙動不変を確認する。
5. **OpenAPI で表現できないスキーマ**: `movieUrlSchema` と `emojiSchema` はランタイム検証を維持しつつ、OpenAPI には `pattern` を出さず説明文で制約を記載する。
6. **端末紛失時のトークン失効手段**: 手元で使えるパスキーを確保し、紛失端末や見覚えのないパスキーを削除したうえで、Web の設定画面または `DELETE /api/v1/me/sessions` から全端末をログアウトする。同期パスキーを使っている場合は、紛失端末のロックや消去も行う。端末一覧と個別失効 API は後続課題。
7. **レート制限の IP 共有（CGNAT）**: モバイル回線では複数ユーザーが同一 IP を共有しうる。`rate_limited` ログを観測して後日調整する。
8. **`/.well-known/*` の公開情報**: Team ID / Bundle ID / パッケージ名 / 証明書 SHA-256 フィンガープリントは公開前提の識別子であり秘密情報ではない。
9. **ミドルウェア順序の誤りによる認証抜け**: `src/server/index.ts` と `v1App` のマウント順・境界を網羅テスト（`/api/v1`、`/api/v1/`、未定義パス、Cookie/Bearer 分離）で防ぐ。

### 10.2 ユーザー承認が必要な事項・未確定の入力

#### ユーザー承認が必要な事項
- `main` へのマージ・push、本番デプロイ、リモート D1 マイグレーション（`app_tokens` テーブル追加）
- 公開面の追加（`/api/v1/*`、`/.well-known/*`）— デプロイ承認時に併せて確認
- 仕様書（`docs/specification.md`）の更新（アプリトークン 90 日固定、アプリからの新規登録）— デプロイ前に承認
- `workers.dev` 運用に伴うドメイン固定リスクの念押し
- ※ 新規バインディング追加なしのため、費用増なし

#### 未確定の入力（すべて環境変数で後から設定可能）
- `workers.dev` のサブドメイン名（`WEBAUTHN_RP_ID`）
- iOS の Team ID と Bundle ID（`IOS_APP_IDS`）
- Android のパッケージ名（`ANDROID_PACKAGE_NAME`）と証明書 SHA-256 フィンガープリント（`ANDROID_CERT_SHA256`）

---

## 11. 外部仕様の公式原文確認結果・根拠 URL 一覧

| 確認項目 | 確認結果 | 根拠 URL |
|---|---|---|
| Apple AASA `webcredentials` 形式・`Content-Type`・署名・サイズ | `{"webcredentials":{"apps":["<TeamID>.<BundleID>", ...]}}`、HTTPS、`Content-Type: application/json`、拡張子なし、リダイレクト不可、非署名プレーン JSON、非圧縮 128 KB 以下 | https://developer.apple.com/documentation/xcode/supporting-associated-domains <br> https://developer.apple.com/documentation/authenticationservices/supporting-passkeys |
| Apple CDN と `?mode=developer` 条件 | iOS 14+ / macOS 11+ は Apple CDN (`app-site-association.cdn-apple.com`) 経由。`?mode=developer` は「Development-signed プロファイル」かつ「実機の設定 > デベロッパ > Associated Domains Development を ON」で有効（提出時は除去） | https://developer.apple.com/documentation/xcode/supporting-associated-domains |
| Android `assetlinks.json` 形式と配信要件 | HTTPS、`Content-Type: application/json`、リダイレクトなし HTTP `200 OK`。パスキー利用時のドメイン所有権検証のため `relation` に `delegate_permission/common.handle_all_urls` と `delegate_permission/common.get_login_creds` の 2 要素を併記（第 12 節 #1 参照） | https://developer.android.com/identity/credential-manager/prerequisites <br> https://developer.android.com/identity/passkeys/create-passkeys |
| Google Statement List API | `GET https://digitalassetlinks.googleapis.com/v1/statements:list?source.web.site=https://<host>&relation=<relation>` で Google 側の取得・解釈を検証可能 | https://developers.google.com/digital-asset-links/v1/statements |
| `workers.dev` の Public Suffix List 収載 | `public_suffix_list.dat` の Private Domains（Cloudflare, Inc.）に `workers.dev` が収載。`workers.dev` 自体は RP ID 不可、`cinehako.<サブドメイン>.workers.dev` は RP ID 可 | https://publicsuffix.org/list/public_suffix_list.dat <br> https://github.com/publicsuffix/list/blob/main/public_suffix_list.dat |
| WebAuthn RP ID 規則と Related Origin Requests | RP ID は有効なドメイン文字列で effective domain 一致または registrable domain suffix（Public Suffix 不可）。ROR (`/.well-known/webauthn`) は Web ブラウザ間向けであり、ネイティブアプリは AASA / `assetlinks.json` で RP ID に直接紐づく | https://www.w3.org/TR/webauthn-3/#rp-id <br> https://www.w3.org/TR/webauthn-3/#sctn-validating-origin |
| `@simplewebauthn/server` `expectedOrigin` 配列 | `string \| string[]` を受理（設計判断時に Opus が型定義確認済み） | https://simplewebauthn.dev/docs/packages/server |

---

## 12. 決定事項（2026-12-21 architect）

外部仕様の公式原文確認および現行コードとの照合で挙がった 4 点、ならびに実装中に確認した 2 点について、Sonnet（`architect`）が以下のとおり決定し、本書本文へ反映した。

1. **Android `/.well-known/assetlinks.json` の `relation` 配列**
   - **決定**: `delegate_permission/common.handle_all_urls` と `delegate_permission/common.get_login_creds` の **2 要素を併記**する。配信は `Content-Type: application/json`、HTTP `200`、リダイレクトなし。
   - **理由・補足**: Android / Google の Credential Manager・Passkeys 公式ドキュメントでパスキーのドメイン所有権検証に `handle_all_urls` の併記が求められているため。`handle_all_urls` はサーバー側の許可宣言にとどまり、アプリ側の `intent-filter` に `autoVerify="true"` を記述しない限り URL は横取りされない。**アプリ側で `autoVerify` を付けるかは別途判断する**。
2. **`POST /api/v1/me/passkeys/verify` の成功レスポンス**
   - **決定**: `201 Created` で、登録した **`Passkey` のメタ情報**を返す（`GET /api/v1/me/passkeys` の一覧要素と同じスキーマ。`publicKey` などは含めない）。
   - **理由**: ネイティブアプリ側で追加直後のパスキー情報を追加のリクエストなしで画面反映でき、OpenAPI による型生成とも整合するため（Web の `POST /api/me/passkeys/verify` は既存互換のため変更しない）。
3. **`DELETE /api/v1/auth/session` の期限切れトークン時の応答**
   - **決定**: 期限切れトークンでも **`401 unauthenticated`** を返す（有効なトークンで成功したときのみ `204 No Content`）。
   - **理由・補足**: 他の保護 API と同様に `requireAppToken` で統一的に認証境界を保つため。クライアントは `401` を「すでにログアウト済み」とみなしてローカルのトークンを破棄すればよく、期限切れ行はログイン時の掃除処理で削除される。
4. **`tsconfig.json` の `include` への `scripts/generate-openapi.ts` 追加**
   - **決定**: `tsconfig.json` の `include` に `scripts/generate-openapi.ts` を追加し、`npm run typecheck` の対象にする（第 8 節の変更ファイル一覧にも `tsconfig.json` を追加済み）。
   - **理由**: CI で実行される `npm run typecheck` で OpenAPI 生成スクリプトの型不整合を自動検知できるようにするため。
5. **`challengeId` 欠落時のエラーコードと `consumeChallenge` 等の型**
   - **決定**: `challengeId` の欠落は他の必須項目と同じく **`400 invalid_request`** とする。`400 challenge_expired` は `challengeId` が送られたうえで不存在・期限切れ・再利用・`kind` 不一致のときにのみ返す。`consumeChallenge`、`finishRegistration`、`finishAuthentication` の `challengeId` の型は `string` とする。
   - **補足**: Web 側（`src/server/routes/auth.ts` の `takeChallengeCookie`）はチャレンジ Cookie（`cl_challenge`）の欠落時に従来どおり `400 challenge_expired` を返す。
6. **`POST /api/v1/auth/login/options` のリクエストボディとエラー応答**
   - **決定**: サーバーはリクエストボディを読まない。OpenAPI には空オブジェクト（`{}`）のボディを任意（`required: false`）で記載し、クライアントは `{}` を送る。エラーは **`429 rate_limited` のみ**とする。

---

## 13. 2026-12-26 追加決定

Sonnet（`architect`）が決定した「書き込みレート制限の拡大」と「退会（アカウント削除）」を以下に記録する。v1 初版時の「Web API は一切変えない・新機能は追加しない」方針に対する API 仕様上の変更点は、Web・v1 双方への **書き込み系 `429` 追加** と **退会 `DELETE /api/me`・`DELETE /api/v1/me` の新設** の 2 点のみである。あわせて、ユーザー承認により追加した「期限切れ Web セッションの掃除」（Web 側の内部動作であり API の挙動は不変）も記録する。

### 13.1 書き込みレート制限の拡大

- **バインディング・キー**: 既存の `WRITE_RATE_LIMITER` / キー `write:<userId>`（30 回 / 60 秒、Web・v1 合算）をそのまま利用する（新規バインディングなし）。
- **追加対象（Web・v1 両方）**:
  - `DELETE /checkins/:id`
  - `DELETE /checkins/:id/reactions/:emoji`
  - `PATCH /me`
  - `POST /me/passkeys/options`、`POST /me/passkeys/verify`
  - `PATCH /me/passkeys/:id`、`DELETE /me/passkeys/:id`
  - 新設 `DELETE /me`
  - `GET` 系およびログアウト（`DELETE /auth/session`）は対象外。
- **Web 側の実装方針**: 各ハンドラー先頭で `enforceRateLimit` を実行する。`POST /api/me/passkeys/verify` は `parseJson` と `takeChallengeCookie` より前に実行し、超過時にチャレンジが消費されないようにする。
- **v1 側の実装方針**: 各ルート定義に `middleware: writeLimit` と `429: rateLimited` を追加し、`npm run openapi:generate` で `docs/api/openapi.json` を再生成する。

### 13.2 退会（アカウント削除）

- **エンドポイント**: `DELETE /api/me`（Web）および `DELETE /api/v1/me`（v1、`operationId: deleteMe`）。リクエストボディなし、成功 `204 No Content`、未認証 `401`、レート制限超過 `429`。
- **サービス層（`src/server/services/me.ts`）**: `deleteAccount(db, userId): Promise<void>` を追加する。`db.batch` で `auth_challenges`（`userId` 一致）と `users` を削除し、関連テーブルは FK cascade 削除に委ねる。構造化ログに `event: "account_deleted"` を出力する（`checkin_created` と同形）。DB スキーマ変更およびマイグレーションは不要。
- **Web の Cookie 処理**: 削除後に既存の `destroySession(c, db)` を再利用して `cl_session` を削除し、`cl_challenge`（`path: "/api"`）も削除する。`requireUser` がセッション延長の `Set-Cookie` を出力する場合も、最終的に削除が勝つこと。
- **失効・削除範囲**:
  - 全端末の Web セッションおよびアプリトークンが失効する（以降の呼び出しは `401`）。
  - 削除されるもの: 本人の `users` / `passkeys` / `sessions` / `app_tokens` / `auth_challenges`、本人のチェックインとそこに付いた全員のリアクション、他人のチェックインへの本人のリアクション。
  - 残るもの: 他人のアカウント・チェックイン、および `movies`。
  - D1 のバックアップが存在しうるため、画面・文書にはバックアップまで含めた消去を保証する表現は記載しない。
- **確認方式と残存リスク**: 確認は文字入力のみとし、パスキー再認証は採らない（ログイン中であれば追加認証なしでパスキーを追加できるため、退会のみに再認証を付けても乗っ取り対策にならないため）。残存リスクとして、盗まれたセッション/トークンやロックされていない端末から退会操作ができる点を受容する。
- **Web 画面（`settings.tsx` / `client.ts`）**:
  - `settings.tsx` に「退会」カードを配置し、ダイアログに「自分の投稿・それに付いた他の人のリアクション・自分のリアクションが消える」「取り消せない」「端末に残ったパスキーは端末の設定から削除する」を表示する。
  - 「退会」と入力（`trim` 後一致）したときのみ実行可能とする。`AlertDialogAction` ではなく通常の `Button` を使い、処理中は無効化する。
  - 成功時は `queryClient.clear()` → `/login` へ移動 → トースト表示。
  - `client.ts` に `deleteAccount: () => del<void>("/api/me")` を追加する。
- **競合の扱い**: 認証通過後に退会が割り込んだ `INSERT` は FK 違反の `500` になりうるが、孤立行は残らないため専用処理は入れない。

### 13.3 期限切れ Web セッションの掃除

- `src/server/lib/session.ts` の `createSession` で、新しいセッションの `INSERT` と同じ `db.batch` 内で `expiresAt <= now` の `sessions` を全ユーザー分削除する（`issueAppToken` と同じ方式。対象は Web の新規登録・ログイン時）。
- Web 側の内部動作であり、API の挙動・Cookie 仕様・有効期限（30 日 / 残り 15 日で延長）は変えない。スキーマ・インデックス・マイグレーションも変更しない。

### 13.4 追加の受け入れ条件とテスト方針

#### 受け入れ条件
1. 対象の全操作が Web・v1 で `429 rate_limited` になり、そのときデータもチャレンジも変化しない。
2. 退会は `204`。本人の `users` / `passkeys` / `sessions` / `app_tokens` / `checkins` / `reactions` / `auth_challenges` が 0 件。
3. 他ユーザーの投稿・アカウントと `movies` は残る。
4. 退会後は別端末の Cookie も Bearer も `401`。
5. Web 応答は `cl_session` を失効させる。
6. 「退会」と入力するまで画面から実行できない。
7. 既存テストは無修正で通り（例外: 退会 API の追加に伴う `src/server/v1/openapi.test.ts` の操作数 22→23）、`npm run typecheck`・`npm test`・`npm run build` が成功する。

#### 追加テスト（既存テストは上記の操作数を除き変更せず追記のみ）
- **制限**: `WRITE_RATE_LIMITER` を `success: false` のスタブにし、対象操作を表形式で Web・v1 とも確認する（30 回ループは使わない）。キーが `write:<userId>` であること、`verify` で制限超過時に `auth_challenges` の行が残ること。
- **退会**: 本人と他人、双方向リアクション、複数セッション、アプリトークン、チャレンジを用意し、削除後に各テーブルを直接確認する。未認証 `401`、別オリジンからの Web `DELETE` の CSRF 拒否（`403`。Hono の `csrf()` の実挙動に合わせて確認）、セッション延長時も Cookie が消えること、存在しない `userId` への `addPasskey` が失敗すること。
- **期限切れ Web セッションの掃除**: 期限切れの行（他ユーザー分を含む）がログイン時に消え、有効な行（他ユーザー・同一ユーザーの別端末）は残ること。
