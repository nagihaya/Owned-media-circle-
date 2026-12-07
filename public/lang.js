// 言語の切り替えメニュー：外側を押す・Esc で閉じる。翻訳表示（translate.goog）の中では、
// いまの言語に印を付け、「日本語」で元のサイトへ戻る
(() => {
  const menus = [...document.querySelectorAll("[data-lang-menu]")];
  if (!menus.length) return;
  const onProxy = location.hostname.endsWith(".translate.goog");
  const now = onProxy
    ? new URLSearchParams(location.search).get("_x_tr_tl") || "ja"
    : "ja";
  for (const m of menus) {
    for (const a of m.querySelectorAll("[data-lang]")) {
      if (a.dataset.lang === now) a.setAttribute("aria-current", "true");
      else a.removeAttribute("aria-current");
    }
    const ja = m.querySelector('[data-lang="ja"]');
    if (onProxy && ja) {
      // 元の URL：ホスト名の「-」→「.」、「--」→「-」に戻し、翻訳用の _x_tr_ を外す
      const host = location.hostname
        .replace(/\.translate\.goog$/, "")
        .replace(/--/g, "\u0000")
        .replace(/-/g, ".")
        .replace(/\u0000/g, "-");
      const q = new URLSearchParams(location.search);
      for (const k of [...q.keys()]) if (k.startsWith("_x_tr_")) q.delete(k);
      const qs = q.toString();
      ja.href = `https://${host}${location.pathname}${qs ? "?" + qs : ""}`;
    }
  }
  document.addEventListener("click", (e) => {
    for (const m of menus) if (m.open && !m.contains(e.target)) m.open = false;
  });
  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    for (const m of menus)
      if (m.open) {
        m.open = false;
        m.querySelector("summary").focus();
      }
  });
})();
