# CSS整理 Phase 1：トークンの統合（報告）

## 決まったこと（Phase 0 の質問への回答）

1. 近い色はまとめる（Phase 2 で直書きの色を置き換えるときに実施。わずかな色の変化は許容）
2. コントラストを上げる設定は **B**（その設定のときだけ、線・薄い文字・面を濃くする）
3. 新歓ページの `shinkan.css` も対象に含める
4. 名前と値が合っていなかった `--muted`・`--line`（どちらも黒）の参照は `--color-ink` に置き換える

## やったこと

- `public/tokens.css` を新しく作り、すべてのページで最初に読み込むようにした
  - 公開ページ・編集画面・ログイン：`tokens.css` → `styles.css` → `production.css`
  - 新歓：`tokens.css` → `shinkan.css`
- 古い `:root` 9か所を削除した（styles.css 5か所、production.css 4か所）。そのうち1か所にあった `color-scheme: light` は tokens.css に移した。
- 編集画面だけのローカル変数 `--ab-ease`（`--hig-ease` と同じ値）も削除し、`--ease-standard` に置き換えた。
- 使われていなかった `--hig-gray-bg`・`--hig-gray-bg-hover` は、定義ごと消した。
- コントラストを上げる設定の上書きは、tokens.css の中の `@media (prefers-contrast: more)` 1か所だけにした。

### 古い変数名 → 新しい変数名

| 古い名前 | 新しい名前 | 値 | 置き換えた数 |
|---|---|---|---|
| `--ink` `--muted` `--line` `--accent` `--blue` `--tbiz-blue` `--hig-accent` | `--color-ink` | `#000` | 13 / 11 / 16 / 13 / 1 / 16 / 16 |
| `--accent-dark` `--tbiz-blue-dark` `--hig-accent-pressed` | `--color-ink-pressed` | `#333` | 10 / 3 / 5 |
| `--tbiz-accent` `--tbiz-accent-text` | `--color-accent` | `#111` | 5 / 4 |
| `--tbiz-accent-soft` | `--color-accent-soft` | `#e6e7ea` | 3 |
| `--tbiz-line` | `--color-line` | `#dde3e9` | 10 |
| `--paper` `--card` `--soft` | `--color-paper` | `#fff` | 2 / 1 / 5 |
| `--hig-tint-bg` / `-hover` / `-pressed` | `--color-tint-1` / `-2` / `-3` | `rgba(0,0,0,.1)` / `.16` / `.24` | 3 / 3 / 3 |
| `--shadow` | `--shadow-sm` | `0 2px 8px rgba(0,0,0,.18)` | 4 |
| `--tbiz-ease` | `--ease-out` | `cubic-bezier(0.2,0.7,0.2,1)` | 21 |
| `--hig-ease` `--ab-ease` | `--ease-standard` | `cubic-bezier(0.25,0.1,0.25,1)` | 4 / 8 |
| `--hig-font` | `--font-ui` | （システムフォントの並び） | 1 |
| `--safe-inline` / `--safe-inline-end` | `--gutter-start` / `--gutter-end` | `max(16px, env(safe-area-inset-…))` | 6 / 9 |

### tokens.css に先に用意したもの（Phase 2 で使う）

- 色：`--color-text-sub` `--color-muted`（#6b7480）`--color-line-strong` `--color-line-soft` `--color-surface` `--color-surface-2` `--color-danger` `--color-danger-soft`
- 文字サイズ：`--fs-xs` 12px／`--fs-sm` 13px／`--fs-md` 14px／`--fs-base` 15px／`--fs-lg` 16px／`--fs-xl` 18px／`--fs-2xl` 24px／`--fs-3xl` 32px（今のCSSで使用回数の多い値）
- 余白：`--space-1`〜`--space-8` ＝ 4／8／12／16／24／32／48／64px
- 角丸：`--radius-sm` 4px／`--radius-md` 8px／`--radius-lg` 16px／`--radius-pill` 999px
- イージング：`--ease-in-out`（`cubic-bezier(0.7,0,0.2,1)`）

### コントラストを上げる設定（B）の値

| 変数 | 通常 | コントラストを上げる設定 |
|---|---|---|
| `--color-accent` | `#111` | `#000` |
| `--color-ink-pressed` | `#333` | `#000` |
| `--color-text-sub` | `#555` | `#222` |
| `--color-muted` | `#6b7480` | `#333` |
| `--color-line-strong` | `#a8a8a8` | `#555` |
| `--color-line` | `#dde3e9` | `#6b7480` |
| `--color-line-soft` | `#e3e6ea` | `#8a939c` |

ブラウザでこの設定を再現し、値が切り替わることを確認した。今の段階では、これらの変数を使っている場所はまだ一部だけ。Phase 2 で直書きの色を変数に置き換えると、効く範囲が広がる。

## 見た目の比較

Phase 0 と同じテストデータ・同じ条件で撮り直し、1pxずつ比べた。

| 対象 | 結果 |
|---|---|
| 公開ページ6種 × 幅1280/375（動きを減らす設定、12枚） | **12枚すべて同じ** |
| 編集画面の全9タブ × 幅1280/375、ログイン画面（20枚） | 19枚同じ。1枚（編集画面「計測」タブ・幅375）だけ違ったが、アクセス数の表で、同じ数の行の並び順が入れ替わっただけ（撮影のたびにアクセス数が増えるため）。CSSの違いではない |

## 数値の変化

| | 変更前 | 変更後 |
|---|---|---|
| `:root` の数 | 9 | 1（＋コントラスト設定用の `@media` 内に1） |
| styles.css | 1,480行・25,296 B | 1,433行・24,735 B |
| production.css | 7,484行・157,708 B | 7,452行・156,820 B |
| tokens.css | — | 82行・3,112 B |

## Phase 2 で確認したいこと

Phase 2 では、直書きの色・文字サイズ・余白をトークンに置き換える。色は、Phase 0 の報告6章のグループ案どおりにまとめる（例：`#1a1a1a` と `#222` → `--color-accent`（#111））。1回しか使われていない中途半端な値（例：`margin: 13px`）は丸めずに一覧にして、判断を仰ぐ。
