// _t3_inspect_check.cjs —— 袖筒接缝后检查检视(T)动画几个关键帧是否穿帮（不覆盖旧产物，输出到 验收输出\手部建模\T3_inspect_*.png）
const { launch, outDir } = require('./_env.cjs');
const path = require('path');
(async () => {
  const W = 1600, H = 1000;
  const browser = await launch({ headless: true, args: ['--no-sandbox', '--ignore-gpu-blocklist', '--enable-gpu-rasterization', '--window-position=-32000,-32000'], viewport: { width: W, height: H } });
  const page = await browser.newPage({ viewport: { width: W, height: H } });
  const errs = []; page.on('pageerror', e => errs.push(String(e && e.message || e)));
  await page.goto('http://127.0.0.1:8099/index.html', { waitUntil: 'load', timeout: 60000 });
  await page.waitForFunction(() => window.Models && Models.rifleGLBState && Models.rifleGLBState().ready, { timeout: 45000 });
  await page.click('#startBtn'); await page.waitForTimeout(900); await page.keyboard.press('1'); await page.waitForTimeout(1500);
  await page.evaluate(() => window.__audit && window.__audit.setWeapon('rifle')); await page.waitForTimeout(900);
  const hideHud = () => page.evaluate(() => { const h = document.getElementById('hud'); if (h) h.style.display = 'none'; const f = document.getElementById('impactFlash'); if (f) f.style.display = 'none'; });
  const arena = () => page.evaluate(() => { try { window.__audit.arena(); } catch (e) {} });
  await hideHud();
  const dir = outDir('手部建模');
  await page.keyboard.press('t'); await page.waitForTimeout(30);
  const us = [0.12, 0.30, 0.42, 0.55, 0.78, 0.95];
  for (const u of us) {
    await arena();
    await page.evaluate((uu) => { const S = window.__TD.S; S.animFreeze = false; S.player.inspectT = 2.8 * (1 - uu) + 0.04; }, u);
    await page.waitForTimeout(90);
    await page.evaluate(() => { window.__TD.S.animFreeze = true; });
    await page.waitForTimeout(40);
    await page.screenshot({ path: path.join(dir, 'T3_inspect_u' + String(Math.round(u * 100)).padStart(3, '0') + '.png') });
  }
  console.log('SAVED T3_inspect_* ERRS', errs.length);
  await browser.close();
})().catch(e => { console.error('FAIL', e); process.exit(1); });