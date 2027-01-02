// WordPress.com（非公開サイト）で書いた記事を取り込み、このサイトのデザインで本文まで表示する。
// WordPress は「書く道具」として使い、読者はこのサイトだけで記事を読む。
//  - 取り込み元のサイト：編集画面「WordPress 連携」（管理者のみ）で設定（site_settings.wp_site）
//  - 非公開サイトを読むためのトークン：Render の環境変数 TBIZ_WP_TOKEN（画面やチャットには出さない）
import {
  randomUUID,
  createHash,
  randomBytes,
  createCipheriv,
  createDecipheriv,
} from "node:crypto";
import sanitizeHtml from "sanitize-html";
import { query, database, settings } from "./db.mjs";
import {
  TYPES,
  INDUSTRIES,
  ACTIVITY_KINDS,
  NEWS_KINDS,
  LEGACY_TYPES,
  articleTags,
} from "./validation.mjs";
import { storeImageUrl, MEDIA_PATH } from "./media.mjs";

const API = "https://public-api.wordpress.com/rest/v1.1";
// 取り込み元のサイト名（例：tbiz.wordpress.com／独自ドメイン／サイトID）
export const WP_SITE =
  /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,}$|^\d{1,15}$/;
export function normalizeWpSite(value) {
  const v = String(value || "")
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, "")
    .replace(/\/.*$/, "");
  if (v && !WP_SITE.test(v))
    throw new Error(
      "WordPress のサイトは「○○.wordpress.com」の形で入力してください。",
    );
  return v;
}

// ===== 文字の整形 =====
const NAMED = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  hellip: "…",
  ndash: "–",
  mdash: "—",
  lsquo: "‘",
  rsquo: "’",
  ldquo: "“",
  rdquo: "”",
};
export function decodeEntities(v) {
  return String(v || "").replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => {
    if (e[0] === "#") {
      const n =
        e[1] === "x" || e[1] === "X"
          ? parseInt(e.slice(2), 16)
          : Number(e.slice(1));
      return n > 0 && n <= 0x10ffff && !(n >= 0xd800 && n <= 0xdfff)
        ? String.fromCodePoint(n)
        : "";
    }
    return NAMED[e.toLowerCase()] ?? m;
  });
}
// HTML → 1行の文章（タイトル・冒頭文に使う）
export const textOf = (html) =>
  decodeEntities(
    String(html || "")
      .replace(/<(script|style)[\s\S]*?<\/\1>/gi, "")
      .replace(/<[^>]*>/g, " "),
  )
    .replace(/\s+/g, " ")
    .trim();

// ===== 本文の安全化 =====
// WordPress の本文から、決めたタグと属性だけを残す（文字色・フォント・スクリプト・埋め込みは消す。
// 動画は YouTube のみ）。見た目はこのサイトの CSS（.post-body）で整える
const BODY_RULES = {
  allowedTags: [
    "p",
    "br",
    "h2",
    "h3",
    "h4",
    "strong",
    "b",
    "em",
    "i",
    "u",
    "s",
    "del",
    "a",
    "ul",
    "ol",
    "li",
    "blockquote",
    "cite",
    "figure",
    "figcaption",
    "img",
    "hr",
    "table",
    "thead",
    "tbody",
    "tfoot",
    "tr",
    "th",
    "td",
    "pre",
    "code",
    "sup",
    "sub",
    "mark",
    "iframe",
  ],
  allowedAttributes: {
    a: ["href", "title", "target", "rel"],
    img: ["src", "alt", "width", "height", "loading", "decoding"],
    iframe: ["src", "title", "allowfullscreen", "loading", "width", "height"],
    th: ["colspan", "rowspan", "scope"],
    td: ["colspan", "rowspan"],
    ol: ["start", "reversed"],
  },
  allowedSchemes: ["https", "http", "mailto"],
  allowedSchemesByTag: { img: ["https"], iframe: ["https"] },
  allowProtocolRelative: false,
  allowedIframeHostnames: ["www.youtube.com", "www.youtube-nocookie.com"],
  // 見出しは記事タイトル（h1）の下に入るので h2〜h4 にそろえる
  transformTags: {
    h1: "h2",
    h5: "h4",
    h6: "h4",
    a: (tagName, attribs) => ({
      tagName,
      attribs: /^https?:/i.test(attribs.href || "")
        ? { ...attribs, target: "_blank", rel: "noopener noreferrer" }
        : {
            href: attribs.href,
            ...(attribs.title ? { title: attribs.title } : {}),
          },
    }),
    img: (tagName, attribs) => ({
      tagName,
      attribs: { ...attribs, loading: "lazy", decoding: "async" },
    }),
    iframe: (tagName, attribs) => ({
      tagName,
      attribs: { ...attribs, loading: "lazy", title: attribs.title || "動画" },
    }),
  },
  // 中身のない段落・リンクを消す（WordPress のエディタが残す空行など）
  exclusiveFilter: (frame) =>
    ["p", "a"].includes(frame.tag) &&
    !frame.text.trim() &&
    !frame.mediaChildren?.length &&
    !/<(img|iframe|br)/i.test(frame.innerHTML || ""),
};
export const sanitizeBody = (html) =>
  sanitizeHtml(String(html || ""), BODY_RULES).trim();

// ===== 画像 =====
// WordPress の画像をこのサイトの画像（/media/<id>.webp）として保存する。
// 同じ画像は一度だけ保存し、記事を直して取り込み直しても増えないようにする
async function localImage(url, store) {
  if (!url || MEDIA_PATH.test(url) || !/^https:\/\//i.test(url))
    return url || "";
  const hash = createHash("sha256").update(url).digest("hex");
  const [hit] = await query("SELECT path FROM wp_media WHERE source_hash=?", [
    hash,
  ]);
  if (hit) return hit.path;
  const path = await store(url);
  await query("INSERT IGNORE INTO wp_media (source_hash,path) VALUES (?,?)", [
    hash,
    path,
  ]);
  return path;
}
// WordPress のアイキャッチ画像を取り直す（編集画面の「WordPress の画像に戻す」用。失敗したら空）
export async function wpFeaturedImage(url) {
  try {
    return await localImage(url, storeImageUrl);
  } catch {
    return "";
  }
}
// 本文中の画像を保存した画像に置き換える（失敗した画像は元の URL のまま。1記事30枚まで）
async function localizeBody(html, store) {
  const srcs = [
    ...new Set(
      [...html.matchAll(/<img\b[^>]*?\ssrc="([^"]+)"/g)].map((m) => m[1]),
    ),
  ].slice(0, 30);
  let out = html;
  for (const raw of srcs) {
    const url = decodeEntities(raw);
    try {
      const local = await localImage(url, store);
      if (local && local !== url)
        out = out.split(`src="${raw}"`).join(`src="${local}"`);
    } catch {
      // 元の URL を残す
    }
  }
  return out;
}

// カテゴリー・タグの名前を、改行区切り（前後にも改行）の1つの文字列に（記事の wp_terms。名前の完全一致で探す）
export function termsText(names) {
  const list = [
    ...new Set(
      names
        .map((n) => String(n).replace(/\s+/g, " ").trim().slice(0, 60))
        .filter(Boolean),
    ),
  ].slice(0, 40);
  return "\n" + list.join("\n") + "\n";
}
// ===== 分類 =====
// WordPress のカテゴリ・タグの名前が、このサイトの記事タイプ・業界・コンテンツと同じなら、その分類にする
export function classifyTerms(names) {
  const set = new Set(names.map((n) => String(n).trim()));
  const industry = INDUSTRIES.find((t) => set.has(t)) || null;
  const activityKind = ACTIVITY_KINDS.find((t) => set.has(t)) || null;
  const newsKind = NEWS_KINDS.find((t) => set.has(t)) || null;
  // WordPress では子カテゴリー（例：ビジコン）だけにチェックを入れても親（活動記録）は付かないので、
  // 種類が選ばれていなければ子から決める（コンテンツ → 活動記録、業界 → インタビュー、ニュースの種類 → ニュース）
  const type =
    TYPES.find((t) => set.has(t)) ||
    Object.entries(LEGACY_TYPES).find(([k]) => set.has(k))?.[1] ||
    (activityKind
      ? "活動記録"
      : industry
        ? "インタビュー"
        : newsKind
          ? "ニュース"
          : null);
  return articleTags({ type, industry, activityKind, newsKind });
}

// ===== 鍵（OAuth のアクセストークン） =====
// 編集画面の「WordPress と連携する」で受け取った鍵を、TBIZ_SESSION_SECRET から作った鍵で暗号化して DB に保存する。
// （環境変数 TBIZ_WP_TOKEN があれば、そちらを優先）
const OAUTH = "https://public-api.wordpress.com/oauth2";
const tokenKey = () => {
  const v = process.env.TBIZ_SESSION_SECRET;
  if (!v || v.length < 32) throw new Error("Session signing key unavailable");
  return createHash("sha256")
    .update("tbiz-wp-token:" + v)
    .digest();
};
export function sealToken(token) {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", tokenKey(), iv);
  const body = Buffer.concat([c.update(String(token), "utf8"), c.final()]);
  return ["v1", iv, c.getAuthTag(), body]
    .map((x) => (typeof x === "string" ? x : x.toString("base64url")))
    .join(".");
}
export function openToken(sealed) {
  const [v, iv, tag, body] = String(sealed || "").split(".");
  if (v !== "v1" || !body) return "";
  try {
    const d = createDecipheriv(
      "aes-256-gcm",
      tokenKey(),
      Buffer.from(iv, "base64url"),
    );
    d.setAuthTag(Buffer.from(tag, "base64url"));
    return Buffer.concat([
      d.update(Buffer.from(body, "base64url")),
      d.final(),
    ]).toString("utf8");
  } catch {
    return ""; // 鍵（TBIZ_SESSION_SECRET）を変えた場合は読めない → 連携し直す
  }
}
export async function storedToken() {
  if (process.env.TBIZ_WP_TOKEN) return process.env.TBIZ_WP_TOKEN;
  const [r] = await query("SELECT wp_token FROM site_settings WHERE id=1");
  return openToken(r?.wp_token);
}
export async function saveToken(token) {
  await query("UPDATE site_settings SET wp_token=? WHERE id=1", [
    token ? sealToken(token) : "",
  ]);
}
export const oauthReady = () =>
  Boolean(process.env.TBIZ_WP_CLIENT_ID && process.env.TBIZ_WP_CLIENT_SECRET);
// WordPress の許可画面の URL（blog を付けて、このサイトだけを読む鍵にする）
export function authorizeUrl({ redirectUri, state, site }) {
  const q = new URLSearchParams({
    client_id: process.env.TBIZ_WP_CLIENT_ID,
    redirect_uri: redirectUri,
    response_type: "code",
    state,
  });
  if (site) q.set("blog", site);
  return `${OAUTH}/authorize?${q}`;
}
// 許可のあとに戻ってきた code を鍵に交換する
export async function exchangeCode({ code, redirectUri }, fetchFn = fetch) {
  const r = await fetchFn(`${OAUTH}/token`, {
    method: "POST",
    headers: {
      "content-type": "application/x-www-form-urlencoded",
      accept: "application/json",
    },
    body: new URLSearchParams({
      client_id: process.env.TBIZ_WP_CLIENT_ID,
      client_secret: process.env.TBIZ_WP_CLIENT_SECRET,
      redirect_uri: redirectUri,
      code,
      grant_type: "authorization_code",
    }),
    redirect: "error",
    signal: AbortSignal.timeout(15000),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || typeof j.access_token !== "string" || !j.access_token) {
    const e = new Error(`WordPress OAuth ${r.status}`);
    e.status = r.status;
    e.code =
      typeof j.error === "string" ? j.error.slice(0, 60) : "TOKEN_FAILED";
    throw e;
  }
  return {
    token: j.access_token,
    blogUrl: typeof j.blog_url === "string" ? j.blog_url.slice(0, 200) : "",
  };
}

// ===== WordPress.com API =====
export async function wpFetch(path) {
  const token = await storedToken();
  const r = await fetch(API + path, {
    headers: {
      accept: "application/json",
      "user-agent": "T-Biz-Media/1.0",
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    redirect: "error",
    signal: AbortSignal.timeout(15000),
  });
  if (!r.ok) {
    const e = new Error(`WordPress API ${r.status}`);
    e.status = r.status;
    throw e;
  }
  return r.json();
}
const FIELDS =
  "ID,title,excerpt,content,date,modified,URL,featured_image,author,categories,tags,status";
const iso = (d) => (d ? new Date(d).toISOString().slice(0, 19) : "");
export function wpErrorMessage(e) {
  if (e?.status === 401 || e?.status === 403)
    return "WordPress に接続できません。「WordPress と連携する」がまだか、連携が切れています。運用設定から連携し直してください。";
  if (e?.status === 404)
    return "WordPress のサイトが見つかりません。サイト名を確認してください。";
  return "WordPress から取得できませんでした。しばらく待って再試行してください。";
}

// 1件の投稿を記事として保存（新規は公開、既存は本文などを更新。手動で直した分類は上書きしない）
async function savePost(p, site, existing, store) {
  const wpId = Number(p.ID);
  const title = textOf(p.title).slice(0, 240) || "（無題）";
  const lead = textOf(p.excerpt).slice(0, 2000);
  const date = new Date(p.date);
  const modified = new Date(p.modified || p.date);
  if (!Number.isSafeInteger(wpId) || wpId <= 0 || Number.isNaN(date.getTime()))
    throw new Error("Invalid post");
  const body = await localizeBody(sanitizeBody(p.content), store);
  const source = /^https:\/\//i.test(p.featured_image || "")
    ? String(p.featured_image).slice(0, 768)
    : "";
  let image = "";
  if (source)
    try {
      image = await localImage(source, store);
    } catch {
      image = "";
    }
  const author = textOf(p.author?.name).slice(0, 80);
  const terms = [
    ...Object.values(p.categories || {}),
    ...Object.values(p.tags || {}),
  ].map((t) => t?.name || "");
  const tags = classifyTerms(terms);
  // カテゴリー・タグの名前をそのまま残す（Journal のシリーズの振り分けに使う）。改行区切りで前後にも改行を付け、名前の完全一致で探せるように
  const termText = termsText(terms);
  const status = tags.type ? "wp" : "pending";
  const link = `https://${site}/?p=${wpId}`;
  if (existing) {
    await query(
      "UPDATE articles SET note_url=?,title=?,intro_text=?,body_html=?,image_url=IF(image_status='manual',image_url,?),source_image_url=?,image_status=IF(image_status='manual',image_status,?),published_at=?,modified_at=?,author_name=?,wp_terms=?," +
        "article_type=IF(manual_tags=1,article_type,?),industry=IF(manual_tags=1,industry,?),activity_kind=IF(manual_tags=1,activity_kind,?),news_kind=IF(manual_tags=1,news_kind,?),classification_status=IF(manual_tags=1,classification_status,?),revision=revision+1 WHERE id=?",
      [
        link,
        title,
        lead,
        body,
        image,
        source,
        image ? "stored" : source ? "failed" : "none",
        date,
        modified,
        author,
        termText,
        tags.type,
        tags.industry,
        tags.activityKind,
        tags.newsKind,
        status,
        existing.id,
      ],
    );
    return "updated";
  }
  await query(
    "INSERT INTO articles (id,source,wp_id,note_url,title,intro_text,body_html,image_url,source_image_url,image_status,published_at,modified_at,author_name,wp_terms,article_type,industry,activity_kind,news_kind,visible,manual_tags,classification_status) VALUES (?,'wp',?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,1,0,?)",
    [
      randomUUID(),
      wpId,
      link,
      title,
      lead,
      body,
      image,
      source,
      image ? "stored" : source ? "failed" : "none",
      date,
      modified,
      author,
      termText,
      tags.type,
      tags.industry,
      tags.activityKind,
      tags.newsKind,
      status,
    ],
  );
  return "inserted";
}

// 公開済みの投稿をすべて確認し、新しい投稿・更新された投稿を取り込む。
// 1回に取り込むのは limit 件まで（残りは次回）。WordPress から消えた・下書きに戻した投稿は非表示にする
export async function syncWordPress({
  fetchJson = wpFetch,
  store = storeImageUrl,
  limit = 10,
} = {}) {
  const conn = await database().getConnection();
  try {
    const [lock] = await conn.query(
      "SELECT GET_LOCK('tbiz_wp_sync',0) AS locked",
    );
    if (!lock[0].locked) return { busy: true };
    const site = (await settings()).wpSite;
    if (!site) return { notConfigured: true };
    const enc = encodeURIComponent(site);
    // 一覧は ID と更新日時だけ取る（本文は変わった投稿だけ取りに行く）
    const listed = new Map();
    let found = 0;
    for (let page = 1; page <= 20; page++) {
      const j = await fetchJson(
        `/sites/${enc}/posts/?status=publish&type=post&number=100&page=${page}&order_by=date&order=DESC&fields=ID,modified`,
      );
      found = Number(j.found) || 0;
      const posts = Array.isArray(j.posts) ? j.posts : [];
      for (const p of posts)
        if (Number(p.ID) > 0) listed.set(Number(p.ID), iso(p.modified));
      if (posts.length < 100 || listed.size >= found) break;
    }
    const complete = listed.size >= found;
    const rows = await query(
      "SELECT id,wp_id,modified_at,visible,wp_terms IS NULL AS no_terms FROM articles WHERE source='wp'",
    );
    const byWp = new Map(rows.map((r) => [Number(r.wp_id), r]));
    const todo = [...listed]
      // カテゴリー・タグの名前をまだ取り込んでいない記事（wp_terms を足す前の記事）も、1回だけ取り直す
      .filter(
        ([id, m]) =>
          !byWp.has(id) ||
          iso(byWp.get(id).modified_at) !== m ||
          Number(byWp.get(id).no_terms) === 1,
      )
      .map(([id]) => id);
    let inserted = 0,
      updated = 0,
      failed = 0,
      hidden = 0;
    for (const id of todo.slice(0, limit))
      try {
        const p = await fetchJson(`/sites/${enc}/posts/${id}?fields=${FIELDS}`);
        if (p.status && p.status !== "publish") continue;
        (await savePost(p, site, byWp.get(id), store)) === "inserted"
          ? inserted++
          : updated++;
      } catch {
        failed++;
      }
    // 一覧をすべて取れたときだけ、WordPress 側にない記事を非表示にする（通信の途中失敗で消さない）
    if (complete)
      for (const r of rows)
        if (r.visible && !listed.has(Number(r.wp_id))) {
          await query(
            "UPDATE articles SET visible=0,featured=0,know_rank=NULL,revision=revision+1 WHERE id=?",
            [r.id],
          );
          hidden++;
        }
    const result = {
      inserted,
      updated,
      failed,
      hidden,
      remaining: Math.max(0, todo.length - limit),
      at: new Date().toISOString(),
    };
    await query(
      "INSERT INTO operation_state (name,data) VALUES ('wordpress',?) ON DUPLICATE KEY UPDATE data=VALUES(data)",
      [JSON.stringify(result)],
    );
    return result;
  } finally {
    await conn.query("SELECT RELEASE_LOCK('tbiz_wp_sync')").catch(() => {});
    conn.release();
  }
}
