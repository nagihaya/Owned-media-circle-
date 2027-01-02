import { Router } from "express";
import multer from "multer";
import { z } from "zod";
import { randomUUID } from "node:crypto";
import {
  query,
  settings,
  publicSettings,
  slides,
  articleList,
  metrics,
  parseJson,
  PROJECT_LINK,
  PROJECT_ICONS,
} from "./db.mjs";
import {
  requireEditor,
  requireAdmin,
  csrfGuard,
  emailHash,
  cookieOptions,
  configuredOrigin,
} from "./auth.mjs";
import { randomBytes, timingSafeEqual } from "node:crypto";
import {
  settingSchema,
  articleSchema,
  wpArticleSchema,
  safeUrl,
} from "./validation.mjs";
import { aiReady, storeImage, storeImageUrl, MEDIA_PATH } from "./media.mjs";
import { syncRss, importNote, enrichPending } from "./rss.mjs";
import {
  syncWordPress,
  normalizeWpSite,
  wpErrorMessage,
  oauthReady,
  authorizeUrl,
  exchangeCode,
  saveToken,
  storedToken,
  wpFeaturedImage,
} from "./wp.mjs";
import { maintenance } from "./maintenance.mjs";
import { sendPending, mailReady } from "./mail.mjs";
import { formsSchema, googleFormUrl } from "./google-forms.mjs";
export const admin = Router();
admin.use(requireEditor);
admin.use((req, res, next) => {
  res.set("Cache-Control", "private, no-store");
  if (!["GET", "HEAD", "OPTIONS"].includes(req.method))
    return csrfGuard(req, res, next);
  next();
});
admin.get("/settings", async (req, res) => res.json(await settings()));
admin.put("/settings", async (req, res) => {
  const v = settingSchema.parse(req.body);
  const old = await settings();
  if (old.revision !== v.revision)
    return res
      .status(409)
      .json({ error: "別の編集者が更新しています。再読み込みしてください。" });
  const r = await query(
    "UPDATE site_settings SET data=?,revision=revision+1 WHERE id=1 AND revision=?",
    [
      JSON.stringify({ ...publicSettings(old), ...v, revision: undefined }),
      v.revision,
    ],
  );
  if (!r.affectedRows)
    return res.status(409).json({
      error: "別の編集者が更新しています。再読み込みして確認してください。",
    });
  res.json({ ok: true, settings: await settings() });
});
admin.put("/forms", async (req, res) => {
  const v = formsSchema.parse(req.body);
  const [row] = await query(
    "SELECT data,revision FROM site_settings WHERE id=1",
  );
  if (!row || row.revision !== v.revision)
    return res
      .status(409)
      .json({ error: "別の編集者が更新しています。再読み込みしてください。" });
  const next = { ...parseJson(row.data), googleForms: v.forms };
  const result = await query(
    "UPDATE site_settings SET data=?,revision=revision+1 WHERE id=1 AND revision=?",
    [JSON.stringify(next), v.revision],
  );
  if (!result.affectedRows)
    return res.status(409).json({
      error: "別の編集者が更新しています。再読み込みして確認してください。",
    });
  res.json({ ok: true, settings: await settings() });
});
admin.post("/forms/preview", async (req, res) => {
  const v = formsSchema.shape.forms.shape.inquiry.parse(req.body);
  res.json({ ...googleFormUrl(v.url), height: v.height });
});
admin.put("/rss", requireAdmin, async (req, res) => {
  const { url } = z
    .object({ url: z.string().max(512) })
    .strict()
    .parse(req.body);
  if (url) {
    const u = new URL(safeUrl(url));
    if (u.hostname !== "note.com" || !u.pathname.endsWith("/rss"))
      return res.status(400).json({
        error: "noteマガジンのRSS URL（末尾 /rss）を入力してください。",
      });
  }
  await query(
    "UPDATE site_settings SET rss_url=?,revision=revision+1 WHERE id=1",
    [url],
  );
  res.json({ ok: true });
});
// WordPress 連携：取り込み元のサイト（管理者のみ）。トークンは Render の環境変数 TBIZ_WP_TOKEN
admin.put("/wp", requireAdmin, async (req, res) => {
  const { site } = z
    .object({ site: z.string().max(200) })
    .strict()
    .parse(req.body);
  let value;
  try {
    value = normalizeWpSite(site);
  } catch (e) {
    return res.status(400).json({ error: e.message });
  }
  await query(
    "UPDATE site_settings SET wp_site=?,revision=revision+1 WHERE id=1",
    [value],
  );
  res.json({ ok: true, site: value });
});
// 「WordPress と連携する」：WordPress の許可画面へ送り、戻ってきたら鍵を暗号化して保存する
const wpRedirectUri = (req) =>
  (configuredOrigin(process.env.TBIZ_PUBLIC_ORIGIN) ||
    `${req.protocol}://${req.get("host")}`) + "/api/admin/wp/callback";
const WP_STATE = "tbiz_wp_state";
admin.get("/wp/connect", requireAdmin, async (req, res) => {
  if (!oauthReady())
    return res.redirect(303, "/admin?wp=noapp#operationsAdmin");
  const state = randomBytes(24).toString("base64url");
  res.cookie(WP_STATE, state, {
    ...cookieOptions(req),
    sameSite: "lax",
    maxAge: 10 * 60 * 1000,
  });
  res.redirect(
    303,
    authorizeUrl({
      redirectUri: wpRedirectUri(req),
      state,
      site: (await settings()).wpSite,
    }),
  );
});
admin.get("/wp/callback", requireAdmin, async (req, res) => {
  const expected = Buffer.from(String(req.cookies?.[WP_STATE] || ""));
  const got = Buffer.from(String(req.query.state || ""));
  res.clearCookie(WP_STATE, { ...cookieOptions(req), sameSite: "lax" });
  if (
    !expected.length ||
    expected.length !== got.length ||
    !timingSafeEqual(expected, got) ||
    typeof req.query.code !== "string" ||
    req.query.code.length > 512
  )
    return res.redirect(303, "/admin?wp=denied#operationsAdmin");
  try {
    const { token } = await exchangeCode({
      code: req.query.code,
      redirectUri: wpRedirectUri(req),
    });
    await saveToken(token);
    res.redirect(303, "/admin?wp=connected#operationsAdmin");
  } catch (e) {
    console.error("WordPress connect failed:", e.code || e.name);
    res.redirect(303, "/admin?wp=failed#operationsAdmin");
  }
});
admin.delete("/wp/token", requireAdmin, async (req, res) => {
  await saveToken("");
  res.json({ ok: true });
});
admin.post("/wp/sync", async (req, res) => {
  try {
    res.json(await syncWordPress());
  } catch (e) {
    res.status(502).json({ error: wpErrorMessage(e) });
  }
});
admin.get("/status", async (req, res) => {
  const states = await query(
    "SELECT name,data,updated_at AS updatedAt FROM operation_state",
  );
  const jobs = await query(
    "SELECT task_uid AS taskUid,kind,active,last_run AS lastRun,last_status AS lastStatus FROM app_jobs",
  );
  res.json({
    formProvider: "google",
    aiConfigured: aiReady(),
    loginConfigured: Boolean(
      process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET,
    ),
    cronConfigured: Boolean(process.env.TBIZ_CRON_SECRET),
    wpTokenConfigured: Boolean(await storedToken()),
    wpAppConfigured: oauthReady(),
    bootstrapConfigured: Boolean(process.env.TBIZ_ADMIN_EMAIL),
    states: states.map((x) => ({ ...x, data: parseJson(x.data) })),
    jobs,
  });
});
admin.get("/slides", async (req, res) => res.json(await slides(false)));
admin.put("/slides", async (req, res) => {
  const schema = z
    .array(
      z
        .object({
          id: z.number().int().positive().optional(),
          imageUrl: z.string().max(768),
          label: z.string().trim().max(160),
          linkUrl: z.string().max(512),
          numberLabel: z.string().trim().max(10).default(""),
          dateLabel: z.string().trim().max(20).default(""),
          category: z.string().trim().max(30).default(""),
          author: z.string().trim().max(100).default(""),
          detail: z.string().trim().max(300).default(""),
          tags: z
            .string()
            .max(400)
            .default("")
            .transform((v) =>
              v
                .split(/[,、，]/)
                .map((t) => t.trim().slice(0, 20))
                .filter(Boolean)
                .slice(0, 5)
                .join(","),
            ),
          visible: z.boolean(),
          revision: z.number().int().nonnegative().optional(),
        })
        .strict(),
    )
    .min(0)
    .max(5);
  const values = schema.parse(req.body);
  const old = await slides(false);
  if (old.some((o) => !values.some((v) => v.id === o.id)))
    return res
      .status(400)
      .json({ error: "スライドの削除には非表示設定を使用してください。" });
  const processed = [];
  for (const value of values) {
    const imageUrl = value.imageUrl ? await storeImageUrl(value.imageUrl) : "";
    if (value.visible && !imageUrl)
      return res
        .status(400)
        .json({ error: "公開するスライドには写真が必要です。" });
    let linkUrl = "";
    if (value.linkUrl.trim())
      try {
        linkUrl = safeUrl(value.linkUrl.trim(), { relative: true });
      } catch {
        return res.status(400).json({
          error: `${processed.length + 1}枚目のリンク先は「https://」で始まるURLか、「/」で始まるサイト内のページ（例：/about）を入力してください。`,
        });
      }
    processed.push({ ...value, imageUrl, linkUrl });
  }
  const { database } = await import("./db.mjs");
  const conn = await database().getConnection();
  try {
    await conn.beginTransaction();
    for (let i = 0; i < processed.length; i++) {
      const v = processed[i];
      if (v.id) {
        const [r] = await conn.execute(
          "UPDATE slides SET image_url=?,label=?,link_url=?,number_label=?,date_label=?,category=?,author=?,detail=?,tags=?,visible=?,position=?,revision=revision+1 WHERE id=? AND revision=?",
          [
            v.imageUrl,
            v.label,
            v.linkUrl,
            v.numberLabel,
            v.dateLabel,
            v.category,
            v.author,
            v.detail,
            v.tags,
            v.visible,
            i,
            v.id,
            v.revision,
          ],
        );
        if (!r.affectedRows) {
          const e = new Error("Conflict");
          e.status = 409;
          throw e;
        }
      } else {
        await conn.execute(
          "INSERT INTO slides (image_url,label,link_url,number_label,date_label,category,author,detail,tags,visible,position) VALUES (?,?,?,?,?,?,?,?,?,?,?)",
          [
            v.imageUrl,
            v.label,
            v.linkUrl,
            v.numberLabel,
            v.dateLabel,
            v.category,
            v.author,
            v.detail,
            v.tags,
            v.visible,
            i,
          ],
        );
      }
    }
    await conn.commit();
    res.json({ ok: true });
  } catch (e) {
    await conn.rollback();
    throw e;
  } finally {
    conn.release();
  }
});
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 8 * 1024 * 1024, files: 1 },
});
admin.post("/upload", upload.single("file"), async (req, res) => {
  if (!req.file)
    return res.status(400).json({ error: "画像ファイルが必要です。" });
  res.json({ url: await storeImage(req.file.buffer) });
});
admin.put("/logo", async (req, res) => {
  const { url } = z
    .object({ url: z.string().regex(MEDIA_PATH).max(768) })
    .strict()
    .parse(req.body);
  await query(
    "UPDATE site_settings SET data=JSON_SET(data,'$.logoUrl',?),revision=revision+1 WHERE id=1",
    [url],
  );
  res.json({ ok: true });
});
// トップの紹介ブロックの右の写真（空文字で外す）
admin.put("/intro-image", async (req, res) => {
  const { url } = z
    .object({ url: z.string().regex(MEDIA_PATH).max(768).or(z.literal("")) })
    .strict()
    .parse(req.body);
  await query(
    "UPDATE site_settings SET data=JSON_SET(data,'$.introImageUrl',?),revision=revision+1 WHERE id=1",
    [url],
  );
  res.json({ ok: true });
});
// フッター上の「Join Our Circle」の写真（左右2枚。空文字で外す）
admin.put("/join-image", async (req, res) => {
  const { slot, url } = z
    .object({
      slot: z.enum(["left", "right"]),
      url: z.string().regex(MEDIA_PATH).max(768).or(z.literal("")),
    })
    .strict()
    .parse(req.body);
  const key = slot === "left" ? "$.joinImageLeft" : "$.joinImageRight";
  await query(
    `UPDATE site_settings SET data=JSON_SET(data,'${key}',?),revision=revision+1 WHERE id=1`,
    [url],
  );
  res.json({ ok: true });
});
// フッターの左の写真（空文字で外す）
admin.put("/footer-image", async (req, res) => {
  const { url } = z
    .object({ url: z.string().regex(MEDIA_PATH).max(768).or(z.literal("")) })
    .strict()
    .parse(req.body);
  await query(
    "UPDATE site_settings SET data=JSON_SET(data,'$.footerImageUrl',?),revision=revision+1 WHERE id=1",
    [url],
  );
  res.json({ ok: true });
});
// 「T-Bizとは？」ページの右上の写真（空文字で外す）
admin.put("/about-image", async (req, res) => {
  const { url } = z
    .object({ url: z.string().regex(MEDIA_PATH).max(768).or(z.literal("")) })
    .strict()
    .parse(req.body);
  await query(
    "UPDATE site_settings SET data=JSON_SET(data,'$.aboutImageUrl',?),revision=revision+1 WHERE id=1",
    [url],
  );
  res.json({ ok: true });
});
// 新歓ページの代表メッセージの写真（空文字で外す）
admin.put("/shinkan-message-image", async (req, res) => {
  const { url } = z
    .object({ url: z.string().regex(MEDIA_PATH).max(768).or(z.literal("")) })
    .strict()
    .parse(req.body);
  await query(
    "UPDATE site_settings SET data=JSON_SET(data,'$.shinkanMsgImageUrl',?),revision=revision+1 WHERE id=1",
    [url],
  );
  res.json({ ok: true });
});
// 新歓ページのメンバー紹介（30人まで、並び順どおり）
admin.put("/shinkan-members", async (req, res) => {
  const { members } = z
    .object({
      members: z
        .array(
          z
            .object({
              url: z.string().regex(MEDIA_PATH).max(768).or(z.literal("")),
              bubble: z.string().trim().max(60).default(""),
              tags: z.array(z.string().trim().max(21)).max(5).default([]),
              qa: z
                .array(
                  z
                    .object({
                      q: z.string().trim().max(40),
                      a: z.string().trim().max(120),
                    })
                    .strict(),
                )
                .max(6)
                .default([]),
            })
            .strict(),
        )
        .max(30),
    })
    .strict()
    .parse(req.body);
  const [row] = await query(
    "SELECT data,revision FROM site_settings WHERE id=1",
  );
  const data = typeof row.data === "string" ? JSON.parse(row.data) : row.data;
  const r = await query(
    "UPDATE site_settings SET data=?,revision=revision+1 WHERE id=1 AND revision=?",
    [JSON.stringify({ ...data, shinkanMembers: members }), row.revision],
  );
  if (!r.affectedRows)
    return res.status(409).json({
      error: "別の編集者が同時に更新しました。もう一度保存してください。",
    });
  res.json({ ok: true });
});
// Journal のシリーズ（8件まで、並び順どおり）。WordPress でそのタグ（またはカテゴリー）を付けた記事があるシリーズだけ Journal に出す
admin.put("/series", async (req, res) => {
  const { series } = z
    .object({
      series: z
        .array(
          z
            .object({
              name: z.string().trim().min(1).max(30),
              tag: z.string().trim().min(1).max(60),
              text: z.string().trim().max(100).default(""),
            })
            .strict(),
        )
        .max(8),
    })
    .strict()
    .parse(req.body);
  const [row] = await query(
    "SELECT data,revision FROM site_settings WHERE id=1",
  );
  const data = typeof row.data === "string" ? JSON.parse(row.data) : row.data;
  const r = await query(
    "UPDATE site_settings SET data=?,revision=revision+1 WHERE id=1 AND revision=?",
    [JSON.stringify({ ...data, series }), row.revision],
  );
  if (!r.affectedRows)
    return res.status(409).json({
      error: "別の編集者が同時に更新しました。もう一度保存してください。",
    });
  res.json({ ok: true });
});
// About Us の活動（8件まで、並び順どおり）。ホームの About Us にアイコン付きのカードで出す
admin.put("/projects", async (req, res) => {
  const { projects } = z
    .object({
      projects: z
        .array(
          z
            .object({
              icon: z.enum(PROJECT_ICONS),
              name: z.string().trim().min(1).max(40),
              text: z.string().trim().max(120).default(""),
              linkUrl: z
                .string()
                .trim()
                .regex(PROJECT_LINK)
                .max(300)
                .or(z.literal(""))
                .default(""),
              imageUrl: z
                .string()
                .regex(MEDIA_PATH)
                .max(768)
                .or(z.literal(""))
                .default(""),
            })
            .strict(),
        )
        .max(8),
    })
    .strict()
    .parse(req.body);
  const [row] = await query(
    "SELECT data,revision FROM site_settings WHERE id=1",
  );
  const data = typeof row.data === "string" ? JSON.parse(row.data) : row.data;
  const r = await query(
    "UPDATE site_settings SET data=?,revision=revision+1 WHERE id=1 AND revision=?",
    [JSON.stringify({ ...data, projects }), row.revision],
  );
  if (!r.affectedRows)
    return res.status(409).json({
      error: "別の編集者が同時に更新しました。もう一度保存してください。",
    });
  res.json({ ok: true });
});
// 著者一覧（50人まで、並び順どおり）
admin.put("/authors", async (req, res) => {
  const { authors } = z
    .object({
      authors: z
        .array(
          z
            .object({
              url: z.string().regex(MEDIA_PATH).max(768).or(z.literal("")),
              name: z.string().trim().min(1).max(40),
              role: z.string().trim().max(60).default(""),
              bio: z.string().trim().max(200).default(""),
              noteUrl: z
                .string()
                .trim()
                .regex(/^https:\/\/[^\s"'<>]+$/)
                .max(300)
                .or(z.literal(""))
                .default(""),
            })
            .strict(),
        )
        .max(50),
    })
    .strict()
    .parse(req.body);
  const [row] = await query(
    "SELECT data,revision FROM site_settings WHERE id=1",
  );
  const data = typeof row.data === "string" ? JSON.parse(row.data) : row.data;
  const r = await query(
    "UPDATE site_settings SET data=?,revision=revision+1 WHERE id=1 AND revision=?",
    [JSON.stringify({ ...data, authors }), row.revision],
  );
  if (!r.affectedRows)
    return res.status(409).json({
      error: "別の編集者が同時に更新しました。もう一度保存してください。",
    });
  res.json({ ok: true });
});
// トップのギャラリー（活動写真の帯）。12枚まで、並び順どおりに保存する
const GALLERY_MAX = 12;
admin.put("/gallery", async (req, res) => {
  const { photos } = z
    .object({
      photos: z
        .array(
          z
            .object({
              url: z.string().regex(MEDIA_PATH).max(768),
              alt: z.string().trim().max(80).default(""),
            })
            .strict(),
        )
        .max(GALLERY_MAX),
    })
    .strict()
    .parse(req.body);
  // JSON を文字列として読み書きする（TiDB とローカルの MariaDB の両方で動く形）
  const [row] = await query(
    "SELECT data,revision FROM site_settings WHERE id=1",
  );
  const data = typeof row.data === "string" ? JSON.parse(row.data) : row.data;
  const r = await query(
    "UPDATE site_settings SET data=?,revision=revision+1 WHERE id=1 AND revision=?",
    [JSON.stringify({ ...data, gallery: photos }), row.revision],
  );
  if (!r.affectedRows)
    return res.status(409).json({
      error: "別の編集者が同時に更新しました。もう一度保存してください。",
    });
  res.json({ ok: true });
});
admin.get("/articles", async (req, res) =>
  res.json(await articleList(req.query, true)),
);
// 注目の記事は5件まで（自分自身は数えない）。Journal（/media）のスライドショーに出す
async function featuredFull(exceptId) {
  const [r] = await query(
    "SELECT COUNT(*) AS n FROM articles WHERE featured=1 AND id<>?",
    [exceptId || ""],
  );
  return Number(r.n) >= 5;
}
const FEATURED_FULL =
  "注目の記事は5件までです。ほかの記事の「注目の記事にする」を外してから保存してください。";
// 「“T-Biz”をもっと知る」の順番は1記事に1つ。同じ順番を付けていた別の記事からは外す
async function releaseKnowRank(rank, keepId) {
  if (rank)
    await query(
      "UPDATE articles SET know_rank=NULL,revision=revision+1 WHERE know_rank=? AND id<>?",
      [rank, keepId],
    );
}
admin.post("/articles", async (req, res) => {
  const v = articleSchema.parse(req.body);
  if (v.featured && (await featuredFull()))
    return res.status(409).json({ error: FEATURED_FULL });
  const image = v.imageUrl ? await storeImageUrl(v.imageUrl) : "";
  const id = randomUUID();
  try {
    await query(
      "INSERT INTO articles (id,note_url,title,intro_text,image_url,published_at,industry,activity_kind,news_kind,article_type,visible,featured,know_rank,feature_note,manual_tags,classification_status) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,1,?)",
      [
        id,
        v.noteUrl,
        v.title,
        v.lead,
        image,
        v.publishedAt,
        v.industry,
        v.activityKind,
        v.newsKind,
        v.type,
        v.visible,
        v.featured,
        v.knowRank,
        v.featureNote,
        "manual",
      ],
    );
    await releaseKnowRank(v.knowRank, id);
    res.json({ ok: true });
  } catch (e) {
    if (e.code === "ER_DUP_ENTRY")
      return res.status(409).json({ error: "同じnote記事は登録済みです。" });
    throw e;
  }
});
admin.put("/articles/:id", async (req, res) => {
  const [current] = await query(
    "SELECT source,source_image_url FROM articles WHERE id=?",
    [req.params.id],
  );
  if (!current)
    return res.status(404).json({ error: "記事が見つかりません。" });
  // WordPress の記事は、タイトル・本文・画像・投稿日を WordPress 側で直す。ここでは分類と表示だけ変える
  if (current.source === "wp") {
    const v = wpArticleSchema.parse(req.body);
    if (v.featured && (await featuredFull(req.params.id)))
      return res.status(409).json({ error: FEATURED_FULL });
    // 見出し画像：アップロードした画像は image_status='manual' にして、次の取り込みで上書きしない。
    // 「WordPress の画像に戻す」は、WordPress のアイキャッチ画像をその場で取り直す
    let image = "";
    const imageArgs = [];
    if (v.imageUrl) {
      image = ",image_url=?,image_status='manual'";
      imageArgs.push(v.imageUrl);
    } else if (v.resetImage) {
      const src = current.source_image_url || "";
      const url = src ? await wpFeaturedImage(src) : "";
      image = ",image_url=?,image_status=?";
      imageArgs.push(url, url ? "stored" : src ? "failed" : "none");
    }
    const r = await query(
      `UPDATE articles SET industry=?,activity_kind=?,news_kind=?,article_type=?,visible=?,featured=?,know_rank=?,author_ref=?,feature_note=?,manual_tags=1,classification_status='manual'${image},revision=revision+1 WHERE id=? AND revision=?`,
      [
        v.industry,
        v.activityKind,
        v.newsKind,
        v.type,
        v.visible,
        v.featured,
        v.knowRank,
        v.authorRef,
        v.featureNote,
        ...imageArgs,
        req.params.id,
        v.revision,
      ],
    );
    if (!r.affectedRows)
      return res.status(409).json({
        error: "記事が別の編集者に更新されました。再読み込みしてください。",
      });
    await releaseKnowRank(v.knowRank, req.params.id);
    return res.json({ ok: true });
  }
  const v = articleSchema.parse(req.body);
  if (v.revision === undefined)
    return res.status(400).json({ error: "記事版が必要です。" });
  if (v.featured && (await featuredFull(req.params.id)))
    return res.status(409).json({ error: FEATURED_FULL });
  const image = v.imageUrl ? await storeImageUrl(v.imageUrl) : "";
  try {
    const r = await query(
      "UPDATE articles SET note_url=?,title=?,intro_text=?,image_url=?,published_at=?,industry=?,activity_kind=?,news_kind=?,article_type=?,visible=?,featured=?,know_rank=?,feature_note=?,manual_tags=1,classification_status=?,revision=revision+1 WHERE id=? AND revision=?",
      [
        v.noteUrl,
        v.title,
        v.lead,
        image,
        v.publishedAt,
        v.industry,
        v.activityKind,
        v.newsKind,
        v.type,
        v.visible,
        v.featured,
        v.knowRank,
        v.featureNote,
        "manual",
        req.params.id,
        v.revision,
      ],
    );
    if (!r.affectedRows)
      return res.status(409).json({
        error: "記事が別の編集者に更新されました。再読み込みしてください。",
      });
    await releaseKnowRank(v.knowRank, req.params.id);
    res.json({ ok: true });
  } catch (e) {
    if (e.code === "ER_DUP_ENTRY")
      return res.status(409).json({ error: "note URLが登録済みです。" });
    throw e;
  }
});
// 記事の削除：サイトと編集画面の一覧から消す。行は「削除済み」の印として残す
// （WordPress・note の取り込みは記事番号・URL で照合するので、行を消すと次の取り込みでまた出てくるため）
admin.delete("/articles/:id", async (req, res) => {
  const r = await query(
    "UPDATE articles SET visible=0,featured=0,know_rank=NULL,manual_tags=1,classification_status='deleted',revision=revision+1 WHERE id=? AND classification_status<>'deleted'",
    [String(req.params.id).slice(0, 36)],
  );
  if (!r.affectedRows)
    return res.status(404).json({ error: "記事が見つかりません。" });
  res.json({ ok: true });
});
admin.post("/rss/sync", async (req, res) => res.json(await syncRss()));
admin.post("/rss/enrich", async (req, res) => res.json(await enrichPending()));
admin.post("/import", async (req, res) => {
  const { urls } = z
    .object({ urls: z.array(z.string().max(512)).min(1).max(5) })
    .strict()
    .parse(req.body);
  const result = [];
  for (const url of urls)
    try {
      result.push({ url, ...(await importNote(url)) });
    } catch {
      result.push({
        url,
        error: "取得できませんでした。記事登録フォームで登録してください。",
      });
    }
  res.json({ results: result });
});
admin.get("/metrics", async (req, res) => res.json(await metrics()));
admin.get("/users", requireAdmin, async (req, res) =>
  res.json({
    users: await query(
      "SELECT open_id AS openId,name,role,active FROM users ORDER BY FIELD(role,'admin','editor','viewer'),active DESC,name",
    ),
    invites: await query(
      "SELECT email_hash AS id,created_at AS createdAt FROM role_invites",
    ),
  }),
);
admin.post("/users", requireAdmin, async (req, res) => {
  const { email } = z
    .object({ email: z.string().email().max(254) })
    .strict()
    .parse(req.body);
  const hash = emailHash(email);
  await query(
    "INSERT INTO role_invites (email_hash,created_by) VALUES (?,?) ON DUPLICATE KEY UPDATE created_by=VALUES(created_by)",
    [hash, req.user.openId],
  );
  await query(
    "UPDATE users SET role='editor',active=1 WHERE email_hash=? AND role IN ('editor','viewer')",
    [hash],
  );
  res.json({ ok: true });
});
admin.delete("/users/:id", requireAdmin, async (req, res) => {
  const r = await query(
    "UPDATE users SET active=0,role='viewer' WHERE open_id=? AND role<>'admin'",
    [req.params.id],
  );
  if (!r.affectedRows)
    return res.status(409).json({ error: "管理者は削除できません。" });
  const rows = await query("SELECT email_hash FROM users WHERE open_id=?", [
    req.params.id,
  ]);
  if (rows[0]?.email_hash)
    await query("DELETE FROM role_invites WHERE email_hash=?", [
      rows[0].email_hash,
    ]);
  await query("DELETE FROM sessions WHERE open_id=?", [req.params.id]);
  res.json({ ok: true });
});
// 権限を解除した人（または権限のないまま一度ログインした人）を一覧から消す。
// 編集中の人や管理者は消せない。再びログインすると「権限なし」として再表示される。
admin.delete("/users/:id/record", requireAdmin, async (req, res) => {
  const r = await query(
    "DELETE FROM users WHERE open_id=? AND role<>'admin' AND (active=0 OR role='viewer')",
    [req.params.id],
  );
  if (!r.affectedRows)
    return res.status(409).json({
      error:
        "編集権限のある人は削除できません。先に「権限を解除」してください。",
    });
  res.json({ ok: true });
});
admin.delete("/invites/:id", requireAdmin, async (req, res) => {
  await query("DELETE FROM role_invites WHERE email_hash=?", [req.params.id]);
  res.json({ ok: true });
});
// 届いたお問い合わせ（個人情報なので管理者だけ。受付から6か月で自動で消える）
admin.get("/mail", requireAdmin, async (req, res) => {
  res.set("Cache-Control", "private, no-store");
  const rows = await query(
    "SELECT c.id,c.payload,c.created_at,c.expires_at,GROUP_CONCAT(CONCAT(o.kind,':',o.status)) AS mail FROM contacts c LEFT JOIN mail_outbox o ON o.contact_id=c.id WHERE c.expires_at>UTC_TIMESTAMP() GROUP BY c.id ORDER BY c.created_at DESC LIMIT 100",
  );
  res.json({
    ready: mailReady(),
    contacts: rows.map((r) => {
      const p = parseJson(r.payload);
      const mail = Object.fromEntries(
        String(r.mail || "")
          .split(",")
          .filter(Boolean)
          .map((x) => x.split(":")),
      );
      return {
        id: r.id,
        createdAt: r.created_at,
        expiresAt: r.expires_at,
        kind: p.kind,
        company: p.company,
        name: p.name,
        email: p.email,
        phone: p.phone,
        message: p.message,
        mail,
      };
    }),
  });
});
admin.post("/maintenance", requireAdmin, async (req, res) =>
  res.json(await maintenance()),
);
admin.post("/mail/retry", requireAdmin, async (req, res) => {
  if (!mailReady())
    return res.status(409).json({
      error:
        "メールの送信設定（TBIZ_SMTP_USER・TBIZ_SMTP_PASSWORD・TBIZ_NOTIFY_EMAIL）が Render にありません。",
    });
  res.json(await sendPending());
});
