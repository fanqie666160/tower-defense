// _grip_opt.cjs —— T52 解析:对每个 (武器,手) 扫 yaw,算该 yaw 下「肘在可达圆上能做到的最小腕弯」以及实现它的肘极点(归一化 drop=1 → spread/back)
// 用法: node tools\_grip_opt.cjs   (env: GO_W, GO_SIDES, GO_STEP, GO_TOP)
const { launch } = require('./_env.cjs');
const WS = (process.env.GO_W || 'dagger,longsword,staff,chainsaw').split(',');
const SIDES = (process.env.GO_SIDES || 'L,R').split(',');
const STEP = Number(process.env.GO_STEP || 0.1);
const TOP = Number(process.env.GO_TOP || 6);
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
    const rows = await page.evaluate(async ({ wid, side, step }) => {
      const T = window.THREE, a = window.__audit, M = window.Models, cam = window.__TD.camera;
      const gi = side === 'L' ? 1 : 0, g = M.grips[wid][gi], sgn = side === 'L' ? -1 : 1;
      const out = [];
      for (let yaw = -Math.PI; yaw < Math.PI - 1e-9; yaw += step) {
        g[1] = +yaw.toFixed(3);
        M.gripCache.delete(wid + side);
        a.setWeapon(wid); if (a.drawFree) a.drawFree();
        await new Promise(res => requestAnimationFrame(res));
        const wm = cam.children.find(c => c && c.userData && c.userData.weaponId);
        wm.updateMatrixWorld(true); cam.updateMatrixWorld(true);
        const camInv = cam.matrixWorldInverse.clone();
        const pc = v => v.clone().applyMatrix4(camInv);
        const dc = d => d.clone().transformDirection(wm.matrixWorld).transformDirection(camInv);
        const h = wm.getObjectByName('AK_grip_' + wid + '_' + side), gc = M.gripCache.get(wid + side);
        const wLoc = gc.w.clone(), eLoc = gc.e.clone().applyMatrix4(h.skeleton.bones[1].matrix);
        const foreNow = wLoc.clone().sub(eLoc).normalize();
        const mode = g[4];
        const tilt = mode === 'guard' ? -0.44 : mode ? 0 : -Math.PI / 2, rz = mode === 'guard' ? 0.32 : 0;
        const q = new T.Quaternion().setFromEuler(new T.Euler(tilt, g[1], rz));
        const hAxis = new T.Vector3(0, 0, -1).applyQuaternion(q);
        const palm = new T.Vector3(side === 'L' ? 1 : -1, 0, 0).applyQuaternion(q);
        const bendNow = foreNow.angleTo(hAxis) * 180 / Math.PI;
        // camera-space
        const W = pc(h.localToWorld(wLoc.clone()));
        const hc = dc(hAxis).normalize(), pcam = dc(palm).normalize();
        const S = new T.Vector3(0.205 * sgn, -0.245, 0.075);
        const dvec = S.clone().sub(W), dist = dvec.length(); const dir = dvec.clone().normalize();
        const fore = Math.max(0.317, dist * 0.525), upper = Math.max(0.31, dist * 0.49);
        const along = (fore * fore - upper * upper + dist * dist) / (2 * dist);
        const hh = Math.sqrt(Math.max(0, fore * fore - along * along));
        const cosA = T.MathUtils.clamp(hc.dot(dir), -1, 1), alpha = Math.acos(cosA) * 180 / Math.PI;
        const theta = Math.atan2(hh, along) * 180 / Math.PI;
        // 腕弯 = angle(fore, hAxis)，fore = w−e 方向朝 −dir；fore 与 −dir 最大可偏 θ → 最小腕弯 = max(0, 180−α−θ)
        const minBend = Math.max(0, 180 - alpha - theta);
        // 最优极点：令 fore ∥ hAxis ⇒ e = W − fore*hc ⇒ perp = −(hc + cosθ*dir)/sinθ
        const cosT = along / fore, sinT = hh / fore;
        const perp = hc.clone().addScaledVector(dir, cosT).multiplyScalar(-1 / Math.max(1e-6, sinT)).normalize();
        const eOpt = W.clone().addScaledVector(hc, -fore);
        // 归一化成 drop=1: pole = perp + c*dir, 使 y = -1
        const c = (-1 - perp.y) / dir.y;
        const pk = perp.clone().addScaledVector(dir, c);
        out.push({ yaw: +g[1].toFixed(2), bendNow: +bendNow.toFixed(1), alpha: +alpha.toFixed(1), theta: +theta.toFixed(1), minBend: +minBend.toFixed(1), spread: +(pk.x / sgn).toFixed(2), back: +pk.z.toFixed(2), eOpt: eOpt.toArray().map(n => +n.toFixed(2)), W: W.toArray().map(n => +n.toFixed(2)), hc: hc.toArray().map(n => +n.toFixed(2)), pc: pcam.toArray().map(n => +n.toFixed(2)), shW: +dist.toFixed(3) });
      }
      return out;
    }, { wid, side, step: STEP });
    rows.sort((x, y) => x.minBend - y.minBend);
    console.log(`== ${wid} ${side}`);
    for (const r of rows.slice(0, TOP)) console.log(`  minBend=${String(r.minBend).padStart(5)} yaw=${String(r.yaw).padStart(5)} (now ${r.bendNow}) α=${r.alpha} θ=${r.theta} → opt drop=1 spread=${r.spread} back=${r.back}  eOpt=${JSON.stringify(r.eOpt)} hAxis=${JSON.stringify(r.hc)} palm=${JSON.stringify(r.pc)} shW=${r.shW}`);
  }
  await b.close();
})().catch(e => { console.error(e); process.exit(1); });