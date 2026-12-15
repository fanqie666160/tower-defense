const { launch, resolveOut } = require("./_env.cjs");
const fs = require("fs");

async function run(script, outDir) {
  outDir = resolveOut(outDir);   // 旧脚本传的写死绝对路径 → 重定向到项目内 验收输出/
  fs.mkdirSync(outDir, { recursive: true });
  const b = await launch({ headless: true });
  const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
  // D3 起军械库存档（td_meta_save_v1）会跨页持久化：装备加成改变伤害/血量等数值断言的前置。
  // T 系列打靶/手感测试一律用 fresh 存档（P4 同款处理）。
  await p.addInitScript(() => { try { localStorage.removeItem("td_meta_save_v1"); } catch (e) {} });
  const errs = [];
  p.on("pageerror", (e) => errs.push(String(e).slice(0, 200)));
  p.on("console", (m) => { if (m.type() === "error") errs.push(m.text().slice(0, 200)); });
  await p.goto("http://127.0.0.1:8099/index.html", { waitUntil: "domcontentloaded" });
  await p.waitForTimeout(2200);
  await p.evaluate(() => { const b = document.querySelector("#startBtn, #start, button"); if (b) b.click(); });
  await p.waitForTimeout(1400);
  // T12 起开局要三选一武器：老用例统一自动选「突击步枪」，保持原有战斗假设
  await p.evaluate(() => {
    const a = window.__audit;
    if (a && a.weaponDraftOpen && a.weaponDraftOpen()) a.pickWeapon("rifle");
  });
  await p.waitForTimeout(400);
  // C3：选完武器进入队友流派双选（ally），通用开局自动选一个，避免后续脚本卡在面板
  await p.evaluate(() => {
    const a = window.__audit;
    if (a && a.state().phase === "ally") a.pickAllySchool(0);
  });
  await p.waitForTimeout(400);
  await script(p, outDir);
  console.log("ERRORS:", errs.length ? errs.slice(0, 8) : "none");
  await b.close();
  if (errs.length) process.exit(1);
}
module.exports = { run };
