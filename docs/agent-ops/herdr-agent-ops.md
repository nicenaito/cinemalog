# herdr 経由の Codex / Antigravity 起動手順

AGENTS.md の役割分担に従って Codex / Antigravity を動かすための手順。
ここには `herdr --version` と各サブコマンドの `--help`、および実動作で確認した
コマンドだけを書く。確認時のバージョンは `herdr 0.9.1`(2026-09-24)、再確認 `herdr 0.9.5`(2026-12-12)。
旧 0.7.3 の `agent start --cwd` などは使用しない。

> **導入先で最初にやること**: `herdr --version` を実行し、0.9.5 以外なら
> 末尾「この版で確認したヘルプ」の各 `--help` を実行してコマンドの差分を確認し、
> このファイルを更新してから使う。

## 1. ペイン作成とエージェント起動

0.9.1 の `agent start` は既存ペインを必要とする。まずリポジトリを作業
ディレクトリとするペインを作成し、返された `pane_id` を起動時に渡す。

```bash
herdr pane split --current --direction right --cwd <repo-path>

# Codex
herdr agent start <name> --kind codex --pane <pane_id> --timeout 60000 -- <agent args>

# Antigravity
herdr agent start <name> --kind agy --pane <pane_id> --timeout 60000 -- <agent args>
```

`<name>` は以後の `herdr agent ...` で対象を指定する一意な名前。`--` より後は
Codex / Antigravity 自体へ渡す引数であり、実行ファイル名は書かない。

## 2. 指示送信と状態待ち

```bash
herdr agent prompt <name> "<指示文>" --wait --until working --timeout 20000
herdr agent wait <name> --until idle --until blocked --timeout 120000
```

`agent prompt` は指示の入力と確定をまとめて行う。`--wait --until working` は
送信後に処理開始を観測するための指定。完了待ちは `agent wait` で `idle` と
`blocked` の両方を対象にする。必要に応じてタイムアウト値を変更する。

## 3. 画面を読む

```bash
herdr agent read <name> --source visible --lines 40
```

TUI の状態確認では `--source visible` を使う。ステータスだけで完了や承認待ちを
判断せず、指示送信後とキー送信前には必ず画面を読む。

## 4. 承認待ちへの対応

```bash
herdr agent read <name> --source visible --lines 40
herdr agent send-keys <name> enter
herdr agent send-keys <name> esc
```

承認内容を画面で確認し、許可範囲内で問題がない場合だけ `enter` を送る。
選択肢が表示される承認ダイアログでは、選択肢 1 が「今回のみ承認」である。
拒否・キャンセルには `esc` を使う。

### ステータス検出の限界(実測)

承認ダイアログや選択 UI が表示されていても、ステータスが `blocked` ではなく
`idle` または `working` と表示されることがある。特に hook 連携に依存しない
画面検出では状態を取り違える可能性があるため、`agent wait` の結果を無条件に
信頼しない。意図しないメニューで Enter を送ることを避けるため、キー送信前に
必ず `agent read --source visible` で実画面を確認する。

## 5. 終了・片付け

```bash
herdr pane close <pane_id>
```

## 6. 役割ごとのモデル指定

モデル引数は `agent start` の `--` より後へ渡す。グローバル設定は変更しない。
Codex は通常 Sol 系(難解なデバッグ・L 規模の高リスク実装・`sol` で詰まったときの切替・視覚監査は Astra 系)、Antigravity は Gemini の Neon 系の最新版を使う。下記のモデル名は
2027-01-01 時点のもの。最新版の確かめ方は `MODEL_SELECTION.md` を参照。
design-agent の通常運用は Claude Code の Sonnet 5.6(`model: sonnet`)であり、
Codex で動かすのは視覚面の監査で画像入力が必要な場合に限る。

### Codex(実装・implementer-agent / design-agent の切替先)

```bash
# 通常の実装・テスト作成・コード調査
herdr agent start <name> --kind codex --pane <pane_id> --timeout 60000 -- \
  -m gpt-6.2-sol -c model_reasoning_effort=high

# 難解なデバッグ・L 規模の高リスク実装・sol で詰まったときの切替・画像入力が必要な UI/UX 視覚監査
herdr agent start <name> --kind codex --pane <pane_id> --timeout 60000 -- \
  -m gpt-6.3-astra -c model_reasoning_effort=high

# 軽微な修正・機械的な一括編集
herdr agent start <name> --kind codex --pane <pane_id> --timeout 60000 -- \
  -m gpt-6.2-sol -c model_reasoning_effort=low
```

design-agent を Codex で動かす場合も、implementer-agent とは必ず別セッションで
実行する。design-agent へ画像を渡す場合、Codex CLI の `-i` / `--image` を
エージェント引数に追加する。

### Antigravity(ドキュメント作成・調査・検証・事前レビュー / reviewer-agent のフォールバック)

Neon 系の最新版を使う。effort はモデル名の末尾で指定する(low / medium / high /
xhigh)。

```bash
# 文書作成・調査・E2E・事前レビュー、reviewer-agent のフォールバック
herdr agent start <name> --kind agy --pane <pane_id> --timeout 60000 -- \
  --model gemini-4-neon-high

# 重いレビューで推論を深くしたい場合
herdr agent start <name> --kind agy --pane <pane_id> --timeout 60000 -- \
  --model gemini-4-neon-xhigh
```

reviewer-agent の通常運用は Claude Code の Sonnet 5.6(`model: sonnet`)であり、
Antigravity は quota 制約時のフォールバックとして使う。

## 7. この版で確認したヘルプ

### herdr 0.9.5(2026-12-12 再確認)

0.9.5 ではサブコマンドの `--help`(例: `herdr agent start --help`)がトップレベルの
ヘルプを表示する(終了コード 0)。サブコマンドの書式は引数なしで実行して確認する:

```bash
herdr --version          # herdr 0.9.5
herdr agent              # agent サブコマンドの書式一覧
herdr agent start        # usage: herdr agent start <name> --kind KIND --pane ID [--timeout MS] [-- <agent-args...>]
herdr pane               # pane サブコマンドの書式一覧
```

本ファイルで使っている `pane split --current --direction right --cwd`、
`agent start --kind --pane --timeout --`、`agent prompt --wait --until --timeout`、
`agent wait --until --timeout`、`agent read --source visible --lines`、
`agent send-keys`、`pane close` は 0.9.5 の書式一覧に同じ形で載っており、差分はない。
0.9.5 で Antigravity(`--kind agy`)の起動・指示送信を実際に行い、起動直後に
フォルダの信頼確認ダイアログ(`Yes, I trust this folder`)が出て `agent start` が
`agent_not_ready` を返すことを確認した。画面を読んで内容を確かめ、`enter` で承認する。

### herdr 0.9.1

次のコマンドは 2026-09-24 に herdr 0.9.1 で終了コード 0 を確認した。

```bash
herdr --version
herdr --help
herdr agent --help
herdr agent start --help
herdr agent prompt --help
herdr agent wait --help
herdr agent send-keys --help
herdr agent read --help
herdr pane split --help
herdr pane close --help
```
