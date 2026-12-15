/* G0 基线体检：性能红线 + 决策机会统计
 * 只读，不改游戏状态以外的任何东西。
 * 输出：FPS 中位数 / DC 峰值 / 决策面板出现次数 / 倒地次数 / 单局推进到的波次
 */
const { launch } = require("../tools/_env.cjs");

const sleep = ms => new Promise(r => setTimeout(r, ms));

(async () => {
  const b = await launch({ headless: true,
    args: ["--no-sandbox", "--enable-gpu", "--use-angle=d3d11", "--ignore-gpu-blocklist"] });
  const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
  const errs = [];
  p.on("pageerror", e => errs.push(String(e)));

  await p.goto("http://127.0.0.1:8099/index.html?autostart=1&v=" + Date.now(),
    { waitUntil: "domcontentloaded" });
  await sleep(3200);

  // 确认已进战斗
  const st0 = await p.evaluate(() => window.__audit.state());
  console.log("G0 开局:", JSON.stringify(st0));

  // ---- 造"6 敌人"稳态：清场后精确放 6 只，避免波次自然刷怪的随机性 ----
  await p.evaluate(() => {
    const S = window.__audit.raw;
    for (const e of S.enemies) e.dead = true;
    S.spawnTimerActive = true;            // 阻止空场触发 endWave
  });
  await sleep(300);
  await p.evaluate(() => {
    for (let i = 0; i < 6; i++) {
      const a = i / 6 * Math.PI * 2;
      window.__audit.spawn("swarm", Math.cos(a) * 9, Math.sin(a) * 9);
    }
  });
  await sleep(1200);

  // ---- 采样 6 秒：每 100ms 记一次 HUD 的 FPS 与 draw call ----
  const samples = [];
  for (let i = 0; i < 60; i++) {
    const s = await p.evaluate(() => ({
      fps: parseFloat((document.querySelector("#fpsVal") || {}).textContent) || 0,
      dc: (parseFloat(String((document.querySelector("#fpsDraw") || {}).textContent || "").replace(/[^0-9.]/g, "")) || 0),
      enemies: window.__audit.state().enemies
    }));
    samples.push(s);
    await sleep(100);
  }
  const fps = samples.map(s => s.fps).filter(v => v > 0).sort((a, b) => a - b);
  const dcs = samples.map(s => s.dc).filter(v => v > 0);
  const med = a => a.length ? a[Math.floor(a.length / 2)] : 0;
  const pct = (a, q) => a.length ? a[Math.min(a.length - 1, Math.floor(a.length * q))] : 0;

  console.log("G0 性能采样:", JSON.stringify({
    n: samples.length,
    fpsMed: med(fps), fpsP10: pct(fps, 0.1), fpsMin: fps[0], fpsMax: fps[fps.length - 1],
    dcPeak: dcs.length ? Math.max(...dcs) : 0, dcMed: med(dcs),
    enemiesMed: med(samples.map(s => s.enemies))
  }));

  // ---- 决策机会：数一局里 upgrade 面板出现次数 ----
  const dec = await p.evaluate(() => {
    const S = window.__audit.raw;
    return { buildCount: S.buildCount || 0, wave: S.wave, phase: S.phase };
  });
  console.log("G0 决策计数:", JSON.stringify(dec));

  // ---- 塔是否在攻击：放一座塔到敌人路径上，看它有没有产出伤害 ----
  const towerCheck = await p.evaluate(async () => {
    const S = window.__audit.raw;
    const before = S.enemies.filter(e => !e.dead).map(e => e.hp);
    await new Promise(r => setTimeout(r, 4000));
    const after = S.enemies.filter(e => !e.dead).map(e => e.hp);
    return { before: before.map(h => Math.round(h)), after: after.map(h => Math.round(h)),
             towers: S.towers.filter(t => !t.dead).length };
  });
  console.log("G0 塔攻击检查:", JSON.stringify(towerCheck));

  console.log("ERRORS:", errs.length ? errs.join(" | ") : "none");
  await b.close();
})().catch(e => { console.error("G0 脚本异常:", e.message); process.exit(1); });
