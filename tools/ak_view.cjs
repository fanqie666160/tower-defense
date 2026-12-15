// ak_view.cjs —— 截 AK-74M arms 查看器六视图
// 用法: node tools/ak_view.cjs <outName> [query] [W] [H]
const { launch, outDir } = require("./_env.cjs");
const path = require("path");

(async () => {
  const outName = process.argv[2] || "ak_view";
  const query = process.argv[3] || "";
  const W = parseInt(process.argv[4] || "1500", 10);
  const H = parseInt(process.argv[5] || "900", 10);
  const browser = await launch({ headless: true, args: ["--no-sandbox", "--allow-file-access-from-files"] });
  const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
  page.on("console", (m) => { if (m.type() === "error") console.log("[page]", m.text().slice(0, 200)); });
  page.on("pageerror", (e) => console.log("[err]", String(e)));
  await page.goto("http://127.0.0.1:8099/tools/ak_view.html" + (query ? "?" + query : ""), { waitUntil: "load", timeout: 120000 });
  await page.waitForFunction(() => /meshes|FAIL/.test(document.getElementById("hud").textContent), { timeout: 120000 });
  await page.waitForTimeout(1200);
  const hud = await page.evaluate(() => document.getElementById("hud").textContent);
  console.log(hud);
  const dir = outDir("手臂素材调研");
  const file = path.join(dir, outName + ".png");
  await page.screenshot({ path: file });
  console.log("SHOT", file);
  await browser.close();
})().catch((e) => { console.error("FAIL", e); process.exit(1); });