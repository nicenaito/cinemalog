# UI/UX 継続改善ワークフロー

このディレクトリは、複数の AI コーディングエージェント(Claude Code / OpenAI
Codex CLI / Google Antigravity)を使って、既存 Web サイトの UX/UI を
**設計 → 実装 → レビュー** の3段階に分けて継続的に改善するためのワークフローの
成果物置き場です。

## 目的

3つの AI に同じ作業をさせることが目的ではありません。**役割を明確に分離**し、
Markdown ファイルを介して成果物を引き継ぐことで、

- 設計の意図が実装で失われない
- 実装者の自己申告だけでリリース判定をしない(独立レビューを必須にする)
- どの AI ツール(Claude Code / Codex / Antigravity)を使っても同じ役割定義に従う

ことを実現します。役割定義の正本(source of truth)は `agents/` 配下の3ファイル
に一元化されており、各ツール固有のファイルはそこを指すだけの薄い Adapter/Router
です。

## 3つの Agent の役割

| Agent | 役割 | 正本 | 本番コードを書くか |
|---|---|---|---|
| `design-agent` | Senior Product Designer / UX Architect。UX/UIの診断・優先順位付け・実装仕様の作成 | [`agents/DESIGN_AGENT.md`](../../agents/DESIGN_AGENT.md) | 書かない |
| `implementer-agent` | Senior Frontend Engineer。設計仕様をコードへ反映 | [`agents/IMPLEMENTER_AGENT.md`](../../agents/IMPLEMENTER_AGENT.md) | 書く |
| `reviewer-agent` | 独立した QA/アクセシビリティレビュアー。実装コードは修正しない | [`agents/REVIEWER_AGENT.md`](../../agents/REVIEWER_AGENT.md) | 書かない(Findingとして指摘のみ) |

**重要**: `reviewer-agent` は `implementer-agent` とは独立した文脈(別セッション)
で動く必要があります。実装者自身による自己レビューは、独立レビューの代わりには
なりません。

## 各 Markdown の意味

| ファイル | 誰が書くか | 内容 |
|---|---|---|
| `UX_AUDIT.md` | design-agent | 現状サイトの問題点一覧(Issue/Evidence/User Impact/Severity/Proposed Fix/Confidence) |
| `IMPROVEMENT_BACKLOG.md` | design-agent | 優先順位付けされた改善項目(Impact/Effort/Risk/Priority) |
| `DESIGN_SYSTEM.md` | design-agent | Design Token・コンポーネント・状態(Hover/Focus/Errorなど)の定義 |
| `IMPLEMENTATION_SPEC.md` | design-agent | **Implementer との正式な契約**。`UI-001` のようなIDごとに、変更内容・Acceptance Criteria・Do Not Change を記述 |
| `IMPLEMENTATION_REPORT.md` | implementer-agent | 何を実装したか・何をテストしたか(実行していないテストは「実行していない」と正直に書く) |
| `REVIEW_REPORT.md` | reviewer-agent | 独立レビューの結果。Release Decision(PASS / CONDITIONAL PASS / FAIL)と Finding 一覧 |

## Workflow

このフローは UI/UX 改善の対象項目に適用します。文書の誤字修正、エージェント指示の
保守、無関係なバックエンド作業に自動適用しません。選択した役割の正本を読み、
関連資料は対象の仕様・画面・変更に必要な部分を参照します。限定的な修正のたびに
サイト全体の監査やすべての資料の再読込は行いません。

実装担当は対象の受入条件、影響に応じた検証、変更に起因する不具合の修正まで完了して
から引き継ぎます。通常の実装判断ごとに承認を取り直す必要はありません。要件や
担当権限に影響する判断は確認します。独立レビューによるリリース判定は維持します。

```text
design-agent
    ↓
UX_AUDIT.md
IMPROVEMENT_BACKLOG.md
DESIGN_SYSTEM.md
IMPLEMENTATION_SPEC.md
    ↓
implementer-agent
    ↓
Code Changes
IMPLEMENTATION_REPORT.md
Before / After (artifacts/ui/before, artifacts/ui/after)
    ↓
reviewer-agent
    ↓
REVIEW_REPORT.md
    │
    ├─ PASS / CONDITIONAL PASS → Release Candidate
    │
    └─ FAIL
         ↓
      implementer-agent が Finding ID 単位で修正
         ↓
      reviewer-agent が再レビュー(修正箇所を中心に)
```

## 開始方法

### Claude Code の場合

サブエージェントとして呼び出します(`.claude/agents/` に登録済み)。

```text
design-agent を使ってトップページの UX を監査して
```

```text
implementer-agent を使って UI-003 を実装して
```

```text
reviewer-agent を使って直近の変更をレビューして
```

### Codex CLI / Antigravity の場合

リポジトリルートの `AGENTS.md`(Codex 用。macOS のようなファイルシステムでは
大文字小文字を区別しないため `agents.md` と同一ファイルになります — 詳細は
`AGENTS.md` 冒頭の注記を参照)がルーティング先を示します。指示例:

```text
design-agent の役割で agents/DESIGN_AGENT.md に従い、トップページを監査して
docs/design/UX_AUDIT.md を更新してください。
```

## 再レビューの方法

`reviewer-agent` が `FAIL` を出した場合、`REVIEW_REPORT.md` の `## Findings` に
並んだ `REV-001` のような ID ごとに `implementer-agent` が修正します。修正後、
`reviewer-agent` は **原則としてその Finding ID に関係する範囲だけ**を再レビュー
します(修正が広範囲に影響する場合を除き、全ゲートをやり直す必要はありません)。

## Release 判定

`reviewer-agent` が `REVIEW_REPORT.md` の `## Release Decision` に記載する3段階:

- **PASS** — そのままリリース候補
- **CONDITIONAL PASS** — Medium/Low の指摘のみ残っている状態。指摘は
  `IMPROVEMENT_BACKLOG.md` に転記してフォローアップとして追跡する
- **FAIL** — Critical な regression、主要フローの破壊、アクセシビリティの
  Blocker、Acceptance Criteria の重大な未達、主要な Responsive 崩れ、
  Build/Test の失敗、測定済みの重大な性能劣化のいずれかがある場合

## 共通原則

3つの Agent すべてに共通するルール(詳細は各正本ファイルを参照):

- 事実と推測を区別する。推測は推測と明記する
- 変更前に既存コードを調査する
- 既存機能を壊さない
- ユーザー価値を見た目の新しさより優先する
- 既存の Design System を優先して拡張する(作り直さない)
- 大規模な変更より、検証可能な小さい変更を優先する
- 実行していないテストを「実行済み」と報告しない
- 計測していない数値を作らない
- 自分の担当範囲を超える変更は、担当の Agent へ引き継ぐ(自分で手を出さない)

## 指示の保守方針

常時読み込むルーターは短く保ち、役割固有の指示は `agents/*.md` を正本とします。
アダプターの説明は適用条件を簡潔に示し、手順や完了条件を重複させません。
異なるモデルでも共有するため、権限境界と成果物の要件を残し、全資料の読込や
全テスト実行を一律に要求する指示は避けます。

見直しの参考: [Rethinking skills and prompts for GPT-6 Astra](https://x.com/pvncher/status/2095991462416490862)
(2026-09-04)、[OpenAI prompting guidance](https://developers.openai.com/api/docs/guides/latest-model)。
