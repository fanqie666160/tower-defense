// fit_live.cjs —— 一次加载游戏，实时改 rifleGLB 实例位姿，把"模型局部空间里的虚拟眼位(eye→at)"换算成 RIFLE_FIT 并截图
// 用法: node tools/fit_live.cjs <tag> "<ex,ey,ez,ax,ay,az[|rstitch=0]>" ...
const { launch, outDir } = require('./_env.cjs');
const path = require('path');
const { execFileSync } = require('child_process');

(async () => {
  const tag = process.argv[2] || 'live';
  const cands = process.argv.slice(3);
  const W = 1280, H = 800;
  const browser = await launch({ headless: true, args: ['--no-sandbox', '--ignore-gpu-blocklist', '--enable-gpu-rasterization', '--window-position=-32000,-32000'], viewport: { width: W, height: H } });
  const page = await browser.newPage({ viewport: { width: W, height: H } });
  page.on('pageerror', e => console.log('[err]', String(e && e.message || e)));
  await page.goto('http://127.0.0.1:8099/index.html', { waitUntil: 'load', timeout: 60000 });
  await page.waitForFunction(() => window.Models && Models.rifleGLBState && Models.rifleGLBState().ready, { timeout: 45000 });
  await page.waitForSelector('#startBtn', { timeout: 20000 }); await page.click('#startBtn');
  await page.waitForTimeout(900); await page.keyboard.press('1'); await page.waitForTimeout(1500);
  await page.evaluate(() => window.__audit && window.__audit.setWeapon('rifle')); await page.waitForTimeout(1000);
  await page.keyboard.press('1'); await page.waitForTimeout(400); await page.keyboard.press('1'); await page.waitForTimeout(900);

  const setup = await page.evaluate(() => {
    const cam = window.__TD.camera;
    const wm = cam.children.find(o => o.userData && o.userData.rifleGLB);
    window.__wm = wm; window.__inst = wm.userData.rifleGLB;
    const M_out = cam.matrixWorld.clone().invert().multiply(wm.matrixWorld);
    window.__M_out_inv = M_out.clone().invert();
    const st = window.__inst; window.__orig = { p: st.position.toArray(), q: st.quaternion.toArray(), s: st.scale.x };
    return { wmName: wm.name || '(wm)', origPos: window.__orig.p, origS: window.__orig.s };
  });
  console.log('setup', JSON.stringify(setup));

  const dir = outDir('手部建模');
  const files = [];
  for (let i = 0; i < cands.length; i++) {
    const spec = cands[i].split('|')[0].split(',').map(Number);
    const opt = cands[i].includes('rstitch=0') ? 'rstitch0' : '';
    const res = await page.evaluate(({ spec, opt }) => {
      const T = window.THREE, inst = window.__inst, cam = window.__TD.camera;
      const eye = new T.Vector3(spec[0], spec[1], spec[2]), at = new T.Vector3(spec[3], spec[4], spec[5]);
      const f = at.clone().sub(eye).normalize();
      const up0 = new T.Vector3(0, 1, 0);
      const r = new T.Vector3().crossVectors(f, up0).normalize();
      const u = new T.Vector3().crossVectors(r, f).normalize();
      // 相机空间坐标 = ( (p-eye)·r, (p-eye)·u, -(p-eye)·f )
      const Rm = new T.Matrix4().set(r.x, r.y, r.z, 0, u.x, u.y, u.z, 0, -f.x, -f.y, -f.z, 0, 0, 0, 0, 1); // 行 = r,u,-f
      // A = [Rm | -Rm·eye]：p_cam = Rm·(p - eye)
      const A = Rm.clone(); A.setPosition(eye.clone().applyMatrix4(Rm).multiplyScalar(-1));
      // 目标 cam 映射：p_cam = A * p  (s=1)
      const Mfit = window.__M_out_inv.clone().multiply(A);
      const p = new T.Vector3(), q = new T.Quaternion(), sc = new T.Vector3();
      Mfit.decompose(p, q, sc);
      inst.position.copy(p); inst.quaternion.copy(q); inst.scale.copy(sc);
      inst.updateMatrixWorld(true);
      // 找 stitch 管
      let tube = null; inst.traverse(o => { if (o.name === 'rifleSleeveStitch') tube = o; });
      if (tube) tube.visible = !(opt === 'rstitch0');
      // 也顺带把 muzzle 局部点投影出来（muzzle 在 +Z 端）：用几何最高 z 顶点估计
      const eu = new T.Euler().setFromQuaternion(q, 'XYZ');
      return { pos: p.toArray().map(x => +x.toFixed(3)), euler: [eu.x, eu.y, eu.z].map(x => +x.toFixed(3)), scale: +sc.x.toFixed(3) };
    }, { spec, opt });
    await page.waitForTimeout(350);
    const f = path.join(dir, tag + '_' + i + '.png');
    await page.screenshot({ path: f });
    files.push(f);
    console.log('CAND', i, JSON.stringify(opt ? { rstitch0: 1 } : {}), JSON.stringify(res));
  }
  await page.evaluate(() => { const o = window.__orig, inst = window.__inst; inst.position.fromArray(o.p); inst.quaternion.fromArray(o.q); inst.scale.setScalar(o.s); });
  await browser.close();
  const py = `from PIL import Image, ImageDraw\nfiles=${JSON.stringify(files)}\nW,H=640,400\ncols=3\nrows=(len(files)+cols-1)//cols\nsheet=Image.new('RGB',(W*cols,H*rows))\nfor k,f in enumerate(files):\n    im=Image.open(f).resize((W,H),Image.LANCZOS)\n    d=ImageDraw.Draw(im); d.rectangle([0,H-22,90,H],fill=(0,0,0)); d.text((6,H-20),'${tag}_'+str(k),fill=(255,255,0))\n    sheet.paste(im,((k%cols)*W,(k//cols)*H))\nsheet.save(r'${path.join(dir, tag + '_sheet.png')}')\n`;
  try { execFileSync('python', ['-c', py]); console.log('SHEET ok'); } catch (e) { console.log('montage fail', String(e)); }
})().catch(e => { console.error('FAIL', e); process.exit(1); });