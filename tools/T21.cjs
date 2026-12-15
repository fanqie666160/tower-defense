// T21：单人强力 AI 队友验收
// 覆盖：智能建塔 / 按敌群选塔型 / 修塔 / 补核心 / 救人 / 威胁优先射击 / 塔受啃 / 玩家镜头不被污染
const { run } = require("./verify.cjs");
const fs = require("fs");

let pass = 0, fail = 0;
function ok(cond, name, detail) {
  if (cond) { pass++; console.log("PASS", name, detail == null ? "" : detail); }
  else { fail++; console.log("FAIL", name, detail == null ? "" : detail); }
}

run(async (p, out) => {
  // ---------- 开局布置：清场 + 进战斗相位 ----------
  await p.evaluate(() => {
    const a = window.__audit, S = a.raw;
    S.core.hp = 300;
    for (const e of S.enemies.slice()) if (!e.dead) window.__TD.killEnemy(e);
    for (const t of S.towers.slice()) if (!t.dead) { window.__TD; S.towers.splice(S.towers.indexOf(t), 1); if (t.mesh.parent) t.mesh.parent.remove(t.mesh); }
    S.phase = "combat"; S.mode = "playing"; S.paused = false;
    S.player.down = false; S.player.soul = false; S.player.hp = 100;
    S.ally.down = false; S.ally.soul = false;
    a.aiTune({ build: { interval: 0.1 }, fireInterval: 0.1 });
  });
  await p.waitForTimeout(200);

  // 【1】配置存在且启用
  const cfg = await p.evaluate(() => window.__audit.aiCfg());
  ok(cfg.enabled === true && cfg.build && cfg.repair && cfg.core && cfg.revive,
    "AI 数值全部集中在 config.js 并已启用", "fireDamage=" + cfg.fireDamage);

  // 【2】自动建塔：位置在核心环上、归队友所有
  const built = await p.evaluate(() => {
    const a = window.__audit, S = a.raw;
    const before = S.towers.filter(t => t.owner === "ally").length;
    S.ally.buildCd = 0;
    const okBuild = a.aiBuildNow();
    const ts = S.towers.filter(t => t.owner === "ally");
    const t = ts[ts.length - 1];
    return { before, after: ts.length, okBuild, type: t && t.type,
      r: t ? +Math.hypot(t.pos.x, t.pos.z).toFixed(2) : 0, ai: a.ai() };
  });
  ok(built.okBuild && built.after === built.before + 1, "AI 会自动建塔", JSON.stringify([built.before, built.after]));
  ok(built.r >= 8 && built.r <= 16, "塔位落在核心防守环而非随机撒点", "r=" + built.r);
  ok(built.ai.built >= 1, "AI 战绩计数递增", "built=" + built.ai.built);

  // 【3】按敌群选塔型：两辆装甲 → 穿甲炮台
  const typed = await p.evaluate(() => {
    const a = window.__audit, S = a.raw;
    a.spawn("armored", 6, 0); a.spawn("armored", -6, 0);
    S.ally.buildCd = 0;
    a.aiBuildNow();
    const ts = S.towers.filter(t => t.owner === "ally" && t.type === "pierce");
    return { count: ts.length };
  });
  ok(typed.count >= 1, "面对重甲自动改用穿甲塔", "pierce=" + typed.count);

  // 【4】修塔：残血塔被补回，计数递增
  const rep = await p.evaluate(() => {
    const a = window.__audit, S = a.raw;
    for (const e of S.enemies.slice()) if (!e.dead) window.__TD.killEnemy(e);
    const t = S.towers.find(x => x.owner === "ally" && !x.dead);
    t.hp = t.maxHp * 0.35;
    const before = t.hp, n0 = a.ai().repaired;
    const done = a.aiRepairNow();
    return { before: +before.toFixed(1), after: +t.hp.toFixed(1), done, n0, n1: a.ai().repaired };
  });
  ok(rep.after > rep.before && rep.n1 === rep.n0 + 1, "AI 会把残血塔修回去",
    `${rep.before}→${rep.after}`);

  // 【5】补核心：低于阈值时回防并修复，且不溢出上限
  const core = await p.evaluate(() => {
    const a = window.__audit, S = a.raw;
    S.core.hp = 140;
    const gain = a.aiCoreNow();
    const after1 = S.core.hp;
    S.core.hp = 296;
    S.ally.coreCd = 0;
    a.aiCoreNow();
    return { gain, after1, capped: S.core.hp, n: a.ai().coreHeals };
  });
  ok(core.gain > 0 && core.after1 > 140, "核心告急时 AI 回防修复", "+=" + core.gain);
  ok(core.capped <= 300, "核心修复不溢出上限", "hp=" + core.capped);

  // 【6】救人：玩家倒地后 AI 冲刺靠近并读条救起
  const revive = await p.evaluate(async () => {
    const a = window.__audit, S = a.raw;
    for (const e of S.enemies.slice()) if (!e.dead) window.__TD.killEnemy(e);
    S.player.pos.set(14, 1.7, 14); S.player.down = true; S.player.hp = 0;
    S.ally.pos.set(-6, 1.7, -6); S.ally.playerRevive = 0;
    const d0 = S.ally.pos.distanceTo(S.player.pos);
    await new Promise(r => setTimeout(r, 700));
    const d1 = S.ally.pos.distanceTo(S.player.pos);
    const r1 = a.aiReviveNow(), r2 = a.aiReviveNow();
    return { d0: +d0.toFixed(1), d1: +d1.toFixed(1), r1, r2, ai: a.ai() };
  });
  ok(revive.d1 < revive.d0 - 1, "玩家倒地时 AI 放下一切冲过来", `${revive.d0}→${revive.d1}`);
  ok(revive.r2.down === false && revive.r2.hp > 0, "AI 能真正把玩家救起来",
    JSON.stringify(revive.r2));
  ok(revive.ai.revives >= 1, "救援次数计入统计", "revives=" + revive.ai.revives);

  // 【7】威胁优先：优先打装甲而不是近处的虫群
  const threat = await p.evaluate(async () => {
    const a = window.__audit, S = a.raw;
    for (const e of S.enemies.slice()) if (!e.dead) window.__TD.killEnemy(e);
    S.player.down = false; S.player.hp = 100; S.core.hp = 300;
    S.ally.pos.set(0, 1.7, 0);
    const near = a.spawn("swarm", 2, 0); near.hp = near.maxHp = 900;
    const far = a.spawn("armored", 12, 0); far.hp = far.maxHp = 900;
    await new Promise(r => setTimeout(r, 600));
    const hit = { near: Math.round(900 - near.hp), far: Math.round(900 - far.hp) };
    for (const e of S.enemies.slice()) if (!e.dead) window.__TD.killEnemy(e);
    return hit;
  });
  ok(threat.far > 0 && threat.far >= threat.near, "AI 优先集火高威胁目标",
    JSON.stringify(threat));

  // 【8】塔会被怪啃：维修才有实际意义
  const chip = await p.evaluate(async () => {
    const a = window.__audit, S = a.raw;
    for (const e of S.enemies.slice()) if (!e.dead) window.__TD.killEnemy(e);
    S.player.down = false; S.core.hp = 300;
    const t = S.towers.find(x => x.owner === "ally" && !x.dead);
    t.hp = t.maxHp;
    const e = a.spawn("swarm", t.pos.x, t.pos.z);
    e.cfg = Object.assign({}, e.cfg, { speed: 0 });
    // 啃塔要等 atkCd 归零；新刷的怪冷却还是 1.5s，700ms 窗口会偶发拍空
    e.atkCd = 0; e.hp = 99999; e.maxHp = 99999;
    // NET 卡适配：慢机 dt 累计慢，700ms 窗口atkCd 1.2s 都走不完；放宽到 5s 只多等
    await new Promise(r => setTimeout(r, 5000));
    const hp = +t.hp.toFixed(1);
    for (const x of S.enemies.slice()) if (!x.dead) window.__TD.killEnemy(x);
    return { hp, max: t.maxHp };
  });
  ok(chip.hp < chip.max, "敌人贴塔会啃塔（维修有真实用途）", `${chip.hp}/${chip.max}`);

  // 【9】队友开火不污染玩家镜头反馈
  const cam = await p.evaluate(async () => {
    const a = window.__audit, S = a.raw;
    for (const e of S.enemies.slice()) if (!e.dead) window.__TD.killEnemy(e);
    const f0 = a.juice().fire, h0 = a.juice().hit;
    S.player.pos.set(0, 1.7, 20); S.ally.pos.set(0, 1.7, 8);
    S.viewShake = 0;
    a.spawn("armored", 0, 4);
    a.spawn("armored", 2, 3);
    await new Promise(r => setTimeout(r, 500));
    const j = a.juice();
    for (const e of S.enemies.slice()) if (!e.dead) window.__TD.killEnemy(e);
    return { shake: +S.viewShake.toFixed(3), dFire: j.fire - f0, dHit: j.hit - h0 };
  });
  ok(cam.shake === 0 && cam.dFire === 0 && cam.dHit === 0,
    "队友射击不触发玩家震动/命中反馈", JSON.stringify(cam));

  // 【10】热调生效
  const tune = await p.evaluate(() => window.__audit.aiTune({ fireDamage: 16 }));
  ok(tune.fireDamage === 16, "AI 数值可控制台热调", "fireDamage=" + tune.fireDamage);

  await p.screenshot({ path: out + "\\T21_AI队友.png" });
  fs.writeFileSync(out + "\\T21_AI快照.json", JSON.stringify({ cfg, built, rep, core, revive, threat, chip, cam }, null, 1));
  console.log("PASS_COUNT", pass, "FAIL_COUNT", fail);
  if (fail) throw new Error("T21 有 " + fail + " 条断言失败");
}, "T21_强力AI队友");
