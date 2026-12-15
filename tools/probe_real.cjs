/* probe_real.cjs —— B 路线快速探针：只拍 主菜单 / 开局 / 8怪压上 三张，外加 Pbr.info()，用于调光调参迭代
 * 跑法：先 node tools/serve.cjs 8099，再 node tools/probe_real.cjs
 */
const path = require("path");
const { launch, outDir } = require("./_env.cjs");
const OUT = outDir(path.join("场景美化", "probe"));
const URL = "http://127.0.0.1:8099/index.html";

(async () => {
  const b = await launch({ headless: true });
  const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
  const errs = [], logs = [];
  p.on("pageerror", e => errs.push(String(e)));
  p.on("console", m => { const t = m.text(); if (/\[Pbr\]|\[Castle\]|\[Decor\]|THREE|WebGL|Error|error/i.test(t)) logs.push(t.slice(0, 220)); });

  await p.goto(URL + "?v=" + Date.now(), { waitUntil: "domcontentloaded" });
  await p.waitForTimeout(5200);
  await p.screenshot({ path: path.join(OUT, "p1_menu.png") });
  console.log("INFO", JSON.stringify(await p.evaluate(() => window.Pbr ? window.Pbr.info() : null)));

  await p.evaluate(() => { document.querySelector("#startBtn").click(); });
  for (let i = 0; i < 30; i++) {
    const ok = await p.evaluate(() => { const a = window.__audit; if (a && a.weaponDraftOpen && a.weaponDraftOpen()) { a.pickWeapon("rifle"); return true; } return false; });
    if (ok) break; await p.waitForTimeout(300);
  }
  for (let i = 0; i < 30; i++) {
    const ok = await p.evaluate(() => { const a = window.__audit; if (a && a.state().phase === "ally") { a.pickAllySchool(0); return true; } return false; });
    if (ok) break; await p.waitForTimeout(300);
  }
  const dismiss = async () => { try { await p.evaluate(() => { const A = window.__TD; if (A && A.S && A.S.draftOpen) A.closeUpgrade(); }); } catch (e) {} };
  await p.waitForTimeout(1000); await dismiss(); await p.waitForTimeout(500);
  await p.screenshot({ path: path.join(OUT, "p2_start.png") });

  await p.evaluate(() => { const a = window.__audit; for (let i = 0; i < 8; i++) { const ang = i / 8 * Math.PI * 2; a.spawn("swarm", Math.cos(ang) * 9, 12 + Math.sin(ang) * 9); } });
  await p.waitForTimeout(1700); await dismiss(); await p.waitForTimeout(200);
  await p.screenshot({ path: path.join(OUT, "p3_wave.png") });

  // 转头 180° 面向外圈城墙（直接改玩家朝向，纯拍照用）
  await p.evaluate(() => { try { const S = window.__TD.S; S.player.yaw += Math.PI; } catch (e) {} });
  await p.waitForTimeout(900); await dismiss(); await p.waitForTimeout(300);
  await p.screenshot({ path: path.join(OUT, "p4_wall.png") });

  console.log("INFO2", JSON.stringify(await p.evaluate(() => window.Pbr ? window.Pbr.info() : null)));
  console.log("LOGS:", logs.join(" || ") || "(none)");
  console.log("ERRORS:", errs.length ? errs.join(" | ") : "none");
  await b.close();
  process.exit(errs.length ? 2 : 0);
})().catch(e => { console.error("PROBE 异常:", e.message); process.exit(1); });