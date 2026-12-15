// _grip_baked_check.cjs —— 检查 Blender 烘焙握姿（GRIP_BAKED）在游戏里是否生效 & 无报错
const { launch } = require('./_env.cjs');
(async () => {
  const W = 1280, H = 800;
  const browser = await launch({ headless: true, args: ['--no-sandbox', '--ignore-gpu-blocklist', '--enable-gpu-rasterization', '--window-position=-32000,-32000'], viewport: { width: W, height: H } });
  const page = await browser.newPage({ viewport: { width: W, height: H } });
  const errs = []; page.on('pageerror', e => errs.push(String(e && e.message || e)));
  const url = 'http://127.0.0.1:8099/index.html' + (process.argv[2] || '');
  await page.goto(url, { waitUntil: 'load', timeout: 60000 });
  await page.waitForFunction(() => window.Models && Models.rifleGLBState && Models.rifleGLBState().ready, { timeout: 45000 });
  await page.click('#startBtn'); await page.waitForTimeout(900); await page.keyboard.press('1'); await page.waitForTimeout(1200);
  const out = await page.evaluate(() => {
    const ids = ['dagger', 'longsword', 'staff', 'chainsaw', 'shortbow'];
    for (const id of ids) { window.__audit.setWeapon('rifle'); window.__audit.setWeapon(id); for (let k = 0; k < 2; k++) window.__audit.arena(); }
    const st = JSON.parse(JSON.stringify(Models.gripStats || {}));
    const cnt = {}; for (const k in Models.gripCache) { const g = Models.gripCache[k]; if (g && g.geo) cnt[k] = g.geo.attributes.position.count; }
    return { hasBaked: !!window.GRIP_BAKED, keys: window.GRIP_BAKED ? Object.keys(window.GRIP_BAKED) : [], st, cnt };
  });
  console.log('hasBaked', out.hasBaked, 'keys', out.keys.join(','));
  console.log('gripStats', JSON.stringify(out.st));
  console.log('geoCounts', JSON.stringify(out.cnt));
  console.log('ERRS', errs.length, errs.slice(0, 5).join(' | '));
  await browser.close();
})().catch(e => { console.error('FAIL', e); process.exit(1); });