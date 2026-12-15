// _sword_prev.cjs —— 晶核长剑 glb 游戏内验收截图（GLB 版 vs 程序化版 A/B）
// 用法：node tools/_sword_prev.cjs [outSubDir]
const { launch } = require('./_env.cjs');
const path = require('path'); const fs = require('fs');
const sub = process.argv[2] || 'T47_sword';
(async () => {
  const W = 1600, H = 1000;
  const dir = path.join(__dirname, '..', '验收输出', '握姿优化', sub);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  const browser = await launch({ headless: true, args: ['--no-sandbox', '--ignore-gpu-blocklist', '--enable-gpu-rasterization', '--window-position=-32000,-32000'], viewport: { width: W, height: H } });
  for (const mode of ['glb', 'proc']) {
    const query = mode === 'proc' ? '?longswordglb=0' : '';
    const page = await browser.newPage({ viewport: { width: W, height: H } });
    const errs = []; page.on('pageerror', e => errs.push(String(e && e.message || e)));
    const logs = []; page.on('console', m => { const t = m.text(); if (/Longsword|StaffGLB|RifleGLB/i.test(t)) logs.push(t); });
    await page.goto('http://127.0.0.1:8099/index.html' + query, { waitUntil: 'load', timeout: 60000 });
    await page.waitForFunction(() => window.Models && Models.rifleGLBState && Models.rifleGLBState().ready, { timeout: 45000 });
    if (mode === 'glb') {
      await page.waitForFunction(() => Models.longswordGLBState && (Models.longswordGLBState().ready || Models.longswordGLBState().failed), { timeout: 30000 });
    }
    await page.click('#startBtn'); await page.waitForTimeout(900);
    await page.keyboard.press('1'); await page.waitForTimeout(900); await page.keyboard.press('1'); await page.waitForTimeout(900);
    await page.evaluate(() => window.__audit.setWeapon('longsword'));
    await page.waitForTimeout(1400);
    for (let k = 0; k < 3; k++) { await page.evaluate(() => window.__audit.arena()); await page.waitForTimeout(250); }
    await page.evaluate(() => { const h = document.getElementById('hud'); if (h) h.style.display = 'none'; });
    await page.waitForTimeout(300);
    await page.screenshot({ path: path.join(dir, mode === 'glb' ? 'longsword_glb.png' : 'longsword_proc.png') });
    const st = await page.evaluate(() => JSON.stringify({ ls: (Models.longswordGLBState ? Models.longswordGLBState() : null), weapon: (window.__audit.weaponId ? window.__audit.weaponId() : null) }));
    console.log('MODE', mode, 'STATE', st, 'ERRS', errs.length, errs.slice(0, 3).join(' | '));
    console.log('LOGS', logs.join(' || '));
    await page.close();
  }
  await browser.close();
})().catch(e => { console.error('FAIL', e); process.exit(1); });