# CinemaLog 🎬

映画館に特化したチェックイン＆コミュニケーションWebサービスです。映画館へのチェックインと感想を Discord サーバー(ギルド)単位のグループで共有し、通知チャンネルへ自動配信します。

すべて **Cloudflare 無料枠のみ**(Workers / D1 / Queues / Static Assets)で動作するように設計されています。

## 主な機能

- **映画館チェックイン** — 映画館名を指定してチェックインし、感想(レビュー)と★評価を投稿
- **作品情報の自動取得** — [映画.com](https://eiga.com) のURLを入力すると、OGP情報(タイトル・サムネイル・概要)をバックエンドで取得してキャッシュ(TTL付き)
- **グループタイムライン** — 同じ Discord ギルドに所属するメンバー同士でチェックインを共有。コメント・絵文字リアクションに対応
- **Discord 通知連携** — 感想投稿時、グループの通知チャンネルへ Webhook でリッチな Embed を自動送信(Queue 経由の非同期配信・リトライ・DLQ 付き)
- **Discord ログイン** — Better Auth による Discord OAuth 認証。ログイン時に所属ギルドを自動同期

## 技術スタック

| レイヤ | 技術 |
| --- | --- |
| フロントエンド | Vite + React 19 (SPA) / TanStack Query / Tailwind CSS |
| バックエンド API | Hono(同一 Worker 上の `/api/*`) |
| 認証 | Better Auth(Discord OAuth + Drizzle アダプター) |
| データベース | Cloudflare D1 + Drizzle ORM |
| 非同期処理 | Cloudflare Queues(Discord 通知配信) |
| バリデーション | Zod(client / server でスキーマ共有) |
| テスト | Vitest + @cloudflare/vitest-pool-workers(workerd + ローカル D1) |
| デプロイ | 単一 Cloudflare Worker(API + Static Assets を同一オリジン配信) |

## アーキテクチャ

```
                        ┌─────────────────────────────────┐
                        │      Cloudflare Worker           │
 Browser (React SPA) ──▶│  ├─ Static Assets (dist/client)  │
                        │  ├─ Hono API (/api/*)            │──▶ D1 (SQLite)
                        │  ├─ Queue consumer               │──▶ Discord Webhook
                        │  └─ Better Auth (/api/auth/*)    │──▶ Discord OAuth
                        └─────────────────────────────────┘
```

- SPA と API を同一オリジンで配信するため **CORS 不要**
- チェックイン登録と Discord 通知は分離: DB 登録成功後に Queue へエンキューして即応答し、配信は Queue コンシューマが担当(失敗時は自動リトライ + DLQ、`notification_outbox` で状態追跡)
- OGP 取得は `eiga.com` ドメイン限定(SSRF 対策)、`HTMLRewriter` によるストリーミングパースで CPU 10ms 制限内に収める
- 書込系・外部フェッチ系エンドポイントにはユーザー単位のレート制限(Rate Limiting バインディング)を適用

## ディレクトリ構成

```
/
├── wrangler.toml            # D1 / Queues / Static Assets / secrets バインディング
├── drizzle.config.ts
├── vite.config.ts
├── src/
│   ├── client/              # React SPA
│   ├── server/
│   │   ├── index.ts         # Hono アプリ(/api/* ルート集約)
│   │   ├── auth.ts          # Better Auth 設定(Discord + Drizzle/D1)
│   │   ├── db/              # Drizzle スキーマ・マイグレーション
│   │   ├── routes/          # checkins / comments / reactions / movies / groups
│   │   └── lib/             # ogp / discord / authz / ratelimit など
│   └── worker.ts            # エントリ: fetch / queue / scheduled
└── shared/                  # Zod スキーマ・型(client / server 共有)
```

## セットアップ

### 前提

- Node.js 22+
- Cloudflare アカウント(無料プランで可)
- Discord アプリケーション([Discord Developer Portal](https://discord.com/developers/applications) で作成し、OAuth2 の Client ID / Secret を取得。スコープは `identify` `guilds`)

### 1. 依存関係のインストール

```bash
npm ci
```

### 2. D1 データベースの作成

```bash
npx wrangler d1 create cinemalog
```

出力された `database_id` を `wrangler.toml` の `[[d1_databases]]` に設定します。

### 3. シークレットの設定

ローカル開発用に `.dev.vars` を作成します(gitignore 済み):

```ini
DISCORD_CLIENT_ID=...
DISCORD_CLIENT_SECRET=...
BETTER_AUTH_SECRET=...   # openssl rand -base64 32 などで生成
```

本番環境には `wrangler secret put` で登録します:

```bash
npx wrangler secret put DISCORD_CLIENT_ID
npx wrangler secret put DISCORD_CLIENT_SECRET
npx wrangler secret put BETTER_AUTH_SECRET
```

### 4. マイグレーションの適用

```bash
npm run db:migrate:local    # ローカル D1
npm run db:migrate:remote   # 本番 D1
```

### 5. 開発サーバーの起動

```bash
npm run build:client   # SPA を dist/client にビルド(初回・クライアント変更時)
npm run dev            # wrangler dev → http://localhost:8787
```

## npm スクリプト

| コマンド | 説明 |
| --- | --- |
| `npm run dev` | ローカル開発サーバー(wrangler dev) |
| `npm run build` | クライアントビルド + Worker のドライランビルド |
| `npm run deploy` | ビルドして Cloudflare へデプロイ |
| `npm run db:generate` | Drizzle スキーマからマイグレーション生成 |
| `npm run db:migrate:local` / `:remote` | D1 マイグレーション適用 |
| `npm test` | Vitest(workerd + ローカル D1 で実行) |
| `npm run typecheck` | TypeScript 型チェック |

## API 概要

すべて `/api/*` 配下。`/api/auth/*` 以外は認証必須(セッション Cookie)。

| パス | 内容 |
| --- | --- |
| `/api/auth/*` | Better Auth(Discord OAuth・セッション) |
| `/api/me` | ログイン中ユーザー情報 |
| `/api/groups` | グループ一覧・Discord ギルド再同期・Webhook 設定 |
| `/api/movies` | 映画.com URL から OGP 取得・キャッシュ |
| `/api/checkins` | チェックイン CRUD・タイムライン(カーソルページネーション) |
| `/api/comments` | チェックインへのコメント |
| `/api/reactions` | 絵文字リアクション |

すべての読み書きで「対象がリクエストユーザーの所属グループに属するか」を検証します(`src/server/lib/authz.ts` に集約)。

## データベース

主要テーブル(詳細は `src/server/db/schema.ts`):

- `group` — Discord ギルド。Webhook URL 設定済みのグループのみ `is_active`
- `user_group` — ユーザーとギルドの所属関係(ログイン時に差分同期)
- `movie` — 映画.com の作品情報キャッシュ(URL UNIQUE・TTL 付き)
- `checkin` — チェックイン本体(映画館名・評価・感想)
- `comment` / `reaction` — チェックインへのコメント・リアクション
- `notification_outbox` — Discord 通知の配信状態(pending / sent / failed)

認証系テーブル(`user` / `session` / `account` / `verification`)は Better Auth が管理します。

## CI / CD

GitHub Actions(`.github/workflows/deploy.yml`):

- **PR・push 時**: 型チェック + テスト
- **main への push 時**: テスト通過後、リモート D1 マイグレーション適用 → `wrangler deploy`

リポジトリの Secrets に `CLOUDFLARE_API_TOKEN` と `CLOUDFLARE_ACCOUNT_ID` の設定が必要です。

## 設計ドキュメント

開発の元となった要件・設計プロンプトは [docs/movie_swarm_app/prompt.md](docs/movie_swarm_app/prompt.md) を参照してください。
