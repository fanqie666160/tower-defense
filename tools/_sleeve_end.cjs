// _sleeve_end.cjs —— 量左臂（袖筒）在 D5 下的 3D 形态：重心 / 主轴 / 屏幕 bbox / 最低点，为"接一段上臂袖管"定锚点
const { launch } = require('./_env.cjs');
(async () => {
  const browser = await launch({ headless: true, args: ['--no-sandbox', '--ignore-gpu-blocklist', '--enable-gpu-rasterization', '--window-position=-32000,-32000'], viewport: { width: 1600, height: 1000 } });
  const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
  page.on('pageerror', e => console.log('[err]', String(e && e.message || e)));
  await page.goto('http://127.0.0.1:8099/index.html', { waitUntil: 'load', timeout: 60000 });
  await page.waitForFunction(() => window.Models && Models.rifleGLBState && Models.rifleGLBState().ready, { timeout: 45000 });
  await page.click('#startBtn'); await page.waitForTimeout(900);
  await page.keyboard.press('1'); await page.waitForTimeout(1500);
  await page.evaluate(() => window.__audit && window.__audit.setWeapon('rifle')); await page.waitForTimeout(800);
  await page.keyboard.press('1'); await page.waitForTimeout(400); await page.keyboard.press('1'); await page.waitForTimeout(800);

  const out = await page.evaluate(() => {
    const T = window.THREE, cam = window.__TD.camera;
    const wm = cam.children.find(o => o.userData && o.userData.rifleGLB);
    const inst = wm.userData.rifleGLB;
    wm.updateMatrixWorld(true);
    let arms = null;
    inst.traverse(o => { if (o.isSkinnedMesh && o.geometry.attributes.position.count === 8193) arms = o; });
    const g = arms.geometry, pos = g.attributes.position, sw = g.attributes.skinWeight, si = g.attributes.skinIndex;
    const bones = arms.skeleton.bones.map(b => b.name);
    const n = pos.count;
    const cw2 = new T.Matrix4().copy(cam.matrixWorld).invert();
    const W3 = [], S = [];
    for (let i = 0; i < n; i++) {
      const v = new T.Vector3().fromBufferAttribute(pos, i); arms.applyBoneTransform(i, v); v.applyMatrix4(arms.matrixWorld);
      W3.push(v); const p = v.clone().project(cam); S.push([50 + p.x * 50, 50 - p.y * 50, p.z]);
    }
    // left-arm weight per vertex: bones matching /^(UpArm_L|Forearm_L|BoneTwist_0[12]L)/ or name ends with L
    const isLeft = (nm) => /UpArm_L|Forearm_L|BoneTwist_0[12]L/.test(nm);
    const isLArm = (nm) => /^(UpArm_L|Forearm_L|BoneTwist_0[12]L|Arm_L|Hand_L)/.test(nm);
    const wL = new Float32Array(n);
    for (let i = 0; i < n; i++) { let s = 0; for (let k = 0; k < 4; k++) { const w = sw.getComponent(i, k); if (w > 0) { const nm = bones[si.getComponent(i, k)]; if (isLeft(nm)) s += w; } } wL[i] = s; }
    const sel = []; for (let i = 0; i < n; i++) if (wL[i] > 0.5) sel.push(i);
    // cluster bbox in screen & world
    let sx0 = 1e9, sx1 = -1e9, sy0 = 1e9, sy1 = -1e9; const C = new T.Vector3();
    sel.forEach(i => { const s = S[i]; sx0 = Math.min(sx0, s[0]); sx1 = Math.max(sx1, s[0]); sy0 = Math.min(sy0, s[1]); sy1 = Math.max(sy1, s[1]); C.add(W3[i]); });
    C.multiplyScalar(1 / sel.length);
    // bottom cluster: screen y in bottom 20% of bbox
    const yCut = sy1 - (sy1 - sy0) * 0.20;
    const bot = sel.filter(i => S[i][1] >= yCut);
    const Cb = new T.Vector3(); bot.forEach(i => Cb.add(W3[i])); Cb.multiplyScalar(1 / bot.length);
    // PCA of left cluster (world)
    const cov = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
    sel.forEach(i => { const d = W3[i].clone().sub(C); const a = [d.x, d.y, d.z]; for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) cov[r][c] += a[r] * a[c]; });
    let ev = [0.577, 0.577, 0.577];
    for (let it = 0; it < 60; it++) { const nx = [cov[0][0] * ev[0] + cov[0][1] * ev[1] + cov[0][2] * ev[2], cov[1][0] * ev[0] + cov[1][1] * ev[1] + cov[1][2] * ev[2], cov[2][0] * ev[0] + cov[2][1] * ev[1] + cov[2][2] * ev[2]]; const L = Math.hypot(...nx) || 1; ev = nx.map(x => x / L); }
    // project helpers
    const pr = v => { const p = v.clone().project(cam); return [+(50 + p.x * 50).toFixed(1), +(50 - p.y * 50).toFixed(1)]; };
    const cCam = C.clone().applyMatrix4(cw2), cbCam = Cb.clone().applyMatrix4(cw2);
    const axCam = new T.Vector3(ev[0], ev[1], ev[2]).transformDirection(cw2);
    // extreme vertices
    let iMinX = sel[0], iMaxY = sel[0];
    sel.forEach(i => { if (S[i][0] < S[iMinX][0]) iMinX = i; if (S[i][1] > S[iMaxY][1]) iMaxY = i; });
    const inv = new T.Matrix4().copy(inst.matrixWorld).invert();
    const loc = v => v.clone().applyMatrix4(inv).toArray().map(x => +x.toFixed(3));
    return {
      nVerts: n, selN: sel.length,
      cluster_bbox: [sx0, sy0, sx1, sy1].map(x => +x.toFixed(1)),
      C_scr: pr(C), C_cam: cCam.toArray().map(x => +x.toFixed(3)), C_loc: loc(C),
      Cb_scr: pr(Cb), Cb_cam: cbCam.toArray().map(x => +x.toFixed(3)), Cb_loc: loc(Cb), botN: bot.length,
      bot_bbox: (() => { let a = 1e9, b = -1e9, c = 1e9, d = -1e9; bot.forEach(i => { a = Math.min(a, S[i][0]); b = Math.max(b, S[i][0]); c = Math.min(c, S[i][1]); d = Math.max(d, S[i][1]); }); return [a, c, b, d].map(x => +x.toFixed(1)); })(),
      axis_cam: axCam.toArray().map(x => +x.toFixed(3)), axis_scr_pos: pr(C.clone().addScaledVector(new T.Vector3(ev[0], ev[1], ev[2]), 0.15)), axis_scr_neg: pr(C.clone().addScaledVector(new T.Vector3(ev[0], ev[1], ev[2]), -0.15)),
      minX_scr: S[iMinX].slice(0, 2).map(x => +x.toFixed(1)), minX_cam: W3[iMinX].clone().applyMatrix4(cw2).toArray().map(x => +x.toFixed(3)), minX_loc: loc(W3[iMinX]),
      maxY_scr: S[iMaxY].slice(0, 2).map(x => +x.toFixed(1)), maxY_cam: W3[iMaxY].clone().applyMatrix4(cw2).toArray().map(x => +x.toFixed(3)), maxY_loc: loc(W3[iMaxY]),
      camZ_C: +cCam.z.toFixed(3), tanV: +Math.tan(cam.fov * Math.PI / 360).toFixed(4),
    };
  });
  console.log(JSON.stringify(out, null, 1));
  await browser.close();
})().catch(e => { console.error('FAIL', e); process.exit(1); });