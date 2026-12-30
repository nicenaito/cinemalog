# Design System(シネハコ「ひとつのハコ」)

決定: 2026-12-29。画面全体を 1 つの箱とし、罫線で区画に仕切る。各区画の上端に札(館名+鑑賞日など)を置く。強い表現はロゴと札に限る。
状態: 目標値。実装は `IMPLEMENTATION_SPEC.md` の UI-001 以降で反映する。

## 所在

- トークン: `src/client/styles.css`(`:root` が light、`.dark` が dark。`@theme inline` で Tailwind に公開)
- 部品: `src/client/components/ui/`(shadcn)、`src/client/components/`(アプリ固有)

## 色

### 決定書のトークンと変数名

| 変数 | dark | light | 用途 |
| --- | --- | --- | --- |
| `--background` | #0E1B20 | #D8E3E7 | 地、区画の溝 |
| `--card` / `--card-foreground` | #15272E / #E9F0F2 | #F8FBFC / #10303A | 箱の面 |
| `--label`(新設) | #1D343C | #E5EDF0 | 札、ポスター欠落面 |
| `--border` | #2E4A54 | #B8C9CF | 罫線(装飾。操作部の枠には使わない) |
| `--input` | #7596A1 | #637E88 | 操作部の枠 |
| `--foreground` | #E9F0F2 | #10303A | 本文 |
| `--muted-foreground` | #A2B7BE | #45606A | 補足 |
| `--primary` / `--primary-foreground` | #F2BC57 / #1D1604 | #0D5162 / #FFFFFF | 主操作、選択中 |
| `--star` | #F2BC57 | #8F5A00 | ★(card と label の面だけ) |
| `--destructive` | #FF9A8A | #B3261E | 危険操作の文字と枠、入力エラー |
| `--lid`(新設) | #0D3F4C | #0D4656 | ヘッダー、ログイン上部、dark の下部バー |
| `--lid-foreground`(新設) | #E9F0F2 | #E9F0F2 | lid 上の文字 |
| `--lid-muted`(新設) | #A9C3CB | #A9C3CB | lid 上の補足 |
| `--lamp`(新設) | #F2BC57 | #F2BC57 | ロゴのスクリーン、lid 上の強調 |

### 決定書にない変数(本書で確定)

| 変数 | dark | light | 用途 |
| --- | --- | --- | --- |
| `--popover` / `--popover-foreground` | #1D343C / #E9F0F2 | #F8FBFC / #10303A | メニュー、ポップオーバー、ダイアログ |
| `--secondary` / `--secondary-foreground` | #1D343C / #E9F0F2 | #E5EDF0 / #10303A | 副次の面 |
| `--muted` | #1D343C | #E5EDF0 | `--label` と同値 |
| `--accent` / `--accent-foreground` | #2A4A55 / #E9F0F2 | #DCE7EB / #10303A | hover、メニューの選択行、スケルトン |
| `--ring` | #F2BC57 | #0D5162 | フォーカス。lid の面の中では `var(--lamp)` に上書き |
| `--lamp-foreground`(新設) | #1D1604 | #1D1604 | lamp 塗りの上の文字 |
| `--destructive-solid`(新設) | #B3261E | #B3261E | 破壊ボタンの塗り(文字は白) |
| `--tabbar`(新設) | var(--lid) | var(--card) | 下部バーの面 |
| `--tabbar-muted`(新設) | var(--lid-muted) | var(--muted-foreground) | 非選択 |
| `--tabbar-active`(新設) | var(--lid-foreground) | var(--primary) | 現在地の文字 |
| `--tabbar-indicator`(新設) | var(--lamp) | var(--primary) | 現在地の上端の線 |

`--screen-glow` は削除する。新設の色は `@theme inline` に `--color-*` を追加して `bg-label`、`bg-lid` などで使う。

### コントラスト比(計算値、WCAG 2.x の式)

本文は 4.5 以上、大きい文字と非テキスト(操作部の枠、フォーカス線)は 3 以上が基準。

| 前景 / 背景 | dark | light |
| --- | --- | --- |
| foreground / background・card・label | 15.22・13.38・11.32 | 10.67・13.41・11.76 |
| muted-foreground / background・card・label | 8.40・7.38・6.25 | 5.12・6.44・5.65 |
| primary(文字・ring)/ background・card・label | 10.12・8.89・7.53 | 6.78・8.52・7.47 |
| star / card・label | 8.89・7.53 | 5.56・4.88(background 上は 4.42 のため使わない) |
| input / background・card・label | 5.55・4.87・4.12 | 3.30・4.15・3.63 |
| destructive / background・card・label | 8.56・7.52・6.37 | 5.00・6.29・5.51 |
| primary-foreground / primary(hover 90%) | 10.36(8.68) | 8.86(6.85) |
| 白 / destructive-solid(hover 90%) | 6.54(7.34) | 6.54(5.57) |
| foreground / accent | 8.24 | 11.07 |
| muted-foreground / accent | 4.55 | 5.32 |
| input / accent | 3.00 | 3.42 |
| destructive / accent | 4.64 | 5.19 |
| ring / accent | 5.48 | 7.03 |
| input / popover | 4.12 | 4.15 |
| 本文 / 自分のリアクション面(primary 15% + card) | 9.67 | 10.48 |
| lid-foreground / lid | 9.94 | 8.98 |
| lid-muted / lid | 6.20 | 5.60 |
| lamp / lid | 6.61 | 5.97 |
| lamp-foreground / lamp | 10.36 | 10.36 |
| 白 / アバター(全色相の最小値) | 5.82 | 5.82 |

- `--border` は card 上で 1.63 / 1.64。区画の罫線専用で、操作の識別には使わない
- destructive-solid の塗りは dark の card に対して 2.36。塗りボタンには `border-destructive` の枠を付けて輪郭を出す

## 書体

- 現行の `--font-sans`(端末標準ゴシック)。Web フォントなし
- 本文 400。作品名と見出し 800(`font-extrabold`)。札の館名 700。ボタンは現行の 500、下部バーは 700

| 用途 | 大きさ / 行間 |
| --- | --- |
| プロフィール見出し、ログイン見出し | 26px / 1.3、ログインは 28px(sm 以上 34px)/ 1.4 |
| 画面見出し(投稿、設定、404) | 24px / 1.35 |
| 作品名(区画) | 20px / 1.35 |
| 本文、感想 | 15px / 1.7 |
| 札、補足 | 札 14px(日付 13px)、補足 13px |
| 棚の作品名 / 札 | 13px / 1.45、11px |
| 下部バー | 11px |

全大文字の小見出し、字間を広げた見出し(`tracking-widest`)は使わない。

## 余白・角丸・罫線

- 4px 刻み。区画の内側 14px(`p-3.5`)、sm 以上 20px(`sm:p-5`)。区画の溝 6px(`--background`)。画面の左右 8px(sm 未満)/ 16px
- `--radius: 0.5rem`。`rounded-lg` = 8px(外箱)、`rounded-md` = 6px(操作部)、`rounded-[2px]`(画像)。`--radius-xl` は `var(--radius)`。円はアバター(とローディングの回転アイコン)だけ
- 罫線は 1px `--border`。影、背景グラデーション、backdrop-blur は使わない

## ブレークポイント・動き

- Tailwind 既定: sm 640、md 768、lg 1024。内容幅は `max-w-2xl`
- 画面や部品の登場アニメーションなし。残すのは、操作への応答であるダイアログとメニューの開閉(`tw-animate-css`)、処理中の `animate-spin`、スケルトンの `animate-pulse`、sonner 既定のトースト移動。`prefers-reduced-motion` の現行指定は維持

## 部品

| 部品 | 定義 |
| --- | --- |
| 箱 | `overflow-hidden rounded-lg border bg-card` |
| 区画 | 箱の中の 1 単位。2 つ目以降は上に 6px の溝と前後の罫線 |
| 札 | `bg-label border-b px-3.5 py-2`。左に名称(700、折り返し可)、右に日付(400、muted、折り返し不可) |
| Button | primary(塗り)、outline(`border-input`、透明)、ghost、destructive(白文字、`bg-destructive-solid`)、lid 上の主操作は lamp 塗り。`lg` は高さ 44px、`icon-lg` は 44px 角 |
| Link | 作品名は下線 1px(`--muted-foreground`、offset 5px)。文中の操作リンクは primary 色+下線 |
| Input / Textarea | 枠 `--input`、背景透明、Input の高さ 44px、文字 16px(sm 以上 14px) |
| 切替(棚/一覧) | 枠 `--input` の中に 2 ボタン、各 44px。選択中は primary 塗り、`aria-pressed` |
| Select / Checkbox / Radio / Table / Footer / Badge | 画面で使っていない。定義しない(★入力は radiogroup、テーマ選択はメニュー内ラジオ) |
| Header / Navigation | lid のヘッダー、sm 未満の下部バー |
| Card(shadcn) | 本改修後は未使用。影を外すだけでファイルは残す |
| Dialog / AlertDialog / Popover / DropdownMenu | `bg-popover`、枠 `--input`、影なし |
| Alert / Toast | フォーム内は文字(`role="alert"`)、通知は sonner(`richColors` 維持)。画面の下側に出し、スマホではタブバーの上に置く(ヘッダーと画面上部の操作を隠さない)。ログイン画面に移って見せる通知だけは上端に出す |
| Avatar | 円。ユーザー ID の色相の単色 `oklch(0.48 0.12 h)`、白文字 |
| 印(ロゴ) | 64 の座標で `M12 15h40v34H12`(線 6、lid-foreground)と `M12 25h28v14H12z`(lamp) |

## 状態

| 状態 | 定義 |
| --- | --- |
| Default | 上の部品定義 |
| Hover | primary は 90%、outline/ghost は `accent`。リンクは下線が本文色 |
| Focus | `focus-visible` で 2px の不透明な `--ring`(3px の ring でも可)。`/50` は使わない。箱の端に接する要素(棚のマス)は内側に描く |
| Active | ブラウザ既定+hover。拡大縮小の演出はしない |
| Selected | 塗りまたは線の太さなど形の違いを伴う(色だけにしない) |
| Disabled | 不透明度 50%、操作不可 |
| Error | `aria-invalid` で枠 `--destructive`、直下に文言 |
| Loading | ボタン内の回転アイコン+disabled。一覧は区画の形のスケルトン |
