import test from "node:test";
import assert from "node:assert/strict";
import {
  sanitizeBody,
  classifyTerms,
  termsText,
  decodeEntities,
  textOf,
  normalizeWpSite,
  wpErrorMessage,
} from "../server/wp.mjs";
import { wpArticleSchema } from "../server/validation.mjs";
import { mapArticle, cleanSeries, DEFAULT_SERIES } from "../server/db.mjs";

test("WordPress body keeps structure but drops scripts, styles and unsafe links", () => {
  const html = sanitizeBody(
    '<h1 style="color:red">見出し</h1><p class="has-text-color" style="font-family:x">本文<script>alert(1)</script><a href="javascript:alert(1)">x</a><a href="https://example.com" onclick="x()">外部</a></p><img src="http://example.com/a.jpg" onerror="x()"><img src="https://example.com/b.jpg" srcset="y 2x"><iframe src="https://evil.example/x"></iframe><iframe src="https://www.youtube.com/embed/abc"></iframe><p> </p>',
  );
  assert.match(html, /<h2>見出し<\/h2>/);
  assert.doesNotMatch(
    html,
    /style=|class=|script|onclick|onerror|srcset|javascript|evil|http:\/\/example/,
  );
  assert.match(
    html,
    /<a href="https:\/\/example.com" target="_blank" rel="noopener noreferrer">外部<\/a>/,
  );
  assert.match(
    html,
    /<img src="https:\/\/example.com\/b.jpg" loading="lazy" decoding="async" \/>/,
  );
  assert.match(
    html,
    /<iframe src="https:\/\/www.youtube.com\/embed\/abc"[^>]*title="動画"/,
  );
  assert.doesNotMatch(html, /<p>\s*<\/p>/);
});

test("WordPress titles and excerpts become plain text", () => {
  assert.equal(
    decodeEntities("&#8220;T-Biz&#8221; &amp; &hellip;"),
    "“T-Biz” & …",
  );
  assert.equal(
    textOf("<p>冒頭の&nbsp;文章 [&hellip;]</p>\n"),
    "冒頭の 文章 […]",
  );
});

test("WordPress categories map to this site's article tags", () => {
  assert.deepEqual(classifyTerms(["インタビュー", "金融", "ビジコン"]), {
    type: "インタビュー",
    industry: "金融",
    activityKind: null,
    newsKind: null,
  });
  assert.deepEqual(classifyTerms(["活動記録", "ポップアップ"]), {
    type: "活動記録",
    industry: null,
    activityKind: "ポップアップ",
    newsKind: null,
  });
  assert.equal(classifyTerms(["未分類"]).type, null);
  // カテゴリー「ニュース」（または News・お知らせ）はホームの News に出すニュースになる
  assert.equal(classifyTerms(["ニュース"]).type, "ニュース");
  assert.equal(classifyTerms(["News"]).type, "ニュース");
  assert.equal(classifyTerms(["お知らせ"]).type, "ニュース");
  // ニュースの種類（子カテゴリー）はラベルになり、子カテゴリーだけでもニュースになる
  assert.deepEqual(classifyTerms(["ニュース", "受賞"]), {
    type: "ニュース",
    industry: null,
    activityKind: null,
    newsKind: "受賞",
  });
  assert.equal(classifyTerms(["メディア掲載"]).type, "ニュース");
  // ニュース以外の記事には種類を付けない
  assert.equal(classifyTerms(["活動記録", "イベント"]).newsKind, null);
  // 子カテゴリーだけでも親の種類が決まる
  assert.deepEqual(classifyTerms(["ビジコン"]), {
    type: "活動記録",
    industry: null,
    activityKind: "ビジコン",
    newsKind: null,
  });
  assert.deepEqual(classifyTerms(["金融"]), {
    type: "インタビュー",
    industry: "金融",
    activityKind: null,
    newsKind: null,
  });
});

test("WordPress site name is normalized and validated", () => {
  assert.equal(
    normalizeWpSite(" https://TBiz.wordpress.com/wp-admin "),
    "tbiz.wordpress.com",
  );
  assert.equal(normalizeWpSite("123456"), "123456");
  assert.equal(normalizeWpSite(""), "");
  assert.throws(() => normalizeWpSite("tbiz/../x?y"));
  assert.throws(() => normalizeWpSite("localhost"));
  assert.match(wpErrorMessage({ status: 403 }), /連携/);
});

test("WordPress articles link inside this site; note articles open note", () => {
  const base = {
    id: "a",
    title: "t",
    intro_text: "",
    note_url: "https://note.com/x/n/n1",
    published_at: new Date(),
    created_at: new Date(),
  };
  const wp = mapArticle({ ...base, source: "wp", wp_id: 42 });
  assert.equal(wp.href, "/posts/42");
  assert.equal(wp.external, false);
  const note = mapArticle({ ...base, source: "note", wp_id: null });
  assert.equal(note.href, "/go/a");
  assert.equal(note.external, true);
});

test("WordPress article edit only accepts tags and visibility", () => {
  const v = wpArticleSchema.parse({
    title: "ignored",
    noteUrl: "https://example.com",
    type: "ビジネス知識",
    industry: "金融",
    activityKind: null,
    visible: true,
    featured: false,
    knowRank: 2,
    revision: 3,
  });
  assert.equal(v.title, undefined);
  assert.equal(v.industry, null);
  assert.equal(v.knowRank, 2);
});

test("WordPress token is stored encrypted and only readable with the same key", async () => {
  const { sealToken, openToken } = await import("../server/wp.mjs");
  const before = process.env.TBIZ_SESSION_SECRET;
  process.env.TBIZ_SESSION_SECRET = "a".repeat(40);
  const sealed = sealToken("secret-token-123");
  assert.doesNotMatch(sealed, /secret-token/);
  assert.equal(openToken(sealed), "secret-token-123");
  assert.equal(openToken(sealed.slice(0, -2) + "xx"), "");
  process.env.TBIZ_SESSION_SECRET = "b".repeat(40);
  assert.equal(openToken(sealed), "");
  process.env.TBIZ_SESSION_SECRET = before;
});

test("WordPress OAuth URL and code exchange", async () => {
  const { authorizeUrl, exchangeCode } = await import("../server/wp.mjs");
  process.env.TBIZ_WP_CLIENT_ID = "123";
  process.env.TBIZ_WP_CLIENT_SECRET = "s";
  const u = new URL(
    authorizeUrl({
      redirectUri: "https://www.t-biztus.com/api/admin/wp/callback",
      state: "st",
      site: "tbiz.wordpress.com",
    }),
  );
  assert.equal(
    u.origin + u.pathname,
    "https://public-api.wordpress.com/oauth2/authorize",
  );
  assert.equal(u.searchParams.get("blog"), "tbiz.wordpress.com");
  assert.equal(u.searchParams.get("response_type"), "code");
  let sent;
  const ok = await exchangeCode(
    { code: "c", redirectUri: "r" },
    async (url, init) => {
      sent = { url, body: String(init.body) };
      return new Response(
        JSON.stringify({ access_token: "tok", blog_url: "https://x" }),
        { status: 200 },
      );
    },
  );
  assert.equal(ok.token, "tok");
  assert.equal(sent.url, "https://public-api.wordpress.com/oauth2/token");
  assert.match(sent.body, /grant_type=authorization_code/);
  await assert.rejects(
    exchangeCode(
      { code: "c", redirectUri: "r" },
      async () => new Response('{"error":"invalid_grant"}', { status: 400 }),
    ),
  );
  delete process.env.TBIZ_WP_CLIENT_ID;
  delete process.env.TBIZ_WP_CLIENT_SECRET;
});

test("WordPress terms are stored one per line for exact series matching", () => {
  assert.equal(
    termsText(["ビジネス知識", " 業界分析 ", "", "業界分析"]),
    "\nビジネス知識\n業界分析\n",
  );
  assert.equal(termsText([]), "\n\n");
});
test("series settings keep only named series with a tag", () => {
  assert.deepEqual(cleanSeries(undefined), DEFAULT_SERIES);
  assert.deepEqual(
    cleanSeries([
      { name: "業界研究", keyword: "業界研究", text: "説明" },
      { name: "OB訪問", keyword: "OB訪問" },
      { name: "タグなし", tag: " " },
      { name: "", tag: "豆知識" },
    ]),
    [
      { name: "業界研究", tag: "業界分析", text: "説明" },
      { name: "OB訪問", tag: "OB訪問", text: "" },
    ],
  );
});
