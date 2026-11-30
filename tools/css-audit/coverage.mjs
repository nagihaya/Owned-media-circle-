// CSS のうち、実際に要素に当たったルールの割合を調べる（公開ページ・新歓・編集画面・ログイン、幅1280/375）
import { createRequire } from "node:module";
import fs from "node:fs";
import { randomBytes } from "node:crypto";
const root = process.argv[2], S = process.argv[3];
const req = createRequire(root + "/package.json");
const { SignJWT } = req("jose");
const pw = createRequire(process.env.PWROOT + "/x")("playwright");
const { query, close } = await import(root + "/server/db.mjs");
const { digest } = await import(root + "/server/auth.mjs");
const jti = randomBytes(32).toString("hex");
await query("INSERT INTO sessions (jti,open_id,expires_at) VALUES (?,?,DATE_ADD(UTC_TIMESTAMP(),INTERVAL 1 HOUR))", [digest(jti), "local:admin"]);
const jwt = await new SignJWT({ openId: "local:admin", appId: "tbiz-media", jti }).setProtectedHeader({ alg: "HS256" }).setExpirationTime("1h").sign(new TextEncoder().encode(process.env.TBIZ_SESSION_SECRET));
const b = await pw.chromium.launch();
const used = {};
const texts = {};
const pages = ["/", "/articles", "/interviews", "/knowledge", "/articles?type=" + encodeURIComponent("活動記録"), "/about", "/contact", "/recruit", "/policy", "/shinkan", "/nope-404"];
async function run(width, url, admin) {
  const ctx = await b.newContext({ viewport: { width, height: 800 } });
  if (admin) await ctx.addCookies([{ name: "webdev_app_session", value: jwt, domain: "127.0.0.1", path: "/" }]);
  const p = await ctx.newPage();
  await p.coverage.startCSSCoverage();
  await p.goto((admin ? "http://127.0.0.1:3000" : "http://localhost:3000") + url, { waitUntil: "networkidle" });
  await p.evaluate(async () => {
    for (let y = 0; y < document.body.scrollHeight; y += 400) {
      scrollTo(0, y);
      await new Promise((r) => setTimeout(r, 40));
    }
  });
  if (admin) for (const a of await p.$$(".admin-tabs a")) { await a.click(); await p.waitForTimeout(150); }
  for (const sel of [".menu-toggle", ".nav-pills-toggle"]) {
    const el = await p.$(sel);
    if (el && (await el.isVisible())) { await el.click().catch(() => {}); await p.waitForTimeout(150); }
  }
  const cov = await p.coverage.stopCSSCoverage();
  for (const c of cov) {
    const f = c.url.split("/").pop().split("?")[0];
    if (!/\.css$/.test(f)) continue;
    texts[f] = c.text;
    (used[f] ||= []).push(...c.ranges.map((r) => [r.start, r.end]));
  }
  await ctx.close();
}
for (const w of [1280, 375]) {
  for (const u of pages) await run(w, u, false);
  await run(w, "/admin", true);
  await run(w, "/admin", false);
}
for (const [f, rs] of Object.entries(used)) {
  rs.sort((a, b) => a[0] - b[0]);
  const m = [];
  for (const r of rs) {
    if (m.length && r[0] <= m[m.length - 1][1]) m[m.length - 1][1] = Math.max(m[m.length - 1][1], r[1]);
    else m.push([...r]);
  }
  const u = m.reduce((s, r) => s + r[1] - r[0], 0);
  console.log(f, "当たったルールの割合", ((u / texts[f].length) * 100).toFixed(1) + "%", texts[f].length + "B");
  fs.writeFileSync(S + "/css0/cov-" + f + ".json", JSON.stringify(m));
}
await b.close();
await close();
