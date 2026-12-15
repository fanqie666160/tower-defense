// 打印页面里与 RifleGLB 袖筒接缝相关的 console 行（确认 E / axis / rMax / bone 实测值）
const { launch } = require('./_env.cjs');
(async () => {
  const browser = await launch({ headless: true, args: ['--no-sandbox', '--ignore-gpu-blocklist', '--enable-gpu-rasterization', '--window-position=-32000,-32000'], viewport: { width: 1600, height: 1000 } });
  const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
  page.on('console', m => { const t = m.text(); if (/RifleGLB|袖筒|袖口|stitch/i.test(t)) console.log('[console]', t); });
  page.on('pageerror', e => console.log('[err]', String(e && e.message || e)));
  await page.goto('http://127.0.0.1:8099/index.html' + (process.argv[2] || ''), { waitUntil: 'load', timeout: 60000 });
  await page.waitForFunction(() => window.Models && Models.rifleGLBState && Models.rifleGLBState().ready, { timeout: 45000 });
  await page.click('#startBtn'); await page.waitForTimeout(800);
  await page.keyboard.press('1'); await page.waitForTimeout(2500);
  await browser.close();
})().catch(e => { console.error('FAIL', e); process.exit(1); });