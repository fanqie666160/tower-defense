// _weapon_axes.cjs —— 打印每把武器在相机空间里的局部轴朝向（+X/+Y/+Z）与当前握姿关键量
const { launch } = require('./_env.cjs');
const WS = (process.env.WA_W || 'dagger,longsword,staff,chainsaw,shortbow').split(',');
(async () => {
  const b = await launch({ headless: true, args: ['--no-sandbox', '--ignore-gpu-blocklist', '--window-position=-32000,-32000'], viewport: { width: 1600, height: 1000 } });
  const page = await b.newPage({ viewport: { width: 1600, height: 1000 } });
  await page.goto('http://127.0.0.1:8099/index.html', { waitUntil: 'load' });
  await page.waitForFunction(() => window.Models && Models.rifleGLBState && Models.rifleGLBState().ready, { timeout: 60000 });
  await page.click('#startBtn'); await page.waitForTimeout(900);
  await page.keyboard.press('1'); await page.waitForTimeout(900); await page.keyboard.press('1'); await page.waitForTimeout(900);
  await page.evaluate(() => { const a = window.__audit; if (a.aiTune) a.aiTune({ enabled: false }); a.arena(); });
  for (const wid of WS) {
    await page.evaluate((id) => { const a = window.__audit; a.setWeapon(id); if (a.drawFree) a.drawFree(); }, wid);
    await page.waitForTimeout(200);
    const r = await page.evaluate((id) => {
      const T = window.THREE, cam = window.__TD.camera;
      const wm = cam.children.find(c => c && c.userData && c.userData.weaponId);
      wm.updateMatrixWorld(true); cam.updateMatrixWorld(true);
      const inv = cam.matrixWorldInverse.clone();
      const axis = v => v.clone().transformDirection(wm.matrixWorld).transformDirection(inv).toArray().map(n => +n.toFixed(2));
      const pos = v => v.clone().applyMatrix4(wm.matrixWorld).applyMatrix4(inv).toArray().map(n => +n.toFixed(2));
      const out = { X: axis(new T.Vector3(1, 0, 0)), Y: axis(new T.Vector3(0, 1, 0)), Z: axis(new T.Vector3(0, 0, 1)), origin: pos(new T.Vector3(0, 0, 0)) };
      for (const side of ['L', 'R']) {
        const h = wm.getObjectByName('AK_grip_' + id + '_' + side); if (!h) continue;
        out[side] = pos(h.getWorldPosition(new T.Vector3()).applyMatrix4(cam.matrixWorld)) || pos(h.getWorldPosition(new T.Vector3()));
      }
      return out;
    }, wid);
    console.log(wid.padEnd(10), 'X=' + JSON.stringify(r.X), '+Y=' + JSON.stringify(r.Y), '+Z=' + JSON.stringify(r.Z), 'wristL≈', JSON.stringify(r.L), 'wristR≈', JSON.stringify(r.R));
  }
  await b.close();
})().catch(e => { console.error(e); process.exit(1); });