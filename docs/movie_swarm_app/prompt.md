# 映画館特化型チェックイン＆コミュニケーションアプリ開発プロンプト

## プロジェクト概要
映画館に特化したSwarm（位置情報・チェックインアプリ）のようなWebサービスを新規開発します。
既存のソースコードは破棄し、以下のベスト設計に基づきゼロから実装してください。主軸となる機能は次の4点です。

- 映画館へのチェックイン
- 映画.comのURLを用いた作品情報の紐付け（OGPから取得・キャッシュ）
- チェックインに伴う感想（レビュー）の投稿
- Discordサーバー（ギルド）単位でのユーザーグループ機能と、Discordへの通知連携

## 最重要制約: Cloudflare 無料枠内で完結させること
インフラは **Cloudflare の無料（Free）プランのみ** で動作させます。追加課金が必要な構成は採用しないでください。
2026年時点の主な無料枠上限（実装時に最新値を再確認すること）と、それを踏まえた設計方針は以下の通りです。

| サービス | 無料枠の主な上限 | 設計上の含意 |
| --- | --- | --- |
| Workers（compute） | 100,000 リクエスト/日、CPU 10ms/呼び出し | SSR重量級フレームワークは避け、フロントはSPA（静的配信）でWorkerのCPUを消費しない構成にする |
| Workers Static Assets | 静的アセット配信は無料 | フロントのビルド成果物はStatic Assetsで配信（配信自体はWorker CPUを消費しない） |
| D1 | 5GB、読取 500万行/日、書込 10万行/日 | 一覧はページネーション＋インデックス必須。N+1回避（JOIN集約）。映画情報はキャッシュして書込を節約 |
| Queues | 10,000 operations/日 | Discord通知の非同期配信に使用（1チェックイン＝約1 op で十分収まる） |
| Durable Objects（SQLite） | 100,000 リクエスト/日、5GB | レート制限や一時的な整合カウンタが必要な場合のみ任意採用 |
| R2 | 10GB、Class A 100万/月、Class B 1000万/月、egress無料 | OGPサムネイル画像のキャッシュ用途に任意採用（まずは外部URL直参照でも可） |
| Cron Triggers | 無料 | Queuesを使わない場合の通知リトライや、映画情報の定期再取得に使用 |

> **ポイント**: 課金要因になりやすい「常時稼働サーバ」「マネージドDB」「外部認証SaaS」は使わず、Cloudflareのサーバーレス原始要素（Workers / D1 / Queues / Static Assets）だけで構成します。

## 技術スタック（決定事項・代替案は原則採らない）
- **デプロイ構成**: **単一の Cloudflare Worker** がAPIとフロントの静的アセットの両方を配信する（Pages と Workers を分離しない → デプロイ1つ・同一オリジンでCORS不要）。
- **フロントエンド**: **Vite + React 19（SPA）**。ルーティングは TanStack Router（または React Router）、データ取得・キャッシュは **TanStack Query**。ビルド成果物を Workers Static Assets で配信。
- **バックエンド API**: **Hono**（同一Worker上、`/api/*` にマウント）。
- **認証**: **Better Auth**（Discordプロバイダー + **Drizzle アダプター経由で D1** にセッション保存）。※ Better Auth は D1 専用アダプターではなく Drizzle アダプターを用い、接続先を D1 にする。
- **データベース / ORM**: **Cloudflare D1 + Drizzle ORM**（マイグレーションは `drizzle-kit` + `wrangler d1 migrations`）。
- **非同期処理**: **Cloudflare Queues**（Discord通知の配信・リトライ・DLQ）。
- **スタイリング**: **Tailwind CSS**（モバイルファースト、ダークモード対応）。
- **バリデーション**: **Zod**（APIの入出力スキーマを共有）。
- **テスト**: **Vitest + @cloudflare/vitest-pool-workers**（workerd + ローカルD1で実行）。
- **インフラ**: Cloudflare Workers / D1 / Queues / Static Assets（+ 任意で R2・Durable Objects）。

### 推奨リポジトリ構成
```
/
├── wrangler.toml              # D1 / Queues / Static Assets / secrets バインディング
├── drizzle.config.ts
├── vite.config.ts
├── src/
│   ├── client/               # React SPA（画面・コンポーネント・hooks）
│   ├── server/
│   │   ├── index.ts          # Hono アプリ（/api/* ルート集約）
│   │   ├── auth.ts           # Better Auth 設定（Discord + Drizzle/D1）
│   │   ├── db/
│   │   │   ├── schema.ts     # Drizzle スキーマ
│   │   │   └── migrations/
│   │   ├── routes/           # checkins / comments / reactions / movies / groups
│   │   └── lib/
│   │       ├── ogp.ts        # 映画.com OGP取得（HTMLRewriter）
│   │       ├── discord.ts    # guilds取得・Webhook Embed送信
│   │       └── authz.ts      # 所属グループ検証
│   └── worker.ts             # エントリ: fetch(Hono+Assets) / queue(consumer) / scheduled(cron)
└── shared/                   # Zodスキーマ・型（client/server 共有）
```

## 主な機能要件
1. **認証・ユーザー管理（Discord連携）**
   - DiscordアカウントでのOAuthログイン。OAuthスコープは `identify` と `guilds`（メール不要なら `email` は省略）。
   - ログイン時に、`account` テーブルに保存された Discord アクセストークンで `GET /users/@me/guilds` を呼び、所属ギルド一覧を取得。
   - ギルドを `group` テーブルへ upsert し、`user_group`（中間テーブル）を差分同期。トークンは期限切れするため、**ログインごとに再同期** ＋ 手動「再同期」ボタンを用意。
   - グループは、管理権限を持つユーザーが Webhook URL と通知チャンネルを設定して初めて `is_active = true`（アプリ利用可能）にする。これにより所属数百ギルドの流入を防ぐ。
2. **チェックイン・感想投稿機能**
   - 映画館名（＋任意で位置情報）を指定してチェックイン。投稿先グループを選択。
   - 「映画.comのURL」を入力し、OGP情報（タイトル・サムネイル・概要）をバックエンドで取得して `movie` に紐付け。
   - 取得済み映画は `movie`（`url` UNIQUE）をキャッシュとして利用し、TTL内は再取得しない（書込節約・映画.comへの負荷軽減）。
   - チェックインと同時に感想（任意で★評価）をテキスト投稿。
3. **グループ内コミュニケーション機能**
   - 同一グループ所属ユーザー間でチェックイン／感想のタイムラインを共有（`created_at` 降順・カーソルページネーション）。
   - 感想への「コメント」機能と「リアクション（絵文字）」機能。
   - **認可**: すべての読み書きで、対象が「リクエストユーザーの所属グループ」に属するかを検証（`lib/authz.ts` に集約）。
4. **Discord連携（外部通知）**
   - 感想投稿時、対象グループの通知チャンネルへ Webhook でリッチな Embed（映画タイトル・サムネイル・映画館名・感想抜粋・投稿者・アプリ内リンク）を送信。
   - チェックイン処理では **通知の成否と本体登録を分離**: DB登録成功後に Queue へエンキューし、即座にユーザーへ応答。配信は Queue コンシューマが担当し、失敗時は自動リトライ＋DLQ。Webhook URL は機密情報として扱う。

## データベース設計（Drizzle ORM）
- ID は列挙攻撃を避けるため **文字列PK（`crypto.randomUUID()`）** を基本とする（Better Auth のID方針とも整合）。全テーブルに `created_at`、更新のあるものに `updated_at` を付与。
- Better Auth が生成・管理するテーブル（`user` / `session` / `account` / `verification`）はCLIで生成。`user` には additionalFields として `discordId` / `username` / `avatarUrl` を追加。以下はドメインテーブル。

- `group`: id (PK), discord_guild_id (UNIQUE), name, icon_url, webhook_url (nullable, 機密), notify_channel_id (nullable), is_active (default false), created_at, updated_at
- `user_group`: user_id (FK), group_id (FK) — (user_id, group_id) 複合PK。Discordギルドから差分同期
- `movie`: id (PK), url (UNIQUE, 映画.com URL), title, image_url, description, source (default 'eiga.com'), fetched_at, created_at
- `checkin`: id (PK), user_id (FK), group_id (FK), theater_name, movie_id (FK), rating (nullable int), review_text, watched_at (nullable), created_at, updated_at — index (group_id, created_at desc), (user_id)
- `comment`: id (PK), checkin_id (FK), user_id (FK), body, created_at — index (checkin_id)
- `reaction`: id (PK), checkin_id (FK), user_id (FK), emoji, created_at — UNIQUE (checkin_id, user_id, emoji)、index (checkin_id)
- `notification_outbox`: id (PK), checkin_id (FK), group_id (FK), status ('pending'|'sent'|'failed'), attempts, last_error, created_at, sent_at — 通知の冪等性・可観測性のため記録（Queueコンシューマが更新）

> FK には適切な ON DELETE 挙動（例: checkin 削除時に comment/reaction をカスケード）とインデックスを設定すること。

## 非機能要件・セキュリティ
- **認可の一元化**: 各エンドポイントで所属グループ検証を必ず通す。
- **シークレット管理**: Discord Client ID/Secret、Better Auth シークレット、Webhook 署名鍵は `wrangler secret` で管理し、リポジトリに含めない。グループの `webhook_url` は機密として扱い、ログ出力しない。
- **入力バリデーション（Zod）**: 映画.com のドメイン検証、URL正規化、感想テキスト長制限、絵文字コード検証。
- **レート制限**: OGP取得・投稿系エンドポイントに Cloudflare の Rate Limiting バインディング（または Durable Object カウンタ）を適用。
- **SSRF/取得先制限**: OGP取得は `eiga.com` ドメインに限定し、リダイレクト追跡を制限。
- **CPU予算**: 10ms/呼び出しを意識し、OGPパースは `HTMLRewriter`（ストリーミング・低コスト）で行い、重い配信処理は Queue コンシューマ側へ退避。
- **エラーハンドリング**: OGP取得失敗・Discord通知失敗時のユーザー向けメッセージとログ方針を明確化（本体登録は通知失敗に引きずられない）。
- **可観測性**: 主要イベントを構造化ログ出力。`notification_outbox` で通知状態を追跡。

## 開発ステップと指示
以下のステップに沿って、アーキテクチャの提案・具体コード・セットアップ手順を提示してください。**一度に全て出力せず、ステップごとに区切って進めてください。** 各ステップ冒頭で前提を明示すること。

**Step 1: プロジェクトのセットアップ**
単一Worker（Vite + React SPA + Hono + Static Assets）の構築手順、必要パッケージ（`hono`, `drizzle-orm`, `drizzle-kit`, `better-auth`, `zod`, `@tanstack/react-query`, `vitest`, `@cloudflare/vitest-pool-workers` 等）のインストールコマンド、`wrangler.toml`（D1・Queues・Static Assets バインディングと secrets）と `vite.config.ts` の初期設定を提示。

**Step 2: データベースとORMの構築**
上記スキーマ（制約・インデックス・ON DELETE）を反映した Drizzle スキーマ定義と、`drizzle-kit` によるマイグレーション生成、`wrangler d1 migrations apply`（ローカル／リモート両環境）の手順を提示。

**Step 3: 認証の実装（Better Auth + Discord）**
Better Auth の Discord OAuth 設定（`identify`・`guilds` スコープ）と、Drizzle アダプター経由で D1 にセッション保存する実装を提示。`account` のアクセストークンを用いてギルドを取得し、`group` / `user_group` へ差分同期するロジック（管理権限判定・`is_active` 制御含む）も提示。

**Step 4: バックエンドAPIの実装（Hono）**
各エンドポイントに認可（所属グループ検証）とZodバリデーションを組み込んだ実装コードを提示。
- 映画.com URL から OGP を取得し `movie` にキャッシュ（TTL・SSRF対策・HTMLRewriter）
- checkin / comment / reaction の CRUD（カーソルページネーション・JOIN集約でN+1回避）
- チェックイン成功後に Queue へエンキュー → **Queue コンシューマ**で Discord Webhook（Embed）配信・リトライ・`notification_outbox` 更新

**Step 5: フロントエンドUIの実装**
モバイルファースト・ダークモード・マイクロインタラクションを意識した以下画面の実装コードを提示。TanStack Query でサーバ状態をキャッシュし、Worker/D1 のリクエストを節約。
- ログイン画面（Discord OAuth）
- タイムライン画面（グループ切替・コメント・リアクション）
- チェックイン投稿画面（映画.com URL入力 → OGPプレビュー → 感想投稿）

**Step 6: テストとデプロイ**
Vitest（`@cloudflare/vitest-pool-workers`）による主要APIのユニット/統合テスト方針と、GitHub Actions + `wrangler deploy` による無料枠内CI/CDの手順を提示。
