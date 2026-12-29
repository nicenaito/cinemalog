# Implementation Spec: シネハコ UI「ひとつのハコ」

## 前提(全項目に適用)

- 実装順は UI-001 から番号順。値は `DESIGN_SYSTEM.md` を参照する
- 目標の見た目は統括の試作 `mock/b.png`。食い違う場合は本書を優先する。試作のコードは流用せず、既存部品と Tailwind トークンで作る
- 全項目の Do Not Change: `src/server`、`src/shared`、API の呼び出しと payload、URL パス(検索パラメータ `view` の追加のみ可)、認証フロー、DB スキーマ、テーマ切替の動作(dark / light / system と保存キー)、`login.tsx` の `validateSearch`(redirect 検証)、退会の確認入力「退会」、リアクションの楽観更新、ポスターの `referrerPolicy="no-referrer"`
- 依存と Web フォントを追加しない。`routeTree.gen.ts` は手で編集しない
- 装飾しない: チケットのギザギザ、フィルム穴、画像背景、全大文字の小見出し、「・」「→」の多用、色だけの状態表示
- パスは `src/client/` からの相対。検証は `npm run typecheck`、`npm test`、`npm run build` と、幅 320 / 390 / 768 / 1280、dark / light の目視。どの画面も横スクロールが出ないこと

## UI-001: トークンと基調

### Problem
旧配色と、影・グラデーション・ぼかし・登場アニメーションが決定と合わない(A-02, A-07, A-11)。

### Required Change
対象: `styles.css`、`components/UserAvatar.tsx`。
- `DESIGN_SYSTEM.md` の色を `:root` / `.dark` に定義し、新設色を `@theme inline` に追加する
- `--radius: 0.5rem`、`--radius-xl: var(--radius)`
- `body` の `background-image` / `background-attachment` と `--screen-glow` を削除する
- `tw-animate-css` は残す。`animate-in` 系は `components/ui/` のダイアログとメニューの開閉(操作への応答)にだけ使い、画面や部品の登場演出としての指定は消す
- `@layer base` の `outline-ring/50` を `outline-ring` にする
- `UserAvatar` のグラデーションを単色 `oklch(0.48 0.12 h)` にする。色相の決め方は維持
- 冒頭コメントを新しい基調の説明に直す

### Acceptance Criteria
- [ ] 色の値が DESIGN_SYSTEM の 2 つの表と一致する(light / dark)
- [ ] `src/client` に `gradient`、`backdrop-blur`、`screen-glow` が残らず、`components/ui/` の外に `animate-in` が残らない(`routeTree.gen.ts` を除く)
- [ ] `rounded-lg` が 8px、`rounded-md` が 6px で表示される
- [ ] `bg-label`、`bg-lid`、`text-lid-muted`、`bg-lamp`、`bg-destructive-solid` が効く

### Responsive
幅による差はない。

### Accessibility
コントラストは DESIGN_SYSTEM の表を満たす。`prefers-reduced-motion` の指定を残す。

### Do Not Change
`--font-sans`、`dark` の custom-variant、`hooks/useTheme.tsx` の切替ロジック。

## UI-002: 共通部品と状態

### Problem
操作部の枠とフォーカスが薄く、影があり、破壊ボタンの色が主操作と紛らわしい(A-07, A-10)。

### Required Change
対象: `components/ui/` の `button`、`input`、`textarea`、`card`、`dialog`、`alert-dialog`、`popover`、`dropdown-menu`、`skeleton`(色は `accent` のまま)。
- すべての `shadow-*` を削除する
- `focus-visible:ring-ring/50` を `ring-ring` にする(variant 側の薄い destructive ring 指定も削除)
- Button: `outline` は `border border-input bg-transparent hover:bg-accent`(`dark:bg-input/30` 系を削除)。`destructive` は `border border-destructive bg-destructive-solid text-white hover:bg-destructive-solid/90`(`dark:bg-destructive/60` を削除)。`size="lg"` は `h-11`、`size="icon-lg"` は `size-11`
- Input は `h-11`。Input / Textarea の `dark:bg-input/30` を削除
- Dialog / AlertDialog / Popover / DropdownMenu の内容は `bg-popover text-popover-foreground border-input`
- `CheckinCard` と `settings` の `AlertDialogAction` の `className="bg-destructive … text-white"` は `variant="destructive"` に置き換える

### Acceptance Criteria
- [ ] `components/ui` に `shadow-` が残らない
- [ ] キーボードでボタン、入力、メニュー項目、アバターに移ると、dark / light とも不透明なフォーカス表示が見える
- [ ] 削除系の実行ボタンが白文字で `#B3261E` の塗り(両テーマ)
- [ ] outline ボタンと入力欄の枠が `--input`

### Responsive
幅による差はない。

### Accessibility
`aria-invalid` の枠は `--destructive`。Disabled は 50% を維持。

### Do Not Change
各部品の props と variant 名、Radix の構成。

## UI-003: ロゴ、favicon、theme-color

### Problem
印がサービス名と結び付かない(A-02)。

### Required Change
対象: `public/favicon.svg`、`index.html`、`hooks/useTheme.tsx`、`components/AppHeader.tsx` の `Logo`。
- `favicon.svg` を試作 `mock/mark.svg` の形にする: `viewBox="0 0 64 64"`、`<rect width=64 height=64 rx=12 fill=#0D4656>`、`M12 15h40v34H12`(stroke #EAF1EE、幅 6、fill none)、`M12 25h28v14H12z`(fill #F2BC57)
- theme-color は dark `#0D3F4C`、light `#0D4656`。`index.html` の meta 初期値を dark にし、先読みスクリプトと `applyTheme` の両方で解決後のテーマに合わせて書き換える
- `Logo` は印(28px)+「シネハコ」。文字色は親から継承する

### Acceptance Criteria
- [ ] favicon が「コ」の箱とスクリーンになる
- [ ] テーマを dark / light / system で切り替えると meta の content が追従する。再読み込み直後も一致する
- [ ] light 保存の状態で読み込むと、描画前に light の theme-color になる

### Responsive
印と文字は全幅で同じ大きさ。

### Accessibility
印の `img` は `alt=""`。名前は「シネハコ」の文字が担う。

### Do Not Change
保存キー `cinehako-theme`、テーマの解決規則、`<title>`。

## UI-004: ヘッダーとアカウントメニュー

### Problem
自分の記録への入口がメニュー内にしかない(A-05)。

### Required Change
対象: `components/AppHeader.tsx`。
- `header` は `sticky top-0 bg-lid text-lid-foreground`、罫線とぼかしなし、中身の高さ 52px、上に `env(safe-area-inset-top)`。`header` に `[--ring:var(--lamp)]` を指定する
- sm 未満: ロゴとアカウントメニューだけ
- sm 以上: ロゴ、`<nav aria-label="メイン">`(「タイムライン」「自分のハコ」)、「チェックイン」ボタン(`bg-lamp text-lamp-foreground`、6px 角)、アカウントメニュー
- ナビの現在地は文字 `lid-foreground` と下端 3px の lamp の線、非選択は `lid-muted`。タイムラインの Link は `activeOptions={{ exact: true }}`、自分のハコは `activeOptions={{ exact: true, includeSearch: false }}`
- メニューの「自分のチェックイン」を「自分のハコ」にする(全幅で残す)。アバターのトリガーは 44px 角の領域、アバターは 32px

### Acceptance Criteria
- [ ] 390px でヘッダーの操作はロゴとアバターの 2 つ
- [ ] 640px 以上で 3 つの導線が見え、現在の画面だけに `aria-current="page"` と線が付く(`/users/自分?view=list` でも「自分のハコ」が現在地)
- [ ] 他人のプロフィール、詳細、設定ではどのナビも現在地にならない
- [ ] light でもヘッダーは lid 色で、フォーカス線が見える

### Responsive
切替は sm(640px)。内容幅は `max-w-2xl`。

### Accessibility
ロゴのリンクは `aria-label="シネハコ、タイムラインへ"`。「アカウントメニュー」の名前を維持。フォーカス順はロゴ、ナビ、チェックイン、アカウント。

### Do Not Change
ログアウト処理、テーマのラジオ項目、設定への導線。

## UI-005: 下部バー(sm 未満)

### Problem
主な行き先が親指の届く位置になく、自分の記録が隠れている(A-05)。

### Required Change
対象: 新規 `components/BottomTabBar.tsx`、`routes/_authed.tsx`、`styles.css`。
- `<nav aria-label="メイン">` を `</main>` の後に置く。`fixed bottom-0 inset-x-0 sm:hidden`、高さ 64px+`env(safe-area-inset-bottom)`、上に 1px の罫線、色は `--tabbar*`(面が lid になる dark では `[--ring:var(--lamp)]`)
- 3 等分: タイムライン(`/`)、チェックイン(`/checkins/new`)、自分のハコ(`/users/$userId`)。各項目はアイコン+文字、48px 以上
- アイコン: タイムラインは `M4 5h16v14H4zM4 12h16`、自分のハコは `M4 4h16v16H4M4 9h11v6H4`(24 の viewBox、線 2)、チェックインは 52×30px の primary 塗り(6px 角)に lucide `Plus`
- 現在地は `aria-current="page"`、上端 3px の `--tabbar-indicator`、文字 `--tabbar-active`。`activeOptions` は UI-004 と同じ
- 表示しない画面: `useMatches` の routeId が `/_authed/checkins/new` または `/_authed/checkins/$checkinId/edit`
- バーを出す画面の `main` は `pb-[calc(5.5rem+env(safe-area-inset-bottom))] sm:pb-12`、出さない画面は `pb-12`。sm 未満で `html` に `scroll-padding-bottom` を同じ高さ分指定する(`:has` でバーがあるときだけ)
- `main` の左右余白は `px-2 sm:px-4`。画面見出しなど箱の外の文字はさらに 8px 内側

### Acceptance Criteria
- [ ] 639px 以下で表示、640px 以上で非表示(読み上げからも消える)
- [ ] 投稿画面と編集画面では表示されない
- [ ] 最下部までスクロールすると「ここまでです」と最後の操作がバーに隠れない
- [ ] Tab で本文の下側の要素へ移ってもバーの裏に隠れない
- [ ] 各項目の高さと幅が 48px 以上

### Responsive
320px でも 3 項目の文字が折り返さない。safe-area のある端末で下の余白が確保される。

### Accessibility
アイコンは `aria-hidden`。フォーカス順はヘッダー、本文、下部バー。現在地は線の有無でも分かる。

### Do Not Change
`_authed` の `beforeLoad`。ログイン画面と未認証の画面には出さない。

## UI-006: ポスター

### Problem
切り抜きで内容が失われ、欠落時に作品が分からない(A-08)。

### Required Change
対象: `components/Poster.tsx`。
- props は `src`、`title`、`className`、`decorative?: boolean`、`align?: "top" | "bottom"`(既定 top)、`onError?: () => void`
- 枠は `aspect-[2/3] overflow-hidden rounded-[2px]`、背景なし。画像は `size-full object-contain` と `object-top` / `object-bottom`。横長は同じ 2:3 の枠に余白を残して収める(枠の寸法を変えない。余白が出る辺の角丸は見えなくてよい)
- 欠落・読み込み失敗: `bg-label` の面に作品名(800、折り返し、収まらなければ `line-clamp-5`)。アイコンは出さない
- `decorative` が true なら画像は `alt=""`、代替面は `aria-hidden`。false なら画像の alt は作品名、代替面の文字を読ませる
- 失敗状態は `src` が変わったらリセットする(呼び出し側の `key={src}` か内部で)

### Acceptance Criteria
- [ ] 横長の画像が切れず、枠とレイアウトが崩れない
- [ ] `src` が null と 404 の両方で作品名の面になる
- [ ] 作品名が隣にある画面で、作品名が 2 回読み上げられない
- [ ] `referrerPolicy="no-referrer"`、`loading="lazy"` がある

### Responsive
幅は呼び出し側が指定する。

### Accessibility
上記の `decorative` の規則。

### Do Not Change
画像 URL の扱い(加工・プロキシしない)。

## UI-007: タイムラインの箱と区画

### Problem
館名と鑑賞日が埋もれ、作品名が外部へのリンクになっている(A-01, A-03)。

### Required Change
対象: `components/CheckinCard.tsx`(名前と props は維持)、`components/TimelineList.tsx`、`lib/format.ts`。
- `TimelineList` は全投稿を 1 つの箱に入れる。「もっと見る」と「ここまでです」は箱の外
- `CheckinCard` は枠・影・カード余白を持たない `article` にする。2 つ目以降は `border-t-[6px] border-t-background`、その札に `border-t`、直前の区画に `border-b`(結果は罫線、6px の地色、罫線)。`animate-in` を削除
- 区画の中の DOM 順: 札、ポスターと作品情報、感想、フッター
- 札: 左に館名(700、`break-words min-w-0`)、右に `<time dateTime={watchedOn}>`(`shrink-0 whitespace-nowrap`)。見出し要素にしない。MapPin / CalendarDays アイコンと「鑑賞」の文字は削除し、`time` の前に `sr-only` の「鑑賞日 」を置く
- `lib/format.ts` に `formatTicketDate(date, today = todayJst())` を追加: 今年は「12月29日(火)」、他の年は「2025年12月29日(月)」。`timeZone: "Asia/Tokyo"` を指定する。使われなくなる `formatWatchedOn` は削除
- 作品情報: 幅 92px(`w-23`)のポスター、右に作品名、★、投稿者行。作品名は `h2`、20px/800、下線つきで `/checkins/$checkinId` への Link。外部リンクと ExternalLink アイコンは削除
- ポスターも同じ詳細への Link。`tabIndex={-1}` と `aria-hidden`、`Poster` は `decorative`
- 投稿者行: アバター(28px)+名前を 1 つの Link(`/users/$userId`)にまとめる。続けて投稿の相対時刻(リンクにしない `time`、`title` は現行どおり)。更新があれば「編集済み」を空白で続ける
- ★は未評価なら出さない。`StarDisplay` の空の★は `text-muted-foreground`(不透明度を下げない)
- フッター: 左にリアクション(折り返し)、右端に本人の「…」(`icon-lg`、「チェックインの操作」)

### Acceptance Criteria
- [ ] 投稿が 1 つの外箱に並び、区画の間が 6px の地色
- [ ] 120 字の館名が全文折り返して表示され、日付は 1 行のまま
- [ ] 今年の鑑賞日は年なし、過去年は年あり。タイムゾーンを America/Los_Angeles にしても日付がずれない
- [ ] 作品名とポスターで詳細へ移動する。一覧に `eiga.com` へのリンクがない
- [ ] Tab の順は作品名、投稿者、(続きを読む)、リアクション、追加、「…」
- [ ] 長い作品名と 40 字の表示名で横スクロールが出ない

### Responsive
区画の余白は 14px、sm 以上 20px。ポスター幅は全幅で 92px。

### Accessibility
タイムラインの `h1`(sr-only)を維持し、作品名は `h2`。

### Do Not Change
削除の確認ダイアログの文言と処理、編集への導線、`isOwner` の判定、クエリとページング。

## UI-008: 感想の省略

### Problem
省略されても分からず、続きへの導線がない(A-04)。

### Required Change
対象: `components/CheckinCard.tsx`(timeline 表示のみ)。
- 感想は `line-clamp-6 whitespace-pre-wrap break-words`
- 省略の判定は、感想の `p` の ref で `scrollHeight - clientHeight > 1`。`useLayoutEffect` で実行し、同じ要素を `ResizeObserver` で監視して再判定する(依存に本文)。文字数や改行数で推定しない
- 省略時だけ直下に「感想の続きを読む」(詳細への Link、primary 色+下線、高さ 44px)。`sr-only` で作品名を続ける

### Acceptance Criteria
- [ ] 6 行ちょうど以下の感想にはリンクが出ない
- [ ] 7 行以上(改行だけで超える場合も含む)は出る
- [ ] 画面幅を変えると出し分けが追従する
- [ ] 詳細画面では全文でリンクなし

### Responsive
行数は全幅で 6。

### Accessibility
リンク名は「感想の続きを読む」+作品名。

### Do Not Change
感想の本文と改行の扱い。

## UI-009: リアクション

### Problem
32px の操作で、自分の分は色の違いが中心(A-06)。

### Required Change
対象: `components/ReactionBar.tsx`。
- 各ボタンは `h-9 rounded-md`、間隔 `gap-2`(36px + 8px で 44px 相当)、最小幅 44px
- 他人のみ: 1px `border-input`、透明。自分: 2px `border-primary` と `bg-primary/15`(内側の余白を 1px 減らし寸法を揃える)。文字は `text-foreground`
- 追加ボタンは lucide `Plus`、他と同じ高さ・枠
- ピッカーの絵文字は `size-11`。自分の分は同じ 2px の枠と面、`aria-pressed` を付ける
- `rounded-full`、`active:scale-*`、`transition-all` を削除

### Acceptance Criteria
- [ ] 高さ 36px 以上、角丸 6px、折り返した行の間隔 8px
- [ ] 自分の分はグレースケールでも枠の太さで分かる
- [ ] 付け外しが即時に反映される

### Responsive
折り返す。320px でピッカーが画面内に収まる。

### Accessibility
`aria-pressed` と現行の `aria-label` を維持。「リアクションを追加」を維持。

### Do Not Change
`useToggleReaction`、`PRESET_EMOJIS`。

## UI-010: 詳細画面

### Problem
一覧と同じ小さな形で、外部リンクとあらすじの区別が弱い(A-01, A-03)。

### Required Change
対象: `routes/_authed/checkins.$checkinId.index.tsx`、`components/CheckinCard.tsx` の `variant="detail"`。
- 戻るリンク「タイムラインに戻る」(`/`、高さ 44px)の下に、区画 1 つの箱
- 札は一覧と同じ。ポスターは `w-28 sm:w-40`、リンクにしない
- 作品名は `h1`(24px/800)、リンクと下線なし。一覧は `h2` のまま
- 感想は全文
- 感想の後に「作品について」の節(上に罫線、見出し `h2`)。`description` があれば本文、その下に outline ボタン「映画.comで開く」(`movie.url`、`target="_blank" rel="noopener noreferrer"`、ExternalLink アイコンは `aria-hidden`、`sr-only` で「(新しいタブ)」)。あらすじが無くても節とボタンは出す
- 最後にフッター(UI-007 と同じ)

### Acceptance Criteria
- [ ] 画面の `h1` は作品名 1 つ
- [ ] `eiga.com` へのリンクは「映画.comで開く」だけ
- [ ] 本人が削除するとタイムラインへ移る(現行どおり)

### Responsive
ポスターは sm 以上で 160px。長い作品名は右列で折り返す。

### Accessibility
戻る、投稿者、映画.com、リアクション、「…」の順にフォーカス。

### Do Not Change
loader、削除後の遷移。

## UI-011: 空・エラー・404・スケルトン

### Problem
画面ごとに別の形(A-11)。

### Required Change
対象: `components/EmptyState.tsx`、`components/FallbackPages.tsx`、`components/TimelineList.tsx` の `CheckinSkeleton`。
- `EmptyState` の props は `label`(札の文字)、`title`、`children`。箱+札+本文(左揃え、アイコンなし、破線なし)
- タイムラインの空: 札「空のハコ」、文言とボタンは現行どおり。読み込み失敗: 札「エラー」
- 404 / エラー: 同じ箱。札「404」/「エラー」、`title` 相当は `h1`。Clapperboard と `tracking-widest` を削除。`_authed` の中で描画されるとき(`useMatches` に `/_authed` がある)は `div`、それ以外は `main`(`main` を入れ子にしない)
- `CheckinSkeleton` は区画の形(札の帯、92×138px、行 3 本)。箱は持たず、一覧では 1 つの箱に 3 区画。詳細の `pendingComponent` は箱で包んだ 1 区画
- 一覧の読み込み中は `aria-busy="true"` と `role="status"`、名前「読み込み中」

### Acceptance Criteria
- [ ] 空・失敗・404・読み込み中がいずれも札のある箱
- [ ] どの画面も `main` は 1 つ以下で入れ子がない
- [ ] 再読み込みとタイムラインへ戻る操作が現行どおり動く

### Responsive
404 は `max-w-md` で中央、左右 8px 以上。

### Accessibility
状態は文字で伝える。スケルトンは読み上げる文字を持たない。

### Do Not Change
`router` の `defaultNotFoundComponent` / `defaultErrorComponent` の割り当て、エラーメッセージの内容。

## UI-012: プロフィール見出しと表示切替

### Problem
自分の記録を見渡せない(A-05)。

### Required Change
対象: `routes/_authed/users.$userId.tsx`、`lib/format.ts`。
- `validateSearch`: `search.view === "list" ? { view: "list" } : {}`(戻り型 `{ view?: "list" }`、zod を使わない)。それ以外の値は棚
- 見出し `h1`「{名前}のハコ」(26px/800、`break-words`)。下に「4 本を記録、2026年9月30日から」(曜日なしの整形関数を追加、`timeZone: "Asia/Tokyo"`)。大きいアバターは削除
- 右に切替「棚 / 一覧」: `role="group" aria-label="表示形式"` の中の 2 つの `button`、`aria-pressed`。押すと `navigate({ search, replace: true, resetScroll: false })`。棚は `view` なし
- `TimelineList` に `view?: "list" | "shelf"` を渡す(既定 list)
- 空のとき(両表示共通): 札「空のハコ」、`title`「まだ空のハコです」。自分ならボタン「最初の一本を入れる」(`/checkins/new`)、他人はボタンなし

### Acceptance Criteria
- [ ] 初期表示は棚。`?view=list` で一覧。`?view=abc` は棚
- [ ] 一覧にして詳細へ移り、戻ると一覧のまま
- [ ] 切替を何度押しても、戻る 1 回で前の画面へ出る
- [ ] 他人の空の棚にボタンがない
- [ ] タイムラインの空状態は UI-011 のまま

### Responsive
長い名前では切替が次の行へ折り返す。切替自体は折り返さない。

### Accessibility
ボタンは各 44px。選択は塗りと `aria-pressed`。切替後もフォーカスは押したボタンに残る。

### Do Not Change
`userQuery`、loader、`timelineQuery` のキー(両表示でキャッシュを共有する)。

## UI-013: 棚表示

### Problem
一覧だけでは 1 画面に 1〜2 件しか見えない(A-05)。

### Required Change
対象: 新規 `components/Shelf.tsx`(マスを含む)、`components/TimelineList.tsx`。
- `TimelineList` の取得・監視・「もっと見る」・「ここまでです」・読み込み・失敗・空の分岐をそのまま使い、描画部分だけ `view` で切り替える
- 箱の中に `ul` の格子: `grid-cols-3 sm:grid-cols-4 md:grid-cols-5 -mr-px -mb-px`。各 `li` は `border-r border-b min-w-0`。端の線は箱の `overflow-hidden` で隠れる。端数の行は空きマスを作らず、空きは card の面のまま(ダミー要素を置かない)
- 各マスは全体が詳細への Link(中に別の操作を置かない)
  - 札: 館名 11px/700、1 行 `truncate`、`title={theaterName}`
  - ポスター: マスの左右 10px 内側、`align="bottom"`、`decorative`
  - 作品名: 13px/800、`line-clamp-2`。画像が無い・失敗したマスでは出さず、代替面の作品名を読ませる(その場合は `decorative={false}`)
  - ★: 評価があれば「★4」(12px、`text-star`、`role="img" aria-label="5 段階中 4"`)。未評価は何も出さない
- 失敗の検知は `Poster` の `onError` でマスの state を更新する
- スケルトンは同じ格子で 6 マス(札の帯と 2:3 の面)

### Acceptance Criteria
- [ ] 列数が 390px で 3、640px で 4、768px 以上で 5
- [ ] 件数が 1、4、7 でも罫線の二重・欠けがなく、外箱の右と下の線は 1px
- [ ] 21 件以上で下端に近づくと次ページが読み込まれる
- [ ] 欠落ポスターのマスで作品名が 1 回だけ表示される
- [ ] 320px、長い英字の作品名で横スクロールが出ない(`break-words`)

### Responsive
上記の列数。内容幅は `max-w-2xl` のまま。

### Accessibility
リンク名に館名、作品名、評価が含まれる。フォーカス線はマスの内側に描く。順序は DOM 順(左から右、上から下)。見出し要素は使わない。

### Do Not Change
ページサイズ、API。

## UI-014: ログインと新規登録

### Problem
サービスの内容が伝わりにくく、強弱がない(A-11)。

### Required Change
対象: `routes/login.tsx`。
- 構成: `main` は `min-h-dvh flex flex-col lg:grid lg:grid-cols-2`。上(lg は左)は `bg-lid`、下(lg は右)は `bg-card`
- 上: 大きい「コ」の箱(右・上・下の 3 辺、`lid-foreground`)と、面の左端から伸びる lamp の横長矩形(`aria-hidden`)、「シネハコ」(見出しにしない)、`h1`「観た映画を、仲間とひとつのハコに。」、説明「映画館で観た一本を、感想といっしょに残せます。」
- 下(ログイン): 「パスキーでログイン」(primary、`lg`、全幅)、「新規登録」(outline、`lg`、全幅)、現行のパスキー説明文。`authConfigQuery` は `LoginPage` で読み、`registrationCodeRequired` なら「招待コードで新規登録」(取得前は「新規登録」)
- タブ(`role="tablist"`)は廃止。新規登録を押すと同じ場所が現行の登録フォームになり、下に ghost ボタン「ログインに戻る」
- 印の領域の高さは `clamp(96px, 24dvh, 220px)`。上の面の余白も高さが低いとき詰める
- WebAuthn 非対応: 2 ボタンの代わりに現行の非対応文言(`text-destructive`)
- カードの影とぼかしは削除(ボタンのアイコンは現行どおり)

### Acceptance Criteria
- [ ] 320×568、375×667、390×844 で、スクロールせず「パスキーでログイン」と新規登録ボタンが見える
- [ ] 登録フォームは低い画面でスクロールでき、全項目とボタンに到達できる
- [ ] 招待コード必須の設定でだけボタン文言と入力欄が変わる
- [ ] ログイン後の戻り先(`redirect`)が現行どおり
- [ ] 1024px 以上で左右 2 分割

### Responsive
lg 未満は縦積み。横向きの低い画面でも内容が切れない(固定高さにしない)。

### Accessibility
登録へ切り替えたら表示名欄へ、戻ったら新規登録ボタンへフォーカスを移す(初回表示では移さない)。エラーは `role="alert"`。上の面に操作はない。

### Do Not Change
`validateSearch`、`beforeLoad`、ログイン・登録の mutation、表示名の検証、`autoComplete`。

## UI-015: 投稿と編集

### Problem
必須・任意と URL の入手方法が分からず、★が小さい(A-06, A-09)。

### Required Change
対象: `components/CheckinForm.tsx`、`components/StarRating.tsx` の `StarInput`、`routes/_authed/checkins.new.tsx`、`checkins.$checkinId.edit.tsx`。
- フォームは 1 つの箱(`p-3.5 sm:p-5`)。`bg-card/80`、`rounded-xl` を廃止
- ラベルに文字で「必須」(URL、映画館、鑑賞日)、「任意」(評価、感想)。12px の文字で、記号や色だけにしない。必須の入力には `aria-required`
- URL 欄の直下に補足「映画.com で作品ページを開き、URL を貼り付けます」。`aria-describedby` に補足と(あれば)エラーの id
- 順序は入力、補足、取得中またはエラー、プレビュー。取得中の行は常設の `role="status"` 領域に出す
- プレビュー: 箱(`rounded-lg border overflow-hidden`)+札「作品」+`w-16` のポスター(`decorative`)、作品名、あらすじ 3 行。`animate-in` を削除。編集画面も同じ
- ★は各 `size-11`、アイコン 28px、空は `text-muted-foreground`。radiogroup は `aria-labelledby` で可視ラベル「評価」に結ぶ。`hover:scale` を削除
- 送信は primary `lg`。プレースホルダー「どうでしたか?(任意)」は「どうでしたか?」に

### Acceptance Criteria
- [ ] 5 項目の必須/任意が画面で読める(編集は URL を除く 4 項目)
- [ ] URL の補足が常に見え、取得中・エラー・結果が欄の直下に出る
- [ ] ★の各ボタンが 44×44px、もう一度押すと未評価に戻る
- [ ] 320px で★ 5 個が 1 行に収まる

### Responsive
ボタン列は現行どおり(スマホは縦、sm 以上は右寄せ)。下部バーなし(UI-005)。

### Accessibility
エラーは `aria-invalid` と `role="alert"`。フォーカス順は視覚順。

### Do Not Change
送信値、zod による検証、プレビュー取得の契機(blur と paste)、文字数上限、キャンセルの遷移先。

## UI-016: 設定

### Problem
操作が 32px で、退会が最も強く見える(A-06, A-10)。

### Required Change
対象: `routes/_authed/settings.tsx`。
- `h1`「設定」。1 つの箱を「プロフィール」「パスキー」「退会」の区画に分ける(`section` + 札内の `h2`、溝は UI-007 と同じ)。`Card` は使わない
- 各区画の説明文と中身は現行どおり。パスキー一覧は内側の角丸枠をやめ、`divide-y border-y`
- 名前変更・削除は `size="icon-lg"`
- 「退会する」(入口)は `variant="outline"` に `border-destructive text-destructive`。ダイアログの実行ボタンは `variant="destructive"`(塗り)

### Acceptance Criteria
- [ ] 箱は 1 つ、区画は 3 つ
- [ ] 名前変更・削除の操作が 44×44px
- [ ] 退会の入口は塗りなし、確認の実行は塗り
- [ ] 「退会」を入力するまで実行できない。処理中はダイアログを閉じられない
- [ ] 最後のパスキーは削除できない

### Responsive
表示名の入力と保存はスマホで縦、sm 以上で横。長いパスキー名は `truncate` を維持。

### Accessibility
各 `section` は `aria-labelledby` で `h2` に結ぶ。アイコンボタンの `aria-label` を維持。

### Do Not Change
mutation、確認文字列、ダイアログの文言。

## UI-017: トーストの文言

### Problem
投稿後の通知に絵文字がある。

### Required Change
対象: `routes/_authed/checkins.new.tsx`。「チェックインしました 🎬」を「チェックインしました」にする。

### Acceptance Criteria
- [ ] 投稿後のトーストが「チェックインしました」
- [ ] `toast.*` の文言に絵文字がない

### Responsive
位置は現行どおり(上中央)。

### Accessibility
sonner の読み上げを維持。

### Do Not Change
`Toaster` の位置と `richColors`、他の文言、リアクションの絵文字。

## 決定書との対応表

| 決定書 | 仕様 |
| --- | --- |
| コンセプト(箱、区画、札) | UI-007, 010, 011, 013, 015, 016 |
| トークン、destructive の塗り | UI-001, 002 |
| 角丸、影・グラデーション・blur・登場アニメーションなし | UI-001, 002 |
| 書体と太さ | UI-001(現行維持)、各画面の項目、DESIGN_SYSTEM |
| ロゴ、favicon、theme-color | UI-003 |
| 1 ヘッダー | UI-004 |
| 2 下部バー | UI-005 |
| 3 タイムライン(箱、札、日付、作品名、投稿者、リンク) | UI-007 |
| 3 感想の省略 | UI-008 |
| 3, 4 外部リンクは詳細だけ | UI-007, 010 |
| 4 詳細 | UI-010 |
| 5 プロフィール見出し、切替、view | UI-012 |
| 5 棚、無限スクロール | UI-013 |
| 5 空の棚 | UI-012(10 と共通) |
| 6 ポスター | UI-006, 013 |
| 7 ログイン | UI-014 |
| 8 投稿・編集 | UI-015 |
| 9 設定 | UI-016 |
| 10 空・エラー・404・スケルトン | UI-011, 012, 013 |
| 11 リアクション | UI-009 |
| 12 トースト | UI-017 |
| 変えないもの、避けること | 前提(全項目) |
