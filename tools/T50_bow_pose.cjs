// T50 · 短弓持握/拉弓姿态验收（http + 真实 file:// 双跑）
// 断言目标：弦在射手侧、静止为直线、满拉成 V 形朝玩家、箭沿弓身 -Z 指向准星、
//           左手持弓把、右手挂弦扣、左右手不挤在一起、file:// 双击与 http 完全一致。
const { launch, resolveOut } = require('./_env.cjs');
const fs = require('fs'); const path = require('path');
const OUT = resolveOut(process.env.T50_OUT || 'T50_短弓持握重做');
fs.mkdirSync(OUT, { recursive: true });
const URL_HTTP = 'http://127.0.0.1:8099/index.html';
// T50_FILE_INDEX 可把 file:// 那一跑指向「解压后的整合包」里的 index.html（验证别人双击的效果）
const URL_FILE = 'file:///' + path.resolve(process.env.T50_FILE_INDEX || path.join(__dirname, '..', 'index.html')).replace(/\\/g, '/');
const US = [0, 0.5, 0.95];

let pass = 0;
const ok = (c, n, d) => {
  if (!c) throw new Error('FAIL: ' + n + (d ? ' | ' + d : ''));
  pass++; console.log('PASS', pass, n, d ? '| ' + d : '');
};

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
  const res = await page.evaluate(({ uu, views }) => {
    const T = window.THREE, TD = window.__TD, a = window.__audit, S = a.raw;
    S.player.pos.set(0, 1.7, 22); S.player.yaw = 0; S.player.pitch = 0;
    const d = a.drawPose(uu);
    const { renderer, scene, camera } = TD;
    const wm = camera.children.find(c => c && c.userData && c.userData.weaponId);
    if (!wm) return { err: 'no weapon' };
    const B = wm.userData.bow;
    wm.updateMatrixWorld(true);
    const camInv = camera.matrixWorldInverse.clone();
    const cs = v => v.clone().applyMatrix4(camInv).toArray().map(n => +n.toFixed(4));
    const lw = (o, x, y, z) => o.localToWorld(new T.Vector3(x, y, z));
    // 弦扣 = 箭尾（箭的原点在箭尾，箭杆沿 -Z 伸出 B.tail）；箭头在箭杆前端
    const nockL = new T.Vector3(B.arrow.position.x, B.arrow.position.y, B.arrow.position.z + 0.262);
    const headL = new T.Vector3(B.head.position.x, B.head.position.y, B.head.position.z);
    const nockW = wm.localToWorld(nockL.clone()), headW = wm.localToWorld(headL.clone());
    const dir = headW.clone().sub(nockW).normalize().applyMatrix4(new T.Matrix4().extractRotation(camInv));
    const handL = wm.getObjectByName('AK_grip_shortbow_L');
    const tipUw = lw(B.upper, 0, 0.470, 0.175), tipDw = lw(B.lower, 0, -0.470, 0.175);
    // 未受压的弓梢位置 = 弓自身坐标系里的 (0, ±limbY, brace)（不经过弓臂 group 的旋转）
    const tipUrestW = lw(wm, 0, 0.470, 0.175), tipDrestW = lw(wm, 0, -0.470, 0.175);
    const loc = v => wm.worldToLocal(v.clone()).toArray().map(n => +n.toFixed(4));
    const probe = {
      u: uu, draw: a.draw(),
      root: cs(wm.getWorldPosition(new T.Vector3())),
      nock: cs(nockW), head: cs(headW),
      // 弓自身坐标系（未乘持弓缩放）：几何断言用它，画面内位置断言用上面的相机系
      local: {
        nock: [B.arrow.position.x, B.arrow.position.y, B.arrow.position.z + 0.262].map(n => +n.toFixed(4)),
        tipU: loc(tipUw), tipD: loc(tipDw), tipUrest: loc(tipUrestW), tipDrest: loc(tipDrestW),
        head: loc(headW), handR: loc(B.hand.getWorldPosition(new T.Vector3())),
        handL: loc(handL ? handL.getWorldPosition(new T.Vector3()) : wm.getWorldPosition(new T.Vector3()))
      },
      arrowDir: dir.toArray().map(n => +n.toFixed(4)),
      handR: cs(B.hand.getWorldPosition(new T.Vector3())),
      handL: cs(handL ? handL.getWorldPosition(new T.Vector3()) : wm.getWorldPosition(new T.Vector3())),
      tipUp: cs(tipUw), tipDn: cs(tipDw),
      tipUpRest: cs(tipUrestW), tipDnRest: cs(tipDrestW),
      hold: { pos: wm.userData.basePos.slice(), rot: wm.userData.baseRot.slice(), scale: wm.scale.x },
      handVisible: B.hand.visible, arrowVisible: B.arrow.visible
    };
    let out = {};
    if (views) {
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
        const o = k === 'fpR' ? B.hand : (handL || focus);
        cam.position.copy(camera.getWorldPosition(new T.Vector3()));
        cam.up.set(0, 1, 0).transformDirection(m);
        cam.lookAt(o.getWorldPosition(new T.Vector3())); cam.updateMatrixWorld(true);
        renderer.render(scene, cam);
        out[k] = renderer.domElement.toDataURL('image/jpeg', 0.90);
      }
    }
    return { probe, views: out };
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
      R[tag][u] = r.probe;
      await page.waitForTimeout(250);
      const name = 'T50_' + tag + '_u' + String(Math.round(u * 100)).padStart(3, '0') + '_fp.png';
      await page.screenshot({ path: path.join(OUT, name) });
      if (r.views && Object.keys(r.views).length) {
        for (const k of Object.keys(r.views)) {
          fs.writeFileSync(path.join(OUT, 'T50_u095_' + k + '.jpg'), Buffer.from(r.views[k].split(',')[1], 'base64'));
        }
      }
    }
    ok(errs.length === 0, tag + ' 打开无报错', errs.slice(0, 3).join(' | ') || '0 error');
    await page.close();
  }
  await browser.close();

  const A = R.http[0], H = R.http[0.5], F = R.http[0.95];
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  const f3 = v => '[' + v.map(n => n.toFixed(3)).join(',') + ']';

  // ---------- 几何：弦在射手侧、静止直线、满拉 V 形 ----------
  const dA = A.draw.bow, dF = F.draw.bow;
  ok(Math.abs(dA.nockZ - 0.175) < 1e-3, '待机：弦扣在握把射手侧 0.175m（不是远侧）', 'nockZ=' + dA.nockZ);
  ok(dA.upY === dA.dnY && dA.upZ === dA.dnZ && dA.upperX === 0 && dA.lowerX === 0,
    '待机：弦是一条直线（上下对称、无预拉 V 形）', `upY=${dA.upY} dnY=${dA.dnY}`);
  ok(dF.nockZ - dA.nockZ >= 0.15, '满拉：弦扣朝玩家后移 ≥0.15m', `${dA.nockZ} → ${dF.nockZ}`);
  // 真实弓弦不伸长：拉弓是「弦扣离开弓梢连线」+「弓臂外鼓」，弦总长基本不变
  const lineDist = (p, a, b) => {
    const ab = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], ap = [p[0] - a[0], p[1] - a[1], p[2] - a[2]];
    const t = (ap[0] * ab[0] + ap[1] * ab[1] + ap[2] * ab[2]) / (ab[0] * ab[0] + ab[1] * ab[1] + ab[2] * ab[2]);
    return Math.hypot(ap[0] - t * ab[0], ap[1] - t * ab[1], ap[2] - t * ab[2]);
  };
  const depthA = lineDist(A.local.nock, A.local.tipU, A.local.tipD), depthF = lineDist(F.local.nock, F.local.tipU, F.local.tipD);
  ok(depthA < 0.02 && depthF > 0.13, '满拉：弦扣离开弓梢连线 ≥0.13m（真正的拉弓深度），待机≈0',
    `拉弓深度（弓自身尺度）待机 ${depthA.toFixed(3)} → 满拉 ${depthF.toFixed(3)}；画面内 ×${F.hold.scale} = ${(depthF * F.hold.scale).toFixed(3)}m`);
  ok(Math.abs((dF.upY + dF.dnY) - (dA.upY + dA.dnY)) < 0.02,
    '满拉：弦总长基本不变（弦不伸长，只是从直线变成 V 形）',
    `弦总长 ${(dA.upY + dA.dnY).toFixed(3)} → ${(dF.upY + dF.dnY).toFixed(3)}`);
  ok(dF.upperX > 0.05 && dF.lowerX < -0.05,
    '满拉：上下弓臂同时受压外鼓', `upperX=${dF.upperX} lowerX=${dF.lowerX}`);
  ok(F.local.tipU[2] > F.local.tipUrest[2] + 0.03 && F.local.tipD[2] > F.local.tipDrest[2] + 0.03,
    '满拉：两个弓梢都朝玩家方向（+Z）弯', `上梢 z ${F.local.tipUrest[2]} → ${F.local.tipU[2]}，下梢 z ${F.local.tipDrest[2]} → ${F.local.tipD[2]}`);
  ok(Math.abs(dF.nockX + 0.038) < 1e-3 && Math.abs(dF.nockY - 0.030) < 1e-3 && dA.nockX === 0 && dA.nockY === 0,
    '弦扣：待机在弦正中，拉开后滑到箭台一侧（箭贴箭台、不穿握把）', `待机 (${dA.nockX},${dA.nockY}) → 满拉 (${dF.nockX},${dF.nockY})`);
  // ---------- 箭 ----------
  ok(!A.arrowVisible && !A.handVisible, '待机：不显示箭和拉弦手（弦是直的）');
  ok(H.arrowVisible && H.handVisible, '半拉：箭搭上箭台、拉弦手出现');
  // 构图说明：弓在画面左侧、弦手在右侧（FPS 常用构图），箭的 3D 方向因此比视线偏左约 28°，
  // 但箭头就落在准星左下 ~11°/6° 的位置，箭杆在画面里指向准星一侧。这里断言的是"箭头贴近准星、箭朝前"。
  const yawDeg = Math.atan2(F.arrowDir[0], -F.arrowDir[2]) * 180 / Math.PI;
  const pitchDeg = Math.asin(F.arrowDir[1]) * 180 / Math.PI;
  const headAng = Math.acos(-F.head[2] / Math.hypot(F.head[0], F.head[1], F.head[2])) * 180 / Math.PI;
  const headYaw = Math.atan2(F.head[0], -F.head[2]) * 180 / Math.PI;
  const headPitch = Math.atan2(F.head[1], -F.head[2]) * 180 / Math.PI;
  ok(Math.abs(yawDeg) < 35 && pitchDeg > -5 && pitchDeg < 15 && F.arrowDir[2] < -0.85,
    '满拉：箭沿弓身 -Z 朝前射出（不再横指左边）', `箭方向 yaw=${yawDeg.toFixed(1)}° pitch=${pitchDeg.toFixed(1)}° dir=${f3(F.arrowDir)}`);
  ok(headAng < 15, '满拉：箭头落在准星附近（玩家看到箭就指着准星一侧）',
    `箭头离准星 ${headAng.toFixed(1)}°（左 ${headYaw.toFixed(1)}° / 下 ${(-headPitch).toFixed(1)}°）`);
  // ---------- 双手 ----------
  ok(dist(F.handR, F.nock) < 0.06, '满拉：右手整只手挂在弦扣上', `handR=${f3(F.handR)} nock=${f3(F.nock)} d=${dist(F.handR, F.nock).toFixed(3)}`);
  ok(dist(F.handL, F.root) < 0.14, '满拉：左手握在弓把上', `handL=${f3(F.handL)} root=${f3(F.root)} d=${dist(F.handL, F.root).toFixed(3)}`);
  ok(F.handL[0] < F.handR[0] - 0.05, '满拉：持弓手在画面左侧、拉弦手在右侧（不再是两手挤在弓把）',
    `handL.x=${F.handL[0]} handR.x=${F.handR[0]}`);
  ok(F.handR[2] > F.handL[2] + 0.10, '满拉：拉弦手比持弓手更靠近玩家（真的把弦拉回来了）',
    `handR.z=${F.handR[2]} handL.z=${F.handL[2]}`);
  ok(dist(F.handL, F.handR) > 0.18, '满拉：两手间距拉开（左手伸直持弓）', 'd=' + dist(F.handL, F.handR).toFixed(3));
  ok(F.handR[1] < -0.02, '满拉：拉弦手在准星下方，不挡准星', 'handR.y=' + F.handR[1]);
  // ---------- file:// 与 http 一致 ----------
  // 武器整体带呼吸摆动（weaponanim.js 的 breath：位置/俯仰随时间正弦漂移），两次打开的采样时刻不同，
  // 绝对坐标会差 1cm 左右；所以一致性要比「弓自身坐标 + 相对弓把的偏移」这些与摆动无关的量。
  let maxLocal = 0, maxAbs = 0, n = 0, nl = 0;
  for (const u of US) {
    const h = R.http[u], f = R.file[u];
    for (const k of ['nock', 'tipU', 'tipD', 'tipUrest', 'tipDrest', 'head', 'handR', 'handL']) {
      for (let i = 0; i < 3; i++) { maxLocal = Math.max(maxLocal, Math.abs(h.local[k][i] - f.local[k][i])); nl++; }
    }
    for (const k of ['root', 'nock', 'head', 'handR', 'handL', 'tipUp', 'tipDn']) {
      for (let i = 0; i < 3; i++) { maxAbs = Math.max(maxAbs, Math.abs(h[k][i] - f[k][i])); n++; }
    }
  }
  ok(maxLocal < 1e-4, 'file:// 双击与 http：弓自身坐标（弦扣/弓梢/箭头/双手）逐点一致', `比较 ${nl} 个坐标，最大差 ${maxLocal.toExponential(2)}`);
  ok(maxAbs < 0.03, 'file:// 双击与 http：画面内绝对位置只差呼吸摆动量（<3cm）', `比较 ${n} 个坐标，最大差 ${(maxAbs * 100).toFixed(1)}cm`);
  ok(JSON.stringify(R.http[0.95].draw.bow) === JSON.stringify(R.file[0.95].draw.bow),
    'file:// 与 http 的弦/箭/手状态一致', JSON.stringify(R.file[0.95].draw.bow));
  ok(JSON.stringify(R.http[0.95].hold) === JSON.stringify(R.file[0.95].hold),
    'file:// 与 http 的持弓位姿参数一致', JSON.stringify(R.file[0.95].hold));

  fs.writeFileSync(path.join(OUT, 'T50_probe.json'), JSON.stringify(R, null, 2));
  console.log('T50 PASS_COUNT:', pass);
})().catch(e => { console.error(String(e && e.message || e)); process.exit(1); });
