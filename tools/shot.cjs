// shot.cjs —— 通用整页截图（用于 hand_fit 这类多宫格对比页）
// node tools/shot.cjs <url路径> <输出名> [宽] [高] [等待ms]
const { launch, outDir } = require("./_env.cjs");
const path = require("path");

(async () => {
  const urlPath = process.argv[2];
  const name = process.argv[3] || "shot";
  const W = parseInt(process.argv[4] || "2600", 10);
  const H = parseInt(process.argv[5] || "1800", 10);
  const wait = parseInt(process.argv[6] || "0", 10);
  const browser = await launch({ headless: true, viewport: { width: W, height: H } });
  const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
  page.on("pageerror", (e) => console.log("[err]", String(e)));
  page.on("console", (m) => { if (m.type() === "error") console.log("[page-err]", m.text()); });
  await page.goto("http://127.0.0.1:8099" + urlPath, { waitUntil: "load", timeout: 60000 });
  try { await page.waitForFunction(() => window.__READY === true, { timeout: 90000 }); } catch (e) { console.log("[warn] __READY timeout"); }
  await page.waitForTimeout(wait || 800);
  const dir = outDir("手部建模");
  const file = path.join(dir, name + ".png");
  await page.screenshot({ path: file, fullPage: true });
  console.log("SHOT", file);
  await browser.close();
})().catch((e) => { console.error("FAIL", e); process.exit(1); });