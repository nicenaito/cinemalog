# Review Report

## Release Decision

**最終判定(2026-12-30 の再レビュー後): CONDITIONAL PASS。** ブロッカーはありません。指摘の現在の状態は末尾の「再レビュー」を参照してください。以下は初回レビュー時点の記録です。

**初回判定: CONDITIONAL PASS**

- UI-001〜UI-017 の差分に、Critical / High の指摘、主要操作の後退、ビルド・テスト失敗はありません。
- 差分が原因の指摘は Medium(REV-002〜004)と Low(REV-008、009)です。
- **REV-001(High、セキュリティ)は差分の外にある既存の不具合**(`validateSearch` と遷移のコードは HEAD と同一)です。この UI 改修で悪化しないため判定には含めていません。早急な修正を推奨します(その後、本リリースで修正。再レビューを参照)。
- REV-002〜009 は追跡のうえ後続対応にできます。REV-003 は差分が持ち込んだ後退で修正が小さいため、リリース前の対応を推奨します。

## Scope Reviewed

- ブランチ `feature/ui-cinehako` の未コミット差分(新規 `BottomTabBar.tsx`、`Shelf.tsx` を含む)。UI-001〜UI-017。
- `src/server`、`src/shared`、`package.json`、`package-lock.json`、`migrations`、`wrangler.jsonc`、`src/client/api`、認証の mutation に差分なし。URL の追加は検索パラメータ `view` のみ。依存の追加なし。
- `npm run typecheck` 成功、`npm test` 10 ファイル 135 件成功、`npm run build` 成功、`git diff --check` 成功。
- 実装者の `verify.mjs`(操作確認、96 画面)を再実行して成功。ただし REV-009 の限界があります。
- 独自確認(ローカル複製 `localhost:5210`、ヘッドレス Chrome、仮想認証器): レビュー用ユーザーを複製 D1 に一時追加し、実 API で投稿、編集、キャンセル、リアクション付け外し、投稿削除、テーマ切替、パスキー追加・名前変更・削除、ログアウト、戻り先付きログイン、退会を実行。追加したデータは削除済み。
- スクリプトとログ: 一時ディレクトリ `cinehako-ui/review/`。

## Requirement Verification

| ID | 判定 | 根拠・備考 |
| --- | --- | --- |
| UI-001 | PASS | 差分の色値を DESIGN_SYSTEM と照合。禁止指定は残っていない(`ui/badge.tsx` の `ring/50` は本差分の対象外) |
| UI-002 | PASS | 影なし、フォーカス表示は不透明(Tab 走査と画像) |
| UI-003 | PASS | theme-color の追従と読み込み直後(verify 再実行、独自の切替) |
| UI-004 | PARTIAL | 通常の文字サイズでは適合。文字拡大でヘッダーからはみ出す(REV-003) |
| UI-005 | PASS | 表示条件、前方向の Tab でバーに隠れない。実機の safe-area は未確認 |
| UI-006 | PASS | 欠落・404・横長(verify)。src 変更時の state はコード確認(`key`) |
| UI-007 | PASS | DOM 順、Tab 順、詳細リンク、長い名称 |
| UI-008 | PASS | 6 行 / 7 行、幅変更(verify)。離脱後の監視中の要素が 0 になることを確認 |
| UI-009 | PASS | 実 API で保存と取り消し。失敗時の戻しは未確認(フックは差分なし) |
| UI-010 | PASS | h1 は 1 つ、外部リンク 1 つ、削除後の遷移 |
| UI-011 | PASS | 空、404、_authed 内エラー、`main` は 1 つ |
| UI-012 | PASS | `abc` / `list` / `LIST`、切替を繰り返して戻る 1 回、進む、他人の空の棚 |
| UI-013 | PASS | 4 件と 21 件(模擬応答)。1 件・7 件の罫線は未確認 |
| UI-014 | PASS | 戻り先の扱いは現行どおり(既存の不具合は REV-001)。新規登録の実行は未確認 |
| UI-015 | PARTIAL | 通常の文字サイズでは適合。文字拡大で★が欠ける(REV-002) |
| UI-016 | PARTIAL | 3 区画と 44px は適合。処理中に閉じられる短い隙がある(REV-006、既存) |
| UI-017 | PASS | 実投稿で「チェックインしました」 |

## Findings

### REV-001 — ログイン後の戻り先の検証が不十分(既存)

**Severity:** High(既存。本差分の後退ではない)

**Type:** Code Quality(セキュリティ)

**Requirement:** `docs/specification.md`「戻り先は同一オリジンのパスのみ」

**Location:** `src/client/routes/login.tsx`(検証と遷移)

### Evidence
ローカルの複製で、仕様どおりに拒否されない値があることを確認した。再現手順は公開リポジトリのため記載しない。

### Required fix
検証を 1 つの関数に集約し、同一オリジンのパスだけを受け付ける。検索パラメータの検証と遷移の直前の両方で使い、単体テストを追加する。

### Verification
不正な値では同一オリジンに留まり、アプリ内の正しいパスには戻れること。

### REV-002 — 文字を大きくすると箱の中の操作が切れる

**Severity:** Medium

**Type:** Accessibility / Responsive

**Requirement:** UI-015、UI-016、UI-010

**Location:** `components/StarRating.tsx:51`(`size-11` 5 個が折り返さない)、`routes/_authed/settings.tsx` のパスキー行、`components/CheckinCard.tsx` の「映画.comで開く」

### Evidence
実際に確認した。幅 320px、ブラウザの既定文字サイズ 24px で投稿・編集の★5 が 56px はみ出して見えない。32px では★3〜★5、パスキーの削除ボタン、「パスキーを追加」、「映画.comで開く」が箱の端で切れる。`.record-box` の `overflow-hidden` により横スクロールもできない。ページ全体のズーム相当(320×568、640×400)では再現しない。

### Why it matters
文字を大きくしている利用者が、★5 をポインターで選べない。

### Required fix
★は `min-w-0 flex-1 max-w-11` などで縮むようにするか px で 44px にする。ボタンは `h-auto min-h-11 whitespace-normal`、パスキー行は折り返し可にする。

### Verification
`Page.setFontSizes` 24 / 32、幅 320px で、箱の右端を超える操作が 0 件。

### REV-003 — 固定高さのヘッダーから拡大した中身がはみ出す

**Severity:** Medium(差分による後退)

**Type:** Accessibility / Visual

**Requirement:** UI-004

**Location:** `components/AppHeader.tsx:48`(`h-[52px]`)

### Evidence
実際に確認した。既定文字サイズ 32px では、ロゴとアバターの領域が 88px になり、上下に 18px はみ出す(上は画面外、下は本文に重なる)。変更前は `h-14`(rem)で文字に追従していた。

### Why it matters
ロゴとアカウントメニューが欠ける。

### Required fix
`min-h-[3.25rem]` にする(通常時の 52px は変わらない)。

### Verification
既定文字サイズ 16 / 24 / 32px でヘッダー内に収まること。

### REV-004 — px 指定の文字がブラウザの文字サイズ設定に追従しない

**Severity:** Medium

**Type:** Accessibility(後退)

**Requirement:** UI-007、UI-008、UI-005、UI-013

**Location:** `text-[11px|13px|15px|26px|28px|34px]`。`CheckinCard.tsx:110,128`(感想、あらすじ)、`BottomTabBar.tsx:4`、`Shelf.tsx:22,27`、`login.tsx:64,67,90`、`settings.tsx:84,135,182` ほか

### Evidence
実際に確認した。既定 32px にすると札とボタンは 28px になる一方、感想は 15px、下部バーは 11px のまま。変更前の感想は `text-[0.95rem]` だった。ページズームでは拡大できる。

### Why it matters
本文だけが小さいまま残り、階層も逆転する。

### Required fix
同じ見た目の rem 値(15px = `0.9375rem`、13px = `0.8125rem`、11px = `0.6875rem`)に置き換える。REV-002 と同時に確認する。

### Verification
既定 32px で本文が 2 倍になり、横のはみ出しがないこと。

### REV-005 — Shift+Tab でフォーカスが固定ヘッダーの裏に隠れる

**Severity:** Medium

**Type:** Accessibility(WCAG 2.2 の 2.4.11)

**Requirement:** UI-004、UI-005

**Location:** `styles.css:141-145`(`scroll-padding-bottom` のみ)

### Evidence
実際に確認した。390×600 のタイムラインで逆順に移動すると、「チェックインの操作」「リアクションを追加」「👍 1 件」がヘッダーに完全に隠れた。変更前もヘッダーは固定表示で、余白指定はなかった(変更前の画面では未実行)。

### Why it matters
キーボード利用者が現在地を見失う。

### Required fix
`html { scroll-padding-top: calc(3.25rem + env(safe-area-inset-top) + 4px); }`(ヘッダーがある画面のみ)。

### Verification
Shift+Tab の走査でヘッダーの下に隠れる要素がないこと。

### REV-006 — 退会の送信直後は Escape でダイアログが閉じる(既存)

**Severity:** Low

**Type:** UX

**Requirement:** UI-016

**Location:** `routes/_authed/settings.tsx:169-175`(`handleOpenChange`、差分なし)

### Evidence
`remove.isPending` は再描画後に true になる。実行ボタンのクリックと Escape を間を置かず送ると閉じた(DELETE は 1 回送信)。同一タスク・マイクロタスクでも閉じた。Enter 送信の 0〜150ms 後の Escape(各 3 回)では閉じなかった。実装者のスクリプトは入力欄の disabled を待つため、この隙を検査していない。人の操作で踏む可能性は低い。あわせて、処理中はダイアログ内に有効な操作がなく、Tab でフォーカスがダイアログ外の要素(`SPAN`)へ移るのを観測した。

### Why it matters
閉じた後に失敗すると、エラーが利用者に表示されない。

### Required fix
送信時に ref を同期的に立て、`handleOpenChange` で参照し、完了・失敗で戻す。

### Verification
クリック直後の Escape で閉じないこと。

### REV-007 — 削除確認をキャンセルするとフォーカスが失われる(既存構造)

**Severity:** Low

**Type:** Accessibility

**Requirement:** UI-007

**Location:** `components/CheckinCard.tsx`(DropdownMenu から開く AlertDialog)

### Evidence
実際に確認した。キーボードで「…」→ 削除 → Escape の後、`activeElement` が `body`。この構造は差分で変えていない(変更前の画面では未実行)。

### Why it matters
キーボード利用者は先頭から移動し直す。

### Required fix
`onCloseAutoFocus` で「…」ボタンへ戻す。

### Verification
キャンセル後に「チェックインの操作」にフォーカスがあること。

### REV-008 — ヘッダーの「チェックイン」のフォーカス表示が塗りと同色

**Severity:** Low

**Type:** Accessibility

**Requirement:** UI-002、UI-004

**Location:** `components/AppHeader.tsx` の lamp 塗りボタン

### Evidence
コード確認。塗りも ring も `--lamp` で、表示はボタンが 3px 大きく見えるだけ。lid との対比はあるため表示自体はある。

### Why it matters
他の操作に比べて現在地が分かりにくい。

### Required fix
`focus-visible:ring-offset-2 focus-visible:ring-offset-lid` を付ける。

### Verification
Tab 移動でボタンと線の間に隙間が見えること。

### REV-009 — 実装者の検証が見逃す範囲

**Severity:** Low

**Type:** Code Quality

**Requirement:** 全体

**Location:** 一時ディレクトリの `verify.mjs`(リポジトリ外)

### Evidence
横はみ出しを `scrollWidth === innerWidth` で判定するため、`overflow-hidden` の箱内の欠けは検出できない。戻り先の検証、逆順の Tab、文字拡大がない。投稿、リアクション、退会は模擬応答。クライアントの自動テストはリポジトリに追加されていない。

### Why it matters
「96 条件で横はみ出し 0」は欠けがないことを意味しない。

### Required fix
箱の右端との比較と戻り先の検査を足す。

### Verification
REV-001、REV-002 の状態で失敗すること。

## Before / After Assessment

- 館名と鑑賞日が札になり、作品名・感想・投稿者の強弱が明確になった(Objective UX の改善)。
- 棚表示と下部バーにより、自分の記録への到達が短くなった。作品名の遷移先が詳細に統一された。
- 省略された感想の続き、ポスター欠落時の作品名、44px の操作が追加された。
- 試作 `mock/b.png` と主要構成は一致。縦に長いログイン上面の余白などは Subjective Preference であり、指摘にしていない。

## Accessibility

- 見出し: 各画面の h1 は 1 つ。一覧は h2、設定は 3 つの h2。棚は見出しなし(仕様どおり)。
- アクセシブルな名前: 10 画面の AX ツリーで、名前のないボタン・リンク・入力・画像は 0 件。棚のリンク名は館名・作品名・評価を含む。
- フォーカス: lid 上、棚のマス内側、下部バーで dark / light とも表示あり。前方向の Tab で下部バーに隠れる要素なし。逆順は REV-005。
- 文字拡大: REV-002〜004。ページズーム相当では欠けなし。
- コントラストは DESIGN_SYSTEM の表を参照し、今回は再計算していない。

## Responsive

- 320 / 390 / 768 / 1280、dark / light の画像を確認し、verify の 96 条件を再実行。通常の文字サイズで崩れなし。
- 200% ズーム相当(640×400、320×568)で横はみ出しなし。
- 568×320 の登録フォームは全操作に到達可能。

## Performance

- ビルド後の主な値: CSS 52.62 kB(gzip 9.82)、index JS 352.53 kB(gzip 109.94)。変更前のビルドは計測していないため増減は不明。
- Web フォント・依存の追加なし。
- LCP、INP、CLS は未計測。

## Engineering Quality

- 札・箱は `styles.css` の component クラスに集約され、重複は少ない。色はトークン化されている(theme-color の 2 値は `index.html` と `useTheme.tsx` に重複、仕様どおり)。
- `ResizeObserver` は cleanup あり。棚の失敗 state は `id:imageUrl` の key、`Poster` は `src` の key でリセットされる(コード確認)。ページ追加で key は変わらない。
- px の文字指定が多い(REV-004)。

## Blocking Issues

本差分についてはなし。

## Non-Blocking Issues

- 差分による: REV-002、003、004(Medium)、REV-008、009(Low)。
- 既存・構造由来: REV-001(High、別タスクで早急に対応)、REV-005(Medium)、REV-006、007(Low)。

### 未確認事項

- 実機の safe-area、Safari / Firefox、スクリーンリーダーの読み上げ、OS の認証器(仮想認証器のみ)。
- 新規登録の実行(招待コードの値が必要。`.dev.vars` は開いていない)、映画.com からの実取得(キャッシュ済みの架空作品を使用)。
- 棚の 1 件・7 件、リアクション失敗時の戻し、画像 URL が同じマウント中に変わる場合の実行確認。

## Handoff to Implementer

1. REV-003、REV-004、REV-002(文字拡大。まとめて確認)。
2. REV-005、REV-008。
3. REV-001 は本 UI 改修と別の修正として起票し、担当と時期を決める。
4. 後続に回す指摘は `IMPROVEMENT_BACKLOG.md` に記録する(レビュー担当の編集範囲外のため未記入)。

---

## 再レビュー(2026-12-30)

### 最終判定

**CONDITIONAL PASS**

REV-001〜008 は解消を確認しました。今回のリリースに含める REV-001(High)も解消しています。残りは Low のみ(REV-009〜011)で、後続対応にできます。

### 対象と実行結果

- 修正後の差分と、新規の `src/client/lib/safe-redirect.ts`、`safe-redirect.test.ts`。
- `npm run typecheck` 成功、`npm test` 11 ファイル 158 件成功、`npm run build` 成功、`git diff --check` 成功。
- `verify.mjs` の操作確認と 96 画面が成功。
- `src/server`、`src/shared`、依存、`migrations`、`wrangler.jsonc`、`src/client/api` に差分なし。
- 撮影用の複製に一時追加したユーザーと作品は削除済み。

### 指摘の状態

| ID | 状態 | 確認内容 |
| --- | --- | --- |
| REV-001 | 解消 | `safeRedirect` を約 97 万件の組み合わせ入力で検査し、別オリジンへ解決される受理値は 0 件。実画面はログイン済みの経路で 34 件、仮想認証器でのログイン直後の経路で 8 件を確認し、不正な値では同一オリジンに留まり、正しいパスには戻れた。本番では未確認 |
| REV-002 | 解消 | 幅 320px、16 / 20 / 24 / 32px で箱の端を超える要素 0 件。★は 16px で 44×44、32px で 50×88 |
| REV-003 | 解消 | 16〜32px、幅 320 / 640 / 960 / 1280 でヘッダーからのはみ出し 0。16px では 52px のまま |
| REV-004 | 解消 | px の文字指定が残っていない |
| REV-005 | 解消 | Shift+Tab で完全に隠れる要素 0 件(5 条件)。`--app-header-height` は実寸に追従し、ログイン画面には残らない。32px で画面より高い要素が部分的に重なるのは対象外 |
| REV-006 | 解消 | クリックと Enter の直後から 100ms 後まで Escape を送る 10 回すべてで開いたまま、DELETE は各 1 回。処理中の Tab / Shift+Tab はダイアログ内に留まる。失敗後はエラー表示、Tab 移動と Escape が可能で、フォーカスは「退会する」に戻る |
| REV-007 | 解消 | Escape、キャンセル(クリック、Enter)の後、フォーカスは「チェックインの操作」。削除に失敗した場合の戻り先は未確認(コード上は戻さない) |
| REV-008 | 解消 | dark / light とも lid 色 2px の間隔と lamp のリング |
| REV-009 | 一部対応(Low) | 戻り先の単体テストがリポジトリに追加された。箱内の欠けや逆順 Tab の検査は一時ディレクトリのスクリプトのみ |
| AG-2 | 確認(コードのみ) | 削除項目の専用フォーカス面の指定が外れ、共通の `accent` になった |
| AG-3 | 解消 | 代替ポスターに内側の枠。既定 16px の撮影比較で変化を確認。ホバー時は未確認 |
| AG-4 | 解消(副作用は REV-010) | 閉じる操作は 44×44、名前は「閉じる」、16px でタイトルと重ならない |
| AG-5 | 解消 | `/api/me` が 500 の場合と認証後の詳細エラーで `main` は 1 つ |
| AG-6 | 確認(コードのみ) | フォーカス中のボタンを手前に描画する指定あり |

### 修正による後退の確認

- 既定 16px の 96 画面を修正前の撮影と画素比較。58 枚は一致。差分が大きいものは長い作品の代替ポスターの枠(AG-3)で、残りは文字 1 語程度の小領域(撮影時刻による相対時刻の違いと推定)。崩れはありません。
- 横はみ出し、ヘッダー、棚、設定に後退はありません。

### 新しい指摘

#### REV-010 — 文字をとても大きくするとダイアログが画面からはみ出す

**Severity:** Low

**Type:** Responsive / Accessibility

**Requirement:** UI-002

**Location:** `components/ui/dialog.tsx`(タイトルの `px-6`、内容の高さ制限なし)、`ui/alert-dialog.tsx`

##### Evidence
幅 320×700、既定文字サイズ 32px で実測。改名ダイアログは上下 -141〜841px、退会ダイアログは -381〜1081px で、スクロールできません。改名のタイトルは 1 行 1 文字になります(AG-4 で足した左右の余白が rem のため)。高さ制限がないのは変更前からの構造です。16px では 320×568、640×400 でも収まります。24px は未確認です。

##### Why it matters
極端な文字拡大では、ボタンがポインターで届きません。

##### Required fix
`max-h-[calc(100dvh-2rem)] overflow-y-auto` を内容に付け、タイトルの余白は `px-[24px]` にする。

##### Verification
上の条件で全操作にスクロールで届くこと。

#### REV-011 — パスキーの改名ダイアログを閉じるとフォーカスが `body` になる(既存構造)

**Severity:** Low

**Type:** Accessibility

**Requirement:** UI-016

**Location:** `routes/_authed/settings.tsx` の `PasskeyRow`(`DialogTrigger` なしで開く)

##### Evidence
キーボードで開き Escape で閉じると `activeElement` が `body`。パスキー削除の確認も同じ構造ですが未実行です。

##### Why it matters
キーボード利用者は先頭から移動し直します。

##### Required fix
`onCloseAutoFocus` で開いたボタンへ戻す。

##### Verification
閉じた後、元の鉛筆ボタンにフォーカスがあること。

### 未確認事項

- 実機の safe-area とパスキー、Safari / Firefox、スクリーンリーダー。
- 本番環境での戻り先の挙動。新規登録の実行(登録後の遷移はログイン後と同じ関数であることをコードで確認)。
- 映画.com からの実取得、リアクション失敗時の戻し、棚の 1 件・7 件。
- オフライン時の退会(送信が保留される間はダイアログが固定される見込み。未実行)。

### 引き継ぎ

REV-009〜011 は `IMPROVEMENT_BACKLOG.md` への記録を推奨します(レビュー担当の編集範囲外のため未記入)。
