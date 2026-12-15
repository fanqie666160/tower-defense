// _bow_views.cjs —— 短弓姿态诊断：第一人称 + 外部 6 视角 + 关键点相机系坐标
// 用法：node tools\_bow_views.cjs            （默认 u=0,0.5,1）
//       $env:BOW_U='0,0.45,0.95'; $env:BOW_OUT='D:\tmp\bow' ; node tools\_bow_views.cjs
const { launch } = require('./_env.cjs');
const path = require('path'); const fs = require('fs'); const os = require('os');
const outDir = process.env.BOW_OUT || path.join(os.tmpdir(), 'bow_views');
fs.mkdirSync(outDir, { recursive: true });
const US = (process.env.BOW_U || '0,0.5,1').split(',').map(Number);
const TAG = process.env.BOW_TAG || 'bow';

(async () => {
  const W = 1600, H = 1000;
  const browser = await launch({ headless: true, args: ['--no-sandbox', '--ignore-gpu-blocklist', '--enable-gpu-rasterization', '--window-position=-32000,-32000'], viewport: { width: W, height: H } });
  const page = await browser.newPage({ viewport: { width: W, height: H } });
  const errs = []; page.on('pageerror', e => errs.push(String(e && e.message || e)));
  await page.goto('http://127.0.0.1:8099/index.html', { waitUntil: 'load', timeout: 60000 });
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

  for (const u of US) {
    const st = await page.evaluate((uu) => {
      const a = window.__audit, S = a.raw; S.player.pos.set(0, 1.7, 22); S.player.yaw = 0; S.player.pitch = 0;
      return a.drawPose(uu);
    }, u);
    await page.waitForTimeout(300);
    const name = TAG + '_u' + String(Math.round(u * 100)).padStart(3, '0');
    await page.screenshot({ path: path.join(outDir, name + '_fp.png') });

    const res = await page.evaluate(() => {
      const T = window.THREE, TD = window.__TD, a = window.__audit;
      const { renderer, scene, camera } = TD;
      const wm = camera.children.find(c => c && c.userData && c.userData.weaponId);
      if (!wm) return { err: 'no weapon' };
      const B = wm.userData.bow;
      wm.updateMatrixWorld(true);
      const camInv = camera.matrixWorldInverse.clone();
      const cs = v => v.clone().applyMatrix4(camInv).toArray().map(n => +n.toFixed(3));
      const lw = (o, x, y, z) => o.localToWorld(new T.Vector3(x, y, z));
      const probe = {
        root: cs(wm.getWorldPosition(new T.Vector3())),
        pivot: cs(B.upper.getWorldPosition(new T.Vector3())),
        tipUp: cs(lw(B.upper, -0.175, 0.470, 0)),
        tipUp2: cs(lw(B.upper, 0, 0.470, 0.175)),
        nock: cs(lw(wm, 0, 0, B.arrow.position.z + 0.262)),
        arrowC: cs(lw(wm, 0, 0, B.arrow.position.z)),
        head: cs(lw(wm, 0, 0, B.head.position.z)),
        handR: cs(B.hand.getWorldPosition(new T.Vector3())),
        handL: cs((wm.getObjectByName('AK_grip_shortbow_L') || wm).getWorldPosition(new T.Vector3())),
        hold: { pos: wm.userData.basePos.slice(), rot: wm.userData.baseRot.slice(), scale: wm.scale.x },
        draw: a.draw()
      };
      // 外部视角：以弓把为注视点，在相机系里摆 6 个机位
      const focus = B.upper.getWorldPosition(new T.Vector3());
      const cam = new T.PerspectiveCamera(30, renderer.domElement.width / renderer.domElement.height, 0.02, 200);
      const views = {
        left: [-1.5, 0.05, 0.25], right: [1.5, 0.05, 0.25],
        top: [0.0, 1.5, 0.25], bottom: [0.0, -1.5, 0.25],
        front: [0.0, 0.1, -1.5], back: [0.0, 0.15, 1.5]
      };
      const out = {};
      const m = camera.matrixWorld;
      for (const k of Object.keys(views)) {
        const off = new T.Vector3(views[k][0], views[k][1], views[k][2]).applyMatrix4(m).sub(camera.getWorldPosition(new T.Vector3()));
        cam.position.copy(focus).add(off);
        cam.up.set(0, 1, 0).transformDirection(m);
        if (k === 'top' || k === 'bottom') cam.up.set(0, 0, -1).transformDirection(m);
        cam.lookAt(focus);
        cam.updateMatrixWorld(true);
        renderer.render(scene, cam);
        out[k] = renderer.domElement.toDataURL('image/jpeg', 0.90);
      }
      // 玩家视角放大：机位就在主相机上，只是收窄视角分别盯右手 / 左手
      cam.fov = 22; cam.updateProjectionMatrix();
      for (const k of ['fpR', 'fpL']) {
        const o = k === 'fpR' ? B.hand : wm.getObjectByName('AK_grip_shortbow_L') || focus;
        const tgt = o.getWorldPosition(new T.Vector3());
        cam.position.copy(camera.getWorldPosition(new T.Vector3()));
        cam.up.set(0, 1, 0).transformDirection(m);
        cam.lookAt(tgt);
        cam.updateMatrixWorld(true);
        renderer.render(scene, cam);
        out[k] = renderer.domElement.toDataURL('image/jpeg', 0.90);
      }
      return { probe, views: out };
    });
    if (res.err) { console.log('ERR', res.err); continue; }
    for (const k of Object.keys(res.views)) {
      fs.writeFileSync(path.join(outDir, name + '_' + k + '.jpg'), Buffer.from(res.views[k].split(',')[1], 'base64'));
    }
    console.log('u=' + u, JSON.stringify(res.probe));
  }
  console.log('ERRS', errs.length, errs.slice(0, 3).join(' | '));
  await browser.close();
  console.log('OUT', outDir);
})().catch(e => { console.error('FAIL', e); process.exit(1); });
