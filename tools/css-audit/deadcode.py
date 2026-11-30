# Phase 3：使われていないCSSを洗い出す（削除はしない。一覧を JSON で出すだけ）
# 使い方: python3 tools/css-audit/deadcode.py <出力JSON> public/styles.css public/production.css public/shinkan.css
#
# 判定（保守的）:
#   dead    … セレクタのクラス名が、テンプレート・JS・サーバーのコードのどこにも文字として出てこない
#   confirm … クラス名はコードに出てくるが、JS のセレクタ文字列（querySelector / closest / matches など）の中だけで、
#             テンプレートや JS が要素に付けている形跡がない（要確認）
#   overridden … 同じセレクタ・同じ @規則 の中で、同じプロパティが後ろで再び指定されている宣言（前の方は効かない）
import glob, json, re, sys

def split_selectors(sel):
    """括弧の中のカンマでは分けない"""
    parts, depth, cur = [], 0, ""
    for ch in sel:
        if ch in "([":
            depth += 1
        elif ch in ")]":
            depth -= 1
        if ch == "," and depth == 0:
            parts.append(cur.strip())
            cur = ""
        else:
            cur += ch
    parts.append(cur.strip())
    return parts


args = [a for a in sys.argv[1:] if not a.startswith("--")]
out_path, css_files = args[0], args[1:]
APPLY = [a.split("=", 1)[1].split(",") for a in sys.argv[1:] if a.startswith("--apply=")]

code_files = glob.glob("views/*.ejs") + [f for f in glob.glob("public/*.js")] + glob.glob("server/*.mjs")
code = {f: open(f, encoding="utf-8").read() for f in code_files}
all_code = "\n".join(code.values())
words = set(re.findall(r"[A-Za-z_][\w-]*", all_code))
# 動的に作るクラスの接頭辞（例: skm-bg<%= i %> / is-${kind} / "hs-voice-" + i）
prefixes = set(re.findall(r"([A-Za-z][\w-]*-)(?:<%|\$\{|[\"'`]\s*\+)", all_code))
prefixes |= set(re.findall(r"([A-Za-z][\w-]*)(?:<%=)", all_code))

# JS のセレクタ文字列の中にしか出てこない単語
sel_strings = []
for f, t in code.items():
    if not f.endswith(".js"):
        continue
    for m in re.finditer(r"(?:querySelector(?:All)?|closest\??\.?|matches|\$\$?)\(\s*([\"'`])(.*?)\1", t, flags=re.S):
        sel_strings.append(m.group(2))
    # 変数に入れたセレクタ文字列（"... .post-card, .feature-card ..." の形）
    for m in re.finditer(r"([\"'`])((?:[^\"'`\n]*\.[A-Za-z][\w-]*){1,}[^\"'`\n]*)\1", t):
        if re.search(r"\.[A-Za-z][\w-]*", m.group(2)) and not re.search(r"\b(https?|www)\b", m.group(2)):
            sel_strings.append(m.group(2))
sel_only_words = set()
for s in sel_strings:
    sel_only_words |= set(re.findall(r"\.([A-Za-z_][\w-]*)", s))
# 要素に付けている形跡：テンプレートの class 属性、JS の classList / className / class="..."（テンプレート文字列内）
applied = set()
for f, t in code.items():
    for m in re.finditer(r'class=\\?["\']([^"\']*)', t):
        applied |= set(re.findall(r"[A-Za-z_][\w-]*", m.group(1)))
    for m in re.finditer(r"classList\.\w+\(([^)]*)\)|className\s*[+=]+\s*([^;\n]*)", t):
        for s in re.findall(r"[\"'`]([\w -]+)[\"'`]", (m.group(1) or "") + (m.group(2) or "")):
            applied |= set(s.split())
    # EJS の中の文字列（class 属性に変数経由で入る値）
    if f.endswith(".ejs"):
        for m in re.finditer(r"<%(.*?)%>", t, flags=re.S):
            for s in re.findall(r"'([\w -]+)'|\"([\w -]+)\"", m.group(1)):
                applied |= set((s[0] or s[1]).split())
LIB = {"lenis", "lenis-smooth", "lenis-stopped", "lenis-scrolling", "js", "is-in", "menu-open"}


def cls_state(c):
    if c in LIB or any(c.startswith(p) for p in prefixes):
        return "live"
    if c not in words:
        return "dead"
    if c in applied:
        return "live"
    if c in sel_only_words:
        return "confirm"
    return "live"  # コードのどこかに単語として出てくる（判断がつかないので使用中として扱う）


def part_state(part):
    # :is() / :where() は、中のどれか1つが生きていれば当たりうる。生きている候補で置き換えて判定する
    def pick(m):
        alts = split_selectors(m.group(2))
        for alt in alts:
            if part_state(alt)[0] == "live":
                return alt
        for alt in alts:
            if part_state(alt)[0] == "confirm":
                return alt
        return alts[0]
    part = re.sub(r":(is|where)\(((?:[^()]|\([^()]*\))*)\)", pick, part)
    p = re.sub(r":not\([^)]*\)", "", part)
    cls = re.findall(r"\.(-?[A-Za-z_][\w-]*)", p)
    states = [cls_state(c) for c in cls]
    if "dead" in states:
        return "dead", [c for c, s in zip(cls, states) if s == "dead"]
    if "confirm" in states:
        return "confirm", [c for c, s in zip(cls, states) if s == "confirm"]
    return "live", []


def parse(text):
    """ルールを (開始, 終了, セレクタ, @規則の並び, 宣言の並び) で返す"""
    masked = re.sub(r"/\*.*?\*/", lambda m: re.sub(r"[^\n]", " ", m.group(0)), text, flags=re.S)
    rules, stack, seg = [], [], 0
    for i, ch in enumerate(masked):
        if ch == "{":
            head = masked[seg:i].strip()
            stack.append((head, i, seg))
            seg = i + 1
        elif ch == "}":
            head, bi, hs = stack.pop()
            if not head.startswith("@") and not any(h.startswith("@keyframes") for h, _, _ in stack):
                body = masked[bi + 1 : i]
                if "{" not in body:
                    decls = [(m.group(1).strip().lower(), m.start(1) + bi + 1, m.group(2)) for m in re.finditer(r"([-\w]+)\s*:([^;]*)(?:;|$)", body)]
                    ats = tuple(h for h, _, _ in stack if h.startswith("@"))
                    rules.append({"start": hs, "end": i + 1, "sel": " ".join(head.split()), "ats": ats, "decls": decls})
            seg = i + 1
        elif ch == ";" and not stack:
            seg = i + 1
    return rules, masked


report = {"dead_rules": [], "dead_parts": [], "confirm": [], "overridden": [], "keyframes_unused": []}
for path in css_files:
    text = open(path, encoding="utf-8").read()
    rules, masked = parse(text)
    name = path.split("/")[-1]
    for r in rules:
        parts = [p.strip() for p in split_selectors(r["sel"])]
        st = [part_state(p) for p in parts]
        line = text.count("\n", 0, r["start"] + len(text[r["start"]:r["end"]]) - len(text[r["start"]:r["end"]].lstrip())) + 1
        if all(s == "dead" for s, _ in st):
            report["dead_rules"].append({"file": name, "line": line, "sel": r["sel"], "ats": r["ats"], "why": sorted({c for _, cs in st for c in cs})})
        elif any(s == "dead" for s, _ in st):
            report["dead_parts"].append({"file": name, "line": line, "sel": r["sel"], "dead": [p for p, (s, _) in zip(parts, st) if s == "dead"]})
        if any(s == "confirm" for s, _ in st) and not all(s == "dead" for s, _ in st):
            report["confirm"].append({"file": name, "line": line, "sel": r["sel"], "classes": sorted({c for s, cs in st if s == "confirm" for c in cs})})
    # 同じセレクタ・同じ @規則：後ろで同じプロパティを指定している前の宣言は効かない（!important の有無が同じ場合だけ）
    last = {}
    for idx, r in enumerate(rules):
        for prop, pos, val in r["decls"]:
            key = (r["sel"], r["ats"], prop)
            last.setdefault(key, []).append((idx, pos, "!important" in val))
    for key, occ in last.items():
        if len(occ) < 2:
            continue
        for k, (idx, pos, imp) in enumerate(occ[:-1]):
            # 同じルールの中の重複は「古いブラウザ向けの予備」の可能性があるので対象外
            later = [o for o in occ[k + 1 :] if o[0] > idx]
            if not later:
                continue
            if any(l_imp or not imp for _, _, l_imp in later) and not (imp and not any(l_imp for _, _, l_imp in later)):
                report["overridden"].append({"file": name, "line": text.count("\n", 0, pos) + 1, "sel": key[0], "ats": key[1], "prop": key[2]})
    # 使われていない @keyframes
    for m in re.finditer(r"@keyframes\s+([\w-]+)", masked):
        kf = m.group(1)
        all_css = "\n".join(open(p, encoding="utf-8").read() for p in css_files)
        uses = len(re.findall(r"(?:animation(?:-name)?\s*:[^;]*\b)" + re.escape(kf) + r"\b", re.sub(r"@keyframes\s+[\w-]+", "", all_css)))
        if uses == 0 and kf not in all_code:
            report["keyframes_unused"].append({"file": name, "line": masked.count("\n", 0, m.start()) + 1, "name": kf})

json.dump(report, open(out_path, "w"), ensure_ascii=False, indent=1)
for k, v in report.items():
    print(k, len(v))


# ---------- 試しに消す（--apply を付けたときだけ。指定したフォルダの CSS を書き換える） ----------
def is_a11y(r):
    """アクセシビリティ上必須のスタイル（決まりにより、判定に関係なく残す）"""
    ats = " ".join(r["ats"])
    return ("prefers-reduced-motion" in ats or "prefers-contrast" in ats
            or "focus-visible" in r["sel"] or "skip-link" in r["sel"])


def apply(path, cats):
    text = open(path, encoding="utf-8").read()
    rules, masked = parse(text)
    rules = [r for r in rules if not is_a11y(r)] if "keep_a11y" in cats else rules
    edits = []  # (開始, 終了, 置き換え文字列)
    for r in rules:
        parts = [p.strip() for p in split_selectors(r["sel"])]
        st = [part_state(p)[0] for p in parts]
        drop = [(s == "dead" and "dead" in cats) or (s == "confirm" and "confirm" in cats) for s in st]
        if all(drop):
            # ルールごと消す（直前のコメントは残す）
            edits.append((r["start"] + (len(text[r["start"]:r["end"]]) - len(text[r["start"]:r["end"]].lstrip())), r["end"], ""))
        elif any(drop):
            head_end = masked.index("{", r["start"])
            keep = [p for p, d in zip(parts, drop) if not d]
            edits.append((r["start"] + (len(text[r["start"]:head_end]) - len(text[r["start"]:head_end].lstrip())), head_end, ",\n".join(keep) + " "))
    if "overridden" in cats:
        last = {}
        for idx, r in enumerate(rules):
            for prop, pos, val in r["decls"]:
                last.setdefault((r["sel"], r["ats"], prop), []).append((idx, pos, val))
        for key, occ in last.items():
            for k, (idx, pos, val) in enumerate(occ[:-1]):
                later = [o for o in occ[k + 1 :] if o[0] > idx]
                imp = "!important" in val
                if later and (not imp or any("!important" in v for _, _, v in later)):
                    end = text.index(";", pos) + 1 if ";" in text[pos : pos + len(val) + 40] else pos + len(key[2]) + 1 + len(val)
                    # 行ごと消す
                    ls = text.rfind("\n", 0, pos) + 1
                    le = text.find("\n", end)
                    if text[ls:pos].strip() == "" and text[end:le].strip() == "":
                        edits.append((ls, le + 1, ""))
                    else:
                        edits.append((pos, end, ""))
    edits.sort()
    out, last_end = [], 0
    for s, e, rep in edits:
        if s < last_end:
            continue  # 消すルールの中の宣言など、重なっているものは飛ばす
        out.append(text[last_end:s])
        out.append(rep)
        last_end = e
    out.append(text[last_end:])
    new = "".join(out)
    # 中身が空になったルール・@media を消す
    for _ in range(3):
        new = re.sub(r"\n[^\n{}]*\{\s*\}", "\n", new)
    open(path, "w", encoding="utf-8").write(new)


if APPLY:
    for p in css_files:
        apply(p, set(APPLY[0]))
    print("applied", APPLY[0], "to", css_files)
