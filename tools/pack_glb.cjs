// 把 assets 下的 glb 以 base64 写进 js/glbpack.js（file:// 双击打开时用的内置模型包）
// 用法: node tools/pack_glb.cjs <packKey>=<glb相对路径> [<packKey>=<glb相对路径> ...]
//   例: node tools/pack_glb.cjs longsword=assets/weapons/longsword_crystal.glb
// 说明: 只增/改指定 key，其余 key 原样保留；先备份到 %TEMP% 再写回；输出 UTF-8 无 BOM，单行 window.__GLB={...};
const fs = require('fs');
const path = require('path');
const os = require('os');

const ROOT = path.resolve(__dirname, '..');
const PACK = path.join(ROOT, 'js', 'glbpack.js');
const args = process.argv.slice(2);
if (!args.length) { console.error('usage: node tools/pack_glb.cjs key=relpath.glb [...]'); process.exit(1); }

const raw = fs.readFileSync(PACK, 'utf8');
const a = raw.indexOf('{'), b = raw.lastIndexOf('}');
if (a < 0 || b < a || !/^\s*window\.__GLB\s*=/.test(raw)) { console.error('glbpack.js 结构不符合预期'); process.exit(1); }
const obj = JSON.parse(raw.slice(a, b + 1));
const before = Object.keys(obj).length;

for (const it of args) {
  const i = it.indexOf('=');
  if (i < 0) { console.error('bad arg: ' + it); process.exit(1); }
  const key = it.slice(0, i).trim();
  const rel = it.slice(i + 1).trim();
  const fp = path.resolve(ROOT, rel);
  if (!fs.existsSync(fp)) { console.error('missing: ' + fp); process.exit(1); }
  const buf = fs.readFileSync(fp);
  if (buf.length < 12 || buf.readUInt32LE(0) !== 0x46546C67) { console.error('not a glb: ' + fp); process.exit(1); }
  const oldLen = obj[key] ? obj[key].length : 0;
  obj[key] = buf.toString('base64');
  console.log(`[pack] ${key}: ${buf.length} B -> b64 ${obj[key].length} chars (old ${oldLen})  <- ${rel}`);
}

const bak = path.join(os.tmpdir(), 'glbpack_backup_' + Date.now() + '.js');
fs.copyFileSync(PACK, bak);
const out = 'window.__GLB=' + JSON.stringify(obj) + ';';
fs.writeFileSync(PACK, out, 'utf8');
console.log(`[pack] keys ${before} -> ${Object.keys(obj).length}, file ${raw.length} -> ${out.length} chars, backup ${bak}`);
console.log('[pack] keys: ' + Object.keys(obj).join(', '));