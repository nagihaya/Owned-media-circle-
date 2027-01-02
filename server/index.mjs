import express from "express";
import cookieParser from "cookie-parser";
import compression from "compression";
import { rateLimit } from "express-rate-limit";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { z } from "zod";
import { migrate } from "../migrations/run.mjs";
import {
  query,
  safeDbMessage,
  settings,
  publicSettings,
  homeData,
  articleList,
  countEvent,
  popularArticles,
  mapArticle,
} from "./db.mjs";
import { admin } from "./admin.mjs";
import {
  currentUser,
  startLogin,
  finishLogin,
  logout,
  csrfGuard,
  csrfToken,
  scheduledAuthorized,
  configuredOrigin,
} from "./auth.mjs";
import {
  INDUSTRIES,
  ACTIVITY_KINDS,
  NEWS_KINDS,
  TYPES,
  contactSchema,
} from "./validation.mjs";
import { createContact, sendPending } from "./mail.mjs";
import { maintenance } from "./maintenance.mjs";
import { formView, FORM_SLOTS } from "./google-forms.mjs";
import { syncRss, enrichPending } from "./rss.mjs";
import { syncWordPress } from "./wp.mjs";
import { policies } from "./policies.mjs";
import { tbizProfile, tbizRules } from "./tbiz.mjs";
import { readImage, MEDIA_PATH } from "./media.mjs";
const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const app = express();
// CSS・JS の URL に付ける版番号。デプロイごとに変わるので、ブラウザやスマホに古いファイルが残っていても新しいものを読み込む
app.locals.assetV =
  String(process.env.RENDER_GIT_COMMIT || "").slice(0, 8) ||
  Date.now().toString(36);
app.disable("x-powered-by");
app.set("view engine", "ejs");
app.set("views", path.join(root, "views"));
app.set("trust proxy", 1);
app.use(compression());
app.use(cookieParser());
app.use(express.json({ limit: "100kb" }));
app.use(express.urlencoded({ extended: false, limit: "16kb" }));
app.use((req, res, next) => {
  res.set("X-Content-Type-Options", "nosniff");
  res.set("Referrer-Policy", "strict-origin-when-cross-origin");
  res.set("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
  next();
});
// 独自ドメインへの転送：TBIZ_PUBLIC_ORIGIN を独自ドメインにしたら、古い URL（○○.onrender.com）へのアクセスを
// 同じパスのまま新しいドメインへ転送する（検索結果・ブックマークの評価を引き継ぐ）。
// /health は Render の稼働確認に使うので転送しない。POST などは 308 で送り先でも同じ方法のまま届くようにする
app.use((req, res, next) => {
  const target = configuredOrigin(process.env.TBIZ_PUBLIC_ORIGIN);
  const host = String(req.hostname || "").toLowerCase();
  if (
    !target ||
    !host.endsWith(".onrender.com") ||
    new URL(target).hostname.endsWith(".onrender.com") ||
    req.path === "/health"
  )
    return next();
  res.set("Cache-Control", "no-store");
  res.redirect(
    ["GET", "HEAD"].includes(req.method) ? 301 : 308,
    target + req.originalUrl,
  );
});
app.get("/health", async (req, res) => {
  try {
    await query("SELECT version FROM schema_migrations WHERE version=1");
    res.json({ ok: true });
  } catch {
    res.status(503).json({ ok: false });
  }
});
// Browser libraries are served from the installed packages (no CDN) at
// versioned URLs, so they can be cached forever.
const vendor = {
  "lenis-1.3.27.min.js": "node_modules/lenis/dist/lenis.min.js",
  "motion-14.7.1.js": "node_modules/motion/dist/motion.js",
  "embla-carousel-8.6.0.umd.js":
    "node_modules/embla-carousel/embla-carousel.umd.js",
};
app.get("/vendor/:file", (req, res, next) => {
  const file = vendor[req.params.file];
  if (!file) return next();
  res.set("Cache-Control", "public, max-age=31536000, immutable");
  res.type("application/javascript");
  res.sendFile(path.join(root, file));
});
app.use(
  express.static(path.join(root, "public"), {
    index: false,
    dotfiles: "deny",
    maxAge: 0,
  }),
);
app.get("/auth/start", startLogin);
app.get("/auth/callback", finishLogin);
app.post("/auth/logout", csrfGuard, logout);
app.get("/api/session", async (req, res) => {
  res.set("Cache-Control", "private, no-store");
  const user = await currentUser(req);
  res.json({
    user: user ? { name: user.name, role: user.role } : null,
    csrf: csrfToken(req, res),
  });
});
app.get("/api/articles", async (req, res) =>
  res.json(await articleList(req.query)),
);
app.use("/api/admin", admin);
// 取材・協賛のお問い合わせ（このサイトのフォーム）。保存してから、担当者への通知と自動返信のメールを送る。
// メールの設定がない・送れなかったときも受付は済んでいる（保存した内容は定期実行と編集画面から送り直す）
const contactLimiter = rateLimit({
  windowMs: 10 * 60000,
  limit: 5,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    error: "短い時間に送信が続いています。時間をおいてからお試しください。",
  },
});
app.post("/api/contact", contactLimiter, csrfGuard, async (req, res) => {
  const v = contactSchema.parse(req.body);
  const r = await createContact(v);
  // メールの送信は待たずに返す（送れなかった分は定期実行で送り直す）
  if (!r.duplicate) sendPending(r.id).catch(() => {});
  res.json({ ok: true, id: r.id });
});
// Called by GitHub Actions (.github/workflows/scheduled.yml) with
// "Authorization: Bearer <TBIZ_CRON_SECRET>".
app.post("/api/scheduled/run", async (req, res) => {
  if (!scheduledAuthorized(req))
    return res.status(401).json({ error: "Scheduled authentication required" });
  const kind = req.body?.kind;
  if (!["rss", "maintenance"].includes(kind))
    return res.status(400).json({ error: "Unknown scheduled kind" });
  const uid = "github-actions:" + kind;
  try {
    const result =
      kind === "rss"
        ? {
            rss: await syncRss(),
            // WordPress の取り込みに失敗しても、RSS の結果は残す
            wordpress: await syncWordPress().catch(() => ({ failed: true })),
            enrichment: await enrichPending(),
          }
        : await maintenance();
    await query(
      "INSERT INTO app_jobs (task_uid,kind,last_run,last_status) VALUES (?,?,UTC_TIMESTAMP(),'success') ON DUPLICATE KEY UPDATE last_run=UTC_TIMESTAMP(),last_status='success'",
      [uid, kind],
    );
    res.json(result);
  } catch {
    await query(
      "INSERT INTO app_jobs (task_uid,kind,last_run,last_status) VALUES (?,?,UTC_TIMESTAMP(),'failed') ON DUPLICATE KEY UPDATE last_run=UTC_TIMESTAMP(),last_status='failed'",
      [uid, kind],
    ).catch(() => {});
    res.status(500).json({ error: "Scheduled operation failed" });
  }
});
app.get("/media/:file", async (req, res) => {
  const m = MEDIA_PATH.exec("/media/" + req.params.file);
  if (!m) return res.status(404).end();
  const img = await readImage(m[1]);
  if (!img) return res.status(404).end();
  res.set("Content-Type", img.mime);
  res.set("Cache-Control", "public, max-age=31536000, immutable");
  res.send(img.bytes);
});
const eventLimiter = rateLimit({
  windowMs: 60000,
  limit: 60,
  standardHeaders: true,
  legacyHeaders: false,
});
app.get("/go/:id", eventLimiter, async (req, res) => {
  const [a] = await query(
    "SELECT note_url,source,wp_id FROM articles WHERE id=? AND visible=1",
    [req.params.id],
  );
  if (!a) return res.status(404).send("記事が見つかりません。");
  // WordPress の記事はこのサイトの記事ページへ（閲覧数は記事ページで数える）
  if (a.source === "wp" && a.wp_id != null)
    return res.redirect(301, `/posts/${a.wp_id}`);
  if (!/bot|crawler|spider/i.test(req.get("user-agent") || ""))
    await countEvent("click", req.params.id);
  res.set("Cache-Control", "no-store");
  res.redirect(302, a.note_url);
});
app.get("/admin", async (req, res) => {
  res.set("Cache-Control", "private, no-store");
  res.set("X-Robots-Tag", "noindex, nofollow");
  const user = await currentUser(req);
  if (!user || !["admin", "editor"].includes(user.role))
    return res.status(user ? 403 : 401).render("login", {
      title: "編集ログイン",
      message: user
        ? "このアカウントには編集権限がありません。管理者へ権限の追加を依頼してください。"
        : "Googleアカウントでログインしてください。",
      csrf: csrfToken(req, res),
    });
  res.render("admin", {
    user,
    csrf: csrfToken(req, res),
    types: TYPES,
    industries: INDUSTRIES,
    activityKinds: ACTIVITY_KINDS,
    newsKinds: NEWS_KINDS,
    formSlots: FORM_SLOTS,
  });
});
// 新歓特設ページを公開するか。false の間は「準備中」を表示し、検索にも載せない
// （編集者・管理者としてログインしていれば、確認のため本来のページを表示する）
const SHINKAN_PUBLIC = false;
// ヘッダーの WELCOME・フッターの「新歓」・記事下の「新歓」・ホームのメンバー募集の帯も、公開するまで出さない
app.locals.shinkanPublic = SHINKAN_PUBLIC;
const names = {
  "/": "ホーム",
  "/media": "T-Biz Journal",
  "/articles": "記事検索",
  "/interviews": "インタビュー",
  "/knowledge": "ビジネス知識",
  "/contact": "取材・協賛",
  "/policy": "各種ポリシー",
  "/recruit": "メンバー募集",
  "/authors": "著者一覧",
  "/shinkan": "新歓特設ページ",
};
// ===== 検索エンジン向けの情報 =====
// 公開URLの起点（本番は TBIZ_PUBLIC_ORIGIN。未設定のときは開いているURLから作る）
const siteOrigin = (req) =>
  configuredOrigin(process.env.TBIZ_PUBLIC_ORIGIN) ||
  `${req.protocol}://${req.get("host")}`;
// ページごとの説明文（検索結果の説明・SNSで共有したときの説明に使う）
const describe = (route, s) => {
  const n = s.siteName;
  return (
    {
      "/": `${(s.org || "").trim().replace(/[^。！？!?]$/, "$&。")}${n}が運営する、企業インタビュー・ビジネス知識・活動記録のメディアです。`,
      "/media": `${n} Journal は、理科大発のビジネスメディア。理系学生のキャリアを考える。東京理科大学ビジネスサークル${n}が運営しています。`,
      "/articles": `${n}の記事を、キーワード・記事の種類・業界から探せます。企業インタビュー、ビジネス知識、活動記録を掲載しています。`,
      "/interviews": `${n}のインタビュー記事の一覧。経営者や社員の方に、仕事やキャリアについて大学生が話を聞きました。`,
      "/knowledge": `${n}のビジネス知識の記事の一覧。大学生がビジネスの基礎を学び、わかりやすくまとめています。`,
      "/contact": `${n}への取材のご依頼・協賛・その他のお問い合わせはこちらから。`,
      "/policy": `${n}のプライバシーポリシー・利用規約などの各種ポリシー。`,
      "/recruit": `${n}のメンバー募集のご案内。`,
      "/authors": `${n}の記事を書いているメンバーの一覧。`,
      "/shinkan": `${n}の新歓特設ページ。説明会の日程や活動の紹介をお知らせします。`,
    }[route] || s.org
  )
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 160);
};
// SNSで共有したときの画像：トップの写真 → ギャラリーの先頭 → ロゴ の順
const shareImage = (s) =>
  s.introImageUrl || s.gallery?.[0]?.url || s.logoUrl || "";
const absolute = (origin, u) =>
  !u ? "" : /^https:\/\//.test(u) ? u : u.startsWith("/") ? origin + u : "";
// 団体の正式な説明。サイト名だけだとトップのタイトルが短すぎて、「理科大」などの言葉で
// 検索したときに About の方が選ばれやすいため、トップのタイトルにも入れる
const ORG_FULL_NAME = "東京理科大学ビジネスサークル";
// T-Biz Journal（/media）の構造化データ：「T-Biz が運営するメディア」という関係を検索エンジンに伝える
const journalJsonLd = (origin, s) => ({
  "@context": "https://schema.org",
  "@type": "Blog",
  name: `${s.siteName} Journal`,
  url: origin + "/media",
  description: describe("/media", s),
  inLanguage: "ja",
  publisher: {
    "@type": "Organization",
    name: s.siteName,
    alternateName: `${ORG_FULL_NAME}${s.siteName}`,
    url: origin + "/",
  },
});
// 団体とサイトの情報（Google が「T-Biz」を正しく理解するための構造化データ）
const orgJsonLd = (origin, s) => {
  const sameAs = [s.instagramUrl, s.xUrl, s.noteUrl].filter((u) =>
    /^https:\/\//.test(u || ""),
  );
  return [
    {
      "@context": "https://schema.org",
      "@type": "Organization",
      name: s.siteName,
      alternateName: `${ORG_FULL_NAME}${s.siteName}`,
      url: origin + "/",
      ...(absolute(origin, s.logoUrl)
        ? { logo: absolute(origin, s.logoUrl) }
        : {}),
      ...(s.org ? { description: s.org } : {}),
      ...(sameAs.length ? { sameAs } : {}),
    },
    {
      "@context": "https://schema.org",
      "@type": "WebSite",
      name: s.siteName,
      url: origin + "/",
      inLanguage: "ja",
    },
  ];
};
app.get("/robots.txt", (req, res) => {
  res.type("text/plain");
  res.set("Cache-Control", "public, max-age=3600");
  res.send(
    [
      "User-agent: *",
      "Disallow: /admin",
      "Disallow: /auth/",
      "Disallow: /api/",
      "Disallow: /go/",
      "",
      `Sitemap: ${siteOrigin(req)}/sitemap.xml`,
      "",
    ].join("\n"),
  );
});
app.get("/sitemap.xml", async (req, res) => {
  const origin = siteOrigin(req);
  const [latest] = await query(
    "SELECT MAX(published_at) AS d FROM articles WHERE visible=1",
  );
  const day = latest?.d ? new Date(latest.d).toISOString().slice(0, 10) : "";
  const esc = (v) =>
    String(v).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  // 著者が0人の間の著者一覧は「準備中」だけのページなので、サイトマップに載せない
  const s = publicSettings(await settings());
  const urls = Object.keys(names)
    .filter((route) => route !== "/shinkan" || SHINKAN_PUBLIC)
    .filter((route) => route !== "/authors" || (s.authors || []).length)
    .map((route) => {
      const listPage = ["/", "/articles", "/interviews", "/knowledge"].includes(
        route,
      );
      return `<url><loc>${esc(origin + route)}</loc>${listPage && day ? `<lastmod>${day}</lastmod>` : ""}</url>`;
    });
  // このサイトで本文を読める記事（WordPress から取り込んだ記事）
  const posts = await query(
    "SELECT wp_id,COALESCE(modified_at,published_at) AS d FROM articles WHERE source='wp' AND visible=1 AND wp_id IS NOT NULL ORDER BY published_at DESC LIMIT 5000",
  );
  for (const p of posts)
    urls.push(
      `<url><loc>${esc(`${origin}/posts/${p.wp_id}`)}</loc><lastmod>${new Date(p.d).toISOString().slice(0, 10)}</lastmod></url>`,
    );
  res.type("application/xml");
  res.set("Cache-Control", "public, max-age=3600");
  res.send(
    `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls.join("")}</urlset>\n`,
  );
});
const formatDate = (d) =>
  new Date(d).toLocaleDateString("ja-JP", {
    timeZone: "Asia/Tokyo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
// 「T-Bizとは？」はホームの下部（#about）に統合した。古いURLは恒久的にホームへ転送し、検索結果からも外す
app.get("/about", (req, res) => res.redirect(301, "/#about"));
for (const [route, title] of Object.entries(names))
  app.get(route, async (req, res) => {
    const data = ["/", "/shinkan", "/media"].includes(route)
      ? await homeData()
      : { settings: publicSettings(await settings()) };
    // オウンドメディアの「キーワードで絞り込む」：記事のある業界・活動の種類と、その記事数
    if (route === "/media") {
      // Journal：新着（ピックアップと重ならないよう多めに）・よく読まれている記事・シリーズ（編集画面の「シリーズ」。記事のあるものだけ）
      const [ind, act, typ, recent, popular, series] = await Promise.all([
        query(
          "SELECT industry AS name,COUNT(*) AS n FROM articles WHERE visible=1 AND article_type='インタビュー' AND industry IS NOT NULL GROUP BY industry",
        ),
        query(
          "SELECT activity_kind AS name,COUNT(*) AS n FROM articles WHERE visible=1 AND article_type='活動記録' AND activity_kind IS NOT NULL GROUP BY activity_kind",
        ),
        query(
          "SELECT article_type AS name,COUNT(*) AS n FROM articles WHERE visible=1 AND article_type IS NOT NULL GROUP BY article_type",
        ),
        articleList({ excludeType: "ニュース" }),
        popularArticles(),
        Promise.all(
          (data.settings.series || []).map(async (x) => {
            const r = await articleList({
              q: x.keyword,
              excludeType: "ニュース",
            });
            return {
              ...x,
              href: "/articles?q=" + encodeURIComponent(x.keyword),
              total: r.total,
              latest: r.items[0] || null,
              items: r.items.slice(0, 3),
            };
          }),
        ),
      ]);
      data.recent = recent.items;
      data.popular = popular;
      data.series = series.filter((x) => x.total > 0);
      const counts = (rows, order) =>
        order
          .map((name) => ({
            name,
            n: Number(rows.find((r) => r.name === name)?.n || 0),
          }))
          .filter((x) => x.n);
      data.tags = {
        // Journal には載せないニュースは除く
        types: counts(
          typ,
          TYPES.filter((t) => t !== "ニュース"),
        ),
        industries: counts(ind, INDUSTRIES),
        activityKinds: counts(act, ACTIVITY_KINDS),
      };
    }
    let listing;
    if (["/articles", "/interviews", "/knowledge"].includes(route))
      listing = await articleList({
        ...req.query,
        category:
          route === "/interviews"
            ? "interviews"
            : route === "/knowledge"
              ? "knowledge"
              : undefined,
      });
    const s = data.settings;
    const origin = siteOrigin(req);
    const canonical = origin + route;
    const seo = {
      description: describe(route, s),
      image: absolute(origin, shareImage(s)),
      // 検索結果・絞り込みの結果ページは、中身が薄い重複ページになるので検索に載せない
      noindex:
        ["/articles", "/interviews", "/knowledge"].includes(route) &&
        ["q", "industry", "activityKind", "sort", "exact", "page"].some(
          (k) => req.query[k],
        ),
      jsonLd:
        route === "/"
          ? orgJsonLd(origin, s)
          : route === "/media"
            ? journalJsonLd(origin, s)
            : null,
    };
    // 中身が空のページ（記事0件の一覧・著者0人の著者一覧）は、Google に「ソフト404」と判定されるので検索に載せない
    if (
      (listing && !listing.total) ||
      (route === "/authors" && !(s.authors || []).length)
    )
      seo.noindex = true;
    // 新歓特設ページが非公開の間は「準備中」（編集者・管理者には本来のページを見せる）
    let shinkanClosed = false;
    if (route === "/shinkan" && !SHINKAN_PUBLIC) {
      const user = await currentUser(req).catch(() => null);
      shinkanClosed = !user || !["admin", "editor"].includes(user.role);
      seo.noindex = true;
    }
    res.set("Cache-Control", "no-store");
    const csrf = csrfToken(req, res);
    // 新歓特設ページは、サイト共通のヘッダー・フッターを使わない独立したデザイン
    res.render(route === "/shinkan" && !shinkanClosed ? "shinkan" : "page", {
      route,
      title:
        route === "/"
          ? `${s.siteName} | ${ORG_FULL_NAME}`
          : route === "/media"
            ? `${s.siteName} Journal｜${ORG_FULL_NAME} ${s.siteName} のメディア`
            : shinkanClosed
              ? `新歓特設ページ（準備中） | ${s.siteName}`
              : title + " | " + s.siteName,
      heading: title,
      data,
      listing,
      settings: s,
      policies,
      tbizProfile,
      tbizRules,
      csrf,
      industries: INDUSTRIES,
      activityKinds: ACTIVITY_KINDS,
      types: TYPES,
      query: req.query,
      canonical,
      seo,
      googleForm: formView(s.googleForms, route, req.query.form),
      formatDate,
    });
    if (
      !/bot|crawler|spider/i.test(req.get("user-agent") || "") &&
      !req.get("purpose") &&
      !req.get("sec-purpose")
    )
      countEvent("page", route).catch(() => {});
  });
// WordPress から取り込んだ記事の本文ページ（このサイトのデザインで表示）
app.get("/posts/:wpId", async (req, res, next) => {
  if (!/^\d{1,15}$/.test(req.params.wpId)) return next();
  const [row] = await query(
    "SELECT * FROM articles WHERE source='wp' AND wp_id=? AND visible=1",
    [req.params.wpId],
  );
  if (!row) return next();
  const a = mapArticle(row);
  const s = publicSettings(await settings());
  // 関連記事：3件。近いものから順に「同じ業界・同じコンテンツ（ビジコンなど）」→「同じ記事タイプ」→「新しい記事」で補う
  const pool = [
    ...(a.type === "インタビュー" && a.industry
      ? (await articleList({ type: a.type, industry: a.industry })).items
      : []),
    ...(a.type === "活動記録" && a.activityKind
      ? (await articleList({ type: a.type, activityKind: a.activityKind }))
          .items
      : []),
    ...(a.type ? (await articleList({ type: a.type })).items : []),
    ...(await articleList({})).items,
  ];
  const related = [];
  for (const x of pool)
    if (
      x.id !== a.id &&
      !related.some((r) => r.id === x.id) &&
      related.length < 3
    )
      related.push(x);
  const origin = siteOrigin(req);
  const canonical = `${origin}/posts/${a.wpId}`;
  const image = absolute(origin, a.imageUrl || shareImage(s));
  const description = (a.lead || describe("/", s))
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 160);
  const seo = {
    description,
    image,
    ogType: "article",
    jsonLd: {
      "@context": "https://schema.org",
      "@type": "BlogPosting",
      headline: a.title,
      description,
      datePublished: a.publishedAt,
      dateModified: row.modified_at
        ? row.modified_at.toISOString()
        : a.publishedAt,
      mainEntityOfPage: canonical,
      inLanguage: "ja",
      ...(image ? { image: [image] } : {}),
      publisher: {
        "@type": "Organization",
        name: s.siteName,
        ...(absolute(origin, s.logoUrl)
          ? {
              logo: {
                "@type": "ImageObject",
                url: absolute(origin, s.logoUrl),
              },
            }
          : {}),
      },
    },
  };
  res.set("Cache-Control", "no-store");
  res.render("post", {
    route: "/posts",
    title: a.title + " | " + s.siteName,
    article: a,
    bodyHtml: row.body_html || "",
    related,
    settings: s,
    csrf: csrfToken(req, res),
    query: {},
    canonical,
    seo,
    formatDate,
  });
  if (
    !/bot|crawler|spider/i.test(req.get("user-agent") || "") &&
    !req.get("purpose") &&
    !req.get("sec-purpose")
  ) {
    // 記事ごとの閲覧数は「記事クリック」の集計に入れる（note 記事のクリック数と同じ表で見られる）
    countEvent("click", a.id).catch(() => {});
    countEvent("page", "/posts").catch(() => {});
  }
});
app.use((req, res) =>
  res
    .status(404)
    .send(
      '<!doctype html><html lang="ja"><meta charset="utf-8"><meta name="robots" content="noindex"><title>ページが見つかりません</title><h1>ページが見つかりません</h1><a href="/">ホームへ戻る</a></html>',
    ),
);
app.use((err, req, res, next) => {
  const validation = err instanceof z.ZodError;
  const status = validation
    ? 400
    : err.status || (err.code === "LIMIT_FILE_SIZE" ? 413 : 500);
  const error = validation
    ? err.issues
        .map((x) => x.message)
        .slice(0, 3)
        .join(" / ")
    : status === 409
      ? "別の編集者が更新しています。再読み込みしてください。"
      : status === 413
        ? "画像は8MB以下にしてください。"
        : "処理を完了できませんでした。しばらく待って再試行してください。";
  console.error("Request error:", req.path, err.code || err.name);
  if (res.headersSent) return next(err);
  if (req.path.startsWith("/api/")) res.status(status).json({ error });
  else
    res
      .status(status)
      .send(
        '<!doctype html><html lang="ja"><meta charset="utf-8"><h1>現在このページを表示できません</h1><a href="/">ホームへ戻る</a></html>',
      );
});
try {
  await migrate();
  const port = Number(process.env.PORT || 3000);
  const host = process.env.TBIZ_BIND_HOST || "0.0.0.0";
  app.listen(port, host, () =>
    console.log(`T-Biz server ready on port ${port}`),
  );
} catch (e) {
  console.error(
    "Startup failed:",
    e.code || e.name,
    e.code === "DATABASE_URL_FORMAT" ? e.message : safeDbMessage(e),
  );
  process.exitCode = 1;
}
