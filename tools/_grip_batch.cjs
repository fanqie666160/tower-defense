// _grip_batch.cjs —— T52 批量候选预览：一次浏览器会话跑多个变体（每变体：应用参数覆盖 → setWeapon → 截 fp + 特写 + 外部视角）
// 用法：node tools\_grip_batch.cjs <spec.json> <outDir>
//   spec.json: [ {"tag":"dR_y-0p94_dn","wid":"dagger","views":["fp","fpR","front"],"params":{"dagger":{"R":{"yaw":-0.94}}}}, ... ]
//   params 里每只手可给：yaw / anchor / spread / drop / back
const { launch } = require('./_env.cjs');
const path = require('path'); const fs = require('fs');
const specPath = process.argv[2], outDir = process.argv[3];
const SPEC = JSON.parse(fs.readFileSync(specPath, 'utf8'));
fs.mkdirSync(outDir, { recursive: true });
const W = 1600, H = 1000;
const POS = { left: [-1.5, 0.05, 0.25], right: [1.5, 0.05, 0.25], top: [0.0, 1.5, 0.25], bottom: [0.0, -1.5, 0.25], front: [0.0, 0.1, -1.5], back: [0.0, 0.15, 1.5] };
(async () => {
  const browser = await launch({ headless: true, args: ['--no-sandbox', '--ignore-gpu-blocklist', '--enable-gpu-rasterization', '--window-position=-32000,-32000'], viewport: { width: W, height: H } });
  const page = await browser.newPage({ viewport: { width: W, height: H } });
  const errs = []; page.on('pageerror', e => errs.push(String(e && e.message || e)));
  await page.goto('http://127.0.0.1:8099/index.html?gripbaked=0', { waitUntil: 'load', timeout: 60000 });
  await page.waitForFunction(() => window.Models && Models.rifleGLBState && Models.rifleGLBState().ready, { timeout: 60000 });
  await page.click('#startBtn'); await page.waitForTimeout(900);
  await page.keyboard.press('1'); await page.waitForTimeout(900); await page.keyboard.press('1'); await page.waitForTimeout(900);
  await page.evaluate(() => {
    const a = window.__audit, S = a.raw;
    if (a.aiTune) a.aiTune({ enabled: false });
    a.arena(); S.player.hp = 9999;
    for (const e of S.enemies) { e.dead = true; if (e.mesh) e.mesh.visible = false; if (e.proxy) e.proxy.visible = false; }
    window.__gripOrig = JSON.parse(JSON.stringify(window.Models.grips));
  });
  await page.waitForTimeout(400);

  for (const v of SPEC) {
    const wid = v.wid, views = v.views || ['fp', 'fpR', 'fpL', 'front'];
    const info = await page.evaluate(async ({ wid, params }) => {
      const M = window.Models, a = window.__audit, S = a.raw;
      // 还原原始 grips 再套用本变体覆盖
      for (const id of Object.keys(M.grips)) for (const gi of [0, 1]) {
        M.grips[id][gi][0] = window.__gripOrig[id][gi][0].slice();
        for (let k = 1; k < 7; k++) M.grips[id][gi][k] = window.__gripOrig[id][gi][k];
      }
      M.gripCache.clear();
      for (const id of Object.keys(params)) for (const side of Object.keys(params[id])) {
        const g = M.grips[id][side === 'L' ? 1 : 0], p = params[id][side];
        if (p.yaw != null) g[1] = p.yaw; if (p.anchor) g[0] = p.anchor.slice();
        if (p.spread != null) g[3] = p.spread; if (p.drop != null) g[5] = p.drop; if (p.back != null) g[6] = p.back;
      }
      S.player.pos.set(0, 1.7, 22); S.player.yaw = 0; S.player.pitch = 0;
      a.setWeapon(wid); if (a.drawFree) a.drawFree();
      await new Promise(res => requestAnimationFrame(() => requestAnimationFrame(res)));
      // 随机呼吸摆动会让不同变体之间姿态略差，测量用落定态
      const T = window.THREE, cam = window.__TD.camera;
      const wm = cam.children.find(c => c && c.userData && c.userData.weaponId);
      wm.updateMatrixWorld(true); cam.updateMatrixWorld(true);
      const camInv = cam.matrixWorldInverse.clone();
      const dc = d => d.clone().transformDirection(wm.matrixWorld).transformDirection(camInv);
      const out = {};
      for (const side of ['L', 'R']) {
        const h = wm.getObjectByName('AK_grip_' + wid + '_' + side), gc = M.gripCache.get(wid + side);
        if (!h || !gc) continue;
        const wLoc = gc.w.clone(), eLoc = gc.e.clone().applyMatrix4(h.skeleton.bones[1].matrix);
        const fore = wLoc.clone().sub(eLoc).normalize();
        const g = M.grips[wid][side === 'L' ? 1 : 0], mode = g[4];
        const tilt = mode === 'guard' ? -0.44 : mode ? 0 : -Math.PI / 2, rz = mode === 'guard' ? 0.32 : 0;
        const q = new T.Quaternion().setFromEuler(new T.Euler(tilt, g[1], rz));
        const hAxis = new T.Vector3(0, 0, -1).applyQuaternion(q);
        out[side] = { bend: +(fore.angleTo(hAxis) * 180 / Math.PI).toFixed(1) };
      }
      return out;
    }, { wid, params: v.params || {} });
    await page.waitForTimeout(Number(v.wait || 320));
    if (views.includes('fp')) await page.screenshot({ path: path.join(outDir, v.tag + '_fp.png') });
    const res = await page.evaluate(({ wid, views, POS }) => {
      const T = window.THREE, TD = window.__TD, camera = TD.camera, renderer = TD.renderer, scene = TD.scene;
      const wm = camera.children.find(c => c && c.userData && c.userData.weaponId);
      wm.updateMatrixWorld(true); camera.updateMatrixWorld(true);
      const hL = wm.getObjectByName('AK_grip_' + wid + '_L'), hR = wm.getObjectByName('AK_grip_' + wid + '_R');
      const cL = hL.getWorldPosition(new T.Vector3()), cR = hR ? hR.getWorldPosition(new T.Vector3()) : cL.clone();
      const focus = cL.clone().add(cR).multiplyScalar(0.5);
      const camPos = camera.getWorldPosition(new T.Vector3()), m = camera.matrixWorld;
      const cam = new T.PerspectiveCamera(30, renderer.domElement.width / renderer.domElement.height, 0.02, 200);
      const out = {};
      for (const k of views) {
        if (!POS[k]) continue;
        const v = POS[k];
        const off = new T.Vector3(v[0], v[1], v[2]).applyMatrix4(m).sub(camPos);
        cam.position.copy(focus).add(off); cam.up.set(0, 1, 0).transformDirection(m);
        if (k === 'top') cam.up.set(0, 0, -1).transformDirection(m);
        if (k === 'bottom') cam.up.set(0, 0, 1).transformDirection(m);
        cam.lookAt(focus); cam.updateMatrixWorld(true); renderer.render(scene, cam);
        out[k] = renderer.domElement.toDataURL('image/jpeg', 0.90);
      }
      cam.fov = 24; cam.updateProjectionMatrix();
      for (const k of ['fpL', 'fpR']) {
        if (!views.includes(k)) continue;
        const o = k === 'fpR' ? cR : cL;
        cam.position.copy(camPos); cam.up.set(0, 1, 0).transformDirection(m);
        cam.lookAt(o); cam.updateMatrixWorld(true); renderer.render(scene, cam);
        out[k] = renderer.domElement.toDataURL('image/jpeg', 0.90);
      }
      return out;
    }, { wid, views, POS });
    for (const k of Object.keys(res)) fs.writeFileSync(path.join(outDir, v.tag + '_' + k + '.jpg'), Buffer.from(res[k].split(',')[1], 'base64'));
    console.log(v.tag.padEnd(26), 'L=' + (info.L ? info.L.bend : '-'), 'R=' + (info.R ? info.R.bend : '-'));
  }
  console.log('ERRS', errs.length, errs.slice(0, 3).join(' | '));
  await browser.close();
})().catch(e => { console.error('FAIL', e); process.exit(1); });