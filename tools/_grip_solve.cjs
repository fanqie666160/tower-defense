// _grip_solve.cjs —— T52:对每个(武器,手)在 (yaw × 肘极点方位φ) 网格上搜「肘在合理区域内的最小腕弯」
// 约束(相机系): 肘 y ≤ EY_MAX(默认 -0.18, 不高于胸口), z ≤ EZ_MAX(-0.06, 不贴脸), 肘在本侧 (R: x≥-0.02 / L: x≤0.02)
// 用法: node tools\_grip_solve.cjs   env: GS_W, GS_SIDES, GS_TOP
const { launch } = require('./_env.cjs');
const WS = (process.env.GS_W || 'dagger,longsword,staff,chainsaw').split(',');
const SIDES = (process.env.GS_SIDES || 'L,R').split(',');
const TOP = Number(process.env.GS_TOP || 5);
const EY_MAX = Number(process.env.GS_EYMAX || -0.18), EZ_MAX = Number(process.env.GS_EZMAX || -0.06), EX = Number(process.env.GS_EX || -0.02);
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
  for (const wid of WS) for (const side of SIDES) {
    const rows = await page.evaluate(async ({ wid, side, EY_MAX, EZ_MAX, EX }) => {
      const T = window.THREE, a = window.__audit, M = window.Models, cam = window.__TD.camera;
      const gi = side === 'L' ? 1 : 0, g = M.grips[wid][gi], sgn = side === 'L' ? -1 : 1;
      const out = [];
      for (let yaw = -3.1; yaw <= 3.1; yaw += 0.1) {
        g[1] = +yaw.toFixed(2); M.gripCache.delete(wid + side); a.setWeapon(wid); if (a.drawFree) a.drawFree();
        await new Promise(res => requestAnimationFrame(res));
        const wm = cam.children.find(c => c && c.userData && c.userData.weaponId);
        wm.updateMatrixWorld(true); cam.updateMatrixWorld(true);
        const camInv = cam.matrixWorldInverse.clone();
        const pc = v => v.clone().applyMatrix4(camInv);
        const dc = d => d.clone().transformDirection(wm.matrixWorld).transformDirection(camInv);
        const h = wm.getObjectByName('AK_grip_' + wid + '_' + side), gc = M.gripCache.get(wid + side);
        const wLoc = gc.w.clone(), mode = g[4];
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
        for (let phi = 0; phi < 360; phi += 10) {
          const p = e1.clone().multiplyScalar(Math.cos(phi * Math.PI / 180)).addScaledVector(e2, Math.sin(phi * Math.PI / 180));
          const e = W.clone().addScaledVector(dir, along).addScaledVector(p, hh);
          if (e.y > EY_MAX || e.z > EZ_MAX) continue;
          if (sgn > 0 ? e.x < EX : e.x > -EX) continue;
          const bend = (W.clone().sub(e)).normalize().angleTo(hc) * 180 / Math.PI;
          const c = (-1 - p.y) / dir.y; const pk = p.clone().addScaledVector(dir, c);
          out.push({ yaw: +g[1].toFixed(2), phi, bend: +bend.toFixed(1), e: e.toArray().map(n => +n.toFixed(2)), W: W.toArray().map(n => +n.toFixed(2)), spread: +(pk.x * sgn).toFixed(2), back: +pk.z.toFixed(2), hc: hc.toArray().map(n => +n.toFixed(2)), pc: pcm.toArray().map(n => +n.toFixed(2)), shW: +dist.toFixed(3) });
        }
      }
      // 每个 yaw 只留最优
      const best = new Map();
      for (const r of out) { const k = r.yaw; if (!best.has(k) || r.bend < best.get(k).bend) best.set(k, r); }
      return [...best.values()].sort((a, b) => a.bend - b.bend);
    }, { wid, side, EY_MAX, EZ_MAX, EX });
    console.log(`== ${wid} ${side}  (feasible yaws=${rows.length})`);
    for (const r of rows.slice(0, TOP)) console.log(`  bend=${String(r.bend).padStart(5)} yaw=${String(r.yaw).padStart(5)} φ=${String(r.phi).padStart(3)} e=${JSON.stringify(r.e)} W=${JSON.stringify(r.W)} → drop=1 spread=${r.spread} back=${r.back} | hAxis=${JSON.stringify(r.hc)} palm=${JSON.stringify(r.pc)} shW=${r.shW}`);
  }
  await b.close();
})().catch(e => { console.error(e); process.exit(1); });