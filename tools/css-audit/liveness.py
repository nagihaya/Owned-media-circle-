# セレクタが「テンプレート・JS が出すクラス」だけでできているかを判定する
import json, re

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



class Live:
    def __init__(self, path):
        d = json.load(open(path))
        self.classes = set(d["classes"])
        self.prefixes = d["prefixes"]

    def cls_ok(self, c):
        return c in self.classes or any(c.startswith(p) for p in self.prefixes)

    def part_live(self, part):
        # :not(...) の中のクラスは無くても当たる（否定なので）
        part = re.sub(r":not\([^)]*\)", "", part)
        part = re.sub(r":is\(([^)]*)\)", lambda m: m.group(1).split(",")[0], part)
        cls = re.findall(r"\.(-?[A-Za-z_][\w-]*)", part)
        return all(self.cls_ok(c) for c in cls)

    def selector_live(self, sel):
        sel = re.sub(r"/\*.*?\*/", "", sel, flags=re.S).strip()
        if sel.startswith(("from", "to")) or re.fullmatch(r"[\d.%,\s]+", sel):
            return True  # @keyframes の中
        return any(self.part_live(p) for p in split_selectors(sel))

    def dead_parts(self, sel):
        return [p.strip() for p in split_selectors(re.sub(r"/\*.*?\*/", "", sel, flags=re.S)) if not self.part_live(p)]
