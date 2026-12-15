// _dump_fingers.cjs —— 打印左手手指/拇指骨骼名（确认 grips 求解器可用的关节）
const { launch } = require('./_env.cjs');
(async () => {
  const browser = await launch({ headless: true, args: ['--no-sandbox', '--ignore-gpu-blocklist', '--enable-gpu-rasterization', '--window-position=-32000,-32000'], viewport: { width: 1280, height: 800 } });
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  await page.goto('http://127.0.0.1:8099/index.html', { waitUntil: 'load', timeout: 60000 });
  await page.waitForFunction(() => window.Models && Models.rifleGLBState && Models.rifleGLBState().ready, { timeout: 45000 });
  await page.click('#startBtn'); await page.waitForTimeout(800); await page.keyboard.press('1'); await page.waitForTimeout(1200);
  const names = await page.evaluate(() => {
    const cam = window.__TD.camera; const wm = cam.children.find(o => o.userData && o.userData.rifleGLB);
    if (!wm) return null; const inst = wm.userData.rifleGLB; let sk = null;
    inst.traverse(o => { if (o.isSkinnedMesh && o.geometry.attributes.position.count === 8193) sk = o; });
    return sk ? sk.skeleton.bones.map(b => b.name) : null;
  });
  console.log((names || []).filter(n => /Bone_[LR]|Hand_|Finger|Thumb/i.test(n)).join(' '));
  await browser.close();
})().catch(e => { console.error('FAIL', e); process.exit(1); });