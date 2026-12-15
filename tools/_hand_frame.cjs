// _hand_frame.cjs —— 按 gripGeometry 的 hand-local 框量出：腕、四指各节、拇指各节、前臂 的局部坐标（为逐指接触求解定几何）
const { launch } = require('./_env.cjs');
(async () => {
  const browser = await launch({ headless: true, args: ['--no-sandbox', '--ignore-gpu-blocklist', '--enable-gpu-rasterization', '--window-position=-32000,-32000'], viewport: { width: 1280, height: 800 } });
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  page.on('pageerror', e => console.log('[err]', String(e && e.message || e)));
  await page.goto('http://127.0.0.1:8099/index.html', { waitUntil: 'load', timeout: 60000 });
  await page.waitForFunction(() => window.Models && Models.rifleGLBState && Models.rifleGLBState().ready, { timeout: 45000 });
  await page.click('#startBtn'); await page.waitForTimeout(800); await page.keyboard.press('1'); await page.waitForTimeout(1500);
  await page.evaluate(() => window.__audit.setWeapon('rifle')); await page.waitForTimeout(600);
  for (const side of ['L', 'R']) {
    const out = await page.evaluate((S) => {
      const T = window.THREE, cam = window.__TD.camera;
      const wm = cam.children.find(o => o.userData && o.userData.rifleGLB);
      const inst = wm.userData.rifleGLB; inst.updateMatrixWorld(true);
      let arm = null; inst.traverse(o => { if (o.isSkinnedMesh && o.geometry.attributes.position.count === 8193) arm = o; });
      const bones = arm.skeleton.bones, names = bones.map(b => b.name);
      const jp = n => { const i = names.findIndex(x => x.startsWith(n)); return new T.Vector3().setFromMatrixPosition(bones[i].matrixWorld); };
      const F = n => 'Bone_' + S + String(n).padStart(3, '0') + '_';
      const wrist = jp('Hand_' + S + '_'), elbow = jp('Forearm_' + S + '_'), shoulder = jp('UpArm_' + S + '_');
      const y = jp(F(5)).clone().sub(jp(F(17))).normalize();
      const x = new T.Vector3().crossVectors(y, wrist.clone().sub(jp(F(9)))).normalize();
      const z = new T.Vector3().crossVectors(x, y);
      const frame = new T.Matrix4().makeBasis(x, y, z).setPosition(wrist).invert();
      const loc = p => p.clone().applyMatrix4(frame).toArray().map(v => +v.toFixed(3));
      const res = { wrist: loc(wrist), elbow: loc(elbow), shoulder: loc(shoulder), f: {} };
      const idx = { index: 5, middle: 9, ring: 13, pinky: 17 };
      for (const k in idx) { const a = idx[k]; res.f[k] = [loc(jp(F(a))), loc(jp(F(a + 1))), loc(jp(F(a + 2))), loc(jp(F(a + 2) + 'end'))]; }
      res.thumb = [loc(jp(F(20))), loc(jp(F(21))), loc(jp(F(22))), loc(jp(F(22) + 'end'))];
      // 骨架里 20 号是不是拇指根？把 F(20) 附近都打出来
      return res;
    }, side);
    console.log('SIDE', side, JSON.stringify(out));
  }
  await browser.close();
})().catch(e => { console.error('FAIL', e); process.exit(1); });