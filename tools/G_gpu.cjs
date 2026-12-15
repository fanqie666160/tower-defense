// G_gpu.cjs —— 真实显卡下的帧率采样（不用 swiftshader，走 Edge 真 GPU）
// 用法: node tools/G_gpu.cjs [宽] [高] [采样秒]
// 输出: JSON { renderer, fpsAvg, fpsP5, fpsMax, dc, samples }
const { launch, outDir } = require("./_env.cjs");
const fs = require("fs");
const path = require("path");

const W = parseInt(process.argv[2] || "1920", 10);
const H = parseInt(process.argv[3] || "1080", 10);
const SEC = parseFloat(process.argv[4] || "14");

(async () => {
  const browser = await launch({
    headless: false,
    args: ["--no-sandbox", "--ignore-gpu-blocklist", "--enable-gpu-rasterization"],
    viewport: { width: W, height: H },
  });
  const page = await browser.newPage({ viewport: { width: W, height: H } });
  const errs = [];
  page.on("pageerror", (e) => errs.push(String(e && e.message || e)));
  await page.goto("http://127.0.0.1:8099/index.html", { waitUntil: "load", timeout: 60000 });

  const info = await page.evaluate(() => {
    const c = document.createElement("canvas");
    const gl = c.getContext("webgl2") || c.getContext("webgl");
    if (!gl) return { renderer: "NO-WEBGL" };
    const dbg = gl.getExtension("WEBGL_debug_renderer_info");
    return {
      renderer: dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER),
      screen: window.screen.width + "x" + window.screen.height,
      dpr: window.devicePixelRatio,
      inner: window.innerWidth + "x" + window.innerHeight,
    };
  });

  // 进关卡
  try { await page.waitForSelector("#startBtn", { timeout: 20000 }); await page.click("#startBtn"); }
  catch (e) { /* 可能直接进关 */ }
  await page.waitForTimeout(2500);

  const samples = [];
  const t0 = Date.now();
  while (Date.now() - t0 < SEC * 1000) {
    const v = await page.evaluate(() => {
      const a = document.getElementById("fpsVal");
      const b = document.getElementById("fpsDraw");
      return { fps: a ? parseInt(a.textContent, 10) : NaN, dc: b ? b.textContent : "" };
    });
    if (Number.isFinite(v.fps) && v.fps > 0) samples.push(v.fps);
    await page.waitForTimeout(250);
  }
  samples.sort((a, b) => a - b);
  const avg = samples.length ? samples.reduce((a, b) => a + b, 0) / samples.length : 0;
  const p5 = samples.length ? samples[Math.floor(samples.length * 0.05)] : 0;
  const dc = await page.evaluate(() => (document.getElementById("fpsDraw") || {}).textContent || "");

  const dir = outDir("性能");
  const shot = path.join(dir, `gpu_${W}x${H}.png`);
  await page.screenshot({ path: shot });

  console.log(JSON.stringify({
    gpu: info, size: `${W}x${H}`,
    fpsAvg: Math.round(avg * 10) / 10, fpsP5: p5, fpsMax: samples[samples.length - 1] || 0,
    dc, n: samples.length, errs: errs.slice(0, 5), shot,
  }, null, 2));

  await browser.close();
})().catch((e) => { console.error("FAIL", e); process.exit(1); });