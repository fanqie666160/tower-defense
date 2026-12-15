/* serve_detach.cjs —— 以脱离父进程的方式启动本地静态服务器（tools/serve.cjs），关掉终端也不会停
 * 用法：node tools/serve_detach.cjs [端口，默认 8099]
 */
const { spawn } = require("child_process");
const path = require("path");
const fs = require("fs");

const port = String(process.argv[2] || "8099");
const root = path.resolve(__dirname, "..");
const logPath = path.join(root, "验收输出", "serve_" + port + ".log");
try { fs.mkdirSync(path.dirname(logPath), { recursive: true }); } catch (e) {}
const out = fs.openSync(logPath, "a");
const child = spawn(process.execPath, [path.join(__dirname, "serve.cjs"), port], {
  cwd: root, detached: true, windowsHide: true, stdio: ["ignore", out, out]
});
child.unref();
console.log("STARTED pid=" + child.pid + " port=" + port + " log=" + logPath);