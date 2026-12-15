// T49_release_smoke.cjs —— 对「解压后的整合包」做真实 file:// 冒烟：全部模型/贴图/灯柱都要 ready
// 用法：node tools/T49_release_smoke.cjs <解压目录>/index.html
const { launch } = require('./_env.cjs');
const path = require('path'); const url = require('url');
const target = process.argv[2];
if (!target) { console.error('usage: node tools/T49_release_smoke.cjs <path-to-index.html>'); process.exit(1); }
const GLB_KEYS = ['staff', 'longsword', 'rifle', 'core', 'boss', 'ally', 'scrap', 'airTower', 'drop'];
(async () => {
  const browser = await launch({ headless: true, args: ['--no-sandbox', '--ignore-gpu-blocklist', '--enable-gpu-rasterization', '--window-position=-32000,-32000'], viewport: { width: 1280, height: 720 } });
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const warns = []; page.on('pageerror', e => warns.push('PAGEERROR ' + String(e && e.message || e)));
  page.on('console', m => { if (m.type() === 'warning' || m.type() === 'error') warns.push('[' + m.type() + '] ' + m.text().slice(0, 160)); });
  const t0 = Date.now();
  await page.goto(url.pathToFileURL(path.resolve(target)).href, { waitUntil: 'load', timeout: 120000 });
  await page.waitForFunction(() => window.Models && Models.handGLBState && window.__audit, { timeout: 60000 });
  await page.click('#startBtn').catch(() => {}); await page.waitForTimeout(900);
  await page.keyboard.press('1'); await page.waitForTimeout(700); await page.keyboard.press('1'); await page.waitForTimeout(700);
  await page.evaluate(() => { try { window.__audit.arena(); window.__audit.setWeapon('rifle'); } catch (e) {} });
  const grab = () => page.evaluate((keys) => {
    const M = window.Models, o = {};
    for (const k of keys) { const fn = M[k + 'GLBState']; if (fn) o[k] = fn(); }
    o.towers = M.towerGLBState(); o.pack = M.glbPackState();
    o.decor = window.Decor && Decor.info ? Decor.info() : null;
    o.pbr = window.Pbr && Pbr.info ? Pbr.info() : null;
    o.matup = window.MatUp && MatUp.info ? MatUp.info() : null;
    return o;
  }, GLB_KEYS);
  let st = null; const deadline = Date.now() + 240000;
  while (Date.now() < deadline) {
    st = await grab();
    const allGlb = GLB_KEYS.every(k => st[k] && (st[k].ready || st[k].failed)) && Object.values(st.towers || {}).every(t => t.ready || t.failed);
    const ok = st.pack.settled && allGlb && st.pbr && st.pbr.mat && st.pbr.mat.wall && st.pbr.hdri && st.matup && st.matup.loaded && st.matup.loaded.length === 6 && st.decor && st.decor.mode !== 'none';
    if (ok) break;
    await page.waitForTimeout(1000);
  }
  const secs = Math.round((Date.now() - t0) / 100) / 10;
  await page.waitForTimeout(1200);
  const shot = path.join(process.env.TEMP || '.', 't49_release_smoke.png');
  await page.screenshot({ path: shot });
  await browser.close();
  const bad = [];
  for (const k of GLB_KEYS) if (!(st[k] && st[k].ready)) bad.push('glb.' + k + ' ready=' + (st[k] && st[k].ready) + ' failed=' + (st[k] && st[k].failed));
  for (const t in st.towers) if (!st.towers[t].ready) bad.push('tower.' + t + ' not ready');
  if (!st.pack.settled || !st.pack.packed) bad.push('pack not settled/packed');
  if (!(st.decor && st.decor.mode === 'glb')) bad.push('decor mode=' + (st.decor && st.decor.mode));
  if (!(st.pbr && st.pbr.mat.wall && st.pbr.mat.floor && st.pbr.hdri)) bad.push('pbr incomplete');
  if (!(st.matup && st.matup.loaded && st.matup.loaded.length === 6)) bad.push('matup loaded=' + (st.matup && st.matup.loaded));
  console.log('elapsed ' + secs + 's  keys=' + (st.pack.keys || []).length + '  decor=' + JSON.stringify(st.decor) + '  matup=' + JSON.stringify(st.matup && st.matup.patched) + '  pbr.mat=' + JSON.stringify(st.pbr && st.pbr.mat));
  console.log('warns(' + warns.length + '): ' + warns.slice(0, 6).join(' | '));
  if (bad.length) { console.log('SMOKE FAIL:\n  ' + bad.join('\n  ')); process.exit(1); }
  console.log('SMOKE PASS  screenshot=' + shot);
})().catch(e => { console.error('FAIL', e); process.exit(1); });