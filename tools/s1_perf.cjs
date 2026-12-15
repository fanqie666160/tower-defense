/* S1 性能探针：战斗中 DC 中位 + FPS（1.6s 采样） */
const { launch } = require("./_env.cjs");

(async () => {
  const b = await launch({ headless: true });
  const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
  await p.goto("http://127.0.0.1:8099/index.html", { waitUntil: "domcontentloaded" });
  await p.waitForTimeout(2200);
  await p.evaluate(() => { document.querySelector("#startBtn").click(); });
  await p.waitForTimeout(1200);
  await p.evaluate(() => { const a = window.__audit; if (a.weaponDraftOpen && a.weaponDraftOpen()) a.pickWeapon("rifle"); });
  await p.waitForTimeout(400);
  await p.evaluate(() => { const a = window.__audit; if (a.state().phase === "ally") a.pickAllySchool(0); });
  await p.waitForTimeout(900);
  // 灌 8 只怪进战斗，贴近真实场景
  await p.evaluate(() => {
    const a = window.__audit;
    for (let i = 0; i < 8; i++) a.spawn("swarm", (Math.random() - 0.5) * 20, 18 + Math.random() * 6);
  });
  await p.waitForTimeout(600);
  const fps = await p.evaluate(() => new Promise(res => {
    let n = 0; const t0 = performance.now();
    const tick = () => { n++; if (performance.now() - t0 < 1600) requestAnimationFrame(tick); else res(Math.round(n / 1.6)); };
    requestAnimationFrame(tick);
  }));
  const dc = await p.evaluate(() => new Promise(res => {
    const s = []; let i = 0;
    const t = setInterval(() => {
      s.push(window.__TD.drawCalls);
      if (++i >= 16) { clearInterval(t); s.sort((x, y) => x - y); res(s[8]); }
    }, 60);
  }));
  console.log("PERF: DC中位=" + dc + " FPS=" + fps + "（无头 swiftshader 环境）");
  await b.close();
})().catch(e => { console.error(e); process.exit(1); });
