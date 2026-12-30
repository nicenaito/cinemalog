# シネハコ（Cinehako）

観た映画と映画館を記録して、みんなと感想を共有するチェックインサービス。
映画.com の作品 URL から作品情報を取り込み、★評価・感想・絵文字リアクションで交流できます。ログインはパスキー。

- 仕様: [docs/specification.md](docs/specification.md)
- モバイルアプリ向け API v1 設計書: [docs/mobile-api-design.md](docs/mobile-api-design.md) / OpenAPI 仕様: [docs/api/openapi.json](docs/api/openapi.json)
- AI エージェントの役割分担: [AGENTS.md](AGENTS.md)(ai-agent-roles-kit 1.2.0 から導入)
- スタック: Cloudflare Workers / Hono / React 19 + Vite + TanStack Router・Query / Tailwind CSS v4 + shadcn/ui / D1 + Drizzle / パスキー(SimpleWebAuthn)

## 開発

```sh
npm install
cp .dev.vars.example .dev.vars   # ローカル開発では新規登録を明示的に開放
npm run db:migrate:local         # ローカル D1 にマイグレーションを適用
npm run dev                      # http://localhost:5173
```

パスキーは `localhost` では http でも使えます。
新規登録とパスキーの追加には、画面ロックや PIN などで本人確認できる認証器が必要です。

| コマンド | 内容 |
| --- | --- |
| `npm run dev` | 開発サーバー(Vite + Workers ランタイム) |
| `npm run build` | クライアントと Worker をビルド |
| `npm test` | サーバーのテスト(`@cloudflare/vitest-plugin` + workerd + ローカル D1) |
| `npm run test:e2e` | Chromium で本番ビルドをプレビューし、画面操作と CSP を検証 |
| `npm run typecheck` | 型チェック |
| `npm run db:generate` | `src/server/db/schema.ts` からマイグレーションを生成 |
| `npm run db:migrate:local` / `db:migrate:remote` | マイグレーション適用 |
| `npm run openapi:generate` | v1 ルート定義から `docs/api/openapi.json` を生成 |
| `npm run deploy` | 本番マイグレーション → ビルド → デプロイ |

UI 部品の追加は `npx shadcn@latest add <component>`(生成先は `src/client/components/ui`)。

### ブラウザー E2E

```sh
npx playwright install chromium
npm run test:e2e
```

E2E は実行ごとに一時ディレクトリを作成し、ローカル D1 へのマイグレーションと作品キャッシュの投入を行います。開発用の `.dev.vars` と `.wrangler/state` から独立して動作します。映画.com の画像はテスト内で差し替え、認証には仮想パスキーを使います。

## 初回デプロイ

```sh
npx wrangler d1 create cinemalog          # DB 名は旧サービス名のまま。作成済みなら不要。出力された database_id を wrangler.jsonc に書く
npx wrangler secret put REGISTRATION_CODE # 招待制で新規登録を受け付ける場合
npm run deploy
```

`REGISTRATION_CODE` を設定すると、登録時に一致する招待コードが必要です。コードが未設定の場合は、環境変数 `REGISTRATION_OPEN=true` を明示したときだけ登録を受け付けます。

公開 URL には HTTPS を使用します。HTTP の画面とアプリ連携ファイルの GET・HEAD は HTTPS に転送され、HTTP の API リクエストは `403 https_required` を返します。API のリクエストボディは最大 64 KiB です。静的ファイルのセキュリティヘッダーは `public/_headers` で管理し、Workers の Version URL は無効にしています。

`main` への push では GitHub Actions が型チェック・サーバーテスト・ビルド・E2E の成功後にデプロイします
(リポジトリの Secrets に `CLOUDFLARE_API_TOKEN` と `CLOUDFLARE_ACCOUNT_ID` が必要)。

## モバイルアプリ向け API v1 とパスキー設定

### OpenAPI 仕様(`docs/api/openapi.json`)

ネイティブアプリ(iOS / Android)向け API v1(`/api/v1/*`)の契約は OpenAPI 3.0.3 形式で [docs/api/openapi.json](docs/api/openapi.json) に生成・コミットして管理します(`/api/v1/openapi.json` としての HTTP 配信は行いません)。
v1 のルートやスキーマを変更した場合は次を実行して更新してください。

```sh
npm run openapi:generate
```

`npm test` 内の `src/server/v1/openapi.test.ts` が、実装から生成した仕様とコミット済み `docs/api/openapi.json` の完全一致および Swift / Kotlin コード生成向けの制約を検証します。

### アプリ向けパスキー環境変数(`wrangler.jsonc` の `vars`)

次の 4 つはいずれも公開前提の設定値(秘密情報ではない)です。CI の `wrangler deploy` は `wrangler.jsonc` の内容でダッシュボード上の plain vars を上書きするため、値が確定したら **`wrangler.jsonc` の `vars`** に記載してコミットします(未設定のままでも Web とローカル開発は動作し、該当する `/.well-known/*` は `404` を返します)。

| 変数名 | 意味 | 設定例 |
| --- | --- | --- |
| `WEBAUTHN_RP_ID` | アプリ向け WebAuthn 検証で固定する RP ID。未設定時はリクエスト先ホスト名を使用。Web 本番ドメインと揃えることで Web・アプリ間で同じパスキーを共用できる | `cinehako.<サブドメイン>.workers.dev` |
| `IOS_APP_IDS` | `/.well-known/apple-app-site-association` に配信する `<TeamID>.<BundleID>`(カンマ区切りで本番・開発版を複数指定可) | `ABCDE12345.com.example.cinehako` |
| `ANDROID_PACKAGE_NAME` | `/.well-known/assetlinks.json` に配信する Android パッケージ名 | `com.example.cinehako` |
| `ANDROID_CERT_SHA256` | Android 署名証明書の SHA-256 フィンガープリント(`AA:BB:...` またはコロンなし 64 桁 hex、カンマ区切りで複数指定可)。`assetlinks.json` の配信と WebAuthn の `android:apk-key-hash:` 許可オリジン導出の両方に使用 | `AA:BB:...` |

### アプリ向けパスキー設定の手順

1. 公開ドメイン(例: `cinehako.<サブドメイン>.workers.dev`)を確定し、`wrangler.jsonc` の `vars.WEBAUTHN_RP_ID` に設定する(確定するまでは未設定のままにする)。
2. **iOS**: `vars.IOS_APP_IDS` に `<TeamID>.<BundleID>` を設定してデプロイし、`https://<host>/.well-known/apple-app-site-association` がリダイレクトなしの HTTP `200`・`Content-Type: application/json` で返ることを確認する。アプリ側の Associated Domains に `webcredentials:<host>` を設定する(開発中に Apple CDN キャッシュを回避する場合は `?mode=developer` と開発用署名、実機の「設定 > デベロッパ > Associated Domains Development」ON を使用し、App Store 提出前に外す)。
3. **Android**: `vars.ANDROID_PACKAGE_NAME` と `vars.ANDROID_CERT_SHA256`(debug 鍵・アップロード鍵・Google Play App Signing のアプリ署名鍵など必要な鍵をすべてカンマ区切りで列挙)を設定してデプロイし、`https://<host>/.well-known/assetlinks.json` がリダイレクトなしの HTTP `200`・`Content-Type: application/json` で返ること、および Google Digital Asset Links の Statement List API で取得・解釈されることを確認する。

> **注意(`workers.dev` のサブドメイン・Worker 名の変更禁止)**:
> パスキーは RP ID ドメインに紐づきます。`workers.dev` のサブドメインや Worker 名(`wrangler.jsonc` の `name`)、あるいは独自ドメインを変更して RP ID が変わると、**既存のパスキーは全員使えなくなります**(ネイティブアプリは `/.well-known/*` で RP ID ドメインに直接紐づくため、Web の Related Origin Requests でも代替できません)。運用開始前にドメインと Worker 名を確定し、以降は変更しないでください。

## ディレクトリ

```
src/
  client/   React SPA(routes/ がファイルベースルーティング、components/ui は shadcn/ui)
  server/   Hono API(routes/、services/、v1/、lib/、middleware/、db/)
  shared/   クライアントとサーバーで共有する Zod スキーマ・型
scripts/    OpenAPI 生成スクリプト(generate-openapi.ts)
docs/       仕様書・設計書・生成済み OpenAPI 仕様(api/openapi.json)
migrations/ D1 マイグレーション
test/       テストのセットアップとヘルパー
e2e/        Playwright のブラウザーテストとローカルプレビューの設定
```
