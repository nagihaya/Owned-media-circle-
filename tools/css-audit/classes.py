# テンプレート（views/*.ejs）と JS（public/*.js）が実際に出す・付け外しするクラスの一覧を作る。
# EJS で動的に作るクラス（例: skm-bg<%= i %>）は「接頭辞＊」として扱う。
import glob, json, re, sys

classes, prefixes = set(), set()


def add_tokens(text):
    for tok in text.split():
        if "<%" in tok or "${" in tok:
            pre = re.split(r"<%|\$\{", tok)[0]
            if re.fullmatch(r"[A-Za-z][\w-]*", pre or ""):
                prefixes.add(pre)
            continue
        if re.fullmatch(r"-?[A-Za-z_][\w-]*", tok):
            classes.add(tok)


for f in glob.glob("views/*.ejs"):
    t = open(f, encoding="utf-8").read()
    for m in re.finditer(r'class="([^"]*)"', t):
        v = m.group(1)
        # <%= 条件 ? 'a' : 'b' %> の中の文字列リテラルもクラスとして拾う
        for lit in re.findall(r"'([\w -]+)'", v):
            add_tokens(lit)
        add_tokens(re.sub(r"<%[^%]*%>", lambda x: x.group(0).replace(" ", ""), v))
for f in glob.glob("public/*.js"):
    t = open(f, encoding="utf-8").read()
    for m in re.finditer(r"classList\.(?:add|remove|toggle|replace)\(([^)]*)\)", t):
        for lit in re.findall(r"[\"'`]([\w -]+)[\"'`]", m.group(1)):
            add_tokens(lit)
    for m in re.finditer(r"className\s*[=+]+\s*[\"'`]([^\"'`]*)", t):
        add_tokens(re.sub(r"\$\{[^}]*\}", "", m.group(1)))
    for m in re.finditer(r'class=\\?"([^"\\]*)', t):
        v = m.group(1)
        for lit in re.findall(r"[\"']([\w -]+)[\"']", v):
            add_tokens(lit)
        add_tokens(v)
    for m in re.finditer(r"className\s*=\s*`([^`]*)`", t):
        add_tokens(re.sub(r"\$\{[^}]*\}", " ", m.group(1)))
# ライブラリ（Lenis）が html に付けるクラス
classes |= {"lenis", "lenis-smooth", "lenis-stopped", "lenis-scrolling", "js", "menu-open"}
json.dump({"classes": sorted(classes), "prefixes": sorted(prefixes)}, open(sys.argv[1], "w"), ensure_ascii=False, indent=0)
print(len(classes), "classes,", len(prefixes), "prefixes:", " ".join(sorted(prefixes)))
