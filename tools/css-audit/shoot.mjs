// 使い方: node shoot.mjs <出力フォルダ>
// 6ページ × 幅1280/375 × 動き（reduce=比較用で毎回同じ画像 / normal=目視用）
import { createRequire } from 'node:module'; const { chromium } = createRequire((process.env.PWROOT || '/usr/local/lib/node_modules') + '/x')('playwright');
import fs from 'node:fs';
const out = process.argv[2]; const port = process.argv[3] || '3000'; fs.mkdirSync(out, { recursive: true });
const pages = [['top','/'],['articles','/articles'],['about','/about'],['shinkan','/shinkan'],['contact','/contact'],['interviews','/interviews']];
const b = await chromium.launch();
for (const motion of ['reduce','no-preference']) for (const w of [1280,375]) for (const [name,url] of pages) {
  const ctx = await b.newContext({ viewport: { width: w, height: w === 375 ? 812 : 800 }, reducedMotion: motion, deviceScaleFactor: 1 });
  const p = await ctx.newPage();
  await p.goto(`http://localhost:${port}` + url, { waitUntil: 'networkidle' });
  // 画面に入ったら出る要素を全部出すため、少しずつ下までスクロールして戻る
  await p.evaluate(async () => { for (let y = 0; y < document.body.scrollHeight; y += 300) { scrollTo(0, y); await new Promise(r => setTimeout(r, 70)); } scrollTo(0, 0); });
  await p.waitForTimeout(motion === 'reduce' ? 800 : 3000);
  await p.screenshot({ path: `${out}/${motion}-${w}-${name}.png`, fullPage: true });
  await ctx.close();
}
await b.close();
console.log('done', out);
