// T51 · 短弓持弓左手腕姿态验收（http + 真实 file:// 双跑）
// 断言目标：左手腕弯 ≤30°（改前 67.5°）、手轴顺前臂朝前、掌心朝右不朝玩家、腕在握把射手侧、
//           手不挡箭台、烘焙网格生效、双手构图不变、file:// 双击与 http 一致。
// 用法：node tools\T51_bow_wrist.cjs
//       $env:T51_FILE_INDEX="<解压目录>\index.html"  → file:// 那一跑指向解压后的整合包
const { launch, resolveOut } = require('./_env.cjs');
const fs = require('fs'); const path = require('path');
const OUT = resolveOut('T51_短弓左手腕姿态');
fs.mkdirSync(OUT, { recursive: true });
const URL_HTTP = 'http://127.0.0.1:8099/index.html';
const URL_FILE = 'file:///' + path.resolve(process.env.T51_FILE_INDEX || path.join(__dirname, '..', 'index.html')).replace(/\\/g, '/');
const US = [0, 0.5, 0.95];

let pass = 0;
const ok = (c, n, d) => {
  if (!c) throw new Error('FAIL: ' + n + (d ? ' | ' + d : ''));
  pass++; console.log('PASS', pass, n, d ? '| ' + d : '');
};
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const f3 = v => '[' + v.map(n => n.toFixed(3)).join(',') + ']';

async function boot(browser, url) {
  const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
  const errs = []; page.on('pageerror', e => errs.push(String(e && e.message || e)));
  await page.addInitScript(() => { try { localStorage.removeItem('td_meta_save_v1'); } catch (e) {} });
  await page.goto(url, { waitUntil: 'load', timeout: 60000 });
  await page.waitForFunction(() => window.Models && Models.rifleGLBState && Models.rifleGLBState().ready, { timeout: 60000 });
  await page.click('#startBtn'); await page.waitForTimeout(900);
  await page.keyboard.press('1'); await page.waitForTimeout(900); await page.keyboard.press('1'); await page.waitForTimeout(900);
  await page.evaluate(() => {
    const a = window.__audit, S = a.raw;
    if (a.aiTune) a.aiTune({ enabled: false });
    a.arena(); S.player.hp = 9999;
    for (const e of S.enemies) { e.dead = true; if (e.mesh) e.mesh.visible = false; if (e.proxy) e.proxy.visible = false; }
    S.player.pos.set(0, 1.7, 22); S.player.yaw = 0; S.player.pitch = 0;
    a.setWeapon('shortbow');
  });
  await page.waitForTimeout(800);
  return { page, errs };
}

async function probe(page, u, wantViews) {
  // drawPose 只写 drawOff；weaponModel 的 position/rotation 是主循环每帧从 drawOff 写进去的（main.js L1011-1022），
  // 所以要等一帧（rAF）落定后再量，否则读到的是上一个姿态的变换。
  await page.evaluate((uu) => {
    const a = window.__audit, S = a.raw;
    S.player.pos.set(0, 1.7, 22); S.player.yaw = 0; S.player.pitch = 0;
    a.drawPose(uu);
  }, u);
  await page.waitForTimeout(160);
  const res = await page.evaluate(({ uu, views }) => {
    const T = window.THREE, TD = window.__TD, a = window.__audit, S = a.raw, M = window.Models;
    const { renderer, scene, camera } = TD;
    const wm = camera.children.find(c => c && c.userData && c.userData.weaponId);
    if (!wm) return { err: 'no weapon' };
    const B = wm.userData.bow;
    wm.updateMatrixWorld(true); camera.updateMatrixWorld(true);
    const camInv = camera.matrixWorldInverse.clone();
    const cs = v => v.clone().applyMatrix4(camInv).toArray().map(n => +n.toFixed(4));
    const dc = d => d.clone().transformDirection(wm.matrixWorld).transformDirection(camInv).toArray().map(n => +n.toFixed(4));
    const lw = (o, x, y, z) => o.localToWorld(new T.Vector3(x, y, z));
    const handInfo = side => {
      const h = wm.getObjectByName('AK_grip_shortbow_' + side);
      const gc = M.gripCache.get('shortbow' + side);
      if (!h || !gc) return null;
      const g = M.grips.shortbow[side === 'L' ? 1 : 0];
      const yaw = g[1], mode = g[4];
      const tilt = mode === 'guard' ? -0.44 : mode ? 0 : -Math.PI / 2, rz = mode === 'guard' ? 0.32 : 0;
      const wLoc = gc.w.clone();
      const eLoc = gc.e.clone().applyMatrix4(h.skeleton.bones[1].matrix);
      const fore = wLoc.clone().sub(eLoc).normalize();
      const q = new T.Quaternion().setFromEuler(new T.Euler(tilt, yaw, rz));
      const hAxis = new T.Vector3(0, 0, -1).applyQuaternion(q);
      const palm = new T.Vector3(side === 'L' ? 1 : -1, 0, 0).applyQuaternion(q);
      const bend = fore.angleTo(hAxis) * 180 / Math.PI;
      const wW = cs(h.localToWorld(wLoc.clone())), eW = cs(h.localToWorld(eLoc.clone()));
      const anchorW = cs(h.getWorldPosition(new T.Vector3()));
      // 握姿网格顶点（烘焙/运行时）在弓局部系下的 y 范围（只取手掌主导顶点 skinWeight.x>0.9）
      let topY = -1e9, botY = 1e9, nHand = 0;
      const geo = h.geometry, pa = geo.attributes.position, sw = geo.attributes.skinWeight;
      if (pa && sw) for (let i = 0; i < pa.count; i++) { if (sw.getX(i) > 0.9) { const y = pa.getY(i) + h.position.y; if (y > topY) topY = y; if (y < botY) botY = y; nHand++; } }
      return {
        bend: +bend.toFixed(2), yaw, mode: mode || 'none', anchor: g[0].slice(), drop: g[5], back: g[6],
        fore: dc(fore), hAxis: dc(hAxis), palm: dc(palm),
        wrist: wW, elbow: eW, anchorW, wristLocal: wLoc.toArray().map(n => +n.toFixed(4)),
        stats: (M.gripStats && M.gripStats['shortbow' + side]) || null,
        handTopY: +topY.toFixed(4), handBotY: +botY.toFixed(4), handVerts: nHand
      };
    };
    const nockL = new T.Vector3(B.arrow.position.x, B.arrow.position.y, B.arrow.position.z + 0.262);
    const nockW = wm.localToWorld(nockL.clone());
    const handR = wm.getObjectByName('AK_grip_shortbow_R');
    return {
      u: uu, draw: a.draw(),
      root: cs(wm.getWorldPosition(new T.Vector3())),
      rest: B.rest, hold: { pos: wm.userData.basePos.slice(), rot: wm.userData.baseRot.slice(), scale: wm.scale.x },
      nock: cs(nockW),
      handR: handR ? cs(handR.getWorldPosition(new T.Vector3())) : null,
      L: handInfo('L'), R: handInfo('R'),
      shot: views ? (() => {
        const out = {};
        const focus = B.upper.getWorldPosition(new T.Vector3());
        const cam = new T.PerspectiveCamera(30, renderer.domElement.width / renderer.domElement.height, 0.02, 200);
        const V = { left: [-1.5, 0.05, 0.25], right: [1.5, 0.05, 0.25], top: [0, 1.5, 0.25], bottom: [0, -1.5, 0.25], front: [0, 0.1, -1.5], back: [0, 0.15, 1.5] };
        const m = camera.matrixWorld;
        for (const k of Object.keys(V)) {
          const off = new T.Vector3(V[k][0], V[k][1], V[k][2]).applyMatrix4(m).sub(camera.getWorldPosition(new T.Vector3()));
          cam.position.copy(focus).add(off);
          cam.up.set(0, 1, 0).transformDirection(m);
          if (k === 'top' || k === 'bottom') cam.up.set(0, 0, -1).transformDirection(m);
          cam.lookAt(focus); cam.updateMatrixWorld(true);
          renderer.render(scene, cam);
          out[k] = renderer.domElement.toDataURL('image/jpeg', 0.90);
        }
        cam.fov = 22; cam.updateProjectionMatrix();
        for (const k of ['fpR', 'fpL']) {
          const o = k === 'fpR' ? B.hand : (wm.getObjectByName('AK_grip_shortbow_L') || focus);
          cam.position.copy(camera.getWorldPosition(new T.Vector3()));
          cam.up.set(0, 1, 0).transformDirection(m);
          cam.lookAt(o.getWorldPosition(new T.Vector3())); cam.updateMatrixWorld(true);
          renderer.render(scene, cam);
          out[k] = renderer.domElement.toDataURL('image/jpeg', 0.90);
        }
        return out;
      })() : null
    };
  }, { uu: u, views: !!wantViews });
  if (res.err) throw new Error(res.err);
  return res;
}

(async () => {
  const browser = await launch({ headless: true, args: ['--no-sandbox', '--ignore-gpu-blocklist', '--enable-gpu-rasterization', '--window-position=-32000,-32000'], viewport: { width: 1600, height: 1000 } });
  const R = { http: {}, file: {} };
  for (const tag of ['http', 'file']) {
    const { page, errs } = await boot(browser, tag === 'http' ? URL_HTTP : URL_FILE);
    for (const u of US) {
      const r = await probe(page, u, tag === 'http' && u === 0.95);
      await page.waitForTimeout(250);
      const name = 'T51_' + tag + '_u' + String(Math.round(u * 100)).padStart(3, '0') + '_fp.png';
      await page.screenshot({ path: path.join(OUT, name) });
      if (r.shot) for (const k of Object.keys(r.shot)) fs.writeFileSync(path.join(OUT, 'T51_u095_' + k + '.jpg'), Buffer.from(r.shot[k].split(',')[1], 'base64'));
      delete r.shot;   // 视图 dataURL 不入 probe json（否则几十 MB）
      R[tag][u] = r;
    }
    ok(errs.length === 0, tag + ' 打开无报错', errs.slice(0, 3).join(' | ') || '0 error');
    await page.close();
  }
  await browser.close();

  const A = R.http[0], H = R.http[0.5], F = R.http[0.95];
  const L = F.L, LR = F.R, LA = A.L, LH = H.L;
  // ---------- 腕弯 ----------
  ok(L.bend <= 30, '满拉：左手腕弯 ≤30°（改前 67.5°）', `bend=${L.bend}°（待机 ${LA.bend}° / 半拉 ${LH.bend}°）`);
  ok(LA.bend <= 30 && LH.bend <= 30, '待机/半拉：左手腕弯也都 ≤30°', `u=0 ${LA.bend}° / u=0.5 ${LH.bend}°`);
  ok(Math.abs(L.bend - LR.bend) <= 10, '满拉：左右手腕弯接近（持弓手不再比拉弦手更折）', `L ${L.bend}° vs R ${LR.bend}°`);
  ok(L.hAxis[2] <= -0.9, '满拉：左手手轴顺着前臂朝前（不再是朝右横折 90°）', `hAxis=${f3(L.hAxis)}`);
  ok(L.palm[0] >= 0.8 && Math.abs(L.palm[2]) <= 0.5, '满拉：左手掌心朝右（握把侧面），不再朝玩家', `palm=${f3(L.palm)}`);
  ok(L.wrist[2] - F.root[2] >= 0.03, '满拉：左手腕在握把射手侧（从后往前握住），不是从靶侧顶回来',
    `wrist.z=${L.wrist[2]} root.z=${F.root[2]} Δ=${(L.wrist[2] - F.root[2]).toFixed(3)}`);
  ok(Math.abs(L.yaw + 0.90) < 1e-6 && Math.abs(L.anchor[1] + 0.078) < 1e-6 && Math.abs(L.drop - 0.15) < 1e-6,
    '左手握姿参数：yaw=-0.90 / anchor y=-0.078 / drop=0.15', `yaw=${L.yaw} anchor=${JSON.stringify(L.anchor)} drop=${L.drop} back=${L.back}`);
  ok(L.stats && L.stats.baked === 4096, '烘焙网格生效（Blender 重烤的 shortbowL 在用，不是运行时求解）',
    JSON.stringify(L.stats));
  // 箭台块：cbox(0.026,0.010,0.044) 中心 y=restY-0.013 → 底面 restY-0.018
  const restBottom = F.rest.y - 0.013 - 0.005;
  ok(L.handTopY <= restBottom + 0.002, '左手掌/指不挡箭台（手最高点低于箭台块底面）',
    `handTopY=${L.handTopY} restBottom=${restBottom.toFixed(3)}（手 y 范围 ${L.handBotY}..${L.handTopY}）`);
  // ---------- 构图回归（T50 结论不变） ----------
  ok(dist(F.handR, F.nock) < 0.06, '满拉：右手整只手挂在弦扣上', `d=${dist(F.handR, F.nock).toFixed(3)}`);
  ok(dist(L.anchorW, F.root) < 0.14, '满拉：左手握在弓把上', `d=${dist(L.anchorW, F.root).toFixed(3)}`);
  ok(L.anchorW[0] < F.handR[0] - 0.05, '满拉：持弓手在画面左侧、拉弦手在右侧', `handL.x=${L.anchorW[0]} handR.x=${F.handR[0]}`);
  ok(F.handR[2] > L.anchorW[2] + 0.10, '满拉：拉弦手比持弓手更靠近玩家', `handR.z=${F.handR[2]} handL.z=${L.anchorW[2]}`);
  ok(dist(L.anchorW, F.handR) > 0.18, '满拉：两手间距拉开', 'd=' + dist(L.anchorW, F.handR).toFixed(3));
  ok(F.handR[1] < -0.02, '满拉：拉弦手在准星下方，不挡准星', `handR.y=${F.handR[1]}`);
  // ---------- file:// 与 http 一致 ----------
  const FB = R.file[0.95], FA = R.file[0], FH = R.file[0.5];
  // 呼吸摆动（weaponanim breath）会让弓整体朝向逐帧微漂 → 腕弯有 ~0.1° 级抖动，阈值留 0.5°
  ok(Math.abs(FB.L.bend - L.bend) < 0.5 && Math.abs(FA.L.bend - LA.bend) < 0.5 && Math.abs(FH.L.bend - LH.bend) < 0.5,
    'file:// 双击与 http：左手腕弯一致（差 <0.5°，仅呼吸摆动）', `u=0 ${FA.L.bend}/${LA.bend} u=0.5 ${FH.L.bend}/${LH.bend} u=0.95 ${FB.L.bend}/${L.bend}`);
  let maxLocal = 0, maxDir = 0, n = 0, nd = 0;
  for (const u of US) {
    const h = R.http[u].L, f = R.file[u].L;
    for (let i = 0; i < 3; i++) { maxLocal = Math.max(maxLocal, Math.abs(h.wristLocal[i] - f.wristLocal[i])); n++; }
    for (const k of ['hAxis', 'palm', 'fore']) for (let i = 0; i < 3; i++) { maxDir = Math.max(maxDir, Math.abs(h[k][i] - f[k][i])); nd++; }
  }
  ok(maxLocal < 1e-4, 'file:// 与 http：左手腕在弓局部系的坐标逐点一致', `比较 ${n} 个坐标，最大差 ${maxLocal.toExponential(2)}`);
  ok(maxDir < 0.02, 'file:// 与 http：左手手轴/掌心方向一致（只差呼吸摆动）', `比较 ${nd} 个分量，最大差 ${maxDir.toExponential(2)}`);
  ok(JSON.stringify(R.http[0.95].hold) === JSON.stringify(R.file[0.95].hold) && JSON.stringify(R.http[0.95].draw.bow) === JSON.stringify(R.file[0.95].draw.bow),
    'file:// 与 http：持弓位姿参数、弦/箭/手状态一致', JSON.stringify(R.file[0.95].hold));

  fs.writeFileSync(path.join(OUT, 'T51_probe.json'), JSON.stringify(R, null, 2));
  console.log('T51 PASS_COUNT:', pass);
})().catch(e => { console.error(String(e && e.message || e)); process.exit(1); });