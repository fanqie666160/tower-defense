// _bow_diag.cjs —— 短弓姿态诊断截图（idle / 50% / 100%），输出到 %TEMP%
const { launch } = require('./_env.cjs');
const path = require('path'); const fs = require('fs');
const os = require('os');
const outDir = path.join(os.tmpdir(), 'bow_diag'); fs.mkdirSync(outDir, { recursive: true });
(async () => {
  const W = 1600, H = 1000;
  const browser = await launch({ headless: true, args: ['--no-sandbox', '--ignore-gpu-blocklist', '--enable-gpu-rasterization', '--window-position=-32000,-32000'], viewport: { width: W, height: H } });
  const page = await browser.newPage({ viewport: { width: W, height: H } });
  const errs = []; page.on('pageerror', e => errs.push(String(e && e.message || e)));
  await page.goto('http://127.0.0.1:8099/index.html', { waitUntil: 'load', timeout: 60000 });
  await page.waitForFunction(() => window.Models && Models.rifleGLBState && Models.rifleGLBState().ready, { timeout: 60000 });
  await page.click('#startBtn'); await page.waitForTimeout(900);
  await page.keyboard.press('1'); await page.waitForTimeout(900); await page.keyboard.press('1'); await page.waitForTimeout(900);
  await page.evaluate(() => {
    const a = window.__audit, S = a.raw;
    if (a.aiTune) a.aiTune({ enabled: false });
    a.arena(); S.player.hp = 9999;
    for (const e of S.enemies) { e.dead = true; if (e.mesh) e.mesh.visible = false; if (e.proxy) e.proxy.visible = false; }
    S.player.pos.set(0, 1.7, 22); S.player.yaw = 0; S.player.pitch = 0;
    a.setWeapon('shortbow');
  });
  await page.waitForTimeout(800);
  for (const u of [0, 0.45, 0.95]) {
    const st = await page.evaluate((uu) => {
      const a = window.__audit, S = a.raw; S.player.pos.set(0, 1.7, 22); S.player.yaw = 0; S.player.pitch = 0;
      const r = a.drawPose(uu);
      return { r, draw: a.draw(), pos: a.weaponPose ? a.weaponPose() : null };
    }, u);
    await page.waitForTimeout(260);
    await page.screenshot({ path: path.join(outDir, 'bow_u' + String(Math.round(u * 100)).padStart(3, '0') + '.png') });
    console.log('u=' + u, JSON.stringify(st).slice(0, 900));
  }
  console.log('ERRS', errs.length, errs.slice(0, 2).join(' | '));
  await browser.close();
  console.log('OUT', outDir);
})().catch(e => { console.error('FAIL', e); process.exit(1); });