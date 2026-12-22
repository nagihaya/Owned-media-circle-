import { z } from "zod";
// メンバーブログ：メンバーが書く日々の記事（ホームの「最新の記事」の下に出す）
// ニュース：団体からのお知らせ（ホームのいちばん上の「News」に出す。WordPress ではカテゴリー「ニュース」を付ける）
export const TYPES = [
  "インタビュー",
  "活動記録",
  "ビジネス知識",
  "メンバーブログ",
  "ニュース",
];
// 活動記録の「コンテンツ」（記事タイプが活動記録のときだけ使う）
export const ACTIVITY_KINDS = ["ビジコン", "ポップアップ", "通常活動"];
// ニュースの「種類」（記事タイプがニュースのときだけ使う。ホームの News のカードに色付きのラベルで出す）
export const NEWS_KINDS = ["お知らせ", "イベント", "受賞", "メディア掲載"];
// 旧タイプ名（URLや古いデータ）→ 新タイプ名
export const LEGACY_TYPES = {
  経営者インタビュー: "インタビュー",
  若手社員インタビュー: "インタビュー",
  座談会: "活動記録",
  // WordPress のカテゴリー名を英語や「お知らせ」にした場合もニュースにする
  News: "ニュース",
  NEWS: "ニュース",
  お知らせ: "ニュース",
};
export const INDUSTRIES = [
  "IT・SaaS",
  "メーカー",
  "金融",
  "コンサル",
  "人材",
  "その他",
];
const enumNullable = (values) => z.enum(values).nullable();
export function safeUrl(value, { note = false, relative = false } = {}) {
  if (
    relative &&
    /^\/(?!\/)[a-zA-Z0-9/_.,%-]*(\?[a-zA-Z0-9_.,%=&+-]*)?$/.test(value)
  )
    return value;
  const u = new URL(value);
  if (u.protocol !== "https:" || u.username || u.password || u.port)
    throw new Error("HTTPSのURLを入力してください。");
  if (note && u.hostname !== "note.com")
    throw new Error("note.comの記事URLを入力してください。");
  if (note && !/^\/[^/]+\/n\/n[a-zA-Z0-9]+\/?$/.test(u.pathname))
    throw new Error("note記事本体のURLを入力してください。");
  u.hash = "";
  if (note) {
    u.search = "";
    u.pathname = u.pathname.replace(/\/$/, "");
  }
  return u.href;
}
const webUrl = z
  .string()
  .max(512)
  .refine((v) => {
    try {
      safeUrl(v, { relative: true });
      return true;
    } catch {
      return false;
    }
  }, "安全なHTTPS URLまたはサイト内パスが必要です");
export const settingSchema = z
  .object({
    siteName: z.string().trim().min(1).max(40),
    subtitle: z.string().trim().max(80),
    org: z.string().trim().min(1).max(240),
    noteUrl: webUrl,
    tbizUrl: webUrl,
    instagramUrl: z
      .string()
      .url()
      .max(512)
      .refine((v) => {
        try {
          safeUrl(v);
          return new URL(v).hostname === "www.instagram.com";
        } catch {
          return false;
        }
      }, "InstagramのURLは https://www.instagram.com/アカウント名 の形で入力してください。"),
    xUrl: z
      .string()
      .trim()
      .max(512)
      .refine((v) => {
        if (v === "") return true;
        try {
          safeUrl(v);
          return [
            "x.com",
            "www.x.com",
            "twitter.com",
            "www.twitter.com",
          ].includes(new URL(v).hostname);
        } catch {
          return false;
        }
      }, "XのURLは https://x.com/アカウント名 の形で入力してください（空欄なら非表示）。"),
    introLabel: z.string().trim().max(40).default(""),
    introImageAlt: z.string().trim().max(120).default(""),
    shinkanFaq: z.string().trim().max(6000).default(""),
    // 新歓ページ：代表メッセージ・1年の流れ・数字・活動紹介・入会までの流れ（空欄の欄は表示しない）
    shinkanCatch: z.string().trim().max(40).default(""),
    shinkanMsgText: z.string().trim().max(1200).default(""),
    shinkanMsgName: z.string().trim().max(40).default(""),
    shinkanMsgRole: z.string().trim().max(40).default(""),
    shinkanPace: z.string().trim().max(120).default(""),
    shinkanYear: z.string().trim().max(2000).default(""),
    shinkanNumbers: z.string().trim().max(1000).default(""),
    shinkanRatios: z.string().trim().max(1500).default(""),
    shinkanSteps: z.string().trim().max(1500).default(""),
    lineUrl: z
      .string()
      .trim()
      .max(512)
      .refine((v) => {
        if (v === "") return true;
        try {
          safeUrl(v);
          return (
            new URL(v).protocol === "https:" &&
            ["line.me", "lin.ee", "page.line.me", "liff.line.me"].includes(
              new URL(v).hostname,
            )
          );
        } catch {
          return false;
        }
      }, "LINEのURLは https://lin.ee/… または https://line.me/… の形で入力してください（空欄なら非表示）。")
      .default(""),
    aboutLead: z.string().trim().max(300).default(""),
    aboutMessage: z.string().trim().max(800).default(""),
    aboutHistory: z.string().trim().max(3000).default(""),
    // 「T-Bizとは？」のメンバー数（数字だけ・空欄なら非表示）と、いつ時点か
    memberCount: z
      .string()
      .trim()
      .regex(
        /^\d{0,5}$/,
        "メンバー数は半角数字で入力してください（空欄なら非表示）。",
      )
      .default(""),
    memberAsOf: z.string().trim().max(40).default(""),
    joinTitle: z.string().trim().max(40).default(""),
    joinText: z.string().trim().max(300).default(""),
    joinUrl: webUrl.or(z.literal("")).default(""),
    introCatch: z.string().trim().max(60).default(""),
    introText: z.string().trim().max(300).default(""),
    homeStats: z.string().trim().max(1000).default(""),
    homeTimeline: z.string().trim().max(2000).default(""),
    searchKeywords: z.string().trim().max(400).default(""),
    response: z.string().trim().min(1).max(40),
    contact: z.string().trim().max(240),
    policyDate: z
      .string()
      .refine((v) => v === "" || /^\d{4}-\d{2}-\d{2}$/.test(v)),
    revision: z.number().int().positive(),
  })
  .strict();
export const articleSchema = z
  .object({
    title: z.string().trim().min(1).max(240),
    lead: z.string().trim().max(2000),
    noteUrl: z
      .string()
      .max(512)
      .refine((v) => {
        try {
          safeUrl(v, { note: true });
          return true;
        } catch {
          return false;
        }
      }, "note記事本体のHTTPS URLを入力してください")
      .transform((v) => safeUrl(v, { note: true })),
    publishedAt: z
      .string()
      .datetime({ offset: true })
      .transform((v) => new Date(v)),
    type: enumNullable(TYPES),
    industry: enumNullable(INDUSTRIES).default(null),
    activityKind: enumNullable(ACTIVITY_KINDS).default(null),
    newsKind: enumNullable(NEWS_KINDS).default(null),
    visible: z.boolean(),
    featured: z.boolean().default(false),
    knowRank: z.number().int().min(1).max(3).nullable().default(null),
    // オウンドメディアのページのスライドで、写真の下に出す説明（空なら出さない）
    featureNote: z.string().trim().max(120).default(""),
    imageUrl: webUrl.or(z.literal("")),
    revision: z.number().int().nonnegative().optional(),
  })
  .strict()
  .transform(articleTags);
// WordPress から取り込んだ記事の編集（分類と表示だけ。ほかの項目は送られてきても使わない）
export const wpArticleSchema = z
  .object({
    type: enumNullable(TYPES),
    industry: enumNullable(INDUSTRIES).default(null),
    activityKind: enumNullable(ACTIVITY_KINDS).default(null),
    newsKind: enumNullable(NEWS_KINDS).default(null),
    visible: z.boolean(),
    featured: z.boolean().default(false),
    knowRank: z.number().int().min(1).max(3).nullable().default(null),
    // 見出し画像を差し替える（アップロード済みのパス）／WordPress の画像に戻す
    imageUrl: z
      .string()
      .regex(/^\/media\/[0-9a-f-]{36}\.webp$/)
      .optional(),
    resetImage: z.boolean().default(false),
    // 記事ページの下に出す著者（空＝自動、"-"＝出さない、それ以外は著者一覧の名前）
    authorRef: z.string().trim().max(40).default(""),
    // オウンドメディアのページのスライドで、写真の下に出す説明（空なら出さない）
    featureNote: z.string().trim().max(120).default(""),
    revision: z.number().int().nonnegative(),
  })
  .strip()
  .transform(articleTags);
// 業界はインタビューだけ、コンテンツは活動記録だけ、ニュースの種類はニュースだけに付ける
export function articleTags(v) {
  return {
    ...v,
    industry: v.type === "インタビュー" ? (v.industry ?? null) : null,
    activityKind: v.type === "活動記録" ? (v.activityKind ?? null) : null,
    newsKind: v.type === "ニュース" ? (v.newsKind ?? null) : null,
  };
}
export const contactSchema = z
  .object({
    kind: z.enum(["取材依頼", "協賛相談", "その他"]),
    company: z.string().trim().min(1).max(160),
    name: z.string().trim().min(1).max(100),
    email: z.string().email().max(254),
    phone: z
      .string()
      .trim()
      .regex(/^[+0-9()\-\s]{8,30}$/, "電話番号を確認してください"),
    message: z.string().trim().min(1).max(5000),
    consent: z.literal(true),
    website: z.string().max(0),
    requestId: z.string().uuid(),
  })
  .strict();
export const nullableValue = (v) => (v === "" ? null : v);
export function sortByPublished(items, direction = "new") {
  return [...items].sort((a, b) => {
    const n = new Date(a.publishedAt) - new Date(b.publishedAt);
    const c =
      new Date(a.createdAt || a.publishedAt) -
      new Date(b.createdAt || b.publishedAt);
    return (
      (direction === "old" ? 1 : -1) *
      (n || c || String(a.id).localeCompare(String(b.id)))
    );
  });
}
