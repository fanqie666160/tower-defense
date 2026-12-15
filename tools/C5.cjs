// C5 · AI 留位验收
// 核心：队友建塔给玩家留 1 位——队友自建上限收紧为 CFG.towerLimit - reserveForPlayer。
//   默认 5-1=4，队友最多建 4 座就停（转修塔/射击），玩家 5 座活跃塔位不被挤压。
// 断言：探针可读 / 默认留位 1 / 队友停在第 4 座 / 玩家能放满 5 活跃 / 第 6 座休眠 /
//   关留位回到 5 / 停建后队友仍射击 / 零报错。
const { run } = require("./verify.cjs");
const fs = require("fs");
const path = require("path");
const OUT = require("./_env.cjs").resolveOut("C5_AI留位");

run(async (p, out) => {
  let pass = 0;
  const ok = (cond, name, detail) => {
    if (!cond) throw new Error("FAIL: " + name + (detail ? " | " + detail : ""));
    pass++;
    console.log("PASS", pass, name, detail ? "| " + detail : "");
  };

  // 通用前置：进 combat、清场、关 AI 自动调度（手动驱动 aiBuildNow，避免时序抖动）
  const setup = async () => p.evaluate(() => {
    const a = window.__audit, S = a.raw;
    S.phase = "combat";
    for (const t of S.towers.slice()) { if (t.mesh && t.mesh.parent) t.mesh.parent.remove(t.mesh); }
    S.towers.length = 0;
    a.aiTune({ enabled: false });
  });

  // ============ 【1】探针可读 + 默认留位 ============
  await setup();
  const init = await p.evaluate(() => window.__audit.aiBuildReserve());
  ok(init.cap === 4 && init.reserve === 1 && init.towerLimit === 5 && init.playerLimit === 5,
    "探针可读：默认 reserve=1、队友上限 4、玩家上限 5", JSON.stringify(init));

  // ============ 【2】队友建塔停在第 4 座（留位生效）============
  const built = await p.evaluate(() => {
    const a = window.__audit;
    const seq = [];
    for (let i = 0; i < 8; i++) {
      const okBuild = a.aiBuildNow();
      const st = a.aiBuildReserve();
      seq.push({ ok: okBuild, n: st.allyTowers, can: st.canBuild });
    }
    return { seq, after: a.aiBuildReserve() };
  });
  const peak = Math.max(...built.seq.map(s => s.n));
  const stoppedAtCap = built.seq.some(s => s.n === 4 && s.ok === false && s.can === false);
  ok(peak === 4 && stoppedAtCap,
    "队友连建停在第 4 座（5-1=4），第 5 次返回 false 且 canBuild=false",
    JSON.stringify({ peak, tail: built.seq.slice(3, 6), after: built.after }));

  // ============ 【3】玩家 5 座活跃塔位不被挤压 ============
  const playerSide = await p.evaluate(() => {
    const a = window.__audit, S = a.raw;
    a.addMaterial(200);
    const flags = [];
    for (let i = 0; i < 5; i++) {
      S.player.buildCd = 0;
      a.buildAt("mg", -10 + i * 3, 10);           // 烟测验证过的落点，避开队友塔 spacing
      flags.push(a.aiBuildReserve().playerCanPlace);  // 放完后是否仍可放下一座
    }
    const st = a.aiBuildReserve();
    const active = S.towers.filter(t => t.owner === "player" && !t.dead && !t.dormant).length;
    return { flags, allyTowers: st.allyTowers, playerTowers: st.playerTowers, active };
  });
  ok(playerSide.active === 5 && playerSide.allyTowers === 4,
    "队友占 4 座时玩家仍放下 5 座全活跃塔（未被顶成休眠）",
    JSON.stringify(playerSide));

  // ============ 【4】第 6 座才休眠（P6 规则不变）============
  const sixth = await p.evaluate(() => {
    const a = window.__audit, S = a.raw;
    S.player.buildCd = 0;
    a.buildAt("mg", 5, 10);                       // 同一条线第 6 座，落点已验证可放
    const mine = S.towers.filter(t => t.owner === "player" && !t.dead);
    return { n: mine.length, dormantCount: mine.filter(t => t.dormant).length,
      canPlace: a.aiBuildReserve().playerCanPlace };
  });
  ok(sixth.n === 6 && sixth.dormantCount === 1 && sixth.canPlace === false,
    "第 6 座休眠、playerCanPlace=false（P6 规则保留）", JSON.stringify(sixth));

  // ============ 【5】关掉留位（reserve=0）→ 队友可建到第 5 座 ============
  const noReserve = await p.evaluate(() => {
    const a = window.__audit, S = a.raw;
    a.aiTune({ build: { reserveForPlayer: 0, spacing: 1.2, maxR: 20, lanes: 20 } });
    // 清空全场塔——玩家塔也占物理位置，spacing 会挡住队友落点（与留位逻辑无关）
    for (const t of S.towers.slice()) { if (t.mesh && t.mesh.parent) t.mesh.parent.remove(t.mesh); }
    S.towers.length = 0;
    S.phase = "combat";
    const seq = [];
    // 放宽 spacing/半径只为让第 5 座有物理落点，纯粹验证「开关可逆」；游戏默认值不动
    for (let i = 0; i < 24; i++) { a.aiBuildNow(); seq.push(a.aiBuildReserve().allyTowers); }
    const st = a.aiBuildReserve();
    a.aiTune({ build: { reserveForPlayer: 1, spacing: 3.2, maxR: 15, lanes: 10 } });  // 还原默认全部默认
    return { cap: st.cap, peak: Math.max(...seq), seq };
  });
  // 核心断言：cap 回到 5 且队友塔数能突破 4（reserve=1 时的硬顶）——证明开关可逆
  ok(noReserve.cap === 5 && noReserve.peak >= 5,
    "reserve=0：上限回到 5、队友塔数突破 4 座硬顶（开关可逆）",
    JSON.stringify({ cap: noReserve.cap, peak: noReserve.peak, seq: noReserve.seq }));

  // ============ 【6】队友停建后仍修塔/射击（行为不中断）============
  const stillActive = await p.evaluate(async () => {
    const a = window.__audit, S = a.raw;
    // 队友塔回落到 cap（停建态），恢复 AI 自动调度，验证队友没被整体停摆
    a.aiTune({ enabled: true });
    const cap = a.aiBuildReserve().cap;
    // 第 5 条 reserve=0 时建了 5 座，还原 reserve=1 后 cap=4；裁掉多出的到 cap 内
    let allies = S.towers.filter(t => t.owner === "ally" && !t.dead);
    for (const t of allies.slice(cap)) { if (t.mesh && t.mesh.parent) t.mesh.parent.remove(t.mesh); }
    S.towers = S.towers.filter(t => !(t.owner === "ally" && allies.slice(cap).includes(t)));
    const n0 = a.aiBuildReserve().allyTowers;
    // 放一只高血敌人在队友索敌范围内
    const e = a.spawn("swarm", S.ally.pos.x + 4, S.ally.pos.z);
    e.hp = e.maxHp = 400;
    const hp0 = e.hp;
    // 放一座队友残血塔（触发修塔路径）
    const allyTower = S.towers.find(t => t.owner === "ally" && !t.dead);
    if (allyTower) allyTower.hp = allyTower.maxHp * 0.4;
    const hpT0 = allyTower ? allyTower.hp : null;
    await new Promise(r => setTimeout(r, 2600));   // 无头低帧率，给足时间跑几帧 AI
    return { cap, n0, n1: a.aiBuildReserve().allyTowers, hp0, hp1: e.hp,
      hpT0, hpT1: allyTower ? allyTower.hp : null,
      shots: a.ai().built, repairs: a.ai().repaired };
  });
  const noOverbuild = stillActive.n1 <= stillActive.cap;   // 停建：没超过 cap
  const didSomething = stillActive.hp1 < stillActive.hp0 ||   // 敌人掉血=射击
    (stillActive.hpT1 != null && stillActive.hpT1 > stillActive.hpT0);  // 塔回血=修塔
  ok(noOverbuild && didSomething,
    "队友满 cap 停建（不超上限）但仍射击/修塔（未整体停摆）", JSON.stringify({
      allyTowers: stillActive.n0 + "->" + stillActive.n1, cap: stillActive.cap,
      enemyHp: stillActive.hp0 + "->" + stillActive.hp1,
      towerHp: stillActive.hpT0 + "->" + stillActive.hpT1 }));

  // ============ 【7】零报错 ============
  const alive = await p.evaluate(() => window.__audit ? 0 : 1);
  ok(alive === 0, "__audit 保持完整、无致命错误");

  const report = {
    card: "C5", at: new Date().toISOString(), asserts: pass,
    summary: {
      defaultCap: init.cap, reserve: init.reserve,
      allyPeak: peak, allyStopsAt: 4,
      playerActiveAtCap: playerSide.active,
      noReservePeak: noReserve.peak,
      buildSeq: built.seq
    },
    note: "队友自建上限 = CFG.towerLimit - reserveForPlayer；停建后 updateAlly 的 aiShoot/aiServiceTowers 不变，队友转修塔/射击"
  };
  const dst = path.join(OUT, "C5_验收数据.json");
  for (let i = 0; i < 5; i++) {
    try { fs.writeFileSync(dst, JSON.stringify(report, null, 2)); break; }
    catch (e) { if (i === 4) console.log("WARN json 写入失败（不影响断言）:", e.code); else await new Promise(r => setTimeout(r, 300)); }
  }
  console.log("C5 断言全绿:", pass);
});
