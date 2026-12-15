// _solve_probe2.cjs —— 扫 cz：给定 r，四指各自最大可达包覆角 phi_max（deg），找能让四指都过 360° 的 cz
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
  return { B: [-sgn * j[0][0], j[0][2]], L: [d3(j[0], j[1]), d3(j[1], j[2]), d3(j[2], j[3])] };
}
function solveFinger(B, L, C, r, rho, phiDeg, drift) {
  const phi = phiDeg * Math.PI / 180;
  const T = [C[0] + rho * Math.cos(phi), C[1] + rho * Math.sin(phi)];
  const ds = 1 / Math.sqrt(1 + drift * drift);
  let best = null;
  for (let a1 = -0.4; a1 <= 2.0; a1 += 0.02) {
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
      if (a2 < a1 - 0.08 || a3 < a2 - 0.08) continue;
      const pen = P => Math.hypot(P[0] - C[0], P[1] - C[1]) - r;
      let penv = Math.min(pen(P1), pen(P2), pen(T));
      const segs = [[B, P1], [P1, P2], [P2, T]];
      for (const [a, b] of segs) for (const t of [0.25, 0.5, 0.75]) {
        const m = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
        penv = Math.min(penv, pen(m));
      }
      if (penv < -0.004) continue;
      const cost = Math.pow((a2 - a1) - (a3 - a2), 2) + 0.05 * Math.pow(a1 - 0.5, 2) + 8 * Math.pow(Math.max(0, penv), 2);
      if (!best || cost < best.cost) best = { cost, a: [a1, a2, a3], pen: penv };
    }
  }
  return best;
}
function phiMax(side, k, r, cz) {
  const { B, L } = fingerGeo(side, k);
  const C = [0.047 + r, cz];
  let ok = [];
  for (let phi = 240; phi <= 470; phi += 4) {
    if (solveFinger(B, L, C, r, r + 0.011, phi, -0.04)) ok.push(phi);
  }
  return ok.length ? [ok[0], ok[ok.length - 1]] : null;
}
const W = [['staffR', 'R', .034 / (.263 / .70)], ['staffL', 'L', .027 / (.263 / .70)], ['daggerR', 'R', .019 / (.263 / .78)],
  ['chR', 'R', .024 / (.263 / .62)], ['chL', 'L', .015 / (.263 / .62)], ['lsR', 'R', .022 / (.25 / .62)], ['lsL', 'L', .021 / (.25 / .62)],
  ['sbR', 'R', .008 / (.263 / .68)], ['sbL', 'L', .033 / (.263 / .68)]];
for (const [nm, side, r] of W) {
  const rows = [];
  for (let cz = -0.34; cz <= -0.255; cz += 0.01) {
    const ms = ['idx', 'mid', 'rng', 'pky'].map(k => { const m = phiMax(side, k, r, cz); return m ? m[1] : -1; });
    rows.push(`cz=${cz.toFixed(3)} -> ${ms.join(' ')}`);
  }
  console.log(`\n### ${nm} r=${r.toFixed(3)} (max phi per finger: idx mid rng pky)`);
  console.log(rows.join('\n'));
}