/* 一次性补丁：initRenderer 增加 WebGL 创建降级重试 + 可读中文诊断 */
const fs = require("fs");
const path = require("path");
const root = path.resolve(__dirname, "..");
const fp = path.join(root, "js", "main.js");
let s = fs.readFileSync(fp, "utf8");
const eol = s.includes("\r\n") ? "\r\n" : "\n";
const L = arr => arr.join(eol);

const old1 = L([
  "  function initRenderer() {",
  "    try {",
  "      renderer = new T.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });",
  "    } catch (e) {",
  "      D.fatal.textContent = '无法创建 WebGL 渲染器：' + e.message + '\\n请使用支持 WebGL 的浏览器（Chrome / Edge）。';",
  "      D.fatal.classList.remove('hidden');",
  "      throw e;",
  "    }",
]);
const new1 = L([
  "  // 2026-12-18：WebGL 创建兜底 —— 部分内置浏览器/关硬件加速的浏览器对 powerPreference:'high-performance' 或 antialias 直接拒绝，",
  "  // 这里逐个降级重试；全失败时给出可读的中文诊断（而不是把英文堆栈糊在屏幕上）。",
  "  function createRendererSafe() {",
  "    const variants = [",
  "      { antialias: true, powerPreference: 'high-performance' },",
  "      { antialias: true, powerPreference: 'default' },",
  "      { antialias: false, powerPreference: 'default' },",
  "      { antialias: false }",
  "    ];",
  "    let lastErr = null;",
  "    for (let i = 0; i < variants.length; i++) {",
  "      try { return new T.WebGLRenderer(variants[i]); } catch (e) { lastErr = e; }",
  "    }",
  "    let diag = 'unknown';",
  "    try {",
  "      const c = document.createElement('canvas');",
  "      const g2 = c.getContext('webgl2');",
  "      const g1 = g2 ? null : c.getContext('webgl');",
  "      diag = g2 ? 'webgl2-ok' : (g1 ? 'webgl1-only' : 'no-webgl');",
  "    } catch (e) { diag = 'probe-err'; }",
  "    let hint;",
  "    if (diag === 'no-webgl') hint = '当前浏览器没有可用的 WebGL（通常是「使用图形加速/硬件加速」被关闭，或内置浏览器裁剪了图形能力）。\\n请改用 Edge / Chrome 打开本页面（或在浏览器设置里开启硬件加速后重启浏览器）。';",
  "    else if (diag === 'webgl1-only') hint = '当前浏览器只支持 WebGL 1，本游戏渲染器（three r170）需要 WebGL 2。\\n请改用新版 Edge / Chrome 打开本页面。';",
  "    else hint = 'WebGL 上下文创建失败（GPU 不可用或被其它 3D 页面占满）。\\n可尝试刷新页面、关闭其它 3D/视频页面，或改用 Edge / Chrome 打开。';",
  "    const err = new Error(hint);",
  "    err.__fatalMsg = '无法创建 WebGL 渲染器（诊断：' + diag + '）\\n' + hint + (lastErr ? '\\n\\n原始错误：' + lastErr.message : '');",
  "    throw err;",
  "  }",
  "",
  "  function initRenderer() {",
  "    renderer = createRendererSafe();",
]);
const old2 = L([
  "  } catch (e) {",
  "    D.fatal.textContent = '游戏初始化失败：\\n' + (e && e.stack || e);",
  "    D.fatal.classList.remove('hidden');",
  "    console.error(e);",
  "  }",
]);
const new2 = L([
  "  } catch (e) {",
  "    D.fatal.textContent = (e && e.__fatalMsg) ? ('游戏初始化失败：\\n' + e.__fatalMsg) : ('游戏初始化失败：\\n' + (e && e.stack || e));",
  "    D.fatal.classList.remove('hidden');",
  "    console.error(e);",
  "  }",
]);
let ok = true;
for (const [o, n, name] of [[old1, new1, "initRenderer"], [old2, new2, "fatal"]] ) {
  const cnt = s.split(o).length - 1;
  console.log(name, "matches", cnt);
  if (cnt !== 1) { ok = false; continue; }
  s = s.replace(o, n);
}
if (!ok) { console.error("PATCH ABORT"); process.exit(1); }
fs.writeFileSync(fp, s, "utf8");
console.log("main.js patched, len", s.length);

// index.html 版本号 bump：main.js v=20261218r2a -> 20261218r2b
const ih = path.join(root, "index.html");
let h = fs.readFileSync(ih, "utf8");
const before = h;
h = h.replace("js/main.js?v=20261218r2a", "js/main.js?v=20261218r2b");
console.log("index main.js bump", before !== h);
if (before !== h) fs.writeFileSync(ih, h, "utf8");