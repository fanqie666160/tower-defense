/* tools/build_postfx.cjs —— 把 three r170 examples 的 AO/SMAA Pass 打成"全局版" lib/postfx.global.js
 *
 * 背景：本项目用 lib/three.global.js（<script> 全局 THREE，非 ES module），其里只有
 *       EffectComposer / RenderPass / ShaderPass / UnrealBloomPass / OutputPass，没有 SSAO/GTAO/SMAA。
 * 做法：lib/postfx_src/ 下已放好官方 three r170 的 postprocessing / shaders / math / utils 源码（MIT）。
 *       esbuild 打包时把 `from 'three'` 别名到一个动态生成的 shim（从 window.THREE 取同名导出），
 *       这样 Pass 内部 `new Color()` / `HalfFloatType` 等拿到的就是全局 THREE 的同一批类，不重复打包 three 核心。
 * 跑法：node tools/build_postfx.cjs
 *   需要 esbuild：设置 ESBUILD_DIR=<含 node_modules/esbuild 的目录>，或全局可 require('esbuild')
 * 产物：lib/postfx.global.js（IIFE，执行后挂 window.PostFX = { Pass, FullScreenQuad, SSAOPass, GTAOPass, SMAAPass }）
 */
const fs = require("fs");
const path = require("path");
const os = require("os");

const PROJECT = path.resolve(__dirname, "..");
const SRC = path.join(PROJECT, "lib", "postfx_src");
const OUT = path.join(PROJECT, "lib", "postfx.global.js");

function loadEsbuild() {
  const dirs = [process.env.ESBUILD_DIR, path.join(PROJECT, "node_modules")].filter(Boolean);
  for (const d of dirs) {
    try { return require(path.join(d, "node_modules", "esbuild")); } catch (_) {}
    try { return require(path.join(d, "esbuild")); } catch (_) {}
  }
  return require("esbuild");
}

function walk(dir, out) {
  for (const f of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, f.name);
    if (f.isDirectory()) walk(p, out);
    else if (/\.js$/.test(f.name)) out.push(p);
  }
  return out;
}

function collectNames() {
  const names = new Set();
  for (const f of walk(SRC, [])) {
    const s = fs.readFileSync(f, "utf8");
    const re = /import\s*\{([\s\S]*?)\}\s*from\s*['"]three['"]/g;
    let m;
    while ((m = re.exec(s))) {
      for (const part of m[1].split(",")) {
        const nm = part.trim().split(/\s+as\s+/)[0].trim();
        if (nm) names.add(nm);
      }
    }
  }
  return Array.from(names).sort();
}

(async () => {
  const esbuild = loadEsbuild();
  const names = collectNames();
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "postfx-"));
  const shim = path.join(tmp, "three-shim.js");
  let shimSrc = "const T = globalThis.THREE;\nexport default T;\n";
  for (const n of names) shimSrc += "export const " + n + " = T." + n + ";\n";
  fs.writeFileSync(shim, shimSrc);

  const entry = path.join(tmp, "entry.js");
  fs.writeFileSync(entry, [
    "import { Pass, FullScreenQuad } from '" + path.join(SRC, "postprocessing", "Pass.js").replace(/\\/g, "/") + "';",
    "import { SSAOPass } from '" + path.join(SRC, "postprocessing", "SSAOPass.js").replace(/\\/g, "/") + "';",
    "import { GTAOPass } from '" + path.join(SRC, "postprocessing", "GTAOPass.js").replace(/\\/g, "/") + "';",
    "import { SMAAPass } from '" + path.join(SRC, "postprocessing", "SMAAPass.js").replace(/\\/g, "/") + "';",
    "window.PostFX = { Pass, FullScreenQuad, SSAOPass, GTAOPass, SMAAPass };"
  ].join("\n"));

  const r = await esbuild.build({
    entryPoints: [entry],
    bundle: true,
    format: "iife",
    minify: true,
    legalComments: "none",
    target: ["es2020"],
    alias: { three: shim },
    outfile: OUT,
    logLevel: "warning"
  });
  if (r.errors.length) { console.error(r.errors); process.exit(1); }
  const kb = (fs.statSync(OUT).size / 1024).toFixed(1);
  console.log("[build_postfx] names=" + names.length + " -> " + OUT + " (" + kb + " KB)");
})().catch(function (e) { console.error("[build_postfx] failed:", e.message); process.exit(1); });