/* cap_scene：场景美化同机位对照截图 + 性能取样（before / after 共用）
 * 跑法：先起 node tools/serve.cjs 8099，再 SCENE_TAG=before node tools/cap_scene.cjs
 * 输出：验收输出\场景美化\<tag>\0x_*.png + metrics.json
 */
const fs = require("fs");
const path = require("path");
const { launch, outDir } = require("./_env.cjs");

const TAG = process.env.SCENE_TAG || "before";
const OUT = outDir(path.join("场景美化", TAG));
const URL = "http://127.0.0.1:8099/index.html";

(async () => {
  // 用 _env.launch 的默认参数（--use-gl=swiftshader）：本机 headless 下 d3d11 会丢 WebGL 上下文
  const b = await launch({ headless: true });
  const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
  const errs = [];
  p.on("pageerror", e => errs.push(String(e)));
  const logs = [];
  p.on("console", m => { const t = m.text(); if (/\[Decor\]|\[Castle\]|\[Scenery\]|THREE|WebGL/i.test(t)) logs.push(t.slice(0, 200)); });

  const metrics = { tag: TAG, notes: {} };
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
    const tris = await p.evaluate(() => { window.__TD.drawCalls; return window.__TD.renderer.info.render.triangles; });
    metrics[tag] = { fps, dc, tris };
    console.log("PERF", tag, JSON.stringify(metrics[tag]));
  };

  // 01 主菜单
  await p.goto(URL + "?v=" + Date.now(), { waitUntil: "domcontentloaded" });
  await p.waitForTimeout(3600);
  await shot("01_menu");
  metrics.notes.three = await p.evaluate(() => ({
    ShaderPass: typeof THREE.ShaderPass, OutputPass: typeof THREE.OutputPass,
    GLTFLoader: typeof THREE.GLTFLoader, InstancedMesh: typeof THREE.InstancedMesh
  }));
  console.log("THREE-SYMBOLS", JSON.stringify(metrics.notes.three));

  // 进战斗：点开始 → 等武器卡出现选步枪 → 等流派卡出现选 0 → 等进入战斗
  // （swiftshader 下 UI 弹出慢，一律用轮询而不是固定等待，保证 before/after 同一套武器与界面）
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
  const dismiss = async () => { try { await p.evaluate(() => { const A = window.__TD; if (A && A.S && A.S.draftOpen) A.closeUpgrade(); }); } catch (e) {} };
  await p.waitForTimeout(900);
  await dismiss();
  await p.waitForTimeout(300);
  await shot("02_start");
  await sample("start");

  // 固定 8 只怪绕圈压上（不用随机数，保证前后两张同构图）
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

  // 丢两座塔 + 鼠标按住开火 300ms，看材质受光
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
  await p.waitForTimeout(150);
  await shot("05_towers");

  // 06 Boss 波（等 BOSS 血条出现最多 12s；升级卡弹出就关掉）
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

  try { metrics.state = await p.evaluate(() => window.__audit.state()); } catch (e) {}

  fs.writeFileSync(path.join(OUT, "metrics.json"), JSON.stringify(metrics, null, 2));
  console.log("LOGS:", logs.join(" || ") || "(none)");
  console.log("ERRORS:", errs.length ? errs.join(" | ") : "none");
  await b.close();
  process.exit(errs.length ? 2 : 0);
})().catch(e => { console.error("CAP 脚本异常:", e.message); process.exit(1); });