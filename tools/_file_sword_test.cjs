// _file_sword_test.cjs —— file:// 双击模式实测：glbpack 到货后晶核长剑应走 GLB（而不是回退程序化）
// 用法：node tools/_file_sword_test.cjs [outPng]
// T49 备注：之前这里带了 --allow-file-access-from-files 造成「file:// 已通过」的假阳性；已去掉该参数，
//           现在跑的是真实双击环境。全量对账请用 tools/T49_file_parity.cjs。
const { launch } = require('./_env.cjs');
const path = require('path'); const fs = require('fs'); const url = require('url');
const outPng = process.argv[2] || path.join(__dirname, '..', '验收输出', '握姿优化', 'T47_sword', 'longsword_file_protocol.png');
(async () => {
  const W = 1600, H = 1000;
  const browser = await launch({ headless: true, args: ['--no-sandbox', '--ignore-gpu-blocklist', '--enable-gpu-rasterization', '--window-position=-32000,-32000'], viewport: { width: W, height: H } });
  const page = await browser.newPage({ viewport: { width: W, height: H } });
  const errs = []; page.on('pageerror', e => errs.push(String(e && e.message || e)));
  const logs = []; page.on('console', m => { const t = m.text(); if (/GLBPack|Longsword|StaffGLB/i.test(t)) logs.push(t); });
  const target = url.pathToFileURL(path.join(__dirname, '..', 'index.html')).href;
  await page.goto(target, { waitUntil: 'load', timeout: 60000 });
  await page.waitForFunction(() => window.Models && window.__GLB && Models.longswordGLBState, { timeout: 45000 });
  await page.waitForFunction(() => Models.longswordGLBState().ready || Models.longswordGLBState().failed, { timeout: 45000 });
  const packed = await page.evaluate(() => ({ protocol: location.protocol, hasPack: !!(window.__GLB && window.__GLB.longsword), packKeys: Object.keys(window.__GLB || {}).length }));
  await page.click('#startBtn'); await page.waitForTimeout(900);
  await page.keyboard.press('1'); await page.waitForTimeout(900); await page.keyboard.press('1'); await page.waitForTimeout(900);
  await page.evaluate(() => window.__audit.setWeapon('longsword'));
  await page.waitForTimeout(1400);
  for (let k = 0; k < 3; k++) { await page.evaluate(() => window.__audit.arena()); await page.waitForTimeout(250); }
  await page.evaluate(() => { const h = document.getElementById('hud'); if (h) h.style.display = 'none'; });
  await page.waitForTimeout(300);
  fs.mkdirSync(path.dirname(outPng), { recursive: true });
  await page.screenshot({ path: outPng });
  const st = await page.evaluate(() => JSON.stringify({ ls: Models.longswordGLBState(), weapon: (window.__audit.weaponId ? window.__audit.weaponId() : null) }));
  console.log('PACKED', JSON.stringify(packed));
  console.log('STATE', st);
  console.log('ERRS', errs.length, errs.slice(0, 3).join(' | '));
  console.log('LOGS', logs.join(' || '));
  console.log('PNG', outPng);
  await page.close(); await browser.close();
})().catch(e => { console.error('FAIL', e); process.exit(1); });