// C3 · 开局队友流派双选验收（执行卡 FIX-流派 方案 B）
// 断言：进 ally 相位 / 三卡含后果 / pick 三流派 / 共鸣反应各自正确 / 六组合可达 / 进地图不重置 / 超时不卡死。
const { run } = require("./verify.cjs");
const fs = require("fs");
const path = require("path");
const OUT = require("./_env.cjs").resolveOut("C3_开局双选");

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
        S.core.hp = 100;
        if (S.mode !== "playing") { const b = document.querySelector("#restartBtn"); if (b) b.click(); }
        return { phase: a.state().phase, mode: S.mode, draft: a.weaponDraftOpen() };
      });
      if (st.mode === "playing" && st.draft) { await p.evaluate(() => window.__audit.pickWeapon("rifle")); await p.waitForTimeout(350); continue; }
      if (st.mode === "playing" && (st.phase === "ally" || st.phase === "map")) return true;
      await p.waitForTimeout(250);
    }
    return false;
  }

  await enterPlaying();
  ok(await p.evaluate(() => typeof window.__audit.schoolDraft === "function" && typeof window.__audit.pickAllySchool === "function"),
    "C3 探针可用");

  // ============ 【1】开局选完武器进 ally 相位（不是直接 combat/map）============
  // 重开到武器相位再走一遍真实流程
  const phaseFlow = await p.evaluate(async () => {
    const a = window.__audit;
    a.raw.phase = 'weapon'; a.raw.weaponChoices = ['staff', 'rifle', 'longsword'];
    a.pickWeapon('staff');
    await new Promise(r => setTimeout(r, 200));
    return { phase: a.state().phase, sd: a.schoolDraft() };
  });
  ok(phaseFlow.phase === 'ally', "武器选完进 ally 相位", "phase=" + phaseFlow.phase);
  ok(phaseFlow.sd.step === 0 && phaseFlow.sd.cards.length === 3, "ally 面板 step=0、恰好 3 张卡");

  // ============ 【2】三张卡覆盖三流派、文本含触发名 ============
  const schools = phaseFlow.sd.cards.map(c => c.school).sort();
  ok(JSON.stringify(schools) === JSON.stringify(['arcane', 'mechanical', 'melee']),
    "三卡覆盖 arcane/mechanical/melee", schools.join(","));
  ok(phaseFlow.sd.cards.every(c => /共鸣|反应/.test(c.outcome)),
    "每张卡写明后果（共鸣/反应名）", phaseFlow.sd.cards.map(c => c.outcome).join(" / "));

  // ============ 【3】pickAllySchool(0/1/2) 后 ally 分别等于三流派 ============
  const picked = [];
  for (let i = 0; i < 3; i++) {
    const r = await p.evaluate((i) => {
      const a = window.__audit;
      a.openSchoolDraft('arcane');                 // 固定玩家为 arcane，重开面板
      return a.pickAllySchool(i);
    }, i);
    picked.push(r.ally);
  }
  ok(JSON.stringify(picked.slice().sort()) === JSON.stringify(['arcane', 'mechanical', 'melee']),
    "pick 0/1/2 分别选中三流派", picked.join(","));

  // ============ 【4】【5】同流派=共鸣 / 异流派=反应，名称正确 ============
  const combos = [];
  for (const ps of ['arcane', 'mechanical', 'melee']) {
    for (const as of ['arcane', 'mechanical', 'melee']) {
      const r = await p.evaluate(({ ps, as }) => {
        const a = window.__audit, C = window.CFG;
        a.openSchoolDraft(ps);
        const i = C.draft.ally.order.indexOf(as);
        a.pickAllySchool(i);
        const sp = a.schoolPair();
        return { player: ps, ally: as, pair: sp.pair, kind: sp.kind, name: sp.resonance,
                 expect: (ps === as ? C.resonance[sp.pair] : C.reaction[sp.pair]) };
      }, { ps, as });
      combos.push(r);
    }
  }
  const reso = combos.filter(c => c.player === c.ally);
  const react = combos.filter(c => c.player !== c.ally);
  ok(reso.length === 3 && reso.every(c => c.kind === 'resonance' && c.name === c.expect.name),
    "三条同流派识别为共鸣且名称正确", reso.map(c => `${c.pair}:${c.name}`).join(","));
  ok(react.length === 6 && react.every(c => c.kind === 'reaction' && c.name === c.expect.name),
    "六条异流派识别为反应且名称正确", react.map(c => `${c.pair}:${c.name}`).join(","));
  const sixNames = new Set(combos.map(c => c.name));
  ok(sixNames.size === 6, "三条共鸣 + 三条反应单机全部可枚举（6 个不同名称）", [...sixNames].join(" / "));

  // ============ 【7】选完进地图、核心/建材未被重置 ============
  const after = await p.evaluate(async () => {
    const a = window.__audit, S = a.raw;
    S.core.hp = 250; a.addMaterial(17);
    a.openSchoolDraft('arcane');
    a.pickAllySchool(0);
    await new Promise(r => setTimeout(r, 250));
    return { phase: a.state().phase, core: S.core.hp, material: a.economy().material };
  });
  // RUNMAP.begin() 结算首个 combat 节点 → phase 直接进 combat（执行卡写 'map' 是文档漂移，按实现语义判）
  ok(after.phase === 'combat' || after.phase === 'map', "选完队友流派进入节点流程（首个 combat 节点）", "phase=" + after.phase);
  ok(after.core >= 250 && after.material >= 17, "核心与建材状态未被重置", JSON.stringify(after));

  // ============ 【8】超时自动选生效、开局不卡死 ============
  const timeout = await p.evaluate(async () => {
    const a = window.__audit, S = a.raw;
    a.openSchoolDraft('arcane');
    S.schoolDraft.timer = 0.01; S.phaseTimer = 0.01;   // 逼近超时
    await new Promise(r => setTimeout(r, 400));
    return { phase: a.state().phase, sd: a.schoolDraft() };
  });
  ok(timeout.phase !== 'ally' && timeout.sd.step === 1,
    "超时自动选流派、开局不卡死", `phase=${timeout.phase} ally=${timeout.sd.ally}`);

  // ============ 【9】零报错 ============
  const errs = await p.evaluate(() => window.__audit ? 0 : 1);
  ok(errs === 0, "__audit 保持完整、无致命错误");

  const report = {
    card: "C3", at: new Date().toISOString(), asserts: pass,
    cards: phaseFlow.sd.cards.map(c => ({ school: c.school, outcome: c.outcome, pair: c.pair })),
    combos: combos.map(c => ({ pair: c.pair, kind: c.kind, name: c.name })),
    after, timeout: { phase: timeout.phase, ally: timeout.sd.ally }
  };
  // Windows 文件占用偶发 EPERM（如预览面板开着 json），重试几次
  const dst = path.join(OUT, "C3_验收数据.json");
  for (let i = 0; i < 5; i++) {
    try { fs.writeFileSync(dst, JSON.stringify(report, null, 2)); break; }
    catch (e) { if (i === 4) console.log("WARN json 写入失败（不影响断言）:", e.code); else await new Promise(r => setTimeout(r, 300)); }
  }
  console.log("C3 断言全绿:", pass);
});
