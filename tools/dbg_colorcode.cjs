// 给 3 个蒙皮网格上纯色，确认"棕色团块"属于哪个网格
const { launch } = require('./_env.cjs');
(async () => {
  const b = await launch({ headless: true, args: ['--no-sandbox', '--ignore-gpu-blocklist', '--enable-gpu-rasterization', '--window-position=-32000,-32000'], viewport: { width: 1600, height: 1000 } });
  const p = await b.newPage({ viewport: { width: 1600, height: 1000 } });
  await p.goto('http://127.0.0.1:8099/index.html', { waitUntil: 'load', timeout: 60000 });
  await p.waitForFunction(() => window.Models && Models.rifleGLBState && Models.rifleGLBState().ready, { timeout: 45000 });
  await p.click('#startBtn'); await p.waitForTimeout(900); await p.keyboard.press('1'); await p.waitForTimeout(1500);
  await p.evaluate(() => window.__audit.setWeapon('rifle')); await p.waitForTimeout(1000);
  await p.keyboard.press('1'); await p.waitForTimeout(500); await p.keyboard.press('1'); await p.waitForTimeout(900);
  const info = await p.evaluate(() => {
    const cam = window.__TD.camera;
    const wm = cam.children.find(o => o.userData && o.userData.rifleGLB);
    const inst = wm.userData.rifleGLB;
    const out = [];
    inst.traverse(o => {
      if (!o.isMesh) return;
      const n = o.geometry.attributes.position ? o.geometry.attributes.position.count : 0;
      out.push(o.name + ':' + n + (o.isSkinnedMesh ? ':skinned' : ''));
      if (o.isSkinnedMesh) {
        const c = o === null ? null : null;
        if (n > 15000) o.material = new (Object.getPrototypeOf(o.material).constructor)({ color: 0xff0000, emissive: 0x550000 });
        else if (n === 8193) o.material = new (Object.getPrototypeOf(o.material).constructor)({ color: 0x00ff00, emissive: 0x005500 });
        else o.material = new (Object.getPrototypeOf(o.material).constructor)({ color: 0x0000ff, emissive: 0x000055 });
      } else if (o.name === 'rifleSleeveStitch') { o.material = new (Object.getPrototypeOf(o.material).constructor)({ color: 0xffff00, emissive: 0x555500 }); out.push('stitch mesh'); }
    });
    return out;
  });
  console.log(info.join(' | '));
  await p.waitForTimeout(600);
  await p.screenshot({ path: '验收输出/手部建模/_dbg_colorcode.png' });
  await b.close();
})();