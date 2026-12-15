const fs = require("fs"), p = require("path");
const d = "F:/游戏开发区/02_塔防原型_浏览器版";
const h = fs.readFileSync(p.join(d, "index.html"), "utf8");
console.log("glbpack refs in index.html:", (h.match(/glbpack[^"']*/g) || []).join(",") || "(none)");
// scripts actually loaded by index.html
const srcs = [...h.matchAll(/<script src="([^"]+)"/g)].map(m => m[1]);
console.log("script tags:", srcs.length);
let total = 0;
const scriptSizes = [];
for (const s of srcs) {
  const f = s.split("?")[0];
  try { const sz = fs.statSync(p.join(d, f)).size; total += sz; scriptSizes.push([f, sz]); } catch (e) { scriptSizes.push([f, -1]); }
}
scriptSizes.sort((a, b) => b[1] - a[1]);
for (const x of scriptSizes.slice(0, 10)) console.log("  script", x[0].padEnd(36), (x[1] / 1024).toFixed(0) + " KB");
console.log("scripts total", (total / 1048576).toFixed(2), "MB");
// assets tree
console.log("== assets ==");
const walk = (sub, dep) => {
  const dir = p.join(d, sub);
  for (const f of fs.readdirSync(dir, { withFileTypes: true })) {
    const fp = p.join(dir, f.name);
    if (f.isDirectory()) { console.log("  [dir]", sub + "/" + f.name); if (dep > 0) walk(sub + "/" + f.name, dep - 1); }
    else console.log("  ", (sub + "/" + f.name).padEnd(46), (fs.statSync(fp).size / 1024).toFixed(0) + " KB");
  }
};
walk("assets", 2);
// which js files are referenced anywhere (rough): check glbpack usage
console.log("== glbpack references in js ==");
for (const f of fs.readdirSync(p.join(d, "js"))) {
  if (!f.endsWith(".js")) continue;
  const s = fs.readFileSync(p.join(d, "js", f), "utf8");
  if (s.includes("GLBPACK") || s.includes("glbpack")) console.log("  ", f, "mentions glbpack");
}