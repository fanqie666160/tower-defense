// rifle_stitch_test.cjs —— 原型试验：给左肘开口接一段"袖子延长管"（挂到骨骼上），截图看效果
// 用法: node tools/rifle_stitch_test.cjs <name> [mode: cap|tube|both] [len1] [len2]
const { launch, outDir } = require("./_env.cjs");
const path = require("path");

(async () => {
  const name = process.argv[2] || "stitch_test";
  const mode = process.argv[3] || "tube";
  const W = 1600, H = 1000;
  const browser = await launch({
    headless: true,
    args: ["--no-sandbox", "--ignore-gpu-blocklist", "--enable-gpu-rasterization", "--window-position=-32000,-32000"],
    viewport: { width: W, height: H }
  });
  const page = await browser.newPage({ viewport: { width: W, height: H } });
  page.on("pageerror", (e) => console.log("[err]", String(e && e.message || e)));
  page.on("console", (m) => { if (/STITCH/.test(m.text())) console.log("[page]", m.text()); });
  await page.goto("http://127.0.0.1:8099/index.html", { waitUntil: "load", timeout: 60000 });
  await page.waitForFunction(() => window.Models && Models.rifleGLBState && Models.rifleGLBState().ready, { timeout: 45000 });
  await page.waitForSelector("#startBtn", { timeout: 20000 });
  await page.click("#startBtn");
  await page.waitForTimeout(900);
  await page.keyboard.press("1");
  await page.waitForTimeout(1500);
  await page.evaluate(() => window.__audit && window.__audit.setWeapon && window.__audit.setWeapon("rifle"));
  await page.waitForTimeout(1500);
  try { await page.keyboard.press("1"); } catch (e) {}
  await page.waitForTimeout(600);

  const info = await page.evaluate((mode) => {
    const T = window.THREE;
    const cam = window.__TD.camera;
    const wm = cam.children.find((o) => o.userData && o.userData.rifleGLB);
    const inst = wm.userData.rifleGLB;
    wm.updateMatrixWorld(true);
    let arms = null;
    inst.traverse((o) => { if (o.isSkinnedMesh && o.geometry.attributes.position.count === 8193) arms = o; });
    if (!arms) return "no arms";
    const g = arms.geometry, idx = g.index.array, pos = g.attributes.position;
    // --- boundary loops ---
    const m = new Map();
    for (let i = 0; i < idx.length; i += 3) {
      const tri = [[idx[i], idx[i + 1]], [idx[i + 1], idx[i + 2]], [idx[i + 2], idx[i]]];
      for (const [a, b] of tri) { const k = a < b ? a + "_" + b : b + "_" + a; m.set(k, (m.get(k) || 0) + 1); }
    }
    const be = [];
    for (const [k, c] of m) { if (c === 1) { const [a, b] = k.split("_").map(Number); be.push([a, b]); } }
    // adjacency among boundary edges
    const adj = {};
    for (const [a, b] of be) { (adj[a] = adj[a] || []).push(b); (adj[b] = adj[b] || []).push(a); }
    const seen = new Set(); const loops = [];
    for (const [a0] of be) {
      if (seen.has(a0)) continue;
      const stack = [a0]; seen.add(a0); const ids = [];
      while (stack.length) { const x = stack.pop(); ids.push(x); for (const y of (adj[x] || [])) if (!seen.has(y)) { seen.add(y); stack.push(y); } }
      loops.push(ids);
    }
    const invInst = new T.Matrix4().copy(inst.matrixWorld).invert();
    const skPos = (i) => { const v = new T.Vector3().fromBufferAttribute(pos, i); arms.applyBoneTransform(i, v); v.applyMatrix4(arms.matrixWorld); return v; };
    const target = new T.Vector3(-0.179, 0.18, -0.427);
    let ring = null, best = 1e9;
    for (const ids of loops) {
      if (ids.length < 60) continue;
      const c = new T.Vector3(); for (const i of ids) c.add(skPos(i)); c.multiplyScalar(1 / ids.length);
      const cl = c.clone().applyMatrix4(invInst);
      const d = cl.distanceTo(target);
      if (d < best) { best = d; ring = ids; }
    }
    if (!ring) return "no ring";
    // order the ring: walk along boundary edges
    const ringSet = new Set(ring);
    const order = [ring[0]]; let prev = -1, cur = ring[0];
    while (order.length < ring.length) {
      const nx = (adj[cur] || []).filter((y) => ringSet.has(y) && y !== prev && !order.includes(y));
      if (!nx.length) break;
      prev = cur; cur = nx[0]; order.push(cur);
    }
    const Wp = order.map((i) => skPos(i));
    const C = new T.Vector3(); for (const p of Wp) C.add(p); C.multiplyScalar(1 / Wp.length);
    const nrm = new T.Vector3();
    for (let k = 0; k < Wp.length; k++) { const a = Wp[k], b = Wp[(k + 1) % Wp.length]; nrm.x += (a.y - b.y) * (a.z + b.z); nrm.y += (a.z - b.z) * (a.x + b.x); nrm.z += (a.x - b.x) * (a.y + b.y); }
    nrm.normalize();
    // principal axes in the ring plane
    const u = new T.Vector3(1, 0, 0).sub(nrm.clone().multiplyScalar(nrm.x)).normalize();
    const v = new T.Vector3().crossVectors(nrm, u).normalize();
    let maxU = 0, maxV = 0;
    for (const p of Wp) { const d = p.clone().sub(C); maxU = Math.max(maxU, Math.abs(d.dot(u))); maxV = Math.max(maxV, Math.abs(d.dot(v))); }
    // 让 u 指向长轴
    if (maxV > maxU) { const t = u.clone(); u.copy(v); v.copy(t); const tt = maxU; maxU = maxV; maxV = tt; }
    const rEq = Math.sqrt(maxU * maxV);

    const out = { ringN: ring.length, Cw: C.toArray().map((x) => +x.toFixed(3)), nw: nrm.toArray().map((x) => +x.toFixed(2)), a: +maxU.toFixed(3), b: +maxV.toFixed(3), rEq: +rEq.toFixed(3) };

    const scene = window.__TD.scene;
    const root = arms.parent;
    // 骨骼：BoneTwist_01R_013 主导
    let bone = null; arms.skeleton.bones.forEach((b) => { if (b.name === "BoneTwist_01R_013") bone = b; });
    if (!bone) return "no bone";
    // fabric 材质：取 arms 材质贴图近似（暗橄榄）
    const mat = new T.MeshStandardMaterial({ color: 0x3f3c30, roughness: 0.95, metalness: 0.0 });

    if (mode === "cap" || mode === "both") {
      // 椭圆封盖（径向扇形），稍微往里凹
      const seg = 28; const verts = [C.clone().addScaledVector(nrm, -0.04)];
      for (let k = 0; k < seg; k++) { const t = k / seg * Math.PI * 2; verts.push(C.clone().addScaledVector(u, Math.cos(t) * maxU * 0.97).addScaledVector(v, Math.sin(t) * maxV * 0.97).addScaledVector(nrm, -0.05)); }
      const fidx = []; for (let k = 1; k <= seg; k++) fidx.push(0, k, k === seg ? 1 : k + 1);
      const g2 = new T.BufferGeometry().setFromPoints(verts); g2.setIndex(fidx); g2.computeVertexNormals();
      const capM = new T.Mesh(g2, mat); capM.frustumCulled = false; scene.add(capM); capM.updateMatrixWorld(true); bone.attach(capM);
    }
    if (mode === "tube" || mode === "both") {
      // 延长管：沿开口法线伸出短段后尽快弯向屏幕下方，颜色取 arms 贴图（UV 直接沿用开口环的 UV）
      const uvA = g.attributes.uv;
      const ringUV = order.map((i) => [uvA.getX(i), uvA.getY(i)]);
      const ringAng = Wp.map((p) => { const d = p.clone().sub(C); return Math.atan2(d.dot(v) / maxV, d.dot(u) / maxU); });
      const dirOut = nrm.clone();
      const down = new T.Vector3(-0.30, -0.90, 0.32).normalize();
      const P0 = C.clone().addScaledVector(dirOut, -0.16);
      const P1 = C.clone().addScaledVector(dirOut, 0.02);
      const P2 = P1.clone().addScaledVector(dirOut, 0.08).addScaledVector(down, 0.22);
      const P3 = P2.clone().addScaledVector(down, 0.42);
      const P4 = P3.clone().addScaledVector(down, 0.75);
      const curve = new T.CatmullRomCurve3([P0, P1, P2, P3, P4]);
      const SEG = 30, RAD = 20;
      const pts = curve.getPoints(SEG);
      const frames = curve.computeFrenetFrames(SEG, false);
      const V = [], UV = [], IDX = [];
      for (let i = 0; i <= SEG; i++) {
        const t = i / SEG;
        const wr = 1 + (0.05 * Math.sin(t * 26) + 0.03 * Math.sin(t * 61 + 1.3)) * Math.min(1, Math.max(0, (t - 0.2) * 4));   // 肘弯之后再起布褶
        const k = (1.07 + 0.10 * t) * wr;
        const c = pts[i], N = frames.normals[i], B = frames.binormals[i];
        for (let j = 0; j < RAD; j++) {
          const ang = j / RAD * Math.PI * 2;
          if (i === 0) V.push(c.clone().addScaledVector(u, Math.cos(ang) * maxU * 1.06).addScaledVector(v, Math.sin(ang) * maxV * 1.06));
          else V.push(c.clone().addScaledVector(N, Math.cos(ang) * rEq * k).addScaledVector(B, Math.sin(ang) * rEq * k));
          // 最近角度的开口环 UV
          let bi = 0, bd = 9;
          for (let q = 0; q < ringAng.length; q++) { let dd = Math.abs(ringAng[q] - ang); if (dd > Math.PI) dd = Math.PI * 2 - dd; if (dd < bd) { bd = dd; bi = q; } }
          UV.push(ringUV[bi][0], ringUV[bi][1]);
        }
      }
      for (let i = 0; i < SEG; i++) for (let j = 0; j < RAD; j++) {
        const a = i * RAD + j, b = i * RAD + (j + 1) % RAD, c2 = (i + 1) * RAD + j, d = (i + 1) * RAD + (j + 1) % RAD;
        IDX.push(a, c2, b, b, c2, d);
      }
      const g3 = new T.BufferGeometry().setFromPoints(V);
      g3.setAttribute("uv", new T.Float32BufferAttribute(UV, 2));
      g3.setIndex(IDX); g3.computeVertexNormals();
      const tubeMat = arms.material.clone();
      tubeMat.side = T.DoubleSide;
      const tubeM = new T.Mesh(g3, tubeMat); tubeM.frustumCulled = false; scene.add(tubeM); tubeM.updateMatrixWorld(true); bone.attach(tubeM);
    }
    return out;
  }, mode);
  console.log("STITCH", JSON.stringify(info));
  await page.waitForTimeout(500);
  const dir = outDir("手部建模");
  const file = path.join(dir, name + ".png");
  await page.screenshot({ path: file });
  console.log("SHOT", file);
  await page.waitForTimeout(1800);
  const file2 = path.join(dir, name + "_b.png");
  await page.screenshot({ path: file2 });
  console.log("SHOT", file2);
  await browser.close();
})().catch((e) => { console.error("FAIL", e); process.exit(1); });