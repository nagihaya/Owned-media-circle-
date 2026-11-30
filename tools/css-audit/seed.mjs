// ローカル検証用のテストデータ（本番には入れない）
const root = process.argv[2];
const { query, close } = await import(root + "/server/db.mjs");
const { createRequire } = await import("node:module");
const sharp = createRequire(root + "/package.json")("sharp");
const { randomUUID } = await import("node:crypto");
async function img(label, bg, w = 1600, h = 1000) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="100%" height="100%" fill="${bg}"/><text x="50%" y="52%" font-size="${Math.round(h / 7)}" fill="#fff" fill-opacity="0.85" text-anchor="middle" font-family="sans-serif">${label}</text></svg>`;
  const bytes = await sharp(Buffer.from(svg)).webp({ quality: 80 }).toBuffer();
  const id = randomUUID();
  await query("INSERT INTO media (id,mime,bytes) VALUES (?,?,?)", [id, "image/webp", bytes]);
  return `/media/${id}.webp`;
}
await query("DELETE FROM media"); await query("DELETE FROM articles");
await query("INSERT IGNORE INTO users (open_id,name,role,active) VALUES ('local:admin','ローカル管理者','admin',1)");
const intro = await img("MEMBERS", "#9aa58c");
const colors = ["#c8a27a", "#6b8f71", "#4a6fa5", "#b5654a", "#8b80b0"];
const gallery = [];
for (let i = 0; i < 5; i++) gallery.push({ url: await img("活動 " + (i + 1), colors[i], i === 2 ? 1600 : 1000, 700), alt: `テスト写真${i + 1}` });
const thumb = await img("ARTICLE", "#1f5fa8", 1280, 720);
const arts = [
  ["インタビュー", "経営者に聞く", "金融", null, "", "2026-11-20"],
  ["インタビュー", "若手に聞く", "IT・SaaS", null, "", "2026-11-18"],
  ["活動記録", "座談会やりました", null, "ビジコン", "", "2026-11-15"],
  ["ビジネス知識", "ローカル記事", null, null, thumb, "2026-11-10"],
];
let n = 0;
for (const [type, title, industry, kind, image, date] of arts)
  await query("INSERT INTO articles (id,note_url,title,intro_text,image_url,published_at,industry,article_type,activity_kind,visible,classification_status) VALUES (?,?,?,?,?,?,?,?,?,1,'done')",
    [randomUUID(), `https://note.com/test/n/local${++n}`, title, "テスト用の冒頭文です。", image, date + " 10:00:00", industry, type, kind]);
const [row] = await query("SELECT data FROM site_settings WHERE id=1");
const d = typeof row.data === "string" ? JSON.parse(row.data) : row.data;
Object.assign(d, {
  introImageUrl: intro, introImageAlt: "テストのメンバー写真", gallery, xUrl: "https://x.com/tbiz_test",
  shinkanMembers: [
    { url: "", bubble: "テスト：ビジコンに挑戦したくて！", tags: ["テスト学科", "映画"], qa: [{ q: "好きな授業は？", a: "テスト回答" }] },
    { url: "", bubble: "テスト：企業の人に話を聞けるのが魅力", tags: ["テスト"], qa: [] },
    { url: "", bubble: "テスト：新しいことをやってみたかった", tags: [], qa: [] },
  ],
  shinkanFaq: "Q. テスト質問1（初心者でも大丈夫？）\nA. テスト回答の1行目です。\n2行目も表示されます。\n\nQ. テスト質問2\nA. テスト回答2",
  homeStats: "30 | 人 | メンバー（テスト）\n8 | 学科 | 所属学科（テスト）\n12 | 社 | 取材した企業（テスト）\n週1 | 回 | 定例（テスト）",
  homeTimeline: "4月 | 新歓 | 説明会（テスト）\n6月 | 企業取材 | インタビュー（テスト）\n9月 | 夏合宿\n11月 | 学園祭出店 | テスト\n2月 | 振り返り",
});
await query("UPDATE site_settings SET data=? WHERE id=1", [JSON.stringify(d)]);
console.log("seeded", { intro, gallery: gallery.length, articles: arts.length });
await close();
