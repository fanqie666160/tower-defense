/* D4 平衡回填验收
 * 逐条断言：
 *   ① js/ 目录 + 军械库规格文档无 PLACEHOLDER 残留（node 侧 fs 扫描）
 *   ② 装备升阶费用表 = [0,0,40,110,220]，4 件满阶总消费 1480
 *   ③ 天赋 12 条总解锁费 1260；养成总账 = 2740
 *   ④ 产出核算：首通总量 41 = 30+3+3+5；无尽 10 波 = 36；首通锚点 41 ≥ 40
 *   ⑤ 无尽曲线定案：hpMul(10)=1.12^9≈2.4972、countMul(10)=1.08^9≈1.9990
 *   ⑥ 章节梯度 / 章末 BOSS 弱化 0.55 / BOSS 掉落 3/5 定案值生效（CFG 直读）
 *   ⑦ 首通锚点端到端：addCores(41) → 升 core 到 II 成功，剩 1 核，值 7.5%
 *   ⑧ cap 真实约束：core 升满 IV（12.5%）后 armor II → 21.5% > 20% 被拒
 *   ⑨ 满配理论总加成 35% > 上限 20%（上限有意义）
 *   ⑩ 军械库 UI 渲染后页面无 PLACEHOLDER 文案；升阶费用文案 = 晶核 40
 *   ⑪ ERRORS = 0
 */
const { launch, outDir } = require("./_env.cjs");
const fs = require("fs");
const path = require("path");

const sleep = ms => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
function ok(cond, name, detail) {
  if (cond) { pass++; console.log("PASS", name, detail == null ? "" : detail); }
  else { fail++; console.log("FAIL", name, detail == null ? "" : detail); }
}

// ---------- ① 源码 / 文档扫描（node 侧，不依赖浏览器） ----------
function scanPlaceholders() {
  const root = path.join(__dirname, "..");
  const hits = [];
  const jsDir = path.join(root, "js");
  for (const f of fs.readdirSync(jsDir)) {
    if (!f.endsWith(".js")) continue;
    const txt = fs.readFileSync(path.join(jsDir, f), "utf8");
    if (txt.includes("PLACEHOLDER")) hits.push("js/" + f);
  }
  const doc = path.join(root, "军械库界面规格文档.md");
  const dtxt = fs.readFileSync(doc, "utf8");
  if (dtxt.includes("PLACEHOLDER") || dtxt.includes("【PLACEHOLDER")) hits.push("军械库界面规格文档.md");
  return hits;
}

(async () => {
  const out = outDir("D4_平衡回填");
  const b = await launch({ headless: true,
    args: ["--no-sandbox", "--use-gl=angle", "--use-angle=swiftshader"] });
  const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
  await p.addInitScript(() => { try { localStorage.removeItem("td_meta_save_v1"); } catch (e) {} });
  const errs = [];
  p.on("pageerror", e => errs.push(String(e).slice(0, 240)));
  p.on("console", m => { if (m.type() === "error") errs.push(m.text().slice(0, 240)); });

  await p.goto("http://127.0.0.1:8099/index.html?v=" + Date.now(),
    { waitUntil: "domcontentloaded" });
  await sleep(3200);

  // ---------- ① 占位符清零 ----------
  const hits = scanPlaceholders();
  ok(hits.length === 0, "D4：js 目录 + 规格文档无 PLACEHOLDER 残留", JSON.stringify(hits));

  // ---------- ②③ 费用表与总账 ----------
  const acc = await p.evaluate(() => {
    const M = window.META;
    const equipCost = M.UPGRADE_COST.slice();
    const equipTotal = M.EQUIP_DEFS.reduce((s, d) => {
      // 每件从 I 升到 IV 的费用 = cost[2]+cost[3]+cost[4]
      return s + equipCost[2] + equipCost[3] + equipCost[4];
    }, 0);
    const talentTotal = M.TALENT_DEFS.reduce((s, t) => s + t.cost, 0);
    return { equipCost, equipTotal, talentTotal, grand: equipTotal + talentTotal,
             talentCount: M.TALENT_DEFS.length, cap: M.TOTAL_CAP_PCT };
  });
  ok(JSON.stringify(acc.equipCost) === "[0,0,40,110,220]",
    "D4：装备升阶费用表 = [0,0,40,110,220]", JSON.stringify(acc.equipCost));
  ok(acc.equipTotal === 1480, "D4：4 件满阶总消费 = 1480", JSON.stringify({ equipTotal: acc.equipTotal }));
  ok(acc.talentCount === 12 && acc.talentTotal === 1260,
    "D4：天赋 12 条总解锁费 = 1260", JSON.stringify({ talentTotal: acc.talentTotal }));
  ok(acc.grand === 2740, "D4：养成总账 = 2740（装备 1480 + 天赋 1260）", JSON.stringify({ grand: acc.grand }));

  // ---------- ④ 产出核算与锚点 ----------
  const income = await p.evaluate(() => {
    const E = window.CFG.endless, D = window.CFG.boss.coreDrop;
    const storyTotal = E.storyClearCores + D.chapterBoss * 2 + D.finalBoss; // 章末×2 + 末章
    const endless10 = 10 * E.coresPerWave + Math.floor(10 / window.CFG.endless.everyBossWaves) * D.chapterBoss;
    return { story: E.storyClearCores, dropCh: D.chapterBoss, dropFin: D.finalBoss,
             perWave: E.coresPerWave, storyTotal, endless10 };
  });
  ok(income.storyTotal === 41,
    "D4：首通总量 = 30 + 3 + 3 + 5 = 41", JSON.stringify(income));
  ok(income.endless10 === 36,
    "D4：无尽 10 波产出 = 30 + 6 = 36", JSON.stringify({ endless10: income.endless10 }));
  ok(income.storyTotal >= acc.equipCost[2],
    "D4：首通锚点成立（41 ≥ 装备 L2 费用 40，首通立刻完成一次消费）",
    JSON.stringify({ storyTotal: income.storyTotal, l2: acc.equipCost[2] }));
  ok(income.storyTotal + income.endless10 >= 60,
    "D4：短刷锚点成立（首通 + 无尽 10 波 = 77 ≥ 最低消费点 60）",
    JSON.stringify({ sum: income.storyTotal + income.endless10 }));

  // ---------- ⑤ 无尽曲线定案 ----------
  const curve = await p.evaluate(() => {
    const E = window.CFG.endless;
    const hp = w => Math.pow(1 + E.growthHp, w - 1);
    const ct = w => Math.pow(1 + E.growthCount, w - 1);
    return { hp10: hp(10), ct10: ct(10), hp15: hp(15), hp20: hp(20) };
  });
  ok(Math.abs(curve.hp10 - Math.pow(1.12, 9)) < 1e-9 && Math.abs(curve.hp10 - 2.7731) < 5e-4,
    "D4：无尽曲线 hpMul(10) = 1.12^9 ≈ 2.7731", JSON.stringify({ hp10: curve.hp10.toFixed(4) }));
  ok(Math.abs(curve.ct10 - Math.pow(1.08, 9)) < 1e-9,
    "D4：数量曲线 countMul(10) = 1.08^9 ≈ 1.9990", JSON.stringify({ ct10: curve.ct10.toFixed(4) }));
  ok(curve.hp20 > 8 && curve.hp20 < 9,
    "D4：第 20 波 ≈ ×8.6 → 15~20 波触顶（一把 10~20 波节奏）", JSON.stringify({ hp20: curve.hp20.toFixed(3) }));

  // ---------- ⑥ 梯度 / 弱化 / 掉落定案值 ----------
  const statics = await p.evaluate(() => {
    const R = window.CFG.runMap;
    return { scale: R.chapterScale.map(c => [c.hpMul, c.countMul]),
             bossHpMul: R.chapterBoss.hpMul,
             drop: window.CFG.boss.coreDrop };
  });
  ok(JSON.stringify(statics.scale) === "[[1,1],[1.35,1.15],[1.7,1.3]]",
    "D4：章节梯度定案 ×1 / ×1.35 / ×1.7", JSON.stringify(statics.scale));
  ok(statics.bossHpMul === 0.55, "D4：章末 BOSS 血量弱化 0.55 定案", JSON.stringify({ hpMul: statics.bossHpMul }));
  ok(statics.drop.chapterBoss === 3 && statics.drop.finalBoss === 5,
    "D4：BOSS 掉落 3/5 定案", JSON.stringify(statics.drop));

  // ---------- ⑦ 军械库 UI 无占位文案（须在升阶断言前：fresh 存档 core=I，费用才显示 40） ----------
  const ui = await p.evaluate(() => {
    window.MetaUI.open();
    const html = document.body.innerHTML;
    return { hasPh: html.includes("PLACEHOLDER"),
             hasCost: html.includes("晶核 40"),
             open: !document.getElementById("metaPanel").classList.contains("hidden") };
  });
  ok(ui.open && !ui.hasPh,
    "D4：军械库 UI 渲染后无 PLACEHOLDER 文案", JSON.stringify(ui));
  ok(ui.hasCost, "D4：升阶费用文案 = 「晶核 40」（定案值上屏）", JSON.stringify({ hasCost: ui.hasCost }));
  await p.evaluate(() => window.MetaUI.close());

  // ---------- ⑧ 首通锚点端到端 ----------
  const firstRun = await p.evaluate(() => {
    const M = window.META;
    M.state().cores = 0;                       // fresh 起点
    M.addCores(41);                            // 模拟首通总产出
    const r = M.upgradeEquip("core");          // 升第一件装备到 II
    return { ok: r.ok, lvl: r.lvl, cores: M.state().cores, value: M.equipValue("core") };
  });
  ok(firstRun.ok && firstRun.lvl === 2 && firstRun.cores === 1 && firstRun.value === 7.5,
    "D4：首通锚点端到端（41 核 → core 升 II，剩 1 核，武器伤害 +7.5%）", JSON.stringify(firstRun));

  // ---------- ⑨ cap 真实约束 ----------
  const capChk = await p.evaluate(() => {
    const M = window.META;
    M.addCores(9999);
    M.upgradeEquip("core");                    // III → 10%
    const r4 = M.upgradeEquip("core");         // IV → 12.5%
    const total = M.totalPct();                // 12.5 + 4 + 3 = 19.5
    const rCap = M.upgradeEquip("armor");      // II → 21.5% → 拒
    return { lvl4: r4.lvl, total, reason: rCap.reason, cap: rCap.cap };
  });
  ok(capChk.lvl4 === 4 && Math.abs(capChk.total - 19.5) < 1e-9 && capChk.reason === "cap_exceeded",
    "D4：cap 真实约束（core IV 后 19.5%，armor II 21.5% > 20% 被拒）", JSON.stringify(capChk));

  // ---------- ⑩ 满配理论 35% > 20% ----------
  const theory = await p.evaluate(() => {
    const M = window.META;
    return { full: M.EQUIP_DEFS.reduce((s, d) => s + d.basePct * 2.5, 0), cap: M.TOTAL_CAP_PCT };
  });
  ok(Math.abs(theory.full - 35) < 1e-9 && theory.full > theory.cap,
    "D4：满配理论总加成 35% > 上限 20%（上限有取舍意义）", JSON.stringify(theory));

  console.log("RESULT: PASS_COUNT " + pass + " FAIL_COUNT " + fail);
  if (fail === 0) {
    fs.writeFileSync(path.join(out, "D4.snapshot.json"),
      JSON.stringify({ acc, income, curve, statics, firstRun, capChk, theory, ui }, null, 2));
  }
  console.log("ERRORS:", errs.length ? errs.slice(0, 8) : "none");
  await b.close();
  if (errs.length || fail) process.exit(1);
})().catch(e => { console.error("FATAL", e); process.exit(1); });
