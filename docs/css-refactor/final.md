# CSS整理：最終報告

ブランチ `refactor/css-tokens`。各 Phase の報告は `phase0.md`〜`phase3-candidates.md`。

## 変更前後の比較

| | 変更前（`d2706b1`） | 変更後 |
|---|---|---|
| CSSファイル | `styles.css` ＋ `production.css`（公開・編集）／`shinkan.css`（新歓） | `tokens.css` ＋ `site.css`（公開・編集）／`tokens.css` ＋ `shinkan.css`（新歓） |
| 行数（公開・編集用） | 8,964行（1,480＋7,484） | 5,661行（133＋5,528） |
| サイズ（公開・編集用） | 183,004 B | 123,944 B（5,027＋118,917） |
| 行数（新歓） | 1,892行 | 1,618行（＋共通の tokens.css 133行） |
| サイズ（新歓） | 36,757 B | 33,594 B |
| 3ファイル合計の行数（tokens.css を除く） | 10,856行 | 7,146行 |
| `:root` の数 | 9 | 1（＋コントラストを上げる設定用の `@media` 内に1） |
| 直書きの色（styles＋production／site.css） | 156種類・708か所 | **0** |
| 直書きの色（shinkan.css） | 59種類・178か所 | **0** |
| 色のトークン | — | tokens.css に 59個（サイト用 34・新歓用 25）。ほかにコントラスト設定用の上書き7個 |
| `!important`（styles＋production／site.css） | 38 | 13 |
| `!important`（shinkan.css） | 1 | 1 |

`transparent`（透明）は、色の値ではなくキーワードとして数えていない。

## 見た目の確認

各 Phase の終わりに、Phase 0 と同じテストデータ・同じ条件で撮影し、1pxずつ比べた。

- 公開ページ6種 × 幅1280/375：動きを減らす設定で撮影。この設定なら、同じ条件で2回撮ると完全に一致する。
- 編集画面の全タブとログイン画面：幅1280/375。

| Phase | 結果 |
|---|---|
| 1 トークンの統合 | 差分なし |
| 2 直書きの値の置き換え | 色をまとめたことによる、わずかな色の差だけ（承認済み。差は最大 64/256、レイアウトの崩れなし） |
| 2 のあと：1回だけの文字サイズ3つを丸める | スマホ幅の見出しなどで高さが1〜3px変化（承認済み） |
| 3 削除・`!important`・ファイル統合 | 差分なし |

Phase 3 では、スクリーンショットに写らない状態も確かめた。ナビにマウスを乗せる、キーボードで選ぶ、ナビを開く、スマホでメニューを開く、編集画面の各タブ、の計59の状態について、全要素の計算値（display・色・線・角丸・幅・余白・透明度・太さなど）が変わらないことを確認した。

## 今後のための道具（`tools/css-audit/`）

撮影・比較・削除候補の判定・計算値の記録をする検証用の道具。サイトの動作には使わないので、マージ前に消しても構わない。今後もCSSを大きく直すときに使えるので、残す案。

## 残っている判断事項（今回は変えていない）

- トークンにない文字サイズ（17px・26px・20px など）と余白（10px・20px・40px など）は、承認どおり、そのままにした。
- 非表示の街並みイラスト（`views/town.ejs`）の色は、SVG の属性に書かれたまま。
- 旧スライドショーの JS（`public/app.js` の `.hero-slider` の処理）と Embla の読み込みは、今は使われていないが、CSS 以外のコードなので残した。消してよければ別の作業で対応する。

## tokens.css の全文

```css
/* =====================================================================
   デザイントークン（色・文字サイズ・余白・角丸・影・イージング）
   サイトのすべてのCSSより先に読み込む。値を定義するのはこのファイルだけ。
   他のCSSでは var(--…) で参照するだけにし、:root を新しく作らないこと。
   ===================================================================== */
:root {
  /* ---------- 色：文字・面・線 ---------- */
  --color-ink: #000; /* いちばん濃い文字・枠・ボタン */
  --color-accent: #111; /* 見出し・強調・ラベル */
  --color-ink-pressed: #333; /* 押したとき・濃い補助文字 */
  --color-text-sub: #555; /* 補足の文字 */
  --color-muted: #6b7480; /* 薄い文字（日付・注記） */
  --color-line-strong: #a8a8a8; /* 区切り線（ボタンの左右など） */
  --color-line: #dde3e9; /* 枠線 */
  --color-line-soft: #e3e6ea; /* 薄い枠線 */
  --color-surface: #f4f5f7; /* 薄い灰色の面 */
  --color-surface-2: #eef0f3; /* もう一段濃い灰色の面 */
  --color-accent-soft: #e6e7ea; /* マーカー・薄い強調の面 */
  --color-paper: #fff; /* 白い面 */
  --color-danger: #c62828; /* エラー */
  --color-danger-soft: #f0c4c4; /* エラーの薄い面 */
  --color-focus: #1d6f88; /* キーボード操作時の枠 */
  --color-surface-glass: rgba(241, 242, 244, 0.92); /* 半透明の面（メニュー） */

  /* 黒を重ねる半透明（押したときの面など） */
  --color-tint-1: rgba(0, 0, 0, 0.1);
  --color-tint-2: rgba(0, 0, 0, 0.16);
  --color-tint-3: rgba(0, 0, 0, 0.24);

  /* 黒を重ねる半透明（影・写真の上の膜） */
  --color-shade-1: rgba(0, 0, 0, 0.06);
  --color-shade-2: rgba(0, 0, 0, 0.12);
  --color-shade-3: rgba(0, 0, 0, 0.18);
  --color-shade-4: rgba(0, 0, 0, 0.3);
  --color-shade-5: rgba(0, 0, 0, 0.42);
  --color-shade-6: rgba(0, 0, 0, 0.55);
  --color-shade-7: rgba(0, 0, 0, 0.7);

  /* 白を重ねる半透明（暗い面・写真の上の文字や線） */
  --color-highlight-1: rgba(255, 255, 255, 0.06);
  --color-highlight-2: rgba(255, 255, 255, 0.16);
  --color-highlight-3: rgba(255, 255, 255, 0.3);
  --color-highlight-4: rgba(255, 255, 255, 0.5);
  --color-highlight-5: rgba(255, 255, 255, 0.6);
  --color-highlight-6: rgba(255, 255, 255, 0.75);
  --color-highlight-7: rgba(255, 255, 255, 0.85);
  --color-highlight-8: rgba(255, 255, 255, 0.95);

  /* ---------- 色：新歓ページ（カラフルな配色。新歓ページだけで使う） ---------- */
  --sk-ink: #0b1022;
  --sk-red: #e5484d;
  --sk-blue: #2f5bd8;
  --sk-yellow: #f2b705;
  --sk-green: #12a26b;
  --sk-purple: #8e5bd8;
  --sk-orange: #ff7a1a;
  /* メンバーカードの枠（9色を順番に） */
  --sk-card-pink: #e9367a;
  --sk-card-green: #4fb286;
  --sk-card-blue: #3d9be9;
  --sk-card-yellow: #fbb024;
  --sk-card-purple: #8b5be6;
  --sk-card-cyan: #2ccfcf;
  --sk-card-orange: #f97a16;
  --sk-card-lime: #12c35b;
  --sk-card-coral: #ff6b73;
  /* メンバーカードの吹き出し */
  --sk-bubble-cyan: #5ee6e0;
  --sk-bubble-lilac: #c9a7ff;
  --sk-bubble-lime: #8fe56b;
  --sk-bubble-yellow: #ffe14d;
  --sk-bubble-blue: #9fc3ff;
  /* 見出しのグラデーション・フッターの面 */
  --sk-grad-peach: #ffb38f;
  --sk-grad-blue: #8fb4ff;
  --sk-grad-mint: #6be3b4;
  --sk-cream: #fff4c4;

  /* ---------- 文字 ---------- */
  --font-ui:
    -apple-system, BlinkMacSystemFont, "SF Pro Text", "Hiragino Sans",
    "Hiragino Kaku Gothic ProN", "Noto Sans JP", "Segoe UI", sans-serif;
  --fs-xs: 12px;
  --fs-sm: 13px;
  --fs-md: 14px;
  --fs-base: 15px;
  --fs-lg: 16px;
  --fs-xl: 18px;
  --fs-2xl: 24px;
  --fs-3xl: 32px;

  /* ---------- 余白 ---------- */
  --space-1: 4px;
  --space-2: 8px;
  --space-3: 12px;
  --space-4: 16px;
  --space-5: 24px;
  --space-6: 32px;
  --space-7: 48px;
  --space-8: 64px;
  /* 画面の左右の余白（iPhone の切り欠きを避ける） */
  --gutter-start: max(16px, env(safe-area-inset-left));
  --gutter-end: max(16px, env(safe-area-inset-right));

  /* ---------- 角丸 ---------- */
  --radius-sm: 4px;
  --radius-md: 8px;
  --radius-lg: 16px;
  --radius-pill: 999px;

  /* ---------- 影 ---------- */
  --shadow-sm: 0 2px 8px rgba(0, 0, 0, 0.18);

  /* ---------- イージング ---------- */
  --ease-out: cubic-bezier(0.2, 0.7, 0.2, 1); /* ふわっと止まる */
  --ease-standard: cubic-bezier(0.25, 0.1, 0.25, 1); /* 標準 */
  --ease-in-out: cubic-bezier(0.7, 0, 0.2, 1); /* 幕が開く・線が引かれる */

  color-scheme: light;
}

/* コントラストを上げる設定：薄い文字・線・面を濃くする（通常時の見た目は変わらない） */
@media (prefers-contrast: more) {
  :root {
    --color-accent: #000;
    --color-ink-pressed: #000;
    --color-text-sub: #222;
    --color-muted: #333;
    --color-line-strong: #555;
    --color-line: #6b7480;
    --color-line-soft: #8a939c;
  }
}
```
