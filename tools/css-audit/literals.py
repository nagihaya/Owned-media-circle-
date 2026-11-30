# CSSの直書きの値（色・font-size・余白・角丸）を、セレクタ・プロパティ・行番号付きで一覧にする
# 使い方: python3 tools/css-audit/literals.py public/styles.css public/production.css public/shinkan.css > out.tsv
import re, sys

COLOR = re.compile(r"#[0-9a-fA-F]{3,8}\b|rgba?\([^)]*\)|hsla?\([^)]*\)|\b(?:white|black|transparent)\b")


def blocks(text):
    """(セレクタ, 宣言の開始位置, 宣言の終了位置, 囲んでいる@規則) を返す"""
    out = []
    stack = []
    sel_start = 0
    i = 0
    n = len(text)
    while i < n:
        c = text[i]
        if text.startswith("/*", i):
            j = text.find("*/", i + 2)
            i = j + 2
            continue
        if c == "{":
            head = text[sel_start:i].strip()
            stack.append([head, i + 1])
            sel_start = i + 1
        elif c == "}":
            head, start = stack.pop()
            if not head.startswith("@"):
                ats = " && ".join(h for h, _ in stack if h.startswith("@"))
                out.append((head, start, i, ats))
            sel_start = i + 1
        elif c == ";" and stack:
            sel_start = i + 1
        i += 1
    return out


def main():
    print("file\tline\tat\tselector\tproperty\tvalue\tmatch")
    for path in sys.argv[1:]:
        text = open(path, encoding="utf-8").read()
        for sel, s, e, ats in blocks(text):
            body = text[s:e]
            # ネストしたブロックは別に数えるので、自分の宣言だけ見る
            if "{" in body:
                continue
            for m in re.finditer(r"([-\w]+)\s*:\s*([^;]+)(?:;|$)", re.sub(r"/\*.*?\*/", lambda x: " " * len(x.group(0)), body, flags=re.S)):
                prop, val = m.group(1), m.group(2).strip()
                line = text.count("\n", 0, s + m.start()) + 1
                for cm in COLOR.finditer(val):
                    print(f"{path.split('/')[-1]}\t{line}\t{ats}\t{' '.join(sel.split())}\t{prop}\t{' '.join(val.split())}\t{' '.join(cm.group(0).split())}")


main()
