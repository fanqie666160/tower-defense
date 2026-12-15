// grip_cmp.cjs —— 一次性把多组手部参数在"握把特写"同一取景下截出来
// node tools/grip_cmp.cjs name1=query1 name2=query2 ...
const { launch, outDir } = require("./_env.cjs");
const path = require("path");
const fs = require("fs");

(async () => {
  const items = process.argv.slice(2).map((s) => {
    const i = s.indexOf("=");
    return { name: s.slice(0, i), q: s.slice(i + 1) };
  });
  const W = 1600, H = 1000;
  const browser = await launch({
    headless: true,
    args: ["--no-sandbox", "--ignore-gpu-blocklist", "--enable-gpu-rasterization"],
    viewport: { width: W, height: H }
  });
  const dir = outDir("手部建模");
  for (const it of items) {
    const page = await browser.newPage({ viewport: { width: W, height: H } });
    await page.goto("http://127.0.0.1:8099/index.html?hdbg=1&" + it.q, { waitUntil: "load", timeout: 60000 });
    try {
      await page.waitForFunction(() => window.Models && Models.handGLBState && Models.handGLBState().ready, { timeout: 45000 });
    } catch (e) { console.log("[warn]", it.name, "handGLB not ready"); }
    await page.click("#startBtn").catch(() => {});
    await page.waitForTimeout(1600);
    await page.keyboard.press("1").catch(() => {});
    await page.waitForTimeout(800);
    await page.keyboard.press("1").catch(() => {});
    await page.waitForTimeout(800);
    await page.evaluate(() => window.__audit && __audit.setWeapon("rifle")).catch(() => {});
    await page.waitForTimeout(1100);
    const r = await page.evaluate(() => {
      const T = window.THREE;
      let root = null;
      window.__TD.scene.traverse((o) => { if (o.userData && o.userData.handGLB) root = o; });
      if (!root) return null;
      root.updateWorldMatrix(true, true);
      const v = root.localToWorld(new T.Vector3(0, -0.1125, 0.022));
      const pr = v.clone().project(window.__TD.camera);
      return { x: (pr.x * 0.5 + 0.5) * innerWidth, y: (-pr.y * 0.5 + 0.5) * innerHeight };
    });
    if (!r) { console.log("[skip]", it.name); await page.close(); continue; }
    const cw = 420, ch = 430;
    await page.screenshot({
      path: path.join(dir, "cmp_" + it.name + ".png"),
      clip: {
        x: Math.max(0, Math.min(W - cw, Math.round(r.x) - 150)),
        y: Math.max(0, Math.min(H - ch, Math.round(r.y) - 250)),
        width: cw, height: ch
      }
    });
    console.log("CMP", it.name, Math.round(r.x), Math.round(r.y));
    await page.close();
  }
  await browser.close();
})().catch((e) => { console.error("FAIL", e); process.exit(1); });