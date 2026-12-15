// NET · 联机同步卡验收（四笔一起清）
// ① assistHit/协同处决（服务端裁决 → 客户端表现） ② 节点地图联机（host 选路 → nodeStart 双端驱动）
// ③ 流派/词条/新怪同步（loadout → peerSchool）    ④ 军械库 meta 联机共享（取更高）
// 模式：页面 A(host) + node WS guest —— 混合双端，比双页面更可控（guest 消息可精确编排）
const { launch } = require("./_env.cjs");
const { startServer, stopServer } = require("./netrun.cjs");
const WebSocket = require("../server/node_modules/ws");

const ROOM = "NT" + Date.now().toString().slice(-5);   // 服务端房号规则：3-8 位大写字母数字
let pass = 0, fail = 0;
function ok(cond, name, detail) {
  if (cond) { pass++; console.log("PASS", name, detail == null ? "" : JSON.stringify(detail)); }
  else { fail++; console.log("FAIL", name, detail == null ? "" : JSON.stringify(detail)); }
}
const sleep = ms => new Promise(r => setTimeout(r, ms));

// node 侧 guest 客户端（同 net_smoke 的 client 封装）
function guestClient(url) {
  const ws = new WebSocket(url);
  const box = { ws, msgs: [], waiters: [], id: null };
  ws.on("open", () => console.log("[guest] ws open"));
  ws.on("close", (c) => console.log("[guest] ws close", c));
  ws.on("error", (e) => console.log("[guest] ws error", String(e).slice(0, 120)));
  ws.on("message", raw => {
    let m; try { m = JSON.parse(raw); } catch { return; }
    console.log("[guest] <-", m.type);
    box.msgs.push(m);
    for (let i = box.waiters.length - 1; i >= 0; i--) {
      const w = box.waiters[i];
      if (m.type === w.type && (!w.filter || w.filter(m))) { box.waiters.splice(i, 1); w.resolve(m); }
    }
  });
  box.wait = (type, filter, timeout = 8000) => new Promise((resolve, reject) => {
    const found = box.msgs.find(m => m.type === type && (!filter || filter(m)));
    if (found) { resolve(found); return; }
    const t = setTimeout(() => reject(new Error("wait timeout: " + type)), timeout);
    box.waiters.push({ type, filter, resolve: m => { clearTimeout(t); resolve(m); } });
  });
  box.send = m => ws.send(JSON.stringify(m));
  return box;
}

(async () => {
  const srv = await startServer();
  const b = await launch({ headless: true });
  const errs = [];
  try {
    const A = await b.newPage({ viewport: { width: 960, height: 540 } });
    A.on("pageerror", e => errs.push("PAGEERROR: " + String(e).slice(0, 160)));
    A.on("console", m => { if (m.type() === "error") errs.push("CONSOLE: " + m.text().slice(0, 160)); });
    await A.goto("http://127.0.0.1:8099/index.html?room=" + ROOM + "&host=1", { waitUntil: "domcontentloaded" });
    await A.waitForTimeout(2200);

    // guest：node 直连加入
    const netPre = await A.evaluate(() => window.__audit.net());
    console.log("[host-page] net =", JSON.stringify(netPre), "status =", netPre.status);
    const g = guestClient("ws://127.0.0.1:8100");
    await sleep(400);
    g.send({ type: "join", room: ROOM, name: "队友小G" });
    const welcome = await new Promise((resolve, reject) => {
      const t = setTimeout(() => reject(new Error("wait timeout: welcome")), 8000);
      g.wait("welcome").then(m => { clearTimeout(t); resolve(m); }).catch(() => {});
      g.wait("joinFail").then(m => { clearTimeout(t); reject(new Error("joinFail: " + JSON.stringify(m))); }).catch(() => {});
    });
    g.id = welcome.playerId;
    await sleep(900);

    // ---------- 【1】联机基础 ----------
    const net1 = await A.evaluate(() => window.__audit.net());
    ok(net1.connected && net1.remote >= 1, "NET【1】：host 页面连上权威服且看到 guest", net1);
    ok(!!g.id, "NET【1】：guest node 客户端入房", { id: g.id });

    // ---------- 【3】NET ③：loadout → peerSchool ----------
    g.send({ type: "loadout", weaponDamageMul: 1.3, towerDamageMul: 1.15, school: "arcane" });
    await sleep(600);
    const nm3 = await A.evaluate(() => window.__audit.netMeta());
    ok(nm3.peerSchool === "arcane", "NET【3】：guest 流派上报 → host 收 peerSchool 并记录", nm3);

    // ---------- 【4】NET ②：联机开局走 nodeMode（不自动开波） ----------
    // host 进战斗：restartBtn → 武器选择 → pickWeapon（联机分支：weapon 上报 + Net.start(true)）
    let inCombat = false, lastSt = null;
    for (let i = 0; i < 30 && !inCombat; i++) {
      const st = await A.evaluate(() => {
        const a = window.__audit, S = a.raw;
        S.core.hp = 100;
        if (S.mode !== "playing") { const btn = document.querySelector("#startBtn"); if (btn) btn.click(); }
        return { phase: a.state().phase, mode: S.mode, draft: a.weaponDraftOpen() };
      });
      lastSt = st;
      if (st.mode === "playing" && st.draft) {
        await A.evaluate(() => window.__audit.pickWeapon("rifle"));
        await A.waitForTimeout(600);
        continue;
      }
      if (st.mode === "playing" && st.phase === "ally")
        await A.evaluate(() => window.__audit.pickAllySchool(0));
      if (st.mode === "playing" && st.phase === "combat") inCombat = true;
      await A.waitForTimeout(400);
    }
    ok(inCombat, "NET【4】：host 联机进战斗（pickWeapon → 流派 → combat）", { inCombat, lastSt });
    const started = await g.wait("started");
    ok(!!started, "NET【4】：guest 收 started（nodeMode 开局）", started);
    // started 本身不开波：取 started 之前最近一条快照，enemies 必须为 0
    // （started 后的怪都来自 nodeStart 驱动——后面 nodeStart 广播 + 12 只全刷出可证）
    const stIdx = g.msgs.findIndex(m => m.type === "started");
    const preSnap = g.msgs.slice(0, stIdx).reverse().find(m => m.type === "snapshot");
    ok(preSnap && preSnap.enemies.length === 0, "NET【4】：nodeMode 下 started 不自动开波（started 前无怪）",
      { enemies: preSnap ? preSnap.enemies.length : "?" });

    // ---------- 【4】NET ②：host 选路 → nodeStart 双端驱动 ----------
    // 流程：pickAllySchool(0) → SCHOOL.onCommit → RUNMAP.begin()（生成地图 + netSendMapSeed + 首节点 settle）
    const mapSeed = await g.wait("mapSeed");
    ok(!!mapSeed.seed, "NET【4】：host 开局同步地图种子给队友（mapSeed）", { seed: mapSeed.seed });
    // 首节点 settle → netNodeStart → 服务端广播 nodeStart → 双端统一开波
    const ns = await g.wait("nodeStart", m => m.nodeType === "combat" || m.nodeType === "elite", 10000);
    ok(ns && ns.count >= 1, "NET【4】：host 选路 → guest 收 nodeStart 广播", ns);
    // host 本地按 nodeStart 参数刷怪（统一消费路径；interval 间隔刷完需等待）
    let en4 = null;
    for (let i = 0; i < 20; i++) {
      await A.waitForTimeout(500);
      const st = await A.evaluate(() => window.__audit.state());
      if (st.enemies >= ns.count) { en4 = st; break; }
    }
    ok(en4 && en4.enemies === ns.count, "NET【4】：host 本地按 nodeStart 参数刷怪（统一开波路径）",
      { enemies: en4 ? en4.enemies : "?", expect: ns.count });

    // ---------- 【1】NET ①：协同处决（guest + host 双命中 → 服务端裁决 → host 表现） ----------
    // guest 先命中
    const target = g.msgs.filter(m => m.type === "snapshot").pop().enemies[0];
    g.send({ type: "shoot", weaponId: "rifle", ox: 0, oy: 1.5, oz: 10, dx: 0, dy: 0, dz: -1, targetId: target.id });
    await sleep(150);
    // host 命中同一只（走页面真实武器命中路径：直接调 audit 的命中入口太绕，用服务端 shoot 也行——
    // 但 host 的表现断言是重点，用页面 shoot 需要瞄准。这里改用 node guest 当第一人、host 用 audit 强制命中第二人）
    const h2 = await A.evaluate(id => window.__audit.simAlliesHit
      ? (() => { const list = window.__audit.raw.enemies.filter(e => !e.dead && e.netId === id); return list.length ? "found" : "missing"; })()
      : "no-sim", target.id);
    // host 用真实武器命中路径：coop noteHit 由 damageEnemy 武器分支调用；单机 AI 命中即该路径。
    // 联机下服务端才是权威 —— host 作为第二命中者必须发真实 shoot。取 host 玩家位置向目标射击：
    const shot = await A.evaluate(id => {
      const S = window.__audit.raw;
      const e = S.enemies.find(x => !x.dead && x.netId === id);
      if (!e) return null;
      const p = S.player.pos;
      const dx = e.pos.x - p.x, dy = (e.pos.y || 1) - 1.5, dz = e.pos.z - p.z;
      window.Net.send({ type: "shoot", weaponId: S.weaponId || "rifle",
        ox: p.x, oy: 1.5, oz: p.z, dx, dy, dz, targetId: id });
      return { targetId: id, dist: +Math.hypot(dx, dz).toFixed(2) };
    }, target.id);
    await sleep(500);
    const ce = await g.wait("coopExecute", m => m.enemyId === target.id, 5000);
    ok(ce && ce.by !== ce.withPlayer, "NET【1】：guest+host 双命中 → 服务端裁决 coopExecute", ce);
    const execA = await A.evaluate(() => ({ toast: document.body.innerHTML.includes("协同处决"),
      executes: window.__audit.coop().executes }));
    ok(execA.executes >= 1 || execA.toast, "NET【1】：host 收到 coopExecute → 本地放表现（环爆/统计）", execA);

    // ---------- 【1】NET ①：gift（guest → host 转账，host 弹药池增加） ----------
    const res0 = await A.evaluate(() => window.__audit.res());
    g.send({ type: "material", delta: 50 });                          // guest 先拿建材（EMPTY 校验需要）
    await g.wait("materialSync", m => (m.material[g.id] || 0) >= 50);
    g.send({ type: "input", x: 0, z: 13, yaw: 0, hp: 100 });          // guest 挪到 host 2m 内（host 出生 z=15）
    await sleep(200);
    g.send({ type: "gift", targetId: "p1" });
    const gd = await g.wait("giftDone");
    ok(gd.from === g.id && gd.to === "p1" && gd.ammo === 5, "NET【1】：guest 发 gift → 服务端转账广播", gd);
    await sleep(400);
    const res1 = await A.evaluate(() => window.__audit.res());
    ok((res1.mechanical || 0) >= (res0.mechanical || 0) + 5, "NET【1】：host 收 giftDone → 弹药池 +5",
      { before: res0.mechanical, after: res1.mechanical });

    // ---------- 【4】NET ②：storyEnd → 全队结算（guest 也收 gameover win） ----------
    await A.evaluate(() => window.__audit.raw && window.Net.send({ type: "storyEnd" }));
    const go = await g.wait("gameover", m => m.win === true, 6000);
    ok(go && go.win === true, "NET【4】：host 领取结算 → guest 同步 gameover(win)", go);

    await A.screenshot({ path: require("./_env.cjs").resolveOut("NET_联机同步") + "\\NET_host.png" });
    console.log("ERRORS:", errs.length ? errs.slice(0, 6) : "none");
    if (errs.length) throw new Error("页面报错");
    console.log("RESULT: PASS_COUNT " + pass + " FAIL_COUNT " + fail);
    if (fail > 0) process.exit(1);
  } catch (e) {
    console.error("FATAL:", e.message);
    console.log("RESULT: PASS_COUNT " + pass + " FAIL_COUNT " + fail);
    process.exit(1);
  } finally {
    await b.close();
    await stopServer(srv);
  }
})();
