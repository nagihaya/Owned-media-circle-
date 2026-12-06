"use strict";
// 新歓ページ：メンバーのカードを押す（マウスは乗せる）と裏返って Q&A を表示（もう一度押すと戻る）
document.addEventListener("click", (e) => {
  const btn = e.target.closest(".skm-flip");
  if (!btn) return;
  // マウスでは「乗せると裏返る」ので、クリックでは切り替えない（指とキーボードは押して切り替え）
  if (e.pointerType === "mouse") return;
  const on = btn.getAttribute("aria-pressed") !== "true";
  btn.setAttribute("aria-pressed", String(on));
  btn.setAttribute("aria-label", on ? "カードを表に戻す" : "カードを裏返してQ&Aを見る");
});
// 新歓ページ：メンバー紹介をタグで絞り込む
{
  const filter = document.querySelector(".skm-filter");
  const cards = [...document.querySelectorAll(".skm-card")];
  if (filter && cards.length) {
    const count = filter.querySelector("[data-count]");
    filter.addEventListener("click", (e) => {
      const chip = e.target.closest(".skm-chip");
      if (!chip) return;
      const tag = chip.dataset.tag;
      for (const c of filter.querySelectorAll(".skm-chip"))
        c.setAttribute("aria-pressed", String(c === chip));
      let shown = 0;
      for (const card of cards) {
        let tags = [];
        try {
          tags = JSON.parse(card.dataset.tags || "[]");
        } catch {}
        const on = !tag || tags.includes(tag);
        card.hidden = !on;
        if (on) {
          shown++;
          card.classList.remove("is-in");
          void card.offsetWidth;
          card.classList.add("is-in");
        }
      }
      count.textContent = String(shown);
    });
  }
}
// 新歓ページのヘッダー：いま画面の上のほうにある欄のメニューに下線
{
  const items = [...document.querySelectorAll("[data-sk-nav]")]
    .map((a) => [a, document.querySelector(a.getAttribute("href"))])
    .filter(([, el]) => el);
  if (items.length) {
    let ticking = false;
    const update = () => {
      ticking = false;
      const line = window.innerHeight * 0.3;
      let current = items[0][0];
      for (const [a, el] of items)
        if (el.getBoundingClientRect().top <= line) current = a;
      for (const [a] of items)
        if (a === current) a.setAttribute("aria-current", "location");
        else a.removeAttribute("aria-current");
    };
    addEventListener(
      "scroll",
      () => {
        if (!ticking) {
          ticking = true;
          requestAnimationFrame(update);
        }
      },
      { passive: true },
    );
    update();
  }
}
// ===== スクロールの動き（動きを減らす設定の端末では何もしない） =====
if (!matchMedia("(prefers-reduced-motion: reduce)").matches) {
  document.documentElement.classList.add("sk-motion");
  // なめらかスクロール（サイトの他のページと同じ設定）
  if (window.Lenis)
    window.skLenis = new window.Lenis({ autoRaf: true, lerp: 0.1, anchors: true });

  // ヒーロー〜代表メッセージ：止まった街並みを、区間を進むにつれて 1.5倍 → 等倍に
  const stage = document.querySelector(".skstage");
  if (stage) {
    let ticking = false;
    const update = () => {
      ticking = false;
      const r = stage.getBoundingClientRect();
      const span = Math.max(1, r.height - innerHeight);
      const p = Math.min(1, Math.max(0, -r.top / span));
      stage.style.setProperty("--stage-p", p.toFixed(4));
    };
    addEventListener(
      "scroll",
      () => {
        if (!ticking) {
          ticking = true;
          requestAnimationFrame(update);
        }
      },
      { passive: true },
    );
    addEventListener("resize", update);
    update();
  }

  // 画面に入ったら現れる欄（見出し・カード・一覧）と、幕が開く写真
  const fades = document.querySelectorAll(
    ".skv-head, .skm-head, .skm-filter, .skmsg-text, .sky-pace, .sky-item, .skn-stat, .skn-ratio, .ska-list > li, .ska-more, .skq-list, .skj-step, .skj-cta",
  );
  const reveals = document.querySelectorAll(".skmsg-photo, .ska-thumb");
  for (const el of fades) el.classList.add("sk-fade");
  for (const el of reveals) el.classList.add("sk-reveal");
  // 数字：画面に入ったら 0 から数え上げる（「30人」の 30 の部分）
  const counts = [...document.querySelectorAll(".skn-num")]
    .map((el) => {
      const node = el.firstChild;
      if (!node || node.nodeType !== 3) return null;
      const to = Number(node.textContent.replace(/,/g, ""));
      return Number.isFinite(to) && to > 0 ? { el, node, to } : null;
    })
    .filter(Boolean);
  const countUp = ({ node, to }) => {
    const start = performance.now();
    const step = (now) => {
      const t = Math.min(1, (now - start) / 1000);
      node.textContent = Math.round(to * t).toLocaleString("ja-JP");
      if (t < 1) requestAnimationFrame(step);
    };
    node.textContent = "0";
    requestAnimationFrame(step);
  };
  const io = new IntersectionObserver(
    (entries) => {
      for (const e of entries) {
        if (!e.isIntersecting) continue;
        e.target.classList.add("is-in");
        const c = counts.find((x) => x.el === e.target);
        if (c) countUp(c);
        io.unobserve(e.target);
      }
    },
    { rootMargin: "0px 0px -5% 0px" },
  );
  for (const el of [...fades, ...reveals, ...counts.map((c) => c.el)]) io.observe(el);
}
