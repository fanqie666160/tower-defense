// _weapons_gallery.cjs —— 依次切到 6 把武器截待机全图（握姿体检用）
const { launch, outDir } = require('./_env.cjs');
const path = require('path'); const fs = require('fs');
(async () => {
  const W = 1600, H = 1000;
  const browser = await launch({ headless: true, args: ['--no-sandbox', '--ignore-gpu-blocklist', '--enable-gpu-rasterization', '--window-position=-32000,-32000'], viewport: { width: W, height: H } });
  const page = await browser.newPage({ viewport: { width: W, height: H } });
  const errs = []; page.on('pageerror', e => errs.push(String(e && e.message || e)));
  await page.goto('http://127.0.0.1:8099/index.html', { waitUntil: 'load', timeout: 60000 });
  await page.waitForFunction(() => window.Models && Models.rifleGLBState && Models.rifleGLBState().ready, { timeout: 45000 });
  await page.click('#startBtn'); await page.waitForTimeout(900); await page.keyboard.press('1'); await page.waitForTimeout(1200);
  await page.keyboard.press('1'); await page.waitForTimeout(900); await page.keyboard.press('1'); await page.waitForTimeout(900);   // 关掉流派选择弹窗
  const dir = outDir('握姿优化'); if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  const ids = ['rifle', 'staff', 'dagger', 'chainsaw', 'longsword', 'shortbow'];
  for (const id of ids) {
    await page.evaluate((w) => window.__audit.setWeapon(w), id);
    await page.waitForTimeout(1200);
    // 清场停刷怪 + 关升级面板，避免弹窗挡镜
    for (let k = 0; k < 3; k++) { await page.evaluate(() => window.__audit.arena()); await page.waitForTimeout(250); }
    if (process.env.GAL_UID) await page.evaluate(() => { const h = document.getElementById('hud'); if (h) h.style.display = 'none'; });
    await page.waitForTimeout(400);
    const info = await page.evaluate(() => {
      const S = window.__TD.S, wm = window.__TD.camera.children.find(o => o.userData && o.userData.weaponId !== undefined) || null;
      return { weaponId: S.weaponId, hasModel: !!wm };
    });
    await page.screenshot({ path: path.join(dir, id + '_idle.png') });
    console.log(id, JSON.stringify(info));
  }
  console.log('ERRS', errs.length); await browser.close();
})().catch(e => { console.error('FAIL', e); process.exit(1); });