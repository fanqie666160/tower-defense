// _grip_stats.cjs —— 打印每手求解方式计数（wrap / ik / fb）与最终 grips / GRIP_POSE
const { launch } = require('./_env.cjs');
(async () => {
  const W = 1280, H = 800;
  const browser = await launch({ headless: true, args: ['--no-sandbox', '--ignore-gpu-blocklist', '--enable-gpu-rasterization', '--window-position=-32000,-32000'], viewport: { width: W, height: H } });
  const page = await browser.newPage({ viewport: { width: W, height: H } });
  const errs = []; page.on('pageerror', e => errs.push(String(e && e.message || e)));
  await page.goto('http://127.0.0.1:8099/index.html', { waitUntil: 'load', timeout: 60000 });
  await page.waitForFunction(() => window.Models && Models.rifleGLBState && Models.rifleGLBState().ready, { timeout: 45000 });
  await page.click('#startBtn'); await page.waitForTimeout(900); await page.keyboard.press('1'); await page.waitForTimeout(1200);
  const out = await page.evaluate(() => {
    const ids = ['dagger', 'longsword', 'staff', 'chainsaw', 'shortbow'];
    const res = {};
    for (const id of ids) {
      window.__audit.setWeapon('rifle'); window.__audit.setWeapon(id);
      for (let k = 0; k < 2; k++) window.__audit.arena();
    }
    res.stats = JSON.parse(JSON.stringify(Models.gripStats || {}));
    res.wstats = JSON.parse(JSON.stringify(Models.gripWeightStats || {}));
    res.grips = JSON.parse(JSON.stringify(Models.grips));
    return res;
  });
  console.log(JSON.stringify(out.stats, null, 0));
  console.log('W', JSON.stringify(out.wstats));
  console.log('ERRS', errs.length);
  await browser.close();
})().catch(e => { console.error('FAIL', e); process.exit(1); });