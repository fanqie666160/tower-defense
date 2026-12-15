// _bow_wrist.cjs —— 诊断：左手腕弯曲角（前臂方向 vs 手掌朝向轴），短弓 L/R + 其他武器对照
// 用法：node tools\_bow_wrist.cjs
const { launch } = require('./_env.cjs');
const WEAPONS = (process.env.WRIST_W || 'shortbow,staff,longsword,chainsaw').split(',');
(async () => {
  const b = await launch({ headless: true, args: ['--no-sandbox', '--ignore-gpu-blocklist', '--window-position=-32000,-32000'], viewport: { width: 1600, height: 1000 } });
  const page = await b.newPage({ viewport: { width: 1600, height: 1000 } });
  await page.goto('http://127.0.0.1:8099/index.html', { waitUntil: 'load' });
  await page.waitForFunction(() => window.Models && Models.rifleGLBState && Models.rifleGLBState().ready, { timeout: 60000 });
  await page.click('#startBtn'); await page.waitForTimeout(900);
  await page.keyboard.press('1'); await page.waitForTimeout(900); await page.keyboard.press('1'); await page.waitForTimeout(900);
  await page.evaluate(() => { const a = window.__audit; if (a.aiTune) a.aiTune({ enabled: false }); a.arena(); a.setWeapon('shortbow'); a.drawPose(0.95); });
  await page.waitForTimeout(600);

  for (const wid of WEAPONS) {
    // drawPose 只写 drawOff，weaponModel 的变换在主循环下一帧才落定（main.js L1011-1022）→ 先摆姿势等一帧再量
    await page.evaluate((id) => { const a = window.__audit; a.setWeapon(id); if (id === 'shortbow') a.drawPose(0.95); else a.drawFree && a.drawFree(); }, wid);
    await page.waitForTimeout(150);
    const r = await page.evaluate((id) => {
      const T = window.THREE, a = window.__audit, cam = window.__TD.camera;
      const wm = cam.children.find(c => c && c.userData && c.userData.weaponId);
      wm.updateMatrixWorld(true); cam.updateMatrixWorld(true);
      const camInv = cam.matrixWorldInverse.clone();
      const pc = v => { const w = v.clone(), c = w.applyMatrix4(camInv); return c.toArray().map(n => +n.toFixed(3)); };
      const dc = d => { const w = d.clone().transformDirection(wm.matrixWorld); return w.transformDirection(camInv).toArray().map(n => +n.toFixed(3)); };
      const out = {};
      for (const side of ['L', 'R']) {
        const h = wm.getObjectByName('AK_grip_' + id + '_' + side);
        const gc = window.Models.gripCache.get(id + side);
        if (!h || !gc) { out[side] = 'missing'; continue; }
        const wLoc = gc.w.clone();
        const eLoc = gc.e.clone().applyMatrix4(h.skeleton.bones[1].matrix);
        const fore = wLoc.clone().sub(eLoc).normalize();
        const g = window.Models.grips[id][side === 'L' ? 1 : 0];
        const yaw = g[1], mode = g[4];
        const tilt = mode === 'guard' ? -0.44 : mode ? 0 : -Math.PI / 2, rz = mode === 'guard' ? 0.32 : 0;
        const q = new T.Quaternion().setFromEuler(new T.Euler(tilt, yaw, rz));
        const hAxis = new T.Vector3(0, 0, -1).applyQuaternion(q);
        const palm = new T.Vector3(side === 'L' ? 1 : -1, 0, 0).applyQuaternion(q);
        const up = new T.Vector3(0, 1, 0).applyQuaternion(q);   // 手背法向 = 掌心法向的反向，另给拇指侧轴
        const bend = fore.angleTo(hAxis) * 180 / Math.PI;
        // 弯折分解：把前臂方向投影到 (手轴, 掌法向, 拇指轴) 三个轴上
        const comp = { hAxis: +fore.dot(hAxis).toFixed(3), palm: +fore.dot(palm).toFixed(3), up: +fore.dot(up).toFixed(3) };
        const wW = pc(h.localToWorld(wLoc.clone())), eW = pc(h.localToWorld(eLoc.clone()));
        const shoulder = [0.205 * (side === 'L' ? -1 : 1), -0.245, 0.075];
        out[side] = {
          bendDeg: +bend.toFixed(1), comp,
          fore: dc(fore), hAxis: dc(hAxis), palm: dc(palm),
          wrist: wW, elbow: eW, shoulder,
          foreLen: +Math.hypot(eW[0] - wW[0], eW[1] - wW[1], eW[2] - wW[2]).toFixed(3),
          shWrist: +Math.hypot(shoulder[0] - wW[0], shoulder[1] - wW[1], shoulder[2] - wW[2]).toFixed(3),
          anchor: g[0].slice(), yaw: g[1], mode: mode || 'none', drop: g[5], back: g[6]
        };
      }
      return out;
    }, wid);
    console.log('== ' + wid);
    console.log('  L', JSON.stringify(r.L));
    console.log('  R', JSON.stringify(r.R));
  }
  await b.close();
})().catch(e => { console.error(e); process.exit(1); });