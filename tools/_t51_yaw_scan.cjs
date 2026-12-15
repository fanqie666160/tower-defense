// _t51_yaw_scan.cjs —— T51 选参：短弓左手 yaw × 肘极点 drop，在「满拉 u=0.95 落定后」量腕弯
// 关键：drawPose 只写 drawOff，weaponModel 变换由主循环每帧写入 → 必须等 rAF 落定后再量（同 T51_bow_wrist.cjs）
// 用法：node tools\_t51_yaw_scan.cjs            → yaw -1.2..-0.4 步长 .05 × drop 0.4（anchor -0.078, u=0.95）
//       $env:SCAN_DROPS='0.4,0.7'; $env:SCAN_U='0,0.5,0.95' node tools\_t51_yaw_scan.cjs
const { launch } = require('./_env.cjs');
const AY = process.env.AY != null ? Number(process.env.AY) : -0.078;
const DROPS = (process.env.SCAN_DROPS || '0.4').split(',').map(Number);
const US = (process.env.SCAN_U || '0.95').split(',').map(Number);
const YAWS = (process.env.SCAN_YAWS || Array.from({ length: 17 }, (_, i) => +(-1.2 + i * 0.05).toFixed(2)).join(',')).split(',').map(Number);
(async () => {
  const b = await launch({ headless: true, args: ['--no-sandbox', '--ignore-gpu-blocklist', '--window-position=-32000,-32000'], viewport: { width: 1600, height: 1000 } });
  const page = await b.newPage({ viewport: { width: 1600, height: 1000 } });
  page.on('pageerror', e => console.log('[pageerror]', e.message));
  await page.goto('http://127.0.0.1:8099/index.html?gripbaked=0', { waitUntil: 'load' });
  await page.waitForFunction(() => window.Models && Models.rifleGLBState && Models.rifleGLBState().ready, { timeout: 60000 });
  await page.click('#startBtn'); await page.waitForTimeout(900);
  await page.keyboard.press('1'); await page.waitForTimeout(900); await page.keyboard.press('1'); await page.waitForTimeout(900);
  await page.evaluate(() => { const a = window.__audit; if (a.aiTune) a.aiTune({ enabled: false }); a.arena(); a.setWeapon('shortbow'); });
  await page.waitForTimeout(500);
  for (const drop of DROPS) {
    for (const yaw of YAWS) {
      await page.evaluate(({ yaw, ay, drop, u }) => {
        const M = window.Models, a = window.__audit, S = a.raw;
        const g = M.grips.shortbow[1]; g[1] = yaw; g[0][1] = ay; g[5] = drop;
        M.gripCache.clear();
        a.setWeapon('shortbow'); a.drawPose(u);
      }, { yaw, ay: AY, drop, u: US[0] });
      await page.waitForTimeout(60);
      const r = await page.evaluate(({ yaws, drop }) => {
        const T = window.THREE, a = window.__audit, cam = window.__TD.camera, M = window.Models;
        const wm = cam.children.find(c => c && c.userData && c.userData.weaponId);
        wm.updateMatrixWorld(true); cam.updateMatrixWorld(true);
        const camInv = cam.matrixWorldInverse.clone();
        const dc = d => d.clone().transformDirection(wm.matrixWorld).transformDirection(camInv).toArray().map(n => +n.toFixed(3));
        const cs = v => v.clone().applyMatrix4(camInv).toArray().map(n => +n.toFixed(3));
        const h = wm.getObjectByName('AK_grip_shortbow_L'), gc = M.gripCache.get('shortbowL');
        const g = M.grips.shortbow[1];
        const q = new T.Quaternion().setFromEuler(new T.Euler(0, g[1], 0));
        const hAxis = new T.Vector3(0, 0, -1).applyQuaternion(q);
        const palm = new T.Vector3(1, 0, 0).applyQuaternion(q);
        const w = gc.w.clone(), e = gc.e.clone().applyMatrix4(h.skeleton.bones[1].matrix);
        const fore = w.clone().sub(e).normalize();
        const wc = cs(h.localToWorld(w.clone()));
        return { yaw: g[1], drop, bend: +(fore.angleTo(hAxis) * 180 / Math.PI).toFixed(2), hAxis: dc(hAxis), palm: dc(palm), fore: dc(fore), wrist: wc, shW: +Math.hypot(-0.205 - wc[0], -0.245 - wc[1], 0.075 - wc[2]).toFixed(3) };
      }, { yaws: YAWS, drop });
      console.log(`drop=${drop} yaw=${String(r.yaw).padStart(5)} bend=${String(r.bend).padStart(5)} wrist=${JSON.stringify(r.wrist)} shW=${r.shW} hAxis=${JSON.stringify(r.hAxis)} palm=${JSON.stringify(r.palm)} fore=${JSON.stringify(r.fore)}`);
    }
  }
  await b.close();
})().catch(e => { console.error(e); process.exit(1); });