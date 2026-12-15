/* probe_r2：第二轮（AO+SMAA / 贴图 / 城墙细节）运行期探针
 * 跑法：先起 node tools/serve.cjs 8099，再 node tools/probe_r2.cjs
 * 输出：验收输出\场景美化\round2_probe\*.png + 控制台 PROBE 行
 */
const fs = require("fs");
const path = require("path");
const { launch, outDir } = require("./_env.cjs");

const OUT = outDir(path.join("场景美化", "round2_probe"));
const URL = "http://127.0.0.1:8099/index.html";

(async () => {
  const b = await launch({ headless: true });
  const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
  const errs = [];
  p.on("pageerror", e => errs.push(String(e)));
  const logs = [];
  p.on("console", m => { const t = m.text(); if (/\[PostFX\]|\[Pbr\]|\[MatUp\]|\[WallDetail\]|WebGL|GL_|shader|Shader/i.test(t)) logs.push(t.slice(0, 300)); });

  await p.goto(URL + "?v=" + Date.now(), { waitUntil: "domcontentloaded" });
  await p.waitForTimeout(5200);
  const menu = await p.evaluate(() => ({ postfx: window.__TD.postfx, matup: window.__TD.matup, pbr: window.Pbr ? window.Pbr.info() : null }));
  console.log("MENU", JSON.stringify(menu));
  await p.screenshot({ path: path.join(OUT, "m1_menu_high.png"), timeout: 30000 });

  // 进战斗
  await p.evaluate(() => { document.querySelector("#startBtn").click(); });
  for (let i = 0; i < 40; i++) {
    const ok = await p.evaluate(() => { const a = window.__audit; if (a && a.weaponDraftOpen && a.weaponDraftOpen()) { a.pickWeapon("rifle"); return true; } return false; });
    if (ok) break;
    await p.waitForTimeout(300);
  }
  await p.waitForTimeout(400);
  for (let i = 0; i < 40; i++) {
    const ok = await p.evaluate(() => { const a = window.__audit; if (a && a.state().phase === "ally") { a.pickAllySchool(0); return true; } return false; });
    if (ok) break;
    await p.waitForTimeout(300);
  }
  await p.waitForTimeout(1200);
  await p.evaluate(() => { try { if (window.__TD.S.draftOpen) window.__TD.closeUpgrade(); } catch (e) {} });
  await p.waitForTimeout(400);
  console.log("BATTLE-HIGH", JSON.stringify(await p.evaluate(() => window.__TD.postfx)));
  await p.screenshot({ path: path.join(OUT, "m2_battle_high.png"), timeout: 40000 });

  // 放两座塔 + 几只怪
  await p.evaluate(() => {
    const a = window.__audit;
    try { a.place("mg", 4, 3, "p1"); a.place("pierce", -4, 3, "p1"); a.place("flame", 0, 6, "p1"); } catch (e) {}
    for (let i = 0; i < 6; i++) { const ang = i / 6 * Math.PI * 2; a.spawn("swarm", Math.cos(ang) * 8, 10 + Math.sin(ang) * 8); }
  });
  await p.waitForTimeout(1500);
  await p.evaluate(() => { try { if (window.__TD.S.draftOpen) window.__TD.closeUpgrade(); } catch (e) {} });
  await p.waitForTimeout(300);
  console.log("MATUP", JSON.stringify(await p.evaluate(() => window.__TD.matup)));
  await p.screenshot({ path: path.join(OUT, "m3_towers_high.png"), timeout: 40000 });

  // 切中画质（SSAO）
  await p.evaluate(() => window.__TD.applyQuality("mid"));
  await p.waitForTimeout(500);
  console.log("MID", JSON.stringify(await p.evaluate(() => window.__TD.postfx)));
  await p.screenshot({ path: path.join(OUT, "m4_towers_mid_ssao.png"), timeout: 40000 });

  // 切低画质（全关）
  await p.evaluate(() => window.__TD.applyQuality("low"));
  await p.waitForTimeout(400);
  console.log("LOW", JSON.stringify(await p.evaluate(() => window.__TD.postfx)));
  await p.screenshot({ path: path.join(OUT, "m5_towers_low.png"), timeout: 40000 });

  // 回高
  await p.evaluate(() => window.__TD.applyQuality("high"));
  await p.waitForTimeout(300);
  console.log("HIGH-AGAIN", JSON.stringify(await p.evaluate(() => window.__TD.postfx)));

  console.log("LOGS:", logs.join(" || ") || "(none)");
  console.log("ERRORS:", errs.length ? errs.join(" | ") : "none");
  await b.close();
  process.exit(errs.length ? 2 : 0);
})().catch(e => { console.error("PROBE 异常:", e.message); process.exit(1); });