# CSS整理の検証用ツール（refactor/css-tokens ブランチ専用）

見た目を変えずにCSSを整理するための比較用ツールです。サイトの動作には使いません（マージ前に消して構いません）。

| ファイル | 役割 |
|---|---|
| `seed.mjs` | ローカルのデータベースに検証用のテストデータ（記事4件・写真・新歓メンバー・FAQ・数字・年表）を入れる。**本番では使わない** |
| `shoot.mjs` | 6ページ（トップ・記事一覧・インタビュー一覧・About・新歓・お問い合わせ）を幅1280/375で全体撮影する |
| `diff.py` | 2つの撮影フォルダを1pxずつ比べ、違う画像と範囲を表示する |
| `coverage.mjs` | 各CSSのうち、実際に要素に当たったルールの割合を調べる |

## 手順

```bash
node tools/css-audit/seed.mjs "$PWD"
```

```bash
PWROOT=$(npm root -g) node tools/css-audit/shoot.mjs /tmp/shots/after
```

```bash
python3 tools/css-audit/diff.py /tmp/shots/before /tmp/shots/after /tmp/shots/diff
```

- 比較には `reduce-*.png`（動きを減らす設定で撮影。毎回まったく同じ画像になる）を使う。
- `no-preference-*.png` は目視用。トップと新歓は写真の切り替え・流れる文字・漂う図形があるため、毎回少し違う。
- 変更前の画像は、整理を始める前のコミット `d2706b1` をチェックアウトし、同じテストデータで撮り直せる。
