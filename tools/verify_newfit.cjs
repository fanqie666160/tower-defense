// verify_newfit.cjs —— 用翻转后的新视角做一轮：枪口局部坐标探测 + Idle/Shot/Reload 截图 + FPS 采样
const { launch, outDir } = require('./_env.cjs');
const path = require('path');

(async () => {
  const W = 1600, H = 1000;
  const browser = await launch({ headless: true, args: ['--no-sandbox', '--ignore-gpu-blocklist', '--enable-gpu-rasterization', '--window-position=-32000,-32000'], viewport: { width: W, height: H } });
  const page = await browser.newPage({ viewport: { width: W, height: H } });
  page.on('pageerror', e => console.log('[err]', String(e && e.message || e)));
  await page.goto('http://127.0.0.1:8099/index.html?rstitch=0', { waitUntil: 'load', timeout: 60000 });
  await page.waitForFunction(() => window.Models && Models.rifleGLBState && Models.rifleGLBState().ready, { timeout: 45000 });
  await page.click('#startBtn'); await page.waitForTimeout(900); await page.keyboard.press('1'); await page.waitForTimeout(1500);
  await page.evaluate(() => window.__audit && window.__audit.setWeapon('rifle')); await page.waitForTimeout(1000);
  await page.keyboard.press('1'); await page.waitForTimeout(400); await page.keyboard.press('1'); await page.waitForTimeout(900);

  const info = await page.evaluate(() => {
    const T = window.THREE, cam = window.__TD.camera;
    const wm = cam.children.find(o => o.userData && o.userData.rifleGLB); const inst = wm.userData.rifleGLB;
    window.__wm = wm; window.__inst = inst; window.__cam = cam;
    const eye = new T.Vector3(0.200, 0.400, 0.050), at = new T.Vector3(0, 0, 1.2);
    const f = at.clone().sub(eye).normalize(); const r = new T.Vector3().crossVectors(f, new T.Vector3(0, 1, 0)).normalize(); const u = new T.Vector3().crossVectors(r, f).normalize();
    const Rm = new T.Matrix4().set(r.x, r.y, r.z, 0, u.x, u.y, u.z, 0, -f.x, -f.y, -f.z, 0, 0, 0, 0, 1);
    const A = Rm.clone(); A.setPosition(eye.clone().applyMatrix4(Rm).multiplyScalar(-1));
    const M_out = cam.matrixWorld.clone().invert().multiply(wm.matrixWorld);
    const Mfit = M_out.clone().invert().multiply(A);
    const p = new T.Vector3(), q = new T.Quaternion(), sc = new T.Vector3(); Mfit.decompose(p, q, sc);
    inst.position.copy(p); inst.quaternion.copy(q); inst.scale.copy(sc);
    wm.updateMatrixWorld(true); inst.updateMatrixWorld(true);
    const eu = new T.Euler().setFromQuaternion(q, 'XYZ');
    // muzzle 探测：AK 网格里离相机最远的 skinned 顶点 → 转回 inst 局部
    let ak = null; inst.traverse(o => { if (o.isSkinnedMesh && o.geometry.attributes.position.count > 15000) ak = o; });
    const pos = ak.geometry.attributes.position, v = new T.Vector3();
    let best = 1e9, bi = -1, bw = null;
    for (let i = 0; i < pos.count; i += 1) { v.fromBufferAttribute(pos, i); ak.applyBoneTransform(i, v); v.applyMatrix4(ak.matrixWorld); const c = v.clone().applyMatrix4(cam.matrixWorldInverse); if (c.z < best) { best = c.z; bi = i; bw = v.clone(); } }
    const local = inst.worldToLocal(bw.clone());
    return { fit: { pos: p.toArray().map(x => +x.toFixed(3)), rot: [eu.x, eu.y, eu.z].map(x => +x.toFixed(3)), scale: +sc.x.toFixed(3) }, muzzleLocal: local.toArray().map(x => +x.toFixed(3)), muzzleWorldCam: bw.clone().applyMatrix4(cam.matrixWorldInverse).toArray().map(x => +x.toFixed(3)) };
  });
  console.log('INFO', JSON.stringify(info));

  const dir = outDir('手部建模');
  await page.waitForTimeout(500);
  await page.screenshot({ path: path.join(dir, 'N1_idle.png') });

  // 开火
  await page.evaluate(() => { window.__wm.userData.animShot && window.__wm.userData.animShot(); });
  await page.waitForTimeout(70); await page.screenshot({ path: path.join(dir, 'N1_shot_a.png') });
  await page.waitForTimeout(90); await page.screenshot({ path: path.join(dir, 'N1_shot_b.png') });
  await page.waitForTimeout(120); await page.screenshot({ path: path.join(dir, 'N1_shot_c.png') });
  await page.waitForTimeout(500);

  // 换弹
  await page.evaluate(() => { window.__TD.S.player.ammo = 5; });
  await page.keyboard.press('r');
  for (let k = 0; k < 5; k++) { await page.waitForTimeout(230); await page.screenshot({ path: path.join(dir, 'N1_reload_' + k + '.png') }); }
  await page.waitForTimeout(700);
  await page.screenshot({ path: path.join(dir, 'N1_after.png') });

  // FPS 采样
  const fps = [];
  for (let i = 0; i < 10; i++) { const v = await page.evaluate(() => { const a = document.getElementById('fpsVal'); return a ? a.textContent : (window.__TD && window.__TD.fps ? window.__TD.fps : '?'); }); fps.push(v); await page.waitForTimeout(200); }
  console.log('FPS', fps.join(' '));
  console.log('STATE', JSON.stringify(await page.evaluate(() => ({ reloading: window.__TD.S.player.reloading, ammo: window.__TD.S.player.ammo }))));
  await browser.close();
})().catch(e => { console.error('FAIL', e); process.exit(1); });