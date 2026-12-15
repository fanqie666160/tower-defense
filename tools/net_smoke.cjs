/* NET 卡服务端冒烟（node 侧 WS 直连，验证四笔核心逻辑，不依赖浏览器）
 * ① assistHit/协同处决  ② nodeStart/waveClear/nodePass/storyEnd  ③ loadout 乘区/peerSchool  ④ metaShare 取更高
 */
const WebSocket = require("../server/node_modules/ws");
const { spawn } = require("child_process");

const URL = "ws://127.0.0.1:8100";
let pass = 0, fail = 0;
function ok(cond, name, detail) {
  if (cond) { pass++; console.log("PASS", name, detail == null ? "" : JSON.stringify(detail)); }
  else { fail++; console.log("FAIL", name, detail == null ? "" : JSON.stringify(detail)); }
}
const sleep = ms => new Promise(r => setTimeout(r, ms));

function client(name) {
  const ws = new WebSocket(URL);
  const box = { ws, name, msgs: [], waiters: [], id: null };
  ws.on("message", raw => {
    let m; try { m = JSON.parse(raw); } catch { return; }
    box.msgs.push(m);
    for (let i = box.waiters.length - 1; i >= 0; i--) {
      const w = box.waiters[i];
      if (m.type === w.type && (!w.filter || w.filter(m))) { box.waiters.splice(i, 1); w.resolve(m); }
    }
  });
  box.wait = (type, filter, timeout = 6000) => new Promise((resolve, reject) => {
    const found = box.msgs.find(m => m.type === type && (!filter || filter(m)));
    if (found) { resolve(found); return; }
    const t = setTimeout(() => reject(new Error("wait timeout: " + type)), timeout);
    box.waiters.push({ type, filter, resolve: m => { clearTimeout(t); resolve(m); } });
  });
  box.send = m => ws.send(JSON.stringify(m));
  return box;
}
const last = (box, type, filter) => box.msgs.filter(m => m.type === type && (!filter || filter(m))).pop();

(async () => {
  const srv = spawn("node", ["server/index.js"], { cwd: __dirname + "/..", stdio: "pipe" });
  srv.stdout.on("data", d => process.stdout.write("[srv] " + d));
  srv.stderr.on("data", d => process.stdout.write("[srv!] " + d));
  await sleep(800);

  const p1 = client("p1"), p2 = client("p2");
  await sleep(300);
  p1.send({ type: "create", name: "host" });
  const created = await p1.wait("created");
  p1.id = created.playerId;
  const room = created.room;
  p2.send({ type: "join", room, name: "guest" });
  const welcome = await p2.wait("welcome");
  p2.id = welcome.playerId;
  ok(!!p1.id && !!p2.id, "冒烟：双人入房", { p1: p1.id, p2: p2.id });

  // ---------- ④ metaShare：逐项取更高 ----------
  p2.send({ type: "metaShare", pct: { weaponDamagePct: 5, hpPct: 4, moveSpeedPct: 3, towerDamagePct: 2 }, name: "guest" });
  await sleep(100);
  p1.send({ type: "metaShare", pct: { weaponDamagePct: 7.5, hpPct: 1, moveSpeedPct: 4.5, towerDamagePct: 0 }, name: "host" });
  const ms2 = await p2.wait("metaShare", m => m.set && m.set.weaponDamagePct === 7.5);
  const ms1 = await p1.wait("metaShare", m => m.set && m.set.weaponDamagePct === 7.5);   // 双端各自等广播到位
  // 合计：p2 = 5+4+3+2 = 14 > p1 = 7.5+1+4.5+0 = 13 → owner 应为 guest（总加成更高者）
  ok(ms1.set.weaponDamagePct === 7.5 && ms1.set.hpPct === 4 && ms1.set.moveSpeedPct === 4.5 && ms1.set.towerDamagePct === 2 && ms1.owner === "guest",
    "冒烟④：metaShare 逐项取更高 + owner=数值更高一方", ms1.set);
  ok(ms2.set && ms2.owner === "guest", "冒烟④：双方收到同一集合", ms2.set);

  // ---------- ③ loadout 乘区 + peerSchool ----------
  p1.send({ type: "loadout", weaponDamageMul: 1.3, towerDamageMul: 1.15, school: "arcane" });
  const ps = await p2.wait("peerSchool");
  ok(ps.school === "arcane" && ps.playerId === p1.id, "冒烟③：peerSchool 广播", ps);

  // ---------- ② nodeMode start：不自动开波 ----------
  p1.send({ type: "start", nodeMode: true });
  await p1.wait("started");
  await sleep(1200);
  const snap0 = last(p1, "snapshot");
  ok(snap0 && snap0.enemies.length === 0, "冒烟②：nodeMode 下 start 不自动开波", { enemies: snap0 ? snap0.enemies.length : "?" });

  // ---------- ② nodeStart 参数化开波 + waveClear ----------
  p1.send({ type: "nodeStart", wave: 1, nodeType: "combat", count: 3, interval: 0.1,
    mix: { swarm: 1 }, hpMul: 1.35, countMul: 1.15, boss: false, bossKind: null });
  const ns = await p2.wait("nodeStart", m => m.wave === 1);
  ok(ns.nodeType === "combat" && ns.count === 3 && ns.hpMul === 1.35, "冒烟②：nodeStart 广播双方", ns);
  await sleep(2500);
  const snap1 = last(p1, "snapshot");
  ok(snap1 && snap1.enemies.length === 3 && snap1.enemies.every(e => e.type === "swarm"),
    "冒烟②：按上报参数刷怪（3 只 swarm）", { n: snap1 ? snap1.enemies.length : 0 });

  // ---------- ① 协同处决：1.5s 内双方先后命中同一只 ----------
  const e1 = snap1.enemies[0];
  p1.send({ type: "shoot", weaponId: "rifle", ox: 0, oy: 1.5, oz: 10, dx: 0, dy: 0, dz: -1, targetId: e1.id });
  await sleep(120);
  p2.send({ type: "shoot", weaponId: "rifle", ox: 0, oy: 1.5, oz: 10, dx: 0, dy: 0, dz: -1, targetId: e1.id });
  const ce = await p1.wait("coopExecute", m => m.enemyId === e1.id);
  ok(ce.by && ce.withPlayer && ce.by !== ce.withPlayer, "冒烟①：协同处决裁决（双命中窗口）", ce);
  const hit1 = p1.msgs.filter(m => m.type === "hit" && m.enemyId === e1.id);
  ok(hit1.some(m => m.dmg > 10), "冒烟①：处决秒杀扣血（×20 血量池）", hit1[hit1.length - 1]);
  // 单人补刀不触发
  const before = p1.msgs.filter(m => m.type === "coopExecute").length;
  p1.send({ type: "shoot", weaponId: "rifle", ox: 0, oy: 1.5, oz: 10, dx: 0, dy: 0, dz: -1, targetId: snap1.enemies[1].id });
  await sleep(150);
  p1.send({ type: "shoot", weaponId: "rifle", ox: 0, oy: 1.5, oz: 10, dx: 0, dy: 0, dz: -1, targetId: snap1.enemies[1].id });
  await sleep(300);
  const after = p1.msgs.filter(m => m.type === "coopExecute").length;
  ok(after === before, "冒烟①：同一人补刀不触发处决", { before, after });

  // 清场：把剩下的怪打死，等 waveClear（服务端 enemies.length===0 判定）
  const e3 = snap1.enemies[2];
  for (const c of [p1, p2, p1, p2]) {
    c.send({ type: "shoot", weaponId: "rifle", ox: 0, oy: 1.5, oz: 10, dx: 0, dy: 0, dz: -1, targetId: e3.id });
    await sleep(80);
  }

  // ---------- 清波 ----------
  await p1.wait("waveClear", null, 8000);
  ok(true, "冒烟②：清波广播 waveClear");

  // ---------- ① gift：距离校验 + 转账 + 冷却 ----------
  p1.send({ type: "input", x: 5, z: 5, yaw: 0, hp: 100 });
  p2.send({ type: "input", x: 5.5, z: 5, yaw: 0, hp: 100 });    // 0.5m 内
  p1.send({ type: "material", delta: 50 });
  await p1.wait("materialSync", m => (m.material[p1.id] || 0) >= 50);
  p1.send({ type: "gift", targetId: p2.id });
  const gd = await p2.wait("giftDone");
  ok(gd.from === p1.id && gd.to === p2.id && gd.ammo === 5, "冒烟①：gift 转账广播", gd);
  const mat2 = last(p1, "materialSync");
  ok((mat2.material[p1.id] || 0) === 40 && (mat2.material[p2.id] || 0) === 10,
    "冒烟①：建材权威转账（50 → 40 / 10）", mat2.material);
  p1.send({ type: "gift", targetId: p2.id });
  const gf = await p1.wait("giftFail");
  ok(gf.reason === "COOLDOWN", "冒烟①：互赠冷却拒绝", gf);
  // 距离拒绝
  await sleep(3200);
  p2.send({ type: "input", x: 20, z: 20, yaw: 0, hp: 100 });
  await sleep(150);
  p1.send({ type: "gift", targetId: p2.id });
  const gf2 = await p1.wait("giftFail", m => m.reason === "RANGE");
  ok(true, "冒烟①：距离拒绝", gf2);

  // ---------- ② boss 节点 breaker 拆塔 ----------
  p1.send({ type: "input", x: 0, z: 10, yaw: 0, hp: 100 });
  p1.send({ type: "placeTower", towerType: "mg", x: 0, z: 8 });
  const ts = await p1.wait("towerSpawn");
  ok(!!ts.id, "冒烟②：放塔通过（九塔校验）", ts);
  p1.send({ type: "nodeStart", wave: 2, nodeType: "boss", count: 1, interval: 0.1,
    mix: { boss: 1 }, hpMul: 1, countMul: 1, boss: true, bossKind: "breaker" });
  await p2.wait("nodeStart", m => m.nodeType === "boss");
  // breaker 拆塔：等 towerHp 或 towerDestroy（boss speed 1.0×speedMul，从半径 28 刷出走到塔边最远 ~36m ≈ 40s）
  const th = await p1.wait("towerHp", m => m.hp < ts.hp, 60000);
  ok(th.hp < ts.hp, "冒烟②：breaker BOSS 拆塔（towerHp）", th);
  const td = await p1.wait("towerDestroy", null, 45000);
  ok(!!td.towerId, "冒烟②：塔被拆毁（towerDestroy）", td);

  // ---------- ② storyEnd → gameover(win) ----------
  p1.send({ type: "storyEnd" });
  const go = await p2.wait("gameover", m => m.win === true);
  ok(go.win === true, "冒烟②：storyEnd → 全队 gameover(win)", go);
  // guest 发 storyEnd 被拒
  p1.send({ type: "start", nodeMode: true });
  await sleep(200);
  p2.send({ type: "storyEnd" });
  const nr = await p2.wait("nodeReject");
  ok(nr.reason === "NOT_HOST", "冒烟②：guest 无权结算", nr);

  console.log("RESULT: PASS " + pass + " / FAIL " + fail);
  srv.kill();
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error("FATAL", e.message); process.exit(1); });
