"use strict";
const csrf = () =>
  document.querySelector('meta[name="csrf-token"]')?.content || "";
const escapeHTML = (v) =>
  String(v ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
async function api(url, { method = "GET", body, signal } = {}) {
  const form = body instanceof FormData;
  const r = await fetch(url, {
    method,
    credentials: "same-origin",
    signal,
    headers: {
      ...(form ? {} : { "Content-Type": "application/json" }),
      "X-CSRF-Token": csrf(),
    },
    body: body === undefined ? undefined : form ? body : JSON.stringify(body),
  });
  let data;
  try {
    data = await r.json();
  } catch {
    throw new Error("サーバーの応答を確認できませんでした。");
  }
  if (!r.ok) throw new Error(data.error || "処理に失敗しました。");
  return data;
}
window.Tbiz = { api, escapeHTML };
document.querySelectorAll("[data-login]").forEach((a) =>
  a.addEventListener("click", (e) => {
    e.preventDefault();
    location.assign(
      "/auth/start?origin=" + encodeURIComponent(location.origin),
    );
  }),
);
// なめらかスクロール（Lenis）。公開ページのみ・動きを減らす設定の端末では使わない。
// スマホの指スクロールは標準のまま（Lenis既定）。
if (
  window.Lenis &&
  !matchMedia("(prefers-reduced-motion: reduce)").matches &&
  !document.body.classList.contains("admin-body")
) {
  // ページ内リンクの止まる位置は CSS の scroll-padding-top（固定ヘッダー分）に従う
  window.tbizLenis = new window.Lenis({
    autoRaf: true,
    lerp: 0.1,
    anchors: true,
  });
}
// スマホ：三本線ボタンでメニューを開閉
const menuToggle = document.querySelector(".menu-toggle");
const mainNav = document.getElementById("mainNav");
if (menuToggle && mainNav) {
  const setMenu = (open) => {
    menuToggle.setAttribute("aria-expanded", String(open));
    menuToggle.setAttribute(
      "aria-label",
      open ? "メニューを閉じる" : "メニューを開く",
    );
    mainNav.classList.toggle("is-open", open);
    document.documentElement.classList.toggle("menu-open", open);
  };
  menuToggle.addEventListener("click", () =>
    setMenu(menuToggle.getAttribute("aria-expanded") !== "true"),
  );
  mainNav.addEventListener("click", (e) => {
    if (e.target.closest("a")) setMenu(false);
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && mainNav.classList.contains("is-open")) {
      setMenu(false);
      menuToggle.focus();
    }
  });
  matchMedia("(min-width: 801px)").addEventListener("change", (m) => {
    if (m.matches) setMenu(false);
  });
}
// スマホ：記事カードを触った瞬間にふちを黒くする（マウスのない端末向け）
document.addEventListener(
  "touchstart",
  (e) => {
    const card = e.target.closest?.(".post-card");
    if (!card) return;
    card.classList.add("is-touched");
    setTimeout(() => card.classList.remove("is-touched"), 600);
  },
  { passive: true },
);
const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
const slider = document.querySelector(".hero-slider");
if (slider) {
  const viewport = slider.querySelector(".slider-viewport");
  const count = slider.querySelectorAll(".slide").length;
  if (window.EmblaCarousel && viewport && count > 1) initEmblaSlider(slider);
  else initPeekSlider(slider);
}
// スライドショー（Embla）：指のスワイプ・マウスのドラッグで切り替え。
// 見た目（中央のカード＋左右45px・矢印・一時停止・進行バー・5秒自動送り）は従来どおり。
function initEmblaSlider(slider) {
  const viewport = slider.querySelector(".slider-viewport");
  const slides = [...slider.querySelectorAll(".slide")],
    dots = [...slider.querySelectorAll(".slider-dot")],
    pause = slider.querySelector(".slider-pause");
  // 横並びのレイアウトにしてから Embla を起動する（先に起動すると大きさを測り違える）
  slider.classList.add("is-embla");
  const embla = window.EmblaCarousel(viewport, {
    loop: true,
    align: "center",
    duration: 32,
    skipSnaps: false,
  });
  let timer,
    manualPaused = reduceMotion,
    hovered = false,
    focused = false,
    dragging = false;
  const n = slides.length;
  const go = (i) => embla.scrollTo(i, reduceMotion);
  const mark = () => {
    const index = embla.selectedScrollSnap();
    slides.forEach((s, i) => {
      const d = (i - index + n) % n;
      s.classList.toggle("is-active", i === index);
      s.classList.toggle("is-side", d === 1 || d === n - 1);
      s.setAttribute("aria-hidden", String(i !== index));
      s.querySelectorAll("a").forEach(
        (a) => (a.tabIndex = i === index ? 0 : -1),
      );
    });
    dots.forEach((d, i) => {
      d.classList.remove("is-active");
      d.setAttribute("aria-pressed", String(i === index));
    });
    // 進行バーのアニメーションを最初からやり直すため、付け直す
    void dots[index]?.offsetWidth;
    dots[index]?.classList.add("is-active");
  };
  const stop = () => {
    clearInterval(timer);
    timer = null;
  };
  const update = () => {
    stop();
    if (pause) pause.textContent = manualPaused ? "再生" : "一時停止";
    if (!manualPaused && !hovered && !focused && !dragging && !document.hidden)
      timer = setInterval(() => embla.scrollNext(reduceMotion), 5000);
    slider.classList.toggle("is-playing", Boolean(timer));
  };
  embla.on("select", () => {
    mark();
    update();
  });
  embla.on("pointerDown", () => {
    dragging = true;
    update();
  });
  embla.on("pointerUp", () => {
    dragging = false;
    update();
  });
  slider
    .querySelector(".prev")
    ?.addEventListener("click", () => embla.scrollPrev(reduceMotion));
  slider
    .querySelector(".next")
    ?.addEventListener("click", () => embla.scrollNext(reduceMotion));
  dots.forEach((d, i) => d.addEventListener("click", () => go(i)));
  // 左右の写真を押すとその写真へ移動（ドラッグ直後のクリックは Embla が自動で無効にする）
  slides.forEach((sl, i) =>
    sl.addEventListener("click", (e) => {
      if (i !== embla.selectedScrollSnap()) {
        e.preventDefault();
        go(i);
      }
    }),
  );
  pause?.addEventListener("click", () => {
    manualPaused = !manualPaused;
    update();
  });
  slider.addEventListener("pointerenter", (e) => {
    if (e.pointerType !== "mouse") return;
    hovered = true;
    update();
  });
  slider.addEventListener("pointerleave", (e) => {
    if (e.pointerType !== "mouse") return;
    hovered = false;
    update();
  });
  slider.addEventListener("focusin", () => {
    focused = true;
    update();
  });
  slider.addEventListener("focusout", () =>
    setTimeout(() => {
      focused = slider.contains(document.activeElement);
      update();
    }, 0),
  );
  slider.addEventListener("keydown", (e) => {
    if (e.key === "ArrowLeft") embla.scrollPrev(reduceMotion);
    if (e.key === "ArrowRight") embla.scrollNext(reduceMotion);
  });
  document.addEventListener("visibilitychange", update);
  mark();
  update();
}
function initPeekSlider(slider) {
  const slides = [...slider.querySelectorAll(".slide")],
    dots = [...slider.querySelectorAll(".slider-dot")],
    pause = slider.querySelector(".slider-pause");
  let index = 0,
    timer,
    manualPaused = matchMedia("(prefers-reduced-motion: reduce)").matches,
    hovered = false,
    focused = false;
  const stop = () => {
    clearInterval(timer);
    timer = null;
  };
  // 中央の写真からの距離（-1=左隣、0=中央、1=右隣）。端はぐるっと回る
  const offsetOf = (i) => {
    const n = slides.length;
    let d = (((i - index) % n) + n) % n;
    if (d > n / 2) d -= n;
    if (n === 2 && d === -1) d = 1;
    return d;
  };
  const show = (n) => {
    index = (n + slides.length) % slides.length;
    slides.forEach((s, i) => {
      const offset = offsetOf(i);
      const prev = Number(s.style.getPropertyValue("--offset") || offset);
      // 左端から右端へ回り込む写真は、中央を横切らないようアニメーションなしで移動
      if (Math.abs(offset - prev) > 1) {
        s.classList.add("no-anim");
        s.style.setProperty("--offset", offset);
        void s.offsetWidth;
        s.classList.remove("no-anim");
      } else s.style.setProperty("--offset", offset);
      s.classList.toggle("is-active", i === index);
      s.classList.toggle("is-side", Math.abs(offset) === 1);
      s.setAttribute("aria-hidden", String(i !== index));
      s.querySelectorAll("a").forEach(
        (a) => (a.tabIndex = i === index ? 0 : -1),
      );
    });
    dots.forEach((d, i) => {
      d.classList.remove("is-active");
      d.setAttribute("aria-pressed", String(i === index));
    });
    // 進行バーのアニメーションを最初からやり直すため、付け直す
    void dots[index]?.offsetWidth;
    dots[index]?.classList.add("is-active");
  };
  const update = () => {
    stop();
    if (pause) pause.textContent = manualPaused ? "再生" : "一時停止";
    if (
      slides.length > 1 &&
      !manualPaused &&
      !hovered &&
      !focused &&
      !document.hidden
    )
      timer = setInterval(() => show(index + 1), 5000);
    slider.classList.toggle("is-playing", Boolean(timer));
  };
  slider.querySelector(".prev")?.addEventListener("click", () => {
    show(index - 1);
    update();
  });
  slider.querySelector(".next")?.addEventListener("click", () => {
    show(index + 1);
    update();
  });
  dots.forEach((d, i) =>
    d.addEventListener("click", () => {
      show(i);
      update();
    }),
  );
  // 左右に見えている写真を押すと、その写真へ移動（リンクは開かない）
  slides.forEach((sl, i) =>
    sl.addEventListener("click", (e) => {
      if (i === index) return;
      e.preventDefault();
      show(i);
      update();
    }),
  );
  slider.classList.add("is-peek");
  pause?.addEventListener("click", () => {
    manualPaused = !manualPaused;
    update();
  });
  slider.addEventListener("pointerenter", () => {
    hovered = true;
    update();
  });
  slider.addEventListener("pointerleave", () => {
    hovered = false;
    update();
  });
  slider.addEventListener("focusin", () => {
    focused = true;
    update();
  });
  slider.addEventListener("focusout", () =>
    setTimeout(() => {
      focused = slider.contains(document.activeElement);
      update();
    }, 0),
  );
  document.addEventListener("visibilitychange", update);
  if (slides.length) show(0);
  update();
}

// スクロールで見出しやカードがふわっと出る（Motion）。最初から画面内にあるものは動かさない。
if (
  window.Motion &&
  !reduceMotion &&
  !document.body.classList.contains("admin-body")
) {
  const { animate, inView } = window.Motion;
  const targets = document.querySelectorAll(
    "main .section-title, main .page-intro h1, .post-card",
  );
  targets.forEach((el) => {
    if (el.getBoundingClientRect().top < innerHeight * 0.9) return;
    const siblings = el.parentElement ? [...el.parentElement.children] : [];
    const delay = el.matches(".post-card")
      ? (siblings.indexOf(el) % 3) * 0.08
      : 0;
    el.style.opacity = "0";
    el.style.transform = "translateY(18px)";
    const stopWatching = inView(
      el,
      () => {
        stopWatching?.();
        animate(
          el,
          { opacity: 1, transform: "translateY(0px)" },
          { duration: 0.6, delay, ease: [0.22, 1, 0.36, 1] },
        ).then(() => {
          el.style.removeProperty("transform");
          el.style.removeProperty("opacity");
        });
      },
      { amount: 0.15 },
    );
  });
}
const search = document.querySelector(".search-form");
// 業界はインタビュー、コンテンツは活動記録のときだけ表示・送信する
const chipOf = (a) =>
  a.type === "インタビュー"
    ? a.industry
    : a.type === "活動記録"
      ? a.activityKind
      : null;
function syncTypeFields(form) {
  const type = form.querySelector("[name=type]")?.value || "";
  form.dataset.type = type;
  for (const label of form.querySelectorAll("[data-for-type]")) {
    const on = label.dataset.forType === type;
    label.hidden = !on;
    const select = label.querySelector("select");
    if (select) select.disabled = !on;
  }
}
if (search) {
  search
    .querySelector("[name=type]")
    ?.addEventListener("change", () => syncTypeFields(search));
  let timer, controller;
  const grid = document.querySelector("#searchGrid"),
    count = document.querySelector("#resultCount");
  const run = async () => {
    controller?.abort();
    controller = new AbortController();
    const params = new URLSearchParams(new FormData(search));
    if (search.dataset.category)
      params.set("category", search.dataset.category);
    count.textContent = "検索中…";
    try {
      const result = await api("/api/articles?" + params, {
        signal: controller.signal,
      });
      count.textContent = result.total + "件の記事";
      grid.innerHTML = result.items.length
        ? result.items
            .map(
              (a) =>
                `<article class="card post-card"><a class="post-card-link" href="${escapeHTML(a.href || "/go/" + a.id)}"${a.external === false ? "" : ' target="_blank" rel="noopener noreferrer"'}><div class="thumb">${a.imageUrl ? `<img src="${escapeHTML(a.imageUrl)}" alt="" loading="lazy" width="640" height="360">` : ""}</div><div class="card-body">${
                  chipOf(a)
                    ? `<div class="card-chips"><span class="chip chip-industry">${escapeHTML(chipOf(a))}</span></div>`
                    : ""
                }<h3>${escapeHTML(a.title)}</h3>${a.lead ? `<p class="card-lead">${escapeHTML(a.lead)}</p>` : ""}<div class="card-foot"><span class="card-meta">${a.type ? `<span class="card-type">${escapeHTML(a.type)}</span>` : ""}</span><span class="card-arrow" aria-hidden="true">→</span></div></div>${a.external === false ? "" : '<span class="sr-only">（noteで読む・新しいタブで開く）</span>'}</a></article>`,
            )
            .join("")
        : '<div class="panel empty-state">条件に一致する記事がありません。</div>';
      params.delete("category");
      history.replaceState(null, "", location.pathname + "?" + params);
      const pagination = document.querySelector(".pagination");
      pagination.innerHTML =
        (result.page > 1
          ? `<a href="?${escapeHTML(new URLSearchParams({ ...Object.fromEntries(params), page: result.page - 1 }))}">前のページ</a>`
          : "") +
        `<span>${result.page} / ${result.pages}</span>` +
        (result.page < result.pages
          ? `<a href="?${escapeHTML(new URLSearchParams({ ...Object.fromEntries(params), page: result.page + 1 }))}">次のページ</a>`
          : "");
    } catch (e) {
      if (e.name !== "AbortError") count.textContent = e.message;
    }
  };
  search.addEventListener("submit", (e) => {
    e.preventDefault();
    clearTimeout(timer);
    run();
  });
  search.addEventListener("input", () => {
    clearTimeout(timer);
    timer = setTimeout(run, 350);
  });
}
// 記事カードの上で、マウスカーソルを黒い丸＋矢印に変える。
// マウスで操作するパソコンだけ（スマホ・タッチ・動きを減らす設定では何もしない）。
if (
  matchMedia("(hover: hover) and (pointer: fine)").matches &&
  !matchMedia("(prefers-reduced-motion: reduce)").matches
) {
  // 丸いカーソルを出す場所：記事カード、リンク付きのスライド、Join Our Circle
  const CURSOR_TARGETS =
    ".post-card:not(.post-card-placeholder), .join-band[data-href]";
  const dot = document.createElement("div");
  dot.className = "cursor-follow";
  dot.setAttribute("aria-hidden", "true");
  dot.innerHTML =
    '<div class="cursor-follow-dot"><svg viewBox="0 0 24 24"><path d="M5 12h14M13 6l6 6-6 6"/></svg></div>';
  document.body.append(dot);
  document.documentElement.classList.add("has-cursor-follow");
  let tx = -200,
    ty = -200,
    x = tx,
    y = ty,
    frame = 0;
  const step = () => {
    // 少し遅れてなめらかについてくる
    x += (tx - x) * 0.22;
    y += (ty - y) * 0.22;
    dot.style.setProperty("--x", x.toFixed(1) + "px");
    dot.style.setProperty("--y", y.toFixed(1) + "px");
    frame =
      Math.abs(tx - x) + Math.abs(ty - y) > 0.3
        ? requestAnimationFrame(step)
        : 0;
  };
  document.addEventListener(
    "pointermove",
    (e) => {
      if (e.pointerType !== "mouse") return;
      tx = e.clientX;
      ty = e.clientY;
      if (!dot.classList.contains("is-on")) {
        x = tx;
        y = ty;
      }
      dot.classList.toggle(
        "is-on",
        Boolean(e.target.closest?.(CURSOR_TARGETS)),
      );
      // 暗い背景（Join Our Circle）の上では白い丸にする
      dot.classList.toggle("is-light", Boolean(e.target.closest?.(".join-band")));
      if (!frame) frame = requestAnimationFrame(step);
    },
    { passive: true },
  );
  document.addEventListener("pointerleave", () =>
    dot.classList.remove("is-on"),
  );
  addEventListener("blur", () => dot.classList.remove("is-on"));
}
// Join Our Circle：欄のどこを押しても see more と同じページへ（キーボードは see more のリンクで操作）
document.querySelector(".join-band[data-href]")?.addEventListener("click", (e) => {
  if (e.target.closest("a")) return;
  const band = e.currentTarget;
  const href = band.dataset.href;
  // サイトの外と新歓特設ページは別タブで開く
  if (/^https:/.test(href) || href === "/shinkan") window.open(href, "_blank", "noopener");
  else location.assign(href);
});
// 少しスクロールしたら html に is-scrolled を付ける（ヘッダーのロゴを隠し、メニューだけ残す）
{
  const mark = () =>
    document.documentElement.classList.toggle("is-scrolled", scrollY > 24);
  mark();
  addEventListener("scroll", mark, { passive: true });
}
// ヘッダーのメニュー（パソコン）：マウスを乗せる・キーボードで選ぶ・Menu を押すと開く。×・外側・Esc・マウスが離れると閉じる
// 開閉は is-open だけで決める（CSS の :hover で開くと、×を押してもマウスが乗ったままで閉じないため）
{
  const pills = document.querySelector(".nav-pills");
  const toggle = pills?.querySelector(".nav-pills-toggle");
  if (pills && toggle) {
    const hoverable = matchMedia("(min-width: 960px) and (hover: hover)");
    let held = false; // ×で閉じた直後は、マウスがヘッダーの外へ出るまで乗せても開かない
    const set = (open) => {
      pills.classList.toggle("is-open", open);
      toggle.setAttribute("aria-expanded", String(open));
      toggle.setAttribute("aria-label", open ? "メニューを閉じる" : "メニューを開く");
    };
    toggle.addEventListener("click", (e) => {
      e.stopPropagation();
      const open = !pills.classList.contains("is-open");
      set(open);
      held = !open;
    });
    pills.addEventListener("pointerenter", (e) => {
      if (e.pointerType === "mouse" && hoverable.matches && !held) set(true);
    });
    // マウスが離れたら閉じる（指で開いたときは、外側を押すまで開いたまま）
    pills.addEventListener("pointerleave", (e) => {
      if (e.pointerType === "mouse") set(false);
    });
    // ×で閉じたあとは、マウスがヘッダーの外へ出るまで、乗せても開かない（閉じるとメニューが縮み、すぐ下に戻ってしまうため）
    (pills.closest("header") || pills).addEventListener("pointerleave", (e) => {
      if (e.pointerType === "mouse") held = false;
    });
    // キーボードで中のリンクに移ったら開き、外へ出たら閉じる
    pills.addEventListener("focusin", (e) => {
      if (e.target !== toggle && e.target.matches(":focus-visible")) set(true);
    });
    pills.addEventListener("focusout", (e) => {
      if (!pills.contains(e.relatedTarget) && !pills.matches(":hover")) set(false);
    });
    document.addEventListener("click", (e) => {
      if (!pills.contains(e.target)) set(false);
    });
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && pills.classList.contains("is-open")) {
        set(false);
        held = pills.matches(":hover");
        toggle.focus();
      }
    });
  }
}

// トップのヒーロー：写真を6秒ごとに切り替える（動きを減らす設定・1枚だけのときは切り替えない）
{
  const photos = [...document.querySelectorAll(".hx-photo")];
  if (photos.length > 1 && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
    let i = 0;
    setInterval(() => {
      if (document.hidden) return;
      photos[i].classList.remove("is-on");
      i = (i + 1) % photos.length;
      photos[i].classList.add("is-on");
    }, 6000);
  }
}


// ページの先頭へ戻るボタン：少しスクロールすると右下に出る。まわりの線はページをどこまで読んだか
{
  const btn = document.querySelector(".to-top");
  if (btn) {
    const ring = btn.querySelector(".to-top-ring circle");
    btn.hidden = false;
    let ticking = false;
    const update = () => {
      ticking = false;
      const max = document.documentElement.scrollHeight - innerHeight;
      const y = scrollY;
      const p = max > 0 ? Math.min(1, Math.max(0, y / max)) : 0;
      ring.style.strokeDashoffset = String(100 - p * 100);
      btn.classList.toggle("is-shown", y > Math.min(480, innerHeight * 0.6));
    };
    addEventListener("scroll", () => {
      if (!ticking) {
        ticking = true;
        requestAnimationFrame(update);
      }
    }, { passive: true });
    addEventListener("resize", update);
    update();
    btn.addEventListener("click", (e) => {
      const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
      if (window.tbizLenis) window.tbizLenis.scrollTo(0, { duration: 1 });
      else scrollTo({ top: 0, behavior: still ? "auto" : "smooth" });
      // キーボードで押したとき（e.detail が 0）だけ、先頭のリンクへ移す
      if (e.detail === 0) document.querySelector(".skip-link, header a")?.focus({ preventScroll: true });
    });
  }
}

// 注目の記事のスライドショー：下の丸（記事の数だけ）・6秒ごとの自動切り替え。
// 指のスワイプやトラックパッドの横スクロールでも動く（横スクロール＋1枚ずつ止まる）。
// 自動の切り替えは、丸を押す・スワイプする・キーボードで動かすなど自分で操作したら止める（止める手段の代わり）。
// マウスを乗せている間・キーボードで中を選んでいる間・動きを減らす設定の端末でも自動で切り替えない。
// 左右の矢印（オウンドメディアのページ）でも1枚ずつ動かす。ページに複数あってもそれぞれ動く
for (const root of document.querySelectorAll(".fs")) {
  const viewport = root?.querySelector(".fs-viewport");
  const slides = root ? [...root.querySelectorAll(".fs-slide")] : [];
  if (viewport && slides.length) {
    const dots = [...root.querySelectorAll(".fs-dot")];
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    let index = 0;
    let stopped = still;
    let hold = false;
    let timer = 0;
    let auto = false; // 自動の切り替えでスクロールしている間は true
    // 記事の真ん中と、枠の真ん中との差（大きさを変えていても、見えている位置で比べる）
    const offset = (s) => {
      const v = viewport.getBoundingClientRect();
      const r = s.getBoundingClientRect();
      return r.left + r.width / 2 - (v.left + v.width / 2);
    };
    const current = () => {
      let best = 0;
      slides.forEach((s, i) => {
        if (Math.abs(offset(s)) < Math.abs(offset(slides[best]))) best = i;
      });
      return best;
    };
    const mark = (i) => {
      index = i;
      dots.forEach((d, k) => (k === i ? d.setAttribute("aria-current", "true") : d.removeAttribute("aria-current")));
      slides.forEach((s, k) => s.classList.toggle("is-current", k === i));
    };
    const go = (i) => {
      const n = (i + slides.length) % slides.length;
      viewport.scrollTo({ left: viewport.scrollLeft + offset(slides[n]), behavior: still ? "auto" : "smooth" });
      mark(n);
    };
    const schedule = () => {
      clearTimeout(timer);
      if (!stopped && !hold && !document.hidden && slides.length > 1)
        timer = setTimeout(() => {
          auto = true;
          go(index + 1);
        }, 6000);
    };
    const stop = () => {
      stopped = true;
      clearTimeout(timer);
    };
    let scrollEnd = 0;
    viewport.addEventListener("scroll", () => {
      clearTimeout(scrollEnd);
      scrollEnd = setTimeout(() => {
        if (!auto) stop(); // 自分でスワイプ・横スクロールした
        auto = false;
        mark(current());
        schedule();
      }, 120);
    }, { passive: true });
    root.addEventListener("click", (e) => {
      const step = e.target.closest("[data-fs-step]");
      const b = e.target.closest("[data-fs-go]");
      if (!b && !step) return;
      stop();
      auto = true; // 丸・矢印で動かしたスクロールは、ここで止めているので数えない
      go(step ? index + Number(step.dataset.fsStep) : Number(b.dataset.fsGo));
    });
    root.addEventListener("pointerenter", (e) => {
      if (e.pointerType === "mouse") { hold = true; schedule(); }
    });
    root.addEventListener("pointerleave", (e) => {
      if (e.pointerType === "mouse") { hold = false; schedule(); }
    });
    root.addEventListener("focusin", () => { hold = true; schedule(); });
    root.addEventListener("focusout", (e) => {
      if (!root.contains(e.relatedTarget)) { hold = false; schedule(); }
    });
    viewport.addEventListener("keydown", (e) => {
      if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
        e.preventDefault();
        stop();
        auto = true;
        go(index + (e.key === "ArrowRight" ? 1 : -1));
      }
    });
    document.addEventListener("visibilitychange", schedule);
    schedule();
  }
}

// 「T-Bizとは？」の目次：いま画面の上のほうにある欄の項目に印を付ける
{
  const links = [...document.querySelectorAll(".about-toc-list a")];
  const items = links
    .map((a) => [a, document.getElementById(a.hash.slice(1))])
    .filter(([, el]) => el);
  if (items.length) {
    let ticking = false;
    const update = () => {
      ticking = false;
      const line = window.innerHeight * 0.35;
      let current = items[0][0];
      for (const [a, el] of items)
        if (el.getBoundingClientRect().top <= line) current = a;
      // いちばん下までスクロールしたら最後の項目
      if (window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 2)
        current = items[items.length - 1][0];
      for (const [a] of items)
        if (a === current) a.setAttribute("aria-current", "location");
        else a.removeAttribute("aria-current");
    };
    const onScroll = () => {
      if (!ticking) {
        ticking = true;
        requestAnimationFrame(update);
      }
    };
    addEventListener("scroll", onScroll, { passive: true });
    addEventListener("resize", onScroll);
    update();
  }
}

// 取材・協賛のお問い合わせフォーム：このサイトに送って保存し、担当者と送り主にメールを送る。
// 送り直しても二重に受け付けないよう、開いたときに決めた受付用の番号（requestId）を毎回付ける
{
  const form = document.getElementById("contactForm");
  if (form) {
    const status = document.getElementById("contactStatus");
    const done = document.getElementById("contactDone");
    const requestId =
      crypto.randomUUID?.() ||
      "10000000-1000-4000-8000-100000000000".replace(/[018]/g, (c) =>
        (c ^ (crypto.getRandomValues(new Uint8Array(1))[0] & (15 >> (c / 4)))).toString(16),
      );
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      status.textContent = "";
      status.classList.remove("is-error");
      // 入力漏れは、最初の欄に移って知らせる
      const bad = [...form.elements].find((el) => el.willValidate && !el.checkValidity());
      if (bad) {
        status.textContent = "入力されていない、または形式が正しくない項目があります。";
        status.classList.add("is-error");
        bad.focus();
        bad.reportValidity?.();
        return;
      }
      const v = new FormData(form);
      const button = form.querySelector('button[type="submit"]');
      button.disabled = true;
      button.setAttribute("aria-busy", "true");
      try {
        await api("/api/contact", {
          method: "POST",
          body: {
            kind: v.get("kind"),
            company: v.get("company"),
            name: v.get("name"),
            email: v.get("email"),
            phone: v.get("phone"),
            message: v.get("message"),
            consent: form.elements.consent.checked,
            website: v.get("website") || "",
            requestId,
          },
        });
        form.hidden = true;
        done.hidden = false;
        done.focus();
      } catch (err) {
        status.textContent = err.message;
        status.classList.add("is-error");
      } finally {
        button.disabled = false;
        button.removeAttribute("aria-busy");
      }
    });
  }
}
