// 在地标顶点处放小球，看蒙皮顶点实际落在屏幕哪里（枪口 i=8054 / 枪托 i=9686 / 中段）
const { launch } = require('./_env.cjs');
(async () => {
  const b = await launch({ headless: true, args: ['--no-sandbox', '--ignore-gpu-blocklist', '--enable-gpu-rasterization', '--window-position=-32000,-32000'], viewport: { width: 1600, height: 1000 } });
  const p = await b.newPage({ viewport: { width: 1600, height: 1000 } });
  await p.goto('http://127.0.0.1:8099/index.html', { waitUntil: 'load', timeout: 60000 });
  await p.waitForFunction(() => window.Models && Models.rifleGLBState && Models.rifleGLBState().ready, { timeout: 45000 });
  await p.click('#startBtn'); await p.waitForTimeout(900); await p.keyboard.press('1'); await p.waitForTimeout(1500);
  await p.evaluate(() => window.__audit.setWeapon('rifle')); await p.waitForTimeout(1000);
  await p.keyboard.press('1'); await p.waitForTimeout(500); await p.keyboard.press('1'); await p.waitForTimeout(900);
  const res = await p.evaluate(() => {
    const cam = window.__TD.camera, sc = window.__TD.scene;
    const wm = cam.children.find(o => o.userData && o.userData.rifleGLB);
    const inst = wm.userData.rifleGLB;
    let ak = null; inst.traverse(o => { if (o.isSkinnedMesh && o.geometry.attributes.position.count > 15000) ak = o; });
    const pos = ak.geometry.attributes.position;
    const V = cam.position.constructor;
    const v = new V();
    const n = pos.count;
    const arr = [];
    for (let i = 0; i < n; i++) { v.fromBufferAttribute(pos, i); ak.applyBoneTransform(i, v); v.applyMatrix4(ak.matrixWorld); arr.push([v.clone().applyMatrix4(cam.matrixWorldInverse).z, i]); }
    const sorted = arr.slice().sort((a, b) => a[0] - b[0]);
    const picks = [['FAR', sorted[0][1], 0xff0000], ['NEAR', sorted[sorted.length - 1][1], 0x00ff00], ['MID', sorted[Math.floor(n / 2)][1], 0x0000ff], ['Q3', sorted[Math.floor(n * 0.75)][1], 0xffff00]];
    const out = []; const T = window.THREE;
    for (const [name, i, col] of picks) {
      const w = new V().fromBufferAttribute(pos, i); ak.applyBoneTransform(i, w); w.applyMatrix4(ak.matrixWorld);
      const c = w.clone().applyMatrix4(cam.matrixWorldInverse); const nd = w.clone().project(cam);
      out.push({ name, i, cam: [+c.x.toFixed(2), +c.y.toFixed(2), +c.z.toFixed(2)], ndc: [+nd.x.toFixed(2), +nd.y.toFixed(2)] });
      const ball = new T.Mesh(new T.SphereGeometry(0.018, 10, 10), new T.MeshBasicMaterial({ color: col, depthTest: false }));
      ball.position.copy(w); ball.renderOrder = 999; ball.frustumCulled = false; sc.add(ball);
    }
    return { out, hasTHREE: !!T };
  });
  console.log(JSON.stringify(res, null, 1));
  await p.waitForTimeout(300);
  await p.screenshot({ path: '验收输出/手部建模/_dbg_balls.png' });
  await b.close();
})();