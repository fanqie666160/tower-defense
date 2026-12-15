/* P6 塔状态可视化 验收
 * 手册 6.3 的 7 条断言（第 7 条是回归，在外部跑），逐条对应：
 *   ① __audit.towerVisual(i) 返回 { hpBar, ratio, dormant, beamW }
 *   ② 打掉塔 50% 血 → 血条比例 ≈0.5
 *   ③ 造 6 座塔（上限 5）→ 第 6 座 dormant === true 且颜色变暗（材质亮度 ≈40%）
 *   ④ 光束半径随 linkBonus 变大（0 → 0.05，0.5 → 0.09）
 *   ⑤ 过载（攻速加成状态）触发 → 冒烟粒子数 >0，3 秒后归零
 *   ⑥ DC 增量 ≤2（对比开关血条前后）
 *   ⑦ 回归 10 张全绿 + ERRORS: none
 */
const { launch, outDir } = require("./_env.cjs");

const sleep = ms => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
function ok(cond, name, detail) {
  if (cond) { pass++; console.log("PASS", name, detail == null ? "" : detail); }
  else { fail++; console.log("FAIL", name, detail == null ? "" : detail); }
}

(async () => {
  const out = outDir("P6_塔状态可视化");
  const b = await launch({ headless: true,
    args: ["--no-sandbox", "--enable-gpu", "--use-angle=d3d11", "--ignore-gpu-blocklist"] });
  const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
  const errs = [];
  p.on("pageerror", e => errs.push(String(e).slice(0, 240)));
  p.on("console", m => { if (m.type() === "error") errs.push(m.text().slice(0, 240)); });

  await p.goto("http://127.0.0.1:8099/index.html?autostart=1&v=" + Date.now(),
    { waitUntil: "domcontentloaded" });
  await sleep(3200);

  await p.evaluate(() => {
    const a = window.__audit, S = a.raw;
    a.aiTune({ enabled: false });
    if (S.waveTimer) { clearInterval(S.waveTimer); S.waveTimer = 0; }
    S.spawnTimerActive = true;                 // 阻止空场触发 endWave
    for (const e of S.enemies) e.dead = true;
    S.enemies.length = 0;
    S.phase = "test"; S.mode = "playing"; S.paused = false;
    S.player.pos.set(0, 1.7, 0); S.player.yaw = 0;
    for (const t of S.towers.slice()) { if (t.mesh && t.mesh.parent) t.mesh.parent.remove(t.mesh); }
    S.towers.length = 0;
    ["runMapPanel", "shopPanel", "eventPanel", "upgradePanel", "consumePanel", "pauseScreen"]
      .forEach(id => { const el = document.getElementById(id); if (el) el.classList.add("hidden"); });
    S.paused = false;
  });
  await sleep(200);

  // ---------- 【1】towerVisual 结构 + 血条满血 ----------
  const t1 = await p.evaluate(() => {
    const a = window.__audit;
    a.buildAt("mg", 5, 5);
    return a.towerVisual(0);
  });
  ok(t1 && t1.hpBar === true && t1.ratio === 1 && t1.dormant === false && typeof t1.beamW === "number",
    "1 towerVisual 返回 { hpBar, ratio, dormant, beamW }，满血 ratio=1", JSON.stringify(t1));

  // ---------- 【2】打掉 50% 血 → ratio ≈ 0.5 ----------
  const t2 = await p.evaluate(() => {
    const a = window.__audit, S = a.raw;
    const tw = S.towers.filter(t => !t.dead)[0];
    tw.hp = tw.maxHp * 0.5;                    // 塔受击入口分散在敌人攻击/自爆分支里，这里直接打血量验证血条映射
    return a.towerVisual(0);
  });
  ok(t2 && Math.abs(t2.ratio - 0.5) <= 0.01,
    "2 塔掉血 50% → 血条比例 ≈0.5", JSON.stringify(t2));
  await p.evaluate(() => {
    const a = window.__audit, S = a.raw;
    const tw = S.towers.filter(t => !t.dead)[0];
    tw.hp = tw.maxHp;                          // 回满，别影响后面的断言
  });

  // ---------- 【3】上限 5，第 6 座休眠 + 灰化 ----------
  const t3 = await p.evaluate(() => {
    const a = window.__audit, S = a.raw;
    // 已有 1 座，补到 5 座活跃 + 第 6 座超限
    for (let i = 1; i < 5; i++) a.buildAt("mg", 5 + i * 4, 5);
    const r6 = a.buildAt("mg", 25, 5);
    const tws = S.towers.filter(t => !t.dead);
    // 亮度对比：休眠塔 vs 同类型活跃塔。塔颜色烘在顶点色里（共享 vmat），
    // 所以按几何 color attribute 的平均值比
    const lum = tw => {
      let sum = 0, n = 0;
      tw.mesh.traverse(o => {
        if (o.isMesh && o.geometry && o.geometry.attributes.color) {
          const a = o.geometry.attributes.color.array;
          let s = 0; for (let i = 0; i < a.length; i++) s += a[i];
          sum += s / a.length; n++;
        }
      });
      return n ? sum / n : 0;
    };
    return {
      placed: r6, n: tws.length,
      v6: a.towerVisual(5),
      dimRatio: +(lum(tws[5]) / Math.max(1e-6, lum(tws[0]))).toFixed(3),
      othersDormant: tws.slice(0, 5).map(t => !!t.dormant)
    };
  });
  ok(t3.placed === true && t3.n === 6 && t3.v6 && t3.v6.dormant === true,
    "3a 第 6 座（上限 5）成功放置且 dormant === true",
    JSON.stringify({ placed: t3.placed, 塔数: t3.n, v6: t3.v6 }));
  ok(t3.dimRatio > 0.3 && t3.dimRatio < 0.5 && t3.othersDormant.every(v => !v),
    "3b 休眠塔整体变暗到 40%（前 5 座不受影响）", "亮度比=" + t3.dimRatio);

  // ---------- 【4】光束半径随 linkBonus（0 → 0.05，0.5 → 0.09） ----------
  const t4 = await p.evaluate(() => {
    const a = window.__audit, S = a.raw, CFG = window.CFG, sc = window.__TD.scene, T3 = window.THREE;
    for (const t of S.towers.slice()) { if (t.mesh && t.mesh.parent) t.mesh.parent.remove(t.mesh); }
    S.towers.length = 0;
    a.buildAt("frost", 0, 0);
    a.buildAt("frost", 4, 0);
    for (const t of S.towers) { t.yaw = 0; t.dormant = false; }   // 对齐朝向，保证能连线
    const saved = CFG.linkBonus;
    CFG.linkBonus = 0;
    window.LinkSystem.rebuild(S.towers, sc, T3, CFG, S);
    const r0 = a.beamStats().map(s => s.radius);
    CFG.linkBonus = 0.5;
    window.LinkSystem.rebuild(S.towers, sc, T3, CFG, S);
    const r1 = a.beamStats().map(s => s.radius);
    CFG.linkBonus = saved;
    window.LinkSystem.rebuild(S.towers, sc, T3, CFG, S);
    return { r0, r1, visual: a.towerVisual(0) };
  });
  ok(t4.r0.length === 1 && Math.abs(t4.r0[0] - 0.05) < 0.005,
    "4a linkBonus=0 → 光束半径 0.05", JSON.stringify(t4.r0));
  ok(t4.r1.length === 1 && Math.abs(t4.r1[0] - 0.09) < 0.005,
    "4b linkBonus=0.5 → 光束半径 0.09（随加成变粗）", JSON.stringify(t4.r1));
  ok(t4.visual && t4.visual.beamW > 0,
    "4c towerVisual().beamW 报出当前光束半径", "beamW=" + t4.visual.beamW);

  // ---------- 【5】过载冒烟：触发 >0，3 秒后归零 ----------
  const t5 = await p.evaluate(async () => {
    const a = window.__audit, S = a.raw;
    const tw = S.towers.filter(t => !t.dead)[0];
    tw.rateBonusT = 3; tw.rateBonusMul = 0.5;            // 共振满充同款状态（攻速×2 / 3s）
    await new Promise(r => setTimeout(r, 600));
    const during = a.smokeCount();
    await new Promise(r => setTimeout(r, 3600));          // 过载结束 + 粒子寿命耗尽
    const after = a.smokeCount();
    return { during, after };
  });
  ok(t5.during > 0, "5a 过载触发 → 冒烟粒子数 >0", "during=" + t5.during);
  ok(t5.after === 0, "5b 3 秒后冒烟归零", "after=" + t5.after);

  // ---------- 【6】DC 增量 ≤2（对比开关血条） ----------
  const t6 = await p.evaluate(async () => {
    const a = window.__audit;
    async function dcSample() {
      const s = [];
      for (let i = 0; i < 16; i++) { s.push(window.__TD.drawCalls); await new Promise(r => setTimeout(r, 60)); }
      s.sort((x, y) => x - y);
      return s[Math.floor(s.length / 2)];
    }
    a.towerVisSet(true);
    await new Promise(r => setTimeout(r, 300));
    const on = await dcSample();
    a.towerVisSet(false);
    await new Promise(r => setTimeout(r, 300));
    const off = await dcSample();
    a.towerVisSet(true);
    return { on, off, delta: on - off };
  });
  ok(t6.delta >= 0 && t6.delta <= 2,
    "6 血条开关的 DC 增量 ≤2（InstancedMesh 单 DC 方案）",
    JSON.stringify(t6));

  // ---------- 汇总 ----------
  console.log("PAGE_ERRORS", JSON.stringify(errs));
  ok(errs.length === 0, "页面零报错", errs.join(" | ").slice(0, 200));
  console.log("RESULT pass=" + pass + " fail=" + fail);
  console.log(fail === 0 ? "ERRORS: none" : "ERRORS: " + fail);
  await b.close();
  process.exit(fail === 0 ? 0 : 1);
})().catch(e => { console.error("FATAL", e); process.exit(2); });
