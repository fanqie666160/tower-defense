// 联机类任务的验收辅助：由验收脚本自己拉起权威服，跑完即关，避免残留进程
const { spawn } = require("child_process");
const path = require("path");

function startServer() {
  return new Promise((resolve, reject) => {
    const cwd = path.resolve(__dirname, "..");
    const p = spawn(process.execPath, ["server/index.js"], { cwd, stdio: ["ignore", "pipe", "pipe"] });
    let ok = false;
    const timer = setTimeout(() => { if (!ok) { try { p.kill(); } catch (_) {} reject(new Error("权威服启动超时")); } }, 10000);
    p.stdout.on("data", (d) => {
      const s = String(d);
      if (!ok && s.indexOf("listening") >= 0) { ok = true; clearTimeout(timer); resolve(p); }
    });
    p.stderr.on("data", (d) => { const s = String(d).trim(); if (s) console.error("[server-err]", s); });
    p.on("exit", (c) => { if (!ok) { clearTimeout(timer); reject(new Error("权威服退出，code=" + c)); } });
  });
}

function stopServer(p) {
  return new Promise((res) => {
    if (!p) return res();
    p.once("exit", () => res());
    try { p.kill(); } catch (_) { res(); }
    setTimeout(res, 1500);
  });
}

module.exports = { startServer, stopServer };
