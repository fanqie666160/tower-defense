// 公共环境适配：自动探测 playwright + 输出目录锚定到项目内（彻底盘符无关）
// 换电脑 / 移动硬盘插到任何盘符，本目录脚本都不需要改一行。
const path = require("path");
const fs = require("fs");

const PROJECT = path.resolve(__dirname, "..");

// 探测 chromium：按优先级找 playwright-core / playwright，只认项目内或全局，无硬编码盘符
function loadChromium() {
  const names = ["playwright-core", "playwright"];
  const roots = [
    path.join(PROJECT, ".verify", "node_modules"),
    path.join(PROJECT, "node_modules"),
    path.join(__dirname, "node_modules"),
    "" // 交给全局 NODE_PATH
  ];
  for (const name of names) {
    for (const root of roots) {
      const spec = root ? path.join(root, name) : name;
      try {
        const mod = require(spec);
        if (mod && mod.chromium) return mod.chromium;
      } catch (_) { /* 继续找下一个 */ }
    }
  }
  throw new Error(
    "[_env] 未找到 playwright。请在本目录执行：npm i playwright-core --no-save\n" +
    "（验收脚本需要它；游戏本身运行不需要）"
  );
}

const chromium = loadChromium();

// 自动探测系统浏览器（Edge/Chrome），playwright-core 无自带内核时用它
function findBrowser() {
  const candidates = [
    "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
    "C:/Program Files/Microsoft/Edge/Application/msedge.exe",
    "C:/Program Files/Google/Chrome/Application/chrome.exe",
    "C:/Program Files (x86)/Google/Chrome/Application/chrome.exe"
  ];
  return candidates.find(p => { try { return fs.existsSync(p); } catch (_) { return false; } }) || null;
}

// 统一 launch：有系统浏览器就注入 executablePath（playwright / playwright-core 都适用）
function launch(options) {
  const opts = Object.assign({}, options || {});
  const exe = findBrowser();
  if (exe && !opts.executablePath) opts.executablePath = exe;
  if (!opts.args) opts.args = ["--no-sandbox", "--use-gl=swiftshader"];
  return chromium.launch(opts);
}

// 输出目录统一锚定到项目内 验收输出/<name>
// WB_VERIFY_OUT 可覆盖根目录（回归遇到 Windows 文件占用时指向临时目录，不改游戏代码）
function outDir(name) {
  const root = process.env.WB_VERIFY_OUT ? path.resolve(process.env.WB_VERIFY_OUT) : path.join(PROJECT, "验收输出");
  const dir = path.join(root, name || "misc");
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

// 兼容旧脚本写死的绝对路径：只取最后一段目录名，重定向到项目内
function resolveOut(legacyPath) {
  if (typeof legacyPath !== "string" || !legacyPath.trim()) return outDir("misc");
  const name = legacyPath.replace(/\\/g, "/").replace(/\/+$/, "").split("/").pop() || "misc";
  return outDir(name);
}

module.exports = { chromium, launch, outDir, resolveOut, PROJECT };
