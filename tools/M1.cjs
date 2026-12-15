/* M1 军械库（局外养成）界面 验收
 * 断言（规格文档 §6）：
 *  0. 脚本加载无冲突：window.META / MetaUI / __audit.meta 存在
 *  1. 主菜单入口 → 面板打开；装备页 4 槽；天赋页 12 条；标签切换
 *  2. 携带位 >3 拒绝（carry_full），携带数保持 3
 *  3. 升阶超总加成上限被拒（cap_exceeded）；UI 按钮置灰并显示原因
 *  4. 晶核永不为负：addCores 负超额被拒
 *  5. 存档持久：改状态 → 刷新 → 完全还原
 *  6. 存档版本不匹配：拒绝加载且不清档（原数据保留）
 *  7. ERRORS：pageerror / console.error 为零
 */
const { launch, outDir } = require("./_env.cjs");

const sleep = ms => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
function ok(cond, name, detail) {
  if (cond) { pass++; console.log("PASS", name, detail == null ? "" : detail); }
  else { fail++; console.log("FAIL", name, detail == null ? "" : detail); }
}

(async () => {
  outDir("M1_军械库");
  // 2026-12-11 环境适配：旧机 d3d11 下 R7 200 老驱动 headless 着色器编译必报 console 错误
  // （探针实证：主界面静置即 22 条 THREE.WebGLProgram 错误，与 M1 代码无关）。
  // 改用 swiftshader 软件渲染：同机实测 0 错误，与旧机验收环境等价。
  const b = await launch({ headless: true,
    args: ["--no-sandbox", "--use-gl=angle", "--use-angle=swiftshader"] });
  const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
  const errs = [];
  p.on("pageerror", e => errs.push(String(e).slice(0, 200)));
  p.on("console", m => { if (m.type() === "error") errs.push(m.text().slice(0, 200)); });

  const url = "http://127.0.0.1:8099/index.html?v=" + Date.now();
  await p.goto(url, { waitUntil: "domcontentloaded" });
  await sleep(1500);
  // 手动清档（不用 addInitScript——它会在每次 reload 前清档，毁掉持久化断言）
  await p.evaluate(() => localStorage.removeItem("td_meta_save_v1"));
  await p.reload({ waitUntil: "domcontentloaded" });
  await sleep(2500);

  // ---------- 【0】脚本加载 ----------
  const loaded = await p.evaluate(() => ({
    meta: !!window.META, ui: !!window.MetaUI,
    audit: !!(window.__audit && window.__audit.meta),
    equipDefs: window.META ? window.META.EQUIP_DEFS.length : 0,
    talentDefs: window.META ? window.META.TALENT_DEFS.length : 0
  }));
  ok(loaded.meta && loaded.ui && loaded.audit, "META/MetaUI/__audit.meta 全部就绪", JSON.stringify(loaded));
  ok(loaded.equipDefs === 4 && loaded.talentDefs === 12, "装备 4 件 / 天赋 12 条定义齐",
    "equip=" + loaded.equipDefs + " talent=" + loaded.talentDefs);

  // ---------- 【1】入口与面板 ----------
  const open1 = await p.evaluate(() => {
    const btn = document.getElementById("metaBtn");
    if (!btn) return { btn: false };
    btn.click();
    const panel = document.getElementById("metaPanel");
    const slots = document.querySelectorAll(".meta-slot").length;
    return { btn: true, visible: panel && !panel.classList.contains("hidden"), slots };
  });
  ok(open1.btn && open1.visible && open1.slots === 4, "主菜单入口打开面板，装备页 4 槽", JSON.stringify(open1));

  const tab2 = await p.evaluate(() => {
    document.querySelector('.meta-tab[data-tab="talent"]').click();
    return {
      rows: document.querySelectorAll(".meta-talent").length,
      carry: document.querySelectorAll(".meta-carry").length
    };
  });
  ok(tab2.rows === 12 && tab2.carry === 3, "天赋页 12 条 + 携带位 3 格", JSON.stringify(tab2));
  await p.evaluate(() => window.MetaUI.close());

  // ---------- 【2】规则层：晶核 / 携带位 / 升阶上限 ----------
  const rules = await p.evaluate(() => {
    const a = window.__audit.meta;
    a.addCores(10000);
    const coresAfter = a.state().cores;
    const neg = a.addCores(-999999);            // 应被拒：不为负
    const coresKept = a.state().cores;          // 立刻取值，避免后续消费污染
    ["level1", "level2"].forEach(l => a.markCleared(l));
    a.markEndless();
    const unlocks = ["t1", "t2", "t3", "t4", "t5"].map(id => a.unlockTalent(id).ok);
    const c1 = a.toggleCarry("t1"), c2 = a.toggleCarry("t2"), c3 = a.toggleCarry("t3");
    const c4 = a.toggleCarry("t4");             // 第 4 条应被拒
    const up1 = a.upgradeEquip("core");          // II
    const up2 = a.upgradeEquip("core");          // III
    const up3 = a.upgradeEquip("core");          // IV → 总 19.5%
    const upCap = a.upgradeEquip("armor");       // II 会到 21.5% → 拒
    return {
      coresAfter, negOk: neg === false, coresKept,
      unlocks, carried: a.state().talents.carried.length, c4,
      coreLvl: a.state().equip.core.lvl, up1: up1.ok, up2: up2.ok, up3: up3.ok,
      upCap, total: a.summary().totalPct
    };
  });
  ok(rules.negOk && rules.coresKept === rules.coresAfter, "晶核负超额被拒，余额不变",
    "cores=" + rules.coresKept);
  ok(rules.unlocks.every(Boolean), "t1~t5 解锁成功", JSON.stringify(rules.unlocks));
  ok(rules.carried === 3 && rules.c4 && rules.c4.reason === "carry_full",
    "携带位 >3 拒绝，保持 3 条", "carried=" + rules.carried + " c4=" + JSON.stringify(rules.c4));
  ok(rules.up1 && rules.up2 && rules.up3 && rules.coreLvl === 4,
    "核心升到 IV 正常", "coreLvl=" + rules.coreLvl + " total=" + rules.total);
  ok(!rules.upCap.ok && rules.upCap.reason === "cap_exceeded",
    "升阶超总上限被拒", JSON.stringify(rules.upCap) + " total=" + rules.total);

  // ---------- 【3】UI：超上限时按钮置灰 ----------
  const uiCap = await p.evaluate(() => {
    window.MetaUI.open();
    document.querySelector('.meta-tab[data-tab="equip"]').click();  // 先切回装备页
    const slot = document.querySelector('[data-eq="armor"]');
    slot.click();
    const btn = document.querySelector('.meta-detail .meta-btn');
    return { disabled: btn ? btn.disabled : null, text: btn ? btn.textContent : "(无按钮)" };
  });
  ok(uiCap.disabled === true && uiCap.text.indexOf("超出总加成上限") >= 0,
    "超上限时升阶按钮置灰并说明", JSON.stringify(uiCap));

  // ---------- 【4】存档持久：刷新还原 ----------
  const before = await p.evaluate(() => {
    const s = window.__audit.meta.state();
    return { cores: s.cores, carried: s.talents.carried.slice(), coreLvl: s.equip.core.lvl };
  });
  await p.reload({ waitUntil: "domcontentloaded" });
  await sleep(2500);
  const after = await p.evaluate(() => {
    const s = window.__audit.meta.state();
    return { cores: s.cores, carried: s.talents.carried.slice(), coreLvl: s.equip.core.lvl };
  });
  ok(before.cores === after.cores &&
     JSON.stringify(before.carried) === JSON.stringify(after.carried) &&
     before.coreLvl === after.coreLvl,
    "刷新后存档完全还原", "before=" + JSON.stringify(before) + " after=" + JSON.stringify(after));

  // ---------- 【5】版本不匹配：拒绝加载且不清档 ----------
  const ver = await p.evaluate(async () => {
    localStorage.setItem("td_meta_save_v1", JSON.stringify({ version: 99, cores: 555 }));
    return true;
  });
  await p.reload({ waitUntil: "domcontentloaded" });
  await sleep(2500);
  const ver2 = await p.evaluate(() => {
    const raw = localStorage.getItem("td_meta_save_v1");
    return {
      stateCores: window.__audit.meta.state().cores,   // 应为默认 0
      rawKept: raw && JSON.parse(raw).version === 99 && JSON.parse(raw).cores === 555
    };
  });
  ok(ver2.stateCores === 0 && ver2.rawKept, "版本不匹配拒绝加载，原存档未清", JSON.stringify(ver2));

  // ---------- 清理 + ERRORS ----------
  await p.evaluate(() => localStorage.removeItem("td_meta_save_v1"));
  ok(errs.length === 0, "ERRORS = 0", errs.slice(0, 5).join(" | ") || "clean");

  await b.close();
  console.log("----");
  console.log("M1 结果: PASS " + pass + " / FAIL " + fail);
  process.exit(fail === 0 ? 0 : 1);
})().catch(e => { console.error("M1 异常:", e); process.exit(2); });
