// verify_cand.cjs —— 用 URL 里的 ?rp/rr/rs 套候选位姿，验证 Idle/Shot/Reload/切枪 与 FPS
// 用法: node tools/verify_cand.cjs <prefix> "<query string>" [W] [H]
const { launch, outDir } = require('./_env.cjs');
const path = require('path');

(async () => {
  const prefix = process.argv[2] || 'C1';
  const query = process.argv[3] || '';
  const W = parseInt(process.argv[4] || '1600', 10), H = parseInt(process.argv[5] || '1000', 10);
  const browser = await launch({ headless: true, args: ['--no-sandbox', '--ignore-gpu-blocklist', '--enable-gpu-rasterization', '--window-position=-32000,-32000'], viewport: { width: W, height: H } });
  const page = await browser.newPage({ viewport: { width: W, height: H } });
  const errs = [];
  page.on('pageerror', e => { errs.push(String(e && e.message || e)); console.log('[err]', String(e && e.message || e)); });
  await page.goto('http://127.0.0.1:8099/index.html' + (query ? '?' + query : ''), { waitUntil: 'load', timeout: 60000 });
  await page.waitForFunction(() => window.Models && Models.rifleGLBState && Models.rifleGLBState().ready, { timeout: 45000 });
  await page.click('#startBtn'); await page.waitForTimeout(900); await page.keyboard.press('1'); await page.waitForTimeout(1500);
  await page.evaluate(() => window.__audit && window.__audit.setWeapon('rifle')); await page.waitForTimeout(1000);
  await page.keyboard.press('1'); await page.waitForTimeout(400); await page.keyboard.press('1'); await page.waitForTimeout(900);

  const info = await page.evaluate(() => {
    const T = window.THREE, cam = window.__TD.camera;
    const wm = cam.children.find(o => o.userData && o.userData.rifleGLB); const inst = wm.userData.rifleGLB;
    window.__wm = wm; window.__inst = inst;
    const eu = new T.Euler().setFromQuaternion(inst.quaternion, 'XYZ');
    const mz = wm.userData.muzzle; wm.updateMatrixWorld(true);
    const p = new T.Vector3(mz.x, mz.y, mz.z); p.applyMatrix4(wm.matrixWorld); p.project(cam);
    return { inst: { pos: inst.position.toArray().map(x => +x.toFixed(3)), rot: [eu.x, eu.y, eu.z].map(x => +x.toFixed(3)), scale: +inst.scale.x.toFixed(3) }, muzzleNDC: [+p.x.toFixed(3), +p.y.toFixed(3)] };
  });
  console.log('INFO', JSON.stringify(info));

  const dir = outDir('手部建模');
  const snap = async (name) => {
    await page.evaluate(() => { const S = window.__TD && window.__TD.S; if (S && S.phase === 'upgrade') window.__TD.closeUpgrade(); });
    await page.screenshot({ path: path.join(dir, name) });
  };
  await page.waitForTimeout(300);
  await snap(prefix + '_idle.png');

  await page.evaluate(() => { window.__wm.userData.animShot && window.__wm.userData.animShot(); });
  await page.waitForTimeout(70); await snap(prefix + '_shot_a.png');
  await page.waitForTimeout(90); await snap(prefix + '_shot_b.png');
  await page.waitForTimeout(500);

  await page.evaluate(() => { window.__TD.S.player.ammo = 5; });
  await page.keyboard.press('r');
  for (let k = 0; k < 5; k++) { await page.waitForTimeout(230); await snap(prefix + '_reload_' + k + '.png'); }
  await page.waitForTimeout(800);
  await snap(prefix + '_after.png');
  const st1 = await page.evaluate(() => ({ reloading: window.__TD.S.player.reloading, ammo: window.__TD.S.player.ammo }));

  const fps = [];
  for (let i = 0; i < 8; i++) { const v = await page.evaluate(() => { const a = document.getElementById('fpsVal'); return a ? a.textContent : '?'; }); fps.push(v); await page.waitForTimeout(200); }
  console.log('FPS', fps.join(' '));
  console.log('STATE', JSON.stringify(st1), 'ERRS', errs.length);
  await browser.close();
})().catch(e => { console.error('FAIL', e); process.exit(1); });