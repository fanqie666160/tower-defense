// _grip_thumb_scan.cjs <weaponId> <L|R> "<yaw>:<phi>:<y>,..." —— 运行时改 yaw + 拇指 φ 并重建（调参用）
const { launch } = require('./_env.cjs');
const path = require('path'); const fs = require('fs');
(async () => {
  const id = process.argv[2], side = process.argv[3];
  const specs = (process.argv[4] || '').split(',').map(s => s.split(':').map(Number));
  const W = 1600, H = 1000;
  const dir = path.join(process.env.TEMP, 'thumbs'); fs.mkdirSync(dir, { recursive: true });
  const browser = await launch({ headless: true, args: ['--no-sandbox', '--ignore-gpu-blocklist', '--enable-gpu-rasterization', '--window-position=-32000,-32000'], viewport: { width: W, height: H } });
  const page = await browser.newPage({ viewport: { width: W, height: H } });
  const errs = []; page.on('pageerror', e => errs.push(String(e && e.message || e)));
  await page.goto('http://127.0.0.1:8099/index.html', { waitUntil: 'load', timeout: 60000 });
  await page.waitForFunction(() => window.Models && Models.rifleGLBState && Models.rifleGLBState().ready, { timeout: 45000 });
  await page.click('#startBtn'); await page.waitForTimeout(900); await page.keyboard.press('1'); await page.waitForTimeout(1200);
  await page.keyboard.press('1'); await page.waitForTimeout(800); await page.keyboard.press('1'); await page.waitForTimeout(800);
  await page.evaluate(() => { const h = document.getElementById('hud'); if (h) h.style.display = 'none'; });
  const li = side === 'L' ? 1 : 0;
  for (const [yaw, phi, yy] of specs) {
    await page.evaluate(({ id, li, side, yaw, phi, yy }) => {
      const M = window.Models; M.grips[id][li][1] = yaw;
      const gp = M.GRIP_POSE[id][side]; if (gp && gp.thumb) { gp.thumb[0] = phi; if (yy != null && yy === yy) gp.thumb[1] = yy; }
      M.gripCache.clear(); M.gripStats && (delete M.gripStats[id + side]);
      window.__audit.setWeapon('rifle'); window.__audit.setWeapon(id);
      for (let k = 0; k < 3; k++) window.__audit.arena();
    }, { id, li, side, yaw, phi, yy });
    await page.waitForTimeout(1000);
    for (let k = 0; k < 2; k++) { await page.evaluate(() => window.__audit.arena()); await page.waitForTimeout(200); }
    const fn = path.join(dir, `${id}_${side}_y${String(yaw).replace('.', 'p')}_p${phi}.png`);
    await page.screenshot({ path: fn });
    console.log('shot', fn);
  }
  console.log('ERRS', errs.length);
  await browser.close();
})().catch(e => { console.error('FAIL', e); process.exit(1); });