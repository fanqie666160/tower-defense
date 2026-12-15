// _t51_preview.cjs —— T51 预览：运行时改短弓左手握姿参数（?gripbaked=0），出第一人称 + 左手特写 + 外部视角
// 用法：$env:P_YAWS='-0.8,-0.6'; $env:P_AY=-0.060; $env:P_DROP=1; $env:P_BACK=0.16; $env:P_OUT='D:\tmp\t51'; $env:P_U=0.95; node tools\_t51_preview.cjs
const { launch } = require('./_env.cjs');
const path = require('path'); const fs = require('fs'); const os = require('os');
const outDir = process.env.P_OUT || path.join(os.tmpdir(), 't51_preview');
fs.mkdirSync(outDir, { recursive: true });
const YAWS = (process.env.P_YAWS || '-0.8').split(',').map(Number);
const AY = process.env.P_AY != null ? Number(process.env.P_AY) : -0.060;
const DROP = process.env.P_DROP != null ? Number(process.env.P_DROP) : null;
const BACK = process.env.P_BACK != null ? Number(process.env.P_BACK) : null;
const U = process.env.P_U != null ? Number(process.env.P_U) : 0.95;
const TAG = process.env.P_TAG || 't51';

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
    S.player.pos.set(0, 1.7, 22); S.player.yaw = 0; S.player.pitch = 0;
    a.setWeapon('shortbow');
  });
  await page.waitForTimeout(800);

  for (const yaw of YAWS) {
    const info = await page.evaluate(({ yaw, ay, drop, back, uu }) => {
      const M = window.Models, a = window.__audit, S = a.raw, T = window.THREE, cam = window.__TD.camera;
      const g = M.grips.shortbow[1];
      g[1] = yaw; g[0][1] = ay; g[5] = drop != null ? drop : 1; g[6] = back != null ? back : 0.16;
      M.gripCache.clear();
      S.player.pos.set(0, 1.7, 22); S.player.yaw = 0; S.player.pitch = 0;
      a.setWeapon('shortbow');
      const st = a.drawPose(uu);
      const wm = cam.children.find(c => c && c.userData && c.userData.weaponId);
      wm.updateMatrixWorld(true); cam.updateMatrixWorld(true);
      const camInv = cam.matrixWorldInverse.clone();
      const gc = M.gripCache.get('shortbowL');
      const h = wm.getObjectByName('AK_grip_shortbow_L');
      const wLoc = gc.w.clone(), eLoc = gc.e.clone().applyMatrix4(h.skeleton.bones[1].matrix);
      const fore = wLoc.clone().sub(eLoc).normalize();
      const q = new T.Quaternion().setFromEuler(new T.Euler(0, yaw, 0));
      const hAxis = new T.Vector3(0, 0, -1).applyQuaternion(q);
      const bend = fore.angleTo(hAxis) * 180 / Math.PI;
      const cs = v => v.clone().applyMatrix4(camInv).toArray().map(n => +n.toFixed(3));
      return { yaw, bend: +bend.toFixed(1), wrist: cs(h.localToWorld(wLoc.clone())), elbow: cs(h.localToWorld(eLoc.clone())), draw: a.draw() };
    }, { yaw, ay: AY, drop: DROP, back: BACK, uu: U });
    await page.waitForTimeout(350);
    const name = `${TAG}_y${String(yaw).replace('-', 'm').replace('.', 'p')}_u${String(Math.round(U * 100)).padStart(3, '0')}`;
    await page.screenshot({ path: path.join(outDir, name + '_fp.png') });
    const res = await page.evaluate(() => {
      const T = window.THREE, TD = window.__TD;
      const { renderer, scene, camera } = TD;
      const wm = camera.children.find(c => c && c.userData && c.userData.weaponId);
      const B = wm.userData.bow;
      wm.updateMatrixWorld(true);
      const focus = B.upper.getWorldPosition(new T.Vector3());
      const cam = new T.PerspectiveCamera(30, renderer.domElement.width / renderer.domElement.height, 0.02, 200);
      const views = { left: [-1.5, 0.05, 0.25], right: [1.5, 0.05, 0.25], top: [0.0, 1.5, 0.25], front: [0.0, 0.1, -1.5], back: [0.0, 0.15, 1.5] };
      const out = {}; const m = camera.matrixWorld;
      for (const k of Object.keys(views)) {
        const off = new T.Vector3(views[k][0], views[k][1], views[k][2]).applyMatrix4(m).sub(camera.getWorldPosition(new T.Vector3()));
        cam.position.copy(focus).add(off); cam.up.set(0, 1, 0).transformDirection(m);
        if (k === 'top') cam.up.set(0, 0, -1).transformDirection(m);
        cam.lookAt(focus); cam.updateMatrixWorld(true); renderer.render(scene, cam);
        out[k] = renderer.domElement.toDataURL('image/jpeg', 0.90);
      }
      cam.fov = 22; cam.updateProjectionMatrix();
      for (const k of ['fpR', 'fpL']) {
        const o = k === 'fpR' ? B.hand : wm.getObjectByName('AK_grip_shortbow_L') || focus;
        cam.position.copy(camera.getWorldPosition(new T.Vector3())); cam.up.set(0, 1, 0).transformDirection(m);
        cam.lookAt(o.getWorldPosition(new T.Vector3())); cam.updateMatrixWorld(true); renderer.render(scene, cam);
        out[k] = renderer.domElement.toDataURL('image/jpeg', 0.90);
      }
      return out;
    });
    for (const k of Object.keys(res)) fs.writeFileSync(path.join(outDir, name + '_' + k + '.jpg'), Buffer.from(res[k].split(',')[1], 'base64'));
    console.log('yaw=' + yaw, JSON.stringify(info));
  }
  console.log('ERRS', errs.length, errs.slice(0, 3).join(' | '));
  await browser.close();
  console.log('OUT', outDir);
})().catch(e => { console.error('FAIL', e); process.exit(1); });