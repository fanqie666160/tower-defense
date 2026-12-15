// 临时诊断：打印短弓满拉时弓局部系里的弦扣/弓梢坐标
const { launch } = require('./_env.cjs');
(async () => {
  const b = await launch({ headless: true, args: ['--no-sandbox', '--ignore-gpu-blocklist', '--window-position=-32000,-32000'], viewport: { width: 1600, height: 1000 } });
  const page = await b.newPage({ viewport: { width: 1600, height: 1000 } });
  await page.goto('http://127.0.0.1:8099/index.html', { waitUntil: 'load' });
  await page.waitForFunction(() => window.Models && Models.rifleGLBState && Models.rifleGLBState().ready, { timeout: 60000 });
  await page.click('#startBtn'); await page.waitForTimeout(900);
  await page.keyboard.press('1'); await page.waitForTimeout(900); await page.keyboard.press('1'); await page.waitForTimeout(900);
  const r = await page.evaluate(() => {
    const T = window.THREE, TD = window.__TD, a = window.__audit;
    a.setWeapon('shortbow'); a.drawPose(0.95);
    const wm = TD.camera.children.find(c => c && c.userData && c.userData.weaponId);
    const B = wm.userData.bow; wm.updateMatrixWorld(true);
    const loc = v => wm.worldToLocal(v.clone()).toArray().map(n => +n.toFixed(4));
    const tipU = B.upper.localToWorld(new T.Vector3(0, 0.470, 0.175));
    const tipD = B.lower.localToWorld(new T.Vector3(0, -0.470, 0.175));
    return {
      nockLocal: [B.arrow.position.x, B.arrow.position.y, B.arrow.position.z + 0.262].map(n => +n.toFixed(4)),
      handLocal: B.hand.position.toArray().map(n => +n.toFixed(4)),
      tipU: loc(tipU), tipD: loc(tipD),
      upperRotX: +B.upper.rotation.x.toFixed(4), lowerRotX: +B.lower.rotation.x.toFixed(4),
      upperPos: B.upper.position.toArray(), lowerPos: B.lower.position.toArray(),
      sUpMid: B.sUp.position.toArray().map(n => +n.toFixed(4)), sUpLen: +B.sUp.scale.y.toFixed(4),
      sDnMid: B.sDn.position.toArray().map(n => +n.toFixed(4)), sDnLen: +B.sDn.scale.y.toFixed(4),
      pivot: B.pivot, brace: B.brace, limbY: B.limbY
    };
  });
  console.log(JSON.stringify(r, null, 1));
  await b.close();
})().catch(e => { console.error(e); process.exit(1); });
