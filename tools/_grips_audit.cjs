// _grips_audit.cjs —— 量 6 把武器待机时：武器主体屏幕 bbox、左右手腕骨屏幕位置、手网格屏幕 bbox（%）
const { launch } = require('./_env.cjs');
(async () => {
  const W = 1600, H = 1000;
  const browser = await launch({ headless: true, args: ['--no-sandbox', '--ignore-gpu-blocklist', '--enable-gpu-rasterization', '--window-position=-32000,-32000'], viewport: { width: W, height: H } });
  const page = await browser.newPage({ viewport: { width: W, height: H } });
  const errs = []; page.on('pageerror', e => errs.push(String(e && e.message || e)));
  await page.goto('http://127.0.0.1:8099/index.html', { waitUntil: 'load', timeout: 60000 });
  await page.waitForFunction(() => window.Models && Models.rifleGLBState && Models.rifleGLBState().ready, { timeout: 45000 });
  await page.click('#startBtn'); await page.waitForTimeout(900); await page.keyboard.press('1'); await page.waitForTimeout(1200);
  await page.keyboard.press('1'); await page.waitForTimeout(900); await page.keyboard.press('1'); await page.waitForTimeout(900);
  for (const id of ['rifle', 'staff', 'dagger', 'chainsaw', 'longsword', 'shortbow']) {
    await page.evaluate((w) => window.__audit.setWeapon(w), id);
    await page.waitForTimeout(900);
    await page.evaluate(() => window.__audit.arena());
    await page.waitForTimeout(150);
    const r = await page.evaluate((pid) => {
      const T = window.THREE, cam = window.__TD.camera;
      const wm = cam.children.find(o => o.userData && o.userData.weaponId === pid);
      if (!wm) return { err: 'no wm' };
      cam.updateMatrixWorld(true); wm.updateMatrixWorld(true);
      const proj = v => { const p = v.clone().project(cam); return [50 + p.x * 50, 50 - p.y * 50, p.z]; };
      const bb = { x0: 1e9, y0: 1e9, x1: -1e9, y1: -1e9 };
      const add = (v) => { const s = proj(v); if (s[2] > 1 || s[2] < -1) return; bb.x0 = Math.min(bb.x0, s[0]); bb.x1 = Math.max(bb.x1, s[0]); bb.y0 = Math.min(bb.y0, s[1]); bb.y1 = Math.max(bb.y1, s[1]); };
      // part bbox（几何顶点，含 matrixWorld 变换）
      const part = wm.userData.part;
      if (part) part.traverse(o => {
        if (!o.isMesh || !o.geometry || !o.geometry.attributes.position) return;
        const p = o.geometry.attributes.position, v = new T.Vector3();
        for (let i = 0; i < p.count; i += 3) { v.fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld); add(v); }
      });
      // hands
      const hands = {};
      wm.traverse(o => {
        if (!o.name || !/^AK_grip_/.test(o.name)) return;
        const side = /_L$/.test(o.name) ? 'L' : 'R';
        const bones = o.skeleton ? o.skeleton.bones : [];
        const hb = { x0: 1e9, y0: 1e9, x1: -1e9, y1: -1e9 };
        const hv = new T.Vector3();
        if (o.geometry && o.geometry.attributes.position) {
          const p = o.geometry.attributes.position;
          for (let i = 0; i < p.count; i += 4) { hv.fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld); const s = proj(hv); if (s[2] > 1 || s[2] < -1) continue; hb.x0 = Math.min(hb.x0, s[0]); hb.x1 = Math.max(hb.x1, s[0]); hb.y0 = Math.min(hb.y0, s[1]); hb.y1 = Math.max(hb.y1, s[1]); } }
        const bw = bones.map(b => { const v = new T.Vector3().setFromMatrixPosition(b.matrixWorld); const s = proj(v); return [+s[0].toFixed(1), +s[1].toFixed(1)]; });
        hands[side] = { bbox: [hb.x0, hb.y0, hb.x1, hb.y1].map(x => +x.toFixed(1)), bones: bw, vis: o.visible };
      });
      const f2 = (a) => a.map(x => +x.toFixed(1));
      let bowHand = null;
      if (wm.userData.bow) bowHand = { pos: wm.userData.bow.hand.position.toArray().map(x => +x.toFixed(3)), vis: wm.userData.bow.hand.visible };
      return { part: f2([bb.x0, bb.y0, bb.x1, bb.y1]), hands, bowHand };
    }, id);
    console.log(id, JSON.stringify(r));
  }
  console.log('ERRS', errs.length); await browser.close();
})().catch(e => { console.error('FAIL', e); process.exit(1); });