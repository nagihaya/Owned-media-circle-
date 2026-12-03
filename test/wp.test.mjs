import test from "node:test";
import assert from "node:assert/strict";
import {
  sanitizeBody,
  classifyTerms,
  decodeEntities,
  textOf,
  normalizeWpSite,
  wpErrorMessage,
} from "../server/wp.mjs";
import { wpArticleSchema } from "../server/validation.mjs";
import { mapArticle } from "../server/db.mjs";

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
  });
  assert.deepEqual(classifyTerms(["活動記録", "ポップアップ"]), {
    type: "活動記録",
    industry: null,
    activityKind: "ポップアップ",
  });
  assert.equal(classifyTerms(["未分類"]).type, null);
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
  assert.match(wpErrorMessage({ status: 403 }), /TBIZ_WP_TOKEN/);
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
