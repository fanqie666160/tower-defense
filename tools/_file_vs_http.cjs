// _file_vs_http.cjs —— 对比 file:// 双击 与 http://127.0.0.1:8099 两种打开方式下各 GLB 的加载状态
// 用法：node tools/_file_vs_http.cjs
const { launch } = require('./_env.cjs');
const path = require('path'); const url = require('url');
const OUT = path.join(__dirname, '..', '验收输出', 'T48_近战多段打击');
(async () => {
  const W = 1280, H = 720;
  // 注意：不能带 --allow-file-access-from-files —— 用户双击 index.html 的真实环境没有这个放行，file:// 下 fetch/XHR 会被 CORS 拦
  const browser = await launch({ headless: true, args: ['--no-sandbox', '--ignore-gpu-blocklist', '--enable-gpu-rasterization', '--window-position=-32000,-32000'], viewport: { width: W, height: H } });
  const targets = [
    ['file', url.pathToFileURL(path.join(__dirname, '..', 'index.html')).href],
    ['http', 'http://127.0.0.1:8099/index.html']
  ];
  for (const [tag, target] of targets) {
    const page = await browser.newPage({ viewport: { width: W, height: H } });
    const warns = []; page.on('pageerror', e => warns.push('PAGEERROR ' + String(e && e.message || e)));
    page.on('console', m => { const t = m.text(); if (m.type() === 'warning' || m.type() === 'error' || /加载失败|失败|回退|GLB/i.test(t)) warns.push('[' + m.type() + '] ' + t.slice(0, 160)); });
    await page.goto(target, { waitUntil: 'load', timeout: 60000 });
    try { await page.waitForFunction(() => window.Models && Models.handGLBState, { timeout: 30000 }); } catch (e) { console.log(tag, 'Models not ready:', e.message); }
    await page.click('#startBtn').catch(() => {}); await page.waitForTimeout(900);
    await page.keyboard.press('1'); await page.waitForTimeout(700); await page.keyboard.press('1'); await page.waitForTimeout(700);
    await page.evaluate(() => { try { window.__audit.arena(); window.__audit.setWeapon('rifle'); } catch (e) {} });
    await page.waitForTimeout(4000);
    const st = await page.evaluate(() => {
      const M = window.Models;
      const out = {};
      try {
        out.pack = M.glbPackState();
        for (const k of ['staff', 'longsword', 'hand', 'rifle', 'core', 'boss', 'ally', 'scrap', 'airTower', 'drop']) {
          const fn = M[k + 'GLBState'];
          if (fn) out[k] = fn();
        }
        if (M.towerGLBState) out.towers = M.towerGLBState();
      } catch (e) { out.err = String(e); }
      return out;
    });
    console.log('==== ' + tag + ' ====');
    console.log(JSON.stringify(st));
    console.log('WARN/ERR(' + warns.length + '):');
    for (const w of warns.slice(0, 14)) console.log('  ' + w);
    await page.screenshot({ path: path.join(OUT, '_cmp_' + tag + '_rifle.png') });
    await page.evaluate(() => { try { window.__audit.setWeapon('dagger'); window.__audit.swingPose('thrust', 0.55); } catch (e) {} });
    await page.waitForTimeout(300);
    await page.screenshot({ path: path.join(OUT, '_cmp_' + tag + '_dagger.png') });
    await page.close();
  }
  await browser.close();
})().catch(e => { console.error('FAIL', e); process.exit(1); });