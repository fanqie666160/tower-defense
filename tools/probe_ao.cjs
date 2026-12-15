/* probe_ao：静态主菜单机位下，high(GTAO) / mid(SSAO) / low(关闭) 三档同帧对照，用于调 AO 强度
 * 跑法：node tools/probe_ao.cjs（需先起 serve.cjs 8099）
 */
const path = require("path");
const { launch, outDir } = require("./_env.cjs");
const OUT = outDir(path.join("场景美化", "round2_probe"));
const URL = "http://127.0.0.1:8099/index.html";
(async () => {
  const b = await launch({ headless: true });
  const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
  const errs = [];
  p.on("pageerror", e => errs.push(String(e)));
  await p.goto(URL + "?v=" + Date.now(), { waitUntil: "domcontentloaded" });
  await p.waitForTimeout(5200);
  await p.evaluate(() => { const ve = document.querySelector(".menu-veil"); if (ve) ve.style.display = "none"; const mp = document.querySelector(".menu-panel"); if (mp) mp.style.display = "none"; });
  await p.waitForTimeout(300);
  for (const q of ["high", "mid", "low"]) {
    await p.evaluate(q => window.__TD.applyQuality(q), q);
    await p.waitForTimeout(1400);
    await p.screenshot({ path: path.join(OUT, "ao_" + q + ".png"), timeout: 40000 });
    console.log("SHOT", q, JSON.stringify(await p.evaluate(() => window.__TD.postfx)));
  }
  await p.evaluate(() => window.__TD.applyQuality("high"));
  console.log("ERRORS:", errs.length ? errs.join(" | ") : "none");
  await b.close();
  process.exit(errs.length ? 2 : 0);
})().catch(e => { console.error("probe_ao 异常:", e.message); process.exit(1); });