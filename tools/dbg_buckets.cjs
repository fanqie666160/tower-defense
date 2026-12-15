// 按绑定姿态局部 z 分桶，看每段枪身在屏幕上的位置（确认哪段是枪口/枪托/护木）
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
    const g = ak.geometry, pos = g.attributes.position, n = pos.count;
    // 先求绑定姿态局部 bbox
    let zmin = 1e9, zmax = -1e9, xmin = 1e9, xmax = -1e9, ymin = 1e9, ymax = -1e9;
    for (let i = 0; i < n; i++) { const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i); zmin = Math.min(zmin, z); zmax = Math.max(zmax, z); xmin = Math.min(xmin, x); xmax = Math.max(xmax, x); ymin = Math.min(ymin, y); ymax = Math.max(ymax, y); }
    const V = cam.position.constructor, v = new V();
    const NB = 8, buckets = [];
    for (let k = 0; k < NB; k++) buckets.push({ k, n: 0, cx: 0, cy: 0, cz: 0, x0: 9, x1: -9, y0: 9, y1: -9, zmin: 9, zmax: -9 });
    for (let i = 0; i < n; i++) {
      const lz = pos.getZ(i); const k = Math.min(NB - 1, Math.max(0, Math.floor((lz - zmin) / (zmax - zmin + 1e-6) * NB)));
      v.fromBufferAttribute(pos, i); ak.applyBoneTransform(i, v); v.applyMatrix4(ak.matrixWorld);
      const c = v.clone().applyMatrix4(cam.matrixWorldInverse); const nd = v.clone().project(cam);
      const bb = buckets[k]; bb.n++; bb.cx += nd.x; bb.cy += nd.y; bb.cz += c.z; bb.x0 = Math.min(bb.x0, nd.x); bb.x1 = Math.max(bb.x1, nd.x); bb.y0 = Math.min(bb.y0, nd.y); bb.y1 = Math.max(bb.y1, nd.y); bb.zmin = Math.min(bb.zmin, c.z); bb.zmax = Math.max(bb.zmax, c.z);
    }
    return { localBBox: { x: [+xmin.toFixed(2), +xmax.toFixed(2)], y: [+ymin.toFixed(2), +ymax.toFixed(2)], z: [+zmin.toFixed(2), +zmax.toFixed(2)] }, buckets: buckets.map(b => ({ zSpan: [+(zmin + (zmax - zmin) * b.k / NB).toFixed(2), +(zmin + (zmax - zmin) * (b.k + 1) / NB).toFixed(2)], n: b.n, ndcMean: [+(b.cx / b.n).toFixed(2), +(b.cy / b.n).toFixed(2)], ndcBox: [+b.x0.toFixed(2), +b.x1.toFixed(2), +b.y0.toFixed(2), +b.y1.toFixed(2)], camZ: [+(b.cz / b.n).toFixed(2), +b.zmin.toFixed(2), +b.zmax.toFixed(2)] })) };
  });
  console.log(JSON.stringify(out, null, 1));
  await b.close();
})();