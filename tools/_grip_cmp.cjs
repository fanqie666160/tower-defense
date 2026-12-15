// _grip_cmp.cjs —— ?gripbaked=0 运行时求解网格 vs Blender 烘焙网格：逐顶点最近距离（几何差异量）
const { launch } = require('./_env.cjs');
(async () => {
  const W = 1280, H = 800;
  const browser = await launch({ headless: true, args: ['--no-sandbox', '--ignore-gpu-blocklist', '--enable-gpu-rasterization', '--window-position=-32000,-32000'], viewport: { width: W, height: H } });
  const page = await browser.newPage({ viewport: { width: W, height: H } });
  await page.goto('http://127.0.0.1:8099/index.html?gripbaked=0', { waitUntil: 'load', timeout: 60000 });
  await page.waitForFunction(() => window.Models && Models.rifleGLBState && Models.rifleGLBState().ready, { timeout: 45000 });
  await page.click('#startBtn'); await page.waitForTimeout(900); await page.keyboard.press('1'); await page.waitForTimeout(1200);
  const out = await page.evaluate(() => {
    const ids = ['dagger', 'longsword', 'staff', 'chainsaw', 'shortbow'];
    for (const id of ids) { window.__audit.setWeapon('rifle'); window.__audit.setWeapon(id); for (let k = 0; k < 2; k++) window.__audit.arena(); }
    const res = {};
    for (const k of ['staffL', 'staffR', 'daggerL', 'daggerR', 'chainsawL', 'chainsawR', 'longswordL', 'longswordR', 'shortbowL', 'shortbowR']) {
      const g = Models.gripCache.get(k); const b = window.GRIP_BAKED[k];
      if (!g || !b) { res[k] = 'missing'; continue; }
      const A = g.geo.attributes.position.array, B = b.p; const na = A.length / 3, nb = B.length / 3;
      let sum = 0, mx = 0;
      for (let i = 0; i < na; i++) {
        let best = 1e9;
        for (let j = 0; j < nb; j++) {
          const dx = A[i * 3] - B[j * 3], dy = A[i * 3 + 1] - B[j * 3 + 1], dz = A[i * 3 + 2] - B[j * 3 + 2];
          const d = dx * dx + dy * dy + dz * dz; if (d < best) best = d;
        }
        best = Math.sqrt(best); sum += best; if (best > mx) mx = best;
      }
      res[k] = { na, nb, mean: +(sum / na).toFixed(5), max: +mx.toFixed(4) };
    }
    return res;
  });
  for (const k in out) console.log(k, JSON.stringify(out[k]));
  await browser.close();
})().catch(e => { console.error('FAIL', e); process.exit(1); });