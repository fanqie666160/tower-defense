// 诊断：换弹动画期间枪口/枪托在相机空间的位置（NDC），看枪是不是转向了自己
const { launch } = require('./_env.cjs');
(async () => {
  const b = await launch({ headless: true, args: ['--no-sandbox', '--ignore-gpu-blocklist', '--enable-gpu-rasterization', '--window-position=-32000,-32000'], viewport: { width: 1280, height: 800 } });
  const p = await b.newPage({ viewport: { width: 1280, height: 800 } });
  p.on('pageerror', e => console.log('[err]', String(e && e.message || e)));
  await p.goto('http://127.0.0.1:8099/index.html', { waitUntil: 'load', timeout: 60000 });
  await p.waitForFunction(() => window.Models && Models.rifleGLBState && Models.rifleGLBState().ready, { timeout: 45000 });
  await p.click('#startBtn'); await p.waitForTimeout(900); await p.keyboard.press('1'); await p.waitForTimeout(1500);
  await p.evaluate(() => window.__audit.setWeapon('rifle')); await p.waitForTimeout(1000);
  await p.keyboard.press('1'); await p.waitForTimeout(500); await p.keyboard.press('1'); await p.waitForTimeout(900);

  const setup = await p.evaluate(() => {
    const cam = window.__TD.camera;
    const wm = cam.children.find(o => o.userData && o.userData.rifleGLB);
    const inst = wm.userData.rifleGLB;
    let ak = null, arms = null;
    inst.traverse(o => { if (o.isSkinnedMesh) { if (o.geometry.attributes.position.count > 15000) ak = o; if (o.geometry.attributes.position.count === 8193) arms = o; } });
    window.__probe = { ak, arms };
    // 相机空间下的 skinned 顶点
    function camPts(mesh) {
      const g = mesh.geometry, pos = g.attributes.position, n = pos.count, arr = new Float32Array(n * 3);
      const v = new (window.__TD.camera.position.constructor)();
      for (let i = 0; i < n; i++) { v.fromBufferAttribute(pos, i); mesh.applyBoneTransform(i, v); v.applyMatrix4(mesh.matrixWorld); v.applyMatrix4(cam.matrixWorldInverse); arr[i * 3] = v.x; arr[i * 3 + 1] = v.y; arr[i * 3 + 2] = v.z; }
      return arr;
    }
    const pts = camPts(ak);
    let iMinZ = 0, iMaxZ = 0; const n = pts.length / 3;
    for (let i = 1; i < n; i++) { if (pts[i * 3 + 2] < pts[iMinZ * 3 + 2]) iMinZ = i; if (pts[i * 3 + 2] > pts[iMaxZ * 3 + 2]) iMaxZ = i; }
    window.__probe.iMuzzle = iMinZ; window.__probe.iStock = iMaxZ;
    return { n, muzzle: [pts[iMinZ * 3], pts[iMinZ * 3 + 1], pts[iMinZ * 3 + 2]].map(x => +x.toFixed(3)), stock: [pts[iMaxZ * 3], pts[iMaxZ * 3 + 1], pts[iMaxZ * 3 + 2]].map(x => +x.toFixed(3)), fov: cam.fov, aspect: +(cam.aspect || 0).toFixed(2) };
  });
  console.log('setup', JSON.stringify(setup));

  const sample = () => p.evaluate(() => {
    const cam = window.__TD.camera, { ak } = window.__probe;
    const V = cam.position.constructor;
    function vp(i) { const v = new V().fromBufferAttribute(ak.geometry.attributes.position, i); ak.applyBoneTransform(i, v); v.applyMatrix4(ak.matrixWorld); const c = v.clone().applyMatrix4(cam.matrixWorldInverse); return { c: [+c.x.toFixed(3), +c.y.toFixed(3), +c.z.toFixed(3)], n: [+v.clone().project(cam).x.toFixed(2), +v.clone().project(cam).y.toFixed(2)] }; }
    // 枪管方向：枪口 - 枪机（取 iMuzzle 与 iStock）
    const m = vp(window.__probe.iMuzzle), s = vp(window.__probe.iStock);
    const dir = [m.c[0] - s.c[0], m.c[1] - s.c[1], m.c[2] - s.c[2]];
    const len = Math.hypot(...dir);
    const angRight = Math.atan2(dir[0], -dir[2]) * 180 / Math.PI;   // 向右偏角
    const angUp = Math.atan2(dir[1], Math.hypot(dir[0], dir[2])) * 180 / Math.PI; // 向上偏角
    const tgt = new V().set(0, 0, -1).applyMatrix4(new cam.matrixWorld.constructor().copy(cam.matrixWorld)); // cam forward world pt
    const fwd = new V(0, 0, -1).transformDirection(cam.matrixWorld);
    const cosA = (dir[0] * fwd.clone().applyMatrix4(new cam.matrixWorldInverse.constructor().identity()) .x + 0) ; // 不用
    return { u: +(((true) && 0)).toFixed(2), muzzleNDC: m.n, stockNDC: s.n, muzzleCam: m.c, angRight: +angRight.toFixed(1), angUp: +angUp.toFixed(1), len: +len.toFixed(2), reloading: +window.__TD.S.player.reloading.toFixed(2) };
  });
  console.log('IDLE', JSON.stringify(await sample()));
  await p.evaluate(() => { window.__TD.S.player.ammo = 5; });
  await p.keyboard.press('r');
  const t0 = Date.now();
  for (let k = 0; k < 9; k++) { await p.waitForTimeout(k === 0 ? 120 : 150); console.log('t+' + (Date.now() - t0), JSON.stringify(await sample())); if (k === 1) await p.screenshot({ path: '验收输出/手部建模/_dbg_reload_a.png' }); if (k === 4) await p.screenshot({ path: '验收输出/手部建模/_dbg_reload_b.png' }); if (k === 6) await p.screenshot({ path: '验收输出/手部建模/_dbg_reload_c.png' }); }
  await p.waitForTimeout(500);
  console.log('AFTER', JSON.stringify(await sample()));
  await b.close();
})();