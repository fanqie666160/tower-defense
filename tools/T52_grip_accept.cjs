// T52 · 其余四武器（匕首/长剑/法杖/链锯）握姿验收（http + 真实 file:// 双跑）
// 断言：8 只手 腕弯 ≤ 上限（改前基线见 LIMIT 注释）/ 手轴顺前臂不朝镜头反折（hAxis.z ≤ 0.2）/
//       烘焙网格生效（gripStats.baked = 4096/4097，默认路径即烘焙）/ GRIP_BAKED 10 键齐全 /
//       grips 参数与求解结果一致 / 短弓回归（满拉左手腕弯 ≤ 30°）/ 每武器 fp 截屏 + 特写落盘。
// 用法：node tools\T52_grip_accept.cjs
//       $env:T52_FILE_INDEX="<解压目录>\index.html"  → file:// 那一跑指向解压后的整合包
const { launch, resolveOut } = require('./_env.cjs');
const fs = require('fs'); const path = require('path');
const OUT = resolveOut('T52_其余四武器握姿');
fs.mkdirSync(OUT, { recursive: true });
const TAG = process.env.T52_FILE_INDEX ? 'file' : 'http';
const URL = process.env.T52_FILE_INDEX
  ? 'file:///' + path.resolve(process.env.T52_FILE_INDEX).replace(/\\/g, '/')
  : 'http://127.0.0.1:8099/index.html';
// 腕弯上限（度）：改前基线 [L,R] → 目标上限
const LIMIT = { dagger: { L: 15, R: 40 }, longsword: { L: 35, R: 55 }, staff: { L: 52, R: 40 }, chainsaw: { L: 40, R: 10 } };
const BASE = { dagger: { L: 31.8, R: 114.4 }, longsword: { L: 139.4, R: 98.8 }, staff: { L: 64.4, R: 123.0 }, chainsaw: { L: 51.1, R: 76.4 } };
// 期望 grips 参数 [yaw, spread, drop, back]（求解定稿值）
const WANT = {
  dagger:    { R: [-1.6, -0.54, 1, 4.47], L: [-1.3, -0.52, 1, 10.6] },
  longsword: { R: [0.1, 0.45, 1, 4.12],   L: [-1.5, 5.53, 1, 6.26] },
  staff:     { R: [0.4, -5.09, 1, 24.57], L: [-1.3, 2.96, 1, 3.27] },
  chainsaw:  { R: [0, 0.59, 1, -0.65],    L: [-1.7, 3.97, 1, 4.44] },
};
let pass = 0;
const ok = (c, n, d) => { if (!c) throw new Error('FAIL: ' + n + (d ? ' | ' + d : '')); pass++; console.log('PASS', pass, n, d ? '| ' + d : ''); };
const near = (a, b, e = 0.02) => Math.abs(a - b) <= e;

(async () => {
  const browser = await launch({ headless: true, args: ['--no-sandbox', '--ignore-gpu-blocklist', '--enable-gpu-rasterization', '--window-position=-32000,-32000'], viewport: { width: 1600, height: 1000 } });
  const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
  const errs = []; page.on('pageerror', e => errs.push(String(e && e.message || e)));
  await page.addInitScript(() => { try { localStorage.removeItem('td_meta_save_v1'); } catch (e) {} });
  await page.goto(URL, { waitUntil: 'load', timeout: 60000 });
  await page.waitForFunction(() => window.Models && Models.rifleGLBState && Models.rifleGLBState().ready, { timeout: 60000 });
  await page.click('#startBtn'); await page.waitForTimeout(900);
  await page.keyboard.press('1'); await page.waitForTimeout(900); await page.keyboard.press('1'); await page.waitForTimeout(900);
  await page.evaluate(() => {
    const a = window.__audit, S = a.raw;
    if (a.aiTune) a.aiTune({ enabled: false });
    a.arena(); S.player.hp = 9999;
    for (const e of S.enemies) { e.dead = true; if (e.mesh) e.mesh.visible = false; if (e.proxy) e.proxy.visible = false; }
    S.player.pos.set(0, 1.7, 22); S.player.yaw = 0; S.player.pitch = 0;
  });
  await page.waitForTimeout(400);

  // —— 全局：GRIP_BAKED 键齐全 + 默认路径走烘焙
  const g = await page.evaluate(() => ({
    url: location.href, search: location.search,
    baked: window.GRIP_BAKED ? Object.keys(window.GRIP_BAKED) : null,
    verts: window.GRIP_BAKED ? Object.fromEntries(Object.entries(window.GRIP_BAKED).map(([k, v]) => [k, v.p.length / 3])) : null,
  }));
  ok(!/gripbaked=0/.test(g.search), '默认路径（烘焙生效，非 ?gripbaked=0）');
  ok(g.baked && g.baked.length === 10, 'GRIP_BAKED 10 键齐全', g.baked && g.baked.join(','));
  const need = ['dagger', 'longsword', 'staff', 'chainsaw'];
  ok(need.every(w => g.baked.includes(w + 'L') && g.baked.includes(w + 'R') && g.baked.includes('shortbowL') && g.baked.includes('shortbowR')), 'GRIP_BAKED 含 4 武器 8 手 + 短弓 2 手');
  ok(need.every(w => g.verts[w + 'L'] === 4096 && g.verts[w + 'R'] === 4097), '烘焙顶点数 4096/4097', JSON.stringify(need.map(w => [w, g.verts[w + 'L'], g.verts[w + 'R']])));

  const probe = { url: g.url, tag: TAG, weapons: {} };
  for (const wid of need) {
    await page.evaluate((id) => { const a = window.__audit; a.setWeapon(id); if (a.drawFree) a.drawFree(); }, wid);
    await page.waitForTimeout(200);
    await page.screenshot({ path: path.join(OUT, `T52_${TAG}_${wid}_fp.png`) });
    const r = await page.evaluate(({ wid }) => {
      const T = window.THREE, TD = window.__TD, M = window.Models, { renderer, scene, camera } = TD;
      const wm = camera.children.find(c => c && c.userData && c.userData.weaponId);
      if (!wm) return { err: 'no weapon' };
      wm.updateMatrixWorld(true); camera.updateMatrixWorld(true);
      const camInv = camera.matrixWorldInverse.clone();
      const cs = v => v.clone().applyMatrix4(camInv).toArray().map(n => +n.toFixed(4));
      const dc = d => d.clone().transformDirection(wm.matrixWorld).transformDirection(camInv).toArray().map(n => +n.toFixed(4));
      const info = side => {
        const h = wm.getObjectByName('AK_grip_' + wid + '_' + side), gc = M.gripCache.get(wid + side);
        if (!h || !gc) return null;
        const gg = M.grips[wid][side === 'L' ? 1 : 0];
        const yaw = gg[1], mode = gg[4];
        const tilt = mode === 'guard' ? -0.44 : mode ? 0 : -Math.PI / 2, rz = mode === 'guard' ? 0.32 : 0;
        const wLoc = gc.w.clone(), eLoc = gc.e.clone().applyMatrix4(h.skeleton.bones[1].matrix);
        const fore = wLoc.clone().sub(eLoc).normalize();
        const q = new T.Quaternion().setFromEuler(new T.Euler(tilt, yaw, rz));
        const hAxis = new T.Vector3(0, 0, -1).applyQuaternion(q);
        const bend = fore.angleTo(hAxis) * 180 / Math.PI;
        const wW = cs(h.localToWorld(wLoc.clone())), eW = cs(h.localToWorld(eLoc.clone()));
        const S = [0.205 * (side === 'L' ? -1 : 1), -0.245, 0.075];
        return {
          bend: +bend.toFixed(2), fore: dc(fore), hAxis: dc(hAxis), wrist: wW, elbow: eW, shoulder: S,
          shW: +Math.hypot(S[0] - wW[0], S[1] - wW[1], S[2] - wW[2]).toFixed(3),
          yaw, mode: mode || 'none', spread: gg[3], drop: gg[5], back: gg[6], anchor: gg[0].slice(),
          stats: (M.gripStats && M.gripStats[wid + side]) || null,
        };
      };
      const L = info('L'), R = info('R');
      // 离屏特写 + 正面（同 _grip_batch）：用渲染器直出 jpg
      const hL = wm.getObjectByName('AK_grip_' + wid + '_L'), hR = wm.getObjectByName('AK_grip_' + wid + '_R');
      const cL = hL.getWorldPosition(new T.Vector3()), cR = hR ? hR.getWorldPosition(new T.Vector3()) : cL.clone();
      const focus = cL.clone().add(cR).multiplyScalar(0.5);
      const camPos = camera.getWorldPosition(new T.Vector3()), m = camera.matrixWorld;
      const cam = new T.PerspectiveCamera(30, renderer.domElement.width / renderer.domElement.height, 0.02, 200);
      const out = {};
      const v = [0.0, 0.1, -1.5];
      const off = new T.Vector3(v[0], v[1], v[2]).applyMatrix4(m).sub(camPos);
      cam.position.copy(focus).add(off); cam.up.set(0, 1, 0).transformDirection(m);
      cam.lookAt(focus); cam.updateMatrixWorld(true); renderer.render(scene, cam);
      out.front = renderer.domElement.toDataURL('image/jpeg', 0.92);
      cam.fov = 24; cam.updateProjectionMatrix();
      for (const k of ['fpL', 'fpR']) {
        const o = k === 'fpR' ? cR : cL;
        cam.position.copy(camPos); cam.up.set(0, 1, 0).transformDirection(m);
        cam.lookAt(o); cam.updateMatrixWorld(true); renderer.render(scene, cam);
        out[k] = renderer.domElement.toDataURL('image/jpeg', 0.92);
      }
      return { L, R, out };
    }, { wid });
    if (r.err) throw new Error(wid + ' ' + r.err);
    for (const k of ['front', 'fpL', 'fpR']) fs.writeFileSync(path.join(OUT, `T52_${TAG}_${wid}_${k}.jpg`), Buffer.from(r.out[k].split(',')[1], 'base64'));
    delete r.out;
    probe.weapons[wid] = r;
    for (const side of ['L', 'R']) {
      const d = r[side];
      ok(!!d, `${wid} ${side} 握姿存在`);
      ok(d.stats && d.stats.baked > 1000, `${wid} ${side} 走烘焙网格`, JSON.stringify(d.stats));
      ok(d.bend <= LIMIT[wid][side], `${wid} ${side} 腕弯 ${d.bend}° ≤ ${LIMIT[wid][side]}°（改前 ${BASE[wid][side]}°）`);
      ok(d.hAxis[2] <= 0.2, `${wid} ${side} 手轴不朝镜头反折 hAxis.z=${d.hAxis[2]} ≤ 0.2`);
      const w = WANT[wid][side];
      ok(near(d.yaw, w[0]) && near(d.spread, w[1]) && near(d.drop, w[2]) && near(d.back, w[3]), `${wid} ${side} grips 参数 = 定稿值`, `yaw=${d.yaw} spread=${d.spread} drop=${d.drop} back=${d.back}`);
    }
  }
  // 短弓回归：满拉左手腕弯 ≤ 30°
  await page.evaluate(() => { const a = window.__audit; a.setWeapon('shortbow'); a.drawPose(0.95); });
  await page.waitForTimeout(220);
  const sb = await page.evaluate(() => {
    const T = window.THREE, M = window.Models, camera = window.__TD.camera;
    const wm = camera.children.find(c => c && c.userData && c.userData.weaponId);
    wm.updateMatrixWorld(true); camera.updateMatrixWorld(true);
    const h = wm.getObjectByName('AK_grip_shortbow_L'), gc = M.gripCache.get('shortbowL');
    const gg = M.grips.shortbow[1], yaw = gg[1], mode = gg[4];
    const tilt = mode === 'guard' ? -0.44 : mode ? 0 : -Math.PI / 2, rz = mode === 'guard' ? 0.32 : 0;
    const wLoc = gc.w.clone(), eLoc = gc.e.clone().applyMatrix4(h.skeleton.bones[1].matrix);
    const fore = wLoc.clone().sub(eLoc).normalize();
    const q = new T.Quaternion().setFromEuler(new T.Euler(tilt, yaw, rz));
    const hAxis = new T.Vector3(0, 0, -1).applyQuaternion(q);
    return { bend: +(fore.angleTo(hAxis) * 180 / Math.PI).toFixed(2), stats: M.gripStats.shortbowL };
  });
  probe.shortbow = sb;
  ok(sb.bend <= 30, `shortbow L 满拉腕弯 ${sb.bend}° ≤ 30°（T51 回归）`);
  ok(sb.stats && sb.stats.baked > 1000, 'shortbow L 走烘焙网格', JSON.stringify(sb.stats));
  ok(errs.length === 0, '无 pageerror', errs.slice(0, 3).join(' | '));
  probe.pass = pass;
  fs.writeFileSync(path.join(OUT, `T52_probe_${TAG}.json`), JSON.stringify(probe, null, 1));
  console.log(`T52_${TAG} PASS ${pass}/${pass}`);
  await browser.close();
})().catch(e => { console.error(String(e && e.stack || e)); process.exit(1); });