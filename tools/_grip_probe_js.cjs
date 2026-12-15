// _grip_probe_js.cjs —— 打印 JS 端 rifleGripSource 的 joints / 手局部坐标（和 Blender 对账用）
const { launch } = require('./_env.cjs');
(async () => {
  const W = 1280, H = 800;
  const browser = await launch({ headless: true, args: ['--no-sandbox', '--ignore-gpu-blocklist', '--enable-gpu-rasterization', '--window-position=-32000,-32000'], viewport: { width: W, height: H } });
  const page = await browser.newPage({ viewport: { width: W, height: H } });
  await page.goto('http://127.0.0.1:8099/index.html', { waitUntil: 'load', timeout: 60000 });
  await page.waitForFunction(() => window.Models && Models.rifleGLBState && Models.rifleGLBState().ready, { timeout: 45000 });
  await page.click('#startBtn'); await page.waitForTimeout(900);
  const out = await page.evaluate(() => {
    const src = Models.rifleGripSource();
    if (!src) return { err: 'no src' };
    const names = src.names, joints = src.joints;
    const find = p => joints[names.findIndex(n => n.startsWith(p))];
    const r4 = a => a.map(v => +v.toFixed(4));
    const res = {};
    for (const side of ['L', 'R']) {
      const Wp = find('Hand_' + side + '_');
      const f = n => find('Bone_' + side + String(n).padStart(3, '0') + '_');
      const y = f(5).clone().sub(f(17)).normalize();
      const x = y.clone().cross(Wp.clone().sub(f(9))).normalize();
      const z = x.clone().cross(y);
      const loc = p => { const d = p.clone().sub(Wp); return [d.dot(x), d.dot(y), d.dot(z)]; };
      const sideR = { W: r4(Wp.toArray()), x: r4(x.toArray()), y: r4(y.toArray()), z: r4(z.toArray()) };
      for (const n of [4, 5, 6, 7, 9, 13, 17, 18, 19, 20, 21, 22]) sideR['f' + n] = { w: r4(f(n).toArray()), l: r4(loc(f(n))) };
      for (const en of ['007', '011', '015', '019', '022']) {
        const eo = joints[names.findIndex(s => s.includes('Bone_' + side + '.' + en + '_end_'))];
        if (eo) sideR['end' + en] = { w: r4(eo.toArray()), l: r4(loc(eo)) };
      }
      res[side] = sideR;
    }
    res.grips = JSON.parse(JSON.stringify(Models.grips));
    res.hold = JSON.parse(JSON.stringify(Models.WEAPON_HOLD));
    return res;
  });
  console.log(JSON.stringify(out));
  await browser.close();
})().catch(e => { console.error('FAIL', e); process.exit(1); });