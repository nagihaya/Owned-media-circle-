import mysql from "mysql2/promise";
import { cleanForms } from "./google-forms.mjs";
import { LEGACY_TYPES } from "./validation.mjs";
let pool;
function configError(hint) {
  const e = new Error("DATABASE_URL: " + hint);
  e.code = "DATABASE_URL_FORMAT";
  return e;
}
const decode = (v) => {
  try {
    return decodeURIComponent(v);
  } catch {
    return v;
  }
};
// Reads mysql://user:password@host:port/database without a strict URL parser,
// so passwords containing symbols such as / ? # @ work without escaping.
// Error messages never include the value itself.
export function parseDatabaseUrl(raw) {
  const v = String(raw || "")
    .trim()
    .replace(/^(['"])(.*)\1$/, "$2")
    .trim();
  if (!v) throw configError("未設定です");
  const m = /^mysql:\/\/(.*)$/i.exec(v);
  if (!m) throw configError("mysql:// で始まっていません");
  const rest = m[1];
  const at = rest.lastIndexOf("@");
  if (at < 0) throw configError("ユーザー名とパスワードの後の @ がありません");
  const cred = rest.slice(0, at),
    target = rest.slice(at + 1);
  const colon = cred.indexOf(":");
  if (colon < 1)
    throw configError("ユーザー名:パスワード の形になっていません");
  const slash = target.indexOf("/");
  if (slash < 0) throw configError("末尾に /データベース名 がありません");
  const hostPort = target.slice(0, slash);
  const dbName = target.slice(slash + 1).split("?")[0];
  const hp = /^([A-Za-z0-9.-]+|\[[0-9a-fA-F:]+\])(?::(\d{1,5}))?$/.exec(
    hostPort,
  );
  if (!hp) throw configError("ホスト名またはポートの形式が正しくありません");
  if (!dbName) throw configError("データベース名が空です");
  return {
    host: hp[1],
    port: Number(hp[2] || 3306),
    user: decode(cred.slice(0, colon)),
    password: decode(cred.slice(colon + 1)),
    database: decode(dbName),
  };
}
// DB server messages help diagnose setup problems. Quoted parts (user names,
// hosts) are masked so the log never shows account details.
export function safeDbMessage(e) {
  if (typeof e?.sqlMessage !== "string") return "";
  return e.sqlMessage.replace(/(['"`])[^'"`]*\1/g, "'***'").slice(0, 300);
}
export function database() {
  if (pool) return pool;
  const u = parseDatabaseUrl(process.env.DATABASE_URL);
  // TLS with certificate verification is always required, except for a
  // database on this same machine (local development only).
  const local = ["127.0.0.1", "localhost", "[::1]"].includes(u.host);
  pool = mysql.createPool({
    host: u.host,
    port: u.port,
    user: u.user,
    password: u.password,
    database: u.database,
    ssl: local
      ? undefined
      : { rejectUnauthorized: true, minVersion: "TLSv1.2" },
    connectionLimit: 5,
    timezone: "Z",
    charset: "utf8mb4",
    dateStrings: false,
    connectTimeout: 10000,
  });
  return pool;
}
export async function query(sql, args = []) {
  const [rows] = await database().execute(sql, args);
  return rows;
}
export async function close() {
  if (pool) {
    await pool.end();
    pool = null;
  }
}
export function parseJson(v) {
  return typeof v === "string" ? JSON.parse(v) : v;
}
export async function settings() {
  const rows = await query(
    "SELECT data, revision, rss_url AS rssUrl, wp_site AS wpSite FROM site_settings WHERE id=1",
  );
  if (!rows[0]) throw new Error("Migration required");
  return {
    ...parseJson(rows[0].data),
    googleForms: cleanForms(parseJson(rows[0].data).googleForms),
    // About Us の活動：未保存なら初期値（編集画面でも同じ内容を最初から編集できるように）
    projects: cleanProjects(parseJson(rows[0].data).projects),
    series: cleanSeries(parseJson(rows[0].data).series),
    revision: rows[0].revision,
    rssUrl: rows[0].rssUrl,
    wpSite: rows[0].wpSite || "",
  };
}
// ギャラリーは保存済みの画像パス（/media/<uuid>.webp）だけを通す
const GALLERY_PATH = /^\/media\/[0-9a-f-]{36}\.webp$/;
export function cleanGallery(list) {
  return (Array.isArray(list) ? list : [])
    .filter((p) => p && typeof p.url === "string" && GALLERY_PATH.test(p.url))
    .slice(0, 12)
    .map((p) => ({ url: p.url, alt: String(p.alt || "").slice(0, 80) }));
}
// About Us の活動（アイコン付きのカード）：アイコン・名前・説明・リンク（https か / から始まるサイト内のページ）・写真
export const PROJECT_LINK = /^(https:\/\/[^\s"'<>]+|\/(?!\/)[^\s"'<>]*)$/;
export const PROJECT_ICONS = ["contest", "popup", "study", "media"];
// 編集画面で一度も保存していないときの初期値（説明は運営規約・サイト内の既存の文言から）
export const DEFAULT_PROJECTS = [
  {
    icon: "contest",
    name: "ビジネスコンテスト",
    text: "企画立案、プレゼンテーション作成、ピッチ練習を重ね、ビジネスコンテストに挑戦しています。",
    linkUrl: "",
  },
  {
    icon: "popup",
    name: "ポップアップ",
    text: "学園祭などでポップアップ出店を企画・運営し、実際に商品を販売しています。",
    linkUrl: "",
  },
  {
    icon: "study",
    name: "勉強会",
    text: "起業・経営に関する勉強会やワークショップを開催しています。",
    linkUrl: "",
  },
  {
    icon: "media",
    name: "メディア",
    text: "企業の経営者・社員の方へのインタビューや、活動の報告を発信しています。",
    linkUrl: "/media",
  },
];
// Journal のシリーズ（例：業界研究）：WordPress でそのタグ（またはカテゴリー）を付けた記事をまとめて、Journal に出す。
// 編集画面で一度も保存していないときの初期値（WordPress のカテゴリー「業界分析」「豆知識」）
export const DEFAULT_SERIES = [
  {
    name: "業界研究",
    tag: "業界分析",
    text: "業界のしくみと職種を、大学生向けに1業界ずつ解説しています。",
  },
  {
    name: "豆知識",
    tag: "豆知識",
    text: "ビジネスの用語やフレームワークを、短く解説しています。",
  },
];
export function cleanSeries(list) {
  if (list === undefined) return DEFAULT_SERIES.map((x) => ({ ...x }));
  return (Array.isArray(list) ? list : [])
    .filter((x) => x && typeof x === "object")
    .map((x) => ({
      name: String(x.name || "")
        .trim()
        .slice(0, 30),
      // 前の形（キーワード）で保存したもの：初期値に同じ名前のシリーズがあればそのタグ（例：業界研究 → 業界分析）、なければその言葉をタグとして使う
      tag: String(
        x.tag ||
          (x.keyword &&
            DEFAULT_SERIES.find((d) => d.name === String(x.name || "").trim())
              ?.tag) ||
          x.keyword ||
          "",
      )
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, 60),
      text: String(x.text || "")
        .trim()
        .slice(0, 100),
    }))
    .filter((x) => x.name && x.tag)
    .slice(0, 8);
}
// アイコン未設定（旧「プロジェクト」で登録したもの）は、名前から選ぶ
function guessIcon(name) {
  const n = String(name || "");
  if (/コンテスト|ビジコン|コンペ|ピッチ/i.test(n)) return "contest";
  if (/ポップアップ|出店|販売|ショップ/i.test(n)) return "popup";
  if (/メディア|Journal|インタビュー|記事|発信/i.test(n)) return "media";
  return "study";
}
export function cleanProjects(list) {
  if (list === undefined) return DEFAULT_PROJECTS.map((p) => ({ ...p }));
  return (Array.isArray(list) ? list : [])
    .filter((p) => p && typeof p === "object" && String(p.name || "").trim())
    .slice(0, 8)
    .map((p) => ({
      icon: PROJECT_ICONS.includes(p.icon) ? p.icon : guessIcon(p.name),
      name: String(p.name || "")
        .trim()
        .slice(0, 40),
      // 旧形式は説明が2行（lead・text）。つなげて1つの説明にする
      text: (p.icon
        ? String(p.text || "")
        : [p.lead, p.text].filter(Boolean).join(" ")
      )
        .trim()
        .slice(0, 120),
      linkUrl: PROJECT_LINK.test(String(p.linkUrl || ""))
        ? String(p.linkUrl).slice(0, 300)
        : "",
      // カードの写真（編集画面でアップロードした画像のみ）。あれば記事の写真・アイコンより優先
      imageUrl:
        typeof p.imageUrl === "string" && GALLERY_PATH.test(p.imageUrl)
          ? p.imageUrl
          : "",
    }));
}
// 著者一覧：写真（保存済み画像のみ）・名前・所属・ひとこと・note（https のみ）
export function cleanAuthors(list) {
  return (Array.isArray(list) ? list : [])
    .filter((a) => a && typeof a === "object" && String(a.name || "").trim())
    .slice(0, 50)
    .map((a) => ({
      url: typeof a.url === "string" && GALLERY_PATH.test(a.url) ? a.url : "",
      name: String(a.name || "")
        .trim()
        .slice(0, 40),
      role: String(a.role || "")
        .trim()
        .slice(0, 60),
      bio: String(a.bio || "")
        .trim()
        .slice(0, 200),
      noteUrl: /^https:\/\/[^\s"'<>]+$/.test(String(a.noteUrl || ""))
        ? String(a.noteUrl).slice(0, 300)
        : "",
    }));
}
// 新歓ページのメンバー紹介：写真（保存済み画像のみ）・吹き出し（入った理由）・タグ
export function cleanShinkanMembers(list) {
  return (Array.isArray(list) ? list : [])
    .filter((m) => m && typeof m === "object")
    .slice(0, 30)
    .map((m) => ({
      url: typeof m.url === "string" && GALLERY_PATH.test(m.url) ? m.url : "",
      bubble: String(m.bubble || "")
        .trim()
        .slice(0, 60),
      tags: (Array.isArray(m.tags) ? m.tags : [])
        .map((t) =>
          String(t)
            .replace(/^[#＃]+/, "")
            .trim()
            .slice(0, 20),
        )
        .filter(Boolean)
        .slice(0, 5),
      qa: (Array.isArray(m.qa) ? m.qa : [])
        .filter((x) => x && typeof x === "object")
        .map((x) => ({
          q: String(x.q || "")
            .trim()
            .slice(0, 40),
          a: String(x.a || "")
            .trim()
            .slice(0, 120),
        }))
        .filter((x) => x.q && x.a)
        .slice(0, 6),
    }))
    .filter((m) => m.url || m.bubble || m.tags.length || m.qa.length);
}
export function publicSettings(s) {
  const {
    siteName,
    subtitle,
    org,
    noteUrl,
    tbizUrl,
    instagramUrl,
    xUrl,
    introLabel,
    introImageAlt,
    shinkanFaq,
    shinkanCatch,
    shinkanMsgText,
    shinkanMsgName,
    shinkanMsgRole,
    shinkanMsgImageUrl,
    shinkanPace,
    shinkanYear,
    shinkanNumbers,
    shinkanRatios,
    shinkanSteps,
    lineUrl,
    aboutLead,
    aboutHistory,
    memberCount,
    memberAsOf,
    aboutImageUrl,
    joinTitle,
    joinText,
    joinUrl,
    joinImageLeft,
    joinImageRight,
    footerImageUrl,
    introCatch,
    introText,
    aboutMessage,
    homeStats,
    homeTimeline,
    searchKeywords,
    introImageUrl,
    response,
    contact,
    policyDate,
    logoUrl,
  } = s;
  return {
    siteName,
    subtitle,
    org,
    noteUrl,
    tbizUrl,
    instagramUrl,
    xUrl: xUrl || "",
    introLabel: introLabel || "",
    introImageAlt: introImageAlt || "",
    shinkanFaq: shinkanFaq || "",
    shinkanCatch: shinkanCatch || "",
    shinkanMsgText: shinkanMsgText || "",
    shinkanMsgName: shinkanMsgName || "",
    shinkanMsgRole: shinkanMsgRole || "",
    shinkanMsgImageUrl: shinkanMsgImageUrl || "",
    shinkanPace: shinkanPace || "",
    shinkanYear: shinkanYear || "",
    shinkanNumbers: shinkanNumbers || "",
    shinkanRatios: shinkanRatios || "",
    shinkanSteps: shinkanSteps || "",
    lineUrl: lineUrl || "",
    aboutLead: aboutLead || "",
    aboutHistory: aboutHistory || "",
    memberCount: memberCount || "",
    memberAsOf: memberAsOf || "",
    aboutImageUrl: aboutImageUrl || "",
    joinTitle: joinTitle || "",
    joinText: joinText || "",
    joinUrl: joinUrl || "",
    joinImageLeft: joinImageLeft || "",
    joinImageRight: joinImageRight || "",
    footerImageUrl: footerImageUrl || "",
    introImageUrl: introImageUrl || "",
    introCatch: introCatch || "",
    introText: introText || "",
    aboutMessage: aboutMessage || "",
    homeStats: homeStats || "",
    homeTimeline: homeTimeline || "",
    searchKeywords: searchKeywords || "",
    response,
    contact,
    policyDate,
    logoUrl,
    googleForms: cleanForms(s.googleForms),
    gallery: cleanGallery(s.gallery),
    shinkanMembers: cleanShinkanMembers(s.shinkanMembers),
    authors: cleanAuthors(s.authors),
    projects: cleanProjects(s.projects),
    series: cleanSeries(s.series),
  };
}
export function mapArticle(a) {
  const wp = a.source === "wp" && a.wp_id != null;
  return {
    id: a.id,
    // WordPress の記事はこのサイトの記事ページ、note の記事は note へ（新しいタブ）
    source: wp ? "wp" : "note",
    wpId: wp ? String(a.wp_id) : null,
    href: wp ? `/posts/${a.wp_id}` : `/go/${a.id}`,
    external: !wp,
    authorName: a.author_name || "",
    authorRef: a.author_ref || "",
    featureNote: a.feature_note || "",
    title: a.title,
    lead: a.intro_text,
    noteUrl: a.note_url,
    imageUrl: a.image_url || "",
    imageStatus: a.image_status || "none",
    publishedAt: a.published_at.toISOString(),
    createdAt: a.created_at.toISOString(),
    type: a.article_type,
    industry: a.industry,
    activityKind: a.activity_kind || null,
    newsKind: a.news_kind || null,
    visible: Boolean(a.visible),
    featured: Boolean(a.featured),
    knowRank: a.know_rank == null ? null : Number(a.know_rank),
    manualTags: Boolean(a.manual_tags),
    revision: a.revision,
    classificationStatus: a.classification_status,
  };
}
export async function articleList(filters = {}, admin = false) {
  // 編集画面で削除した記事（classification_status='deleted'）は、編集画面の一覧にも出さない
  const parts = admin ? ["classification_status<>'deleted'"] : ["visible=1"];
  const args = [];
  if (filters.category === "interviews")
    parts.push("article_type='インタビュー'");
  if (filters.category === "knowledge")
    parts.push("article_type='ビジネス知識'");
  // 旧タイプ名のURL（例：?type=座談会）も新しいタイプで絞り込む
  const type = filters.type
    ? LEGACY_TYPES[filters.type] || String(filters.type).slice(0, 80)
    : "";
  if (type) {
    parts.push("article_type=?");
    args.push(type);
  }
  // ホームの「最新の記事」など：ニュースは別の欄に出すので除く
  if (filters.excludeType) {
    parts.push("(article_type IS NULL OR article_type<>?)");
    args.push(String(filters.excludeType).slice(0, 80));
  }
  // 業界はインタビュー、コンテンツは活動記録のときだけ絞り込みに使う
  if (filters.industry && type !== "活動記録" && type !== "ビジネス知識") {
    parts.push("industry=?");
    args.push(String(filters.industry).slice(0, 80));
  }
  if (
    filters.activityKind &&
    type !== "インタビュー" &&
    type !== "ビジネス知識"
  ) {
    parts.push("activity_kind=?");
    args.push(String(filters.activityKind).slice(0, 80));
  }
  if (filters.unclassified === "true") {
    parts.push(
      "(article_type IS NULL OR (article_type='インタビュー' AND industry IS NULL) OR (article_type='活動記録' AND activity_kind IS NULL))",
    );
  }
  // Journal のシリーズ：WordPress のタグ・カテゴリーの名前が完全に一致する記事
  const term = String(filters.term || "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 60);
  if (term) {
    parts.push("INSTR(wp_terms,?)>0");
    args.push("\n" + term + "\n");
  }
  const q = String(filters.q || "")
    .trim()
    .slice(0, 240);
  if (q) {
    parts.push(
      filters.exact === "true"
        ? "(BINARY title=? OR BINARY intro_text=?)"
        : "(LOCATE(LOWER(?),LOWER(title))>0 OR LOCATE(LOWER(?),LOWER(intro_text))>0)",
    );
    args.push(q, q);
  }
  const dir = filters.sort === "old" ? "ASC" : "DESC";
  const page = Math.max(
    1,
    Math.min(Math.floor(Number(filters.page) || 1), 10000),
  );
  const limit = admin ? 25 : 24;
  const counts = await query(
    `SELECT COUNT(*) AS total FROM articles WHERE ${parts.join(" AND ")}`,
    args,
  );
  const list = await query(
    `SELECT * FROM articles WHERE ${parts.join(" AND ")} ORDER BY published_at ${dir},created_at ${dir},id ${dir} LIMIT ${limit} OFFSET ${(page - 1) * limit}`,
    args,
  );
  return {
    items: list.map(mapArticle),
    total: Number(counts[0].total),
    page,
    pages: Math.max(1, Math.ceil(counts[0].total / limit)),
  };
}
export async function slides(publicOnly = true) {
  return query(
    `SELECT id,image_url AS imageUrl,label,link_url AS linkUrl,number_label AS numberLabel,date_label AS dateLabel,category,author,detail,tags,position,visible,revision FROM slides ${publicOnly ? "WHERE visible=1" : ""} ORDER BY position,id`,
  );
}
export async function homeData() {
  const [
    s,
    sl,
    interview,
    knowledge,
    activity,
    blog,
    news,
    latest,
    featuredRows,
    knowRows,
  ] = await Promise.all([
    settings(),
    slides(),
    articleList({ category: "interviews" }),
    articleList({ category: "knowledge" }),
    articleList({ type: "活動記録" }),
    articleList({ type: "メンバーブログ" }),
    articleList({ type: "ニュース" }),
    articleList({ excludeType: "ニュース" }),
    query(
      "SELECT * FROM articles WHERE visible=1 AND featured=1 ORDER BY published_at DESC,created_at DESC,id DESC LIMIT 5",
    ),
    query(
      "SELECT * FROM articles WHERE visible=1 AND know_rank BETWEEN 1 AND 3 ORDER BY know_rank",
    ),
  ]);
  // 注目の記事（Journal〈/media〉のスライドショー）：印の付いた記事。5件に満たなければ新しい記事で補う
  const featured = featuredRows.map(mapArticle);
  for (const a of latest.items) {
    if (featured.length >= 5) break;
    if (!featured.some((f) => f.id === a.id)) featured.push(a);
  }
  // 最新の記事（ホーム）：ニュース以外の新しい順に6件
  const latestRest = latest.items.slice(0, 6);
  // 「“T-Biz”をもっと知る」：編集画面で1〜3番目に指定した記事を先頭に、残りは活動記録の新しい順で6件。
  // 最新の記事と重なる記事は後回しにする（足りないときだけ使う）
  const know = knowRows.map(mapArticle);
  const inLatest = new Set(latestRest.map((a) => a.id));
  const activityRest = activity.items.filter(
    (a) => !know.some((k) => k.id === a.id),
  );
  for (const a of [
    ...activityRest.filter((a) => !inLatest.has(a.id)),
    ...activityRest.filter((a) => inLatest.has(a.id)),
  ]) {
    if (know.length >= 6) break;
    know.push(a);
  }
  // About Us の活動カード：リンク先が記事（/posts/番号）ならその記事、なければ活動の種類の最新記事を1件。
  // カードの写真とリンク先に使う（記事がなければアイコンのまま）
  const kindOf = {
    contest: "ビジコン",
    popup: "ポップアップ",
    study: "通常活動",
  };
  const pub = publicSettings(s);
  pub.projects = await Promise.all(
    (pub.projects || []).map(async (p) => {
      const m = /^\/posts\/(\d{1,15})$/.exec(p.linkUrl || "");
      let article = null;
      if (m) {
        const [row] = await query(
          "SELECT * FROM articles WHERE source='wp' AND wp_id=? AND visible=1",
          [m[1]],
        );
        article = row ? mapArticle(row) : null;
      } else if (!p.linkUrl && kindOf[p.icon])
        article =
          activity.items.find((a) => a.activityKind === kindOf[p.icon]) || null;
      return { ...p, article };
    }),
  );
  return {
    settings: pub,
    slides: sl,
    interviews: interview.items.slice(0, 4),
    activity: activity.items.slice(0, 4),
    knowledge: knowledge.items.slice(0, 4),
    blog: blog.items.slice(0, 3),
    news: news.items.slice(0, 4),
    featured,
    latest: latestRest,
    know,
  };
}
// Journal の「よく読まれている記事」：直近30日に記事ページが開かれた回数（daily_metrics の click。記事ページ・note へのリンクで数える）の多い順。
// 開かれた記事がなければ空（新しい記事で埋めない）
export async function popularArticles(days = 30, limit = 5) {
  const rows = await query(
    "SELECT a.* FROM articles a JOIN (SELECT target,SUM(count) AS v FROM daily_metrics WHERE kind='click' AND day>=DATE_SUB(UTC_DATE(),INTERVAL ? DAY) GROUP BY target) m ON m.target=a.id WHERE a.visible=1 AND (a.article_type IS NULL OR a.article_type<>'ニュース') ORDER BY m.v DESC,a.published_at DESC LIMIT " +
      Math.max(1, Math.min(Math.floor(limit), 20)),
    [Math.max(1, Math.min(Math.floor(days), 365))],
  );
  return rows.map(mapArticle);
}
export async function countEvent(kind, key) {
  await query(
    "INSERT INTO daily_metrics (day,kind,target,count) VALUES (DATE(DATE_ADD(UTC_TIMESTAMP(),INTERVAL 9 HOUR)),?,?,1) ON DUPLICATE KEY UPDATE count=count+1",
    [kind, key],
  );
}
export async function metrics() {
  const [monthly, pages, clicks, totals] = await Promise.all([
    query(
      "SELECT DATE_FORMAT(day,'%Y-%m') AS month,SUM(IF(kind='page',count,0)) AS views,SUM(IF(kind='click',count,0)) AS clicks FROM daily_metrics WHERE day>=DATE_SUB(UTC_DATE(),INTERVAL 12 MONTH) GROUP BY month ORDER BY month",
    ),
    query(
      "SELECT target,SUM(count) AS count FROM daily_metrics WHERE kind='page' GROUP BY target ORDER BY count DESC",
    ),
    query(
      "SELECT m.target,a.title,SUM(m.count) AS count FROM daily_metrics m LEFT JOIN articles a ON a.id=m.target WHERE m.kind='click' GROUP BY m.target,a.title ORDER BY count DESC",
    ),
    query(
      "SELECT COUNT(*) AS total,SUM(visible) AS published,SUM(article_type IS NULL OR (article_type='インタビュー' AND industry IS NULL) OR (article_type='活動記録' AND activity_kind IS NULL)) AS unclassified FROM articles",
    ),
  ]);
  return { monthly, pages, clicks, totals: totals[0] };
}
