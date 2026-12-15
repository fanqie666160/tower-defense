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
    const V = cam.position.constructor;
    const res = { children: [] };
    inst.traverse(o => { if (o.isSkinnedMesh) res.children.push({ name: o.name, verts: o.geometry.attributes.position.count, skel: o.skeleton ? o.skeleton.bones.length : 0, bindMode: o.bindMode }); });
    let ak = null; inst.traverse(o => { if (o.isSkinnedMesh && o.geometry.attributes.position.count > 15000) ak = o; });
    const pos = ak.geometry.attributes.position, n = pos.count;
    let minZ = 1e9, maxZ = -1e9, im = -1, iM = -1; const xs = [], ys = [];
    const v = new V();
    for (let i = 0; i < n; i += 1) {
      v.fromBufferAttribute(pos, i); ak.applyBoneTransform(i, v); v.applyMatrix4(ak.matrixWorld);
      const c = v.clone().applyMatrix4(cam.matrixWorldInverse);
      if (c.z < minZ) { minZ = c.z; im = i; } if (c.z > maxZ) { maxZ = c.z; iM = i; }
    }
    const pr = (i) => { const w = new V().fromBufferAttribute(pos, i); ak.applyBoneTransform(i, w); w.applyMatrix4(ak.matrixWorld); const c = w.clone().applyMatrix4(cam.matrixWorldInverse); const nd = w.clone().project(cam); return { i, cam: [+c.x.toFixed(2), +c.y.toFixed(2), +c.z.toFixed(2)], ndc: [+nd.x.toFixed(2), +nd.y.toFixed(2)] }; };
    // 按相机空间 z 分层看屏幕范围
    const bands = {};
    for (let i = 0; i < n; i++) { v.fromBufferAttribute(pos, i); ak.applyBoneTransform(i, v); v.applyMatrix4(ak.matrixWorld); const c = v.clone().applyMatrix4(cam.matrixWorldInverse); const k = Math.floor(c.z * 4) / 4; const nd = v.clone().project(cam); if (!bands[k]) bands[k] = { n: 0, x0: 9, x1: -9, y0: 9, y1: -9 }; const bb = bands[k]; bb.n++; bb.x0 = Math.min(bb.x0, nd.x); bb.x1 = Math.max(bb.x1, nd.x); bb.y0 = Math.min(bb.y0, nd.y); bb.y1 = Math.max(bb.y1, nd.y); }
    res.farVerts = [pr(im), pr(iM)];
    res.bands = bands;
    res.akName = ak.name; res.parentChain = []; let o = ak; while (o && o !== inst) { res.parentChain.push(o.name + ' pos=' + o.position.toArray().map(x => +x.toFixed(2)) + ' rot=' + [o.rotation.x.toFixed(2), o.rotation.y.toFixed(2), o.rotation.z.toFixed(2)] + ' s=' + o.scale.x.toFixed(2)); o = o.parent; }
    res.instPos = inst.position.toArray().map(x => +x.toFixed(3)); res.wmPos = wm.position.toArray().map(x => +x.toFixed(3));
    return res;
  });
  console.log(JSON.stringify(out, null, 1));
  await b.close();
})();