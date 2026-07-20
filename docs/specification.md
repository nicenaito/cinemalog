# CinemaLog 仕様書

## 1. アプリ概要

映画館に特化したチェックイン＆共有 Web サービス。ユーザーは Discord アカウントでログインし、所属する Discord ギルド(=グループ)単位で「どの映画館で・何を観て・どう感じたか」を投稿・共有する。投稿はグループの Discord チャンネルへ Webhook で自動通知される。

インフラは **Cloudflare 無料枠のみ**(Workers / D1 / Queues / Static Assets / Rate Limiting)で完結する設計。

## 2. 技術構成

| レイヤ | 技術 |
| --- | --- |
| フロントエンド | Vite + React 19 SPA(`src/client/main.tsx`)/ TanStack Query / Tailwind CSS |
| バックエンド API | Hono(同一 Worker 上の `/api/*`)。SPA と同一オリジン配信のため CORS 不要 |
| 認証 | Better Auth + Discord OAuth(スコープ `identify` `guilds`)、Drizzle アダプター |
| データベース | Cloudflare D1(SQLite)+ Drizzle ORM |
| 非同期処理 | Cloudflare Queues(Discord 通知配信、max_batch_size=10、リトライ3回、DLQ あり) |
| バリデーション | Zod スキーマを `shared/schemas.ts` でクライアント/サーバー共有 |
| テスト | Vitest + @cloudflare/vitest-pool-workers(workerd + ローカル D1) |
| CI/CD | GitHub Actions — PR/push で型チェック+テスト、main への push でマイグレーション適用 → deploy |

エントリポイントは `src/worker.ts` で、次の2ハンドラを持つ:

- `fetch` — `/api/*` は Hono アプリへ、それ以外は静的アセット(`dist/client`、SPA フォールバック)
- `queue` — Discord 通知の Queue コンシューマ

## 3. 機能仕様

### 3.1 認証・ユーザー

- Discord OAuth のみ(`/api/auth/sign-in/discord`)。セッションは Cookie ベース
- `/api/auth/*` 以外の全 API はセッション必須(未認証は 401)
- `user` テーブルには Better Auth 標準カラムに加えて `discordId` / `username` / `avatarUrl` を保持

### 3.2 グループ(Discord ギルド連携)

- `POST /api/groups/sync` で Discord API から所属ギルドを取得し、`groups` / `user_group` に upsert。脱退したギルドの所属レコードは削除(差分同期)
- ギルドの管理権限を持つユーザーは `can_manage: true` となり、グループ設定を編集可能
- グループ設定(`PATCH /api/groups/:groupId`、管理者のみ): Discord Webhook URL(`https://discord.com/api/webhooks/` 始まりのみ許可、最大512字)と通知チャンネル ID を登録
- **Webhook URL と通知チャンネル ID の両方が設定済みの場合のみ `is_active` となり、チェックイン投稿が可能になる**
- Webhook URL は機密扱いで API レスポンスには返さず、`hasWebhook`(設定済みか)のみ返す

### 3.3 映画情報(OGP 取得)

- `POST /api/movies/preview` に映画.com の URL を渡すと、OGP(タイトル・画像・概要)を取得して `movie` テーブルにキャッシュ
  - URL UNIQUE、TTL は `MOVIE_CACHE_TTL_SECONDS`(デフォルト 604800 秒 = 7日)
- URL バリデーション(SSRF 対策、`shared/schemas.ts` の `movieUrlSchema`):
  - https 必須
  - ホストは `eiga.com` / `*.eiga.com` のみ
  - ポート指定・認証情報付き URL は拒否
  - クエリ・ハッシュは正規化で除去
- 取得は `HTMLRewriter` によるストリーミングパースで Workers の CPU 10ms 制限内に収める

### 3.4 チェックイン

- `POST /api/checkins` — 投稿項目:
  - `groupId`(UUID、所属グループのみ)
  - `theaterName`(映画館名、1〜120字)
  - `movieUrl`(映画.com URL)
  - `reviewText`(感想、最大2000字、任意)
  - `rating`(★1〜5、任意)
  - `watchedAt`(鑑賞日、任意)
- チェックイン本体と通知 outbox レコードを `db.batch` で**原子的に登録**し、その後 Queue へエンキュー。エンキュー失敗でもチェックイン自体は成功扱い(outbox が pending で残り追跡可能)
- `GET /api/checkins?groupId=...` — グループのタイムライン取得
  - **カーソルページネーション**: カーソルは `createdAtMs_id` 形式。同時刻の行を取りこぼさないよう id でタイブレーク。limit は 1〜50(デフォルト20)
  - 各項目に投稿者情報・映画情報・コメント数・絵文字別リアクション集計(自分が押したかの `mine` フラグ付き)を含む
  - リアクションはページ内チェックイン分を1クエリで取得して集計(N+1 回避)

### 3.5 コメント

- `GET /api/comments/:checkinId` — 作成順で最大200件。投稿者名・アバター付き
- `POST /api/comments/:checkinId` — 本文 1〜1000字

### 3.6 リアクション

- `GET /api/reactions/:checkinId` — 絵文字別の集計(count と自分の `mine` フラグ)
- `POST /api/reactions/:checkinId` — 絵文字を1つ追加
  - 絵文字は `RGI_Emoji` 正規表現で検証(ZWJ 結合・肌色修飾・国旗を1絵文字として扱い、数字や `#` は拒否)。`:custom_name:` 形式も許可
  - 同一ユーザー×同一チェックイン×同一絵文字は UNIQUE(重複は `onConflictDoNothing`)
- `DELETE /api/reactions/:checkinId/:emoji` — 自分のリアクションを削除

### 3.7 Discord 通知(Queue コンシューマ)

- チェックイン投稿時に outbox(pending)を作成 → Queue 経由でコンシューマがグループの Webhook へリッチ Embed を送信
- **冪等性**: 再配信時は outbox の status が `sent` なら ack のみで二重通知しない
- 失敗時は attempts / lastError を記録して `retry()`。最大4回試行(初回+リトライ3回、`wrangler.toml` の `max_retries` と一致させる)で `failed` にし、DLQ(`cinemalog-notifications-dlq`)へ移送

### 3.8 認可(横断的)

全ての読み書きで「対象がリクエストユーザーの所属グループに属するか」を `src/server/lib/authz.ts` に集約して検証:

- `assertGroupMember` — グループメンバーであること
- `assertGroupManager` — グループ管理者(`can_manage`)であること
- `assertCheckinAccess` — チェックインが所属グループに属すること

### 3.9 レート制限(横断的)

- 書込系・外部フェッチ系エンドポイント(checkin / comment / reaction / sync / ogp)に、Cloudflare Rate Limiting バインディングでユーザー単位 **20回/60秒** を適用(スコープ別キー `{scope}:{userId}`)
- 超過時は 429。バインディング未設定時(ローカルテスト等)は素通し

## 4. API 一覧

すべて `/api/*` 配下。`/api/auth/*` 以外は認証必須(セッション Cookie)。RL = レート制限あり。

| メソッド・パス | 内容 | 認可 |
| --- | --- | --- |
| `GET/POST /api/auth/*` | Better Auth(Discord OAuth・セッション) | 不要 |
| `GET /api/me` | ログイン中ユーザー情報 | 認証 |
| `GET /api/groups` | 所属グループ一覧 | 認証 |
| `POST /api/groups/sync` | Discord ギルド再同期 | 認証 + RL |
| `PATCH /api/groups/:groupId` | Webhook/通知チャンネル設定 | グループ管理者 |
| `POST /api/movies/preview` | 映画.com OGP 取得・キャッシュ | 認証 + RL |
| `GET /api/checkins` | タイムライン(カーソル式) | グループメンバー |
| `POST /api/checkins` | チェックイン投稿 | グループメンバー + RL |
| `GET /api/comments/:checkinId` | コメント一覧 | チェックインのグループメンバー |
| `POST /api/comments/:checkinId` | コメント投稿 | 同上 + RL |
| `GET /api/reactions/:checkinId` | リアクション集計 | 同上 |
| `POST /api/reactions/:checkinId` | リアクション追加 | 同上 + RL |
| `DELETE /api/reactions/:checkinId/:emoji` | 自分のリアクション削除 | 同上 |

## 5. データモデル(D1 / `src/server/db/schema.ts`)

| テーブル | 内容 |
| --- | --- |
| `user` / `session` / `account` / `verification` | Better Auth 管理(user に discordId・username・avatarUrl を追加) |
| `groups` | Discord ギルド。`discord_guild_id` UNIQUE、`webhook_url`・`notify_channel_id`・`is_active` |
| `user_group` | 所属関係(user_id + group_id の複合 PK、`can_manage` フラグ) |
| `movie` | 映画.com 作品キャッシュ(`url` UNIQUE、`fetched_at` で TTL 判定) |
| `checkin` | 映画館名・評価・感想・鑑賞日。`(group_id, created_at)` インデックスでタイムライン最適化 |
| `comment` | チェックインへのコメント |
| `reaction` | チェックインへの絵文字リアクション(checkin×user×emoji UNIQUE) |
| `notification_outbox` | 通知配信状態(pending / sent / failed、attempts・lastError・sentAt) |

- タイムスタンプはミリ秒 epoch(`timestamp_ms`)、デフォルトは `unixepoch('subsec') * 1000`
- 外部キーは基本 cascade 削除、`checkin` → `movie` のみ restrict
- ID は `crypto.randomUUID()` で生成

## 6. 画面構成(SPA、単一画面)

1. **ログイン画面** — 未認証時。「Discordでログイン」ボタンのみ
2. **メイン画面** — サイドバー(グループ一覧+再同期ボタン)と、選択グループのコンテンツ:
   - 管理者のみ: グループ設定パネル(Webhook URL・通知チャンネル ID)
   - グループが active な場合: チェックイン投稿フォーム(URL 入力の blur で映画プレビュー表示、★1〜5、鑑賞日)+ 無限スクロール式タイムライン(「もっと見る」)
   - inactive の場合: 設定を促すメッセージ(管理者/一般メンバーで文言が異なる)
   - 各チェックインカード: ポスター画像・投稿者・映画館名・感想・★・リアクションバー(プリセット絵文字 👍❤️🎬😂😭🔥 のピッカー)・コメント欄(トグル表示)

## 7. 環境変数・バインディング(`wrangler.toml`)

| 名前 | 種別 | 内容 |
| --- | --- | --- |
| `DB` | D1 | メインデータベース |
| `ASSETS` | Static Assets | `dist/client`(SPA フォールバック) |
| `NOTIFICATION_QUEUE` | Queue producer | 通知エンキュー |
| `RATE_LIMITER` | Rate Limiting | 20回/60秒(ユーザー単位) |
| `APP_URL` | var | アプリの公開 URL(Better Auth の baseURL 兼 Embed リンク) |
| `MOVIE_CACHE_TTL_SECONDS` | var | 映画情報キャッシュ TTL(デフォルト 604800) |
| `DISCORD_CLIENT_ID` / `DISCORD_CLIENT_SECRET` / `BETTER_AUTH_SECRET` | secret | OAuth・セッション署名 |

## 8. 関連ドキュメント

- 開発の元となった要件・設計プロンプト: [docs/movie_swarm_app/prompt.md](movie_swarm_app/prompt.md)
- セットアップ手順・npm スクリプト: [README.md](../README.md)
