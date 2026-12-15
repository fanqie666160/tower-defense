// _grip_ab_shots.cjs —— Blender 烘焙握姿 vs 旧运行时求解：5 武器待机 A/B 截图
const { launch } = require('./_env.cjs');
const path = require('path'); const fs = require('fs');
const suffix = process.argv[2] || 'baked';   // 'baked' | 'old'
const query = suffix === 'old' ? '?gripbaked=0' : '';
(async () => {
  const W = 1600, H = 1000;
  const browser = await launch({ headless: true, args: ['--no-sandbox', '--ignore-gpu-blocklist', '--enable-gpu-rasterization', '--window-position=-32000,-32000'], viewport: { width: W, height: H } });
  const page = await browser.newPage({ viewport: { width: W, height: H } });
  const errs = []; page.on('pageerror', e => errs.push(String(e && e.message || e)));
  await page.goto('http://127.0.0.1:8099/index.html' + query, { waitUntil: 'load', timeout: 60000 });
  await page.waitForFunction(() => window.Models && Models.rifleGLBState && Models.rifleGLBState().ready, { timeout: 45000 });
  await page.click('#startBtn'); await page.waitForTimeout(900); await page.keyboard.press('1'); await page.waitForTimeout(1200);
  await page.keyboard.press('1'); await page.waitForTimeout(900); await page.keyboard.press('1'); await page.waitForTimeout(900);
  const dir = path.join(__dirname, '..', '验收输出', '握姿优化', 'T45_ab'); if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  const ids = ['staff', 'dagger', 'chainsaw', 'longsword', 'shortbow'];
  for (const id of ids) {
    await page.evaluate((w) => window.__audit.setWeapon(w), id);
    await page.waitForTimeout(1200);
    for (let k = 0; k < 3; k++) { await page.evaluate(() => window.__audit.arena()); await page.waitForTimeout(250); }
    await page.evaluate(() => { const h = document.getElementById('hud'); if (h) h.style.display = 'none'; });
    await page.waitForTimeout(300);
    await page.screenshot({ path: path.join(dir, id + '_' + suffix + '.png') });
    console.log('shot', id, suffix);
  }
  console.log('ERRS', errs.length); await browser.close();
})().catch(e => { console.error('FAIL', e); process.exit(1); });