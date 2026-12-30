# シネハコ（Cinehako）仕様書

## 1. 概要

観た映画と映画館を記録(チェックイン)し、ログインしたメンバー全員で 1 つのタイムラインを共有する Web サービス。
作品情報は映画.com の作品ページ URL から OGP で取得する。ログインはパスキー(WebAuthn)のみ。
ネイティブモバイルアプリ(iOS / Android)向けのバージョン付き JSON API(`/api/v1/*`)およびパスキー連携ファイル(`/.well-known/*`)も同一 Worker で提供する(詳細は [docs/mobile-api-design.md](mobile-api-design.md))。

サービス名は 2026-12-29 に CinemaLog から「シネハコ(Cinehako)」へ変更した。D1 のデータベース名とリポジトリ名は `cinemalog` のまま。

旧版(Discord ギルド連携・コメント・Discord 通知・Better Auth)から作り直した。旧版の要件は
[movie_swarm_app/prompt.md](movie_swarm_app/prompt.md) に残している。

## 2. 技術構成(bsm_contents_club と同じスタック)

| レイヤ | 技術 |
| --- | --- |
| 実行環境 | Cloudflare Workers(1 Worker が `/api/*`・`/api/v1/*`・`/.well-known/*` と SPA 配信を兼ねる。Static Assets の SPA フォールバック) |
| ビルド | Vite 8 + `@cloudflare/vite-plugin` |
| フロントエンド | React 19 SPA / TanStack Router(ファイルベース、`src/client/routes`)/ TanStack Query |
| スタイル | Tailwind CSS v4 + shadcn/ui(Radix UI)、lucide-react、sonner |
| API | Hono(`src/server`)。アプリ向け `/api/v1/*` は `@hono/zod-openapi` で構成し `docs/api/openapi.json` を生成。入力検証は Zod 4(`src/shared/schemas.ts` を共有) |
| DB | Cloudflare D1 + Drizzle ORM。マイグレーションは `migrations/`(drizzle-kit で生成、wrangler で適用) |
| 認証 | パスキー(`@simplewebauthn/server` / `browser`)+ Web は D1 の自前セッション(Cookie)、アプリは D1 のアプリトークン(Bearer) |
| テスト | Vitest 5 + `@cloudflare/vitest-plugin`(workerd + ローカル D1) |
| E2E | Playwright + Chromium(本番ビルドのローカルプレビュー、仮想パスキー、一時ローカル D1) |

### 2.1 依存の更新方針

- Dependabot が月 1 回、公開から 7 日以上たった更新を `develop` 向けに提案する(npm はマイナーとパッチを 1 つにまとめ、メジャーは個別。GitHub Actions はメジャーも含めて 1 つにまとめる)。脆弱性の修正だけは `main` 向けに随時届き、マージすると本番に反映される
- 次のメジャー更新は定期更新では提案させず、時期を決めて判断する
  - Hono 5: 2027 年 2 月末に判断する(4 系のセキュリティ修正は 2027 年 4 月末まで)
  - `@cloudflare/vite-plugin` 2 と新しい `cf` CLI: 今の版か Wrangler の終了が告知されたとき。D1 マイグレーションの適用手順が変わる
  - Drizzle ORM と drizzle-kit の 1.0: 安定版の公開後、マイグレーションの適用方法を確認してから

## 3. 機能

### 3.1 アカウント・認証

- **新規登録**: 表示名(1〜40 字)を入力 → パスキーを作成 → ユーザー・パスキーを作成(Web はセッション Cookie、アプリは Bearer トークンを発行)
  - Web・アプリ共通で、`REGISTRATION_CODE` が設定されていれば招待コードの一致を求める。未設定の場合は `REGISTRATION_OPEN=true` のときだけ登録を受け付ける
  - 新規登録とパスキー追加では、画面ロックや PIN などによる認証器の本人確認を必須とする(`userVerification: "required"`)
- **ログイン**: discoverable credential を使い、ユーザー名の入力なしでパスキーを選んでログイン。認証器の本人確認は `preferred` とし、本人確認なしで認証が成立した場合はユーザー ID をログに記録する
- **パスキー管理**(設定画面): 一覧・追加・名前変更・削除。最後の 1 つは削除できない。削除しても、認証済みの端末はログイン状態を保つ
- **すべての端末からログアウト**(設定画面): `DELETE /api/me/sessions`(アプリは `DELETE /api/v1/me/sessions`)は、呼び出した端末を含め、本人の Web セッションとアプリトークンを一括で失効させる(成功は本文なしの `204`)。本人の未使用のパスキー追加チャレンジも削除する。Web の応答では `cl_session` と `cl_challenge` Cookie を削除する
  - 失効前に発行されたセッションとトークンは以降 `401` になる。失効後に完了するパスキーログインでは、新しいセッションまたはトークンが発行される。アカウント、パスキー、投稿は保持する
  - 端末をなくしたときは、手元で使えるパスキーを確保し、紛失端末や見覚えのないパスキーを削除してから、すべての端末からログアウトする。同期パスキーは複数端末で共有されるため、紛失端末のロックや消去も案内する
- **退会**(設定画面): `DELETE /api/me`(アプリは `DELETE /api/v1/me`)でアカウントを削除できる。確認は文字入力(「退会」)のみでパスキー再認証は行わない(ログイン中なら追加認証なしでパスキーを追加できるため)。実行すると全端末のセッション・アプリトークンが失効(401)し、Web は `cl_session` と `cl_challenge` Cookie を削除する。操作は取り消せず、端末に残ったパスキーは端末の設定から削除する
- アカウント復旧の手段は無い。パスキーを 2 つ以上(別端末や同期型)登録しておくよう画面で案内する
- **Web の認証(`/api/*`)**:
  - WebAuthn のチャレンジは D1(`auth_challenges`)に 5 分間保存し、`cl_challenge` Cookie(HttpOnly・SameSite=Strict)で結び付けて 1 回で消費する
  - RP ID / オリジンはリクエスト先から決める(同一オリジン配信のため)
  - セッション: ランダムトークンを `cl_session` Cookie(HttpOnly・SameSite=Lax・https では Secure)に入れ、D1 には SHA-256 ハッシュだけを保存。有効期間 30 日、残り 15 日を切ったら利用時に延長。Web の新規登録・ログインによるセッション作成時に、期限切れ(`expiresAt <= now`)の `sessions` 行を全ユーザー分削除する
- **アプリ向け認証(`/api/v1/*`)**:
  - チャレンジは Cookie を使わずレスポンスの `challengeId` で受け渡し、D1(`auth_challenges`)に 5 分間保存して 1 回で消費する(`challengeId` 欠落は `400 invalid_request`、送られた ID の不存在・期限切れ・再利用・種別不一致は `400 challenge_expired`)
  - **アプリトークン**: `cat_` + 32 バイト乱数(base64url)を `Authorization: Bearer` で送信し、D1(`app_tokens`)には SHA-256 ハッシュのみ保存。有効期間は **90 日固定(延長なし)**。`lastUsedAt` は 1 時間以上経過した利用時のみ更新し、期限切れは `401` でパスキー再ログインを求める。`DELETE /api/v1/auth/session` は有効なトークンのみ失効して `204`、期限切れ・無効トークンは `401`
  - RP ID は環境変数 `WEBAUTHN_RP_ID` で固定可能(未設定時はリクエスト先ホスト名)。Web 本番ドメインと揃えることで Web・アプリ間で同じパスキーを共用できる
  - ネイティブパスキー連携用に `/.well-known/apple-app-site-association`(iOS)と `/.well-known/assetlinks.json`(Android)を配信する(該当する環境変数が未設定なら `404`。詳細は [docs/mobile-api-design.md](mobile-api-design.md))

### 3.2 チェックイン

| 項目 | 内容 |
| --- | --- |
| 映画.com URL | 必須。https・`eiga.com` 配下のみ、ポート・認証情報付きは拒否、クエリとハッシュは除去(作成時のみ、編集不可) |
| 映画館名 | 必須、1〜120 字 |
| 鑑賞日 | 必須、1900-01-01〜今日(JST)、既定は今日 |
| 評価 | ★1〜5、任意 |
| 感想 | 0〜2000 字、任意 |

- 作成・編集・削除は本人のみ(他人は 403)。削除するとリアクションも消える
- タイムライン(`GET /api/checkins`)は新しい順のカーソル式ページング(`createdAt` + `id` で同時刻も取りこぼさない、1〜50 件・既定 20)。`userId` 指定でその人の記録のみ
- 各チェックインに投稿者・作品・絵文字別リアクション集計(自分が押したかの `mine` 付き)を含める。リアクションはページ分を 1 クエリで集計する

### 3.3 映画情報(OGP)

- `POST /api/movies/preview` とチェックイン作成時に取得し、`movies`(URL UNIQUE)にキャッシュ。TTL は `MOVIE_CACHE_TTL_SECONDS`(既定 7 日)。再取得に失敗したら古いキャッシュで続行
- リダイレクトは自動で追わず、遷移先が映画.com であることを確かめて最大 3 回まで追う(SSRF 対策)
- 取得時間はリダイレクトを含めて最大 8 秒。応答の先頭 1 MiB を `HTMLRewriter` でパースし、`og:title` の「 : 作品情報・キャスト・あらすじ - 映画.com」等の接尾辞を除去する
- `og:image` は `eiga.com`・そのサブドメイン・`eiga.k-img.com` の HTTPS URL を採用する。許可外の URL や映画.com の「画像なし」プレースホルダーはポスター無しとして扱う

### 3.4 リアクション

- 絵文字 1 つ(`RGI_Emoji`。ZWJ 結合・肌色修飾・国旗も 1 つとして扱い、数字や `#` は拒否)
- 同じ人×チェックイン×絵文字は 1 回まで(重複は無視)。もう一度押すと取り消し
- ピッカーのプリセット: 👍 ❤️ 🎬 😂 😭 🔥 🤯 🍿(`src/shared/constants.ts`)

### 3.5 横断的な仕組み

- 認証境界は Web(`/api/*`)とアプリ(`/api/v1/*`)で完全に分離する
  - Web: `/api/auth/*` と `/api/health` 以外は `requireUser` ミドルウェアで Cookie セッション必須(未認証は 401)。Bearer トークンは読まない。Hono の `csrf()` を適用
  - アプリ: `/api/v1/auth/config`・`/register/*`・`/login/*` 以外は `requireAppToken` ミドルウェアで Bearer トークン必須(未認証は `WWW-Authenticate: Bearer` 付きの 401)。Cookie は読まず、`csrf()` の対象外
- 公開 URL の HTTP リクエストは、画面および `/.well-known/*` の GET・HEAD を HTTPS に `301` で転送する。HTTP の API リクエストとその他のメソッドは `403 https_required` を返す。ローカル開発ホストでは HTTP を許可し、`/assets/*`・`/theme-init.js`・`/favicon.svg` は静的配信を優先する
- 画面と静的ファイルには `public/_headers` で CSP、HSTS、フレーム埋め込み制限などを設定する。画面の初期テーマは `public/theme-init.js` で描画前に適用する。Workers の Version URL は無効とする
- `/api/*`(Web と v1 の両方)と `/.well-known/*` のルートに `secureHeaders()` を適用する。API は `Cache-Control: no-store`、アプリ連携ファイルの配信成功時は `Cache-Control: public, max-age=300` を返す
- API のリクエストボディは最大 64 KiB。超過時は `413 payload_too_large`
- D1 クエリエラーのログにはエラー種別と原因を記録する
- レート制限(Workers Rate Limiting): 認証系 POST は IP 単位 10 回/60 秒(Web は `auth:<IP>`、v1 は `auth:v1:<IP>` の別枠)、書き込み系・OGP 取得(`POST /movies/preview`、`POST / PATCH / DELETE /checkins*`、`POST / DELETE /checkins/:id/reactions*`、`PATCH / DELETE /me`、`POST /me/passkeys/options`・`/verify`、`PATCH / DELETE /me/passkeys/:id`)はユーザー単位 30 回/60 秒(`write:<userId>`、Web と v1 で合算)。GET とログアウト(`DELETE /auth/session`)は対象外。超過は 429
- 全端末ログアウト(`DELETE /me/sessions`)は `WRITE_RATE_LIMITER` の `revoke:<userId>` を使用し、Web と v1 の合算で 30 回/60 秒まで。超過時は `429 rate_limited` を返し、失効処理は行わない
- エラーは `{ error, code }` の JSON で返す

## 4. API

| メソッド・パス | 内容 |
| --- | --- |
| `GET /api/health` | 稼働確認 |
| `GET /api/auth/config` | 招待コードが必要か |
| `POST /api/auth/register/options` → `/verify` | 新規登録(パスキー作成) |
| `POST /api/auth/login/options` → `/verify` | ログイン |
| `DELETE /api/auth/session` | ログアウト |
| `GET / PATCH / DELETE /api/me` | 自分の情報・表示名変更・退会 |
| `DELETE /api/me/sessions` | すべての端末からログアウト(Web セッションとアプリトークンを失効) |
| `GET /api/me/passkeys` | パスキー一覧 |
| `POST /api/me/passkeys/options` → `/verify` | パスキー追加 |
| `PATCH / DELETE /api/me/passkeys/:id` | 名前変更・削除 |
| `GET /api/users/:id` | プロフィールとチェックイン数 |
| `POST /api/movies/preview` | 映画.com の作品情報取得 |
| `GET / POST /api/checkins` | タイムライン・投稿 |
| `GET / PATCH / DELETE /api/checkins/:id` | 詳細・編集・削除 |
| `POST /api/checkins/:id/reactions` | リアクション追加 |
| `DELETE /api/checkins/:id/reactions/:emoji` | リアクション取り消し |

### 4.1 モバイルアプリ向け API v1(`/api/v1/*`)と `/.well-known/*`

- 上記 Web API のうち `/api/health` を除く全 24 エンドポイントと同等の機能を `/api/v1/*` として提供する(業務ロジックは `src/server/services/` で Web と共有)。保護エンドポイントは Bearer 認証を使う
- 2026-12-26 に退会 `DELETE /me` と書き込み系のレート制限 `429` を Web・v1 共通で追加した。全端末ログアウト `DELETE /me/sessions` も両方で提供する
- v1 内は後方互換を保った追加のみ許可し、契約は `docs/api/openapi.json`(OpenAPI 3.0.3、HTTP 非配信)として生成・コミットしてテストで一致を検証する
- ネイティブパスキー連携用に `GET /.well-known/apple-app-site-association` と `GET /.well-known/assetlinks.json` を提供する。Worker が処理し、環境変数設定時は 200 JSON、未設定時は 404 を返す
- 各エンドポイントの詳細・スキーマ・エラーコードは [docs/mobile-api-design.md](mobile-api-design.md) および [docs/api/openapi.json](api/openapi.json) を参照

## 5. データモデル(`src/server/db/schema.ts`)

| テーブル | 内容 |
| --- | --- |
| `users` | 表示名 |
| `passkeys` | credential ID(PK)・公開鍵(base64url)・カウンタ・transports・名前・最終使用日時 |
| `auth_challenges` | WebAuthn のチャレンジ(5 分で失効、1 回で消費) |
| `sessions` | Web セッション用トークンの SHA-256・有効期限 |
| `app_tokens` | アプリ用 Bearer トークンの SHA-256・端末名・最終使用日時・有効期限(90 日固定) |
| `movies` | 映画.com の作品キャッシュ(`url` UNIQUE) |
| `checkins` | 映画館名・評価・感想・鑑賞日。`(created_at, id)` と `(user_id, created_at, id)` のインデックス |
| `reactions` | `(checkin_id, user_id, emoji)` UNIQUE |

- 日時はミリ秒 epoch、ID は `crypto.randomUUID()`
- 退会(ユーザー削除)時は `auth_challenges`(`user_id` 一致)と `users` を削除し、FK のカスケード削除により本人のパスキー・セッション・アプリトークン・チェックイン(およびそこに付いた全員のリアクション)・他人の投稿への本人のリアクションが消える。他人のアカウント・投稿と `movies` は残る(`checkins → movies` は restrict)

## 6. 画面

| パス | 画面 |
| --- | --- |
| `/login` | パスキーでログイン。新規登録ボタンで同じ場所に登録フォームを表示する。招待コードが必須ならボタン文言と入力欄に反映。未対応ブラウザでは案内を表示 |
| `/` | タイムライン。館名と鑑賞日の札を先頭に、投稿をひとつの箱に並べる。感想が6行を超える場合は詳細へのリンクを出す。無限スクロールと「もっと見る」で次の投稿を取得 |
| `/checkins/new` | チェックイン投稿。作品ページ URL、映画館、鑑賞日は必須。評価と感想は任意。URL 欄の直下に案内、取得状態、作品プレビューを表示 |
| `/checkins/:id` | チェックイン詳細。感想の全文と「作品について」を表示し、「映画.comで開く」から作品ページへ移動 |
| `/checkins/:id/edit` | 編集（本人のみ）。作品のプレビューを表示し、映画館、鑑賞日、評価、感想を編集 |
| `/users/:id` | 「{名前}のハコ」に本数と利用開始日を表示。既定は棚で、`?view=list` で一覧へ切替。自分のハコが空のときは「最初の一本を入れる」を表示 |
| `/settings` | プロフィール、パスキー、ログアウト、退会の4区画。全端末ログアウトの確認では、操作した端末もログアウトすることと、再ログインに使えるパスキーが必要なことを案内する。退会の確認ダイアログで削除対象・取消不可・端末パスキーの削除案内を示し、「退会」と入力して実行。全端末ログアウトと退会の成功時は `/login` へ移動 |

- ログインが必要な画面は `_authed` レイアウトでまとめ、未ログインなら `/login?redirect=...` へ送る(戻り先は同一オリジンのパスのみ)
- タイムライン、チェックイン、自分のハコへの導線は640px以上でヘッダーに、640px未満で下部バーに表示。投稿と編集では下部バーを非表示
- 既定はダークテーマ。アカウントメニューからライト / 端末に合わせるを選べる(`localStorage` に保存)

## 7. 環境変数・バインディング(`wrangler.jsonc`)

| 名前 | 種別 | 内容 |
| --- | --- | --- |
| `DB` | D1 | メイン DB |
| `ASSETS` | Static Assets | 画面と静的ファイルの配信 |
| `AUTH_RATE_LIMITER` / `WRITE_RATE_LIMITER` | Rate Limiting | 前述 |
| `MOVIE_CACHE_TTL_SECONDS` | var | OGP キャッシュ TTL(秒) |
| `REGISTRATION_CODE` | secret(任意) | 新規登録の招待コード(Web・アプリ共通) |
| `REGISTRATION_OPEN` | 環境変数(任意) | 招待コード未設定時に、文字列 `true` で Web・アプリの新規登録を開放 |
| `WEBAUTHN_RP_ID` | var(任意) | アプリ向け WebAuthn の固定 RP ID(未設定時はリクエスト先ホスト名) |
| `IOS_APP_IDS` | var(任意) | iOS AASA で配信する `<TeamID>.<BundleID>`(カンマ区切り複数可) |
| `ANDROID_PACKAGE_NAME` | var(任意) | Android `assetlinks.json` のパッケージ名 |
| `ANDROID_CERT_SHA256` | var(任意) | Android 署名証明書の SHA-256 フィンガープリント(カンマ区切り複数可。`assetlinks.json` 配信と WebAuthn の `android:apk-key-hash:` 許可オリジン導出に使用) |
