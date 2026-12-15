// _charge_shots.cjs —— 短弓/法杖 蓄力姿态（drawPose 冻结在 u）截图，检查拉弦手 / 举杖手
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
  const dir = outDir('握姿优化');
  for (const [id, u] of [['shortbow', 0.65], ['staff', 0.75]]) {
    await page.evaluate((w) => window.__audit.setWeapon(w), id);
    await page.waitForTimeout(700);
    await page.evaluate((uu) => { window.__audit.arena(); window.__audit.drawPose(uu); }, u);
    await page.waitForTimeout(120);
    await page.evaluate(() => { const h = document.getElementById('hud'); if (h) h.style.display = 'none'; });
    await page.waitForTimeout(50);
    await page.screenshot({ path: path.join(dir, id + '_charge.png') });
    console.log('shot', id, u);
  }
  console.log('ERRS', errs.length); await browser.close();
})().catch(e => { console.error('FAIL', e); process.exit(1); });