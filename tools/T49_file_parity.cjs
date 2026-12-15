// T49_file_parity.cjs —— 真实 file:// 双击 vs http 网页版：模型/贴图/灯柱 全量一致性复验
// 用法：node tools/T49_file_parity.cjs
// 注意：绝不加 --allow-file-access-from-files（用户双击 index.html 的真实环境没有这个放行）
const { launch } = require('./_env.cjs');
const fs = require('fs'); const path = require('path'); const url = require('url');
const OUT = path.join(__dirname, '..', '验收输出', 'T49_file双击一致');
fs.mkdirSync(OUT, { recursive: true });

const GLB_KEYS = ['staff', 'longsword', 'hand', 'rifle', 'core', 'boss', 'ally', 'scrap', 'airTower', 'drop'];

async function collect(page) {
  return page.evaluate((keys) => {
    const M = window.Models; const out = {};
    try { out.pack = M.glbPackState(); } catch (e) { out.packErr = String(e); }
    for (const k of keys) { const fn = M[k + 'GLBState']; if (fn) out[k] = fn(); }
    try { out.towers = M.towerGLBState(); } catch (e) {}
    try { out.decor = window.Decor && window.Decor.info ? window.Decor.info() : null; } catch (e) { out.decor = 'ERR ' + e; }
    try { out.pbr = window.Pbr && window.Pbr.info ? window.Pbr.info() : null; } catch (e) { out.pbr = 'ERR ' + e; }
    try { out.matup = window.MatUp && window.MatUp.info ? window.MatUp.info() : null; } catch (e) { out.matup = 'ERR ' + e; }
    try { out.texKeys = window.__TEX ? Object.keys(window.__TEX).length : 0; } catch (e) {}
    try { out.hdriB64 = !!window.TD_HDRI_B64; } catch (e) {}
    return out;
  }, GLB_KEYS);
}

function settled(st) {
  if (!st || !st.pack) return false;
  // http 下不走 pack（tried=false），只有 file:// 才要求 settled
  if (st.pack.tried && !st.pack.settled) return false;
  for (const k of GLB_KEYS) { const s = st[k]; if (k === 'hand') continue; if (!s || (!s.ready && !s.failed)) return false; }
  if (!st.towers) return false;
  for (const t in st.towers) { const s = st.towers[t]; if (!s.ready && !s.failed) return false; }
  return true;
}

(async () => {
  const W = 1280, H = 720;
  const browser = await launch({ headless: true, args: ['--no-sandbox', '--ignore-gpu-blocklist', '--enable-gpu-rasterization', '--window-position=-32000,-32000'], viewport: { width: W, height: H } });
  const targets = [
    ['file', url.pathToFileURL(path.join(__dirname, '..', 'index.html')).href],
    ['http', 'http://127.0.0.1:8099/index.html']
  ];
  const report = {};
  for (const [tag, target] of targets) {
    console.log('\n======== ' + tag + ' : ' + target + ' ========');
    const t0 = Date.now();
    const page = await browser.newPage({ viewport: { width: W, height: H } });
    const warns = []; page.on('pageerror', e => warns.push('PAGEERROR ' + String(e && e.message || e)));
    page.on('console', m => { const t = m.text(); if (m.type() === 'warning' || m.type() === 'error') warns.push('[' + m.type() + '] ' + t.slice(0, 200)); });
    await page.goto(target, { waitUntil: 'load', timeout: 120000 });
    try { await page.waitForFunction(() => window.Models && Models.handGLBState && window.__audit, { timeout: 60000 }); } catch (e) { console.log(tag, 'Models not ready:', e.message); }
    await page.click('#startBtn').catch(() => {}); await page.waitForTimeout(900);
    await page.keyboard.press('1'); await page.waitForTimeout(700); await page.keyboard.press('1'); await page.waitForTimeout(700);
    await page.evaluate(() => { try { window.__audit.arena(); window.__audit.setWeapon('rifle'); } catch (e) {} });

    // 等全部 GLB / 贴图 / 灯柱落定（file:// 要注入 46MB glbpack.js，给足 240s）
    let st = null; const deadline = Date.now() + 240000;
    while (Date.now() < deadline) {
      st = await collect(page);
      const tx = st.pbr && (st.pbr.mat.wall || st.pbr.mat.floor);
      const mu = st.matup && st.matup.loaded && st.matup.loaded.length;
      const decorOk = st.decor && st.decor.mode !== 'none';
      if (settled(st) && tx && mu && decorOk) break;
      await page.waitForTimeout(1000);
    }
    st = await collect(page);
    st.elapsedSec = Math.round((Date.now() - t0) / 100) / 10;
    st.warns = warns;
    report[tag] = st;
    console.log('---- ' + tag + ' state (' + st.elapsedSec + 's) ----');
    console.log(JSON.stringify(st, null, 1).slice(0, 6000));
    await page.waitForTimeout(1500);
    await page.screenshot({ path: path.join(OUT, '_' + tag + '_rifle.png') });
    await page.evaluate(() => { try { window.__audit.setWeapon('longsword'); } catch (e) {} });
    await page.waitForTimeout(1200);
    await page.screenshot({ path: path.join(OUT, '_' + tag + '_longsword.png') });
    await page.evaluate(() => { try { window.__audit.setWeapon('dagger'); window.__audit.swingPose('thrust', 0.55); } catch (e) {} });
    await page.waitForTimeout(400);
    await page.screenshot({ path: path.join(OUT, '_' + tag + '_dagger.png') });
    await page.close();
  }
  await browser.close();

  // ===== 对账：file:// 必须与 http 同样全部 ready =====
  const F = report.file, Hh = report.http;
  const rows = [];
  function chk(name, a, b) { const ok = !!a && a === b; rows.push((ok ? 'PASS ' : 'FAIL ') + name + '  file=' + JSON.stringify(a) + ' http=' + JSON.stringify(b)); return ok; }
  let fail = 0;
  for (const k of GLB_KEYS) { if (k === 'hand') continue; const f = F[k] || {}, h = Hh[k] || {}; if (!chk('glb.' + k + '.ready', !!f.ready, !!h.ready)) fail++; if (f.failed) { rows.push('  !! file ' + k + ' failed=true'); } }
  for (const t in (Hh.towers || {})) { const f = (F.towers || {})[t] || {}, h = Hh.towers[t]; if (!chk('tower.' + t + '.ready', !!f.ready, !!h.ready)) fail++; }
  if (!chk('packed(file)', !!F.pack.packed, true)) fail++;
  if (!chk('decor.mode', F.decor && F.decor.mode, Hh.decor && Hh.decor.mode)) fail++;
  if (!chk('pbr.mat.wall', F.pbr && F.pbr.mat.wall, Hh.pbr && Hh.pbr.mat.wall)) fail++;
  if (!chk('pbr.mat.floor', F.pbr && F.pbr.mat.floor, Hh.pbr && Hh.pbr.mat.floor)) fail++;
  if (!chk('pbr.hdri', F.pbr && F.pbr.hdri, Hh.pbr && Hh.pbr.hdri)) fail++;
  if (!chk('matup.loaded', JSON.stringify(F.matup && F.matup.loaded), JSON.stringify(Hh.matup && Hh.matup.loaded))) fail++;
  if (!chk('matup.patched.prop', F.matup && F.matup.patched.prop, Hh.matup && Hh.matup.patched.prop)) fail++;
  if (!chk('matup.patched.decor', F.matup && F.matup.patched.decor, Hh.matup && Hh.matup.patched.decor)) fail++;
  console.log('\n================ 对账 file:// vs http ================');
  rows.forEach(r => console.log(r));
  console.log('FAIL COUNT = ' + fail);
  console.log('file warns(' + F.warns.length + '): ' + F.warns.slice(0, 10).join(' | '));
  fs.writeFileSync(path.join(OUT, 'T49_parity.json'), JSON.stringify({ fail, rows, file: F, http: Hh }, null, 1));
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error('FAIL', e); process.exit(1); });