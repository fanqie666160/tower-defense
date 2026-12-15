// fit_pose_batch.cjs —— 一次加载游戏，直接设 rifleGLB 实例 pos/euler/scale（不经 eye/at 换算），批量截图+拼图
// 用法: node tools/fit_pose_batch.cjs <tag> "px,py,pz|rx,ry,rz|s" ...
const { launch, outDir } = require('./_env.cjs');
const path = require('path');
const { execFileSync } = require('child_process');

(async () => {
  const tag = process.argv[2] || 'pb';
  const cands = process.argv.slice(3);
  const W = 1280, H = 800;
  const browser = await launch({ headless: true, args: ['--no-sandbox', '--ignore-gpu-blocklist', '--enable-gpu-rasterization', '--window-position=-32000,-32000'], viewport: { width: W, height: H } });
  const page = await browser.newPage({ viewport: { width: W, height: H } });
  page.on('pageerror', e => console.log('[err]', String(e && e.message || e)));
  await page.goto('http://127.0.0.1:8099/index.html', { waitUntil: 'load', timeout: 60000 });
  await page.waitForFunction(() => window.Models && Models.rifleGLBState && Models.rifleGLBState().ready, { timeout: 45000 });
  await page.click('#startBtn'); await page.waitForTimeout(900); await page.keyboard.press('1'); await page.waitForTimeout(1500);
  await page.evaluate(() => window.__audit && window.__audit.setWeapon('rifle')); await page.waitForTimeout(1000);
  await page.keyboard.press('1'); await page.waitForTimeout(400); await page.keyboard.press('1'); await page.waitForTimeout(900);

  await page.evaluate(() => {
    const cam = window.__TD.camera;
    const wm = cam.children.find(o => o.userData && o.userData.rifleGLB);
    window.__wm = wm; window.__inst = wm.userData.rifleGLB;
  });

  const dir = outDir('手部建模');
  const files = [];
  for (let i = 0; i < cands.length; i++) {
    const parts = cands[i].split('|');
    const p = parts[0].split(',').map(Number), r = parts[1].split(',').map(Number), s = parseFloat(parts[2]);
    const res = await page.evaluate(({ p, r, s }) => {
      const inst = window.__inst;
      inst.position.set(p[0], p[1], p[2]);
      inst.rotation.set(r[0], r[1], r[2]);
      inst.scale.setScalar(s);
      inst.updateMatrixWorld(true);
      // 枪口（wm 局部）投影，用于核对枪口落点
      const wm = window.__wm, cam = window.__TD.camera, T = window.THREE;
      const mz = wm.userData.muzzle; const v = new T.Vector3(mz.x, mz.y, mz.z); wm.updateMatrixWorld(true); v.applyMatrix4(wm.matrixWorld); v.project(cam);
      return { ndc: [+v.x.toFixed(3), +v.y.toFixed(3)] };
    }, { p, r, s });
    await page.evaluate(() => { const S = window.__TD && window.__TD.S; if (S && S.phase === 'upgrade') window.__TD.closeUpgrade(); });
    await page.waitForTimeout(350);
    const f = path.join(dir, tag + '_' + i + '.png');
    await page.screenshot({ path: f });
    files.push(f);
    console.log('CAND', i, JSON.stringify(res));
  }
  await browser.close();
  const py = `from PIL import Image, ImageDraw\nfiles=${JSON.stringify(files)}\nW,H=640,400\ncols=3\nrows=(len(files)+cols-1)//cols\nsheet=Image.new('RGB',(W*cols,H*rows))\nfor k,f in enumerate(files):\n    im=Image.open(f).convert('RGB').resize((W,H),Image.LANCZOS)\n    d=ImageDraw.Draw(im); d.rectangle([0,H-22,90,H],fill=(0,0,0)); d.text((6,H-20),'${tag}_'+str(k),fill=(255,255,0))\n    sheet.paste(im,((k%cols)*W,(k//cols)*H))\nsheet.save(r'${path.join(dir, tag + '_sheet.png')}')\n`;
  try { execFileSync('python', ['-c', py]); console.log('SHEET ok'); } catch (e) { console.log('montage fail', String(e)); }
})().catch(e => { console.error('FAIL', e); process.exit(1); });