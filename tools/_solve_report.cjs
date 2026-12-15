// _solve_report.cjs —— 复刻 models.js 里的新求解，打印每只手四指的 [a1,a2,a3] 与 wrap 角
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
function solveFinger(B, L, C, r, rho, phiDeg, drift, ds) {
  const phi = phiDeg * Math.PI / 180;
  const TX = C.x + rho * Math.cos(phi), TZ = C.z + rho * Math.sin(phi);
  const l2 = L[1] * ds, l3 = L[2] * ds;
  let best = null;
  for (let a1 = -0.45; a1 <= 2.05; a1 += 0.025) {
    const P1x = B.x + L[0] * ds * Math.sin(a1), P1z = B.z - L[0] * ds * Math.cos(a1);
    const dx = TX - P1x, dz = TZ - P1z, d = Math.hypot(dx, dz);
    if (d > (l2 + l3) * 1.002 || d < Math.abs(l2 - l3) * 0.998 || d < 1e-6) continue;
    const psi = Math.atan2(dx, -dz);
    const ca = (l2 * l2 + d * d - l3 * l3) / (2 * l2 * d);
    if (ca > 1 || ca < -1) continue;
    const al = Math.acos(ca);
    for (const s of [1, -1]) {
      const a2 = psi + s * al;
      const P2x = P1x + l2 * Math.sin(a2), P2z = P1z - l2 * Math.cos(a2);
      const a3 = Math.atan2(TX - P2x, -(TZ - P2z));
      if (a2 < a1 - 0.10 || a3 < a2 - 0.10) continue;
      const pen = (px, pz) => Math.hypot(px - C.x, pz - C.z) - r;
      let penv = Math.min(pen(P1x, P1z), pen(P2x, P2z), pen(TX, TZ));
      const segs = [[B.x, B.z, P1x, P1z], [P1x, P1z, P2x, P2z], [P2x, P2z, TX, TZ]];
      for (const [ax, az, bx, bz] of segs) for (const t of [0.25, 0.5, 0.75]) penv = Math.min(penv, pen(ax + (bx - ax) * t, az + (bz - az) * t));
      if (penv < -0.004) continue;
      const cost = Math.pow((a2 - a1) - (a3 - a2), 2) + 0.05 * Math.pow(a1 - 0.55, 2) + 8 * Math.pow(Math.max(0, penv), 2);
      if (!best || cost < best.cost) best = { cost, a: [a1, a2, a3] };
    }
  }
  return best;
}
function fingerAngles(B, L, C, r, drift, wrap) {
  const ds = 1 / Math.sqrt(1 + drift * drift), rho = r + PAD;
  const base = Math.atan2(B.z - C.z, B.x - C.x) * 180 / Math.PI;
  let reach = base + 12;
  for (let phi = 420; phi >= base + 12; phi -= 2.5) { if (solveFinger(B, L, C, r, rho, phi, drift, ds)) { reach = phi; break; } }
  const t0 = base + 14 + Math.max(0, reach - base - 14) * Math.min(1, Math.max(0, wrap));
  for (let phi = t0; phi >= base + 8; phi -= 2.5) { const s = solveFinger(B, L, C, r, rho, phi, drift, ds); if (s) return { a: s.a, phi, base, reach }; }
  return null;
}
const W = [['staff', 'R', .034 / (.263 / .70)], ['staff', 'L', .027 / (.263 / .70)], ['dagger', 'R', .019 / (.263 / .78)],
  ['chainsaw', 'R', .024 / (.263 / .62)], ['chainsaw', 'L', .015 / (.263 / .62)], ['longsword', 'R', .022 / (.25 / .62)], ['longsword', 'L', .021 / (.25 / .62)],
  ['shortbow', 'R', .008 / (.263 / .68)], ['shortbow', 'L', .033 / (.263 / .68)]];
const keys = ['idx', 'mid', 'rng', 'pky'];
for (const [id, side, r] of W) {
  const sgn = side === 'L' ? -1 : 1;
  console.log(`\n=== ${id} ${side} r=${r.toFixed(3)} (cz=-.334)`);
  keys.forEach((k, f) => {
    const j = H[side][k];
    const B = { x: -sgn * j[0][0], z: j[0][2] };
    const L = [d3(j[0], j[1]), d3(j[1], j[2]), d3(j[2], j[3])];
    const C = { x: .047 + r, z: -.334 };
    const drift = .02 * f - .042;
    const r1 = fingerAngles(B, L, C, r, drift, 1);
    if (!r1) console.log(`  ${k}: NULL`); else console.log(`  ${k}: base=${r1.base.toFixed(0)} reach=${r1.reach.toFixed(0)} phi=${r1.phi.toFixed(0)} ang=[${r1.a.map(x => x.toFixed(2)).join(', ')}]`);
  });
}