// _shortbow_clean.cjs —— 短弓干净待机截图（切到短弓→清场→立刻截，避开休整/商人挡住画面）
const { launch, outDir } = require('./_env.cjs');
const path = require('path');
(async () => {
  const W = 1600, H = 1000;
  const browser = await launch({ headless: true, args: ['--no-sandbox', '--ignore-gpu-blocklist', '--enable-gpu-rasterization', '--window-position=-32000,-32000'], viewport: { width: W, height: H } });
  const page = await browser.newPage({ viewport: { width: W, height: H } });
  const errs = []; page.on('pageerror', e => errs.push(String(e && e.message || e)));
  await page.goto('http://127.0.0.1:8099/index.html', { waitUntil: 'load', timeout: 60000 });
  await page.waitForFunction(() => window.Models && Models.rifleGLBState && Models.rifleGLBState().ready, { timeout: 45000 });
  await page.click('#startBtn'); await page.waitForTimeout(900); await page.keyboard.press('1'); await page.waitForTimeout(1200);
  await page.keyboard.press('1'); await page.waitForTimeout(900); await page.keyboard.press('1'); await page.waitForTimeout(900);
  await page.evaluate(() => window.__audit.setWeapon('shortbow'));
  await page.waitForTimeout(900);
  await page.evaluate(() => { window.__audit.arena(); const h = document.getElementById('hud'); if (h) h.style.display = 'none'; });
  await page.waitForTimeout(60);
  const dir = outDir('握姿优化');
  await page.screenshot({ path: path.join(dir, 'shortbow_clean.png') });
  console.log('ERRS', errs.length); await browser.close();
})().catch(e => { console.error('FAIL', e); process.exit(1); });