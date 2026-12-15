const { launch } = require("./_env.cjs");
const { startServer, stopServer } = require("./netrun.cjs");
const fs = require("fs");

const OUT = require("./_env.cjs").resolveOut("T08_预测塔与裁决");
fs.mkdirSync(OUT, { recursive: true });
const ROOM = "t08_" + Date.now().toString().slice(-6);

(async () => {
  const srv = await startServer();
  const b = await launch({ headless: true });
  const errs = [];
  const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
  p.on("pageerror", e => errs.push("PAGEERROR: " + String(e).slice(0, 160)));
  p.on("console", m => { if (m.type() === "error") errs.push("CONSOLE: " + m.text().slice(0, 160)); });
  try {
    // 单客户端当主机：必须带 host=1，否则只当客人在等别人建房
    await p.goto("http://127.0.0.1:8099/index.html?room=" + ROOM + "&host=1", { waitUntil: "domcontentloaded" });
    await p.waitForTimeout(2400);
    await p.evaluate(() => { const el = document.querySelector("#startBtn") || document.querySelector("button"); if (el) el.click(); });
    await p.waitForTimeout(600);

    // NET 卡适配：联机新开局链路 = startBtn → 武器三选一 → 流派双选 → onCommit → RUNMAP.begin
    // 选完才会 Net.start(true) → 服务端 rm.started=true → stepRoom 才推进 buildCd（T08 的
    // 「连发触发冷却→等 9s 过期再放」依赖这个递减，没 started 会永远 OnCooldown）
    for (let i = 0; i < 30; i++) {
      const st = await p.evaluate(() => {
        const a = window.__audit;
        if (a.weaponDraftOpen && a.weaponDraftOpen()) { a.pickWeapon("rifle"); return "pick"; }
        if (a.state().phase === "ally") { a.pickAllySchool(0); return "school"; }
        return a.state().phase;
      });
      if (st === "combat" || st === "prep") break;
      await p.waitForTimeout(500);
    }

    await p.evaluate(() => {
      window.__rejects = [];
      window.Net.on("placeReject", m => window.__rejects.push(m.reason));
    });

    // 1) 超距 + 2) 合法 + 3) 连发触发冷却
    await p.evaluate(() => {
      window.Net.send({ type: "placeTower", reqId: "x1", towerType: "mg", x: 999, z: 999, yaw: 0 });
      window.Net.send({ type: "placeTower", reqId: "x2", towerType: "mg", x: 2, z: 8, yaw: 0 });
      window.Net.send({ type: "placeTower", reqId: "x3", towerType: "mg", x: 4, z: 8, yaw: 0 });
    });
    await p.waitForTimeout(1200);
    const rej = await p.evaluate(() => window.__rejects.slice());
    console.log("T08 REJECTS:", JSON.stringify(rej));
    if (rej[0] !== "TooFarFromPlayer") throw new Error("x1 应为 TooFarFromPlayer，实际 " + rej[0]);
    if (rej[1] !== "OnCooldown") throw new Error("x3 应为 OnCooldown，实际 " + rej[1]);

    const afterLegal = await p.evaluate(() => ({ towers: window.__audit.state().towers, ghosts: window.__audit.net().ghosts }));
    console.log("T08 AFTER_LEGAL:", JSON.stringify(afterLegal));
    if (afterLegal.towers < 1) throw new Error("合法请求未生成塔");

    // 4) 等冷却结束后走幽灵预测：请求发出后同一帧应看到半透明幽灵塔
    await p.waitForTimeout(9500);
    const g1 = await p.evaluate(() => {
      const ok = window.__audit.placeRequest("flame", -3, 8);
      return { ok, g: window.__audit.net().ghosts, t: window.__audit.state().towers };
    });
    console.log("T08 GHOST_NOW:", JSON.stringify(g1));
    if (!g1.ok || g1.g < 1) throw new Error("未生成幽灵塔");
    await p.screenshot({ path: OUT + "\\T08_幽灵塔.png" });

    await p.waitForTimeout(900);
    const g2 = await p.evaluate(() => ({ g: window.__audit.net().ghosts, t: window.__audit.state().towers,
      lastId: (window.__audit.raw.towers.slice(-1)[0] || {}).netId }));
    console.log("T08 GHOST_PROMOTED:", JSON.stringify(g2));
    if (g2.g !== 0) throw new Error("幽灵塔未转正");
    if (!g2.lastId) throw new Error("转正后未绑定服务器 id");

    // 5) 超距幽灵 → 闪红消失 + 中文提示
    // NET 卡适配：placeRequest 不走本地冷却，「放置冷却中」其实是服务端 OnCooldown 拒绝
    // （GHOST_NOW 转正时服务端把 buildCd 置 9）——要等的是服务端 cd 过期，固定 12s（9s + tick 余量）
    await p.waitForTimeout(12000);
    await p.evaluate(() => { window.__audit.placeRequest("flame", 999, 999); });
    await p.waitForTimeout(700);
    const bad = await p.evaluate(() => ({ g: window.__audit.net().ghosts, toast: document.getElementById("toast").textContent }));
    console.log("T08 REJECT_GHOST:", JSON.stringify(bad));
    if (bad.g !== 0) throw new Error("被拒的幽灵塔未移除");
    if (bad.toast.indexOf("距离太远") < 0) throw new Error("未显示中文拒绝提示：" + bad.toast);
    await p.screenshot({ path: OUT + "\\T08_拒绝提示.png" });

    console.log("ERRORS:", errs.length ? errs.slice(0, 6) : "none");
    if (errs.length) throw new Error("页面报错");
  } finally {
    await b.close();
    await stopServer(srv);
  }
})().catch(e => { console.error("FATAL:", e.message); process.exit(1); });
