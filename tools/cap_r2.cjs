/* cap_r2：第二轮（后处理 + 贴图 + 城墙细节）同机位截图与量化探针，对照上一轮 B 路线 real/
 * 跑法：先起 node tools/serve.cjs 8099，再 node tools/cap_r2.cjs
 * 输出：验收输出\场景美化\round2_final\0x_*.png + metrics.json
 */
const fs = require("fs");
const path = require("path");
const { launch, outDir } = require("./_env.cjs");

const OUT = outDir(path.join("场景美化", "round2_final"));
const URL = "http://127.0.0.1:8099/index.html";

(async () => {
  const b = await launch({ headless: true });
  const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
  const errs = [];
  p.on("pageerror", e => errs.push(String(e)));
  const logs = [];
  p.on("console", m => { const t = m.text(); if (/\[Decor\]|\[Castle\]|\[Scenery\]|\[MatUp\]|\[PostFX\]|\[Pbr\]|THREE|WebGL/i.test(t)) logs.push(t.slice(0, 320)); });

  const metrics = { tag: "round2_final", notes: {} };
  const shot = async (n) => {
    for (let k = 0; k < 4; k++) {
      try {
        await p.screenshot({ path: path.join(OUT, n + ".png"), timeout: 15000 });
        console.log("SHOT", n);
        return true;
      } catch (e) {
        console.log("SHOT-RETRY", n, k, e.message.split("\n")[0]);
        await p.waitForTimeout(500);
      }
    }
    console.log("SHOT-FAIL", n);
    return false;
  };
  const sample = async (tag) => {
    const fps = await p.evaluate(() => new Promise(res => {
      let n = 0; const t0 = performance.now();
      const tick = () => { n++; if (performance.now() - t0 < 1500) requestAnimationFrame(tick); else res(Math.round(n / 1.5)); };
      requestAnimationFrame(tick);
    }));
    const dc = await p.evaluate(() => new Promise(res => {
      const s = []; let i = 0;
      const t = setInterval(() => {
        s.push(window.__TD.drawCalls);
        if (++i >= 15) { clearInterval(t); s.sort((x, y) => x - y); res(s[7]); }
      }, 70);
    }));
    const tris = await p.evaluate(() => {
      const r = window.__TD.renderer.info.render;
      return { frame: r.triangles, calls: r.calls };
    });
    metrics[tag] = { fps, dc, tris };
    console.log("PERF", tag, JSON.stringify(metrics[tag]));
  };
  const probe = async (label) => {
    const v = await p.evaluate(() => {
      const T = window.__TD;
      const out = { postfx: T.postfx || null, matup: (window.MatUp && window.MatUp.info) ? window.MatUp.info() : null };
      try {
        const cr = T.scene.getObjectByName("CastleRoot");
        if (cr) {
          out.castle = {
            tris: cr.userData.tris || null,
            detail: cr.userData.detail || null,
            children: cr.children.map(c => c.name + ":" + (c.geometry && c.geometry.attributes.position ? c.geometry.attributes.position.count : 0))
          };
          const ck = cr.children.find(c => c.name === "castle_cracks");
          if (ck && ck.material) out.castle.cracks = { opacity: ck.material.opacity, transparent: !!ck.material.transparent, hasAlphaMap: !!ck.material.alphaMap, tris: Math.round(ck.geometry.attributes.position.count / 3) };
        }
      } catch (e) { out.castleErr = String(e); }
      return out;
    });
    metrics.notes[label] = v;
    console.log("PROBE", label, JSON.stringify(v));
    return v;
  };

  // 01 主菜单
  await p.goto(URL + "?v=" + Date.now(), { waitUntil: "domcontentloaded" });
  await p.waitForTimeout(5200);
  await shot("01_menu");
  await probe("menu");

  // 进战斗
  await p.evaluate(() => { document.querySelector("#startBtn").click(); });
  for (let i = 0; i < 30; i++) {
    const ok = await p.evaluate(() => { const a = window.__audit; if (a && a.weaponDraftOpen && a.weaponDraftOpen()) { a.pickWeapon("rifle"); return true; } return false; });
    if (ok) break;
    await p.waitForTimeout(300);
  }
  await p.waitForTimeout(400);
  for (let i = 0; i < 30; i++) {
    const ok = await p.evaluate(() => { const a = window.__audit; if (a && a.state().phase === "ally") { a.pickAllySchool(0); return true; } return false; });
    if (ok) break;
    await p.waitForTimeout(300);
  }
  const dismiss = async () => { try { await p.evaluate(() => { const S = window.__TD.S; for (let i = 0; i < 4; i++) { if (S && S.draftOpen && window.__TD.closeUpgrade) window.__TD.closeUpgrade(); } }); } catch (e) {} await p.waitForTimeout(120); };
  // 无头 swiftshader 只有 1~2 fps，关掉「自适应画质」防止截图途中被自动降档（真机不受影响）
  await p.evaluate(() => { const S = window.__TD.S; if (S) { const a = []; a.push = function () {}; S.frameSamples = a; S.lowFpsCount = -1e9; } if (S && S.quality !== "high") window.__TD.applyQuality("high"); });
  await p.waitForTimeout(900);
  await dismiss();
  await p.waitForTimeout(300);
  await shot("02_start");
  await sample("start");

  // 固定 8 只怪压上
  await p.evaluate(() => {
    const a = window.__audit;
    for (let i = 0; i < 8; i++) {
      const ang = i / 8 * Math.PI * 2;
      a.spawn("swarm", Math.cos(ang) * 9, 12 + Math.sin(ang) * 9);
    }
  });
  await p.waitForTimeout(1700);
  await dismiss();
  await p.waitForTimeout(150);
  await shot("03_wave");
  await sample("wave");
  await probe("wave");

  // 两座塔 + 开火
  try {
    await p.evaluate(() => { const A = window.__audit; A.place("mg", 4, 3, "p1"); A.place("pierce", -4, 3, "p1"); });
  } catch (e) { console.log("place fail:", e.message); }
  await dismiss();
  await p.mouse.move(640, 360);
  await p.mouse.down();
  await p.waitForTimeout(320);
  await shot("04_fire");
  await p.mouse.up();
  await p.waitForTimeout(500);
  await dismiss();
  await dismiss();
  await p.waitForTimeout(150);
  for (let k = 0; k < 4; k++) { const open = await p.evaluate(() => !!(window.__TD.S && window.__TD.S.draftOpen)); if (!open) break; await dismiss(); }
  await shot("05_towers");
  await probe("towers");

  // 06 Boss 波
  try { await p.evaluate(() => { if (window.__audit.jumpWave) window.__audit.jumpWave(10); }); } catch (e) { console.log("jump fail:", e.message); }
  await p.waitForTimeout(2500);
  for (let i = 0; i < 16; i++) {
    const st = await p.evaluate(() => { const a = window.__audit.state(); const d = window.__TD.S.draftOpen; if (d) window.__TD.closeUpgrade(); return Object.assign({ draftOpen: d }, a); });
    if (st.bossHp > 0 && !st.draftOpen) break;
    await p.waitForTimeout(500);
  }
  await dismiss();
  await p.waitForTimeout(600);
  await shot("06_boss");
  await sample("boss");
  await probe("boss");

  try { metrics.state = await p.evaluate(() => window.__audit.state()); } catch (e) {}

  fs.writeFileSync(path.join(OUT, "metrics.json"), JSON.stringify(metrics, null, 2));
  console.log("LOGS:", logs.join(" || ") || "(none)");
  console.log("ERRORS:", errs.length ? errs.join(" | ") : "none");
  await b.close();
  process.exit(errs.length ? 2 : 0);
})().catch(e => { console.error("CAP 脚本异常:", e.message); process.exit(1); });