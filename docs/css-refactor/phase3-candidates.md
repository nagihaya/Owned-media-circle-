# CSS整理 Phase 3（前半）：削除候補の一覧（承認待ち）

まだ何も削除していない。下の一覧を確認してもらい、承認されたものだけを消す。

## 判定のしかた（推測で消さないための決まり）

- **A. 確実に不要**：CSS のクラス名が、テンプレート（`views/*.ejs`）・JS（`public/*.js`）・サーバー（`server/*.mjs`）のどこにも文字として出てこないもの。
- **B. セレクタの一部だけ不要**：`,` で並んだセレクタのうち、A に当たる部分だけを消し、残りは残す。
- **C. 要確認**：JS の `querySelector` などのセレクタ文字列には名前があるが、テンプレートも JS もその要素を作っていないもの。今は画面に出ないが、昔の部品で、将来戻す可能性もあるため判断を仰ぐ。
- **D. 上書きされて効かない宣言**：同じセレクタ・同じ `@media` で、同じプロパティが後ろで指定し直されている前の方の宣言。
  - 同じルールの中の重複（古いブラウザ向けの予備の書き方）は、消す対象から外した。
  - `!important` が付いていて、後ろに付いていない場合も外した（前の方が勝つため）。
- 使用中として扱ったもの：
  - JS（app.js・admin.js・shinkan.js）が付け外しするクラス
  - テンプレートが条件や変数で出すクラス（`skm-bg<%= i %>` のような接頭辞も含む）
  - Lenis（なめらかスクロール）が付けるクラス
- 次のスタイルは、上の判定に関係なく残す：
  - `prefers-reduced-motion`（動きを減らす設定）
  - `prefers-contrast`（コントラストを上げる設定）
  - `:focus-visible`（キーボード操作時の枠）
  - スキップリンク
- `:is(.a, .b)` は、中のどれか1つが使われていれば残す。

## 試しに消して比べた結果

別の場所に作ったコピーで、候補を実際に消して撮影し、今の状態と1pxずつ比べた。

| 試したもの | 公開ページ12枚 | 編集画面・ログイン20枚 |
|---|---|---|
| A＋B＋D を消す | すべて同じ | — |
| A＋B＋C＋D を消す | すべて同じ | すべて同じ |

1回目の試しでは、ページが大きく崩れた。`:is(.btn, .intro-btn)` のような括弧の中のカンマを、セレクタの区切りと取り違えていたため。判定の道具を直してから試し直したのが、上の結果。

## 消した場合の大きさ

| | 今 | A＋B＋D を消す | A＋B＋C＋D を消す |
|---|---|---|---|
| styles.css＋production.css＋shinkan.css の行数 | 10,777 | 7,974 | 7,539 |
| `!important`（styles＋production） | 38 | 32 | 29 |

## 候補の一覧
### A. 確実に不要なルール（クラス名がテンプレート・JS・サーバーのコードのどこにも出てこない）

計 561 ルール。クラスごとにまとめた（1つのルールに複数の不要クラスがある場合は先頭のクラスで分類）。

| クラス | ルール数 | 場所（ファイル:行） |
|---|---|---|
| `.hero` | 36 | styles:98, styles:105, styles:111, styles:550, styles:631, styles:811 ほか |
| `.tag-cloud` | 29 | styles:329, styles:334, styles:342, styles:666, styles:912, styles:920 ほか |
| `.slider-control` | 24 | styles:1324, styles:1338, styles:1341, styles:1344, production:410, production:413 ほか |
| `.slider-stage` | 20 | production:539, production:622, production:632, production:641, production:683, production:687 ほか |
| `.utility-links` | 17 | styles:1198, styles:1204, styles:1220, styles:1415, production:322, production:359 ほか |
| `.hero-art` | 16 | styles:116, styles:124, styles:138, styles:148, styles:555, styles:828 ほか |
| `.intro-split` | 15 | production:4615, production:4773, production:4777, production:4867, production:4872, production:4887 ほか |
| `.deco-shape` | 13 | production:6173, production:6185, production:6188, production:6191, production:6194, production:6198 ほか |
| `.publish-link` | 11 | styles:1214, styles:1224, production:711, production:716, production:721, production:725 ほか |
| `.intro-inner` | 11 | production:3369, production:3432, production:3463, production:4361, production:4419, production:4621 ほか |
| `.feature-copy` | 10 | styles:227, styles:233, styles:239, styles:564, styles:634, styles:876 ほか |
| `.login-link` | 10 | styles:1217, production:728, production:732, production:1172, production:1176, production:1181 ほか |
| `.intro-catch` | 10 | production:3378, production:3437, production:3467, production:4645, production:4691, production:4739 ほか |
| `.intro-btn` | 9 | production:3393, production:3408, production:3413, production:3417, production:3420, production:3423 ほか |
| `.skv-bubble` | 9 | shinkan:501, shinkan:510, shinkan:513, shinkan:520, shinkan:539, shinkan:574 ほか |
| `.slider-dots` | 8 | styles:1347, production:72, production:420, production:552, production:1254, production:1572 ほか |
| `.brand-tick-bl` | 8 | production:3103, production:3143, production:3167, production:3172, production:3182, production:3189 ほか |
| `.intro-body` | 8 | production:3386, production:3441, production:3456, production:3472, production:4651, production:4695 ほか |
| `.intro-shape-in` | 8 | production:6072, production:6081, production:6084, production:6087, production:6090, production:6095 ほか |
| `.feature-visual` | 7 | styles:212, styles:216, styles:561, styles:883, styles:1063, styles:1066 ほか |
| `.site-footer` | 7 | production:1366, production:1457, production:1478, production:1622, production:4403, production:4454 ほか |
| `.site-footer-social` | 7 | production:1401, production:1405, production:1415, production:1418, production:1960, production:4550 ほか |
| `.site-footer-wrap` | 7 | production:1616, production:4400, production:4451, production:4525, production:4544, production:4547 ほか |
| `.tbiz-rules` | 7 | production:3802, production:3808, production:3820, production:3823, production:3833, production:3836 ほか |
| `.intro-photo` | 7 | production:4658, production:4667, production:4678, production:4766, production:4770, production:6126 ほか |
| `.th-photo` | 7 | production:6408, production:6422, production:6444, production:6501, production:6506, production:6522 ほか |
| `.menu` | 6 | styles:85, styles:547, styles:689, styles:697, styles:711, styles:1248 |
| `.eyebrow` | 6 | styles:91, styles:815, styles:1069, production:2441, production:3664, production:3709 |
| `.quick-search-row` | 6 | styles:1376, styles:1380, styles:1388, production:824, production:830, production:1348 |
| `.slide-img` | 6 | production:2096, production:2103, production:2109, production:2115, production:2126, production:2278 |
| `.slide-tags` | 6 | production:2208, production:2218, production:2312, production:4592, production:4600, production:4603 |
| `.tbiz-facts` | 6 | production:3750, production:3753, production:3760, production:3763, production:3768, production:3885 |
| `.card-tags` | 5 | styles:318, styles:323, styles:1106, styles:1157, styles:1163 |
| `.slide-placeholder` | 5 | production:35, production:368, production:407, production:548, production:1514 |
| `.site-footer-logo` | 5 | production:1378, production:1388, production:1896, production:4534, production:4541 |
| `.tbiz-block` | 5 | production:3737, production:3741, production:3882, production:4396, production:4447 |
| `.feature-meta` | 4 | styles:243, styles:1168, styles:1173, styles:1178 |
| `.dark` | 4 | styles:258, styles:892, styles:1080, production:3671 |
| `.footer-actions` | 4 | styles:1272, styles:1278, styles:1281, styles:1290 |
| `.site-footer-bottom` | 4 | production:1905, production:1914, production:1933, production:4567 |
| `.site-footer-admin` | 4 | production:1917, production:1927, production:4560, production:4564 |
| `.slide-cat` | 4 | production:2171, production:2183, production:2297, production:4585 |
| `.slide-detail` | 4 | production:2344, production:2355, production:2360, production:2373 |
| `.feature-card-body` | 4 | production:2423, production:2430, production:2464, production:3659 |
| `.brand-tick-tr` | 4 | production:3099, production:3151, production:3199, production:3211 |
| `.tbiz-article` | 4 | production:3847, production:3850, production:3855, production:3862 |
| `.section-deco` | 4 | production:6157, production:6162, production:6238, production:6260 |
| `.th-copy` | 4 | production:6373, production:6484, production:6515, production:6721 |
| `.th-photo-2` | 4 | production:6435, production:6466, production:6509, production:6528 |
| `.skv-track` | 4 | shinkan:484, shinkan:492, shinkan:582, shinkan:595 |
| `.brand-mark` | 3 | styles:58, styles:778, styles:1008 |
| `.art-label` | 3 | styles:130, styles:837, styles:1036 |
| `.footer-row` | 3 | styles:370, styles:619, styles:622 |
| `.notice` | 3 | styles:528, styles:968, styles:1140 |
| `.site-footer-grid` | 3 | production:1373, production:1470, production:1481 |
| `.site-footer-copy` | 3 | production:1461, production:1491, production:1626 |
| `.nav-login` | 3 | production:1766, production:1775, production:1869 |
| `.slide-text` | 3 | production:2130, production:2139, production:2282 |
| `.slide-title` | 3 | production:2190, production:2226, production:2301 |
| `.brand-tick` | 3 | production:3082, production:3091, production:3146 |
| `.tbiz-activities` | 3 | production:3773, production:3779, production:3787 |
| `.tbiz-cert` | 3 | production:3867, production:3873, production:3892 |
| `.th-photos` | 3 | production:6404, production:6458, production:6495 |
| `.th-photo-1` | 3 | production:6431, production:6461, production:6525 |
| `.th-photo-3` | 3 | production:6439, production:6471, production:6531 |
| `.skv` | 3 | shinkan:447, shinkan:567, shinkan:702 |
| `.skv-viewport` | 3 | shinkan:476, shinkan:480, shinkan:592 |
| `.about-grid` | 2 | styles:435, styles:605 |
| `.slide-no-date` | 2 | production:2154, production:2289 |
| `.slide-no` | 2 | production:2158, production:2286 |
| `.slide-date` | 2 | production:2165, production:2294 |
| `.slide-author` | 2 | production:2203, production:2308 |
| `.slide-person` | 2 | production:2331, production:2367 |
| `.feature-grid` | 2 | production:2385, production:2460 |
| `.feature-card-img` | 2 | production:2413, production:2417 |
| `.feature-card-link` | 2 | production:2444, production:3677 |
| `.brand-tagline` | 2 | production:3108, production:3139 |
| `.tbiz-lead` | 2 | production:3718, production:3879 |
| `.tbiz-rules-body` | 2 | production:3843, production:3889 |
| `.intro-copy` | 2 | production:4630, production:4685 |
| `.pickup-head` | 2 | production:4709, production:4713 |
| `.intro-dots` | 2 | production:5932, production:6056 |
| `.intro-dot` | 2 | production:5939, production:5959 |
| `.sk-blob` | 2 | shinkan:36, shinkan:608 |
| `.sk-pulse` | 2 | shinkan:142, shinkan:670 |
| `.skv-c0` | 2 | shinkan:526, shinkan:706 |
| `.skv-c1` | 2 | shinkan:530, shinkan:709 |
| `.skv-c2` | 2 | shinkan:533, shinkan:712 |
| `.skv-c3` | 2 | shinkan:536, shinkan:715 |
| `.skv-note` | 2 | shinkan:559, shinkan:586 |
| `.t2` | 1 | styles:296 |
| `.t3` | 1 | styles:299 |
| `.t4` | 1 | styles:302 |
| `.contact-grid` | 1 | styles:449 |
| `.admin-shell` | 1 | styles:470 |
| `.admin-top` | 1 | styles:476 |
| `.feature-link` | 1 | production:105 |
| `.honeypot` | 1 | production:166 |
| `.admin-stat` | 1 | production:305 |
| `.hero-subtitle` | 1 | production:433 |
| `.site-footer-note` | 1 | production:1425 |
| `.slide-meta` | 1 | production:2148 |
| `.featured-badge` | 1 | production:2450 |
| `.chip-size` | 1 | production:2544 |
| `.slider-track` | 1 | production:3294 |
| `.tbiz-about` | 1 | production:3714 |
| `.tbiz-label` | 1 | production:3722 |
| `.tbiz-purpose` | 1 | production:3729 |
| `.tbiz-h` | 1 | production:3744 |
| `.tbiz-text` | 1 | production:3797 |
| `.intro-shape` | 1 | production:6064 |
| `.has-photos` | 1 | production:6454 |
| `.has-town` | 1 | production:6596 |
| `.sk-blob-1` | 1 | shinkan:45 |
| `.sk-blob-2` | 1 | shinkan:50 |
| `.sk-blob-3` | 1 | shinkan:56 |
| `.sk-grid` | 1 | shinkan:65 |
| `.skv-t0` | 1 | shinkan:549 |
| `.skv-t1` | 1 | shinkan:552 |
| `.skv-t2` | 1 | shinkan:556 |
| `.skm-sub` | 1 | shinkan:757 |

### B. セレクタの一部だけ不要なもの（その部分だけ消し、残りは残す）

| 場所 | 消す部分 |
|---|---|
| styles:752 | `.tag-cloud button` |
| styles:941 | `.admin-shell` |
| styles:1012 | `.hero p` ／ `.feature-copy p` |
| styles:1085 | `.admin-shell` |
| styles:1096 | `.thumb.t1` ／ `.thumb.t2` ／ `.thumb.t3` ／ `.thumb.t4` |
| production:15 | `.hero-art::before` ／ `.feature-visual::after` |
| production:532 | `.hero-art` |
| production:897 | `.nav .utility-links a:focus-visible` ／ `.tag-cloud a:focus-visible` ／ `.slider-control:focus-visible` |
| production:931 | `.nav .utility-links a` ／ `.tag-cloud a` |
| production:1028 | `.nav .utility-links a` ／ `.tag-cloud a` ／ `.slider-control` ／ `.slider-stage .slider-pause` ／ `.quick-search-row .btn` |
| production:1059 | `.nav .utility-links a:hover` ／ `.tag-cloud a:hover` ／ `.slider-control:hover` |
| production:1066 | `.nav .utility-links a:active` ／ `.tag-cloud a:active` ／ `.slider-control:active` ／ `.slider-stage .slider-pause:active` |
| production:1117 | `.slider-control:disabled` |
| production:1212 | `.quick-search-row .btn` |
| production:1266 | `.nav .utility-links a` ／ `.tag-cloud a` ／ `.slider-control` ／ `.slider-stage .slider-pause` |
| production:1273 | `.nav .utility-links a:active` ／ `.tag-cloud a:active` ／ `.slider-control:active` ／ `.slider-stage .slider-pause:active` |
| production:1286 | `.nav .utility-links a` ／ `.tag-cloud a` ／ `.slider-control` ／ `.slider-stage .slider-pause` ／ `.quick-search-row .btn` |
| production:1654 | `.nav-sp-only` ／ `.tag-sp-only` |
| production:1762 | `.js .nav .navlinks.is-open .nav-sp-only` |
| production:1798 | `.site-footer h2` |
| production:1876 | `.site-footer-logo span` |
| production:3517 | `body:not(.admin-body) .tag-cloud a` ／ `body:not(.admin-body) .intro-btn` ／ `body:not(.admin-body) .slider-stage .slider-pause` ／ `body:not(.admin-body) .quick-search-row .btn` |
| production:3531 | `body:not(.admin-body) .intro-btn` |
| production:3536 | `body:not(.admin-body) .quick-search-row input` |
| production:3942 | `.feature-card-body .eyebrow` |
| production:3948 | `.feature-meta .pill.dark` ／ `.feature-meta .pill` |
| production:4576 | `.hero-slider .slide-img` ／ `.hero-slider .slider-stage` |
| production:4608 | `.hero-slider .slider-control` |
| production:4901 | `.join-band + .site-footer-wrap` |
| production:5964 | `.slide-title` ／ `.hero-slider .slide .slide-title` ／ `.hero-slider .slide .slide-person` ／ `.tbiz-h` |
| production:6042 | `.feature-card-body .eyebrow` |
| production:6049 | `.feature-meta .pill.dark` ／ `.feature-meta .pill` |
| production:6557 | `.th-copy` ／ `.th-photo` |
| shinkan:241 | `.sk-blob` ／ `.sk-pulse` |

### C. 要確認（JS のセレクタ文字列には名前があるが、テンプレートも JS もその要素を作っていない）

| クラス | ルール数 | 場所 |
|---|---|---|
| `.hero-slider` | 47 | styles:1293, styles:1298, styles:1306, styles:1309, styles:1315 ほか |
| `.slide` | 38 | styles:1298, styles:1306, styles:1309, styles:1315, production:23 ほか |
| `.slider-dot` | 18 | styles:1355, styles:1364, production:52, production:59, production:69 ほか |
| `.feature` | 14 | styles:201, styles:558, styles:871, styles:1059, production:2051 ほか |
| `.cta` | 11 | styles:346, styles:355, styles:360, styles:583, styles:587 ほか |
| `.feature-card` | 9 | production:2391, production:2401, production:2406, production:2409, production:3647 ほか |
| `.site-footer-col` | 7 | production:1430, production:1437, production:1442, production:1452, production:1485 ほか |
| `.slider-pause` | 5 | production:42, production:371, production:423, production:897, production:4608 |
| `.quick-search` | 4 | styles:1367, styles:1371, production:4376, production:4434 |
| `.slide-inner` | 4 | production:2089, production:2231, production:2274, production:4576 |
| `.slider-viewport` | 4 | production:3282, production:3287, production:3291, production:4576 |
| `.site-footer-brand` | 2 | production:1395, production:1473 |

### D. 上書きされて効かない宣言（同じセレクタ・同じ条件で、同じプロパティが後ろで指定し直されている）

計 494 宣言（styles 151／production 267／shinkan 76）。多いセレクタ：

| セレクタ | ファイル | 効かない宣言の数 |
|---|---|---|
| `.tag-cloud a` | production.css | 17 |
| `.nav .brand .brand-tick-bl` | production.css | 10 |
| `.hero-art` | styles.css | 8 |
| `.nav .utility-links a` | production.css | 8 |
| `.slider-stage .slider-pause` | production.css | 8 |
| `.btn` | styles.css | 7 |
| `.tag-cloud button` | styles.css | 7 |
| `.slider-dot` | production.css | 7 |
| `.slider-dot::before` | production.css | 7 |
| `html` | production.css | 7 |
| `.intro-band.intro-split::after` | production.css | 7 |
| `body` | styles.css | 6 |
| `.navlinks` | styles.css | 6 |
| `.pill` | styles.css | 6 |
| `.notice` | styles.css | 6 |

## 削除のあとにやること（予定）

### `!important` を減らす

削除後に残る `!important` は 32個（C も消せば 29個）。1つずつ外して画面を比べ、変わらないものだけ外す。外せないものには、理由をコメントで残す。見込みは次のとおり。

| 種類 | 個数 | 見込み |
|---|---|---|
| `.sr-only`、`hidden` 属性の切り替え、Lenis、動きを減らす設定 | 約8 | 残す（理由をコメント） |
| ナビのボタンの開閉（`.nav-pills` の `max-width`・`padding`・`opacity`） | 12 | 閉じた状態の指定と詳細度をそろえれば外せる見込み。ホバー・キーボード操作・開閉を実際に操作して確認する |
| 文字の太さを一括で 500 にする指定 | 3 | 元の太さの指定を整理すれば外せる見込み |
| 角丸 0・ヘッダーの線を消す・記事種類の文字色など | 約9 | 打ち消している元の指定が消えれば外せる |

### styles.css と production.css を1つにまとめる

- 2つのファイルを今の順番のままつなげて、`site.css` 1つにする。順番が同じなら、どちらの指定が勝つかも変わらないので、見た目は変わらない。
- `tokens.css` は、決めた方針どおり別ファイルのまま、最初に読み込む。
- `shinkan.css` は別のままにする。新歓ページだけで読み込む、独立したデザインのため。まとめると、公開ページに新歓用の 1,600 行余りを毎回読み込ませることになる。

## 決めてほしいこと

1. **A（確実に不要）・B（一部だけ不要）・D（上書きされて効かない宣言）を消してよいか**
2. **C（要確認）をどうするか**。
   - 主なものは、トップの「スライドショー」（`.hero-slider` `.slide` `.slider-dot` など）、旧デザインの `.feature`・`.cta`・`.feature-card`、旧フッターの `.site-footer-col`、`.quick-search`。
   - スライドショーは、編集画面に「スライド」タブが残っているが、今の公開ページには表示されていない。
   - 私の案：消す。戻すときは、git の履歴から取り出せる。
   - あわせて、JS の中の、もう使われていないセレクタ（`.feature-card` など）も消してよいか。
3. **styles.css と production.css を `site.css` 1つにまとめてよいか**（shinkan.css は別のまま）。
