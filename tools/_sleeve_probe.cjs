// _sleeve_probe.cjs —— 探测 D5 姿态下 arms 网格的所有边界开口环（找"左袖断口"是哪一圈）
// 用法: node tools/_sleeve_probe.cjs [query] [W] [H]
const { launch } = require('./_env.cjs');
const fs = require('fs'), path = require('path'), os = require('os');

(async () => {
  const query = process.argv[2] || '';
  const W = parseInt(process.argv[3] || '1600', 10), H = parseInt(process.argv[4] || '1000', 10);
  const browser = await launch({ headless: true, args: ['--no-sandbox', '--ignore-gpu-blocklist', '--enable-gpu-rasterization', '--window-position=-32000,-32000'], viewport: { width: W, height: H } });
  const page = await browser.newPage({ viewport: { width: W, height: H } });
  page.on('pageerror', e => console.log('[err]', String(e && e.message || e)));
  page.on('console', m => { const t = m.text(); if (/RifleGLB|袖口|stitch/i.test(t)) console.log('[page]', t); });
  await page.goto('http://127.0.0.1:8099/index.html' + (query ? '?' + query : ''), { waitUntil: 'load', timeout: 60000 });
  await page.waitForFunction(() => window.Models && Models.rifleGLBState && Models.rifleGLBState().ready, { timeout: 45000 });
  await page.click('#startBtn'); await page.waitForTimeout(900);
  await page.keyboard.press('1'); await page.waitForTimeout(1500);
  await page.evaluate(() => window.__audit && window.__audit.setWeapon('rifle')); await page.waitForTimeout(800);
  await page.keyboard.press('1'); await page.waitForTimeout(400); await page.keyboard.press('1'); await page.waitForTimeout(800);

  const out = await page.evaluate(() => {
    const T = window.THREE, cam = window.__TD.camera;
    const wm = cam.children.find(o => o.userData && o.userData.rifleGLB);
    const inst = wm.userData.rifleGLB;
    wm.updateMatrixWorld(true);
    let arms = null;
    inst.traverse(o => { if (o.isSkinnedMesh && o.geometry.attributes.position.count === 8193) arms = o; });
    if (!arms) return { err: 'no arms' };
    const g = arms.geometry, idx = g.index.array, pos = g.attributes.position;
    const em = new Map();
    for (let i = 0; i < idx.length; i += 3) {
      const tri = [[idx[i], idx[i + 1]], [idx[i + 1], idx[i + 2]], [idx[i + 2], idx[i]]];
      for (let t = 0; t < 3; t++) { const a = tri[t][0], b = tri[t][1]; const k = a < b ? a + '_' + b : b + '_' + a; em.set(k, (em.get(k) || 0) + 1); }
    }
    const adj = {}, par = {};
    em.forEach((c, k) => { if (c !== 1) return; const p = k.split('_'); const a = +p[0], b = +p[1]; (adj[a] = adj[a] || []).push(b); (adj[b] = adj[b] || []).push(a); par[a] = a; par[b] = b; });
    const find = x => { while (par[x] !== x) { par[x] = par[par[x]]; x = par[x]; } return x; };
    Object.keys(adj).forEach(a => (adj[a] || []).forEach(b => { const ra = find(a), rb = find(b); if (ra !== rb) par[ra] = rb; }));
    const loops = {};
    Object.keys(adj).forEach(a => { const r = find(a); (loops[r] = loops[r] || []).push(+a); });
    const skPos = i => { const v = new T.Vector3().fromBufferAttribute(pos, i); arms.applyBoneTransform(i, v); v.applyMatrix4(arms.matrixWorld); return v; };
    const proj = v => { const p = v.clone().project(cam); return [+(50 + p.x * 50).toFixed(2), +(50 - p.y * 50).toFixed(2), +p.z.toFixed(3)]; };
    const invInst = new T.Matrix4().copy(inst.matrixWorld).invert();
    const cw2 = new T.Matrix4().copy(cam.matrixWorld).invert();
    const details = [];
    Object.keys(loops).forEach(r => {
      const ids = loops[r]; if (ids.length < 28) return;
      const ringSet = {}; ids.forEach(i => ringSet[i] = 1);
      const ord = [ids[0]]; let prev = -1, cur = ids[0];
      while (ord.length < ids.length) { const nx = (adj[cur] || []).filter(y => ringSet[y] && y !== prev && ord.indexOf(y) < 0); if (!nx.length) break; prev = cur; cur = nx[0]; ord.push(cur); }
      const Wp3 = ord.map(i => skPos(i));
      const pts = Wp3.map(p => proj(p));
      const nrm = new T.Vector3();
      for (let k = 0; k < Wp3.length; k++) { const a = Wp3[k], b = Wp3[(k + 1) % Wp3.length]; nrm.x += (a.y - b.y) * (a.z + b.z); nrm.y += (a.z - b.z) * (a.x + b.x); nrm.z += (a.x - b.x) * (a.y + b.y); }
      nrm.normalize();
      const nCam = nrm.clone().transformDirection(cw2);
      const Cw3 = new T.Vector3(); Wp3.forEach(p => Cw3.add(p)); Cw3.multiplyScalar(1 / Wp3.length);
      const facesFwd = nCam.z < 0 ? 'into' : 'out'; // into = 法线朝屏幕里（背对观众）；out = 朝观众
      let sx0 = 1e9, sx1 = -1e9, sy0 = 1e9, sy1 = -1e9;
      pts.forEach(s => { sx0 = Math.min(sx0, s[0]); sx1 = Math.max(sx1, s[0]); sy0 = Math.min(sy0, s[1]); sy1 = Math.max(sy1, s[1]); });
      const c = new T.Vector3(); ord.forEach(i => c.add(skPos(i))); c.multiplyScalar(1 / ord.length);
      const cl = c.clone().applyMatrix4(invInst);
      const sc = proj(c);
      // dominant bones on ring
      const sw = g.attributes.skinWeight, si = g.attributes.skinIndex, cnt = {};
      ord.forEach(i => { for (let k = 0; k < 4; k++) { const w = sw.getComponent(i, k); if (w > 0.01) { const nm = arms.skeleton.bones[si.getComponent(i, k)].name; cnt[nm] = (cnt[nm] || 0) + w; } } });
      const top = Object.keys(cnt).sort((a, b) => cnt[b] - cnt[a]).slice(0, 3).map(k => k + ':' + Math.round(cnt[k]));
      details.push({ n: ids.length, ordN: ord.length, cl: cl.toArray().map(x => +x.toFixed(3)), scr: sc.slice(0, 2), bbox: [sx0, sy0, sx1, sy1].map(x => +x.toFixed(1)), bones: top, pts: pts.map(p => [p[0], p[1]]), idx: ord,
        nCam: nCam.toArray().map(x => +x.toFixed(3)), fwd: facesFwd,
        scrNp: proj(Cw3.clone().addScaledVector(nrm, 0.12)).slice(0, 2), scrNm: proj(Cw3.clone().addScaledVector(nrm, -0.12)).slice(0, 2) });
    });
    return { details };
  });
  if (out && out.details) {
    // 按 x 排序输出摘要
    out.details.forEach((d, i) => console.log('#' + i, 'n=' + d.n, 'ord=' + d.ordN, 'cl=' + JSON.stringify(d.cl), 'scr=' + JSON.stringify(d.scr), 'bbox=' + JSON.stringify(d.bbox), 'bones=' + JSON.stringify(d.bones), 'nCam=' + JSON.stringify(d.nCam) + d.fwd, 'pN=' + JSON.stringify(d.scrNp) + ' mN=' + JSON.stringify(d.scrNm)));
    fs.writeFileSync(path.join(os.tmpdir(), 'sleeve_loops.json'), JSON.stringify(out.details));
    await page.screenshot({ path: path.join(os.tmpdir(), 'sleeve_probe_shot.png') });
  }
  await browser.close();
})().catch(e => { console.error('FAIL', e); process.exit(1); });