# AGENTS.md — プロジェクト指示(全ツール共通の唯一の正本)

<!-- ai-agent-roles-kit v1.2.0 から導入(2026-12-20)。役割の内容を変えるときはマスタ(ai-agent-roles-kit)も確認する -->

> **Claude Code の読み込みについて**: Claude Code は v2.1.277 以降、
> `CLAUDE.md` が無ければ本ファイル (`AGENTS.md`) をネイティブに読み込む
> (公式: https://code.claude.com/docs/en/memory.md の「AGENTS.md」節)。
> **`CLAUDE.md` / `.claude/CLAUDE.md` / `CLAUDE.local.md` を作らないこと**——
> 作業ディレクトリ以上にこれらのファイルが存在すると本ファイルが読まれなくなる。
> `/init` は `CLAUDE.md` を生成するコマンドのため使わない。

> **Filesystem note:** on a case-insensitive filesystem (macOS APFS default),
> `AGENTS.md` and `agents.md` are the **same file**. This single file serves
> as the full project instructions for Claude Code, OpenAI Codex CLI, and
> Google Antigravity. If the repo is cloned onto a case-sensitive filesystem
> and a tool requires a lowercase `agents.md`, mirror this file verbatim — do
> not let the two drift apart. Antigravity auto-discovery of this file is not
> verified; supply it explicitly when needed.

UI/UX role definitions (`design-agent` / `implementer-agent` /
`reviewer-agent`) live in `agents/*.md`, which are their source of truth (see
"UI/UX Improvement Agent Routing" below). Everything else in this file is
itself the source of truth.

## プロジェクト概要

観た映画と映画館を記録(チェックイン)し、ログインしたメンバー全員で 1 つの
タイムラインを共有する Web サービス。作品情報は映画.com の作品ページ URL から OGP で
取り込み、★評価・感想・絵文字リアクションで交流する。ログインはパスキー。

要件: `docs/specification.md`(セットアップ手順は `README.md`)

### スタック

Cloudflare Workers / Hono / React 19 SPA(Vite 8 + `@cloudflare/vite-plugin`、
TanStack Router・Query)/ Tailwind CSS v4 + shadcn/ui / D1 + Drizzle / Zod 4。
認証はパスキー(SimpleWebAuthn)で、セッションは自前実装(D1 + Cookie)。1 Worker が
API(`/api/*`)と SPA 配信を兼ねる。セキュリティ境界は API 層の `requireUser`
ミドルウェア。技術スタックは bsm_contents_club にそろえている。

## エージェント役割分担(ユーザー指定・遵守すること)

機能開発用の役割分担表。後述の「UI/UX Improvement Agent Routing」(UX/UI 継続
改善の Design → Implement → Review ループ)とは別の運用である。

| 役割 | 担当 |
|---|---|
| 全体統括(方針判断・段取り・委任・進捗管理・ユーザーとの窓口・小さな作業) | Opus 5.6(Claude Code のメインセッション) |
| 設計判断・最終レビュー・git commit・本番デプロイ | Sonnet 5.6(Claude Code サブエージェント: `architect` / `release-manager`) |
| 実装・テストコード作成・コード調査/デバッグ・機械的な一括編集 | Codex(herdr 経由。手順は `docs/agent-ops/herdr-agent-ops.md`) |
| 設計書を含むドキュメント作成・Web 調査・動作確認/E2E 的検証・機能開発の事前レビュー | Antigravity(herdr 経由: CLI `agy`) |

使用モデルの既定値と選定理由は `docs/agent-ops/MODEL_SELECTION.md` を参照。

**Opus(全体統括)の担当**: 作業全体の進め方と各種の判断を一任されている
(ユーザー指定)。方針判断、作業の分解と順序付け、委任先の選定と起動、進捗確認・
完了待ち・承認(代理承認を含む)、各担当の成果物の受け取りと次工程への引き渡し、
ユーザーへの報告を行う。数行程度の編集や確認用のコマンド実行は Opus が自分で行い、
まとまった作業は各担当へ委任する。設計判断・最終レビュー・commit・本番デプロイは
自分では行わず Sonnet に任せる。

**Opus がユーザーの承認を得てから進めること**: 次に当たる場合は、判断材料と推奨案を
添えてユーザーに確認する。それ以外は Opus の判断で進めてよい。
- 本番デプロイ(毎回。Sonnet に実行させる前に承認を得る)
- 要件・仕様の変更、受け入れ基準を満たさない状態でのリリース
- 費用が発生・増加する変更(有料プラン・有料機能、新しいクラウドリソースの作成など)
- データやリソースの削除、取り消しにくい操作、外部への公開範囲が変わる操作
- 担当間で判断が割れ、Opus だけでは決めきれない設計上のトレードオフ

**Sonnet(設計判断・最終レビュー・commit・本番デプロイ)**: Claude Code の
サブエージェントとして Opus が起動する。役割ごとに別コンテキストで動かす。
- `architect`(`.claude/agents/architect.md`): 機能・画面・データ構造・API などの
  設計判断。要件と現状のコードを読み、方式・変更範囲・受け入れ条件・リスクを決めて
  Opus に返す。設計書への清書は Antigravity が行う。アプリのコードは編集しない。
  認証・セキュリティ・DB スキーマ変更などの高リスク設計では、Opus が設計判断に
  直接関与するか、判断前に Antigravity の一次調査を先行させる
- `release-manager`(`.claude/agents/release-manager.md`): 最終レビュー → git commit
  (→ push)→ 本番デプロイ。設計を決めた `architect` とも実装者とも別コンテキストで、
  差分・テスト結果・Antigravity の事前レビューを確認し、判定(合格 / 差し戻し)を
  出す。合格時のみ commit する。本番デプロイは Opus がユーザー承認を得たと明示した
  場合に限り実行し、デプロイ後に本番で確認して結果を報告する。差し戻し時はコードを
  直さず、修正点を Opus に返す

**Codex(実装)**: 実装に加えて、コード調査・デバッグ(リポジトリを読む、
テスト・コマンドで再現、原因特定)も担当する。ユニット/統合テストのコードは
実装と同じタスク内で作成する。決定済み内容を反映するだけの文書・設定の一括編集
(複数ファイルにまたがる機械的な編集)は effort を下げて
(`model_reasoning_effort=low`)行う。Codex は通常 Sol 系(難解なデバッグ・L 規模の高リスク実装・`sol` で詰まったときは Astra 系)の最新版、Antigravity は
Gemini の Neon 系の最新版を使う。

**Antigravity(ドキュメント作成・調査・検証)**: Sonnet(`architect`)が決めた設計を設計書として
まとめる作業と、要件・仕様・手順書・報告などのドキュメント作成、Web 調査(料金・
仕様など外部情報)、ブラウザでの動作確認・E2E 的検証を担当する。テストの十分性の
確認と実際に動かしての検証も、実装者とは独立した立場で行う。

**機能開発の事前レビュー**: Sonnet(`release-manager`)による最終レビューの前に、
Antigravity に別セッションで事前レビューを行わせる。実装を担当した Codex とは別
ツール・別ベンダーになるため、見落とし傾向を分けられる。`release-manager` は
この結果を踏まえて最終判定する。

### 標準の流れ(機能開発)

```text
1.   Opus        要件の確認・作業の段取り(必要ならユーザーに確認)
1.5. Antigravity 外部仕様・公式ドキュメントの一次調査(外部連携・規格が絡む場合のみ、2 より前または並列)
2.   Sonnet      設計判断(architect。高リスク設計は Opus も関与)
3.   Antigravity 設計書にまとめる → Opus が設計判断との整合を確認
4.   Codex       実装 + テストコード作成 + 検証
5.   Antigravity 事前レビュー + 動作確認(Codex とは別セッション)
6.   Sonnet      最終レビュー → git commit / push(release-manager)
7.   Opus        本番デプロイの承認をユーザーに依頼(デプロイがある場合)
8.   Sonnet      本番デプロイ + 本番での確認(release-manager)
9.   Opus        ユーザーへ結果を報告
```

**規模別の軽量ルート**: すべてを 9 ステップで回さず、変更規模に応じて省略してよい(独立レビューと `release-manager` による commit / deploy の原則は維持)。
- **S(軽微なバグ修正・依存更新・設定変更)**: 1.5・2(`architect`)・3(設計書)を省略。Codex 実装 → Antigravity 事前レビューまたは `release-manager` のどちらか 1 回の独立レビュー → commit
- **M(通常の機能追加・変更)**: 現行の標準フロー。設計書(3)は既存仕様書への追記で足りるなら省略可
- **L(認証・セキュリティ・DB スキーマ変更・外部仕様連携)**: 1.5 の一次調査を含めたフルフロー(必要に応じ高リスク設計に Opus を関与させる)

### 運用ルール

- Codex / Antigravity への指示は対話モードでよい。新規パネル作成は許可済み
- `herdr` の実際のコマンド手順(起動・指示送信・状態確認・承認)は
  `docs/agent-ops/herdr-agent-ops.md` を参照(動作確認済みのコマンドのみを記載。
  公式サイトの例は別バージョン向けのものが混在するため、実行前に必ずこのファイル
  で確認する)
- Codex / Antigravity が承認待ちになったら、Opus が画面で内容を精査し、問題なければ
  代理承認してよい
- 委任時は担当範囲(編集可能なファイル)を明示し、担当外の編集を禁止する。範囲外の
  ファイル作成は承認しない。完了報告は月別ファイル `docs/agent-notes/YYYY-MM.md` に
  追記させる(書式と一覧は `docs/agent-notes.md`)
- git commit / push は Sonnet(`release-manager`)が最終レビューに合格した後に
  実行する。Opus・Codex・Antigravity は commit / push をしない
- 本番デプロイは Sonnet(`release-manager`)だけが、Opus がユーザーの承認を得た後に
  行う。Codex・Antigravity にはデプロイ・本番の秘密情報の操作・クラウドリソースの
  作成/削除をさせない
- Codex の利用枠(ChatGPT プラン)は具体値が未確認のため、枠の消費状況を見て役割
  配分を調整する
- `main` への push で GitHub Actions(`.github/workflows/deploy.yml`)が本番 D1 の
  マイグレーションとデプロイを自動で実行する。`main` へのマージ・push は本番デプロイと
  同じ扱いとし、Opus がユーザーの承認を得てから `release-manager` が行う
- 開発は `develop` から作業ブランチを切り、PR は `develop` 向けに作る
- D1 のスキーマ変更は `src/server/db/schema.ts` を編集して `npm run db:generate` で
  マイグレーションを生成する。`migrations/` の SQL を手で書き換えない

## UI/UX Improvement Agent Routing

A **separate** workflow from the feature-development role table above: a
Design → Implement → Review loop for continuously improving the existing
site's UX/UI, run across Claude Code, OpenAI Codex CLI, and Google
Antigravity. `agents/*.md` are the single source of truth; every
tool-specific file (`.claude/agents/*.md`) is a thin adapter that points back
to them. Do not copy role content into new files.

This workflow does not apply automatically to backend work, typo fixes, or
agent-instruction maintenance. Read the applicable role definition before
working in that role.

```text
Design / UX analysis task       → read agents/DESIGN_AGENT.md      (role: design-agent)
Approved UI spec implementation → read agents/IMPLEMENTER_AGENT.md (role: implementer-agent)
Independent review task         → read agents/REVIEWER_AGENT.md    (role: reviewer-agent)
```

Claude Code adapters: `.claude/agents/design-agent.md`,
`.claude/agents/implementer-agent.md`, `.claude/agents/reviewer-agent.md`.

**An Implementer's own self-review must never be treated as a substitute
for Independent Review.** A change is not release-ready until
`reviewer-agent` (a separate context/session from whichever agent
implemented it) has produced a `PASS` or `CONDITIONAL PASS` in
`docs/design/REVIEW_REPORT.md`.

### 実行モデル

| 役割 | 第1案(通常) | 切替・代替 |
|---|---|---|
| design-agent | Claude Code の design-agent サブエージェント / Sonnet 5.6(`model: sonnet`) | 画面の視覚的な評価が中心の監査では Codex CLI / Astra 系の最新版(`gpt-6.3-astra`), `model_reasoning_effort=high`(`-i` / `--image` で画像入力) |
| implementer-agent | Codex CLI / Sol 系の最新版(`gpt-6.2-sol`), `model_reasoning_effort=high` | 軽微な修正のみ effort low。design とは必ず別セッションで実行 |
| reviewer-agent | Claude Code の reviewer-agent サブエージェント / Sonnet 5.6(`model: sonnet`)。メインセッション・design-agent とは別コンテキストで実行 | Claude quota が厳しい場合は Antigravity / Neon 系の最新版(`gemini-4-neon-high`) |

design-agent の成果物(`UX_AUDIT.md` / `IMPLEMENTATION_SPEC.md` など)は役割定義
どおり design-agent 自身が書く。reviewer は実装担当の Codex とは異なるベンダー・
別コンテキストにすることで独立レビュー要件を満たす。選定理由は
`docs/agent-ops/MODEL_SELECTION.md`、ワークフロー全体は `docs/design/README.md`。

**`release-manager` との合流ルール**: UI/UX 改善ループで `reviewer-agent` が
`docs/design/REVIEW_REPORT.md` に `PASS` または `CONDITIONAL PASS` を出した変更を
commit / deploy する場合、Antigravity の事前レビューを重ねて行う必要はない。
`release-manager` は UI 品質の再レビューを省略し、`REVIEW_REPORT.md` の判定・
差分・テスト結果・運用ルールの確認と commit / deploy に集中する(UI 以外の
バックエンド変更を含む場合は通常どおり最終レビューを行う)。

This routing section does not replace or override the feature-development
role table above (Opus / Sonnet / Codex / Antigravity).

## Project-wide rules that apply regardless of role

- Follow the write-access boundaries defined in the routed role file (for
  UI/UX work) or in the delegation instructions given for the task (for
  feature-development work). Do not edit files outside your assigned scope.
- Never claim a check passed if you did not run it. Never fabricate a
  measurement.

## 開発コマンド / Commands

担当と承認済みの範囲内で、実装・必要な検証・変更に起因する不具合の修正まで進める。
初回実装だけで止めず、結果と未確認事項を引き継ぐ。要件や権限に影響する未決事項は
確認し、独立して進められる作業は続ける。上記の役割分担・commit 手順・独立レビュー
要件は維持する。

Explicit user instructions take precedence over this file's guidance.
Within the authorized task and role, complete implementation, relevant
verification, and fixes for failures caused by the change before handing
off. Ask only when a missing decision affects requirements or needs new
authority, and continue independent in-scope work while waiting.

実行前にビルド定義(`package.json` など)を確認し、変更の影響範囲に応じて検証を
選ぶ。文書だけの変更は差分・参照先の確認を基本とし、全テストの一律実行は求めない。
実際の結果と未検証の項目を報告する。

```text
npm run dev               # Worker + SPA の開発サーバー
npm run build             # 本番ビルド
npm run typecheck         # tsc --noEmit
npm test                  # サーバーのテスト(vitest + @cloudflare/vitest-plugin、ローカル D1)
npm run test:e2e           # ブラウザー E2E(Playwright + Chromium、一時ローカル D1)
npm run db:generate       # Drizzle のマイグレーション生成
npm run db:migrate:local  # ローカル D1 へのマイグレーション適用
npm run db:migrate:remote # 本番 D1 へのマイグレーション適用(本番操作。release-manager のみ)
npm run deploy            # 本番マイグレーション → ビルド → デプロイ(release-manager のみ)

lint スクリプトは無い。
```
