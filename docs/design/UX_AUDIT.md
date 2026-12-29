# UX 監査(シネハコ、2026-12-29)

## 対象と方法

- 対象: ログイン、タイムライン、詳細、プロフィール、投稿、編集、設定、404、空状態
- 利用者の主な行動: 観た映画を記録する、仲間の記録を読んで反応する、自分の記録を振り返る
- 根拠: `src/client` のコードと、用意された変更前スクリーンショット(幅 390 / 768 / 1280。下記の画像名はその名前)
- 未確認: 実機、スクリーンリーダー、キーボード操作の実走、利用者の観察。これらに触れる記述はコードからの判断
- 方向性は統括が決定済み。本書は現状の問題だけを扱う

## 指摘

### A-01 投稿の「どこで、いつ観たか」が埋もれている(High / 確度 High)
- Issue: 映画館と鑑賞日が、アイコン付きの灰色の小文字で作品名の下に並ぶ。投稿はどれも同じ形のカードで、区切りの手がかりが弱い
- Evidence: timeline-m、detail-m(鑑賞日が「鑑 / 賞」で折り返す)、detail-long-m(長い館名が省略され全文を読めない)、`CheckinCard.tsx` の `truncate`
- User Impact: 映画館の記録というサービスの中心情報を読み取りにくく、長い館名は確認できない
- Proposed Fix: 区画の上端に「館名+鑑賞日」の札を置く。館名は折り返し、日付は折り返さない

### A-02 ロゴと配色がサービス名と結び付かない(Medium / High)
- Issue: ロゴは赤い角丸に横線 3 本で、メニューアイコンにも見える。theme-color は旧配色
- Evidence: `public/favicon.svg`、login-m、timeline-m、`index.html`
- User Impact: 「シネハコ」と認識・記憶しにくい
- Proposed Fix: 「コ」の箱と灯ったスクリーンの印、決定済みの配色

### A-03 作品名を押すと外部サイトへ出る(High / High)
- Issue: 作品名とポスターは映画.com へのリンク。サービス内の詳細へ行けるのは相対時刻の小文字だけ
- Evidence: `CheckinCard.tsx`
- User Impact: 感想の全文を読むつもりで外部へ移動する。詳細への入口に気付けない
- Proposed Fix: 作品名とポスターは詳細へ。外部リンクは詳細の明示ボタンに限る

### A-04 感想が省略されても分からない(Medium / High)
- Issue: 6 行で切るが、続きを読む導線がない
- Evidence: `CheckinCard.tsx` の `line-clamp-6`
- User Impact: 続きがあることと読み方が分かりにくい
- Proposed Fix: 実際に省略されたときだけ「感想の続きを読む」

### A-05 自分の記録への入口が隠れ、振り返りにくい(High / High)
- Issue: 自分の記録はアカウントメニュー内の「自分のチェックイン」だけ。表示はタイムラインと同じ縦長一覧のみ
- Evidence: menu-m、profile-m(4 件で CSS 高さ約 1560px)、`AppHeader.tsx`
- User Impact: 観た映画を見渡せない。移動に 2 操作かかる
- Proposed Fix: 下部バー・ヘッダーに「自分のハコ」、棚表示

### A-06 操作部が小さい(High / High)
- Issue: リアクション 32px、追加ボタン 32px、パスキー操作 32px、★入力は約 36px
- Evidence: `ReactionBar.tsx`(`h-8`、`icon-sm`)、`settings.tsx`(`icon-sm`)、`StarRating.tsx`(`size-7` + `p-1`)
- User Impact: 押し間違える
- Proposed Fix: ★と設定の操作は 44px、リアクションは高さ 36px 以上で間隔込み 44px 相当

### A-07 入力欄の枠と空の★が薄い(High / Medium)
- Issue: ライトの入力枠は `--input: oklch(0.88 …)` と白の組で約 1.4:1(無彩色とした概算)。暗色は白 14%。空の★は `muted-foreground/40`
- Evidence: `styles.css`、`StarRating.tsx`、new-m、settings-light-m
- User Impact: 入力欄と評価の状態を見落とす
- Proposed Fix: 操作部の枠は 3:1 以上、空の★は不透明度を下げない

### A-08 ポスターが切れ、欠落時は何の作品か分からない(Medium / High)
- Issue: `object-cover` で 2:3 に切り抜く。欠落時はフィルムのアイコンだけ
- Evidence: `Poster.tsx`、detail-long-m
- User Impact: 横長の画像は大部分が失われる
- Proposed Fix: `object-contain`、欠落時は作品名を組む

### A-09 投稿フォームの必須・任意が分からない(Medium / High)
- Issue: 任意の表示は感想のプレースホルダーだけで、入力すると消える。URL の入手方法の説明がない
- Evidence: new-m、`CheckinForm.tsx`
- User Impact: 何を埋めれば投稿できるか、URL をどこから取るか迷う
- Proposed Fix: 必須/任意のラベルと URL 欄の補足

### A-10 主操作と危険操作が同じ赤(Medium / High)
- Issue: 「退会する」の赤塗りが、主操作(チェックイン)の赤とほぼ同じに見える
- Evidence: settings-light-m
- User Impact: 危険な操作を通常の操作と取り違える。退会ボタンが画面で最も強く見える
- Proposed Fix: 主色を変え、退会の入口は枠と文字にする

### A-11 ログイン画面に情報の強弱がなく、空・404 も別の作り(Low / High)
- Issue: ログインは小さなロゴと中央のカードだけ。空状態は破線の箱、404 は中央寄せ、カードは影と背景グラデーション付き
- Evidence: login-m、empty-m、notfound-m、`styles.css` の `body`
- User Impact: 初めて見る人にサービスの内容が伝わりにくく、画面ごとに見た目が揃わない
- Proposed Fix: 「ひとつのハコ」の区画の形に統一
