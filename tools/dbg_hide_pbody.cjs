// 隐藏 Object_97 里权重属于 PBody_058 的顶点，看棕色团块是不是它
const { launch } = require('./_env.cjs');
(async () => {
  const b = await launch({ headless: true, args: ['--no-sandbox', '--ignore-gpu-blocklist', '--enable-gpu-rasterization', '--window-position=-32000,-32000'], viewport: { width: 1600, height: 1000 } });
  const p = await b.newPage({ viewport: { width: 1600, height: 1000 } });
  await p.goto('http://127.0.0.1:8099/index.html', { waitUntil: 'load', timeout: 60000 });
  await p.waitForFunction(() => window.Models && Models.rifleGLBState && Models.rifleGLBState().ready, { timeout: 45000 });
  await p.click('#startBtn'); await p.waitForTimeout(900); await p.keyboard.press('1'); await p.waitForTimeout(1500);
  await p.evaluate(() => window.__audit.setWeapon('rifle')); await p.waitForTimeout(1000);
  await p.keyboard.press('1'); await p.waitForTimeout(500); await p.keyboard.press('1'); await p.waitForTimeout(900);
  const stat = await p.evaluate(() => {
    const cam = window.__TD.camera;
    const wm = cam.children.find(o => o.userData && o.userData.rifleGLB);
    const inst = wm.userData.rifleGLB;
    let ak = null, arms = null; inst.traverse(o => { if (o.isSkinnedMesh) { const n = o.geometry.attributes.position.count; if (n > 15000) ak = o; if (n === 8193) arms = o; } });
    const g = ak.geometry, si = g.attributes.skinIndex, sw = g.attributes.skinWeight, n = g.attributes.position.count;
    // 统计各骨骼权重顶点数
    const cnt = {};
    for (let i = 0; i < n; i++) { let bw = 0, bi = -1; for (let k = 0; k < 4; k++) { const w = sw.getComponent(i, k); if (w > bw) { bw = w; bi = si.getComponent(i, k); } } const nm = ak.skeleton.bones[bi].name; cnt[nm] = (cnt[nm] || 0) + 1; }
    const top = Object.keys(cnt).sort((a, b) => cnt[b] - cnt[a]).slice(0, 15).map(k => k + ':' + cnt[k]);
    // 把 PBody_058 影响为主的顶点 skinWeight 清零
    let hidden = 0;
    for (let i = 0; i < n; i++) { let bw = 0, bi = -1; for (let k = 0; k < 4; k++) { const w = sw.getComponent(i, k); if (w > bw) { bw = w; bi = si.getComponent(i, k); } } if (ak.skeleton.bones[bi].name === 'PBody_058') { for (let k = 0; k < 4; k++) sw.setComponent(i, k, 0); hidden++; } }
    sw.needsUpdate = true;
    // arms 里有没有 PBody 权重
    const cnt2 = {}; const a = arms.geometry, si2 = a.attributes.skinIndex, sw2 = a.attributes.skinWeight, n2 = a.attributes.position.count;
    for (let i = 0; i < n2; i++) { for (let k = 0; k < 4; k++) { const w = sw2.getComponent(i, k); if (w > 0.3) { const nm = arms.skeleton.bones[si2.getComponent(i, k)].name; if (/PBody|Body/i.test(nm)) cnt2[nm] = (cnt2[nm] || 0) + 1; } } }
    return { top, hidden, armsBodyWeights: cnt2 };
  });
  console.log(JSON.stringify(stat, null, 1));
  await p.waitForTimeout(400);
  await p.screenshot({ path: '验收输出/手部建模/_dbg_hide_pbody.png' });
  await b.close();
})();