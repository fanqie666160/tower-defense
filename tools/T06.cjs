const { run } = require("./verify.cjs");
run(async (p, out) => {
  // 1) 结构约束：200 次
  const r = await p.evaluate(() => {
    const bad = [];
    for (let i = 0; i < 200; i++) {
      const d = window.__audit.rollDraft();
      if (!d) return { error: "需要暴露 __audit.rollDraft()" };
      const kinds = d.map(u => u.kind);
      if (!kinds.includes("weapon") || !kinds.includes("tower")) bad.push(kinds);
    }
    return { bad: bad.length, sample: bad.slice(0, 3) };
  });
  console.log("T06 ASSERT:", JSON.stringify(r));
  if (r.error) throw new Error(r.error);
  if (r.bad > 0) throw new Error("结构约束失败 " + r.bad + " 次");

  // 2) 软保底：某类池空 → 计数递增；恢复后强制补出并清零
  const pity = await p.evaluate(() => {
    const all = window.CFG.upgrades;
    window.CFG.upgrades = all.filter(u => u.kind !== "weapon");
    const p1 = window.__audit.draft().pity;
    window.__audit.rollDraft();
    const p2 = window.__audit.draft().pity;
    window.__audit.rollDraft();
    const p3 = window.__audit.draft().pity;
    window.CFG.upgrades = all;
    const forced = window.__audit.rollDraft();
    const p4 = window.__audit.draft().pity;
    return { p1, p2, p3, forced: forced.map(u => u.kind), p4 };
  });
  console.log("T06 PITY:", JSON.stringify(pity));
  if (!(pity.p3.weapon >= 2)) throw new Error("缺类计数未递增");
  if (!pity.forced.includes("weapon")) throw new Error("保底未强制补出武器");
  if (pity.p4.weapon !== 0) throw new Error("保底触发后计数未清零");

  // 3) 面板：卡片带类型标签
  const panel = await p.evaluate(() => {
    window.__TD.endWave();
    return {
      phase: window.__audit.state().phase,
      cards: [...document.querySelectorAll("#upGrid .up-card")].map(el => el.innerText.replace(/\s+/g, " ").trim())
    };
  });
  console.log("T06 PANEL:", JSON.stringify(panel));
  if (panel.cards.length !== 3) throw new Error("三选一卡片数不为 3");
  await p.screenshot({ path: out + "\\T06_三选一.png" });
}, "T06_三选一");
