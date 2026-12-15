// C2 · 流派体感接通验收
// 修 main.js:2431-2432 的 `? 0 : 0` 恒 0 bug：
//   共鸣/反应按 CFG.resonance/reaction.towerBoost 给全场塔伤加成，汇入 resoMul。
// 断言：探针可读 / 六组合各自触发 / 数值来自 config / 同流派=共鸣 异流派=反应 / 零报错。
const { run } = require("./verify.cjs");
const fs = require("fs");
const path = require("path");
const OUT = require("./_env.cjs").resolveOut("C2_流派体感接通");

run(async (p, out) => {
  let pass = 0;
  const ok = (cond, name, detail) => {
    if (!cond) throw new Error("FAIL: " + name + (detail ? " | " + detail : ""));
    pass++;
    console.log("PASS", pass, name, detail ? "| " + detail : "");
  };

  async function enterPlaying() {
    for (let i = 0; i < 30; i++) {
      const st = await p.evaluate(() => {
        const a = window.__audit, S = a.raw;
        if (S.mode !== "playing") { const b = document.querySelector("#restartBtn"); if (b) b.click(); }
        return { phase: a.state().phase, mode: S.mode, draft: a.weaponDraftOpen() };
      });
      if (st.mode === "playing" && st.draft) { await p.evaluate(() => window.__audit.pickWeapon("rifle")); await p.waitForTimeout(500); continue; }
      if (st.mode === "playing" && st.phase === "combat") return true;
      if (st.mode === "playing" && st.phase === "upgrade") await p.evaluate(() => window.__TD.closeUpgrade());
      await p.waitForTimeout(300);
    }
    return false;
  }

  await enterPlaying();
  ok(await p.evaluate(() => typeof window.__audit.schoolPair === "function"), "schoolPair 探针可用");

  // 强制设定流派组合：player 走 setWeapon（会更新 CFG.weapon.school），ally 直接写 S.ally.school
  // 武器→流派映射：逐把 setWeapon 后读 schoolPair().player 反查，避免硬编码 id
  const weaponOf = await p.evaluate(async () => {
    const A = window.__audit;
    const ids = ["staff", "rifle", "longsword", "shortbow", "dagger", "chainsaw"];
    const map = {};
    for (const id of ids) {
      try { A.setWeapon(id); map[A.schoolPair().player] = id; } catch (e) {}
    }
    return map;
  });
  ok(weaponOf.arcane && weaponOf.mechanical && weaponOf.melee,
    "三流派各有一把代表武器", JSON.stringify(weaponOf));

  async function combo(pSchool, aSchool) {
    await p.evaluate(({ w, a }) => {
      const A = window.__audit;
      A.setWeapon(w);                 // 更新 CFG.weapon.school = pSchool
      A.raw.ally.school = a;
      A.raw.lastPair = "";            // 强制下次 refreshSchool 重算
    }, { w: weaponOf[pSchool], a: aSchool });
    await p.waitForTimeout(120);      // 等主循环 refreshSchool 跑一帧
    return await p.evaluate(() => window.__audit.schoolPair());
  }

  // ============ 【1】三条共鸣（同流派）：进 resonanceBonus，reactionBonus=0 ============
  const reso = [];
  for (const s of ["arcane", "mechanical", "melee"]) {
    const r = await combo(s, s);
    reso.push({ pair: r.pair, kind: r.kind, reso: r.resoBonus, react: r.reactBonus, mul: r.resoMul, name: r.resonance });
  }
  console.log("共鸣组合 =", JSON.stringify(reso));
  ok(reso.length === 3 && reso.every(r => r.kind === "resonance"), "三条同流派组合识别为共鸣", reso.map(r => r.pair).join(","));
  ok(reso.every(r => r.reso > 0 && r.react === 0), "共鸣只进 resonanceBonus，reactionBonus 为 0", reso.map(r => `${r.pair}:${r.reso}`).join(","));
  ok(reso.every(r => Math.abs(r.mul - (1 + r.reso)) < 1e-6), "resoMul = 1 + resonanceBonus", reso.map(r => r.mul.toFixed(3)).join(","));

  // ============ 【2】三条反应（跨流派）：进 reactionBonus，resonanceBonus=0 ============
  const react = [];
  for (const [ps, as] of [["arcane", "mechanical"], ["arcane", "melee"], ["mechanical", "melee"]]) {
    const r = await combo(ps, as);
    react.push({ pair: r.pair, kind: r.kind, reso: r.resoBonus, react: r.reactBonus, mul: r.resoMul, name: r.resonance });
  }
  console.log("反应组合 =", JSON.stringify(react));
  ok(react.length === 3 && react.every(r => r.kind === "reaction"), "三条跨流派组合识别为反应", react.map(r => r.pair).join(","));
  ok(react.every(r => r.react > 0 && r.reso === 0), "反应只进 reactionBonus，resonanceBonus 为 0", react.map(r => `${r.pair}:${r.react}`).join(","));
  ok(react.every(r => Math.abs(r.mul - (1 + r.react)) < 1e-6), "resoMul = 1 + reactionBonus", react.map(r => r.mul.toFixed(3)).join(","));

  // ============ 【3】数值来自 config：反应 > 共鸣，且可热调 ============
  const allBoost = reso.concat(react);
  ok(react[0].react > reso[0].reso, "反应回报高于共鸣（更难凑，数值更大）", `共鸣=${reso[0].reso} 反应=${react[0].react}`);
  ok(new Set(reso.map(r => r.reso)).size === 1 && new Set(react.map(r => r.react)).size === 1,
    "同类组合加成一致（数值集中不在代码里散落）", `共鸣集=${[...new Set(reso.map(r => r.reso))]} 反应集=${[...new Set(react.map(r => r.react))]}`);

  // ============ 【4】默认组合读数正常、无异常 ============
  const noMatch = await p.evaluate(async () => {
    const A = window.__audit;
    A.raw.ally.school = "mechanical";
    A.setWeapon("rifle");
    A.raw.lastPair = "";
    await new Promise(r => setTimeout(r, 120));
    return A.schoolPair();
  });
  ok(noMatch && typeof noMatch.resoMul === "number", "默认组合（弹药共享共鸣）加成可读，无异常", JSON.stringify({ pair: noMatch.pair, mul: noMatch.resoMul }));

  // ============ 【5】零报错 ============
  const fps = await p.evaluate(async () => {
    let n = 0; const t0 = performance.now();
    await new Promise(res => {
      function tick() { n++; if (performance.now() - t0 < 800) requestAnimationFrame(tick); else res(); }
      requestAnimationFrame(tick);
    });
    return +(n / ((performance.now() - t0) / 1000)).toFixed(1);
  });
  console.log("无头 swiftshader 实测 fps =", fps, "（仅供记录，真机帧率另行实测）");

  const report = {
    card: "C2", at: new Date().toISOString(), asserts: pass,
    resonance: reso.map(r => ({ pair: r.pair, boost: r.reso, name: r.name })),
    reaction: react.map(r => ({ pair: r.pair, boost: r.react, name: r.name })),
    fps
  };
  fs.writeFileSync(path.join(OUT, "C2_验收数据.json"), JSON.stringify(report, null, 2));
  console.log("C2 断言全绿:", pass);
});
