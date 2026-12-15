// _bow_yaw_sweep.cjs —— T51 扫描：短弓左手 yaw（+可选 anchor y）对腕部弯曲角的影响
// 必须走 ?gripbaked=0（烘焙网格的朝向是烤死旧 yaw 的），改 Models.grips 后清 gripCache 重建
// 用法：node tools\_bow_yaw_sweep.cjs            → 扫 yaw -3.20..0.20 步长 .10，锚点 y=-0.060
//       AY=-0.02 node tools\_bow_yaw_sweep.cjs  → 改锚点 y 再扫
//       YAW_LIST="-0.54,-0.6" node ...          → 只测指定 yaw
const { launch } = require('./_env.cjs');
const AY = process.env.AY != null ? Number(process.env.AY) : -0.060;
(async () => {
  const b = await launch({ headless: true, args: ['--no-sandbox', '--ignore-gpu-blocklist', '--window-position=-32000,-32000'], viewport: { width: 1600, height: 1000 } });
  const page = await b.newPage({ viewport: { width: 1600, height: 1000 } });
  page.on('pageerror', e => console.log('[pageerror]', e.message));
  await page.goto('http://127.0.0.1:8099/index.html?gripbaked=0', { waitUntil: 'load' });
  await page.waitForFunction(() => window.Models && Models.rifleGLBState && Models.rifleGLBState().ready, { timeout: 60000 });
  await page.click('#startBtn'); await page.waitForTimeout(900);
  await page.keyboard.press('1'); await page.waitForTimeout(900); await page.keyboard.press('1'); await page.waitForTimeout(900);
  await page.evaluate(() => { const a = window.__audit; if (a.aiTune) a.aiTune({ enabled: false }); a.arena(); a.setWeapon('shortbow'); a.drawPose(0.95); });
  await page.waitForTimeout(600);
  const yaws = process.env.YAW_LIST ? process.env.YAW_LIST.split(',').map(Number)
    : Array.from({ length: 35 }, (_, i) => +(-3.2 + i * 0.1).toFixed(2));
  const rows = [];
  for (const yaw of yaws) {
    const r = await page.evaluate(({ yaw, ay, drop, back }) => {
      const T = window.THREE, a = window.__audit, cam = window.__TD.camera, M = window.Models;
      const g = M.grips.shortbow[1]; g[1] = yaw; g[0][1] = ay;
      if (drop != null) g[5] = drop;
      if (back != null) g[6] = back;
      M.gripCache.clear();
      a.setWeapon('shortbow'); a.drawPose(0.95);
      const wm = cam.children.find(c => c && c.userData && c.userData.weaponId);
      wm.updateMatrixWorld(true); cam.updateMatrixWorld(true);
      const camInv = cam.matrixWorldInverse.clone();
      const pc = v => { const c = v.clone().applyMatrix4(camInv); return c.toArray().map(n => +n.toFixed(3)); };
      const dc = d => { const w = d.clone().transformDirection(wm.matrixWorld); return w.transformDirection(camInv).toArray().map(n => +n.toFixed(3)); };
      const side = 'L';
      const h = wm.getObjectByName('AK_grip_shortbow_L');
      const gc = M.gripCache.get('shortbowL');
      const wLoc = gc.w.clone();
      const eLoc = gc.e.clone().applyMatrix4(h.skeleton.bones[1].matrix);
      const fore = wLoc.clone().sub(eLoc).normalize();
      const q = new T.Quaternion().setFromEuler(new T.Euler(0, yaw, 0));
      const hAxis = new T.Vector3(0, 0, -1).applyQuaternion(q);
      const palm = new T.Vector3(1, 0, 0).applyQuaternion(q);
      const bend = fore.angleTo(hAxis) * 180 / Math.PI;
      const wW = pc(h.localToWorld(wLoc.clone())), eW = pc(h.localToWorld(eLoc.clone()));
      const shoulder = [-0.205, -0.245, 0.075];
      const st = M.gripStats && M.gripStats['shortbowL'];
      return {
        yaw: +yaw.toFixed(2), bend: +bend.toFixed(1),
        fore: dc(fore), hAxis: dc(hAxis), palm: dc(palm),
        wrist: wW, elbow: eW,
        shW: +Math.hypot(shoulder[0] - wW[0], shoulder[1] - wW[1], shoulder[2] - wW[2]).toFixed(3),
        stats: st ? `${st.wrap}/${st.ik}/${st.fb}` : '-'
      };
    }, { yaw, ay: AY, drop: process.env.DROP != null ? Number(process.env.DROP) : null, back: process.env.BACK != null ? Number(process.env.BACK) : null });
    rows.push(r);
    console.log(`${String(r.yaw).padStart(6)}  bend=${String(r.bend).padStart(5)}  wrist=${JSON.stringify(r.wrist)}  shW=${r.shW}  hAxis=${JSON.stringify(r.hAxis)}  palm=${JSON.stringify(r.palm)}  grip=${r.stats}`);
  }
  // 最优
  const ok = rows.filter(r => r.bend < 35).sort((a, b) => a.bend - b.bend);
  console.log('\nTOP5:', ok.slice(0, 5).map(r => `yaw=${r.yaw} bend=${r.bend} wrist=${JSON.stringify(r.wrist)} shW=${r.shW}`).join('\n        '));
  await b.close();
})().catch(e => { console.error(e); process.exit(1); });