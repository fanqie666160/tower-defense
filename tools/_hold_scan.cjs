// _hold_scan.cjs <weaponId> <posx|posy|posz|rotx|roty|rotz> <v1,v2,...> —— 运行时改 WEAPON_HOLD 分量并重建成图（构图微调用）
const { launch } = require('./_env.cjs');
const path = require('path'); const fs = require('fs');
(async () => {
  const id = process.argv[2], axis = process.argv[3], list = (process.argv[4] || '').split(',').map(Number);
  const W = 1600, H = 1000;
  const dir = path.join(process.env.TEMP, 'holdscan'); fs.mkdirSync(dir, { recursive: true });
  const browser = await launch({ headless: true, args: ['--no-sandbox', '--ignore-gpu-blocklist', '--enable-gpu-rasterization', '--window-position=-32000,-32000'], viewport: { width: W, height: H } });
  const page = await browser.newPage({ viewport: { width: W, height: H } });
  const errs = []; page.on('pageerror', e => errs.push(String(e && e.message || e)));
  await page.goto('http://127.0.0.1:8099/index.html', { waitUntil: 'load', timeout: 60000 });
  await page.waitForFunction(() => window.Models && Models.rifleGLBState && Models.rifleGLBState().ready, { timeout: 45000 });
  await page.click('#startBtn'); await page.waitForTimeout(900); await page.keyboard.press('1'); await page.waitForTimeout(1200);
  await page.keyboard.press('1'); await page.waitForTimeout(800); await page.keyboard.press('1'); await page.waitForTimeout(800);
  if (process.env.HIDEHUD) await page.evaluate(() => { const h = document.getElementById('hud'); if (h) h.style.display = 'none'; });
  const which = axis.slice(0, 3), idx = { x: 0, y: 1, z: 2 }[axis[3]];
  for (const v of list) {
    await page.evaluate(({ id, which, idx, v }) => {
      const M = window.Models; M.WEAPON_HOLD[id][which][idx] = v;
      window.__audit.setWeapon('rifle'); window.__audit.setWeapon(id);
      for (let k = 0; k < 3; k++) window.__audit.arena();
    }, { id, which, idx, v });
    await page.waitForTimeout(1000);
    for (let k = 0; k < 2; k++) { await page.evaluate(() => window.__audit.arena()); await page.waitForTimeout(200); }
    const fn = path.join(dir, `${id}_${axis}_${String(v).replace('-', 'm').replace('.', 'p')}.png`);
    await page.screenshot({ path: fn });
    console.log('shot', fn);
  }
  console.log('ERRS', errs.length);
  await browser.close();
})().catch(e => { console.error('FAIL', e); process.exit(1); });