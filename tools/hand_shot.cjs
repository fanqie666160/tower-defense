// hand_shot.cjs —— 带参数进游戏第 1 关并截图（手部对位用）
// node tools/hand_shot.cjs "<query>" <输出名> [宽] [高]
const { launch, outDir } = require("./_env.cjs");
const path = require("path");

(async () => {
  const qs = process.argv[2] || "";
  const name = process.argv[3] || "hand_shot";
  const W = parseInt(process.argv[4] || "1600", 10);
  const H = parseInt(process.argv[5] || "1000", 10);
  const browser = await launch({
    headless: process.env.HS_HEADED !== "1",     // 默认无头：不再弹窗打扰用户
    args: ["--no-sandbox", "--ignore-gpu-blocklist", "--enable-gpu-rasterization", "--window-position=-32000,-32000"],
    viewport: { width: W, height: H }
  });
  const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: parseFloat(process.env.HS_DSF || "1") });
  page.on("pageerror", (e) => console.log("[err]", String(e && e.message || e)));
  page.on("console", (m) => { const t = m.text(); if (/RifleGLB|stitch|袖口/.test(t)) console.log("[c]", t.slice(0, 160)); });
  await page.goto("http://127.0.0.1:8099/index.html" + (qs ? "?" + qs : ""), { waitUntil: "load", timeout: 60000 });
  // 等手模就绪（glb 17MB，本地约 1~3s）
  try {
    await page.waitForFunction(() => window.Models && ((Models.rifleGLBState && Models.rifleGLBState().ready) || (Models.handGLBState && Models.handGLBState().ready)), { timeout: 45000 });
  } catch (e) { console.log("[warn] 武器 glb 未就绪"); }
  try { await page.waitForSelector("#startBtn", { timeout: 20000 }); await page.click("#startBtn"); } catch (e) {}
  await page.waitForTimeout(900);
  try { await page.keyboard.press("1"); } catch (e) {}     // 选 1 号武器（长枪）直接开打
  await page.waitForTimeout(1500);
  // 手是给步枪做的，强制切到 rifle 再截（__TD 是工程自带验收接口）
  try {
    const id = await page.evaluate(() => {
      if (window.__TD && window.__TD.forceWeapon) return window.__TD.forceWeapon('rifle');
      if (window.__audit && window.__audit.setWeapon) return window.__audit.setWeapon('rifle');
      return 'no-api';
    });
    console.log("[weapon]", id);
  } catch (e) { console.log("[weapon] fail", String(e)); }
  await page.waitForTimeout(1200);
  try { await page.keyboard.press("1"); } catch (e) {}     // 关掉"队友流派"选择
  await page.waitForTimeout(1000);
  try { await page.keyboard.press("1"); } catch (e) {}
  await page.waitForTimeout(1600);
  const dir = outDir("手部建模");
  const file = path.join(dir, name + ".png");
  await page.screenshot({ path: file });
  // 手部特写：默认给中右下（枪 + 手）区域；HS_CLIP="x,y,w,h" 可自定义（屏幕比例 0~1）
  const c = (process.env.HS_CLIP || "0.30,0.46,0.46,0.44").split(",").map(Number);
  const clip = {
    x: Math.round(W * c[0]), y: Math.round(H * c[1]),
    width: Math.round(W * c[2]), height: Math.round(H * c[3])
  };
  await page.screenshot({ path: path.join(dir, name + "_crop.png"), clip });
  console.log("SHOT", file);
  await browser.close();
})().catch((e) => { console.error("FAIL", e); process.exit(1); });