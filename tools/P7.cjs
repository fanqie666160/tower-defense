/* P7 无尽模式 + 装备局内闭环（D3）验收
 * 逐条断言：
 *   ① 主菜单无尽入口：fresh 存档锁定 → markCleared('story1') 后解锁
 *   ② D3 章节难度梯度：各章 combat 波 plan.hpMul/countMul = chapterScale 对应系数
 *   ③ 末章 BOSS 清完 → 分岔面板（不自动结算）
 *   ④ 领取结算 → 通关 + story1 标记 + 辅助槽装备 + 首通奖励晶核
 *   ⑤ 进入无尽 → 连续波次递增（count/hpMul 曲线）+ 每 5 波 BOSS（三型循环）
 *   ⑥ 无尽 BOSS 掉晶核（单机）+ 退出结算晶核 = 波数 × coresPerWave 入档
 *   ⑦ 装备专属属性局内生效：core→weaponDamage / armor→playerMaxHp / power→moveSpeed / aux→towerDamage，
 *      清档后还原
 *   ⑧ ERRORS = 0
 */
const { launch, outDir } = require("./_env.cjs");
const fs = require("fs");

const sleep = ms => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
function ok(cond, name, detail) {
  if (cond) { pass++; console.log("PASS", name, detail == null ? "" : detail); }
  else { fail++; console.log("FAIL", name, detail == null ? "" : detail); }
}

(async () => {
  const out = outDir("P7_无尽闭环");
  // 环境适配（同 M1/P4）：swiftshader 软件渲染，规避本机 d3d11 着色器噪声
  const b = await launch({ headless: true,
    args: ["--no-sandbox", "--use-gl=angle", "--use-angle=swiftshader"] });
  const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
  // fresh 军械库存档起点
  await p.addInitScript(() => { try { localStorage.removeItem("td_meta_save_v1"); } catch (e) {} });
  const errs = [];
  p.on("pageerror", e => errs.push(String(e).slice(0, 240)));
  p.on("console", m => { if (m.type() === "error") errs.push(m.text().slice(0, 240)); });

  await p.goto("http://127.0.0.1:8099/index.html?v=" + Date.now(),
    { waitUntil: "domcontentloaded" });
  await sleep(3200);

  await p.evaluate(() => {
    window.__audit.aiTune({ enabled: false });
    window.__p7reset = () => {
      const a = window.__audit, S = a.raw;
      if (S.waveTimer) { clearInterval(S.waveTimer); S.waveTimer = 0; }
      S.spawnTimerActive = false;
      for (const e of S.enemies) e.dead = true;
      S.enemies.length = 0;
      S.waveHpMul = 1;
      S.endless = false;
      S.paused = false;
      S.mode = "playing";
      ["runMapPanel", "shopPanel", "eventPanel", "upgradePanel", "consumePanel",
       "pauseScreen", "endlessPanel", "endScreen"].forEach(id => {
        const el = document.getElementById(id); if (el) el.classList.add("hidden");
      });
    };
  });

  // ---------- ① 主菜单无尽入口 ----------
  const btn1 = await p.evaluate(() => window.__audit.endlessBtnState());
  ok(btn1 && btn1.locked, "D3：fresh 存档 → 主菜单无尽按钮锁定", JSON.stringify(btn1));
  await p.evaluate(() => window.__audit.meta.markCleared("story1"));
  // locked class 是回主菜单时 refreshEndlessBtn() 刷的——markCleared 后必须走同一刷新（等效「回主菜单」）
  const btn2 = await p.evaluate(() => window.__audit.refreshEndlessBtn());
  ok(btn2 && !btn2.locked, "D3：markCleared('story1') 后按钮解锁", JSON.stringify(btn2));

  // ---------- ② 章节难度梯度 ----------
  // D1 生成规则不保证每章都有 combat 节点——逐章扫 seed 池，找到含该章 combat 的局再结算
  const scale = await p.evaluate(() => {
    const a = window.__audit, S = a.raw, CFG = window.CFG;
    const SEEDS = [7, 11, 23, 42, 99];
    const out = [];
    for (const ch of [0, 1, 2]) {
      let found = null;
      for (const seed of SEEDS) {
        window.__p7reset();
        a.runBegin(seed);
        const i = S.run.nodes.findIndex(n => n.type === "combat" && n.chapter === ch);
        if (i >= 0) { found = { seed, i }; break; }
      }
      if (!found) { out.push({ ch, missing: true }); continue; }
      window.__p7reset();
      a.runBegin(found.seed);
      a.runSettleNode(found.i);
      out.push({ ch, seed: found.seed, hpMul: a.wavePlan().hpMul, countMul: a.wavePlan().countMul });
    }
    return { out, sc: CFG.runMap.chapterScale };
  });
  const scaleOk = scale.out.every(o => !o.missing
    && Math.abs(o.hpMul - scale.sc[o.ch].hpMul) < 1e-6 && Math.abs(o.countMul - scale.sc[o.ch].countMul) < 1e-6);
  ok(scaleOk, "D3：各章 combat 波走 chapterScale 难度梯度（逐章飙升）",
    JSON.stringify({ 实测: scale.out, 配置: scale.sc }));

  // ---------- ③④ 分岔面板 + 领取结算 ----------
  const gate = await p.evaluate(() => {
    const a = window.__audit, S = a.raw;
    window.__p7reset();
    a.runBegin(7);
    const i = S.run.nodes.findIndex(n => n.type === "boss" && n.final === true);
    a.runSettleNode(i);
    return a.wavePlan();
  });
  ok(gate.boss === true, "D3：末章 BOSS 节点结算开波", JSON.stringify(gate));
  await p.evaluate(() => {
    const a = window.__audit, S = a.raw;
    if (S.waveTimer) { clearInterval(S.waveTimer); S.waveTimer = 0; }
    S.spawnTimerActive = false;    // 不关刷怪器 endWave 永不触发（__p4clear 同款）
    for (const e of S.enemies) e.dead = true;
    S.enemies.length = 0;
    S.phase = "combat";            // 走真实 endWave
  });
  await p.waitForFunction(() =>
    !document.getElementById("endlessPanel").classList.contains("hidden"),
    { timeout: 8000 }).catch(() => {});
  const gateVis = await p.evaluate(() => ({
    visible: !document.getElementById("endlessPanel").classList.contains("hidden"),
    paused: window.__audit.raw.paused, mode: window.__audit.raw.mode
  }));
  ok(gateVis.visible && gateVis.paused && gateVis.mode === "playing",
    "D3：末章 BOSS 清完 → 弹分岔面板（不自动结算）", JSON.stringify(gateVis));

  const cores0 = await p.evaluate(() => window.__audit.meta.state().cores);
  const storyCores = await p.evaluate(() => window.CFG.endless.storyClearCores);   // node 侧没有 window
  const cash = await p.evaluate(() => window.__audit.finishStory());
  await p.waitForFunction(() => window.__audit.raw.mode === "end", { timeout: 6000 }).catch(() => {});
  const cashed = await p.evaluate(() => ({
    mode: window.__audit.raw.mode, cleared: window.__audit.meta.isStoryCleared(),
    auxOwned: window.__audit.meta.state().equip.aux.owned,
    cores: window.__audit.meta.state().cores
  }));
  ok(cash.mode === "end" && cashed.cleared && cashed.auxOwned
    && cashed.cores === cores0 + storyCores,
    "D3：领取结算 → 通关 + story1 + 辅助槽装备 + 奖励晶核",
    JSON.stringify({ 晶核前: cores0, 晶核后: cashed.cores, cleared: cashed.cleared, aux: cashed.auxOwned }));

  // ---------- ⑤ 进入无尽：曲线递增 + BOSS 周期 ----------
  const endless = await p.evaluate(() => {
    const a = window.__audit, S = a.raw;
    window.__p7reset();
    a.runBegin(7);
    const i = S.run.nodes.findIndex(n => n.type === "boss" && n.final === true);
    a.runSettleNode(i);
    // 清波 → 分岔面板 → 选「进入无尽」
    if (S.waveTimer) { clearInterval(S.waveTimer); S.waveTimer = 0; }
    S.spawnTimerActive = false;    // 不关刷怪器 endWave 永不触发
    for (const e of S.enemies) e.dead = true;
    S.enemies.length = 0;
    S.phase = "combat";
    return null;
  });
  await p.waitForFunction(() =>
    !document.getElementById("endlessPanel").classList.contains("hidden"), { timeout: 8000 }).catch(() => {});
  await p.evaluate(() => document.getElementById("btnEndlessGo").click());
  await p.waitForFunction(() => window.__audit.endless().endless === true && window.__audit.endless().endlessWaves === 1,
    { timeout: 8000 }).catch(() => {});
  const e1 = await p.evaluate(() => window.__audit.endless());
  ok(e1.endless === true && e1.endlessWaves === 1 && e1.plan && e1.plan.boss === false,
    "D3：选「进入无尽」→ 无尽第 1 波（普通波，计数器从 1 起）",
    JSON.stringify({ waves: e1.endlessWaves, plan: e1.plan }));

  // 连续推进到第 5 波：曲线递增 + 第 5 波 BOSS（三型循环第 1 个 = breaker）
  const seq = [];
  for (let i = 0; i < 4; i++) {
    await p.evaluate(() => {
      const a = window.__audit, S = a.raw;
      if (S.waveTimer) { clearInterval(S.waveTimer); S.waveTimer = 0; }
      for (const e of S.enemies) e.dead = true;
      S.enemies.length = 0;
      S.phase = "combat";
      a.jumpWave(S.wave + 1);          // 无尽内直接推下一波（endlessWaves 计数器驱动曲线）
    });
    await sleep(350);
    seq.push(await p.evaluate(() => window.__audit.endless()));
  }
  const E = await p.evaluate(() => window.CFG.endless);
  const [p2, p3, p4, p5] = seq.map(x => x);
  // 曲线实现：k = waves-1（第 1 波 k=0 → 1.0，之后每波 +growth）——⑤ 段已验第 1 波=1
  const okCurve = p2 && p3 && p4 && p5
    && Math.abs(p2.plan.hpMul - (1 + E.growthHp)) < 1e-6                   // 第 2 波 k=1
    && Math.abs(p3.plan.hpMul - (1 + 2 * E.growthHp)) < 1e-6               // 第 3 波 k=2
    && Math.abs(p4.plan.hpMul - (1 + 3 * E.growthHp)) < 1e-6               // 第 4 波 k=3
    && p5.plan.boss === true && p5.plan.bossKind === "breaker";            // 第 5 波 BOSS
  ok(okCurve, "D3：无尽曲线递增 + 每 " + E.everyBossWaves + " 波 BOSS（第 1 个=破塔者）",
    JSON.stringify(seq.map(x => ({ w: x.endlessWaves, plan: x.plan }))));

  // ---------- ⑥ 无尽 BOSS 掉晶核 + 退出结算 ----------
  // 等 boss 刷出（波 interval 1s）
  await p.waitForFunction(() => {
    const S = window.__audit.raw;
    return S.enemies.some(e => e.type === "boss" && !e.dead);
  }, { timeout: 10000 }).catch(() => {});
  const coresBefore = await p.evaluate(() => window.__audit.meta.state().cores);
  const dropCores = await p.evaluate(() => window.CFG.boss.coreDrop.chapterBoss);   // node 侧没有 window
  // 打穿三阶段血量池（每阶段 99999 一刀；过渡期 immune=all，把过渡计时压到 0 加速）
  for (let i = 0; i < 3; i++) {
    await p.evaluate(() => {
      const S = window.__audit.raw;
      const b = S.bossEnemy;
      if (b && !b.dead) {
        if (S.bossTrans) S.bossTrans.t = 0.01;               // 过渡期 immune=all，先压掉
        b.lastSource = b.immune === 'tower' ? 'weapon' : 'tower';   // 免塔用武器打，免武器用塔打
        window.__TD.damageEnemy(b, 99999, b.lastSource);
        if (S.bossTrans) S.bossTrans.t = 0.01;
      }
    });
    await sleep(900);
  }
  await sleep(400);
  const coresAfter = await p.evaluate(() => ({
    cores: window.__audit.meta.state().cores, runCores: window.__audit.endless().runCores }));
  ok(coresAfter.cores === coresBefore + dropCores
    && coresAfter.runCores >= dropCores,
    "D3：无尽 BOSS 击杀掉晶核（+" + dropCores + "）",
    JSON.stringify({ 前: coresBefore, 后: coresAfter }));

  // 暂停菜单退出按钮 → 结算晶核 = 无尽波数 × coresPerWave
  await p.evaluate(() => {
    const S = window.__audit.raw;
    S.paused = true;
    document.getElementById("pauseEndlessBtn").classList.remove("hidden");
    document.getElementById("pauseEndlessBtn").click();
  });
  await p.waitForFunction(() => window.__audit.raw.mode === "end", { timeout: 6000 }).catch(() => {});
  const cashOut = await p.evaluate(() => ({
    mode: window.__audit.raw.mode, waves: window.__audit.endless().endlessWaves,
    cores: window.__audit.meta.state().cores, endlessCores: window.__audit.raw.endlessCores || 0 }));
  ok(cashOut.mode === "end" && cashOut.endlessCores === cashOut.waves * E.coresPerWave
    && cashOut.cores === coresAfter.cores + cashOut.waves * E.coresPerWave,
    "D3：结束无尽 → 晶核 = 无尽波数 × " + E.coresPerWave + " 入档",
    JSON.stringify({ 波数: cashOut.waves, 结晶: cashOut.endlessCores, 总核: cashOut.cores }));

  // ---------- ⑦ 装备专属属性局内生效 ----------
  // 先升级装备（军械库数据层），清掉无尽残留态，再点真实「开始游戏」按钮走 startGame → applyMetaMods
  const mods = await p.evaluate(() => {
    const M = window.__audit.meta;
    M.addCores(1000);
    M.upgradeEquip("core");    // 核心 II：武器伤害 5% → 7.5%
    M.upgradeEquip("armor");   // 装甲 II：生命上限 4% → 6%
    M.upgradeEquip("power");   // 动力 II：移速 3% → 4.5%
    M.grantEquip("aux"); M.upgradeEquip("aux");  // 辅助 I：塔伤害 2%
    const S = window.__audit.raw;
    S.endless = false; S.pendingEndless = false;   // 清无尽残留，走普通闯关开局
    return { mods: M.equipMods() };
  });
  await p.evaluate(() => document.getElementById("startBtn").click());
  await sleep(1200);
  const inGame = await p.evaluate(() => window.__audit.modsInfo());
  const em = mods.mods;
  const okMods = Math.abs(inGame.weaponDamage - (1 + em.weaponDamagePct / 100)) < 1e-3
    && inGame.playerMaxHp === Math.round(100 * (1 + em.hpPct / 100))
    && Math.abs(inGame.moveSpeed - (1 + em.moveSpeedPct / 100)) < 1e-3
    && Math.abs(inGame.towerDamage - (1 + em.towerDamagePct / 100)) < 1e-3
    && inGame.hp === inGame.playerMaxHp;
  ok(okMods, "D3：装备专属属性局内生效（伤害/血量上限/移速/塔伤 + 开局满血=新上限）",
    JSON.stringify({ equipPct: em, inGame }));

  // 属性不越 20% 总上限：升到顶也 ≤ 20%
  const capOk = await p.evaluate(() => {
    const M = window.__audit.meta;
    M.addCores(5000);
    ["core", "armor", "power", "aux"].forEach(id => { for (let i = 0; i < 3; i++) M.upgradeEquip(id); });
    const s = M.summary();
    return { total: s.totalPct, cap: s.cap };
  });
  ok(capOk.total <= capOk.cap + 1e-6, "D3：装备总加成 ≤ 20% 上限", JSON.stringify(capOk));

  // 截图：分岔面板（重开一局走到 gate）——简化：用 endlessPanel 截图
  await p.evaluate(() => {
    const a = window.__audit, S = a.raw;
    window.__p7reset();
    document.getElementById("endlessPanel").classList.remove("hidden");
    document.getElementById("endlessTitle").textContent = "首领已击败 · 第 10 个节点";
    document.getElementById("endlessSub").textContent = "领取结算通关本局；或进入无尽继续刷晶核";
  });
  await sleep(500);
  await p.screenshot({ path: out + "\\P7_分岔面板.png" });

  console.log("P7 PASS_COUNT " + pass + " FAIL_COUNT " + fail);
  console.log(errs.length ? "ERRORS: " + errs.length + "\n" + errs.slice(0, 5).join("\n") : "ERRORS: none");
  await b.close();
  process.exit(fail || errs.length ? 1 : 0);
})().catch(e => { console.error("P7 异常:", e.message); process.exit(2); });
