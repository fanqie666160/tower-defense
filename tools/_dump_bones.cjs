// _dump_bones.cjs —— 一次性诊断：把双臂骨架关键骨骼、枪身/弹匣网格包围盒换算到"模型局部"坐标打印出来
const { launch } = require('./_env.cjs');
(async () => {
  const browser = await launch({ headless: true, args: ['--no-sandbox', '--ignore-gpu-blocklist', '--enable-gpu-rasterization', '--window-position=-32000,-32000'], viewport: { width: 1280, height: 800 } });
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  await page.goto('http://127.0.0.1:8099/index.html', { waitUntil: 'load', timeout: 60000 });
  await page.waitForFunction(() => window.Models && Models.rifleGLBState && Models.rifleGLBState().ready, { timeout: 45000 });
  await page.click('#startBtn'); await page.waitForTimeout(900); await page.keyboard.press('1'); await page.waitForTimeout(1500);
  await page.evaluate(() => window.__audit && window.__audit.setWeapon('rifle')); await page.waitForTimeout(800);
  const out = await page.evaluate(() => {
    const T = window.THREE, cam = window.__TD.camera;
    const wm = cam.children.find(o => o.userData && o.userData.rifleGLB);
    const inst = wm.userData.rifleGLB;
    inst.updateMatrixWorld(true);
    const res = { meshes: [], bones: [] };
    let arms = null;
    inst.traverse(o => {
      if (o.isMesh && o.geometry) {
        const g = o.geometry;
        res.meshes.push({ name: o.name, verts: g.attributes.position ? g.attributes.position.count : 0, type: o.type });
        if (o.isSkinnedMesh && g.attributes.position && g.attributes.position.count === 8193) arms = o;
      }
    });
    // 枪身/弹匣 顶点的模型局部包围盒（按绑定姿势）
    inst.updateMatrixWorld(true);
    const inv = new T.Matrix4().copy(inst.matrixWorld).invert();
    for (const m of res.meshes) {
      let mesh = null; inst.traverse(o => { if (o.isMesh && o.name === m.name) mesh = o; });
      if (!mesh || mesh.isSkinnedMesh) continue;
      mesh.geometry.computeBoundingBox();
      const bb = mesh.geometry.boundingBox;
      m.bbox = [bb.min.toArray().map(v => +v.toFixed(2)), bb.max.toArray().map(v => +v.toFixed(2))];
    }
    if (arms && arms.skeleton) {
      const v = new T.Vector3();
      for (const b of arms.skeleton.bones) {
        b.getWorldPosition(v);
        const lv = inst.worldToLocal(v.clone());
        res.bones.push({ name: b.name, p: [+lv.x.toFixed(2), +lv.y.toFixed(2), +lv.z.toFixed(2)] });
      }
    }
    return res;
  });
  console.log('MESHES', JSON.stringify(out.meshes));
  // 只打印名字含关键字的（手/臂/腕/肘）或 y 偏低的
  const kw = /hand|wrist|arm|elbow|fore|twist|palm|finger|thumb|index/i;
  for (const b of out.bones) if (kw.test(b.name)) console.log('BONE', b.name, JSON.stringify(b.p));
  console.log('ALLBONES_COUNT', out.bones.length);
  await browser.close();
})().catch(e => { console.error('FAIL', e); process.exit(1); });