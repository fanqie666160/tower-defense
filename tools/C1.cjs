// C1 · 双核互锁验收
// 目标：塔击杀 → 玩家武器临时增益，射击从旁路回到主干。
// 方向 tower→weapon，与 P3 词条 resonance（weapon→tower 充能）反向，独立字段 S.towerFeed。
// 断言：探针默认 0 层 / 单次击杀攻速穿透可测 / 层数封顶且 boss 给 2 层 / 计时衰减归零 /
//   真实击杀链路触发 / 穿透提高实际伤害 / 独立字段不被 mods 冲掉 / 零报错。
const { run } = require("./verify.cjs");
const fs = require("fs");
const path = require("path");
const OUT = require("./_env.cjs").resolveOut("C1_双核互锁");

run(async (p, out) => {
  let pass = 0;
  const ok = (cond, name, detail) => {
    if (!cond) throw new Error("FAIL: " + name + (detail ? " | " + detail : ""));
    pass++;
    console.log("PASS", pass, name, detail ? "| " + detail : "");
  };

  const setup = () => p.evaluate(() => {
    const a = window.__audit, S = a.raw;
    S.phase = "combat";
    a.aiTune({ enabled: false });
    a.resetTowerFeed();
  });

  // ============ 【1】探针可读 + 默认 0 层 ============
  await setup();
  const init = await p.evaluate(() => window.__audit.towerFeed());
  ok(init.stack === 0 && init.t === 0 && init.fed === 0 && init.cap === 4
      && init.duration === 6 && init.rofMul === 1 && init.pierce === 0,
    "探针可读：默认 0 层、配置 cap=4/duration=6、无增益", JSON.stringify(init));

  // ============ 【2】单次塔击杀 → 攻速/穿透可测变化 ============
  const one = await p.evaluate(() => window.__audit.forceTowerKill(1));
  ok(one.stack === 1 && one.fed === 1 && one.t === 6 && one.rofMul === 1.06
      && one.pierce === 0.06 && one.fireCdNow < one.fireCdBase,
    "一次塔击杀：+1 层、攻速 ×1.06、穿透 0.06、开火间隔缩短",
    JSON.stringify({ stack: one.stack, rofMul: one.rofMul, pierce: one.pierce,
      fireCd: one.fireCdBase + "->" + one.fireCdNow }));

  // ============ 【3】层数封顶 + Boss 一次给 2 层 ============
  const cap = await p.evaluate(() => {
    const a = window.__audit;
    a.resetTowerFeed();
    const many = a.forceTowerKill(20);
    a.resetTowerFeed();
    const boss = a.forceTowerKill(1, "boss");
    return { many, boss };
  });
  ok(cap.many.stack === 4 && cap.many.peak === 4 && cap.many.rofMul === 1.24
      && cap.many.pierce === 0.24 && cap.boss.stack === 2,
    "层数封顶 4（满层 +24% 攻速 / 0.24 穿透），Boss 单次给 2 层",
    JSON.stringify({ many: cap.many.stack, rofMul: cap.many.rofMul,
      pierce: cap.many.pierce, boss: cap.boss.stack }));
  await p.screenshot({ path: path.join(OUT, "C1_塔链增益.png") });

  // ============ 【4】计时衰减归零 ============
  const decay = await p.evaluate(() => {
    const a = window.__audit;
    a.forceTowerKill(4);
    const before = a.towerFeed();
    const after = a.decayTowerFeed(6);
    return { before, after };
  });
  ok(decay.before.stack === 4 && decay.after.stack === 0 && decay.after.t === 0
      && decay.after.rofMul === 1 && decay.after.pierce === 0
      && decay.after.fireCdNow === decay.after.fireCdBase,
    "6 秒后计时归零、层数清空、攻速/穿透恢复基线",
    JSON.stringify({ before: decay.before.stack, after: decay.after.stack,
      rof: decay.after.rofMul, fireCd: decay.after.fireCdNow }));

  // ============ 【5】真实击杀链路（damageEnemy→killEnemy→feedWeaponFromTower）============
  const real = await p.evaluate(() => {
    window.__audit.resetTowerFeed();
    return window.__audit.killByTower("swarm");
  });
  ok(real && real.dead && real.after.fed === real.before.fed + 1
      && real.after.stack === real.before.stack + 1,
    "塔来源真实击杀走完整链路后 fed/层数各 +1",
    JSON.stringify(real));

  // ============ 【6】穿透提高实际输出（同一发 100 伤害打 armor=0.5 的装甲兵）============
  const armor = await p.evaluate(() => ({
    bare: window.__audit.armorProbe(0),
    full: window.__audit.armorProbe(4)
  }));
  ok(armor.bare.armor === 0.5 && armor.bare.dealt === 50
      && armor.full.pierce === 0.24 && armor.full.dealt > armor.bare.dealt,
    "满层穿透让同一发武器对装甲兵伤害 50 → 74",
    JSON.stringify({ bare: armor.bare.dealt, full: armor.full.dealt, armor: armor.bare.armor }));

  // ============ 【7】独立字段：词条刷新 mods 不冲掉塔链增益 ============
  const indep = await p.evaluate(() => {
    const a = window.__audit, S = a.raw;
    a.resetTowerFeed();
    a.forceTowerKill(3);
    const before = { modsRof: S.mods.weaponRof, feedRof: a.towerFeed().rofMul };
    S.mods.weaponRof = 1.5;   // 模拟词条系统重写 mods
    const after = a.towerFeed();
    S.mods.weaponRof = before.modsRof;
    return { before, after };
  });
  ok(indep.before.modsRof === 1 && indep.before.feedRof === 1.18
      && indep.after.rofMul === 1.18,
    "塔链增益独立于 S.mods，词条刷新不冲掉（3 层恒 ×1.18）",
    JSON.stringify({ before: indep.before.feedRof, after: indep.after.rofMul }));

  // ============ 【8】零报错 ============
  const alive = await p.evaluate(() => window.__audit ? 0 : 1);
  ok(alive === 0, "__audit 保持完整、无致命错误");

  const report = {
    card: "C1", at: new Date().toISOString(), asserts: pass,
    summary: {
      direction: "tower→weapon",
      default: init,
      oneHit: { stack: one.stack, rofMul: one.rofMul, pierce: one.pierce,
        fireCd: one.fireCdBase + "->" + one.fireCdNow },
      cap: { stack: cap.many.stack, rofMul: cap.many.rofMul,
        pierce: cap.many.pierce, bossStacks: cap.boss.stack },
      decay: { from: decay.before.stack, to: decay.after.stack, rofMul: decay.after.rofMul },
      realKill: real,
      armor: { bare: armor.bare.dealt, full: armor.full.dealt },
      independentOfMods: indep.after.rofMul
    },
    note: "S.towerFeed 独立字段，不写 S.mods；与 P3 词条 resonance（weapon→tower）方向相反、命名区分"
  };
  const dst = path.join(OUT, "C1_验收数据.json");
  for (let i = 0; i < 5; i++) {
    try { fs.writeFileSync(dst, JSON.stringify(report, null, 2)); break; }
    catch (e) { if (i === 4) console.log("WARN json 写入失败（不影响断言）:", e.code); else await new Promise(r => setTimeout(r, 300)); }
  }
  console.log("C1 断言全绿:", pass);
});
