# CinemaLog

観た映画と映画館を記録して、みんなと感想を共有するチェックインサービス。
映画.com の作品 URL から作品情報を取り込み、★評価・感想・絵文字リアクションで交流できます。ログインはパスキー。

- 仕様: [docs/specification.md](docs/specification.md)
- AI エージェントの役割分担: [AGENTS.md](AGENTS.md)(ai-agent-roles-kit 1.2.0 から導入)
- スタック: Cloudflare Workers / Hono / React 19 + Vite + TanStack Router・Query / Tailwind CSS v4 + shadcn/ui / D1 + Drizzle / パスキー(SimpleWebAuthn)

## 開発

```sh
npm install
cp .dev.vars.example .dev.vars   # 必要なら招待コードを設定
npm run db:migrate:local         # ローカル D1 にマイグレーションを適用
npm run dev                      # http://localhost:5173
```

パスキーは `localhost` では http でも使えます。

| コマンド | 内容 |
| --- | --- |
| `npm run dev` | 開発サーバー(Vite + Workers ランタイム) |
| `npm run build` | クライアントと Worker をビルド |
| `npm test` | サーバーのテスト(workerd + ローカル D1) |
| `npm run typecheck` | 型チェック |
| `npm run db:generate` | `src/server/db/schema.ts` からマイグレーションを生成 |
| `npm run db:migrate:local` / `db:migrate:remote` | マイグレーション適用 |
| `npm run deploy` | 本番マイグレーション → ビルド → デプロイ |

UI 部品の追加は `npx shadcn@latest add <component>`(生成先は `src/client/components/ui`)。

## 初回デプロイ

```sh
npx wrangler d1 create cinemalog          # 出力された database_id を wrangler.jsonc に書く
npx wrangler secret put REGISTRATION_CODE # 招待制にする場合のみ
npm run deploy
```

`main` への push では GitHub Actions が型チェック・テスト・ビルドの後にデプロイします
(リポジトリの Secrets に `CLOUDFLARE_API_TOKEN` と `CLOUDFLARE_ACCOUNT_ID` が必要)。

## ディレクトリ

```
src/
  client/   React SPA(routes/ がファイルベースルーティング、components/ui は shadcn/ui)
  server/   Hono API(routes/、lib/、middleware/、db/)
  shared/   クライアントとサーバーで共有する Zod スキーマ・型
migrations/ D1 マイグレーション
test/       テストのセットアップとヘルパー
```
