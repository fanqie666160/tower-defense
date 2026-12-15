// hand_view.cjs —— 截取 hand_view.html 的六视图 + 读 bbox/朝向信息
const { launch, outDir } = require("./_env.cjs");
const path = require("path");
const fs = require("fs");

(async () => {
  const W = parseInt(process.argv[2] || "1500", 10);
  const H = parseInt(process.argv[3] || "900", 10);
  const outName = process.argv[4] || "hand_view";
  const browser = await launch({ headless: true, viewport: { width: W, height: H } });
  const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
  page.on("console", (m) => console.log("[page]", m.type(), m.text()));
  page.on("pageerror", (e) => console.log("[err]", String(e)));
  await page.goto("http://127.0.0.1:8099/tools/hand_view.html", { waitUntil: "load", timeout: 60000 });
  await page.waitForFunction(() => !/loading/.test(document.getElementById("hud").textContent), { timeout: 60000 });
  await page.waitForTimeout(1200);
  const hud = await page.evaluate(() => document.getElementById("hud").textContent);
  console.log(hud);
  const dir = outDir("手部建模");
  const file = path.join(dir, outName + ".png");
  await page.screenshot({ path: file });
  console.log("SHOT", file);
  await browser.close();
})().catch((e) => { console.error("FAIL", e); process.exit(1); });