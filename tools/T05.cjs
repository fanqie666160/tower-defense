const { run } = require("./verify.cjs");
run(async (p, out) => {
  const r = await p.evaluate(() => {
    window.__audit.place("mg", 3, 8, "player");
    const ids = window.__audit.synergies();
    return { ids, count: ids.length };
  });
  console.log("T05 SYNERGIES:", JSON.stringify(r));
  if (r.count < 6) throw new Error("词条不足 6 条");

  await p.waitForTimeout(6000);
  let last = await p.evaluate(() => window.__audit.lastSynergy());
  console.log("T05 LAST_AFTER_COMBAT:", last);

  if (!last) {
    // 兜底：直接走真实触发路径（玩家命中护甲目标 → 破甲弹药）
    const forced = await p.evaluate(() => {
      const e = window.__TD.spawnEnemy("armored");
      const a0 = e.armor;
      window.__TD.damageEnemy(e, 5, "weapon");
      return { id: window.__audit.lastSynergy(), armorBefore: a0, armorAfter: e.armor };
    });
    console.log("T05 FORCED:", JSON.stringify(forced));
    last = forced.id;
    if (forced.armorAfter >= forced.armorBefore) throw new Error("破甲未生效");
  }
  if (!last) throw new Error("6 秒内没有任何联动词条被触发");

  // 标记共享：玩家命中 → 塔优先索敌
  const mark = await p.evaluate(() => {
    const e = window.__TD.spawnEnemy("swarm");
    window.__TD.damageEnemy(e, 1, "weapon");
    return { marked: e.marked, markT: +e.markT.toFixed(2) };
  });
  console.log("T05 MARK:", JSON.stringify(mark));
  if (!mark.marked) throw new Error("标记共享未生效");

  await p.evaluate(() => window.__audit.place("flame", -3, 8, "player"));
  await p.waitForTimeout(1500);
  await p.screenshot({ path: out + "\\T05_战斗.png" });
}, "T05_武器塔联动");
