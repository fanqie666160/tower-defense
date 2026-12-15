// _hand_palm_probe.cjs —— 在 hand-local 框里量：掌面皮肤位置（X 范围）、各骨顶点数、拇指链可达范围
const { launch } = require('./_env.cjs');
(async () => {
  const browser = await launch({ headless: true, args: ['--no-sandbox', '--ignore-gpu-blocklist', '--enable-gpu-rasterization', '--window-position=-32000,-32000'], viewport: { width: 1280, height: 800 } });
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  page.on('pageerror', e => console.log('[err]', String(e && e.message || e)));
  await page.goto('http://127.0.0.1:8099/index.html', { waitUntil: 'load', timeout: 60000 });
  await page.waitForFunction(() => window.Models && Models.rifleGLBState && Models.rifleGLBState().ready, { timeout: 45000 });
  await page.click('#startBtn'); await page.waitForTimeout(800); await page.keyboard.press('1'); await page.waitForTimeout(1500);
  await page.evaluate(() => window.__audit.setWeapon('rifle')); await page.waitForTimeout(600);
  for (const S of ['L', 'R']) {
    const out = await page.evaluate((S) => {
      const T = window.THREE, cam = window.__TD.camera;
      const wm = cam.children.find(o => o.userData && o.userData.rifleGLB);
      const inst = wm.userData.rifleGLB; inst.updateMatrixWorld(true);
      let arm = null; inst.traverse(o => { if (o.isSkinnedMesh && o.geometry.attributes.position.count === 8193) arm = o; });
      const bones = arm.skeleton.bones, names = bones.map(b => b.name);
      const jp = n => { const i = names.findIndex(x => x.startsWith(n)); return new T.Vector3().setFromMatrixPosition(bones[i].matrixWorld); };
      const F = n => 'Bone_' + S + String(n).padStart(3, '0') + '_';
      const wrist = jp('Hand_' + S + '_');
      const y = jp(F(5)).clone().sub(jp(F(17))).normalize();
      const x = new T.Vector3().crossVectors(y, wrist.clone().sub(jp(F(9)))).normalize();
      const z = new T.Vector3().crossVectors(x, y);
      const frame = new T.Matrix4().makeBasis(x, y, z).setPosition(wrist).invert();
      const sgn = S === 'L' ? -1 : 1;
      const cnt = {}; const palm = { xmin: 9, xmax: -9, zmin: 9, zmax: -9, n: 0 }, fore = { xmin: 9, xmax: -9, zmin: 9, zmax: -9, n: 0 };
      const th = { xmin: 9, xmax: -9, zmin: 9, zmax: -9, n: 0 };
      const v = new T.Vector3(); const sw = arm.geometry.attributes.skinWeight, si = arm.geometry.attributes.skinIndex;
      for (let i = 0; i < arm.geometry.attributes.position.count; i++) {
        arm.getVertexPosition(i, v); v.applyMatrix4(arm.matrixWorld).applyMatrix4(frame);
        const X = -sgn * v.x, Z = v.z, Y = v.y;
        const b0 = names[si.getComponent(i, 0)];
        const key = b0.replace(/_\d+$/, ''); cnt[key] = (cnt[key] || 0) + 1;
        if (b0.startsWith('Hand_' + S) && sw.getComponent(i, 0) > 0.5) { palm.n++; palm.xmin = Math.min(palm.xmin, X); palm.xmax = Math.max(palm.xmax, X); palm.zmin = Math.min(palm.zmin, Z); palm.zmax = Math.max(palm.zmax, Z); }
        if ((b0.startsWith(F(20)) || b0.startsWith(F(21)) || b0.startsWith(F(22)))) { th.n++; th.xmin = Math.min(th.xmin, X); th.xmax = Math.max(th.xmax, X); th.zmin = Math.min(th.zmin, Z); th.zmax = Math.max(th.zmax, Z); }
      }
      const r = o => JSON.parse(JSON.stringify(o, (k, v2) => typeof v2 === 'number' ? +v2.toFixed(3) : v2));
      return { palm: r(palm), thumb: r(th), cnt: r(cnt) };
    }, S);
    console.log('SIDE', S, JSON.stringify(out));
  }
  await browser.close();
})().catch(e => { console.error('FAIL', e); process.exit(1); });