// 編集画面（全タブ）とログイン画面を撮影する。使い方:
//   PWROOT=$(npm root -g) node tools/css-audit/shoot-admin.mjs "$PWD" <出力フォルダ> [ポート]
import { createRequire } from "node:module";
import fs from "node:fs";
import { randomBytes } from "node:crypto";
const root = process.argv[2], out = process.argv[3], port = process.argv[4] || "3000";
fs.mkdirSync(out, { recursive: true });
const req = createRequire(root + "/package.json");
const { SignJWT } = req("jose");
const pw = createRequire((process.env.PWROOT || "/usr/local/lib/node_modules") + "/x")("playwright");
const { query, close } = await import(root + "/server/db.mjs");
const { digest } = await import(root + "/server/auth.mjs");
const jti = randomBytes(32).toString("hex");
await query("INSERT INTO sessions (jti,open_id,expires_at) VALUES (?,?,DATE_ADD(UTC_TIMESTAMP(),INTERVAL 1 HOUR))", [digest(jti), "local:admin"]);
const jwt = await new SignJWT({ openId: "local:admin", appId: "tbiz-media", jti }).setProtectedHeader({ alg: "HS256" }).setExpirationTime("1h").sign(new TextEncoder().encode(process.env.TBIZ_SESSION_SECRET));
const b = await pw.chromium.launch();
for (const w of [1280, 375]) {
  const ctx = await b.newContext({ viewport: { width: w, height: 800 }, reducedMotion: "reduce" });
  await ctx.addCookies([{ name: "webdev_app_session", value: jwt, domain: "127.0.0.1", path: "/" }]);
  const p = await ctx.newPage();
  await p.goto(`http://127.0.0.1:${port}/admin`, { waitUntil: "networkidle" });
  const tabs = await p.$$eval(".admin-tabs a", (as) => as.map((a) => a.getAttribute("href")));
  for (const t of tabs) {
    await p.click(`.admin-tabs a[href="${t}"]`);
    await p.waitForTimeout(400);
    // 中身が日時などで変わる欄は隠して比べる
    await p.addStyleTag({ content: "time, .date, [data-relative-time]{visibility:hidden}" });
    await p.screenshot({ path: `${out}/admin-${w}-${t.slice(1)}.png`, fullPage: true });
  }
  await ctx.close();
  const c2 = await b.newContext({ viewport: { width: w, height: 800 }, reducedMotion: "reduce" });
  const p2 = await c2.newPage();
  await p2.goto(`http://127.0.0.1:${port}/admin`, { waitUntil: "networkidle" });
  await p2.screenshot({ path: `${out}/login-${w}.png`, fullPage: true });
  await c2.close();
}
await b.close();
await close();
console.log("done", out);
