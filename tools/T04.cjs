const { run } = require("./verify.cjs");
run(async (p, out) => {
  const r0 = await p.evaluate(() => window.__audit.schoolPair());
  console.log("T04 DEFAULT:", JSON.stringify(r0));
  if (!r0.pair) throw new Error("流派判定未实现");

  const seq = [
    { school: "arcane", expect: "电磁麻痹" },
    { school: "melee", expect: "破甲弹幕" },
    { school: "mechanical", expect: "弹药共享" }
  ];
  for (const s of seq) {
    const r = await p.evaluate((sc) => {
      window.CFG.weapon.school = sc;
      return window.__audit.schoolPair();
    }, s.school);
    console.log("T04 SWITCH", s.school, ":", JSON.stringify(r));
    if (r.resonance !== s.expect) throw new Error("流派 " + s.school + " 应为 " + s.expect + "，实际 " + r.resonance);
    await p.waitForTimeout(300);
  }
  // 双法术共鸣（同流派）
  const rSame = await p.evaluate(() => {
    window.CFG.weapon.school = "arcane";
    window.__audit.raw.ally.school = "arcane";
    return window.__audit.schoolPair();
  });
  console.log("T04 SAME:", JSON.stringify(rSame));
  if (rSame.resonance !== "双附魔" || rSame.kind !== "resonance") throw new Error("双法术共鸣未成立");

  // 回到跨流派，截图时标签应可见
  await p.evaluate(() => {
    window.CFG.weapon.school = "arcane";
    window.__audit.raw.ally.school = "mechanical";
  });
  await p.waitForTimeout(200);
  const tag = await p.evaluate(() => {
    const el = document.getElementById("schoolTag");
    return el ? { text: el.textContent, opacity: getComputedStyle(el).opacity } : null;
  });
  console.log("T04 TAG:", JSON.stringify(tag));
  if (!tag) throw new Error("HUD 未显示流派标签");
  await p.screenshot({ path: out + "\\T04_流派HUD.png" });
  console.log("T04 BONUS:", JSON.stringify(await p.evaluate(() => ({ r: window.__audit.raw.resonanceBonus, x: window.__audit.raw.reactionBonus }))));
}, "T04_流派共鸣反应");
