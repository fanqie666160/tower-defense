// _grip_scan.cjs —— T52 通用握姿扫描：对任意武器/手，扫 yaw（可选 drop/back/spread），在 ?gripbaked=0 运行时求解下量腕弯
// 用法：node tools\_grip_scan.cjs
//   GS_W=dagger,longsword,staff,chainsaw   GS_SIDES=L,R   GS_MODE=list
//   GS_YAWS='-3.1,-2.9,...'  GS_DROPS=''  GS_BACKS=''  GS_SPREADS=''    GS_TOP=4
const { launch } = require('./_env.cjs');
const WS = (process.env.GS_W || 'dagger,longsword,staff,chainsaw').split(',');
const SIDES = (process.env.GS_SIDES || 'L,R').split(',');
const YAWS = (process.env.GS_YAWS || Array.from({ length: 32 }, (_, i) => +(-3.1 + i * 0.2).toFixed(2)).join(',')).split(',').map(Number);
const list = s => (s || '').split(',').filter(x => x !== '').map(Number);
const DROPS = list(process.env.GS_DROPS), BACKS = list(process.env.GS_BACKS), SPREADS = list(process.env.GS_SPREADS);
const TOP = Number(process.env.GS_TOP || 4);
(async () => {
  const b = await launch({ headless: true, args: ['--no-sandbox', '--ignore-gpu-blocklist', '--window-position=-32000,-32000'], viewport: { width: 1600, height: 1000 } });
  const page = await b.newPage({ viewport: { width: 1600, height: 1000 } });
  page.on('pageerror', e => console.log('[pageerror]', e.message));
  await page.goto('http://127.0.0.1:8099/index.html?gripbaked=0', { waitUntil: 'load' });
  await page.waitForFunction(() => window.Models && Models.rifleGLBState && Models.rifleGLBState().ready, { timeout: 60000 });
  await page.click('#startBtn'); await page.waitForTimeout(900);
  await page.keyboard.press('1'); await page.waitForTimeout(900); await page.keyboard.press('1'); await page.waitForTimeout(900);
  await page.evaluate(() => { const a = window.__audit; if (a.aiTune) a.aiTune({ enabled: false }); a.arena(); });
  await page.waitForTimeout(300);

  for (const wid of WS) for (const side of SIDES) {
    const rows = [];
    for (const drop of (DROPS.length ? DROPS : [null])) for (const back of (BACKS.length ? BACKS : [null])) for (const spread of (SPREADS.length ? SPREADS : [null])) for (const yaw of YAWS) {
      const r = await page.evaluate(async ({ wid, side, yaw, drop, back, spread }) => {
        const T = window.THREE, a = window.__audit, M = window.Models, cam = window.__TD.camera;
        const gi = side === 'L' ? 1 : 0, g = M.grips[wid][gi];
        if (yaw != null) g[1] = yaw;
        if (drop != null) g[5] = drop;
        if (back != null) g[6] = back;
        if (spread != null) g[3] = spread;
        M.gripCache.delete(wid + side);
        a.setWeapon(wid); if (a.drawFree) a.drawFree();
        await new Promise(res => requestAnimationFrame(() => requestAnimationFrame(res)));
        const wm = cam.children.find(c => c && c.userData && c.userData.weaponId);
        wm.updateMatrixWorld(true); cam.updateMatrixWorld(true);
        const camInv = cam.matrixWorldInverse.clone();
        const pc = v => { const w = v.clone().applyMatrix4(camInv); return w.toArray().map(n => +n.toFixed(3)); };
        const dc = d => { const w = d.clone().transformDirection(wm.matrixWorld); return w.transformDirection(camInv).toArray().map(n => +n.toFixed(3)); };
        const h = wm.getObjectByName('AK_grip_' + wid + '_' + side), gc = M.gripCache.get(wid + side);
        if (!h || !gc) return { err: 'missing' };
        const wLoc = gc.w.clone();
        const eLoc = gc.e.clone().applyMatrix4(h.skeleton.bones[1].matrix);
        const fore = wLoc.clone().sub(eLoc).normalize();
        const mode = g[4];
        const tilt = mode === 'guard' ? -0.44 : mode ? 0 : -Math.PI / 2, rz = mode === 'guard' ? 0.32 : 0;
        const q = new T.Quaternion().setFromEuler(new T.Euler(tilt, g[1], rz));
        const hAxis = new T.Vector3(0, 0, -1).applyQuaternion(q);
        const palm = new T.Vector3(side === 'L' ? 1 : -1, 0, 0).applyQuaternion(q);
        const wW = pc(h.localToWorld(wLoc.clone())), eW = pc(h.localToWorld(eLoc.clone()));
        const sh = [0.205 * (side === 'L' ? -1 : 1), -0.245, 0.075];
        return {
          bend: +(fore.angleTo(hAxis) * 180 / Math.PI).toFixed(1),
          yaw: +g[1].toFixed(3), drop: g[5], back: g[6], spread: g[3],
          hAxis: dc(hAxis), palm: dc(palm), w: wW, e: eW,
          shW: +Math.hypot(sh[0] - wW[0], sh[1] - wW[1], sh[2] - wW[2]).toFixed(3)
        };
      }, { wid, side, yaw, drop, back, spread });
      if (r.err) { console.log('  missing', wid, side); break; }
      rows.push(r);
    }
    rows.sort((x, y) => x.bend - y.bend);
    console.log(`== ${wid} ${side}  (n=${rows.length}, current yaw=${rows[0] && rows[0].yaw})`);
    for (const r of rows.slice(0, TOP)) console.log(`  bend=${String(r.bend).padStart(5)} yaw=${String(r.yaw).padStart(6)} drop=${r.drop} back=${r.back} spread=${r.spread} shW=${r.shW} wrist=${JSON.stringify(r.w)} elbowY=${r.e[1]} hAxis=${JSON.stringify(r.hAxis)} palm=${JSON.stringify(r.palm)}`);
  }
  await b.close();
})().catch(e => { console.error(e); process.exit(1); });