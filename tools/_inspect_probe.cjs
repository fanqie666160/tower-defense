// _inspect_probe.cjs —— 检视（T 键）手部问题诊断：逐帧截图 + 骨骼/相对姿态量化
// 输出：验收输出\检视动作分析\inspect_uXX.png、probe.json
const { launch, outDir } = require('./_env.cjs');
const path = require('path'); const fs = require('fs');
(async () => {
  const W = 1600, H = 1000;
  const browser = await launch({ headless: true, args: ['--no-sandbox', '--ignore-gpu-blocklist', '--enable-gpu-rasterization', '--window-position=-32000,-32000'], viewport: { width: W, height: H } });
  const page = await browser.newPage({ viewport: { width: W, height: H } });
  const errs = []; page.on('pageerror', e => errs.push(String(e && e.message || e)));
  await page.goto('http://127.0.0.1:8099/index.html', { waitUntil: 'load', timeout: 60000 });
  await page.waitForFunction(() => window.Models && Models.rifleGLBState && Models.rifleGLBState().ready, { timeout: 45000 });
  await page.click('#startBtn'); await page.waitForTimeout(900); await page.keyboard.press('1'); await page.waitForTimeout(1500);
  await page.evaluate(() => window.__audit && window.__audit.setWeapon('rifle')); await page.waitForTimeout(900);
  await page.evaluate(() => { try { window.__audit.arena(); } catch (e) {} }); await page.waitForTimeout(200);
  await page.evaluate(() => { const S = window.__TD && window.__TD.S; if (S && S.phase === 'upgrade') window.__TD.closeUpgrade(); });

  // ---- 1) 骨骼清单：枪身/手/前臂/手指 ----
  const bones = await page.evaluate(() => {
    const wm = window.__TD.camera.children.find(o => o.userData && o.userData.rifleGLB);
    const inst = wm.userData.rifleGLB; window.__wm = wm; window.__inst = inst;
    let arms = null;
    inst.traverse(o => { if (o.isSkinnedMesh && o.geometry && o.geometry.attributes.position && o.geometry.attributes.position.count === 8193) arms = o; });
    const list = arms ? arms.skeleton.bones.map(b => ({ name: b.name, parent: b.parent && b.parent.isBone ? b.parent.name : null })) : [];
    const clips = (Models.rifleGLBState().clips || []).map ? Models.rifleGLBState().clips : null;
    return { n: list.length, list, fingerLike: list.filter(b => /finger|thumb|index|middle|ring|pinky|palm/i.test(b.name)).length,
             clips: clips ? clips.map(c => c.name + ':' + (+c.duration.toFixed(2)) + 's') : null };
  });
  console.log('BONES', bones.n, 'fingerLike', bones.fingerLike, 'clips', JSON.stringify(bones.clips));
  console.log('BONE_NAMES', bones.list.map(b => b.name).join(', '));

  // ---- 2) 采样函数：u∈[0,1] 的截图 + 骨骼数据 ----
  const dir = outDir('检视动作分析');
  const readState = () => page.evaluate(() => {
    const T = window.THREE, cam = window.__TD.camera, S = window.__TD.S, wm = window.__wm, inst = window.__inst;
    const a = window.__audit.inspect();
    const get = (n) => { const b = inst.getObjectByName(n); if (!b) return null; b.updateWorldMatrix(true, false); const v = new T.Vector3(); b.getWorldPosition(v);
      return { w: v.toArray(), s: v.clone().project(cam).toArray() }; };
    const mz = wm.userData.muzzle; wm.updateMatrixWorld(true); const p = new T.Vector3(mz.x, mz.y, mz.z).applyMatrix4(wm.matrixWorld); p.project(cam);
    return { u: a.u, t: a.t, off: a.off, muzzleNDC: [p.x, p.y],
      HandL: get('Hand_L_016'), ForeL: get('Forearm_L_04'), UpL: get('UpArm_L_03'), HandR: get('Hand_R_037'), ForeR: get('Forearm_R_010'), UpR: get('UpArm_R_09') };
  });
  const l2 = (v) => { const d = [v[0] - v[1][0], v[1][0] - v[2][0], v[2][0] - v[3][0]]; };
  const ang = (a, b) => { const c = (a[0] * b[0] + a[1] * b[1] + a[2] * b[2]) / (Math.hypot(...a) * Math.hypot(...b)); return Math.acos(Math.max(-1, Math.min(1, c))) * 180 / Math.PI; };
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];

  await page.keyboard.press('t'); await page.waitForTimeout(30);
  const st0 = await page.evaluate(() => window.__audit.inspect());
  console.log('START_INSPECT', JSON.stringify(st0));
  if (!(st0.t > 0)) { console.log('inspect did not start'); await browser.close(); process.exit(2); }

  const us = [0.02, 0.06, 0.12, 0.20, 0.30, 0.42, 0.55, 0.68, 0.78, 0.86, 0.95, 1.0];
  const rows = [];
  for (const u of us) {
    await page.evaluate((uu) => { const S = window.__TD.S; S.animFreeze = false; S.player.inspectT = 2.8 * (1 - uu) + 0.04; }, u);
    await page.waitForTimeout(90);
    await page.evaluate(() => { window.__TD.S.animFreeze = true; });
    await page.waitForTimeout(40);
    const st = await readState();
    rows.push(st);
    await page.screenshot({ path: path.join(dir, 'inspect_u' + String(Math.round(u * 100)).padStart(3, '0') + '.png') });
  }
  // ---- 3) 量化：前后臂方向 vs 枪轴 / 手到枪口距离 / 枪口屏幕位移 ----
  // 枪轴世界方向：用 muzzzle 与 inst 世界原点（或取 inst 的 +Z 轴）
  const axis = await page.evaluate(() => { const T = window.THREE; const inst = window.__inst; inst.updateMatrixWorld(true); const q = new T.Quaternion(); inst.getWorldQuaternion(q); const v = new T.Vector3(0, 0, 1).applyQuaternion(q); return [v.x, v.y, v.z]; });
  console.log('GUN_AXIS_WORLD', axis.map(v => +v.toFixed(3)).join(','));
  console.log('u     | 左前臂 vs 枪轴 | 右前臂 vs 枪轴 | 左腕-枪口 | 右腕-枪口 | 枪口屏(N,x; y) | rx,ry,rz | x,y,z');
  for (const r of rows) {
    const fl = sub(r.HandL.w, r.ForeL.w), fr = sub(r.HandR.w, r.ForeR.w);
    const aL = ang(fl, axis), aR = ang(fr, axis);
    const dL = Math.hypot(...sub(r.HandL.w, r.HandR.w));
    const mzW = r.muzzleNDC;
    console.log([r.u.toFixed(3), aL.toFixed(1) + '°', aR.toFixed(1) + '°', '—', '—', mzW.map(v => v.toFixed(3)).join(','),
      [r.off.rx, r.off.ry, r.off.rz].map(v => (+v).toFixed(3)).join(','), [r.off.x, r.off.y, r.off.z].map(v => (+v).toFixed(3)).join(',')].join(' | '));
  }
  // 手腕−枪口距离（模型局部坐标下量，避免受相机影响）→ 用屏幕/世界都行：直接世界距离
  const out = [];
  for (const r of rows) {
    const fl = sub(r.HandL.w, r.ForeL.w), fr = sub(r.HandR.w, r.ForeR.w);
    out.push({ u: +r.u.toFixed(3), off: Object.fromEntries(Object.entries(r.off).map(([k, v]) => [k, +(+v).toFixed(3)])), muzzleNDC: r.muzzleNDC.map(v => +v.toFixed(3)),
      foreLvsAxis: +ang(fl, axis).toFixed(1), foreRvsAxis: +ang(fr, axis).toFixed(1),
      handLw: r.HandL.w.map(v => +v.toFixed(3)), handRw: r.HandR.w.map(v => +v.toFixed(3)) });
  }
  fs.writeFileSync(path.join(dir, 'probe.json'), JSON.stringify({ bones: bones.list, clips: bones.clips, axis, rows: out }, null, 1));
  console.log('SAVED', path.join(dir, 'probe.json'), 'ERRS', errs.length);
  await browser.close();
})().catch(e => { console.error('FAIL', e); process.exit(1); });