const { launch } = require('./_env.cjs');
(async () => {
  const b = await launch({ headless: true, args: ['--no-sandbox', '--ignore-gpu-blocklist', '--enable-gpu-rasterization', '--window-position=-32000,-32000'], viewport: { width: 1280, height: 800 } });
  const p = await b.newPage({ viewport: { width: 1280, height: 800 } });
  await p.goto('http://127.0.0.1:8099/index.html', { waitUntil: 'load', timeout: 60000 });
  await p.waitForFunction(() => window.Models && Models.rifleGLBState && Models.rifleGLBState().ready, { timeout: 45000 });
  await p.click('#startBtn'); await p.waitForTimeout(900); await p.keyboard.press('1'); await p.waitForTimeout(1500);
  await p.evaluate(() => window.__audit.setWeapon('rifle')); await p.waitForTimeout(1000);
  await p.keyboard.press('1'); await p.waitForTimeout(500); await p.keyboard.press('1'); await p.waitForTimeout(900);
  const out = await p.evaluate(() => {
    const cam = window.__TD.camera;
    const wm = cam.children.find(o => o.userData && o.userData.rifleGLB);
    const inst = wm.userData.rifleGLB;
    let ak = null; inst.traverse(o => { if (o.isSkinnedMesh && o.geometry.attributes.position.count > 15000) ak = o; });
    const g = ak.geometry, pos = g.attributes.position, si = g.attributes.skinIndex, sw = g.attributes.skinWeight;
    const V = cam.position.constructor;
    const res = [];
    const v = new V();
    const n = pos.count;
    // 找 6 个最远顶点
    const cand = [];
    for (let i = 0; i < n; i++) { v.fromBufferAttribute(pos, i); ak.applyBoneTransform(i, v); v.applyMatrix4(ak.matrixWorld); const c = v.clone().applyMatrix4(cam.matrixWorldInverse); cand.push([c.z, i]); }
    cand.sort((a, b) => a[0] - b[0]);
    for (const [z, i] of [cand[0], cand[10], cand[50], cand[200], cand[400], cand[700]]) {
      const bn = []; for (let k = 0; k < 4; k++) { const w = sw.getComponent(i, k); if (w > 0.01) bn.push(ak.skeleton.bones[si.getComponent(i, k)].name + ':' + w.toFixed(2)); }
      res.push({ i, camZ: +z.toFixed(3), local: [pos.getX(i), pos.getY(i), pos.getZ(i)].map(x => +x.toFixed(3)), bones: bn });
    }
    // 也看下巴持姿势下枪的局部 bbox（蒙皮后、在相机空间）
    let zmin = 1e9, zmax = -1e9; const xs = []; const ys = [];
    for (let i = 0; i < n; i += 17) { v.fromBufferAttribute(pos, i); ak.applyBoneTransform(i, v); v.applyMatrix4(ak.matrixWorld); const c = v.clone().applyMatrix4(cam.matrixWorldInverse); zmin = Math.min(zmin, c.z); zmax = Math.max(zmax, c.z); xs.push(c.x); ys.push(c.y); }
    res.push({ zmin: +zmin.toFixed(2), zmax: +zmax.toFixed(2), xRange: [Math.min(...xs), Math.max(...xs)].map(x => +x.toFixed(2)), yRange: [Math.min(...ys), Math.max(...ys)].map(x => +x.toFixed(2)) });
    return res;
  });
  console.log(JSON.stringify(out, null, 1));
  await b.close();
})();