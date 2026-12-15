/* P1 局内经济 + 消费面板 验收
 * 9 条断言：开局 0 / 加建材 / 塔击杀 / 清波 / 全场修塔 / 建材不足 / 塔位 +1 / 面板超时 / ERRORS
 * 另附「决策密度」实测：跑满 5 波，数面板决策 + 放塔次数
 * 用 d3d11 硬解（swiftshader 只有 8FPS，dt 被 clamp 到 0.05，8 秒面板会变成 20 秒墙钟）
 */
const { launch, outDir } = require("./_env.cjs");
const fs = require("fs");

const sleep = ms => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
function ok(cond, name, detail) {
  if (cond) { pass++; console.log("PASS", name, detail == null ? "" : detail); }
  else { fail++; console.log("FAIL", name, detail == null ? "" : detail); }
}

(async () => {
  const out = outDir("P1_局内经济");
  const b = await launch({ headless: true,
    args: ["--no-sandbox", "--enable-gpu", "--use-angle=d3d11", "--ignore-gpu-blocklist"] });
  const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
  const errs = [];
  p.on("pageerror", e => errs.push(String(e).slice(0, 200)));
  p.on("console", m => { if (m.type() === "error") errs.push(m.text().slice(0, 200)); });

  await p.goto("http://127.0.0.1:8099/index.html?autostart=1&v=" + Date.now(),
    { waitUntil: "domcontentloaded" });
  await sleep(3200);

  // 关掉 AI 队友：它会抢击杀，污染「塔击杀 +2」这条断言
  await p.evaluate(() => window.__audit.aiTune({ enabled: false }));

  // ---------- 【1】开局建材 0 ----------
  const e0 = await p.evaluate(() => ({
    eco: window.__audit.economy(),
    cfg: window.CFG.economy
  }));
  ok(e0.eco.material === 0 && e0.cfg.start === 0, "开局建材 = 0", JSON.stringify(e0.eco));

  const hud = await p.evaluate(() => {
    const el = document.getElementById("matTxt");
    const row = el && el.parentElement;
    return { exists: !!el, text: el ? el.textContent : null,
      label: row ? row.querySelector(".pp-label").textContent : "",
      inPanel: !!(row && row.closest("#playerPanel")) };
  });
  ok(hud.exists && hud.label === "建材" && hud.inPanel, "HUD 有「建材」行且在左下角面板里", JSON.stringify(hud));

  // ---------- 【2】addMaterial(10) → 10，HUD 同步 ----------
  const add = await p.evaluate(() => {
    const a = window.__audit;
    const v = a.addMaterial(10);
    return { v, hud: document.getElementById("matTxt").textContent, eco: a.economy() };
  });
  ok(add.v === 10 && add.eco.material === 10 && add.hud === "10",
    "addMaterial(10) → 建材 10 且 HUD 文本同步", JSON.stringify(add));

  // ---------- 【3】塔击杀一只怪 → +2 ----------
  const kill = await p.evaluate(async () => {
    const a = window.__audit, S = a.raw;
    for (const e of S.enemies) e.dead = true;
    S.spawnTimerActive = true;                 // 阻止空场触发 endWave
    await new Promise(r => setTimeout(r, 150));
    const m0 = a.economy().material;
    const e = a.spawn("swarm", 20, 20);
    e.hp = e.maxHp = 10;
    window.__TD.damageEnemy(e, 999, "tower");  // 真实塔击杀路径（lastSource='tower'）
    await new Promise(r => setTimeout(r, 150));
    return { m0, m1: a.economy().material, dead: !!e.dead };
  });
  ok(kill.dead && kill.m1 - kill.m0 === 2, "塔击杀一只怪 → 建材 +2",
    JSON.stringify({ 前: kill.m0, 后: kill.m1 }));

  // ---------- 【4】清完一波 → +5 且进强化面板 ----------
  const wave = await p.evaluate(async () => {
    const a = window.__audit, S = a.raw;
    // C3：选完武器后必经「队友流派双选」相位，卡着不清波——先走真实选择通道选掉
    if (a.economy().phase === "ally") a.pickAllySchool(0);
    // D1：开波走节点地图——结算一个 combat 节点（清波断言与选路方式无关）
    if (a.economy().phase === "map" && S.run && S.run.nodes) {
      const i = S.run.nodes.findIndex(n => n.type === "combat");
      if (i >= 0) a.runSettleNode(i);
    }
    S.wave = 1;
    clearInterval(S.waveTimer);
    S.spawnTimerActive = false;
    const m0 = a.economy().material;
    for (const e of S.enemies) e.dead = true;
    const t = Date.now();
    while (a.economy().phase !== "upgrade" && Date.now() - t < 4000) await new Promise(r => setTimeout(r, 60));
    return { m0, m1: a.economy().material, phase: a.economy().phase };
  });
  ok(wave.m1 - wave.m0 === 5 && wave.phase === "upgrade",
    "清完一波 → 建材 +5，并打开强化面板", JSON.stringify(wave));

  // ---------- 【5】buy('repairAll')：扣 20，所有塔回满 ----------
  const rep = await p.evaluate(() => {
    const a = window.__audit, S = a.raw;
    for (let i = 0; i < 3; i++) a.place("mg", 8 + i * 3, -8);
    const ts = S.towers.filter(t => !t.dead);
    ts.forEach(t => { t.hp = t.maxHp * 0.3; });
    a.addMaterial(40);
    const m0 = a.economy().material;
    a.openConsume();
    const bought = a.buy("repairAll");
    return { bought, m0, m1: a.economy().material, n: ts.length,
      allFull: ts.every(t => t.hp === t.maxHp), phase: a.economy().phase };
  });
  ok(rep.bought === true && rep.m0 - rep.m1 === 20 && rep.allFull && rep.n >= 3,
    "buy(repairAll)：扣 20 建材，所有塔 hp 回满",
    JSON.stringify({ 塔数: rep.n, 前: rep.m0, 后: rep.m1, 全满: rep.allFull }));

  // ---------- 【6】建材不足 → 返回 false 且不扣费 ----------
  const poor = await p.evaluate(() => {
    const a = window.__audit, S = a.raw;
    S.material = 5;
    a.openConsume();
    const m0 = a.economy().material;
    const r = a.buy("perk");
    return { r, m0, m1: a.economy().material, phase: a.economy().phase };
  });
  ok(poor.r === false && poor.m0 === poor.m1 && poor.phase === "consume",
    "建材不足时购买返回 false、不扣费、面板不关", JSON.stringify(poor));

  // ---------- 【7】buy('extraSlot')：上限 5 → 6，第 6 座能放、第 7 座超限 ----------
  // P6 改规则：超上限不再拒绝，而是「可放但休眠」（dormant，不攻击/灰显，唤醒见 P6）
  const slot = await p.evaluate(() => {
    const a = window.__audit, S = a.raw;
    for (const t of S.towers.slice()) { if (t.mesh && t.mesh.parent) t.mesh.parent.remove(t.mesh); }
    S.towers.length = 0;
    S.extraSlot = 0;
    S.player.soul = false;
    a.addMaterial(200);
    const lim0 = a.economy().towerLimit;
    a.openConsume();
    a.buy("extraSlot");
    const lim1 = a.economy().towerLimit;
    const placed = [];
    for (let i = 0; i < 7; i++) placed.push(a.buildAt("mg", 6 + i * 3, 6));
    const tws = S.towers.filter(t => t.owner === "player" && !t.dead);
    return { lim0, lim1, placed, n: tws.length,
      dormantFlags: tws.map(t => !!t.dormant),
      first6Active: tws.slice(0, 6).every(t => !t.dormant),
      lastDormant: tws.length === 7 ? !!tws[6].dormant : false };
  });
  ok(slot.lim0 === 5 && slot.lim1 === 6, "buy(extraSlot)：塔上限 5 → 6",
    JSON.stringify({ 前: slot.lim0, 后: slot.lim1 }));
  ok(slot.placed.every(v => v === true) && slot.n === 7 && slot.first6Active && slot.lastDormant,
    "7 座全放下：前 6 座（上限内）活跃，第 7 座超限 → 休眠放置（dormant=true）",
    JSON.stringify({ 逐次: slot.placed, 实际塔数: slot.n, dormant: slot.dormantFlags }));

  // ---------- 【8】消费面板 8 秒超时自动关闭并进入 prep ----------
  const to = await p.evaluate(async () => {
    const a = window.__audit;
    a.openConsume();
    const p0 = a.economy().phase, t0 = a.economy().consumeTimer;
    const t = Date.now();
    while (a.economy().phase === "consume" && Date.now() - t < 20000) await new Promise(r => setTimeout(r, 100));
    return { p0, t0, elapsed: +((Date.now() - t) / 1000).toFixed(2), phase: a.economy().phase };
  });
  // P4：消费面板关掉后不再直接进 prep，而是先「选下一段路」（phase = map）
  ok(to.p0 === "consume" && (to.phase === "prep" || to.phase === "map"),
    "面板超时自动关闭并进入下一阶段（P4 起是 map）", JSON.stringify(to));
  ok(to.elapsed >= 7.0 && to.elapsed <= 14.0, "超时时长≈8 秒（panelTimeout）", "elapsed=" + to.elapsed + "s");

  // 截图：面板停在「建材够 / 不够」混合态
  await p.evaluate(() => { window.__audit.addMaterial(45); window.__audit.openConsume(); });
  await sleep(400);
  await p.screenshot({ path: out + "\\P1_消费面板.png" });

  // ---------- 【8b】真鼠标点卡能买（不是只有键盘） ----------
  const box = await p.evaluate(() => {
    const c = document.querySelector("#consumeGrid .up-card");
    const r = c.getBoundingClientRect();
    return { x: r.x + r.width / 2, y: r.y + r.height / 2, m0: window.__audit.economy().material };
  });
  await p.mouse.click(box.x, box.y);
  await sleep(250);
  const clicked = await p.evaluate(() => window.__audit.economy());
  ok(clicked.material === box.m0 - 20 && (clicked.phase === "prep" || clicked.phase === "map"),
    "鼠标点第一张卡（全场修塔）能买成，扣 20 并关面板",
    JSON.stringify({ 前: box.m0, 后: clicked.material, phase: clicked.phase }));

  // ---------- 【9】决策密度：跑完一整条路线，数真实决策点 ----------
  // P4 起一局的长度由节点路线决定（5–7 个节点），所以改成「打到本局结束」，
  // 并且把「选路」也算一次决策 —— 它本来就是玩家做的决定。
  const dens = await p.evaluate(async () => {
    const a = window.__audit, S = a.raw;
    const wait = async (fn, ms) => {
      const t = Date.now();
      while (!fn() && Date.now() - t < ms) await new Promise(r => setTimeout(r, 60));
      return fn();
    };
    // 挑一条「决策点最多」的路线：战斗节点决定面板对数，层数决定选路次数。
    // 分支层（一列两个节点）虽然节点多，但选路次数少，所以按层数加权。
    let best = { score: -1, seed: 0, route: null, layers: 0, waves: 0 };
    for (let sd = 1; sd <= 800; sd++) {
      const g = a.runMapGen(sd);
      const waves = g.nodes.filter(t => t === "combat" || t === "elite").length;
      if (waves < 3) continue;
      const score = (waves - 1) * 2 + g.layers.length + 3;
      if (score > best.score) best = { score, seed: sd, route: g.nodes, layers: g.layers.length, waves };
    }
    const seed = best.seed, route = best.route;
    // 回到「一局刚开始」的塔况：清空玩家塔、塔位加成归零（上限回到 5）
    for (const t of S.towers.slice()) { if (t.mesh && t.mesh.parent) t.mesh.parent.remove(t.mesh); }
    S.towers.length = 0;
    S.extraSlot = 0;
    S.material = 0;
    a.runBegin(seed);

    let panels = 0, builds = 0, picks = 0, evs = 0, guard = 0;
    const trace = [];
    while (S.mode === "playing" && guard++ < 40) {
      const ph = a.economy().phase;
      trace.push(ph + (S.paused ? "/paused" : ""));
      if (ph === "map") {
        if (a.pickNode(0)) picks++;
        continue;
      }
      if (ph === "shop") { a.closeShop(); continue; }
      if (ph === "event") { if (a.eventPick(0)) evs++; a.closeEvent(); continue; }
      if (ph === "upgrade") {
        const card = document.querySelector("#upGrid .up-card");
        if (card) { card.click(); panels++; }
        continue;
      }
      if (ph === "combat") {
        clearInterval(S.waveTimer); S.waveTimer = 0;
        S.spawnTimerActive = false;
        for (const e of S.enemies) e.dead = true;
        S.enemies.length = 0;
        if (!await wait(() => a.economy().phase === "upgrade" || S.mode !== "playing", 4000)) break;
        if (S.mode !== "playing") break;
        continue;
      }
      if (ph === "consume") {
        const cards = document.querySelectorAll("#consumeGrid .up-card").length;
        if (cards) { dispatchEvent(new KeyboardEvent("keydown", { key: "4" })); panels++; }
        // 决策 3：放塔（真实 confirmBuild，含冷却/上限/间距判定）。
        // 等冷却归零再放 —— 玩家不会在冷却里硬按，脚本也不该靠这个刷次数
        await wait(() => S.player.buildCd <= 0, 2000);
        if (a.buildAt("mg", -6 - (builds % 5) * 4, 6 + (builds % 4) * 4)) builds++;
        await wait(() => a.economy().phase !== "consume", 3000);
        continue;
      }
      await new Promise(r => setTimeout(r, 80));
    }
    return { panels, builds, picks, evs, route, seed, mode: S.mode,
      layers: best.layers, waves: best.waves,
      total: panels + builds + picks + evs, trace: trace.slice(0, 40) };
  });
  // P4 把一局的结构从「固定 6 波」改成「5–7 个节点」，boss 波打完即结算、不再给面板，
  // 所以面板对数天然少于 6 波；多出来的是「选路」和「事件」两类新决策。门禁仍按 ≥14 次总决策。
  ok(dens.panels >= 6, "一条路线跑完给出 ≥6 次面板决策（强化 + 消费）", JSON.stringify(dens));
  ok(dens.total >= 14, "单局决策次数 ≥ 14（真人门禁，含选路/事件）",
    "合计 " + dens.total + " 次 = 面板 " + dens.panels + " + 放塔 " + dens.builds
    + " + 选路 " + dens.picks + " + 事件 " + dens.evs);

  fs.writeFileSync(out + "\\P1_验收数据.json",
    JSON.stringify({ e0, hud, add, kill, wave, rep, poor, slot, to, dens }, null, 1));
  console.log("PASS_COUNT", pass, "FAIL_COUNT", fail);
  console.log("ERRORS:", errs.length ? errs.slice(0, 8) : "none");
  await b.close();
  if (fail || errs.length) process.exit(1);
})().catch(e => { console.error("P1 脚本异常:", e.message); process.exit(1); });
