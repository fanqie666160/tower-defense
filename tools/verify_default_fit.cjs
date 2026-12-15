// verify_default_fit.cjs —— 不注入任何运行时参数，按"真实默认"（index.html 无 query）验证翻正后的 AK 手臂：
// 读取 models.js 默认 RIFLE_FIT 落地结果 + 枪口 local + 特效 muzzle 向量 + 待机/开火/换弹截图 + 切枪 + FPS 采样
const { launch, outDir } = require('./_env.cjs');
const path = require('path');

(async () => {
  const W = 1600, H = 1000;
  const browser = await launch({ headless: true, args: ['--no-sandbox', '--ignore-gpu-blocklist', '--enable-gpu-rasterization', '--window-position=-32000,-32000'], viewport: { width: W, height: H } });
  const page = await browser.newPage({ viewport: { width: W, height: H } });
  const errs = [];
  page.on('pageerror', e => { errs.push(String(e && e.message || e)); console.log('[err]', String(e && e.message || e)); });
  await page.goto('http://127.0.0.1:8099/index.html', { waitUntil: 'load', timeout: 60000 });
  await page.waitForFunction(() => window.Models && Models.rifleGLBState && Models.rifleGLBState().ready, { timeout: 45000 });
  await page.click('#startBtn'); await page.waitForTimeout(900); await page.keyboard.press('1'); await page.waitForTimeout(1500);
  await page.evaluate(() => window.__audit && window.__audit.setWeapon('rifle')); await page.waitForTimeout(1000);
  await page.keyboard.press('1'); await page.waitForTimeout(400); await page.keyboard.press('1'); await page.waitForTimeout(900);

  const info = await page.evaluate(() => {
    const T = window.THREE, cam = window.__TD.camera;
    const wm = cam.children.find(o => o.userData && o.userData.rifleGLB); const inst = wm.userData.rifleGLB;
    window.__wm = wm; window.__inst = inst; window.__cam = cam;
    const eu = new T.Euler().setFromQuaternion(inst.quaternion, 'XYZ');
    let stitch = null, meshes = [];
    inst.traverse(o => { if (o.isMesh) { meshes.push(o.name + ':' + (o.geometry.attributes.position ? o.geometry.attributes.position.count : 0)); if (/stitch/i.test(o.name)) stitch = o.name; } });
    const mz = wm.userData.muzzle || null;
    const scripts = [...document.querySelectorAll('script[src]')].map(s => s.getAttribute('src')).filter(s => /models\.js/.test(s));
    // 枪口处投影到屏幕：用 weaponModel.userData.muzzle（局部→世界→NDC）
    let mzNdc = null;
    if (mz) { const p = new T.Vector3(mz.x, mz.y, mz.z); wm.updateMatrixWorld(true); p.applyMatrix4(wm.matrixWorld); p.project(cam); mzNdc = [+p.x.toFixed(3), +p.y.toFixed(3)]; }
    return {
      scripts, stitch: stitch || '(none)',
      inst: { pos: inst.position.toArray().map(x => +x.toFixed(3)), rot: [eu.x, eu.y, eu.z].map(x => +x.toFixed(3)), scale: +(inst.scale.x).toFixed(3) },
      muzzleUD: mz ? [mz.x, mz.y, mz.z].map(x => +x.toFixed(3)) : null, mzNdc, meshes,
      cur: window.__TD && window.__TD.S && (window.__TD.S.weapon || window.__TD.S.player.weapon || null)
    };
  });
  console.log('INFO', JSON.stringify(info));

  const dir = outDir('手部建模');
  await page.waitForTimeout(400);
  await page.screenshot({ path: path.join(dir, 'D2_idle.png') });

  // 开火（动画 + 枪口点位置）
  await page.evaluate(() => { window.__wm.userData.animShot && window.__wm.userData.animShot(); });
  await page.waitForTimeout(70); await page.screenshot({ path: path.join(dir, 'D2_shot_a.png') });
  await page.waitForTimeout(90); await page.screenshot({ path: path.join(dir, 'D2_shot_b.png') });
  await page.waitForTimeout(120); await page.screenshot({ path: path.join(dir, 'D2_shot_c.png') });
  await page.waitForTimeout(500);

  // 换弹
  await page.evaluate(() => { window.__TD.S.player.ammo = 5; });
  await page.keyboard.press('r');
  for (let k = 0; k < 5; k++) { await page.waitForTimeout(230); await page.screenshot({ path: path.join(dir, 'D2_reload_' + k + '.png') }); }
  await page.waitForTimeout(800);
  await page.screenshot({ path: path.join(dir, 'D2_after.png') });
  const st1 = await page.evaluate(() => ({ reloading: window.__TD.S.player.reloading, ammo: window.__TD.S.player.ammo }));

  // 切到法杖再切回步枪（验证切枪后姿态仍正确）
  await page.evaluate(() => window.__audit && window.__audit.setWeapon('staff')); await page.waitForTimeout(700);
  await page.screenshot({ path: path.join(dir, 'D2_staff.png') });
  await page.evaluate(() => window.__audit && window.__audit.setWeapon('rifle')); await page.waitForTimeout(900);
  await page.screenshot({ path: path.join(dir, 'D2_back2rifle.png') });
  const back = await page.evaluate(() => {
    const cam = window.__TD.camera; const wm = cam.children.find(o => o.userData && o.userData.rifleGLB);
    if (!wm) return null; const inst = wm.userData.rifleGLB; return { pos: inst.position.toArray().map(x => +x.toFixed(3)), scale: +inst.scale.x.toFixed(3) };
  });

  // FPS 采样
  const fps = [];
  for (let i = 0; i < 12; i++) { const v = await page.evaluate(() => { const a = document.getElementById('fpsVal'); return a ? a.textContent : '?'; }); fps.push(v); await page.waitForTimeout(200); }
  console.log('FPS', fps.join(' '));
  console.log('STATE', JSON.stringify(st1), 'BACK', JSON.stringify(back), 'ERRS', errs.length);
  await browser.close();
})().catch(e => { console.error('FAIL', e); process.exit(1); });