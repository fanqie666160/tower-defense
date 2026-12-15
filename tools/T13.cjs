const { run } = require("./verify.cjs");
const OUT = require("./_env.cjs").resolveOut("T13_Boss三阶段");

const waitFor = async (p, fn, ms, label) => {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    const v = await p.evaluate(fn);
    if (v) return v;
    await p.waitForTimeout(250);
  }
  throw new Error("等待超时：" + label);
};

run(async (p) => {
  // ---------- 1. 快进到 Boss 波 ----------
  // P2 换新波表后 jumpWave(n) 的模数路径 (n-1)%(len-1) 永远 ≤ len-2，到不了表尾 BOSS 波，
  // 改用 audit.spawn 直刷 BOSS（走 spawnEnemyAt 的 boss 分支，阶段/免疫/HUD 初始化完全一致）
  await p.evaluate(() => window.__audit.spawn("boss", 0, 10));
  await waitFor(p, () => !!window.__audit.boss(), 8000, "Boss 出生");
  await p.waitForTimeout(1200);

  const b1 = await p.evaluate(() => ({ boss: window.__audit.boss(), st: window.__audit.state() }));
  console.log("T13 PHASE1:", JSON.stringify(b1));
  if (b1.boss.phase !== 0) throw new Error("Boss 初始不是阶段 1");
  if (b1.boss.immune !== "weapon") throw new Error("阶段 1 应为武器免疫，实际 " + b1.boss.immune);
  if (!b1.boss.hudVisible) throw new Error("Boss HP 条没显示");
  await p.screenshot({ path: OUT + "\\T13_boss_phase1.png" });

  // 武器免疫 → 飘 0 字 + 血量不变
  const imm = await p.evaluate(() => {
    const e = window.__audit.raw.bossEnemy;
    const hp0 = e.hp;
    window.__TD.damageEnemy(e, 200, "weapon");
    return { hp0, hp1: e.hp, floats: window.__audit.floats() };
  });
  console.log("T13 IMMUNE_WEAPON:", JSON.stringify(imm));
  if (imm.hp1 !== imm.hp0) throw new Error("武器免疫阶段仍然掉血了");
  if (!imm.floats.includes("0")) throw new Error("免疫没有飘 0 字：" + JSON.stringify(imm.floats));

  // 塔伤害应该有效
  const tw = await p.evaluate(() => {
    const e = window.__audit.raw.bossEnemy;
    const hp0 = e.hp;
    window.__TD.damageEnemy(e, 200, "tower");
    return { hp0, hp1: e.hp };
  });
  console.log("T13 TOWER_OK:", JSON.stringify(tw));
  if (tw.hp1 >= tw.hp0) throw new Error("阶段 1 塔伤害无效");

  // ---------- 2. 阶段过渡（5 秒大字 + 倒计时条） ----------
  await p.evaluate(() => window.__audit.bossPhase(1));
  await p.waitForTimeout(900);
  const tr = await p.evaluate(() => ({ boss: window.__audit.boss(),
    big: document.getElementById("pbLabel") && document.getElementById("pbLabel").textContent,
    hint: document.getElementById("pbHint") && document.getElementById("pbHint").textContent,
    cd: document.getElementById("pbCd") && document.getElementById("pbCd").textContent,
    bar: document.getElementById("pbBar") && document.getElementById("pbBar").style.width }));
  console.log("T13 TRANSITION:", JSON.stringify(tr));
  if (!tr.boss.trans) throw new Error("没有进入阶段过渡");
  if (!tr.boss.bigVisible) throw new Error("过渡中央大字没显示");
  if (!tr.big || !tr.hint) throw new Error("大字/提示内容为空");
  await p.screenshot({ path: OUT + "\\T13_boss_transition.png" });

  // ---------- 3. 阶段 2：塔免疫 ----------
  await waitFor(p, () => { const b = window.__audit.boss(); return b && !b.trans; }, 30000, "过渡结束");
  await p.waitForTimeout(800);
  const b2 = await p.evaluate(() => window.__audit.boss());
  console.log("T13 PHASE2:", JSON.stringify(b2));
  if (b2.phase !== 1) throw new Error("没有进入阶段 2，phase=" + b2.phase);
  if (b2.immune !== "tower") throw new Error("阶段 2 应为塔免疫");
  const twImm = await p.evaluate(() => {
    const e = window.__audit.raw.bossEnemy;
    const hp0 = e.hp;
    window.__TD.damageEnemy(e, 200, "tower");
    const a = e.hp;
    window.__TD.damageEnemy(e, 200, "weapon");
    return { hp0, afterTower: a, afterWeapon: e.hp };
  });
  console.log("T13 IMMUNE_TOWER:", JSON.stringify(twImm));
  if (twImm.afterTower !== twImm.hp0) throw new Error("阶段 2 塔伤害没被免疫");
  if (twImm.afterWeapon >= twImm.hp0) throw new Error("阶段 2 武器伤害无效");
  await p.screenshot({ path: OUT + "\\T13_boss_phase2.png" });

  // ---------- 4. AOE 预警圈 ----------
  // 先退到圈外看预警圈全貌（顺便朝向 Boss）
  await p.evaluate(() => {
    const e = window.__audit.raw.bossEnemy, p = window.__audit.raw.player;
    p.pos.set(e.pos.x + 13, 1.7, e.pos.z + 13);
    p.yaw = Math.atan2(-(e.pos.x - p.pos.x), -(e.pos.z - p.pos.z));
    p.pitch = -0.18;
    p.hp = 100;
    window.__audit.raw.bossAoeCd = 0;
  });
  await waitFor(p, () => { const b = window.__audit.boss(); return b && b.aoe; }, 12000, "AOE 预警");
  const ao = await p.evaluate(() => ({ aoe: window.__audit.boss().aoe, ring: window.__audit.aoeRing(),
    hp: window.__audit.state().playerHp }));
  console.log("T13 AOE_WARN:", JSON.stringify(ao));
  if (!ao.ring || !ao.ring.visible) throw new Error("AOE 预警圈不可见");
  if (ao.ring.color !== "ff4d4d") throw new Error("预警圈颜色不对：" + ao.ring.color);
  if (ao.ring.opacity <= 0 || ao.ring.opacity > 1) throw new Error("预警圈透明度异常：" + ao.ring.opacity);
  if (Math.abs(ao.ring.scale - 8) > 0.1) throw new Error("预警圈半径不是 8：" + ao.ring.scale);

  // 透明度应随倒计时从 ~0.2 涨到 ~0.9（并脉动）
  // 3fps 无头下「轮询命中临爆 → CDP evaluate 挪玩家进圈」会竞速输给爆炸（原机 93fps 无此问题）。
  // 改为页面内守卫：AOE 一启动就在页面内挂 interval，t<1.2 时自动进圈（无 CDP 往返，必赢竞速）；
  // 爆炸后守卫自动清除。掉血判定本身不变。
  await p.evaluate(() => {
    window.__d2guard = setInterval(() => {
      const S = window.__audit.raw;
      const a = S.bossAoe, e = S.bossEnemy;
      if (a && e && !e.dead && a.t < 1.2) S.player.pos.set(e.pos.x + 3, 1.7, e.pos.z + 3);
    }, 40);
  });
  await waitFor(p, () => { const b = window.__audit.boss(); return b && b.aoe && b.aoe.t < 0.4; }, 20000, "预警即将爆炸");
  const ao2 = await p.evaluate(() => ({ ring: window.__audit.aoeRing(), aoe: window.__audit.boss().aoe }));
  console.log("T13 AOE_OPACITY:", JSON.stringify({ early: ao.ring.opacity, late: ao2.ring && ao2.ring.opacity, t: ao2.aoe && ao2.aoe.t }));
  if (!ao2.ring) throw new Error("预警圈提前消失");
  if (ao2.ring.opacity < ao.ring.opacity + 0.3) throw new Error("预警圈透明度没有随时间上涨");
  if (ao2.ring.opacity < 0.6) throw new Error("预警圈临近爆炸仍不够醒目：" + ao2.ring.opacity);
  await p.screenshot({ path: OUT + "\\T13_aoe_warning.png" });   // 临近爆炸这一帧最醒目

  await waitFor(p, () => { const b = window.__audit.boss(); return b && !b.aoe; }, 15000, "AOE 爆炸");
  await p.evaluate(() => clearInterval(window.__d2guard));
  await p.waitForTimeout(300);
  const boom = await p.evaluate(() => ({ hp: window.__audit.state().playerHp,
    ring: window.__audit.aoeRing().visible }));
  console.log("T13 AOE_BOOM:", JSON.stringify(boom));
  if (boom.hp >= 100) throw new Error("AOE 爆炸没伤到玩家，hp=" + boom.hp);
  if (boom.ring) throw new Error("爆炸后预警圈还在");

  // ---------- 5. 阶段 3：无免疫 + 每 10 秒召 4 只 ----------
  await p.evaluate(() => { window.__audit.raw.player.pos.set(0, 1.7, 20); window.__audit.bossPhase(2); });
  await waitFor(p, () => { const b = window.__audit.boss(); return b && !b.trans; }, 30000, "进入阶段 3");
  await p.waitForTimeout(600);
  const b3 = await p.evaluate(() => window.__audit.boss());
  console.log("T13 PHASE3:", JSON.stringify(b3));
  if (b3.phase !== 2) throw new Error("没有进入阶段 3");
  if (b3.immune) throw new Error("阶段 3 不该有免疫");
  await p.screenshot({ path: OUT + "\\T13_boss_phase3.png" });

  const summon0 = await p.evaluate(() => (window.__audit.spawned().swarm || 0));
  await p.evaluate(() => { window.__audit.raw.bossSummonT = 0.15; });
  await p.waitForTimeout(1600);
  const summon1 = await p.evaluate(() => (window.__audit.spawned().swarm || 0));
  console.log("T13 SUMMON:", JSON.stringify({ summon0, summon1, delta: summon1 - summon0 }));
  if (summon1 - summon0 < 4) throw new Error("阶段 3 没有召唤 4 只虫群：" + summon0 + "→" + summon1);

  // ---------- 6. 猎手怪：追玩家 + 缴械 ----------
  const hunter = await p.evaluate(() => {
    const pl = window.__audit.raw.player.pos;
    window.__audit.spawn("hunter", pl.x + 6, pl.z + 6);
    window.__audit.raw.disarmT = 0;
    const h = window.__audit.enemies().find(e => e.type === "hunter");
    return { h, n: window.__audit.state().hunters };
  });
  console.log("T13 HUNTER_SPAWN:", JSON.stringify(hunter));
  if (!hunter.n) throw new Error("猎手没生成");

  // 3fps 无头下固定 1.5s 墙钟内猎手走不完 8.49→6 的路程（原机 93fps 无此问题），
  // 改成 waitFor 距离阈值，断言本身不变
  await waitFor(p, () => {
    const a = window.__audit;
    const pl = a.raw.player.pos;
    const h = a.enemies().find(e => e.type === "hunter");
    return !!h && Math.hypot(h.pos[0] - pl.x, h.pos[1] - pl.z) <= 6;
  }, 30000, "猎手靠近玩家");
  const chase = await p.evaluate(() => {
    const pl = window.__audit.raw.player.pos;
    const h = window.__audit.enemies().find(e => e.type === "hunter");
    const d = Math.hypot(h.pos[0] - pl.x, h.pos[1] - pl.z);
    return { d: +d.toFixed(2), disarm: window.__audit.state().disarm };
  });
  console.log("T13 HUNTER_CHASE:", JSON.stringify(chase));
  if (chase.d > 6) throw new Error("猎手没有靠近玩家，距离 " + chase.d);

  // 贴脸 → 缴械（无头帧率恶化史：原机 93fps → 3fps → ~0.7fps，追击 6m 墙钟撑不住；
  // 直接把猎手瞬移进攻击距离（range 2）内并清冷却，断言目标「缴械会发生」不变）
  await p.evaluate(() => {
    const a = window.__audit;
    const pl = a.raw.player.pos;
    // 用活体对象（a.enemies() 是快照副本，改它无效——历史上靠高帧率硬撑，慢帧下必须真瞬移）
    const h = (a.raw.enemies || []).find(e => !e.dead && e.type === "hunter");
    if (h) { h.pos.x = pl.x + 1.5; h.pos.z = pl.z + 1.5; }
    a.raw.disarmT = 0;
  });
  await waitFor(p, () => window.__audit.state().disarm > 0, 30000, "猎手缴械");
  const dis = await p.evaluate(() => {
    const shots0 = window.__audit.stats().shots;
    window.__audit.fire();
    return { disarm: window.__audit.state().disarm, shots0, shots1: window.__audit.stats().shots,
      cmode: window.__audit.weaponInfo().kind };
  });
  console.log("T13 DISARM:", JSON.stringify(dis));
  if (!dis.disarm) throw new Error("猎手没造成缴械");
  if (dis.shots1 !== dis.shots0) throw new Error("缴械期间还能开火");
  // 镜头对准猎手再截图
  await p.evaluate(() => {
    const h = window.__audit.enemies().find(e => e.type === "hunter");
    if (!h) return;
    const pl = window.__audit.raw.player;
    pl.yaw = Math.atan2(-(h.pos[0] - pl.pos.x), -(h.pos[1] - pl.pos.z));
    pl.pitch = -0.22;
  });
  await p.waitForTimeout(250);
  await p.screenshot({ path: OUT + "\\T13_hunter_disarm.png" });

  // 护符墙净化
  const purge = await p.evaluate(() => {
    const pl = window.__audit.raw.player.pos;
    window.__audit.raw.player.buildCd = 0;
    window.__audit.place("wall", pl.x + 1.5, pl.z + 1.5);
    window.__audit.raw.disarmT = 2;
    return window.__audit.state().disarm;
  });
  await p.waitForTimeout(500);
  const purgeAfter = await p.evaluate(() => window.__audit.state().disarm);
  console.log("T13 PURIFY:", JSON.stringify({ set: purge, after: purgeAfter }));
  if (purgeAfter > 0) throw new Error("护符墙没有净化缴械");

  // ---------- 7. 可破坏掩体 ----------
  const cov0 = await p.evaluate(() => {
    window.__audit.raw.res.mechanical = 10; window.__audit.raw.ammo = 10;   // 先腾出空间，才看得出掉落
    return { n: window.__audit.covers().length, ammo: window.__audit.state().ammo };
  });
  const cov1 = await p.evaluate(() => {
    window.__audit.damageCover(0, 999);
    return { n: window.__audit.covers().length, ammo: window.__audit.state().ammo,
      dead: window.__audit.covers().filter(c => c.dead).length };
  });
  console.log("T13 COVER:", JSON.stringify({ cov0, cov1 }));
  if (cov0.n < 5) throw new Error("掩体数量不足：" + cov0.n);
  if (cov1.dead < 1) throw new Error("掩体没被打碎");
  if (cov1.ammo <= cov0.ammo) throw new Error("掩体碎裂没掉弹药");
  await p.screenshot({ path: OUT + "\\T13_cover.png" });

  const fin = await p.evaluate(() => window.__audit.state());
  console.log("T13 FINAL:", JSON.stringify(fin));
}, OUT);
