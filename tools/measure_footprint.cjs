// measure_footprint.cjs —— 只渲染"武器+手臂"剪影（隐藏场景其余部分、纯黑背景），导出 PNG 供计算屏幕占比
// 用法: node tools/measure_footprint.cjs <outName> ["query=..." e.g. "rp=..&rr=..&rs=.."] [W] [H]
const { launch, outDir } = require('./_env.cjs');
const path = require('path');
const fs = require('fs');

(async () => {
  const outName = process.argv[2] || 'sil';
  const query = process.argv[3] || '';
  const W = parseInt(process.argv[4] || '1600', 10), H = parseInt(process.argv[5] || '1000', 10);
  const browser = await launch({ headless: true, args: ['--no-sandbox', '--ignore-gpu-blocklist', '--enable-gpu-rasterization', '--window-position=-32000,-32000'], viewport: { width: W, height: H } });
  const page = await browser.newPage({ viewport: { width: W, height: H } });
  page.on('pageerror', e => console.log('[err]', String(e && e.message || e)));
  await page.goto('http://127.0.0.1:8099/index.html' + (query ? '?' + query : ''), { waitUntil: 'load', timeout: 60000 });
  await page.waitForFunction(() => window.Models && Models.rifleGLBState && Models.rifleGLBState().ready, { timeout: 45000 });
  await page.click('#startBtn'); await page.waitForTimeout(900); await page.keyboard.press('1'); await page.waitForTimeout(1500);
  await page.evaluate(() => window.__audit && window.__audit.setWeapon('rifle')); await page.waitForTimeout(1000);
  await page.keyboard.press('1'); await page.waitForTimeout(400); await page.keyboard.press('1'); await page.waitForTimeout(900);

  const data = await page.evaluate(() => {
    const TD = window.__TD, T = window.THREE, r = TD.renderer, sc = TD.scene, cam = TD.camera;
    const wm = cam.children.find(o => o.userData && o.userData.rifleGLB);
    if (!wm) return { err: 'no wm' };
    const keep = new Set(); wm.traverse(o => keep.add(o));
    let hid = 0;
    sc.traverse(o => {
      if (keep.has(o)) return;
      if (o.isMesh || o.isSkinnedMesh || o.isPoints || o.isLine || o.isSprite) { if (o.visible) { o.visible = false; hid++; } }
    });
    // 灯保留（给枪打着色），背景压黑、去雾
    const oldBg = sc.background, oldFog = sc.fog;
    sc.background = new T.Color(0x000000); sc.fog = null;
    cam.updateMatrixWorld(true); wm.updateMatrixWorld(true);
    const oldPR = r.getPixelRatio();
    r.setPixelRatio(1); r.setSize(window.innerWidth, window.innerHeight, false);
    r.render(sc, cam);
    const cv = r.domElement;
    const url = cv.toDataURL('image/png');
    const size = { w: cv.width, h: cv.height, hid };
    // 恢复（不在同一帧再跑游戏逻辑，恢复只为稳妥）
    sc.background = oldBg; sc.fog = oldFog; r.setPixelRatio(oldPR);
    return { url, size, aspect: window.innerWidth / window.innerHeight, fov: cam.fov };
  });
  if (data.err) { console.log('FAIL', data.err); process.exit(1); }
  const dir = outDir('占位调研');
  const f = path.join(dir, outName + '.png');
  fs.writeFileSync(f, Buffer.from(data.url.split(',')[1], 'base64'));
  console.log('SIL', JSON.stringify({ file: f, size: data.size, aspect: +data.aspect.toFixed(3), fov: data.fov }));
  await browser.close();
})().catch(e => { console.error('FAIL', e); process.exit(1); });