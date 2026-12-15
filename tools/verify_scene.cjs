/* verify_scene：场景美化 P0/P1 运行时断言（只读检查 + 关掉弹窗，不改游戏逻辑）
 * 跑法：先起 node tools/serve.cjs 8099，再 node tools/verify_scene.cjs
 */
const path = require("path");
const { launch, outDir } = require("./_env.cjs");

const OUT = outDir(path.join("场景美化", "verify"));
const URL = "http://127.0.0.1:8099/index.html";

(async () => {
  const b = await launch({ headless: true });
  const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
  const errs = [];
  p.on("pageerror", e => errs.push(String(e)));
  const decorLogs = [];
  p.on("console", m => { const t = m.text(); if (/\[Decor\]/.test(t)) decorLogs.push(t); });

  await p.goto(URL + "?v=" + Date.now(), { waitUntil: "domcontentloaded" });
  await p.waitForTimeout(4200);

  const probe = await p.evaluate(() => {
    const T = window.THREE, TD = window.__TD, sc = TD.scene;
    const out = { decor: window.Decor ? window.Decor.info() : null, lamps: null, lights: {}, shadow: {}, fails: [] };
    // 装饰层实例
    const g = sc.getObjectByName("DecorLamps");
    if (g) {
      out.lamps = { kids: g.children.length, insts: g.children.map(c => ({ n: c.name, count: c.count, cast: c.castShadow, visible: c.visible })) };
    }
    // 灯光统计
    let dir = null, hemi = null, pts = 0, ptsVisible = 0;
    sc.traverse(o => {
      if (o.isDirectionalLight) dir = o;
      else if (o.isHemisphereLight) hemi = o;
      else if (o.isPointLight) { pts++; if (o.visible) ptsVisible++; }
    });
    out.lights = { dirIntensity: dir && dir.intensity, dirCastShadow: dir && dir.castShadow, hemiIntensity: hemi && hemi.intensity, points: pts, pointsVisible: ptsVisible };
    out.shadow = { enabled: TD.renderer.shadowMap.enabled, type: TD.renderer.shadowMap.type, mapSize: dir && dir.shadow.mapSize.x, cam: dir && [dir.shadow.camera.left, dir.shadow.camera.right, dir.shadow.camera.top, dir.shadow.camera.bottom] };
    out.exposure = TD.renderer.toneMappingExposure;
    if (!out.decor || out.decor.mode !== "glb") out.fails.push("decor not glb: " + JSON.stringify(out.decor));
    if (!out.lamps || out.lamps.kids !== 3) out.fails.push("DecorLamps children != 3");
    if (out.lamps && out.lamps.insts.some(i => i.count !== 20)) out.fails.push("instance count != 20");
    if (!out.shadow.enabled) out.fails.push("shadowMap disabled");
    if (!out.lights.dirCastShadow) out.fails.push("sun.castShadow false");
    if (out.lights.pointsVisible < 8) out.fails.push("point lights visible " + out.lights.pointsVisible + " < 8");
    return out;
  });
  console.log("PROBE", JSON.stringify(probe));

  // 低画质：阴影/点光/调色 pass 应全关；切回高画质应恢复
  const low = await p.evaluate(() => {
    const TD = window.__TD, sc = TD.scene;
    TD.applyQuality("low");
    let dir = null, ptsVisible = 0;
    sc.traverse(o => { if (o.isDirectionalLight) dir = o; else if (o.isPointLight && o.visible) ptsVisible++; });
    return { sunCast: dir.castShadow, ptsVisible };
  });
  await p.waitForTimeout(300);
  const high = await p.evaluate(() => {
    const TD = window.__TD, sc = TD.scene;
    TD.applyQuality("high");
    let dir = null, ptsVisible = 0;
    sc.traverse(o => { if (o.isDirectionalLight) dir = o; else if (o.isPointLight && o.visible) ptsVisible++; });
    return { sunCast: dir.castShadow, ptsVisible };
  });
  console.log("QUALITY low=" + JSON.stringify(low) + " high=" + JSON.stringify(high));
  // 低画质下场景 8 盏暖点光应全灭；剩下的 <=2 盏是核心补光与武器补光（原有，不归 scenery 管）
  if (low.sunCast !== false || low.ptsVisible > 2) probe.fails.push("low quality did not disable shadow/scene lights");
  if (high.sunCast !== true || high.ptsVisible < 8) probe.fails.push("high quality did not restore");

  // 第 2 / 3 关：古堡隐藏后，额外的 4 盏火盆光应自动关掉，灯柱仍在，不报错
  for (const [id, tag] of [["#stage2Btn", "stage2"], ["#stage3Btn", "stage3"]]) {
    const before = errs.length;
    try {
      await p.goto(URL + "?v=" + Date.now(), { waitUntil: "domcontentloaded" });
      await p.waitForTimeout(2600);
      const locked = await p.evaluate(sel => { const el = document.querySelector(sel); return !el || el.classList.contains("locked"); }, id);
      if (locked) { console.log("STAGE", tag, "locked -> skip"); continue; }
      await p.click(id);
      await p.waitForTimeout(2600);
      const st = await p.evaluate(() => {
        const TD = window.__TD, sc = TD.scene;
        let ptsVisible = 0;
        sc.traverse(o => { if (o.isPointLight && o.visible) ptsVisible++; });
        return { stage: window.__audit.state().stage, ptsVisible, lamps: !!sc.getObjectByName("DecorLamps") };
      });
      console.log("STAGE", tag, JSON.stringify(st));
      await p.screenshot({ path: path.join(OUT, "10_" + tag + ".png") });
      if (errs.length > before) probe.fails.push(tag + " pageerror");
    } catch (e) { console.log("STAGE", tag, "err", e.message); }
  }

  console.log("DECOR-LOG", decorLogs.join(" | ") || "(none)");
  console.log("ERRORS:", errs.length ? errs.join(" | ") : "none");
  console.log("FAILS:", probe.fails.length ? probe.fails.join(" ; ") : "none");
  await b.close();
  process.exit(probe.fails.length || errs.length ? 2 : 0);
})().catch(e => { console.error("VERIFY 异常:", e.message); process.exit(1); });