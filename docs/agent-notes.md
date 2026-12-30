# Agent Notes(委任先の完了報告)

Codex / Antigravity は、委任された作業の完了時にここへ追記する。
新しい報告を末尾に足し、過去の報告は書き換えない。

## 報告の書式

```markdown
## YYYY-MM-DD <作業名>(担当: Codex | Antigravity)

- 依頼内容:
- 変更したファイル:
- 実行した検証と結果:(実行していない検証は「未実行」と書く)
- 未確認事項・残課題:
```

## 2026-12-21 モバイルアプリ向け API v1 設計書清書・外部仕様調査(担当: Antigravity)

- 依頼内容: Sonnet(`architect`)の設計判断 `.agent-input/mobile-api-architect.md` を、前例 `bsm_contents_club/docs/mobile-api-design.md` の構成を参考に、実装者(Codex)がそのまま実装できる粒度の日本語設計書 `docs/mobile-api-design.md` に清書する。あわせて現行 `cinemalog` コード(`src/server/**`、`docs/specification.md`)との整合確認、および設計判断中の外部仕様(Apple AASA・CDN・`?mode=developer`、Android `assetlinks.json`・Statement List API、`workers.dev` の PSL 収載、WebAuthn RP ID 規則・ROR)の公式原文確認を行う。
- 作成・変更したファイル:
  - `docs/mobile-api-design.md`(新規作成)
  - `docs/agent-notes.md`(本完了報告を末尾に追記)
- 確認した外部仕様とその結果:
  - **Apple `apple-app-site-association`(AASA)**: `{"webcredentials":{"apps":["<TeamID>.<BundleID>", ...]}}`、HTTPS、`Content-Type: application/json`、拡張子なし、リダイレクト不可(`200 OK` 直接返却)、非署名プレーン JSON、非圧縮 128 KB 以下で設計判断と一致。iOS 14+ / macOS 11+ は Apple CDN (`app-site-association.cdn-apple.com`) 経由となり、開発時の `?mode=developer` は「Development-signed プロビジョニングプロファイルでの署名」かつ「実機の 設定 > デベロッパ > Associated Domains Development を ON」で有効(App Store 提出時は除去)。
    - 根拠: https://developer.apple.com/documentation/xcode/supporting-associated-domains / https://developer.apple.com/documentation/authenticationservices/supporting-passkeys
  - **Android `assetlinks.json`・Statement List API**: HTTPS、`Content-Type: application/json`、リダイレクトなし `200 OK`、`robots.txt` 非ブロック。Google Statement List API は `GET https://digitalassetlinks.googleapis.com/v1/statements:list?source.web.site=https://<host>&relation=<relation>` で確認可能。Play App Signing の配布鍵・アップロード鍵・debug 鍵の併用も一致。**ただし、パスキー利用時は `delegate_permission/common.get_login_creds` に加えて `delegate_permission/common.handle_all_urls` を `relation` に併記する必要がある旨が公式ドキュメントに記載されており、設計判断と食い違いあり**(下記要確認事項 #1)。
    - 根拠: https://developer.android.com/identity/credential-manager/prerequisites / https://developer.android.com/identity/passkeys/create-passkeys / https://developers.google.com/digital-asset-links/v1/statements
  - **`workers.dev` と Public Suffix List(PSL)**: `public_suffix_list.dat` の Private Domains(Cloudflare, Inc. セクション)に `workers.dev` が単独収載されていることを確認。`workers.dev` 自体は RP ID にできないが、`cinemalog.<サブドメイン>.workers.dev` は有効な RP ID として利用可能で設計判断と一致。
    - 根拠: https://publicsuffix.org/list/public_suffix_list.dat
  - **WebAuthn RP ID 規則・Related Origin Requests(ROR)**: RP ID は有効なドメイン文字列で、呼び出し元オリジンの effective domain 一致または registrable domain suffix(Public Suffix 不可)でなければならない。ROR (`/.well-known/webauthn`) は Web ブラウザ間向けであり、ネイティブアプリ(iOS `ASAuthorization` / Android Credential Manager)は AASA / `assetlinks.json` で RP ID ドメインに直接紐づける仕組みのため、ドメイン変更時にネイティブアプリへ ROR で代替することはできない(設計判断の見立てと一致)。
    - 根拠: https://www.w3.org/TR/webauthn-3/#rp-id / https://www.w3.org/TR/webauthn-3/#sctn-validating-origin
- 要確認事項(`docs/mobile-api-design.md` 第 12 節にも記載、設計判断は未変更):
  1. **【外部仕様との食い違い】Android `/.well-known/assetlinks.json` の `relation` 配列**: 設計判断は `["delegate_permission/common.get_login_creds"]` のみだが、Android / Google の Credential Manager・Passkeys 公式ドキュメントではパスキーのドメイン所有権検証に `delegate_permission/common.handle_all_urls` の併記が必須とされている。実装前に 2 要素へ拡張するか確認が必要。
  2. **【細部確認】`POST /api/v1/me/passkeys/verify` のレスポンスボディ**: 設計判断に明記がないため現行 Web 準拠の `201`(ボディなし)として記載した。登録済み `Passkey` JSON を返す必要があるか確認。
  3. **【細部確認】`DELETE /api/v1/auth/session` に期限切れトークンが渡されたときの応答**: 設計判断およびテスト項目に従い `requireAppToken` 配下(`401`)として整理したが、前例 `bsm_contents_club` のように期限切れでも削除して `204` にする必要がないか確認。
  4. **【細部確認】`tsconfig.json` の `include`**: 現行 `tsconfig.json` には `scripts/` が含まれていないため、`scripts/generate-openapi.ts` を `npm run typecheck` の対象に含めるか確認。
- 実行した検証と結果:
  - 現行コード(`src/server/**`, `src/shared/**`, `wrangler.jsonc`, `package.json`, `test/**`, `docs/specification.md`)との突き合わせ確認を実施(アプリコード未変更のためテスト・ビルドは未実行)。

## 2026-12-21 モバイルアプリ向け API v1 設計書へ architect 追加決定 4 点を反映(担当: Antigravity)

- 依頼内容: `docs/mobile-api-design.md` 第 12 節の要確認事項 4 点に対する Sonnet(`architect`)の決定を本文該当箇所へ反映し、第 12 節を「決定事項(2026-12-21 architect)」へ更新する。
- 変更したファイル:
  - `docs/mobile-api-design.md`(第 2.2 節、第 3.3 節、第 5.4 節、第 6.4 節、第 7.3 節、第 8 節、第 9.2 節、第 11 節、第 12 節を更新)
  - `docs/agent-notes.md`(本完了報告を末尾に追記)
- 反映した決定事項:
  1. `/.well-known/assetlinks.json` の `relation` を `delegate_permission/common.handle_all_urls` と `delegate_permission/common.get_login_creds` の 2 要素併記に変更。`handle_all_urls` は許可宣言にとどまりアプリ側 `intent-filter` に `autoVerify="true"` を書かない限り URL は横取りされない旨および「アプリ側で `autoVerify` を付けるかは別途判断」を明記。配信要件(`Content-Type: application/json`、HTTP `200`、リダイレクトなし)とテスト観点を更新。
  2. `POST /api/v1/me/passkeys/verify` の成功応答を `201 Created` + 登録した `Passkey` メタ情報(`GET /me/passkeys` と同一スキーマ、公開鍵等なし)に変更。`services/me.ts` (`addPasskey`) とテスト観点を更新。
  3. `DELETE /api/v1/auth/session` は期限切れトークンでも `401`(成功時のみ `204`)、クライアントは `401` を「すでにログアウト済み」とみなしてローカルのトークンを破棄し、期限切れ行はログイン時の掃除で削除される旨を明記。
  4. `tsconfig.json` の `include` に `scripts/generate-openapi.ts` を追加して `typecheck` 対象にする旨を第 7.3 節および第 8 節の変更ファイル一覧に追加。
- 実行した検証と結果:
  - `docs/mobile-api-design.md` 内の残存表現・整合確認を実施(ドキュメントのみの更新のためテスト・ビルドは未実行)。
- 未確認事項・残課題:
  - なし(要確認事項 4 点はすべて決定済み。未確定の環境変数 4 種と本番デプロイ等のユーザー承認事項は第 10.2 節に整理済み)。

## 2026-12-21 モバイルアプリ向け API v1 実装と検証（担当 Codex）

- 依頼内容は、`docs/mobile-api-design.md` と architect の追加決定に沿ったサーバー API v1 の実装、テストコード作成、ローカル検証。
- 変更したファイル
  - 共有サービスと Web API — `src/server/lib/webauthn.ts`、`src/server/services/auth.ts`、`src/server/services/me.ts`、`src/server/services/checkins.ts`、`src/server/routes/auth.ts`、`src/server/routes/me.ts`、`src/server/routes/checkins.ts`
  - v1 — `src/server/index.ts`、`src/server/env.ts`、`src/server/v1/app.ts`、`src/server/v1/schemas.ts`、`src/server/v1/middleware/require-app-token.ts`、`src/server/v1/routes/auth.ts`、`src/server/v1/routes/me.ts`、`src/server/v1/routes/users.ts`、`src/server/v1/routes/movies.ts`、`src/server/v1/routes/checkins.ts`
  - アプリ連携 — `src/server/lib/app-origins.ts`、`src/server/routes/well-known.ts`、`wrangler.jsonc`
  - D1 — `src/server/db/schema.ts`、`migrations/0001_wet_chat.sql`、`migrations/meta/0001_snapshot.json`、`migrations/meta/_journal.json`
  - OpenAPI と設定 — `scripts/generate-openapi.ts`、`docs/api/openapi.json`、`tsconfig.json`、`package.json`、`package-lock.json`
  - テスト — `src/server/lib/app-origins.test.ts`、`src/server/routes/well-known.test.ts`、`src/server/v1/auth.test.ts`、`src/server/v1/me.test.ts`、`src/server/v1/checkins.test.ts`、`src/server/v1/openapi.test.ts`、`test/helpers.ts`、`test/setup.ts`、`test/webauthn-authenticator.ts`
  - 完了報告 — `docs/agent-notes.md`
- 実行した検証と結果
  - `npm test` は作業前とサービス抽出後に各 3 ファイル・51 件成功。既存の Web API テスト 3 ファイルに差分なし。
  - `npm run db:generate` はマイグレーション 1 本を生成。SQL を確認し、`app_tokens` の作成とインデックス 3 本であることを確認。
  - `npm run db:migrate:local` はローカル D1 に 1 本適用し、Wrangler の報告で 5 コマンド成功。
  - `npm test -- src/server/v1` は OpenAPI 一致テスト追加前の時点で 3 ファイル・32 件成功。`npm test -- src/server/lib/app-origins.test.ts src/server/routes/well-known.test.ts` は 2 ファイル・15 件成功。
  - 最終 `npm run typecheck` は成功。最終 `npm test` は 9 ファイル・103 件成功（既存 51 件、追加 52 件）。
  - `npm run build` は Worker と SPA のビルドに成功。
  - `npm run openapi:generate` は成功。生成 JSON の再生成前後の SHA-256 が一致し、テストでも全体の一致を確認。
  - `npx wrangler deploy --dry-run` は成功。初回の終了コードは 0 で、既定ログパスへの書き込みだけがサンドボックスで拒否された。ログ出力先を `/private/tmp` に指定した再実行でも成功。
  - `git diff --check` は成功。依存インストール時に npm が high レベルの脆弱性を 4 件と表示した。内訳と今回の依存追加との関係は未確認。
- 設計書との相違は architect が追加で確定した 2 点。必須の `challengeId` の欠落は `400 invalid_request`、ID が送られた上での不存在・期限切れ・再利用・kind 不一致は `400 challenge_expired` とした。`POST /api/v1/auth/login/options` は OpenAPI で空オブジェクトの任意ボディを記載し、サーバー側でボディを読まない。Web はチャレンジ Cookie の欠落時に従来の `challenge_expired` を返す。設計書への追加決定の反映は依頼側の担当。
- 未確認事項は設計書 9.3 節の Antigravity による配信 E2E、iOS・Android 実機、Swift・Kotlin のクライアント生成、本番の設定と動作。今回の検証はローカルまで。

## 2026-12-21 モバイルアプリ向け API v1 実装反映とドキュメント更新(担当: Antigravity)

- 日付: 2026-12-21
- 担当: Antigravity(ドキュメント作成)
- 依頼内容: Codex によるモバイルアプリ向けサーバー API v1 の実装と `docs/api/openapi.json` を正とし、実装中に Sonnet(`architect`)が決定した 2 点(`challengeId` 欠落の `400 invalid_request` 化・`consumeChallenge` 等の型 `string` 化、`POST /api/v1/auth/login/options` のボディ非読取・任意 `{}`・エラー `429 rate_limited` のみ)を `docs/mobile-api-design.md` に反映するとともに、`docs/specification.md` および `README.md` にアプリ向け API v1・アプリトークン・`/.well-known/*`・環境変数・OpenAPI 運用等を追記する。
- 変更したファイル:
  - `docs/mobile-api-design.md`(冒頭、2.1・2.4・5.1・6.1・6.4・9.2・12 節を更新し、architect 追加決定 2 点を反映)
  - `docs/specification.md`(1・2・3.1・3.5・4・5・7 節にアプリ向け API v1、アプリトークン 90 日固定・延長なし、アプリからの新規登録・招待コード条件、`/.well-known` 2 ファイル、`app_tokens`、関連環境変数 4 種を追記)
  - `README.md`(冒頭リンク、開発コマンド表に `npm run openapi:generate`、「モバイルアプリ向け API v1 とパスキー設定」節に `docs/api/openapi.json` の位置づけ・4 環境変数と `wrangler.jsonc` の `vars` 設定・パスキー設定手順・`workers.dev` サブドメインおよび Worker 名変更時の注意、ディレクトリ構成を追記)
  - `docs/agent-notes.md`(本完了報告を末尾に追記)
- 実装と設計書の食い違い:
  - architect の追加決定 2 点(`challengeId` 欠落時のエラーコード・型、および `POST /api/v1/auth/login/options` のボディ扱い)は本作業で設計書へ反映済み。
  - そのほか実装・`docs/api/openapi.json` と設計書の突き合わせで確認した微差(設計内容自体は整合):
    1. **OpenAPI とランタイム Zod 検証の粒度差(`RegistrationResponseJSON` / `AuthenticationResponseJSON`)**: `docs/api/openapi.json` ではクライアント向けに `response.attestationObject`(登録)および `response.authenticatorData` / `response.signature`(ログイン)を `required` としているが、サーバーのランタイム Zod 検証(`src/server/lib/webauthn.ts` の `credentialResponseSchema`)は `response.clientDataJSON` のみを検証し、残りは `@simplewebauthn/server` に委ねている(`src/server/v1/schemas.ts` に意図のコメントあり)。そのため該当フィールド欠落時は `400 invalid_request` ではなく `400 registration_failed` / `401 unknown_passkey` 等になる。
    2. **`POST /api/v1/auth/login/verify` の `401` 応答と `WWW-Authenticate: Bearer`**: `src/server/v1/app.ts` の `v1App.onError` がすべての `401`(`ApiError` は `HTTPException` 継承)に `WWW-Authenticate: Bearer` を付与しており、`docs/api/openapi.json` の `/auth/login/verify` の `401`(`unknown_passkey` / `authentication_failed` / `unknown_user`)にも同ヘッダーが記載されている。設計書 2.2 節(「`401` レスポンスに `WWW-Authenticate: Bearer` を付与する」)および 2.4 節と一致しているが、6.1 節エラーコード表では `unauthenticated` 行のみに括弧書きしている。
- 実行した検証と結果:
  - 実装コード(`src/server/v1/**`, `src/server/lib/webauthn.ts`, `src/server/lib/app-origins.ts`, `src/server/routes/well-known.ts`, `src/server/routes/auth.ts`, `src/server/routes/me.ts`, `src/server/services/**`, `src/server/index.ts`, `src/server/env.ts`, `src/server/db/schema.ts`, `scripts/generate-openapi.ts`, `docs/api/openapi.json`, `wrangler.jsonc`, `package.json`, `tsconfig.json`)との突き合わせおよび `git status` / `git diff --check` を実施(ドキュメントのみの更新のためテスト・ビルドは未実行)。
- 未確認事項・残課題:
  - なし(事前レビュー・動作確認・最終レビュー・commit / push は後続工程)。


## 2026-12-21 モバイルアプリ向け API v1 事前レビュー・動作確認(担当: Antigravity)

- 判定: **合格**（重大度 高・中の指摘なし。低の補足指摘 3 件はいずれもリリースブロッカーではない）
- 依頼内容: ブランチ `feature/mobile-api` の未コミット変更すべて（サーバー API v1、`/.well-known` 配信、OpenAPI 生成、テスト、ドキュメント）について、実装担当（Codex）とは独立した立場で `docs/mobile-api-design.md`（第 12 節の確定決定事項を含む）に照らしたコードレビュー・ローカル動作確認・ドキュメント整合確認を行う。
- 変更したファイル:
  - `docs/agent-notes.md`（本レビュー結果を末尾に追記のみ。コード・他ドキュメントは未変更）
- コードレビュー結果（観点 (a)〜(g)）:
  - (a) **Cookie / Bearer 分離**: 適合。`src/server/v1/middleware/require-app-token.ts` は `Authorization: Bearer` のみを読み Cookie を読まない。`src/server/middleware/require-user.ts` は `cl_session` Cookie のみを読み Bearer を読まない。`src/server/index.ts` で `app.route("/api/v1", v1App)` を `skipV1(csrf())`・`skipV1(requireUser)` の前に配置。
  - (b) **`/api/v1` 配下の認証漏れ**: 適合。`src/server/v1/app.ts` で公開 5 ルート（`GET /auth/config`、`POST /auth/register/{options,verify}`、`POST /auth/login/{options,verify}`）の直後に `v1App.use("*", requireAppToken)` を配置し、残り 17 ルートとフォールバック `v1App.all("*")`（404 JSON）を保護。`/api/v1`・`/api/v1/`・未定義パス・未定義メソッドは未認証 401（`WWW-Authenticate: Bearer` 付き）・認証済み 404 となり Web 側へ落ちない。`secureHeaders` と `Cache-Control: no-store` は `/api/*` 全体（Web・v1）に適用され、`/.well-known/*` には適用されない。
  - (c) **トークンの保存・期限・失効**: 適合。`cat_` + 32 バイト base64url、`app_tokens.token_hash` には SHA-256 hex のみ保存（平文保存・ログ出力なし）。有効期限 90 日固定（延長なし）、期限切れ（`expiresAt <= now`）は 401。`lastUsedAt` は初回および 1 時間以上経過時のみ更新。`issueAppToken` で期限切れ `app_tokens` / `auth_challenges` を掃除。`DELETE /api/v1/auth/session` は有効トークンのみ削除して 204、期限切れ・無効トークンは 401（第 12 節 #3 どおり）。
  - (d) **チャレンジの使い捨てと `kind` 検査**: 適合。`consumeChallenge` が `DELETE ... WHERE id = ? AND kind = ? RETURNING *` で原子的に 1 回消費し、期限切れ（5 分超過）・不存在・再利用・`kind` 不一致で `400 challenge_expired`。`challengeId` 欠落は Zod 検証で `400 invalid_request`（第 12 節 #5 どおり）。新規登録（`displayName` あり）とパスキー追加（`displayName === null` かつ `userId === 現在ユーザー`）の取り違え・他人チャレンジ流用も拒否（`400 registration_failed`）。
  - (e) **RP ID・許可 origin の Web 側非漏洩**: 適合。`src/server/lib/app-origins.ts` は `well-known.ts` と `v1/routes/{auth,me}.ts` からのみ参照。Web 側 `src/server/routes/auth.ts` の `relyingParty(c)` はリクエスト URL のみを使用し、`WEBAUTHN_RP_ID`・`ANDROID_CERT_SHA256` は Web 側に漏れない。`parseAndroidCertFingerprints` の 64 桁 hex / コロン区切り検証・不正値警告除外・大文字正規化・重複排除・`android:apk-key-hash:` base64url 導出も仕様どおり。
  - (f) **既存 Web の挙動不変**: 適合。既存テスト 3 ファイル（`src/server/routes/{auth,me,checkins}.test.ts`）は無修正のまま全 51 件パス。Web ルートのステータスコード・レスポンス形式・`cl_challenge` Cookie・レート制限キー（`auth:<IP>` / `write:<userId>`）に変更なし。
  - (g) **テストの十分性（9.1 / 9.2 節）**: 適合。受け入れ条件 9.1 節・9.2 節の観点を網羅し、全 9 ファイル 103 件成功。OpenAPI 生成物 `docs/api/openapi.json` の一致および Swift / Kotlin 生成向け形状も `src/server/v1/openapi.test.ts` で検証済み。
- ドキュメント整合確認:
  - `README.md`、`docs/specification.md`、`docs/mobile-api-design.md` を実装および `docs/api/openapi.json` と照合し、主要仕様・22 エンドポイント・環境変数 4 種・`wrangler.jsonc`・`tsconfig.json`・第 12 節決定事項 6 点すべて整合を確認（下記「低」の表記揺れ 1 点のみ）。
- 指摘一覧:
  1. **[低] `src/server/v1/auth.test.ts:181-212`・`src/server/v1/me.test.ts:98-127`**: 設計書 9.2 節の必須項目は網羅されているが、(1) `WEBAUTHN_RP_ID` / `ANDROID_CERT_SHA256` 設定時に Web 側 `/api/auth/*` が `WEBAUTHN_RP_ID` を無視し `android:apk-key-hash:` オリジンを拒否することの直接テスト、(2) `POST /api/v1/me/passkeys/verify` の `challengeId` 欠落 `400 invalid_request` の直接テスト（スキーマは `registerVerifyInput` 派生のため挙動は同一）は未追加。コード精査とローカル実動確認で問題ないことは確認済み。
  2. **[低] `src/server/lib/app-origins.ts:24-26`**: `parseIosAppIds` は重複排除を行っていない（`parseAndroidCertFingerprints` は `Set` で重複排除）。設計書 3.2 節で必須ではないため仕様違反ではないが、設定ミスで同一 App ID を重複記載した場合に AASA の `apps` に重複出力されうる。
  3. **[低] `docs/mobile-api-design.md:629-637`**: 2.2・2.4 節および実装（`src/server/v1/app.ts:21`）・`docs/api/openapi.json` では全 `401` 応答（`POST /api/v1/auth/login/verify` の `unknown_passkey` / `authentication_failed` / `unknown_user` を含む）に `WWW-Authenticate: Bearer` を付与しているが、6.1 節エラーコード表では `unauthenticated` 行のみに括弧書きがある（軽微な表記揺れ、実装・OpenAPI は RFC 9110 および 2.2・2.4 節と整合）。
- 実行したコマンドと結果:
  - `npm run typecheck`: 成功（終了コード 0、型エラーなし）
  - `npm test`: 成功（9 テストファイル・103 件すべてパス。うち既存 Web テスト 3 ファイル 51 件無修正パス、追加 6 ファイル 52 件パス）
  - `npm run build`: 成功（`cinemalog` Worker および `client` SPA の本番ビルド完了）
  - ローカル `wrangler dev`（ビルド済み `dist/cinemalog/wrangler.json` を使用し Static Assets の `single-page-application` + `run_worker_first: ["/api/*", "/.well-known/*"]` を含めて実動確認、確認後に全プロセス停止済み）:
    - **環境変数未設定（`127.0.0.1:8787`）**:
      - `GET /` → `200 OK`, `Content-Type: text/html; charset=utf-8`（SPA `index.html` 配信を確認）
      - `GET /.well-known/apple-app-site-association` → `404 Not Found`, `Content-Type: application/json`, `{"error":"見つかりませんでした","code":"not_found"}`（`index.html` ではない）
      - `GET /.well-known/assetlinks.json` → `404 Not Found`, `Content-Type: application/json`, `{"error":"見つかりませんでした","code":"not_found"}`（`index.html` ではない）
      - `GET /api/v1/auth/config` → `200 OK`, `Content-Type: application/json`, `Cache-Control: no-store`, `{"registrationCodeRequired":false}`
      - `GET /api/v1/me`（未認証）→ `401 Unauthorized`, `Content-Type: application/json`, `WWW-Authenticate: Bearer`, `Cache-Control: no-store`, `{"error":"ログインしてください","code":"unauthenticated"}`
    - **環境変数ダミー値設定（`127.0.0.1:8788`、`--var` で `IOS_APP_IDS` / `ANDROID_PACKAGE_NAME` / `ANDROID_CERT_SHA256` / `WEBAUTHN_RP_ID` を指定）**:
      - `GET /.well-known/apple-app-site-association` → `200 OK`, `Content-Type: application/json`, `Cache-Control: public, max-age=300`, `{"webcredentials":{"apps":["ABCDE12345.com.example.cinemalog","ABCDE12345.com.example.cinemalog.dev"]}}`
      - `GET /.well-known/assetlinks.json` → `200 OK`, `Content-Type: application/json`, `Cache-Control: public, max-age=300`, `relation` 2 要素（`handle_all_urls`, `get_login_creds`）および大文字コロン区切り正規化済み `sha256_cert_fingerprints` を含む JSON を確認
      - `GET /api/v1/auth/config` → `200 OK`, `Content-Type: application/json`
      - `GET /api/v1/me`（未認証）→ `401 Unauthorized`, `WWW-Authenticate: Bearer`
    - **RP ID 分離の実動確認（`127.0.0.1:8789`、`--persist-to .wrangler/state --var WEBAUTHN_RP_ID:cinemalog.example.workers.dev`）**:
      - `POST /api/v1/auth/login/options` → `200 OK`, `Set-Cookie` なし、`options.rpId === "cinemalog.example.workers.dev"`
      - `POST /api/auth/login/options`（同一オリジン `Origin` + `Content-Type: application/json`）→ `200 OK`, `Set-Cookie: cl_challenge=...; Path=/api; HttpOnly; SameSite=Strict`, `rpId === "127.0.0.1"`（`WEBAUTHN_RP_ID` が Web 側へ漏れていないことを確認）
- 未確認事項:
  - iOS / Android 実機（Associated Domains / Digital Asset Links / Google Statement List API / OS パスキー認証器）での結合確認
  - Swift / Kotlin の OpenAPI クライアントコード生成の実機検証
  - Cloudflare 本番環境（`workers.dev` / リモート D1 マイグレーション適用後）での動作確認
  - `package-lock.json` 追加に伴う `npm audit` 脆弱性（Codex 報告で言及のあった high 4 件）の詳細内訳確認
- 2026-12-21 追補（担当: Antigravity）: 上記指摘 3 について、`docs/mobile-api-design.md` 6.1 節のエラーコード一覧を修正し、v1 の `401` 応答にはすべて `WWW-Authenticate: Bearer` を付与する旨（`unauthenticated`・`authentication_failed`・`unknown_passkey`・`unknown_user` を含む）を明記した（実装・`docs/api/openapi.json` と整合）。

## 2026-12-21 モバイルアプリ向け API v1 事前レビュー指摘 1・2 対応（担当 Codex）

- `src/server/v1/auth.test.ts` に 2 件追加。両環境変数を設定し、設定済み RP ID とは異なるホストへリクエストした。Web の登録・ログイン・パスキー追加は、オプションにリクエストのホスト名を返し、同じ RP ID で作った応答でも Android のオリジンを拒否し、Web のオリジンを受け入れることを確認。
- `src/server/v1/me.test.ts` に 1 件追加。v1 のパスキー追加検証に `challengeId` を含めないと `400 invalid_request` を返すことを確認。
- `src/server/lib/app-origins.ts` で iOS アプリ ID をトリムした後に `Set` で重複排除した。`src/server/lib/app-origins.test.ts` に、重複排除と最初の出現順を確認するテストを 1 件追加。
- `npm run typecheck` は成功。`npm test` は 9 ファイル・107 件すべて成功（今回追加 4 件、既存 Web テスト 3 ファイル・51 件は無修正）。

## 2026-12-26 書き込み制限拡大・退会機能の仕様書・設計書更新(担当: Antigravity)

- 依頼内容: Sonnet(`architect`)の決定済み設計（`/private/tmp/claude-501/s/497568544842/scratchpad/design.md`）の「5. 文書更新」に従い、`docs/specification.md` と `docs/mobile-api-design.md` を更新する（`docs/api/openapi.json` やアプリコードは未変更）。
- 変更したファイル:
  - `docs/specification.md`（§3.1 退会、§3.5 書き込みレート制限対象、§4 `DELETE /api/me`、§4.1 エンドポイント数 22→23 と 2026-12-26 の例外 2 点、§5 退会時に消えるもの・残るもの、§6 設定画面の退会 UI を更新）
  - `docs/mobile-api-design.md`（冒頭の最終更新・案内、§1.2・§5.6・§9.1 へ Web 変更点が `429` 追加と `DELETE /api/me` 新設の 2 点のみである旨を補足、§2.5・§6.1 のレート制限表、§6.3 エンドポイント一覧を全 23 本へ更新、§6.4 各エンドポイント詳細に `DELETE /api/v1/me` と追加 7 操作の `WRITE_RATE_LIMITER` / `429 rate_limited` を反映、新 §13「2026-12-26 追加決定」を追記）
  - `docs/agent-notes.md`（本完了報告を末尾に追記）
- 実行した検証と結果:
  - `git diff` による差分確認および `git diff --check` / `git diff --stat` を実施（ドキュメントのみの更新で実装は後工程のため、`npm run typecheck`・`npm test`・`npm run build` は未実行）。
- 未確認事項・残課題:
  - 設計上の疑問点はなし。実装・テスト・`npm run openapi:generate` による `docs/api/openapi.json` 再生成は後工程（Codex）の担当。
  - なお、`docs/mobile-api-design.md` の §5.4（`services/me.ts` の関数一覧）や §8（変更対象ファイル一覧）は「5. 文書更新」の指定外のため初版記述のまま据え置き、追加内容は §13 に記載した。

## 2026-12-26 書き込み制限・退会・期限切れ Web セッション掃除の実装（担当 Codex）

- Web と v1 の対象 8 操作に共通の `write:<userId>` 制限を適用した。パスキー追加の検証は、制限超過時に JSON の解析やチャレンジの消費に進まない。
- `DELETE /api/me` と `DELETE /api/v1/me` を実装した。チャレンジとユーザーを同じ D1 バッチで削除し、関連データと全端末の認証情報は外部キーで連鎖削除する。Web の 204 応答は認証時に延長されたセッション Cookie を取り除き、セッションとチャレンジの Cookie を失効させる。
- 設定画面に「退会」カードを追加した。確認欄の前後の空白を除いて「退会」と一致した場合に実行できる。成功後はクエリキャッシュを消去して `/login` へ移動し、トーストを表示する。
- Web のセッション作成時に、全ユーザーの期限切れセッションを新規セッションの作成と同じ D1 バッチで削除する。
- `npm run openapi:generate` と `npm run build` は成功。生成した OpenAPI と実装から得た定義の一致もテストで確認した。
- 全体統括（Opus）の許可を得て、`src/server/v1/openapi.test.ts` の操作総数と一意な `operationId` 数の期待値を、退会 API 追加後の 23 件に更新した。その後、`npm run typecheck` と `npm test` を並行実行し、両方成功した。テストは 10 ファイル 135 件がすべて成功した（追加 28 件を含む）。
- 429 時の業務データとチャレンジの保持はテスト済み。認証は制限判定より先に実行されるため、更新時期に達した Web セッションの延長や v1 トークンの最終利用時刻の記録は、429 を返す場合にも発生しうる。
- 退会画面のブラウザー操作と独立レビューは未確認。

## 2026-12-29 サービス名を「シネハコ（Cinehako）」へ変更（担当: Opus）

- ユーザーの決定により、CinemaLog から変更した。由来は「シネ」＋劇場を指す「ハコ」＋思い出をしまう「箱」。候補出しには Codex と Antigravity も参加した。
- 画面とパスキーの表示名は「シネハコ」、Worker 名・User-Agent・API 名などの英字表記は `cinehako` / `Cinehako`。
- D1 のデータベース名（作成済み）とリポジトリ名は `cinemalog` のまま。過去の作業記録の旧名も変更していない。
- 見送った名前: シネロビ（同じ呼び名の映画トークイベントが活動中）、半券 / Hanken（同名の半券記録アプリが App Store にある）、シネダヨリ（名前の近い上映企画 Cinema Tayori が活動中）。
- App Store・Google Play・Web の検索では、映画分野の同名サービスは見つからなかった。商標は J-PlatPat で未確認。

## 2026-12-29 シネハコ UI「ひとつのハコ」の実装（担当 Codex／implementer-agent）

- UI-001〜UI-017 を実装した。タイムライン・詳細・棚・設定の箱と札、配色と共通操作部品、画面幅別のナビゲーション、ログイン・登録、投稿・編集を更新した。「6. 画面」に反映し、`docs/design/IMPLEMENTATION_REPORT.md` に項目別の結果を記録した。
- 折り返した作品名の行間も押せるようにした。撮影用 Chrome で320pxと640pxの中央クリック、Enter キーでの詳細遷移、一覧表示の履歴復元を確認した。
- 320・390・768・1280px のダーク／ライトで96条件を撮影・目視し、横はみ出しは全条件で0pxだった。`npm run typecheck`、`npm test`（10ファイル、135件）、`npm run build`、`git diff --check` はすべて成功した。
- UI 仕様からの逸脱はなし。実機のセーフエリア、Safari／Firefox、スクリーンリーダー、OS のパスキー認証器は未確認。独立レビューへ引き渡す。

## 2026-12-29 UI 実装のレビュー指摘への対応（担当 Codex／implementer-agent）

- REV-001〜REV-008、AG-2〜AG-6 を修正し、`docs/design/IMPLEMENTATION_REPORT.md` に対応と再検証結果を追記した。
- 戻り先の単体テスト23件を追加した。撮影用のローカル複製で、ログイン済みと仮想パスキーでのログイン直後の2経路を各10条件で確認した。一時パスキーと検証用ログインセッションを削除した。
- 文字拡大時の箱内の欠け、逆順 Tab、退会の送信直後の Escape、削除確認後のフォーカス、認証照会500時の `main` を確認した。指定の操作確認と96画面の回帰確認、型チェック、158件のテスト、ビルド、差分チェックは成功した。

## 2026-12-29 シネハコ UI の事前レビュー（担当 Antigravity）と再レビュー（担当 Claude Code／reviewer-agent）

- 事前レビューの判定は条件付き合格。指摘は 6 件で、AG-1 は逆順 Tab でフォーカスがヘッダーに隠れる件（REV-005 と同じ）、AG-2〜AG-6 は `docs/design/IMPLEMENTATION_REPORT.md` の対応表のとおり。
- 修正後の再レビューの判定は CONDITIONAL PASS で、残りは Low のみ。`docs/design/IMPROVEMENT_BACKLOG.md` の「後続に回したもの」に記録した。

## 2026-12-30 セキュリティ強化の実装（担当 Codex）

- `feature/security-hardening` に設計書 3 章の変更を実装した。画面の CSP・HSTS とテーマ初期化スクリプト、HTTPS への転送・拒否、静的配信の振り分け、Version URL の無効化を反映した。
- Web・v1 の新規登録を明示的な開放または招待制とし、新規登録とパスキー追加では認証器の本人確認を必須とした。既存パスキーで本人確認なしのログインが成立した場合はユーザー ID を記録する。両 API に 64 KiB のボディ上限を適用し、D1 クエリエラーのログをエラー種別と原因に絞った。
- OGP はリダイレクトと応答読み取りに共通の 8 秒の期限を適用し、受信した先頭 1 MiB を解析する。画像に HTTPS の許可ホストを適用した。設計の上限を保ちつつ、タイムアウト時のストリームエラーを `HTMLRewriter` に渡さないよう、上限まで読み取りを完了してから解析する構成にした。
- CI の Actions をコミット SHA に固定し、権限と checkout の認証情報保持を制限した。`@cloudflare/vitest-plugin` へ移行し、README・仕様書・モバイル API 設計書を更新した。
- 最終コードで `npm test` は 14 ファイル・189 件が成功した。Web・v1 の登録条件とボディ上限、HTTPS、本人確認、OGP、D1 エラーログ、OpenAPI の完全一致を含む。`npm run typecheck` と `npm run build` は成功、`npm audit` は脆弱性 0 件だった。
- 統括側の確認で、本番ビルドのローカルプレビューにおける画面のヘッダー適用と `/_headers` の非公開を確認した。Chrome では新規登録から退会まで 44 手順を通し、CSP 違反は 0 件だった。
- Codex のプレビュー用ポートに待ち受けは残っていない。開発サーバーの HMR と本番での HTTPS、静的配信ヘッダー、Version URL の挙動は Codex の作業では未確認。本番反映とデプロイ後の確認はリリース工程で行う。

### 事前レビューと対応(担当 Opus)

- Claude(Sonnet)の独立レビューは合格、Antigravity の事前レビューは条件付き。指摘はすべて Low。
- 対応済み: D1 エラーログのテスト(Web・v1)、画像 URL のポートと認証情報の拒否、画像ホスト・`REGISTRATION_OPEN` の境界値テスト、取得失敗ログの URL を 200 文字に制限、HTTP 拒否応答への `nosniff` 付与、テスト用ホスト名の架空ドメイン化、モバイル API 設計書の古い記述の更新。
- 受け入れ: HTTP の `/assets/` 配下は静的配信を優先するため HTTPS に転送しない。v1 のパスキー本人確認は共通関数を Web 側のテストで確認している部分がある。
- 対応後に `npm test` と型チェック、本番ビルドでの Chrome 通し操作を再実行した。開発サーバーの画面表示と HMR も Chrome で確認した。
- 本番反映後に確認すること: 画面の応答ヘッダー、HTTP の `/` が 301・`/api/health` が 403、`/_headers` の非公開、Version URL の無効化。

## 2026-12-30 すべての端末からログアウトの実装（担当 Codex）

- `DELETE /api/me/sessions` と `DELETE /api/v1/me/sessions` を追加した。操作した端末を含め、本人の Web セッション、アプリトークン、未使用のパスキー追加チャレンジを同じ D1 バッチで削除する。Web は `cl_session` と `cl_challenge` Cookie を失効させる。両 API で専用のレート制限キー `revoke:<userId>` を使う。
- 設定画面に「ログアウト」区画を追加し、実行前に使えるパスキーを確保する手順を案内した。パスキー削除の確認文言も更新した。仕様書、モバイル API 設計書、24 操作の OpenAPI に反映した。
- `npm run openapi:generate`、`npm run typecheck`、`npm test`（14 ファイル、210 件）、`npm run build`、`git diff --check` は成功した。追加テストで全端末の失効、他ユーザーの認証情報と本人のデータの保持、Cookie の失効、パスキーでの再ログイン、401・403・429、OpenAPI の一致を確認した。`migrations/` と依存定義に差分はない。
- 設計の補足として、画面が `401` を受けたときも、ログイン画面に移動する前にクエリキャッシュを消去する。キャッシュに残ったユーザー情報でログイン済みと判定されるのを防ぎ、再ログインと再実行を案内する。設計からの逸脱はない。
- ライト・ダーク表示、幅 320px での折り返し、キーボードとフォーカス、画面上のエラー表示はブラウザー未確認。`npm audit` とブラウザーでの動作確認は統括側の担当。独立レビューは未実施。

### 動作確認と事前レビュー(担当 Opus / Antigravity)

- 本番ビルドのローカルプレビューを Chrome の仮想認証器で操作し、2 つのブラウザーの同時失効、通信エラー時の再試行、ログイン切れの案内、再ログイン、幅 320px、初期フォーカスと Esc、ライト・ダーク表示を確認した。CSP 違反と例外は 0 件。
- Antigravity の事前レビューは「マージ可」。指摘は Low 2 件で、モバイル API 設計書の `sessions` の説明は更新した。v1 側の重複するテストの追加は、共通関数のテストで確認しているため見送った。
- 未確認: 実機のパスキーと本番環境での動作。

## 2026-12-30 PR1 の E2E と CI の実装（担当 Codex）

- Playwright の Chromium で 3 件を追加した。390×844 のダーク表示で新規登録、作品 URL からの投稿、タイムライン上のリアクション追加と取り消し、詳細と編集、自分のハコの棚と一覧、表示名変更、パスキー追加・削除、メニューからのログアウトと再ログイン、投稿削除、退会を確認した。1280×800 のライト表示を起点に別の Chromium でも同じアカウントでログインし、全端末ログアウト後に両方が 401 になり、再ログインできることを確認した。
- 通常の操作では CSP 違反と未処理の例外が 0 件だった。意図的に追加したインラインスクリプトが遮断され、`script-src-elem` が 1 件記録されることを別のテストで確認した。認証の POST は一式で 10 回、retry は 0 回。
- Vite のプレビュー用ビルド、ローカル D1 のマイグレーション、作品キャッシュ投入を一時ディレクトリ内で毎回実行する。ポスターは `page.route` で返す。1 回目は親プロセスに別の登録設定を設定した CI モードでも成功した。前後で開発用 `.dev.vars` と `.wrangler/state` のファイルメタデータは一致し、両回終了後にプレビューの待ち受けと一時ディレクトリが消えたことを確認した。
- GitHub Actions の必須ジョブ名 `test` を維持し、ビルド後に E2E を追加した。E2E の失敗時だけテスト名、結果、所要時間を 7 日間保存する。アップロードを含む Actions は公式リリースのコミット SHA で固定した。CI の D1 準備は E2E の起動処理が担当する。README、仕様書、開発コマンドを更新した。
- macOS で `npm run typecheck` は 0.319 秒、`npm test` は 14 ファイル・210 件で 3.318 秒、`npm run build` は開発変数ファイルを含まない一時コピーで 0.848 秒。作業ツリーでも通常ビルドは成功し、Vite の通常動作で開発変数ファイルをビルド出力にコピーした。型チェックに E2E の全 5 ファイルが含まれ、Vitest の検出対象は従来の 14 ファイルであることを確認した。
- `npm run test:e2e` は 14:46:18〜14:46:36 JST に 3 件・18.400 秒、14:47:53〜14:48:11 JST に 3 件・18.420 秒で連続成功した。1 回目の終了から 2 回目の開始まで 77 秒。失敗時レポートの出力項目と成功時に出力されないこと、ワークフロー YAML のジョブ依存と権限・アップロード条件、`git diff --check` をローカルで確認した。
- Linux の GitHub Actions 実行と実際の成果物アップロード、実機のパスキーは未確認。アプリ本体の変更、コミット、push、デプロイは実施していない。

### 統括側の確認と事前レビュー(担当 Opus / Antigravity)

- 複製したコードを 1 か所ずつ壊し(ポスター配信元の CSP、全端末ログアウトのセッション削除、リアクション API のパス)、3 件とも該当するテストが失敗することを確認した。変更なしの複製では 3 件とも成功した。
- Antigravity の事前レビューは「マージ可」(高・中 0 件、低 4 件)。起動の制限時間を 120 秒、テストの制限時間を 60 秒に広げ、CI ではビルドを Chromium の導入より先に行うようにした。手動実行時の確認プロンプトと、起動途中の中断時の後片付けは、CI と通常の実行に影響しないため見送った。
- 確認中に、スマホ幅では完了通知がヘッダーのアカウントメニューに重なり、約 4 秒押せないことがわかった。アプリ本体の変更になるため、別の変更で直す。

## 2026-12-30 完了通知が操作を隠す問題の修正(担当 Opus)

- 通知(sonner)を画面上部中央から下側中央に移した。スマホ幅ではタブバーの上に置く。ヘッダーの下に置く案も試したが、「棚・一覧」の切り替えなど画面上部の操作に重なるため採用しなかった。
- E2E に、通知の表示中もアカウントメニューを押せることの検査を加えた。修正前の位置では失敗し、修正後は成功する。
- `npm run typecheck` と `npm run test:e2e` 3 件が成功。390px と 1280px の表示を目視で確認した。
- Codex のレビュー指摘(中)を受け、退会と全端末ログアウトの後にログイン画面で見せる通知は、登録ボタンに重ならないよう上端に出し、ログイン画面を離れるときに閉じる。低 2 件は見送った。通知の描画順をタブバーより下げると、ダイアログ表示中のエラー通知が隠れるため。
- 残る制約: 通知の出入りの一瞬はタブバーに重なる。ページの最下部にあるボタンには、通知が消えるまでの数秒間重なることがある。

## 2026-12-30 PR2 の依存整理と PR3 の Vitest 5 移行（担当 Codex）

`chore/update-deps` で PR2 のロック解決と OpenAPI 比較を済ませてから PR3 を適用した。参照のなかった `cn` を削除し、`noUnusedLocals` と `noUnusedParameters` を有効にした。検出された投稿編集画面の未使用 import を削除し、仕様書を Vitest 5 に更新した。

| 直接依存 | 更新前 | 更新後 |
| --- | --- | --- |
| `cn` | 0.5.2 | 削除 |
| `hono` | 4.13.27 | 4.13.28 |
| `lucide-react` | 1.94.0 | 1.96.0 |
| `@cloudflare/vite-plugin` | 1.72.3 | 1.72.4 |
| `@vitejs/plugin-react` | 6.3.1 | 6.4.0 |
| `vite` | 8.4.4 | 8.4.5 |
| `wrangler` | 4.176.0 | 4.177.0 |
| `vitest` | 4.1.12 | 5.1.2 |

推移依存の主な変更は `@hono/zod-validator` 0.9.2、`@cloudflare/workers-utils` 0.67.1、`miniflare` 5.20261217.0、Vite プラグイン内の `wrangler` 4.176.1、`browserslist` 4.30.0、`baseline-browser-mapping` 2.11.46、`electron-to-chromium` 1.5.514、`get-intrinsic` 1.3.1、`seroval` 1.9.5、`magic-string` 1.5.3、`@vitest/mocker` と `@vitest/spy` 5.1.2、`obug` 3.0.0、`tinybench` 6.2.6、`why-is-node-running` 3.2.1。推移解決に含まれる `async-function` 1.0.0、`async-generator-function` 1.0.0、`generator-function` 2.0.1 が加わった。直接依存の追加は 0 件で、ロックファイルは 600 から 496 エントリーに減った。Drizzle ORM は 0.45.4。

- 7 日条件を推移依存にも適用する方針を確認した。設計指定の `radix-ui` 1.10.1 は 12/27 公開の `@radix-ui/react-accessible-icon` 1.2.7 などを要求するため 1.9.1 に据え置いた。Vite 8.4.6 は 12/23 夜公開の `rolldown` 1.6.0 以降を要求するため 8.4.5 とした。 `@hono/zod-openapi` 1.7.3 は 12/27 公開の `@hono/zod-validator` 0.9.3 以降を要求するため 1.6.3 に据え置いた。設計に明記され、推移依存も条件を満たす `@cloudflare/vite-plugin` 1.72.4 を 7 日未満の直接依存の例外として採用した。
- ほかに公開から 7 日未満の候補を見送り、`lucide-react` は 1.97.0 を見送って 1.96.0、`@tanstack/react-query` は 5.108.10・5.108.11・5.109.0 を見送って 5.108.9、`@tanstack/react-router` は 1.172.x を見送って 1.171.0、`@tanstack/router-plugin` は 1.170.2・1.170.3 を見送って 1.170.1、`@cloudflare/workers-types` は 5.20261223.1・5.20261225.1・5.20261227.1 を見送って 5.20261217.1 とした。
- npm 公式レジストリのメタデータとロックを比較し、新規の `preinstall`、`install`、`postinstall` が 0 件であることを確認した。追加の推移依存 3 件に公開用の `prepublish` 定義がある。レジストリから取得する依存はすべて `registry.npmjs.org` の HTTPS と integrity 付きで、取得 URL のない 6 件は従来の WASM 同梱依存。Linux x64 向けの workerd、Rolldown、Tailwind CSS のバイナリーがロックに残っている。
- macOS・Node.js 26.15.0 の一時コピーで `npm ci`、`npm run typecheck`、`npm test`（Vitest 5.1.2、14 ファイル・210 件）、`npm run build`、`npm run test:e2e`（CI 設定、3 件、15.75 秒）、`npm audit`（脆弱性 0 件）が成功した。OpenAPI の生成結果は PR2 後と PR3 後の両方で基準コミットとバイト単位で一致した。スマホ幅で退会ダイアログ、投稿の操作メニュー、リアクションのポップオーバーを Chromium で操作し、表示を目視確認した。プレビューは停止済み。

基準は `4721fa1`。更新前後とも開発変数ファイルのない一時コピーでビルドし、各配信ファイルを同じ Node.js の `gzipSync` で個別に圧縮して合計した。

| 成果物 | 更新前 | 更新後 | 差分 |
| --- | ---: | ---: | ---: |
| クライアント JS | 217,020 B | 217,045 B | +25 B |
| クライアント CSS | 10,219 B | 10,219 B | 0 B |
| Worker JS | 340,100 B | 340,161 B | +61 B |

クライアント JS は設計の約 225 KB 以下。Worker は `@hono/zod-openapi` の更新を保留した構成で約 340 KB となり、設計の約 260 KB 以下には届いていない。Linux の GitHub Actions、実機、本番動作は未確認。コミット、push、デプロイは行っていない。

### Dependabot の定期更新(担当 Opus)

- `.github/dependabot.yml` を追加し、更新方針と見送ったメジャー更新の再検討時期を仕様書 2.1 に記載した。
- 更新後の作業ツリーで `npm run typecheck`、`npm test` 210 件、`npm run test:e2e` 3 件が成功した。
- 未確認: Dependabot の実際の動作。既定ブランチ(`main`)に設定が入ってから有効になる。
- Antigravity の事前レビューは、依存の更新には問題なし、Dependabot の設定は「要修正」。指摘どおり、グループの `patterns`、`drizzle-kit` のメジャー更新の除外、実行時刻を加え、仕様書の説明を補った。
- 設計の受け入れ条件のうち Worker の gzip 約 260 KB 以下は未達(約 340 KB)。`@hono/zod-openapi` 1.7 系が公開直後のため意図して見送ったもので、本番反映の承認時にユーザーへ明示する。公開から 7 日以上たった後の定期更新で取り込む。
