/* S1 诊断：测无头渲染 FPS（1s 内 RAF 计数）+ 步进 dt */
const { launch } = require("./_env.cjs");

(async () => {
  const b = await launch({ headless: true });
  const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
  await p.goto("http://127.0.0.1:8099/index.html", { waitUntil: "domcontentloaded" });
  await p.waitForTimeout(2200);
  await p.evaluate(() => { document.querySelector("#startBtn").click(); });
  await p.waitForTimeout(1200);
  await p.evaluate(() => { const a = window.__audit; if (a.weaponDraftOpen()) a.pickWeapon("rifle"); });
  await p.waitForTimeout(400);
  await p.evaluate(() => { const a = window.__audit; if (a.state().phase === "ally") a.pickAllySchool(0); });
  await p.waitForTimeout(800);
  const fps = await p.evaluate(() => new Promise(res => {
    let n = 0; const t0 = performance.now();
    const tick = () => { n++; if (performance.now() - t0 < 1000) requestAnimationFrame(tick); else res(n); };
    requestAnimationFrame(tick);
  }));
  const lastDt = await p.evaluate(() => window.__audit.raw.lastDt || (window.__TD && window.__TD.S && window.__TD.S.lastDt) || null);
  console.log("FPS(1s RAF) =", fps, " lastDt =", lastDt);
  await b.close();
})().catch(e => { console.error(e); process.exit(1); });
