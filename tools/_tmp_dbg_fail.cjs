// _tmp_dbg_fail.cjs —— 真实 file://（不带放行参数）下看各 GLB 为什么失败
const { launch } = require('./_env.cjs');
const path = require('path'); const url = require('url');
(async () => {
  const browser = await launch({ headless: true, args: ['--no-sandbox', '--ignore-gpu-blocklist', '--window-position=-32000,-32000'], viewport: { width: 1280, height: 720 } });
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const msgs = [];
  page.on('console', m => msgs.push('[' + m.type() + '] ' + m.text()));
  page.on('pageerror', e => msgs.push('[pageerror] ' + (e && e.stack || e)));
  page.on('requestfailed', r => msgs.push('[reqfail] ' + r.url().slice(0, 200) + ' :: ' + (r.failure() && r.failure().errorText)));
  await page.goto(url.pathToFileURL(path.join(__dirname, '..', 'index.html')).href, { waitUntil: 'load', timeout: 60000 });
  await page.waitForTimeout(9000);
  const st = await page.evaluate(() => ({ pack: Models.glbPackState(), staff: Models.staffGLBState(), ls: Models.longswordGLBState(), ally: Models.allyGLBState(), core: Models.coreGLBState(), towers: Models.towerGLBState() }));
  console.log('STATE', JSON.stringify(st));
  const seen = new Set();
  for (const m of msgs) {
    const k = m.slice(0, 90);
    if (seen.has(k)) continue; seen.add(k);
    if (/GLB|失败|回退|hand|Hand|Error|error|reqfail|image|blob/i.test(m)) console.log(m.slice(0, 420));
  }
  await browser.close();
})().catch(e => { console.error('FAIL', e); process.exit(1); });