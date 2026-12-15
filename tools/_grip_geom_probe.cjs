// _grip_geom_probe.cjs —— 在浏览器里造一份 makeWeapon(id)，把武器件与手部网格在 weapon 局部空间的包围盒打出来，
// 用于核对「手 anchor 到底落在哪个几何件上」。不依赖正在跑的游戏状态。
const { launch } = require('./_env.cjs');
(async () => {
  const browser = await launch({ headless: true, args: ['--no-sandbox', '--ignore-gpu-blocklist', '--enable-gpu-rasterization', '--window-position=-32000,-32000'] });
  const page = await browser.newPage({ viewport: { width: 800, height: 500 } });
  page.on('pageerror', e => console.log('PAGEERR', e.message));
  await page.goto('http://127.0.0.1:8099/index.html', { waitUntil: 'load', timeout: 60000 });
  await page.waitForFunction(() => window.Models && Models.rifleGLBState && Models.rifleGLBState().ready, { timeout: 45000 });
  const out = await page.evaluate(() => {
    const T = window.THREE;
    const res = {};
    const ids = ['staff', 'dagger', 'chainsaw', 'longsword', 'shortbow'];
    const GRIPS = {
      dagger: { R: [0, 0, .066], L: [-.52, -.104, -.125] },
      longsword: { R: [0, 0, .064], L: [0, 0, .182] },
      staff: { R: [.005, .014, .026], L: [-.004, .016, -.245] },
      chainsaw: { R: [0, -.091, .097], L: [0, .151, -.078] },
      shortbow: { R: [-.014, .019, -.03], L: [0, -.048, -.275] }
    };
    const r4 = v => +v.toFixed(3);
    for (const id of ids) {
      const root = Models.makeWeapon(id);
      root.updateMatrixWorld(true);
      const part = root.userData.part || root;
      const boxes = [];
      part.traverse(o => {
        if (!o.isMesh || !o.geometry) return;
        o.geometry.computeBoundingBox();
        const bb = o.geometry.boundingBox.clone().applyMatrix4(o.matrixWorld);
        const sz = bb.getSize(new T.Vector3());
        boxes.push({
          col: (o.userData && o.userData.color != null) ? ('#' + (o.userData.color >>> 0).toString(16).padStart(6, '0')) : null,
          min: [r4(bb.min.x), r4(bb.min.y), r4(bb.min.z)], max: [r4(bb.max.x), r4(bb.max.y), r4(bb.max.z)],
          vol: +(sz.x * sz.y * sz.z).toFixed(5)
        });
      });
      const hands = {};
      root.traverse(o => {
        if (o.name && o.name.startsWith('AK_grip_')) {
          o.geometry.computeBoundingBox();
          const bb = o.geometry.boundingBox.clone().applyMatrix4(o.matrixWorld);
          hands[o.name.slice(-1)] = { min: [r4(bb.min.x), r4(bb.min.y), r4(bb.min.z)], max: [r4(bb.max.x), r4(bb.max.y), r4(bb.max.z)], pos: o.position.toArray().map(r4) };
        }
      });
      // 对每个 anchor：找最近的若干几何件
      const near = {};
      for (const side of ['L', 'R']) {
        const a = new T.Vector3().fromArray(GRIPS[id][side]);
        const list = boxes.map(b => {
          const dx = Math.max(b.min[0] - a.x, 0, a.x - b.max[0]);
          const dy = Math.max(b.min[1] - a.y, 0, a.y - b.max[1]);
          const dz = Math.max(b.min[2] - a.z, 0, a.z - b.max[2]);
          return { col: b.col, d: +Math.hypot(dx, dy, dz).toFixed(3), min: b.min, max: b.max };
        }).sort((p, q) => p.d - q.d).slice(0, 4);
        near[side] = list;
      }
      res[id] = { handCount: boxes.length, hands, near };
    }
    return res;
  });
  console.log(JSON.stringify(out, null, 1));
  await browser.close();
})().catch(e => { console.error('FAIL', e); process.exit(1); });