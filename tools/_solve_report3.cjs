// _solve_report3.cjs —— 等弯增量缠绕族 a=[t, t+w, t+2w]：2D 扫描 (t,w)，min「贴柄代价」（贴住圆但不穿）
const H = {
  L: {
    idx: [[-0.005, 0.069, -0.219], [0.008, 0.043, -0.289], [0.022, 0.029, -0.329], [0.061, 0.011, -0.367]],
    mid: [[0, 0.02, -0.224], [0.023, -0.001, -0.288], [0.062, -0.012, -0.321], [0.112, -0.015, -0.328]],
    rng: [[0.003, -0.021, -0.225], [0.033, -0.032, -0.276], [0.085, -0.034, -0.284], [0.13, -0.032, -0.267]],
    pky: [[-0.005, -0.067, -0.219], [0.029, -0.071, -0.247], [0.07, -0.061, -0.234], [0.106, -0.051, -0.223]],
  },
  R: {
    idx: [[-0.01, 0.072, -0.218], [-0.03, 0.074, -0.291], [-0.046, 0.075, -0.332], [-0.098, 0.068, -0.359]],
    mid: [[0, 0.021, -0.224], [-0.045, 0.006, -0.277], [-0.097, 0.002, -0.277], [-0.127, 0.006, -0.235]],
    rng: [[-0.009, -0.023, -0.225], [-0.046, -0.031, -0.271], [-0.099, -0.026, -0.266], [-0.119, -0.017, -0.223]],
    pky: [[-0.01, -0.07, -0.218], [-0.038, -0.071, -0.252], [-0.081, -0.062, -0.257], [-0.109, -0.049, -0.232]],
  }
};
const d3 = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const PAD = .010;
function chainOf(B, L, t, w, drift) {
  const ds = 1 / Math.sqrt(1 + drift * drift);
  const pts = [[B.x, B.z]]; let px = B.x, pz = B.z;
  for (let j = 0; j < 3; j++) { const a = t + w * j; px += L[j] * ds * Math.sin(a); pz -= L[j] * ds * Math.cos(a); pts.push([px, pz]); }
  return pts;
}
function costOf(pts, C, r, rho, endOnly) {
  let cost = 0, pen = 0;
  const samples = [];
  for (let j = 0; j < 3; j++) {
    const [ax, az] = pts[j], [bx, bz] = pts[j + 1];
    for (const q of (j === 0 ? [0.5, 1] : [0.25, 0.5, 0.75, 1])) samples.push([ax + (bx - ax) * q, az + (bz - az) * q]);
  }
  for (const [x, z] of samples) { const d = Math.hypot(x - C.x, z - C.z); pen = Math.max(pen, r - d); cost += Math.pow(d - rho, 2); }
  // 末端必须贴到（不能悬空）：末端离 rho 的偏差额外加权
  const de = Math.hypot(pts[3][0] - C.x, pts[3][1] - C.z) - rho;
  cost += 2.0 * de * de;
  return { cost, pen };
}
function solveWrap(B, L, C, r, drift) {
  const rho = r + PAD; let best = null;
  for (let t = -0.3; t <= 1.3; t += 0.03) for (let w = 0.2; w <= 2.0; w += 0.03) {
    const pts = chainOf(B, L, t, w, drift);
    const { cost: c, pen } = costOf(pts, C, r, rho);
    if (pen > 0.002) continue;
    if (!best || c < best.c) best = { c, t, w, pen, pts };
  }
  return best;
}
const W = [['staff', 'R', .034 / (.263 / .70)], ['staff', 'L', .027 / (.263 / .70)], ['dagger', 'R', .019 / (.263 / .78)],
  ['chainsaw', 'R', .024 / (.263 / .62)], ['chainsaw', 'L', .015 / (.263 / .62)], ['longsword', 'R', .022 / (.25 / .62)], ['longsword', 'L', .021 / (.25 / .62)],
  ['shortbow', 'R', .008 / (.263 / .68)], ['shortbow', 'L', .033 / (.263 / .68)]];
const keys = ['idx', 'mid', 'rng', 'pky'];
for (const [id, side, r] of W) {
  const sgn = side === 'L' ? -1 : 1;
  console.log(`\n=== ${id} ${side} r=${r.toFixed(3)}`);
  keys.forEach((k, f) => {
    const j = H[side][k];
    const B = { x: -sgn * j[0][0], z: j[0][2] };
    const L = [d3(j[0], j[1]), d3(j[1], j[2]), d3(j[2], j[3])];
    const C = { x: .047 + r, z: -.334 };
    const drift = .02 * f - .042;
    const s = solveWrap(B, L, C, r, drift);
    if (!s) { console.log(`  ${k}: NULL`); return; }
    const th = Math.atan2(s.pts[3][1] - C.z, s.pts[3][0] - C.x) * 180 / Math.PI;
    console.log(`  ${k}: t=${s.t.toFixed(2)} w=${s.w.toFixed(2)} ang=[${[s.t, s.t + s.w, s.t + 2 * s.w].map(x => x.toFixed(2)).join(', ')}] pen=${s.pen.toFixed(3)} endR=${(Math.hypot(s.pts[3][0] - C.x, s.pts[3][1] - C.z) - r).toFixed(3)} phiEnd=${((th + 360) % 360).toFixed(0)}`);
  });
}