// T48_shots.cjs —— 近战多段打击：新动作姿态 + 弧光 取证截图（干净开局场景，1600×1000）
// 用法：node tools/T48_shots.cjs
const { launch } = require('./_env.cjs');
const path = require('path'); const fs = require('fs');
const dir = path.join(__dirname, '..', '验收输出', 'T48_近战多段打击');
fs.mkdirSync(dir, { recursive: true });
const SHOTS = [
  // [文件名, 武器, 挥砍 kind, 进度 u, 弧光 key]
  ['新_长剑_回旋斩_第一圈.png', 'longsword', 'spin', 0.36, 'spin'],
  ['新_长剑_回旋斩_第二圈.png', 'longsword', 'spin', 0.70, 'spin2'],
  ['新_匕首_反手刺.png', 'dagger', 'stabR', 0.50, 'stabR'],
  ['新_匕首_反手刺_蓄势.png', 'dagger', 'stabR', 0.16, null],
  ['新_匕首_虚空突刺.png', 'dagger', 'thrust', 0.55, 'thrust'],
  ['新_匕首_虚空突刺_蓄势.png', 'dagger', 'thrust', 0.18, null],
  ['新_匕首_快刺.png', 'dagger', 'stab', 0.52, 'stab'],
  ['新_匕首_待机.png', 'dagger', 'stab', 1.0, null],
  ['新_链锯_回拉.png', 'chainsaw', 'revR', 0.35, null],
  ['新_链锯_撕裂.png', 'chainsaw', 'rip', 0.30, null],
  ['旧_长剑_下劈.png', 'longsword', 'down', 0.44, 'down'],
  ['旧_匕首_直刺.png', 'dagger', 'stab', 0.50, 'stab']
];
(async () => {
  const W = 1600, H = 1000;
  const browser = await launch({ headless: true, args: ['--no-sandbox', '--ignore-gpu-blocklist', '--enable-gpu-rasterization', '--window-position=-32000,-32000'], viewport: { width: W, height: H } });
  const page = await browser.newPage({ viewport: { width: W, height: H } });
  const errs = []; page.on('pageerror', e => errs.push(String(e && e.message || e)));
  await page.goto('http://127.0.0.1:8099/index.html', { waitUntil: 'load', timeout: 60000 });
  await page.waitForFunction(() => window.Models && Models.rifleGLBState && Models.rifleGLBState().ready, { timeout: 45000 });
  await page.click('#startBtn'); await page.waitForTimeout(900);
  await page.keyboard.press('1'); await page.waitForTimeout(900); await page.keyboard.press('1'); await page.waitForTimeout(900);
  // 干净场地：停刷怪、清怪、关队友 AI、玩家拉满血
  await page.evaluate(() => {
    const a = window.__audit, S = a.raw;
    if (a.aiTune) a.aiTune({ enabled: false });
    a.arena(); S.player.hp = 9999;
    for (const e of S.enemies) { e.dead = true; if (e.mesh) e.mesh.visible = false; if (e.proxy) e.proxy.visible = false; }
  });
  await page.waitForTimeout(600);
  for (const [name, w, k, u, arc] of SHOTS) {
    await page.evaluate(([id, kk, uu, ar]) => {
      const A = window.__audit, S = A.raw;
      S.player.pos.set(0, 1.7, 22); S.player.yaw = 0; S.player.pitch = 0; S.player.fireCd = 0; S.player.dashT = 0; S.player.dashLeft = 0;
      A.setWeapon(id);
      A.slashClear();
      A.swingPose(kk, uu);
      if (ar) A.slashFreeze(ar);
    }, [w, k, u, arc]);
    await page.waitForTimeout(170);
    await page.screenshot({ path: path.join(dir, name) });
  }
  await page.evaluate(() => window.__audit.swingFree());
  console.log('SHOTS', SHOTS.length, 'ERRS', errs.length, errs.slice(0, 3).join(' | '));
  await browser.close();
})().catch(e => { console.error('FAIL', e); process.exit(1); });