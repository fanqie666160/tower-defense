// 把 assets/tex 下的贴图（jpg/png）以 data URL 写进 assets/tex/texpack.js（file:// 双击打开时用）
// 用法: node tools/pack_tex.cjs
// 说明: 扫描 assets/tex 全部图片 → window.__TEX = { 'assets/tex/wall/albedo.jpg': 'data:image/jpeg;base64,...' }
//       js/pbr.js、js/texup.js 的 loadTex(url) 在 window.__TEX 里查得到就用 data URL（免 fetch/XHR）。
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const TEX_DIR = path.join(ROOT, 'assets', 'tex');
const OUT = path.join(TEX_DIR, 'texpack.js');
const MIME = { '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp' };

const obj = {};
let totalBytes = 0;
(function walk(dir) {
  for (const name of fs.readdirSync(dir).sort()) {
    const fp = path.join(dir, name);
    const st = fs.statSync(fp);
    if (st.isDirectory()) { walk(fp); continue; }
    const ext = path.extname(name).toLowerCase();
    if (!MIME[ext]) continue;
    const rel = path.relative(ROOT, fp).split(path.sep).join('/');
    const buf = fs.readFileSync(fp);
    totalBytes += buf.length;
    obj[rel] = 'data:' + MIME[ext] + ';base64,' + buf.toString('base64');
    console.log('[texpack] ' + rel + '  ' + buf.length + ' B -> ' + obj[rel].length + ' chars');
  }
})(TEX_DIR);

const out = '/* 自动生成（tools/pack_tex.cjs）：assets/tex 贴图的 data URL 打包，file:// 双击打开时供 js/pbr.js、js/texup.js 读取 */\nwindow.__TEX=' + JSON.stringify(obj) + ';\n';
fs.writeFileSync(OUT, out, 'utf8');
console.log('[texpack] files=' + Object.keys(obj).length + ' raw=' + (totalBytes / 1e6).toFixed(2) + 'MB  out=' + (out.length / 1e6).toFixed(2) + 'MB -> ' + path.relative(ROOT, OUT));