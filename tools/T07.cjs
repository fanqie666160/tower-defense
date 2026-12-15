const { launch } = require("./_env.cjs");
const { startServer, stopServer } = require("./netrun.cjs");
const fs = require("fs");

const OUT = require("./_env.cjs").resolveOut("T07_联机服务端");
fs.mkdirSync(OUT, { recursive: true });
const ROOM = "t07_" + Date.now().toString().slice(-6);

(async () => {
  const srv = await startServer();
  const b = await launch({ headless: true });
  const errs = [];
  const mk = async () => {
    const p = await b.newPage({ viewport: { width: 960, height: 540 } });
    p.on("pageerror", e => errs.push("PAGEERROR: " + String(e).slice(0, 160)));
    p.on("console", m => { if (m.type() === "error") errs.push("CONSOLE: " + m.text().slice(0, 160)); });
    return p;
  };
  try {
    const A = await mk(), B = await mk();
    // 现行 URL 协议：?room=X&host=1 建房，?room=X 加入。两边都带 room 不带 host 会互相等
    await A.goto("http://127.0.0.1:8099/index.html?room=" + ROOM + "&host=1", { waitUntil: "domcontentloaded" });
    await B.goto("http://127.0.0.1:8099/index.html?room=" + ROOM, { waitUntil: "domcontentloaded" });
    await A.waitForTimeout(2500);
    await B.waitForTimeout(2500);
    for (const p of [A, B]) {
      await p.evaluate(() => { const el = document.querySelector("#startBtn") || document.querySelector("button"); if (el) el.click(); });
    }
    await A.waitForTimeout(700);

    // NET 卡适配：联机新开局链路 = startBtn → 武器三选一 → 流派双选 → onCommit → 节点地图首节点
    // settle → nodeStart 服务端开波。两页都要各自选完（服务端按 weaponId 查权威伤害）。
    for (let i = 0; i < 30; i++) {
      const sts = await Promise.all([A, B].map(p => p.evaluate(() => {
        const a = window.__audit;
        if (a.weaponDraftOpen && a.weaponDraftOpen()) { a.pickWeapon("rifle"); return "pick"; }
        if (a.state().phase === "ally") { a.pickAllySchool(0); return "school"; }
        return a.state().phase;
      })));
      if (sts.every(s => s === "combat")) break;
      await A.waitForTimeout(500);
    }

    const a = await A.evaluate(() => window.__audit.net());
    const bb = await B.evaluate(() => window.__audit.net());
    const modes = await Promise.all([A, B].map(p => p.evaluate(() => window.__audit.raw.mode)));
    console.log("T07 A:", JSON.stringify(a));
    console.log("T07 B:", JSON.stringify(bb));
    console.log("T07 MODES:", JSON.stringify(modes));
    if (!a.connected || !bb.connected) throw new Error("未连上权威服");
    if (a.id === bb.id) throw new Error("两人拿到同一 playerId");

    await A.evaluate(() => window.__audit.teleport(10, 10));
    await A.waitForTimeout(900);
    const seen = await B.evaluate(() => window.__audit.raw.remotePlayers);
    console.log("T07 PEER_SEEN:", JSON.stringify(seen));
    const keys = Object.keys(seen || {});
    if (!keys.length) throw new Error("B 看不到远端玩家");
    const px = seen[keys[0]].x, pz = seen[keys[0]].z;
    if (Math.abs(px - 10) > 0.5 || Math.abs(pz - 10) > 0.5) throw new Error("远端坐标未同步，实际 " + px + "," + pz);

    await B.waitForTimeout(6000);
    const en = await B.evaluate(() => ({
      serverWave: window.__audit.raw.wave,
      localEnemies: window.__audit.raw.enemies.length,
      netEnemies: Object.keys(window.__audit.raw.netEnemies).length,
      core: window.__audit.state().core,
      tick: window.__audit.net().tick,
      firstHasNetId: !!(window.__audit.raw.enemies[0] && window.__audit.raw.enemies[0].netId)
    }));
    console.log("T07 SERVER_DRIVEN:", JSON.stringify(en));
    if (en.tick <= 0) throw new Error("未收到快照");
    if (en.localEnemies === 0) throw new Error("服务器未驱动怪物");
    if (!en.firstHasNetId) throw new Error("怪物不是快照生成的（本地刷新未关闭）");

    await A.screenshot({ path: OUT + "\\T07_A.png" });
    await B.screenshot({ path: OUT + "\\T07_B.png" });
    console.log("ERRORS:", errs.length ? errs.slice(0, 6) : "none");
    if (errs.length) throw new Error("页面报错");
  } finally {
    await b.close();
    await stopServer(srv);
  }
})().catch(e => { console.error("FATAL:", e.message); process.exit(1); });
