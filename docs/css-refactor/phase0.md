# CSS整理 Phase 0：調査報告

- 対象ブランチ：`refactor/css-tokens`（`claude/exciting-sagan-ki9dyy` の `d2706b1` から作成）
- この段階ではサイトのコードを一切変更していない
- 数値はリポジトリの現状を調べたもの（本番が最新の変更を反映していない場合、本番の数値と少し違うことがある）

---

## 1. プロジェクト構成

| 項目 | 内容 |
|---|---|
| サーバー | Node.js（Express 5）＋ EJS のサーバー側描画。ビルド工程なし（CSS・JSはそのまま配信） |
| データ | MySQL互換（本番は TiDB）。設定・記事・画像をDBに保存 |
| テンプレート | `views/*.ejs`。公開ページは `header.ejs` → `page.ejs` → `footer.ejs`。新歓は `shinkan.ejs`（独立）、編集画面は `admin.ejs`、ログインは `login.ejs` |
| 配信 | `public/` を静的配信（`server/index.mjs` の `express.static`） |
| JS | `public/app.js`（公開・編集共通）、`public/admin.js`（編集画面）、`public/shinkan.js`（新歓）。ほかに `lenis`・`motion`・`embla-carousel` を `/vendor/` から読み込み |
| ルートの `index.html` | 「サーバー版へ移行したため直接開いても使えません」という案内だけ。CSSは読まない |

### CSS の読み込み順

| ページ | 読み込むCSS（上から順） |
|---|---|
| 公開ページ（トップ・一覧・About など） | Google Fonts（サイト名用）→ `styles.css` → `production.css` |
| 編集画面 `/admin`・ログイン | `styles.css` → `production.css` |
| 新歓 `/shinkan` | Google Fonts（Caveat）→ `shinkan.css` のみ（`styles.css`・`production.css` は読まない） |

### ファイルの大きさ

| ファイル | 行数 | サイズ | 実際に要素に当たったルールの割合※ |
|---|---|---|---|
| `styles.css` | 1,480 | 25,296 B | 43.2% |
| `production.css` | 7,484 | 157,708 B（コメント込み） | 44.8% |
| `shinkan.css` | 1,892 | 36,757 B | 64.8% |

※ ブラウザのカバレッジ機能で、公開ページ11種・新歓・編集画面（全タブ）・ログインを幅1280/375で表示し、メニューの開閉も操作したときに当たったルールの割合。ホバー・エラー表示など、今回通っていない状態のルールも「当たらない」側に入るため、残り5割強がすべて不要という意味ではない。

---

## 2. styles.css と production.css の関係

- **`styles.css` が元**（最初のデザイン）、**`production.css` は上書き用**。`production.css` は「===== ○○ =====」で区切った上書きの塊が62個、後ろへ足されてきた構成。
- `styles.css` の中にも上書きがある。`:root` が4回、同じ変数が後から別の値で定義し直されている（1回目は緑・オレンジ系の旧デザイン、2回目は灰色系、3回目は白黒）。
- **両方とも現状では必要**。`styles.css` には、レイアウトの土台（`.shell`・`.section`・ヘッダー・カード・フォーム・編集画面など）がまだ多く残っていて、`production.css` はそれを前提に上書きしている。どちらかを外すと見た目が崩れる。
- Phase 3 で、効いているものだけを残して1ファイルにまとめられる見込み（読み込み順をそのまま保てば、まとめても見た目は変わらない）。

---

## 3. `:root` の定義（9か所）

| # | ファイル | 条件 | 定義している変数 |
|---|---|---|---|
| 1 | styles.css | なし | `--ink --muted --paper --card --line --accent --accent-dark --blue --soft --shadow`（旧デザインの色） |
| 2 | styles.css | なし | `--safe-inline --safe-inline-end` |
| 3 | styles.css | `prefers-contrast: more` | `--ink --muted --line --accent-dark` |
| 4 | styles.css | なし | #1 と同じ10個（灰色系の値） |
| 5 | styles.css | なし | #1 と同じ10個（白黒の値）← これが最終 |
| 6 | production.css | なし | `--tbiz-blue --tbiz-blue-dark --tbiz-line --tbiz-ease` |
| 7 | production.css | なし | `--hig-accent --hig-accent-pressed --hig-tint-bg(-hover/-pressed) --hig-gray-bg(-hover) --hig-font --hig-ease` |
| 8 | production.css | なし | `--tbiz-accent --tbiz-accent-text --tbiz-accent-soft`（紺） |
| 9 | production.css | なし | #8 と同じ3個（黒）← これが最終 |

`:root` 以外にも、要素ごとのローカル変数がある（`--slide-w` `--slide-gap` `--offset`（JSが設定）`--ab-ease`（`.admin-body`）`--r` `--town-h` `--s2` など）。これらは部品の中だけで使う値なので、トークンとは分けて扱う。

---

## 4. 実際に効いている変数の最終値

ブラウザで `getComputedStyle(document.documentElement)` を取って確認した値。

| 変数 | 最終値 | 参照数 | 備考 |
|---|---|---|---|
| `--ink` | `#000` | 13（styles.css） | |
| `--muted` | `#000` | 11 | **名前は「薄い文字」だが、今は黒** |
| `--paper` | `#fff` | 2 | |
| `--card` | `#fff` | 1 | |
| `--line` | `#000` | 16 | **名前は「線」だが、今は黒（styles.css の枠線は黒）** |
| `--accent` | `#000` | 13 | |
| `--accent-dark` | `#333` | 10 | |
| `--blue` | `#000` | 1 | |
| `--soft` | `#fff` | 5 | |
| `--shadow` | `0 2px 8px rgba(0,0,0,0.18)` | 4 | |
| `--safe-inline` / `--safe-inline-end` | `max(16px, env(safe-area-inset-left/right))` | 6 / 9 | iPhoneの切り欠き対応 |
| `--tbiz-blue` | `#000` | 16 | 名前は「青」だが黒 |
| `--tbiz-blue-dark` | `#333` | 3 | |
| `--tbiz-line` | `#dde3e9` | 10 | production.css の線はこちら |
| `--tbiz-ease` | `cubic-bezier(0.2, 0.7, 0.2, 1)` | 21 | |
| `--hig-accent` | `#000` | 16 | |
| `--hig-accent-pressed` | `#333` | 5 | |
| `--hig-tint-bg` / `-hover` / `-pressed` | `rgba(0,0,0,.1)` / `.16` / `.24` | 3 / 3 / 3 | |
| `--hig-font` | `-apple-system, BlinkMacSystemFont, "SF Pro Text", "Hiragino Sans", "Hiragino Kaku Gothic ProN", "Noto Sans JP", "Segoe UI", sans-serif` | 1 | |
| `--hig-ease` | `cubic-bezier(0.25, 0.1, 0.25, 1)` | 4 | `--ab-ease` も同じ値 |
| `--tbiz-accent` | `#111` | 5 | |
| `--tbiz-accent-text` | `#111` | 4 | |
| `--tbiz-accent-soft` | `#e6e7ea` | 3 | |

同じ「黒」に、`--ink` `--muted` `--line` `--accent` `--blue` `--tbiz-blue` `--hig-accent` の7つの名前が付いている。

---

## 5. 定義されているが、最終的に使われていない定義

**後の定義に上書きされて効いていない値**

| 変数 | 効いていない値（:root番号） |
|---|---|
| `--ink` | `#14262f`(#1) `#1a1a1a`(#4) |
| `--muted` | `#65757b`(#1) `#4d5961`(#4) |
| `--paper` | `#f6f7f4`(#1) `#fff`(#4) |
| `--card` | `#fff`(#1) `#fff`(#4) |
| `--line` | `#dce4e0`(#1) `#c9d1d8`(#4) |
| `--accent` | `#d46b45`(#1) `#000`(#4) |
| `--accent-dark` | `#a84d31`(#1) `#333`(#4) |
| `--blue` | `#2f6572`(#1) `#000`(#4) |
| `--soft` | `#e8efec`(#1) `#f0f1f3`(#4) |
| `--shadow` | `0 18px 50px rgba(20,38,47,.08)`(#1) `0 2px 8px rgba(0,0,0,.08)`(#4) |
| `--tbiz-accent` / `-text` / `-soft` | `#1f3a6e` / `#1f3a6e` / `#e2e8f3`（#8） |
| `--ink --muted --line --accent-dark` | `prefers-contrast: more` の値（#3）。下の注意を参照 |

**定義だけあって、どこからも参照されていない変数**：`--hig-gray-bg`、`--hig-gray-bg-hover`

### 注意：コントラストを上げる設定（prefers-contrast: more）が今は効いていない

#3 の `@media (prefers-contrast: more)` は、そのあとにある条件なしの #4・#5 に上書きされている。そのため、OSでコントラストを上げる設定にしても、変数の値は通常時と同じ（黒・白）になる（ブラウザで確認済み）。

Phase 1 でこの `@media` を tokens.css に1回だけ置くとき、どちらにするか決めてほしい。

- **A. 今と同じにする**：コントラストを上げる設定でも、通常時と同じ値を出す。見た目の変化はゼロ。
- **B. 本来の意図どおり効かせる**：コントラストを上げる設定のときだけ、線や薄い文字を濃くする。通常の見た目は変わらない。

なお、今の通常時の値はほぼ黒白なので、#3 の値（`#07151b` など）を戻すと、逆に少し薄くなる箇所がある。B にする場合は、値を作り直す必要がある。

---

## 6. 直書きの色

### 数

| 範囲 | 色の種類 |
|---|---|
| styles.css ＋ production.css | **156種類**（同じ色の書き方違い、`#fff`・`#ffffff`・`white` などは1つと数えた。本番の調査の「163」は書き方違いを別に数えたものと思われる） |
| うち、実際に当たったルールの中で使われる色 | 78種類 |
| うち、当たらないルールにしか出てこない色 | 78種類（旧デザインの緑・オレンジ・紺など。Phase 3 の削除候補） |
| shinkan.css（参考） | 60種類（新歓のカラフルな配色。`:root` はなし） |

### 近い色をまとめるグループ案（実際に当たったルール内の78色が対象）

**大事な前提**：違う値を1つにまとめると、その分だけ画面の色が変わる（たとえば `#111` を `#000` にすると、文字がわずかに濃くなる）。「1pxも変えない」を守るなら、Phase 1・2 では**今ある値ごとにトークンを作り**、まとめるかどうかは別に判断するのが安全。

| 役割の案 | 代表値 | まとめ候補（使用回数） | まとめたときの変化 |
|---|---|---|---|
| `--color-ink`（文字・強調） | `#000` | `#000`(54) | — |
| `--color-ink-2` | `#111` | `#111`(35) `#1a1a1a`(5) `#222`(2) | `#1a1a1a`・`#222` はわずかに濃くなる |
| `--color-ink-pressed` | `#333` | `#333`(12) `#444`(4) | `#444` が濃くなる |
| `--color-text-sub` | `#555` | `#555`(4) `#4a5560` `#4d5961` `#5a6570`(3) `#666` | 色味（青み）がわずかに変わる |
| `--color-muted` | `#6b7480` | `#6b7480`(7) `#65757b` `#888` `#8a939c` `#8a98a3` `#999` | 明るさが変わるものがある |
| `--color-line-strong` | `#a8a8a8` | `#a8a8a8`(5) | — |
| `--color-line` | `#dde3e9` | `#dde3e9`(7) `#c3ccd5` `#c9d1d8` `#cfd4da`(2) `#d5dae0`(2) `#d9dde2` `#dce4e0` `#dde1e6` | 線の濃さが少し変わる |
| `--color-line-soft` | `#e3e6ea` | `#e3e6ea`(9) `#e2e5e9` `#e3e5e9`(2) `#e4e7eb` `#e6e7ea` `#e6e8eb` `#e9ecf0` `#e2e8f3` | ほぼ見分けがつかない差 |
| `--color-surface` | `#f4f5f7` | `#f4f5f7`(4) `#f5f6f7` `#f6f7f4` `#f1f2f4` `#fbfcfa` | ほぼ見分けがつかない差 |
| `--color-surface-2` | `#eef0f3` | `#eef0f3`(5) `#f0f1f3`(4) `#e8efec` `#dcebe5` `#c9d8d2` | 緑みのある色が灰色になる |
| `--color-paper` | `#fff` | `#fff`(74) | — |
| `--color-danger` | `#c62828` | `#c62828`(3) `#f0c4c4`（薄い赤の背景） | — |
| `--color-overlay-*`（黒の透明） | — | `rgba(0,0,0,.04/.06/.08/.1/.12/.16/.18/.22/.24/.25/.3/.42/.55)` | 13段階を4〜5段階にまとめる案 |
| `--color-on-dark-*`（白の透明） | — | `rgba(255,255,255,.6/.7/.75/.92/.96)` | 同上 |

例として挙げてもらった「`#111` と `#141414` を同じ ink にまとめてよいか」について。`#141414` は今のCSSにはない。近いものは `#111`・`#1a1a1a`・`#222` で、まとめると濃さが2〜7%ほど変わる。

旧デザインの名残で、当たったルールの中に書かれているが別の指定に上書きされて画面には出ていない色もある（`#d46b45` `#a84d31` `#2f6572` `#276454` `#e5a277` `#1f3a6e` など）。これらは Phase 3 で、上書きされている定義ごと削除する候補。

---

## 7. `!important`（38個）

コメントの中の1つを除いた、実際の指定は38個（styles.css 2 ＋ production.css 36）。

| 場所 | セレクタ | 指定 | 必要になっていると思われる理由 | 見込み |
|---|---|---|---|---|
| styles.css:1117 | `.feature-copy .eyebrow` | `color:#fff` | 旧デザインで暗い背景の上の文字を白にしたもの | 下の production.css:3733 と打ち消し合っている。両方消せる候補 |
| styles.css:1296 | `.menu` | `display:none` | 古いメニュー部品を確実に隠す | 要確認（`.menu` がテンプレート・JSで使われているか） |
| production.css:2 | `.sr-only` | `position:absolute` | 画面に見せず読み上げだけする定番の指定 | **残す**（アクセシビリティ） |
| production.css:57, 566 | `.slider-dot` | `background:transparent` | スライダーの点の背景を、他の詳細度の高い指定より優先 | 2回重複。1つにでき、詳細度の整理で外せる可能性 |
| production.css:1012 | `.empty-state` | `border-color` | `.panel` など他の枠線指定に勝つため | 詳細度の整理で外せる可能性 |
| production.css:2776 | `.panel[hidden]` | `display:none` | `hidden` 属性を `.panel{display:…}` に負けさせないため | **残す**（JSが `hidden` で切り替えている） |
| production.css:3064 | `.more-link-pc`（幅800以下） | `display:none` | 後ろの `.section-split .section-head .more-link-pc{display:inline-flex}` に勝つため | 詳細度の整理で外せる可能性 |
| production.css:3292 | `.lenis.lenis-smooth` | `scroll-behavior:auto` | なめらかスクロール（Lenis）の推奨指定 | **残す** |
| production.css:3733 | `.feature .feature-copy .eyebrow` | `color:#000` | styles.css:1117 の `!important` を打ち消すため | 1117 と一緒に消せる候補 |
| production.css:3923 | `[data-for-type][hidden]` | `display:none` | `hidden` 属性を他の display 指定に負けさせないため | **残す**（JSが切り替え） |
| production.css:3973 | `.card-meta .card-type` ほか | `color` | 記事種類のラベルの色を、各所の指定より優先 | 下の 6079 にさらに上書きされている。こちらは消せる候補 |
| production.css:4373 | ギャラリー関連7つ | `border-radius:0` | 以前の角丸指定を一括で打ち消す | 元の角丸指定を消せば外せる |
| production.css:4610 | `.hero-slider` 関連 | `border-radius:0` | 同上 | 同上 |
| production.css:4639 | `.hero-slider .slider-control` ほか | `display:none` | スライダーの操作ボタンを隠す | 元の表示指定を消せば外せる |
| production.css:5356, 5359 | `header.nav` / `.navlinks` | `border:0` | 古いヘッダーの線を打ち消す | 元の線の指定を消せば外せる |
| production.css:5792〜5795, 5801〜5802 | `.nav-pills:focus-within / .is-open a` | `max-width` `padding` `opacity` | メニューを開いたとき、閉じた状態の指定（詳細度が高い）に勝つため | 詳細度をそろえれば外せる可能性。要検証 |
| production.css:5815〜5818, 5832〜5833 | `.nav-pills:hover a` | 同上 | マウスを乗せたとき、同上 | 同上 |
| production.css:5808 | `.nav-pills a, .np-burger i`（動きを減らす設定） | `transition:none` | 動きを止めるため | **残す**（アクセシビリティ） |
| production.css:6018 | `main h1, h2, h3` ほか多数 | `font-weight:500` | 見出しなどの太さを一括で細くする | 元の太さ指定を整理すれば外せる。対象が多く要検証 |
| production.css:6040 | `.card-type` ほか | `font-weight:500` | 同上 | 同上 |
| production.css:6056 | ナビの文字 | `font-weight:500` | 同上 | 同上 |
| production.css:6079 | `.card-meta .card-type` ほか | `color:#555` | 3973 の `!important` に勝つため | 3973 を消せば `!important` も外せる |
| production.css:6185 | `.intro-shape-in`（動きを減らす設定） | `animation:none` | 動きを止めるため | 図形はすでにテンプレートから外したので、ルールごと削除候補 |
| production.css:6265 | `.deco-shape`（同上） | `animation:none` | 同上 | 同上（削除候補） |
| production.css:6592 | `.th-copy .th-photo .th .intro-mark`（同上） | `animation:none` | 同上 | `.th-copy`・`.th-photo` は使われていない。`.intro-mark` 分は**残す** |
| production.css:6671 | `.tt-b`（同上） | `animation:none` | 同上 | 街並みイラストは非表示中。表示に戻す可能性があるので**残す**（要確認） |

まとめ：明確に残すべきもの 7個前後、元の指定を消せば外せそうなもの 20個前後、要検証 10個前後。

---

## 8. 変更前のスクリーンショット

- 保存先（作業環境内）：`scratchpad/shots/phase0/`（24枚）
- ページ：トップ `/`・記事一覧 `/articles`・インタビュー一覧 `/interviews`・About `/about`・新歓 `/shinkan`・お問い合わせ `/contact`
- 幅：1280px と 375px（ページ全体を撮影）
- 撮り方を2通り用意した。
  - `reduce-*`（動きを減らす設定）：同じ条件で2回撮って**全12枚が1pxも違わない**ことを確認した。以降の比較はこちらで行う。
  - `no-preference-*`（通常）：目視用。トップと新歓は、写真の切り替え・流れる文字・漂う図形のため毎回少し違う。
- テストデータ：検証用のデータ（`tools/css-audit/seed.mjs`）を入れたローカル環境で撮影。本番と同じ文章・写真ではないが、各フェーズで同じデータを使って比べる。
- **記事詳細ページについて**：このサイトには記事の詳細ページがない。記事カードは `/go/記事ID` を通って note の記事へ移動する。代わりに、もう1つの一覧ページとして「インタビュー一覧」を撮った。

---

## 9. Phase 1 に進む前に決めてほしいこと

1. **色をまとめるか**：
   - Phase 1・2 では、今ある値ごとにトークンを作る（見た目の変化ゼロ）。
   - 近い色をまとめる（6章のグループ案）のは、色が少し変わることを承知のうえで別に判断する。この進め方でよいか。
2. **コントラストを上げる設定**：5章の A（今と同じ・変化ゼロ）か B（本来どおり効かせる）か。
3. **新歓ページの `shinkan.css` も対象に含めるか**：
   - 新歓は独立したデザインで、`styles.css`・`production.css` を読まない。
   - 含める場合は、tokens.css を新歓でも読み込み、新歓のカラフルな色も新歓用のトークンにする。
4. **`--muted`（薄い文字）と `--line`（線）の名前と値が合っていない**：
   - 今はどちらも黒です。
   - 値を守るため、Phase 1 ではこれらの参照を `--color-ink` に置き換える（名前どおりの薄い色にすると見た目が変わる）。この扱いでよいか。
5. **ブランチの公開**：Phase ごとのコミットを GitHub の `refactor/css-tokens` にプッシュしてよいか（今回の調査報告と検証用ツールはプッシュ済み）。
