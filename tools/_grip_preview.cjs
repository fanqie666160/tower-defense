// _grip_preview.cjs —— T52 通用握姿预览（运行时求解 ?gripbaked=0）：任意武器，可覆盖 grips 参数，出第一人称 + 双手特写 + 外部多视角
// 用法：$env:GP_W='dagger' ; $env:GP_PARAMS='{"dagger":{"R":{"yaw":0.1,"drop":0.5}}}' ; $env:GP_OUT='C:\tmp\gp'; $env:GP_TAG='dagger_cur' ; node tools\_grip_preview.cjs
//   GP_VIEWS='fp,fpR,fpL,left,right,top,front,back,bottom'   GP_FOCUS='both'（外部视角对焦点：双手中点）
const { launch } = require('./_env.cjs');
const path = require('path'); const fs = require('fs'); const os = require('os');
const outDir = process.env.GP_OUT || path.join(os.tmpdir(), 'grip_preview');
fs.mkdirSync(outDir, { recursive: true });
const WID = process.env.GP_W || 'dagger';
const TAG = process.env.GP_TAG || WID + '_cur';
const PARAMS = process.env.GP_PARAMS ? JSON.parse(process.env.GP_PARAMS) : {};
const VIEWS = (process.env.GP_VIEWS || 'fp,fpR,fpL,left,right,top,front,back').split(',');
const SETTLE = Number(process.env.GP_SETTLE || 350);

(async () => {
  const W = 1600, H = 1000;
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
  });
  await page.waitForTimeout(400);

  const info = await page.evaluate(({ wid, params }) => {
    const M = window.Models, a = window.__audit, S = a.raw;
    for (const id of Object.keys(params)) for (const side of Object.keys(params[id])) {
      const g = M.grips[id][side === 'L' ? 1 : 0], p = params[id][side];
      if (p.yaw != null) g[1] = p.yaw; if (p.anchor) g[0] = p.anchor.slice();
      if (p.spread != null) g[3] = p.spread; if (p.drop != null) g[5] = p.drop; if (p.back != null) g[6] = p.back;
      M.gripCache.delete(id + side);
    }
    S.player.pos.set(0, 1.7, 22); S.player.yaw = 0; S.player.pitch = 0;
    a.setWeapon(wid); if (a.drawFree) a.drawFree();
    return true;
  }, { wid: WID, params: PARAMS });
  await page.waitForTimeout(SETTLE);

  if (VIEWS.includes('fp')) await page.screenshot({ path: path.join(outDir, TAG + '_fp.png') });
  const res = await page.evaluate(({ wid, views }) => {
    const T = window.THREE, TD = window.__TD, camera = TD.camera, renderer = TD.renderer, scene = TD.scene;
    const wm = camera.children.find(c => c && c.userData && c.userData.weaponId);
    wm.updateMatrixWorld(true); camera.updateMatrixWorld(true);
    const hL = wm.getObjectByName('AK_grip_' + wid + '_L'), hR = wm.getObjectByName('AK_grip_' + wid + '_R');
    const cL = hL.getWorldPosition(new T.Vector3()), cR = hR ? hR.getWorldPosition(new T.Vector3()) : cL.clone();
    const focus = cL.clone().add(cR).multiplyScalar(0.5);
    const camPos = camera.getWorldPosition(new T.Vector3());
    const m = camera.matrixWorld;
    const cam = new T.PerspectiveCamera(30, renderer.domElement.width / renderer.domElement.height, 0.02, 200);
    const viewsPos = { left: [-1.5, 0.05, 0.25], right: [1.5, 0.05, 0.25], top: [0.0, 1.5, 0.25], bottom: [0.0, -1.5, 0.25], front: [0.0, 0.1, -1.5], back: [0.0, 0.15, 1.5] };
    const out = {};
    const fwd = new T.Vector3(0, 0, -1).transformDirection(m);
    for (const k of views) {
      if (k === 'fp' || k === 'fpL' || k === 'fpR') continue;
      const v = viewsPos[k]; if (!v) continue;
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
  }, { wid: WID, views: VIEWS });
  for (const k of Object.keys(res)) fs.writeFileSync(path.join(outDir, TAG + '_' + k + '.jpg'), Buffer.from(res[k].split(',')[1], 'base64'));
  console.log('ERRS', errs.length, errs.slice(0, 3).join(' | '), 'OUT', outDir, TAG);
  await browser.close();
})().catch(e => { console.error('FAIL', e); process.exit(1); });