// rifle_fit.cjs —— 单会话多候选：把整枪 GLB 摆到相机前，等价于"站在模型局部坐标的 V 点朝 -Z 看"
// camPoint = k * (p_local - V)， k = 0.66 * fitScale
// 用法: node tools/rifle_fit.cjs
const { launch, outDir } = require("./_env.cjs");
const path = require("path");

const CANDS = [
  // name, vx, vy, vz, fitScale   —— V(t) = H + t*(V0 - H), H=(-0.05,0.10,0.0), V0=(-0.71,0.76,2.43)
  ["t045", -0.35, 0.40, 1.09, 0.45],
  ["t035", -0.28, 0.33, 0.85, 0.45],
  ["t025", -0.21, 0.27, 0.61, 0.45],
  ["t018", -0.17, 0.22, 0.44, 0.45],
  ["t025R", -0.05, 0.27, 0.61, 0.45],
];

(async () => {
  const W = 1600, H = 1000;
  const browser = await launch({
    headless: true,
    args: ["--no-sandbox", "--ignore-gpu-blocklist", "--enable-gpu-rasterization", "--window-position=-32000,-32000"],
    viewport: { width: W, height: H }
  });
  const page = await browser.newPage({ viewport: { width: W, height: H } });
  page.on("pageerror", (e) => console.log("[err]", String(e && e.message || e)));
  await page.goto("http://127.0.0.1:8099/index.html", { waitUntil: "load", timeout: 60000 });
  await page.waitForFunction(() => window.Models && Models.rifleGLBState && Models.rifleGLBState().ready, { timeout: 45000 });
  await page.waitForSelector("#startBtn", { timeout: 20000 });
  await page.click("#startBtn");
  await page.waitForTimeout(900);
  await page.keyboard.press("1");
  await page.waitForTimeout(1500);
  await page.evaluate(() => window.__audit && window.__audit.setWeapon && window.__audit.setWeapon("rifle"));
  await page.waitForTimeout(1200);
  try { await page.keyboard.press("1"); } catch (e) {}
  await page.waitForTimeout(800);
  const dir = outDir("手部建模");

  for (const c of CANDS) {
    const [name, vx, vy, vz, s] = c;
    const info = await page.evaluate(([vx, vy, vz, s]) => {
      const T = THREE, cam = window.__TD.camera;
      const wm = cam.children.find((o) => o.userData && o.userData.rifleGLB);
      if (!wm) return "no wm";
      const inst = wm.userData.rifleGLB;
      cam.updateMatrixWorld(true);
      wm.updateMatrixWorld(true);
      const M = new T.Matrix4().copy(cam.matrixWorld).invert().multiply(wm.matrixWorld);
      const pM = new T.Vector3(), qM = new T.Quaternion(), sM = new T.Vector3();
      M.decompose(pM, qM, sM);
      const qFit = qM.clone().invert();
      // camPoint(p) = pM + qM*(posFit + qFit*s*p) = s*(p - V)  →  C = -s*V
      const C = new T.Vector3(vx, vy, vz).multiplyScalar(-s);   // 模型原点在相机系里的位置
      const posFit = C.clone().sub(pM).applyQuaternion(qM.clone().invert());
      inst.quaternion.copy(qFit);
      inst.position.copy(posFit);
      inst.scale.setScalar(s);
      inst.updateMatrixWorld(true);
      const pts = { muzzle: [-0.113, 0.221, -0.779], stock: [-0.075, 0.241, 1.978], Vpt: [vx, vy, vz], cutGuess: [0.3, 0.0, 1.14] };
      const out = {};
      for (const kk in pts) {
        const v = new T.Vector3(...pts[kk]);
        inst.localToWorld(v);
        v.project(cam);
        out[kk] = [+(0.5 + v.x / 2).toFixed(3), +(0.5 - v.y / 2).toFixed(3), +v.z.toFixed(3)];
      }
      return { out, posFit: posFit.toArray().map((x) => +x.toFixed(3)), qFit: qFit.toArray().map((x) => +x.toFixed(4)), s };
    }, [vx, vy, vz, s]);
    await page.waitForTimeout(350);
    const file = path.join(dir, "fit_" + name + ".png");
    await page.screenshot({ path: file });
    console.log(name, JSON.stringify(info));
  }
  await browser.close();
})().catch((e) => { console.error("FAIL", e); process.exit(1); });