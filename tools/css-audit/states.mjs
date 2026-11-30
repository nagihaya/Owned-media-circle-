// 操作したときの状態も含めて、全要素の計算値を記録する（!important を外す前後の比較用）
// 使い方: PWROOT=$(npm root -g) node tools/css-audit/states.mjs "$PWD" <出力JSON> [ポート]
import { createRequire } from "node:module";
import fs from "node:fs";
import { randomBytes } from "node:crypto";
const root = process.argv[2], out = process.argv[3], port = process.argv[4] || "3000";
const req = createRequire(root + "/package.json");
const { SignJWT } = req("jose");
const pw = createRequire((process.env.PWROOT || "/usr/local/lib/node_modules") + "/x")("playwright");
const { query, close } = await import(root + "/server/db.mjs");
const { digest } = await import(root + "/server/auth.mjs");
const jti = randomBytes(32).toString("hex");
await query("INSERT INTO sessions (jti,open_id,expires_at) VALUES (?,?,DATE_ADD(UTC_TIMESTAMP(),INTERVAL 1 HOUR))", [digest(jti), "local:admin"]);
const jwt = await new SignJWT({ openId: "local:admin", appId: "tbiz-media", jti }).setProtectedHeader({ alg: "HS256" }).setExpirationTime("1h").sign(new TextEncoder().encode(process.env.TBIZ_SESSION_SECRET));
const PROPS = ["display", "color", "border-top-color", "border-bottom-width", "border-top-width", "border-left-width", "border-top-left-radius", "max-width", "padding-left", "padding-right", "opacity", "font-weight", "transition-duration", "scroll-behavior", "position"];
const b = await pw.chromium.launch();
const result = {};
async function snap(p, key) {
  result[key] = await p.evaluate((PROPS) => {
    const path = (e) => { const a = []; for (let x = e; x && x.nodeType === 1; x = x.parentElement) { const i = x.parentElement ? [...x.parentElement.children].indexOf(x) : 0; a.unshift(x.tagName + i); } return a.join(">"); };
    const o = {};
    for (const e of document.querySelectorAll("body *")) { const cs = getComputedStyle(e); o[path(e)] = PROPS.map((k) => cs.getPropertyValue(k)).join("|"); }
    return o;
  }, PROPS);
}
const pages = ["/", "/articles", "/interviews", "/about", "/contact", "/recruit"];
for (const w of [1280, 1000, 375]) {
  for (const u of pages) {
    const ctx = await b.newContext({ viewport: { width: w, height: 800 }, reducedMotion: "reduce" });
    const p = await ctx.newPage();
    await p.goto(`http://127.0.0.1:${port}${u}`, { waitUntil: "networkidle" });
    await snap(p, `${w}${u}|通常`);
    if (u === "/" || u === "/about") {
      const pills = await p.$(".nav-pills");
      if (pills && (await pills.isVisible())) {
        await pills.hover(); await p.waitForTimeout(300); await snap(p, `${w}${u}|ナビにマウス`);
        await p.mouse.move(5, 700); await p.waitForTimeout(300);
        await p.evaluate(() => document.querySelector(".nav-pills a")?.focus()); await p.waitForTimeout(300); await snap(p, `${w}${u}|ナビをキーボードで選択`);
        await p.evaluate(() => document.activeElement?.blur());
        const t = await p.$(".nav-pills-toggle");
        if (t && (await t.isVisible())) { await t.click(); await p.mouse.move(5, 700); await p.waitForTimeout(300); await snap(p, `${w}${u}|ナビを開いた`); }
      }
      const mt = await p.$(".menu-toggle");
      if (mt && (await mt.isVisible())) { await mt.click(); await p.waitForTimeout(300); await snap(p, `${w}${u}|メニューを開いた`); }
    }
    await ctx.close();
  }
  const ctx = await b.newContext({ viewport: { width: w, height: 800 }, reducedMotion: "reduce" });
  await ctx.addCookies([{ name: "webdev_app_session", value: jwt, domain: "127.0.0.1", path: "/" }]);
  const p = await ctx.newPage();
  await p.goto(`http://127.0.0.1:${port}/admin`, { waitUntil: "networkidle" });
  for (const a of await p.$$eval(".admin-tabs a", (as) => as.map((x) => x.getAttribute("href")))) {
    await p.click(`.admin-tabs a[href="${a}"]`); await p.waitForTimeout(250); await snap(p, `${w}/admin${a}`);
  }
  await ctx.close();
}
fs.writeFileSync(out, JSON.stringify(result));
await b.close();
await close();
console.log("states", Object.keys(result).length);
