// _grip_pole.cjs —— T52：给定 (武器, 手, yaw)，扫肘极点方位 φ（0=正下方，逆时针），输出腕弯 / 肘位置 / 等价的 (spread, drop=1, back)
// 用法：$env:GP_W='dagger'; $env:GP_SIDE='R'; $env:GP_YAW='-0.94'; node tools\_grip_pole.cjs
const { launch } = require('./_env.cjs');
const WID = process.env.GP_W || 'dagger', SIDE = process.env.GP_SIDE || 'R', YAW = Number(process.env.GP_YAW || 0);
(async () => {
  const b = await launch({ headless: true, args: ['--no-sandbox', '--ignore-gpu-blocklist', '--window-position=-32000,-32000'], viewport: { width: 1600, height: 1000 } });
  const page = await b.newPage({ viewport: { width: 1600, height: 1000 } });
  page.on('pageerror', e => console.log('[pageerror]', e.message));
  await page.goto('http://127.0.0.1:8099/index.html?gripbaked=0', { waitUntil: 'load' });
  await page.waitForFunction(() => window.Models && Models.rifleGLBState && Models.rifleGLBState().ready, { timeout: 60000 });
  await page.click('#startBtn'); await page.waitForTimeout(900);
  await page.keyboard.press('1'); await page.waitForTimeout(900); await page.keyboard.press('1'); await page.waitForTimeout(900);
  await page.evaluate(() => { const a = window.__audit; if (a.aiTune) a.aiTune({ enabled: false }); a.arena(); });
  await page.waitForTimeout(200);
  const rows = await page.evaluate(async ({ wid, side, yaw }) => {
    const T = window.THREE, a = window.__audit, M = window.Models, cam = window.__TD.camera;
    const gi = side === 'L' ? 1 : 0, g = M.grips[wid][gi], sgn = side === 'L' ? -1 : 1;
    g[1] = yaw; M.gripCache.delete(wid + side); a.setWeapon(wid); if (a.drawFree) a.drawFree();
    await new Promise(res => requestAnimationFrame(() => requestAnimationFrame(res)));
    const wm = cam.children.find(c => c && c.userData && c.userData.weaponId);
    wm.updateMatrixWorld(true); cam.updateMatrixWorld(true);
    const camInv = cam.matrixWorldInverse.clone();
    const pc = v => v.clone().applyMatrix4(camInv);
    const dc = d => d.clone().transformDirection(wm.matrixWorld).transformDirection(camInv);
    const h = wm.getObjectByName('AK_grip_' + wid + '_' + side), gc = M.gripCache.get(wid + side);
    const wLoc = gc.w.clone();
    const mode = g[4];
    const tilt = mode === 'guard' ? -0.44 : mode ? 0 : -Math.PI / 2, rz = mode === 'guard' ? 0.32 : 0;
    const q = new T.Quaternion().setFromEuler(new T.Euler(tilt, g[1], rz));
    const hAxis = new T.Vector3(0, 0, -1).applyQuaternion(q), palm = new T.Vector3(side === 'L' ? 1 : -1, 0, 0).applyQuaternion(q);
    const W = pc(h.localToWorld(wLoc)), hc = dc(hAxis).normalize(), pcm = dc(palm).normalize();
    const S = new T.Vector3(0.205 * sgn, -0.245, 0.075);
    const dvec = S.clone().sub(W), dist = dvec.length(), dir = dvec.clone().normalize();
    const fore = Math.max(0.317, dist * 0.525), upper = Math.max(0.31, dist * 0.49);
    const along = (fore * fore - upper * upper + dist * dist) / (2 * dist);
    const hh = Math.sqrt(Math.max(0, fore * fore - along * along));
    const e1 = new T.Vector3(0, -1, 0).addScaledVector(dir, -new T.Vector3(0, -1, 0).dot(dir)).normalize();
    const e2 = new T.Vector3().crossVectors(dir, e1).normalize();
    const out = [];
    for (let phi = 0; phi < 360; phi += 10) {
      const p = e1.clone().multiplyScalar(Math.cos(phi * Math.PI / 180)).addScaledVector(e2, Math.sin(phi * Math.PI / 180));
      const e = W.clone().addScaledVector(dir, along).addScaledVector(p, hh);
      const bend = (W.clone().sub(e)).normalize().angleTo(hc) * 180 / Math.PI;
      const c = (-1 - p.y) / dir.y; const pk = p.clone().addScaledVector(dir, c);
      out.push({ phi, bend: +bend.toFixed(1), e: e.toArray().map(n => +n.toFixed(2)), spread: +(pk.x * sgn).toFixed(2), back: +pk.z.toFixed(2) });
    }
    return { out, W: W.toArray().map(n => +n.toFixed(2)), hc: hc.toArray().map(n => +n.toFixed(2)), pc: pcm.toArray().map(n => +n.toFixed(2)), shW: +dist.toFixed(3), e1: e1.toArray().map(n => +n.toFixed(2)), e2: e2.toArray().map(n => +n.toFixed(2)) };
  }, { wid: WID, side: SIDE, yaw: YAW });
  console.log(`== ${WID} ${SIDE} yaw=${YAW} W=${JSON.stringify(rows.W)} hAxis=${JSON.stringify(rows.hc)} palm=${JSON.stringify(rows.pc)} shW=${rows.shW} e1(down)=${JSON.stringify(rows.e1)} e2=${JSON.stringify(rows.e2)}`);
  for (const r of rows.out) console.log(`  φ=${String(r.phi).padStart(3)} bend=${String(r.bend).padStart(5)}  e=${JSON.stringify(r.e)}  → drop=1 spread=${r.spread} back=${r.back}`);
  await b.close();
})().catch(e => { console.error(e); process.exit(1); });