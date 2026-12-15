// _inspect_shots.cjs —— 检视（T 键）干净截图（隐藏 HUD）+ 手/枪相对几何量测 + 待机基线
// 输出：验收输出\检视动作分析\clean_*.png、inspect2.json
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
  await page.evaluate(() => { window.__wm = window.__TD.camera.children.find(o => o.userData && o.userData.rifleGLB); window.__inst = window.__wm.userData.rifleGLB; });
  const hideHud = () => page.evaluate(() => { const h = document.getElementById('hud'); if (h) h.style.display = 'none'; const f = document.getElementById('impactFlash'); if (f) f.style.display = 'none'; });
  const arena = () => page.evaluate(() => { try { window.__audit.arena(); } catch (e) {} });
  await hideHud();

  const read = () => page.evaluate(() => {
    const T = window.THREE, cam = window.__TD.camera, wm = window.__wm, inst = window.__inst;
    inst.updateMatrixWorld(true);
    const a = window.__audit.inspect();
    const loc = (n) => { const b = inst.getObjectByName(n); if (!b) return null; b.updateWorldMatrix(true, false); const v = new T.Vector3(); b.getWorldPosition(v); const lv = inst.worldToLocal(v.clone()); const sv = v.clone().project(cam);
      return { w: v.toArray(), l: [lv.x, lv.y, lv.z], s: [sv.x, sv.y] }; };
    const mz = wm.userData.muzzle; wm.updateMatrixWorld(true); const p = new T.Vector3(mz.x, mz.y, mz.z).applyMatrix4(wm.matrixWorld); p.project(cam);
    const p0 = new T.Vector3(mz.x, mz.y, mz.z); const mzl = inst.worldToLocal(p0.clone());
    return { u: a.u, t: a.t, off: a.off, mz_s: [p.x, p.y], mz_l: [mzl.x, mzl.y, mzl.z],
      HL: loc('Hand_L_016'), FL: loc('Forearm_L_04'), UL: loc('UpArm_L_03'), HR: loc('Hand_R_037'), FR: loc('Forearm_R_010'), UR: loc('UpArm_R_09') };
  });
  const dir = outDir('检视动作分析');
  const rows = [], base = [];

  // ---- 待机基线（不检视，连采 10 帧 ~1.2s）----
  for (let i = 0; i < 10; i++) { await arena(); const r = await read(); base.push(r); await page.waitForTimeout(120); }

  // ---- 检视 12 帧 ----
  await page.keyboard.press('t'); await page.waitForTimeout(30);
  const st0 = await page.evaluate(() => window.__audit.inspect());
  if (!(st0.t > 0)) { console.log('inspect did not start', JSON.stringify(st0)); await browser.close(); process.exit(2); }
  const us = [0.02, 0.06, 0.12, 0.20, 0.30, 0.42, 0.55, 0.68, 0.78, 0.86, 0.95, 1.0];
  for (const u of us) {
    await arena();
    await page.evaluate((uu) => { const S = window.__TD.S; S.animFreeze = false; S.player.inspectT = 2.8 * (1 - uu) + 0.04; }, u);
    await page.waitForTimeout(90);
    await page.evaluate(() => { window.__TD.S.animFreeze = true; });
    await page.waitForTimeout(40);
    const r = await read(); rows.push(r);
    await page.evaluate(() => { const c = document.querySelector('canvas'); if (c) c.style.display = 'block'; });
    await page.screenshot({ path: path.join(dir, 'clean_u' + String(Math.round(u * 100)).padStart(3, '0') + '.png') });
  }
  const deg = (x) => x * 180 / Math.PI;
  const ang = (a, b) => deg(Math.acos(Math.max(-1, Math.min(1, (a[0] * b[0] + a[1] * b[1] + a[2] * b[2]) / (Math.hypot(...a) * Math.hypot(...b))))));
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const fmt = (r) => {
    const fl = sub(r.HL.l, r.FL.l), fr = sub(r.HR.l, r.FR.l);
    return { u: +r.u.toFixed(3), rx: +r.off.rx.toFixed(3), ry: +r.off.ry.toFixed(3), rz: +r.off.rz.toFixed(3), x: +r.off.x.toFixed(3), y: +r.off.y.toFixed(3), z: +r.off.z.toFixed(3),
      mzS: r.mz_s.map(v => +v.toFixed(3)),
      dL: +Math.hypot(...sub(r.HL.l, r.mz_l)).toFixed(4), dR: +Math.hypot(...sub(r.HR.l, r.mz_l)).toFixed(4),
      angL: +ang(fl, [0, 0, 1]).toFixed(1), angR: +ang(fr, [0, 0, 1]).toFixed(1),
      handLs: r.HL.s.map(v => +v.toFixed(3)), handRs: r.HR.s.map(v => +v.toFixed(3)),
      HLl: r.HL.l.map(v => +v.toFixed(3)), HRl: r.HR.l.map(v => +v.toFixed(3)), FLl: r.FL.l.map(v => +v.toFixed(3)), FRl: r.FR.l.map(v => +v.toFixed(3)) };
  };
  const R = rows.map(fmt), B = base.map(fmt);
  console.log('IDLE 基线: dL(左腕-枪口) %s~%s | angL %s~%s° | angR %s~%s°',
    Math.min(...B.map(b => b.dL)).toFixed(4), Math.max(...B.map(b => b.dL)).toFixed(4), Math.min(...B.map(b => b.angL)).toFixed(1), Math.max(...B.map(b => b.angL)).toFixed(1), Math.min(...B.map(b => b.angR)).toFixed(1), Math.max(...B.map(b => b.angR)).toFixed(1));
  console.log('u     | rx      ry      rz     | x      y      z     | muzzle屏(ndc x,y)     | 左腕-枪口 右腕-枪口 | angL   angR | 左手屏(x,y)    右手屏(x,y)');
  for (const r of R) console.log([r.u.toFixed(3), r.rx.toFixed(3), r.ry.toFixed(3), r.rz.toFixed(3), r.x.toFixed(3), r.y.toFixed(3), r.z.toFixed(3), r.mzS.map(v => v.toFixed(3)).join(','), r.dL, r.dR, r.angL, r.angR, r.handLs.map(v => v.toFixed(2)).join(','), r.handRs.map(v => v.toFixed(2)).join(',')].join(' | '));
  fs.writeFileSync(path.join(dir, 'inspect2.json'), JSON.stringify({ rows: R, base: B }, null, 1));
  console.log('SAVED inspect2.json ERRS', errs.length);
  await browser.close();
})().catch(e => { console.error('FAIL', e); process.exit(1); });