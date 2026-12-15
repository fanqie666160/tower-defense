// _grip_bake_diff.cjs <新烘焙的 js> [keys...] —— 比对 js/grip_baked.js 与重新烘焙的结果是否逐顶点一致
// 用法：node tools\_grip_bake_diff.cjs "%TEMP%\grip_baked_shortbow_check.js" shortbowL shortbowR
const fs = require('fs'); const path = require('path');
function load(p) { const w = {}; new Function('window', fs.readFileSync(p, 'utf8'))(w); return w.GRIP_BAKED; }
const cur = load(path.join(__dirname, '..', 'js', 'grip_baked.js'));
const neu = load(process.argv[2]);
const keys = process.argv.slice(3).length ? process.argv.slice(3) : Object.keys(neu);
let bad = 0;
for (const k of keys) {
  const x = cur[k], y = neu[k];
  if (!x || !y) { console.log(k, 'MISSING', !!x, !!y); bad++; continue; }
  let maxd = 0, n = 0;
  const L = Math.min(x.p.length, y.p.length);
  for (let i = 0; i < L; i++) { const d = Math.abs(x.p[i] - y.p[i]); if (d > maxd) maxd = d; if (d > 1e-6) n++; }
  const same = x.p.length === y.p.length && JSON.stringify(x.idx) === JSON.stringify(y.idx)
    && JSON.stringify(x.w) === JSON.stringify(y.w) && JSON.stringify(x.uv) === JSON.stringify(y.uv);
  if (!same || maxd > 1e-4) bad++;
  console.log(k, 'verts', x.p.length / 3, y.p.length / 3, 'maxDiff', +maxd.toFixed(6), 'nDiff', n,
    'idx/w/uv 一致', same, maxd <= 1e-4 && same ? 'PASS' : 'DIFF');
}
console.log(bad ? 'DIFF ' + bad : 'ALL_SAME');
