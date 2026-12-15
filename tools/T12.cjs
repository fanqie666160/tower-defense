const { run } = require("./verify.cjs");
const OUT = require("./_env.cjs").resolveOut("T12_武器六把");

run(async (p) => {
  // ---------- 1. 开局三选一 ----------
  await p.evaluate(() => location.reload());
  await p.waitForTimeout(2600);
  await p.evaluate(() => { const b = document.querySelector("#startBtn"); if (b) b.click(); });
  await p.waitForTimeout(800);

  const draft = await p.evaluate(() => ({
    open: window.__audit.weaponDraftOpen(),
    list: window.__audit.weaponDraft(),
    cards: document.querySelectorAll("#upGrid .up-card").length,
    schools: window.__audit.weaponDraft().map(id => window.CFG.weapons[id].school),
    names: window.__audit.weaponDraft().map(id => window.CFG.weapons[id].name)
  }));
  console.log("T12 DRAFT:", JSON.stringify(draft));
  if (!draft.open) throw new Error("开局没有出现武器三选一");
  if (draft.cards !== 3) throw new Error("三选一卡片数不是 3：" + draft.cards);
  if (new Set(draft.schools).size < 2) throw new Error("三选一没覆盖 2 个流派：" + draft.schools);
  await p.screenshot({ path: OUT + "\\T12_三选一面板.png" });

  // 抽 60 次，校验结构约束
  const rolls = await p.evaluate(() => {
    const bad = [];
    for (let i = 0; i < 60; i++) {
      const l = window.__audit.rollWeapons();
      if (l.length !== 3) bad.push("len" + l.length);
      if (new Set(l).size !== 3) bad.push("dup");
      const s = new Set(l.map(id => window.CFG.weapons[id].school));
      if (s.size < 2) bad.push("school");
    }
    return bad.slice(0, 5);
  });
  console.log("T12 ROLL_60_BAD:", JSON.stringify(rolls));
  if (rolls.length) throw new Error("三选一约束被破坏：" + rolls.join(","));

  await p.keyboard.press("1");
  await p.waitForTimeout(500);
  // C3：选完武器先进入队友流派双选（ally），按 1 选第一个流派后再进战斗
  const midPhase = await p.evaluate(() => window.__audit.state().phase);
  if (midPhase === "ally") { await p.keyboard.press("1"); await p.waitForTimeout(500); }
  await p.waitForTimeout(400);
  const afterPick = await p.evaluate(() => ({ phase: window.__audit.state().phase, w: window.__audit.weaponInfo(),
    hudName: (document.getElementById("weaponName") || {}).textContent }));
  console.log("T12 AFTER_PICK:", JSON.stringify(afterPick));
  if (afterPick.phase !== "combat") throw new Error("选完武器没有进入战斗阶段：" + afterPick.phase);

  // ---------- 2. 六把武器各打三发 ----------
  const ids = await p.evaluate(() => window.__audit.weapons());
  console.log("T12 WEAPONS:", JSON.stringify(ids));
  if (!ids || ids.length < 6) throw new Error("武器不足 6 把");

  await p.evaluate(() => { for (let i = 0; i < 4; i++) window.__TD.spawnEnemy("swarm"); });
  await p.waitForTimeout(400);

  const results = [];
  for (const id of ids) {
    const before = await p.evaluate((i) => {
      window.__audit.setWeapon(i);
      window.__audit.raw.player.ammo = 30;
      window.__audit.raw.player.reloading = 0;
      window.__audit.raw.player.charging = 0;
      window.__audit.raw.player.hp = 100;
      // 匕首三段会冲刺，把玩家和朝向复位，保证每把武器都面对靶子
      window.__audit.raw.player.pos.set(0, 1.7, 14);
      window.__audit.raw.player.yaw = 0;
      window.__audit.raw.player.pitch = 0;
      window.__audit.raw.player.dashT = 0;
      // 正前方放一只不动的虫群当靶子（克隆 cfg，避免改到全局速度）
      const w = window.CFG.weapon;
      const d = w.kind === "melee" ? 2.2 : 5.0;
      const e = window.__TD.spawnEnemy("swarm");
      e.cfg = Object.assign({}, e.cfg, { speed: 0 });
      e.hp = e.maxHp = 800;
      e.pos.set(0, 1, 14 - d);
      if (e.mesh) e.mesh.position.copy(e.pos);
      if (e.proxy) e.proxy.position.set(0, 1 + 0.9 * 0.65, 14 - d);
      return { shots: window.__audit.stats().shots, hits: window.__audit.stats().hits, info: window.__audit.weaponInfo() };
    }, id);
    await p.waitForTimeout(200);

    // 连续开火，保证截图那一帧还在射击
    await p.evaluate(() => { window.__spam = setInterval(() => window.__audit.fire(), 80); });
    // 无头环境帧率低，定时器会被拖慢：轮询等到至少 3 次开火
    for (let t = 0; t < 30; t++) {
      await p.waitForTimeout(150);
      const s = await p.evaluate(() => window.__audit.stats().shots);
      if (s - before.shots >= 3) break;
    }
    await p.screenshot({ path: OUT + "\\T12_" + id + ".png" });
    await p.evaluate(() => { clearInterval(window.__spam); });
    const after = await p.evaluate(() => ({ shots: window.__audit.stats().shots, info: window.__audit.weaponInfo(),
      hits: window.__audit.stats().hits, hud: document.getElementById("ammoTxt").textContent }));

    const fired = after.shots - before.shots;
    const hitN = after.hits - before.hits;
    results.push({ id, name: after.info.name, kind: after.info.kind, fired, hit: hitN, hud: after.hud });
    console.log("T12 FIRE:", JSON.stringify({ id, name: after.info.name, kind: after.info.kind, fired, hit: hitN, hud: after.hud }));
    if (fired < 3) throw new Error(id + " 开火次数不足：" + fired);
    if (!hitN) throw new Error(id + " 打在靶子上没命中（射线/距离判定有问题）");
    if (!after.info.name) throw new Error(id + " 没有中文名");
  }

  const kinds = new Set(results.map(r => r.kind));
  console.log("T12 KINDS:", JSON.stringify([...kinds]));
  if (kinds.size < 2) throw new Error("武器类型没有区分（应有 连射/蓄力/近战）");

  const fin = await p.evaluate(() => ({ hits: window.__audit.stats().hits, shots: window.__audit.stats().shots,
    w: window.__audit.weaponInfo() }));
  console.log("T12 FINAL:", JSON.stringify(fin));
}, OUT);
