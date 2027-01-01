# 使用モデルと選定理由

ai-agent-roles-kit v1.2.0 の既定値(2026-12-13 時点)。

## 基本方針

- **Claude Code**: 全体統括は Opus 5.5(`opus`)、設計判断・最終レビュー・commit・本番デプロイは Sonnet 5.5(`sonnet`)
- **Codex**: Sol 系の最新版を使う。2026-11-29 時点では `gpt-6.2-sol`
- **Antigravity**: Gemini の Neon 系の最新版を使う。2026-11-29 時点では
  `gemini-4-neon-*`

Codex と Antigravity のモデル名は、新しい版が出ると変わる。下記の具体的な名前は
上の方針に従った時点の値であり、方針のほうを正とする。

## 最新版の確かめ方

| ツール | 確かめ方 | 見るところ |
|---|---|---|
| Codex | `jq -r '.models[] \| select(.visibility=="list") \| [.slug, .description] \| @tsv' ~/.codex/models_cache.json` | `gpt-<版>-sol` のうち版の数字が最も大きいもの。説明が "Previous generation" / "Legacy" のものは使わない |
| Antigravity | `agy models` | `gemini-<版>-neon-<effort>` のうち版の数字が最も大きいもの |

`models_cache.json` は Codex を起動したときに更新される。新しい版が出ていたら、
`AGENTS.md` の表、本ファイル、`herdr-agent-ops.md` の 6 節のモデル名をまとめて
書き換える。

## 前提として使える環境

| ツール | 起動方法 | 使うモデル |
|---|---|---|
| Claude Code | メインセッション(Opus 5.5 `opus`)/ `.claude/agents/*` サブエージェント(`architect` / `release-manager` / `design-agent` / `implementer-agent` / `reviewer-agent` は Sonnet 5.5 `sonnet`) | Opus 5.5 / Sonnet 5.5 |
| OpenAI Codex CLI | herdr 経由(`--kind codex`) | `gpt-6.2-sol`(effort は `-c model_reasoning_effort=` で指定) |
| Google Antigravity | herdr 経由(`--kind agy`) | `gemini-4-neon-high`(effort はモデル名の末尾で指定: low / medium / high / xhigh) |
| herdr | 0.9.5 | — |

## 機能開発

| 担当 | モデル | 理由 |
|---|---|---|
| 全体統括(方針判断・段取り・委任・ユーザー窓口) | Opus 5.5 | 判断を一任されるため、最も推論力の高いモデルを統括に置く |
| 設計判断(`architect`) | Sonnet 5.5 | 統括と設計の文脈を分け、Opus の利用枠を統括に集中させる |
| 最終レビュー・commit・本番デプロイ(`release-manager`) | Sonnet 5.5 | 設計を決めた `architect`・実装者とは別コンテキストで判定する |
| 実装・テスト作成・コード調査 | Codex / `gpt-6.2-sol`, effort high | Sol 系の最新版。判断を伴う作業なので effort を上げる |
| 機械的な一括編集・軽微な修正 | Codex / `gpt-6.2-sol`, effort low | 判断を伴わない作業で利用枠を節約する |
| 設計書・文書作成・Web 調査・E2E・事前レビュー | Antigravity / `gemini-4-neon-high` | 実装の Codex(OpenAI)、最終レビューの Sonnet(Anthropic)のどちらとも別ベンダーにして、見落とし傾向を分ける |

## UI/UX 改善ループ

| 役割 | 第1案 | 切替・代替 |
|---|---|---|
| design-agent | Claude Code / Sonnet 5.5 | 画像入力が必要な視覚監査は Codex / `gpt-6.2-sol`, effort high(`-i` / `--image`) |
| implementer-agent | Codex / `gpt-6.2-sol`, effort high | 軽微な修正は effort low。Claude Code 側で実行する場合のアダプターは Sonnet 5.5(Opus 枠を実装に消費しないため) |
| reviewer-agent | Claude Code / Sonnet 5.5 | Claude の利用枠が厳しい場合は Antigravity / `gemini-4-neon-high`(重いレビューは `-xhigh`) |

## リスク・未確認事項

- Codex を Sol 系に一本化したため、Astra 系(一覧で最も高性能とされる系統)は
  使わない。Sol 系で品質が足りない作業が続く場合は、この方針を見直す
- Sol 系・Neon 系の各 effort での利用枠の消費量は未確認
- 設計判断(`architect`)と最終レビュー(`release-manager`)は同じ Sonnet になるため、
  必ず別コンテキストで起動し、`release-manager` には設計時の前提を鵜呑みにさせず
  差分と仕様から独立に判定させる。見落とし傾向の分離は、別ベンダーの Antigravity
  による事前レビューで補う
- 認証・セキュリティ・DB スキーマ変更・外部仕様連携などの高リスク設計では、
  Sonnet(`architect`)単独にせず、設計前に Antigravity の一次調査を先行させるか、
  Opus が設計判断に直接関与する
