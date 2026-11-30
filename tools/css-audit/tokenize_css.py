# Phase 2：CSS の直書きの値（色・font-size・余白・角丸）を tokens.css の変数に置き換える。
# 使い方: python3 tools/css-audit/tokenize_css.py public/styles.css public/production.css public/shinkan.css
# 置き換えなかった値は標準出力に一覧で出す（判断待ちのもの）。
import collections, re, sys

# ---------- 色：値 → トークン（近い色はまとめる。Phase 0 報告の6章のグループ案） ----------
SOLID = {
    "--color-ink": ["#000000"],
    "--color-accent": ["#111111", "#1a1a1a", "#222222"],
    "--color-ink-pressed": ["#2b2b2b", "#2b2f34", "#333333", "#444444"],
    "--color-text-sub": ["#4a5560", "#4d5961", "#555555", "#5a6570", "#5f6b77", "#666666", "#6b665e"],
    "--color-muted": ["#6b7480", "#65757b", "#888888", "#8a939c", "#8a96a2", "#8a98a3", "#999999", "#809096"],
    "--color-line-strong": ["#a8a8a8", "#b5bec7", "#b9c0c8", "#9aaab5"],
    "--color-line": ["#c3ccd5", "#c9ced4", "#c9d1d8", "#cfd4da", "#cfd5db", "#d0d0d0", "#d5d8dd", "#d5dae0", "#d5dbe0",
                     "#d9d9d9", "#d9dde2", "#dce4e0", "#dde1e6", "#dde3e9", "#dbe3e8"],
    "--color-line-soft": ["#e2e5e9", "#e3e5e9", "#e3e6ea", "#e4e7eb", "#e6e6e6", "#e6e8eb", "#e6e9ed", "#e9ecf0", "#e2e8f3"],
    "--color-surface-2": ["#eef0f3", "#f0f1f3", "#f1f1f1", "#e8efec", "#dcebe5", "#c9d8d2"],
    "--color-surface": ["#f4f5f7", "#f4f4f4", "#f5f6f7", "#f6f7f4", "#f1f2f4", "#f7f8fa", "#fbfcfa"],
    "--color-paper": ["#ffffff"],
    "--color-danger": ["#c62828", "#a51f1f"],
    "--color-danger-soft": ["#f0c4c4"],
    "--color-focus": ["#1d6f88"],
    # 新歓ページ
    "--sk-ink": ["#0b1022"],
    "--sk-red": ["#e5484d"],
    "--sk-blue": ["#2f5bd8"],
    "--sk-yellow": ["#f2b705"],
    "--sk-green": ["#12a26b"],
    "--sk-purple": ["#8e5bd8"],
    "--sk-orange": ["#ff7a1a"],
    "--sk-card-pink": ["#e9367a"],
    "--sk-card-green": ["#4fb286"],
    "--sk-card-blue": ["#3d9be9"],
    "--sk-card-yellow": ["#fbb024"],
    "--sk-card-purple": ["#8b5be6"],
    "--sk-card-cyan": ["#2ccfcf"],
    "--sk-card-orange": ["#f97a16"],
    "--sk-card-lime": ["#12c35b"],
    "--sk-card-coral": ["#ff6b73"],
    "--sk-bubble-cyan": ["#5ee6e0"],
    "--sk-bubble-lilac": ["#c9a7ff"],
    "--sk-bubble-lime": ["#8fe56b"],
    "--sk-bubble-yellow": ["#ffe14d"],
    "--sk-bubble-blue": ["#9fc3ff"],
    "--sk-grad-peach": ["#ffb38f"],
    "--sk-grad-blue": ["#8fb4ff"],
    "--sk-grad-mint": ["#6be3b4"],
    "--sk-cream": ["#fff4c4"],
}
# 黒・白を重ねる半透明：透明度 → トークン
SHADE = [  # (この透明度以下, トークン)  黒
    (0.08, "--color-shade-1"), (0.15, "--color-shade-2"), (0.25, "--color-shade-3"), (0.3, "--color-shade-4"),
    (0.42, "--color-shade-5"), (0.65, "--color-shade-6"), (0.7, "--color-shade-7"),
]
HIGHLIGHT = [  # 白
    (0.06, "--color-highlight-1"), (0.16, "--color-highlight-2"), (0.35, "--color-highlight-3"), (0.5, "--color-highlight-4"),
    (0.62, "--color-highlight-5"), (0.78, "--color-highlight-6"), (0.88, "--color-highlight-7"), (0.96, "--color-highlight-8"),
]
SPECIAL = {(241, 242, 244, 0.92): "--color-surface-glass", (0, 40, 90, 0.18): "--color-shade-3", (0, 104, 183, 0.16): "--color-shade-3"}
HEX2TOK = {h: t for t, hs in SOLID.items() for h in hs}

COLOR = re.compile(r"#[0-9a-fA-F]{3,8}\b|rgba?\([^)]*\)|\b(?:white|black)\b")


def parse(c):
    c = c.strip().lower()
    if c == "white":
        return (255, 255, 255, 1.0)
    if c == "black":
        return (0, 0, 0, 1.0)
    if c.startswith("#"):
        h = c[1:]
        if len(h) in (3, 4):
            h = "".join(x * 2 for x in h)
        a = round(int(h[6:8], 16) / 255, 3) if len(h) == 8 else 1.0
        return (int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16), a)
    p = [x for x in re.split(r"[\s,/]+", c[c.index("(") + 1 : -1]) if x]
    a = float(p[3][:-1]) / 100 if len(p) > 3 and p[3].endswith("%") else (float(p[3]) if len(p) > 3 else 1.0)
    return (int(float(p[0])), int(float(p[1])), int(float(p[2])), round(a, 3))


def color_token(c):
    r, g, b, a = parse(c)
    if (r, g, b, a) in SPECIAL:
        return SPECIAL[(r, g, b, a)]
    if a == 0:
        return None  # 透明は transparent のまま
    if a == 1:
        return HEX2TOK.get(f"#{r:02x}{g:02x}{b:02x}")
    table = SHADE if (r, g, b) == (0, 0, 0) else HIGHLIGHT if (r, g, b) == (255, 255, 255) else None
    if not table:
        return None
    for limit, tok in table:
        if a <= limit + 1e-9:
            return tok
    return None


# ---------- 文字サイズ・余白・角丸 ----------
FS = {"12px": "--fs-xs", "13px": "--fs-sm", "14px": "--fs-md", "15px": "--fs-base", "16px": "--fs-lg", "18px": "--fs-xl", "24px": "--fs-2xl", "32px": "--fs-3xl"}
SPACE = {"4px": "--space-1", "8px": "--space-2", "12px": "--space-3", "16px": "--space-4", "24px": "--space-5", "32px": "--space-6", "48px": "--space-7", "64px": "--space-8"}
RADIUS = {"4px": "--radius-sm", "8px": "--radius-md", "16px": "--radius-lg", "999px": "--radius-pill"}
SPACE_PROPS = re.compile(r"^(margin|padding)(-(top|right|bottom|left|block|inline)(-(start|end))?)?$|^(gap|row-gap|column-gap)$")
LEN = re.compile(r"(?<![\w.#-])(\d+(?:\.\d+)?px)\b")

left_colors = collections.Counter()
left_fs = collections.Counter()
left_space = collections.Counter()
done = collections.Counter()


def rewrite_value(prop, val, where):
    def col(m):
        tok = color_token(m.group(0))
        if tok:
            done["color"] += 1
            return f"var({tok})"
        if parse(m.group(0))[3] != 0:
            left_colors[(m.group(0), where)] += 1
        return m.group(0)

    val = COLOR.sub(col, val)
    table, left = None, None
    if prop == "font-size":
        table, left = FS, left_fs
    elif SPACE_PROPS.match(prop):
        table, left = SPACE, left_space
    elif prop == "border-radius" or (prop.startswith("border-") and prop.endswith("-radius")):
        table, left = RADIUS, None
    if table:
        def ln(m):
            if m.group(1) in table:
                done[prop if table is not SPACE else "space"] += 1
                return f"var({table[m.group(1)]})"
            if left is not None and m.group(1) not in ("0px", "1px", "2px"):
                left[(m.group(1), where)] += 1
            return m.group(1)
        val = LEN.sub(ln, val)
    return val


def process(path):
    text = open(path, encoding="utf-8").read()
    masked = re.sub(r"/\*.*?\*/", lambda m: re.sub(r"[^\n]", " ", m.group(0)), text, flags=re.S)
    out, seg_start, depth = [], 0, 0
    pieces = []  # (start, end, kind)
    for i, ch in enumerate(masked):
        if ch == "{":
            pieces.append((seg_start, i, "sel"))
            seg_start = i + 1
            depth += 1
        elif ch in ";}":
            pieces.append((seg_start, i, "decl" if depth else "other"))
            seg_start = i + 1
            if ch == "}":
                depth -= 1
    result, last = [], 0
    for s, e, kind in pieces:
        if kind != "decl":
            continue
        seg = masked[s:e]
        m = re.match(r"(\s*)([-\w]+)(\s*:\s*)", seg)
        if not m:
            continue
        prop = m.group(2).lower()
        vs, ve = s + m.end(), e
        val = text[vs:ve]
        if "/*" in val:  # 値の途中にコメントがある場合は、コメントを壊さないよう触らない
            continue
        line = text.count("\n", 0, s) + 1
        new = rewrite_value(prop, val, f"{path.split('/')[-1]}:{line}")
        if new != val:
            result.append(text[last:vs])
            result.append(new)
            last = ve
    result.append(text[last:])
    open(path, "w", encoding="utf-8").write("".join(result))


if __name__ == "__main__":
    for p in sys.argv[1:]:
        process(p)
    print("置き換えた数:", dict(done))
    print("\n# 置き換えなかった色（透明以外）")
    for (c, w), n in sorted(left_colors.items(), key=lambda x: x[0][1]):
        print(f"{w}\t{c}")
    print("\n# 文字サイズ（トークンにない値）")
    for v, n in sorted(collections.Counter(v for v, w in left_fs.elements()).items(), key=lambda x: (-x[1], x[0])):
        print(f"{v}\t{n}\t" + ", ".join(w for (vv, w) in left_fs if vv == v))
    print("\n# 余白（トークンにない値）")
    for v, n in sorted(collections.Counter(v for v, w in left_space.elements()).items(), key=lambda x: (-x[1], x[0])):
        print(f"{v}\t{n}\t" + ", ".join(w for (vv, w) in left_space if vv == v))
