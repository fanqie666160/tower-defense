const { launch } = require("./_env.cjs");
const { startServer, stopServer } = require("./netrun.cjs");
const fs = require("fs");

const OUT = require("./_env.cjs").resolveOut("T09_标点与队友视点");
fs.mkdirSync(OUT, { recursive: true });
const ROOM = "t09_" + Date.now().toString().slice(-6);

(async () => {
  const srv = await startServer();
  const b = await launch({ headless: true });
  const errs = [];
  const mk = async () => {
    const p = await b.newPage({ viewport: { width: 1000, height: 600 } });
    p.on("pageerror", e => errs.push("PAGEERROR: " + String(e).slice(0, 160)));
    p.on("console", m => { if (m.type() === "error") errs.push("CONSOLE: " + m.text().slice(0, 160)); });
    return p;
  };
  try {
    const A = await mk(), B = await mk();
    await A.goto("http://127.0.0.1:8099/index.html?room=" + ROOM + "&host=1", { waitUntil: "domcontentloaded" });
    await B.goto("http://127.0.0.1:8099/index.html?room=" + ROOM, { waitUntil: "domcontentloaded" });
    await A.waitForTimeout(2500); await B.waitForTimeout(2500);
    for (const p of [A, B]) await p.evaluate(() => document.querySelector("#startBtn")?.click());
    await A.waitForTimeout(700);

    const kinds = await A.evaluate(() => window.CFG.ping.kinds);
    console.log("T09 KINDS:", JSON.stringify(kinds));
    if (!kinds || kinds.length !== 4) throw new Error("标点类型不是 4 种");

    // A 依次打 3 个标点
    for (let i = 0; i < 3; i++) {
      await A.evaluate(() => window.__audit.ping());
      await A.waitForTimeout(450);
    }
    await A.waitForTimeout(400);
    const aMarks = await A.evaluate(() => window.__audit.pings());
    const bSees = await B.evaluate(() => window.__audit.pings());
    console.log("T09 A_MARKS:", JSON.stringify(aMarks));
    console.log("T09 B_SEES:", JSON.stringify(bSees));
    if (aMarks.length !== 3) throw new Error("A 本地标点数应为 3，实际 " + aMarks.length);
    if (bSees.filter(m => m.owner === "ally").length !== 3) throw new Error("B 未看到 3 个队友标点");

    // 第 4 个 → 最旧的消失，仍为 3
    const before = aMarks.map(m => m.life);
    await A.evaluate(() => window.__audit.ping());
    await A.waitForTimeout(200);
    const after = await A.evaluate(() => window.__audit.pings());
    console.log("T09 AFTER_4TH:", JSON.stringify(after));
    if (after.length !== 3) throw new Error("超过 3 个未淘汰最旧，实际 " + after.length);

    // 8 游戏秒后全部消失（低帧环境下游戏时间慢于墙钟，多等一会儿）
    await A.waitForTimeout(20000);
    const gone = await A.evaluate(() => window.__audit.pings().length);
    console.log("T09 AFTER_TIMEOUT:", gone);
    if (gone !== 0) throw new Error("标点未在超时后消失，剩余 " + gone);

    // 队友倒地 → 屏幕边缘箭头（联机下队友 = 远端玩家）
    await B.evaluate(() => { window.__audit.raw.player.hp = 0; window.__audit.raw.player.down = true; });
    await A.waitForTimeout(1200);
    const arrow = await A.evaluate(() => {
      const el = document.getElementById("allyArrow");
      const d = document.getElementById("allyDist");
      return el ? { opacity: getComputedStyle(el).opacity, text: d ? d.textContent : "" } : null;
    });
    console.log("T09 ARROW:", JSON.stringify(arrow));
    if (!arrow || arrow.opacity === "0") throw new Error("队友倒地时未显示方向箭头");
    if (arrow.text.indexOf("倒地") < 0) throw new Error("箭头未显示倒地提示：" + arrow.text);

    await A.screenshot({ path: OUT + "\\T09_标点与箭头.png" });
    console.log("ERRORS:", errs.length ? errs.slice(0, 6) : "none");
    if (errs.length) throw new Error("页面报错");
  } finally {
    await b.close();
    await stopServer(srv);
  }
})().catch(e => { console.error("FATAL:", e.message); process.exit(1); });
