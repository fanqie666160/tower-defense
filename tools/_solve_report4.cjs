// _solve_report4.cjs —— 「弦上圆」解：P1 在圆(rho)上；P1→P2、P2→P3 是圆上的弦（每弦对应中心角 2asin(L/2rho)）。
// 1D 扫 θ1 解 |B−P1| = L1。打印角度/包覆角。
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
function chordSolve(B, L, C, r, drift) {
  const ds = 1 / Math.sqrt(1 + drift * drift);
  const rho = r + PAD;
  const base = Math.atan2(B.z - C.z, B.x - C.x);
  // 中心角（用 ds 修正后的有效长）
  const Lc = L.map(v => v * ds);
  const okRho = rho > Lc[1] / 2 + 1e-4 && rho > Lc[2] / 2 + 1e-4;
  const al2 = okRho ? 2 * Math.asin(Lc[1] / (2 * rho)) : null;
  const al3 = okRho ? 2 * Math.asin(Lc[2] / (2 * rho)) : null;
  let best = null;
  for (let dth = 0; dth <= 300; dth += 0.5) {
    const th1 = base + dth * Math.PI / 180;
    const P1 = [C.x + rho * Math.cos(th1), C.z + rho * Math.sin(th1)];
    const res = Math.hypot(P1[0] - B.x, P1[1] - B.z) - Lc[0];
    // 需要 |B−P1| = L1：残差过零
    if (Math.abs(res) < 0.004) {
      // 建立弦链
      const th2 = th1 + al2, th3 = th2 + al3;
      const P2 = [C.x + rho * Math.cos(th2), C.z + rho * Math.sin(th2)];
      const P3 = [C.x + rho * Math.cos(th3), C.z + rho * Math.sin(th3)];
      const ang = [
        Math.atan2(P1[0] - B.x, -(P1[1] - B.z)),
        Math.atan2(P2[0] - P1[0], -(P2[1] - P1[1])),
        Math.atan2(P3[0] - P2[0], -(P3[1] - P2[1]))
      ];
      // 单调检查
      const mono = ang[1] > ang[0] - 0.05 && ang[2] > ang[1] - 0.05;
      if (!mono) continue;
      if (!best || Math.abs(res) < Math.abs(best.res)) best = { res, ang, th1: dth, th2: dth + al2 * 180 / Math.PI, th3: dth + (al2 + al3) * 180 / Math.PI };
    }
  }
  if (!okRho) return { fail: 'rho<L/2' };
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
    const s = chordSolve(B, L, C, r, drift);
    if (!s) { console.log(`  ${k}: NULL`); return; }
    if (s.fail) { console.log(`  ${k}: FAIL ${s.fail}`); return; }
    console.log(`  ${k}: ang=[${s.ang.map(x => x.toFixed(2)).join(', ')}] wrapFromBase=${s.th3.toFixed(0)}° res=${s.res.toFixed(4)}`);
  });
}