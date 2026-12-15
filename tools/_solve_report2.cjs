// _solve_report2.cjs —— 贴柄缠绕解：指节依次取「从当前点绕圆的外切线方向」，1D 搜 a1 让链贴住圆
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
const PAD = .009;
// 从 P 点出发绕圆心 C（半径 rho）的外切线方向；取 cross(v,dir)>0（φ 递增方向）
function tangentA(Px, Pz, C, rho) {
  const vx = Px - C.x, vz = Pz - C.z, D = Math.hypot(vx, vz);
  if (D <= rho * 1.001) {
    const th = Math.atan2(vz, vx);
    const tx = -Math.sin(th), tz = Math.cos(th);     // +θ 切向
    return Math.atan2(tx, -tz);
  }
  const th = Math.atan2(vz, vx), al = Math.acos(Math.min(1, rho / D));
  let best = null;
  for (const s of [1, -1]) {
    const tht = th + s * al;
    const tx = C.x + rho * Math.cos(tht) - Px, tz = C.z + rho * Math.sin(tht) - Pz;
    const cr = vx * tz - vz * tx;
    if (cr > 0) best = Math.atan2(tx, -tz);
  }
  return best;
}
function wrapChain(B, L, C, r, rho, drift, a1) {
  const ds = 1 / Math.sqrt(1 + drift * drift);
  const pts = [[B.x, B.z]]; const ang = [];
  let px = B.x, pz = B.z;
  let a = a1;
  for (let j = 0; j < 3; j++) {
    const t = tangentA(px, pz, C, rho); if (t == null) return null;
    if (j > 0) a = t;
    ang.push(a);
    px += L[j] * ds * Math.sin(a); pz -= L[j] * ds * Math.cos(a);
    pts.push([px, pz]);
  }
  // 贴柄代价：各关节/中点离圆心的偏差（低于 r+pad 泛着穿模）
  let cost = 0, pen = 0;
  const all = [pts[1], pts[2], pts[3]];
  for (const [mx, mz] of [[(pts[0][0] + pts[1][0]) / 2, (pts[0][1] + pts[1][1]) / 2], [(pts[1][0] + pts[2][0]) / 2, (pts[1][1] + pts[2][1]) / 2], [(pts[2][0] + pts[3][0]) / 2, (pts[2][1] + pts[3][1]) / 2]]) all.push([mx, mz]);
  for (const [x, z] of all) {
    const d = Math.hypot(x - C.x, z - C.z);
    pen = Math.max(pen, r - d);
    cost += Math.pow(d - rho, 2);
  }
  // 末端绕过的角度（φ 展开）
  const base = Math.atan2(B.z - C.z, B.x - C.x);
  let phi = Math.atan2(pts[3][1] - C.z, pts[3][0] - C.x);
  while (phi < base) phi += 2 * Math.PI;
  return { ang, pts, cost: cost + Math.pow(Math.max(0, pen - 0.003), 2) * 40, pen, wrapDeg: (phi - base) * 180 / Math.PI };
}
function solveWrap(B, L, C, r, drift, wrap) {
  const rho = r + PAD + (1 - Math.min(1, Math.max(0, wrap))) * 0.05;
  let best = null;
  for (let a1 = -0.4; a1 <= 1.9; a1 += 0.02) {
    const s = wrapChain(B, L, C, r, rho, drift, a1);
    if (!s || s.pen > 0.004) continue;
    if (!best || s.cost < best.cost) best = s;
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
    const s = solveWrap(B, L, C, r, drift, 1);
    if (!s) console.log(`  ${k}: NULL`); else console.log(`  ${k}: ang=[${s.ang.map(x => x.toFixed(2)).join(', ')}] wrap=${s.wrapDeg.toFixed(0)}° pen=${s.pen.toFixed(3)} end=(${s.pts[3].map(x => x.toFixed(3)).join(',')})`);
  });
}