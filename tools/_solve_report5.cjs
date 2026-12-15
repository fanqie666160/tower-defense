// _solve_report5.cjs —— 贴柄解 v2：a1 网格 → P1（在圆外）；P2 取圆上距 P1 为 L2 的点（CCW 侧）；
// P3 是圆上弦（中心角 α3=2asin(L3/2rho)）。要求 a1<a2<a3 单调卷曲；代价=|P1−C|−ρ（越近越贴）。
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
function solve(B, L, C, r, drift) {
  const ds = 1 / Math.sqrt(1 + drift * drift);
  const rho = r + PAD, Lc = L.map(v => v * ds);
  const ang3 = 2 * Math.asin(Math.min(1, Lc[2] / (2 * rho)));
  let best = null;
  for (let a1 = -0.5; a1 <= 1.6; a1 += 0.01) {
    const P1 = [B.x + Lc[0] * Math.sin(a1), B.z - Lc[0] * Math.cos(a1)];
    const D1 = Math.hypot(P1[0] - C.x, P1[1] - C.z);
    if (D1 < rho * 1.01) continue;                       // 近节已经穿进圆
    const cg = (D1 * D1 + rho * rho - Lc[1] * Lc[1]) / (2 * D1 * rho);
    if (Math.abs(cg) > 1) continue;
    const gam = Math.acos(cg), thP = Math.atan2(P1[1] - C.z, P1[0] - C.x);
    const th2 = thP + gam;                               // CCW 侧
    const P2 = [C.x + rho * Math.cos(th2), C.z + rho * Math.sin(th2)];
    const th3 = th2 + ang3, P3 = [C.x + rho * Math.cos(th3), C.z + rho * Math.sin(th3)];
    const a2 = Math.atan2(P2[0] - P1[0], -(P2[1] - P1[1]));
    const a3 = Math.atan2(P3[0] - P2[0], -(P3[1] - P2[1]));
    if (a2 < a1 - 0.02 || a3 < a2 - 0.02) continue;
    // 弦与圆的穿透：弦中点离圆心 = rho cos(α/2)
    const sag2 = rho * (1 - Math.cos(0.5 * Math.acos(Math.max(-1, Math.min(1, (D1 * D1 + rho * rho - Lc[1] * Lc[1]) / (2 * D1 * rho)))))); // 粗略
    const pen2 = r - (rho * Math.cos(ang3 / 2));
    // 近节末端 P1 可以外扩（没贴到），代价用它离圆的距离
    const cost = (D1 - rho) + 0.05 * Math.pow((a2 - a1) - (a3 - a2), 2);
    if (pen2 > 0.004) continue;
    if (!best || cost < best.cost) best = { cost, ang: [a1, a2, a3], wrap: (th3 - Math.atan2(B.z - C.z, B.x - C.x)) * 180 / Math.PI, gap: D1 - rho };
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
    const s = solve(B, L, C, r, drift);
    if (!s) { console.log(`  ${k}: NULL`); return; }
    console.log(`  ${k}: ang=[${s.ang.map(x => x.toFixed(2)).join(', ')}] wrapTot=${s.wrap.toFixed(0)}° gap=${s.gap.toFixed(3)}`);
  });
}