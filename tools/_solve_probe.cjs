// _solve_probe.cjs —— 纯数值探针：在 DAG 平面里探索「逐指接触求解」对现有 5 把武器参数是否可行
// 坐标：X = -sign*x（掌心法线方向为正），Z = z。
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
function fingerGeo(side, k) {
  const j = H[side][k], sgn = side === 'L' ? -1 : 1;
  const B = [-sgn * j[0][0], j[0][2]];
  const L = [d3(j[0], j[1]), d3(j[1], j[2]), d3(j[2], j[3])];
  return { B, L, Y: j.map(p => p[1]) };
}
function solveFinger(B, L, C, r, rho, phiDeg, drift) {
  const phi = phiDeg * Math.PI / 180;
  const T = [C[0] + rho * Math.cos(phi), C[1] + rho * Math.sin(phi)];
  const ds = 1 / Math.sqrt(1 + drift * drift); // xz 投影长度系数
  let best = null;
  for (let a1 = -0.2; a1 <= 1.9; a1 += 0.02) {
    const P1 = [B[0] + L[0] * ds * Math.sin(a1), B[1] - L[0] * ds * Math.cos(a1)];
    const dx = T[0] - P1[0], dz = T[1] - P1[1], d = Math.hypot(dx, dz);
    if (d > (L[1] + L[2]) * ds * 1.001 || d < Math.abs(L[1] - L[2]) * ds * 0.999) continue;
    const psi = Math.atan2(dx, -dz);
    const ca = (L[1] * L[1] * ds * ds + d * d - L[2] * L[2] * ds * ds) / (2 * L[1] * ds * d);
    if (Math.abs(ca) > 1) continue;
    const al = Math.acos(ca);
    for (const s of [1, -1]) {
      const a2 = psi + s * al;
      const P2 = [P1[0] + L[1] * ds * Math.sin(a2), P1[1] - L[1] * ds * Math.cos(a2)];
      const a3 = Math.atan2(T[0] - P2[0], -(T[1] - P2[1]));
      // 递增约束（连续卷曲）
      if (a2 < a1 - 0.08 || a3 < a2 - 0.08) continue;
      // 穿模检查：关节 + 段中点都在 r 外
      const pen = (P) => Math.hypot(P[0] - C[0], P[1] - C[1]) - r;
      let penv = Math.min(pen(P1), pen(P2), pen(T));
      const mids = [
        [(B[0] + P1[0]) / 2, (B[1] + P1[1]) / 2], [(P1[0] + P2[0]) / 2, (P1[1] + P2[1]) / 2], [(P2[0] + T[0]) / 2, (P2[1] + T[1]) / 2],
        [B[0] * .75 + P1[0] * .25, B[1] * .75 + P1[1] * .25], [P1[0] * .75 + P2[0] * .25, P1[1] * .75 + P2[1] * .25], [P2[0] * .75 + T[0] * .25, P2[1] * .75 + T[1] * .25]
      ];
      for (const m of mids) penv = Math.min(penv, Math.hypot(m[0] - C[0], m[1] - C[1]) - r);
      if (penv < -0.004) continue;
      const bend1 = a2 - a1, bend2 = a3 - a2;
      const cost = Math.pow(bend1 - bend2, 2) + 0.05 * Math.pow(a1 - 0.5, 2) + 3 * Math.pow(Math.max(0, 0.03 + penv), 2) + 0.5 * Math.pow(Math.min(0, penv), 2) * 10;
      if (!best || cost < best.cost) best = { cost, a: [a1, a2, a3], P1, P2, T, pen: penv, wrapDeg: phiDeg - Math.atan2(B[1] - C[1], B[0] - C[0]) * 180 / Math.PI };
    }
  }
  return best;
}
const W = [
  // id, left?, r_local, mode, scale
  ['staff', false, .034 / (.263 / .70), ''],
  ['staff', true, .027 / (.263 / .70), ''],
  ['dagger', false, .019 / (.263 / .78), ''],
  ['chainsaw', false, .024 / (.263 / .62), 'vertical'],
  ['chainsaw', true, .015 / (.263 / .62), ''],
  ['longsword', false, .022 / (.25 / .62), ''],
  ['longsword', true, .021 / (.25 / .62), ''],
  ['shortbow', false, .008 / (.263 / .68), 'string'],
  ['shortbow', true, .033 / (.263 / .68), 'vertical'],
];
const pad = 0.011;
for (const [id, left, r, mode] of W) {
  const side = left ? 'L' : 'R';
  const C = [0.047 + r, -0.334];
  console.log(`\n=== ${id} ${side} r=${r.toFixed(3)} ===`);
  for (const k of ['idx', 'mid', 'rng', 'pky']) {
    const { B, L } = fingerGeo(side, k);
    const f = 0; // drift approx
    // 找该指可达的最大包覆角（phi 从 300→400 扫）
    let ok = [];
    for (let phi = 250; phi <= 420; phi += 5) {
      const s = solveFinger(B, L, C, r, r + pad, phi, -0.04);
      if (s) ok.push(phi);
    }
    console.log(`${k}: L=${L.map(x => x.toFixed(3)).join(',')} 可达phi=[${ok.length ? ok[0] + '..' + ok[ok.length - 1] : 'NONE'}]`);
    if (ok.length) {
      const s = solveFinger(B, L, C, r, r + pad, ok[Math.min(ok.length - 1, Math.max(0, ok.length - 4))], -0.04);
      console.log(`   @phi=${ok[Math.min(ok.length - 1, Math.max(0, ok.length - 4))]} angles=${s.a.map(x => x.toFixed(2)).join(',')} pen=${s.pen.toFixed(3)}`);
    }
  }
}