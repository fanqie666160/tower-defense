/* P4 节点地图 验收
 * 手册 4.7 的 10 条断言（第 10 条是回归，在外部跑）+ D1 三段结构断言，逐条对应：
 *   ① 节点数 ∈ [9,11]（D1：三段结构 5–7 → 9–11）
 *   ② 首 combat / 末 boss
 *   ②' D1：恰好 3 个 BOSS 锚点，每章末 1 个（单节点层），末章 final=true；
 *      相邻两个 BOSS 之间至少隔 1 个非 BOSS 层
 *   ③ forceNode 覆盖 5 类，每类进入对应流程
 *   ④ 不出现连续同类型（按「相邻层类型不相交」判，沿任意路径都成立）
 *   ⑤ 不同 seed 出不同路线（5 个 seed ≥3 种布局）
 *   ⑥ rest：生命 +30% 不溢出 + 全场修塔
 *   ⑦ elite：hp ×1.6、数量 ×0.7，清完 +15 建材
 *   ⑧ shop：3 槽位，买不起置灰且不扣费
 *   ⑨ event：3 个事件都能触发并正确结算（含失败分支）
 *   ⑩ D1：章末 BOSS（非末章）血量走 chapterBoss.hpMul 弱化通道；
 *      清完章末 BOSS 游戏继续推进（不 endGame）；末章 BOSS 清完 = 通关
 *   ⑪⑫⑬⑭⑮⑯ D2：BOSS 行为三型 —— 按章序 破塔/追猎/孵化：
 *      结构（5 seed kind 序列）、kind 通道（节点结算→wavePlan→实体）、
 *      拆塔行为（锁真塔拆塔）、追击行为（追玩家掉血）、召唤行为（全阶段周期召虫群）、
 *      末章保留 T13 三阶段全套
 * 额外：真实鼠标点节点（DOM 链路），以及清波后「强化 → 消费 → 选路」的相位衔接
 */
const { launch, outDir } = require("./_env.cjs");
const fs = require("fs");

const sleep = ms => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
function ok(cond, name, detail) {
  if (cond) { pass++; console.log("PASS", name, detail == null ? "" : detail); }
  else { fail++; console.log("FAIL", name, detail == null ? "" : detail); }
}

const EXPECT_PHASE = { combat: "combat", elite: "combat", boss: "combat",
                       rest: "map", shop: "shop", event: "event" };

(async () => {
  const out = outDir("P4_节点地图");
  // 2026-12-11 环境适配（同 M1）：本机 headless d3d11 下着色器编译必报 console 错误
  // （探针实证主界面静置即 22 条，与代码无关），改 swiftshader 软件渲染，实测 0 错误。
  const b = await launch({ headless: true,
    args: ["--no-sandbox", "--use-gl=angle", "--use-angle=swiftshader"] });
  const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
  // D3：加载前清军械库存档，保证 fresh 起点（story1 标记 / aux owned 断言依赖）
  await p.addInitScript(() => { try { localStorage.removeItem("td_meta_save_v1"); } catch (e) {} });
  const errs = [];
  p.on("pageerror", e => errs.push(String(e).slice(0, 240)));
  p.on("console", m => { if (m.type() === "error") errs.push(m.text().slice(0, 240)); });

  await p.goto("http://127.0.0.1:8099/index.html?autostart=1&v=" + Date.now(),
    { waitUntil: "domcontentloaded" });
  await sleep(3200);

  await p.evaluate(() => {
    window.__audit.aiTune({ enabled: false });          // 队友会抢击杀，干扰建材断言
    // 把相位冻在 'test'（updatePhase 不认识，什么都不推进），清掉残留怪与定时器
    window.__p4reset = () => {
      const a = window.__audit, S = a.raw;
      if (S.waveTimer) { clearInterval(S.waveTimer); S.waveTimer = 0; }
      S.spawnTimerActive = false;
      for (const e of S.enemies) e.dead = true;
      S.enemies.length = 0;
      S.waveHpMul = 1;
      S.phase = "test";
      S.paused = false;
      S.mode = "playing";
      ["runMapPanel", "shopPanel", "eventPanel", "upgradePanel", "consumePanel", "pauseScreen"]
        .forEach(id => { const el = document.getElementById(id); if (el) el.classList.add("hidden"); });
      S.paused = false;
    };
    // 杀光 + 停刷怪 → 让 updatePhase 走真实的 endWave
    window.__p4clear = () => {
      const a = window.__audit, S = a.raw;
      if (S.waveTimer) { clearInterval(S.waveTimer); S.waveTimer = 0; }
      S.spawnTimerActive = false;
      for (const e of S.enemies) e.dead = true;
      S.enemies.length = 0;
    };
  });

  // 真鼠标点击（按包围盒坐标点，跟玩家一致；page.click 的 actionability 检查在这种
  // 覆盖层场景下容易误判「被遮挡」，所以统一走坐标）
  async function clickBox(sel) {
    const box = await p.locator(sel).first().boundingBox();
    if (!box) return false;
    await p.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    return true;
  }

  // ---------- 【1】【2】节点数与首尾类型（5 个 seed） ----------
  const seeds = [1, 7, 42, 2026, 99991];
  const gens = await p.evaluate(list => list.map(s => window.__audit.runMapGen(s)), seeds);
  const lenOk = gens.every(g => g.nodes.length >= 9 && g.nodes.length <= 11);
  const edgeOk = gens.every(g => g.nodes[0] === "combat" && g.nodes[g.nodes.length - 1] === "boss");
  ok(lenOk, "节点数 ∈ [9,11]（D1 三段结构，5 个 seed）", JSON.stringify(gens.map(g => g.nodes.length)));
  ok(edgeOk, "首节点 combat、末节点 boss", JSON.stringify(gens.map(g => g.nodes[0] + "→" + g.nodes[g.nodes.length - 1])));

  // ---------- 【2'】D1：三段结构 BOSS 锚点 ----------
  const d1 = gens.map(g => {
    const bosses = g.bosses;
    const bossLayerSingle = bosses.every(b => g.sizes[b.layer] === 1);
    const lastIsFinal = bosses.length === 3 &&
      bosses[bosses.length - 1].final === true && bosses[bosses.length - 1].layer === g.layers.length - 1;
    const midsNotFinal = bosses.slice(0, -1).every(b => b.final === false);
    // 相邻两个 BOSS 层之间至少隔 1 个非 BOSS 层
    let gapOk = true;
    for (let i = 1; i < bosses.length; i++) {
      if (bosses[i].layer - bosses[i - 1].layer < 2) gapOk = false;
    }
    const chapOrder = bosses.every((b, i) => b.chapter === i);
    return { n: bosses.length, bossLayerSingle, lastIsFinal, midsNotFinal, gapOk, chapOrder };
  });
  const d1Ok = d1.every(x => x.n === 3 && x.bossLayerSingle && x.lastIsFinal && x.midsNotFinal && x.gapOk && x.chapOrder);
  ok(d1Ok, "D1：3 个 BOSS 锚点（章序正确 / 单节点层 / 末章 final / 中章非 final / 章间有间隔）",
    JSON.stringify(d1));

  // ---------- 【4】不出现连续同类型 ----------
  // 判定基准：相邻两层的类型集合不相交 + 同层不重复 → 沿任意一条路径都不可能连续同类型
  const adj = gens.map(g => {
    let bad = "";
    for (let i = 0; i < g.layers.length; i++) {
      const set = g.layers[i];
      if (new Set(set).size !== set.length) bad = "层内重复@" + i;
      if (i > 0) {
        const prev = g.layers[i - 1];
        for (const t of set) if (prev.indexOf(t) >= 0) bad = "相邻层重叠:" + t + "@" + (i - 1) + "-" + i;
      }
    }
    return bad || "ok";
  });
  ok(adj.every(x => x === "ok"), "相邻层类型不相交（沿任意路径无连续同类型）", JSON.stringify(adj));

  // ---------- 【5】不同 seed 不同路线 ----------
  const sigs = gens.map(g => g.nodes.join("-"));
  const uniq = new Set(sigs).size;
  ok(uniq >= 3, "5 个 seed 至少生成 3 种不同布局", JSON.stringify({ 种类: uniq, 布局: sigs }));

  // ---------- 开工：确定性 seed 走一遍开局 ----------
  const begin = await p.evaluate(() => {
    const a = window.__audit;
    window.__p4reset();
    a.runBegin(20261210);
    return { run: a.runMap(), plan: a.wavePlan(), state: a.state() };
  });
  ok(begin.run.phase === "combat" && begin.run.path[0] === "combat" && begin.plan.type === "combat",
    "开局自动进入首个 combat 节点并开波",
    JSON.stringify({ phase: begin.run.phase, path: begin.run.path, plan: begin.plan }));

  // ---------- 【6】清波 → 强化 → 消费 → 选路 ----------
  await p.evaluate(() => {
    const a = window.__audit;
    window.__p4clear();
    a.raw.phase = "combat";             // 让 updatePhase 认这一帧
  });
  await p.waitForFunction(() => window.__audit.state().phase === "upgrade", { timeout: 6000 })
    .catch(() => {});
  const upPhase = await p.evaluate(() => window.__audit.state().phase);
  // 选第一张强化卡：走键盘（面板的主输入就是 1/2/3）。
  // 不用鼠标点是因为指针锁在无头环境下时有时无，锁住时点击会落到画布上，断言会抖。
  await p.keyboard.press("1");
  await sleep(200);
  const afterUp = await p.evaluate(() => window.__audit.state().phase);
  await p.evaluate(() => window.__audit.closeConsume());     // 消费面板「存着」
  await sleep(200);
  const mapSt = await p.evaluate(() => ({
    run: window.__audit.runMap(),
    visible: !document.getElementById("runMapPanel").classList.contains("hidden"),
    nodes: document.querySelectorAll("#rmChain .rm-node").length,
    act: document.querySelectorAll("#rmChain .rm-node.act").length
  }));
  ok(upPhase === "upgrade" && afterUp === "consume" && mapSt.run.phase === "map",
    "清波后相位链 强化 → 消费 → 选路", JSON.stringify({ upPhase, afterUp, map: mapSt.run.phase }));
  ok(mapSt.visible && mapSt.nodes === mapSt.run.nodes.length && mapSt.act >= 1,
    "地图覆盖层渲染出全部节点，且有可点节点",
    JSON.stringify({ 可见: mapSt.visible, 节点: mapSt.nodes, 可点: mapSt.act }));

  // ---------- 【3-a】真鼠标点节点 → 进入对应流程 ----------
  const clickNode = await p.evaluate(() => {
    const el = document.querySelector("#rmChain .rm-node.act");
    return el ? el.dataset.type : null;
  });
  await clickBox("#rmChain .rm-node.act");
  await sleep(300);
  const afterPick = await p.evaluate(() => window.__audit.runMap());
  ok(clickNode && afterPick.phase === EXPECT_PHASE[clickNode] && afterPick.path.length >= 2,
    "鼠标点节点后进入对应流程（" + clickNode + "）",
    JSON.stringify({ 节点: clickNode, phase: afterPick.phase, path: afterPick.path }));

  // ---------- 【3-b】forceNode 覆盖五类 ----------
  const five = await p.evaluate(() => {
    const a = window.__audit, S = a.raw, res = {};
    for (const t of ["combat", "rest", "elite", "shop", "event"]) {
      window.__p4reset();
      const r = a.forceNode(t);
      res[t] = r.phase;
    }
    window.__p4reset();
    return res;
  });
  // 手册要求覆盖的是这 5 类（boss 是末节点固定类型，不单独 force）
  const FIVE = ["combat", "rest", "elite", "shop", "event"];
  const fiveOk = FIVE.every(t => five[t] === EXPECT_PHASE[t]);
  ok(fiveOk, "forceNode 五类都进入对应面板/流程", JSON.stringify(five));

  // ---------- 【6】rest：生命 +30%（不溢出）+ 全场修塔 ----------
  const rest = await p.evaluate(() => {
    const a = window.__audit, S = a.raw;
    window.__p4reset();
    S.player.hp = 50;
    // 先保证场上有塔（否则「修满」是空真），再把一半打残
    const px = S.player.pos.x, pz = S.player.pos.z;
    a.buildAt("mg", px + 4, pz - 6);
    a.buildAt("flame", px - 4, pz - 6);
    S.towers.forEach((t, i) => { if (!t.dead) t.hp = i % 2 ? t.maxHp : 1; });
    const towers = S.towers.filter(t => !t.dead).length;
    const hurt = S.towers.filter(t => !t.dead && t.hp < t.maxHp).length;
    a.forceNode("rest");
    return {
      hp0: 50, hp1: Math.round(S.player.hp), maxHp: window.playerMaxHp(),   // D3：armor 槽装备让上限 ≠ CFG.playerHp
      towers, hurtBefore: hurt,
      allFull: S.towers.filter(t => !t.dead).every(t => t.hp === t.maxHp),
      phase: a.state().phase
    };
  });
  ok(rest.hp1 === Math.min(rest.maxHp, 50 + Math.round(rest.maxHp * 0.3)) && rest.allFull && rest.hurtBefore > 0,
    "rest 节点：生命 +30% 且全场塔修满",
    JSON.stringify({ 血量: rest.hp0 + "→" + rest.hp1, 上限: rest.maxHp, 残血塔: rest.hurtBefore, 全满: rest.allFull }));

  // ---------- 【7】elite：hp ×1.6 / 数量 ×0.7 / 清完 +15 ----------
  const elite = await p.evaluate(() => {
    const a = window.__audit, S = a.raw, CFG = window.CFG;
    window.__p4reset();
    a.forceNode("elite");
    const plan = a.wavePlan();
    const e = a.spawn("swarm", 22, 22);
    const baseCfg = CFG.waves[(S.wave - 1) % (CFG.waves.length - 1)];
    return {
      plan,
      baseHp: CFG.enemies.swarm.hp, hpNow: e.maxHp,
      baseCount: baseCfg.count,
      expectCount: Math.max(1, Math.round(baseCfg.count * CFG.runMap.elite.countMul)),
      m0: a.economy().material
    };
  });
  ok(elite.hpNow === Math.round(elite.baseHp * 1.6) && elite.plan.hpMul === 1.6,
    "elite 节点：怪物血量 ×1.6", JSON.stringify({ 基础: elite.baseHp, 实测: elite.hpNow }));
  ok(elite.plan.count === elite.expectCount && elite.plan.countMul === 0.7,
    "elite 节点：刷怪数量 ×0.7", JSON.stringify({ 基础: elite.baseCount, 实测: elite.plan.count }));

  // 清完精英波 → 建材 +5（清波）+15（精英）
  await p.evaluate(() => { window.__p4clear(); window.__audit.raw.phase = "combat"; });
  await p.waitForFunction(() => window.__audit.state().phase === "upgrade", { timeout: 6000 }).catch(() => {});
  const eliteClear = await p.evaluate(() => ({ m: window.__audit.economy().material, phase: window.__audit.state().phase }));
  ok(eliteClear.phase === "upgrade" && eliteClear.m - elite.m0 === 20,
    "elite 清完给 20 建材（清波 5 + 精英 15）",
    JSON.stringify({ 前: elite.m0, 后: eliteClear.m, 增量: eliteClear.m - elite.m0 }));

  // ---------- 【10】D1：章末 BOSS 弱化通道 + 清完推进 / 末章通关判定 ----------
  const d1boss = await p.evaluate(() => {
    const a = window.__audit, S = a.raw, CFG = window.CFG;
    window.__p4reset();
    a.runBegin(7);
    window.__p4reset();                                  // 清掉开局 combat 波
    const midIdx = S.run.nodes.findIndex(n => n.type === "boss" && n.final === false);
    const finIdx = S.run.nodes.findIndex(n => n.type === "boss" && n.final === true);
    a.runSettleNode(midIdx);                             // 结算真实章末 BOSS 节点
    const midPlan = a.wavePlan();
    return { midPlan, finIdx, hpCfg: CFG.runMap.chapterBoss.hpMul, midIdx };
  });
  ok(d1boss.midPlan.boss === true && d1boss.midPlan.hpMul === d1boss.hpCfg,
    "D1：章末 BOSS 走 chapterBoss.hpMul 弱化通道",
    JSON.stringify({ hpCfg: d1boss.hpCfg, planHp: d1boss.midPlan.hpMul, boss: d1boss.midPlan.boss }));

  // 章末 BOSS 清完 → endWave 不 endGame，相位继续走 强化 → 消费
  await p.evaluate(() => { window.__p4clear(); window.__audit.raw.phase = "combat"; });
  await p.waitForFunction(() => window.__audit.state().phase === "upgrade", { timeout: 6000 }).catch(() => {});
  const midClear = await p.evaluate(() => ({
    phase: window.__audit.state().phase, mode: window.__audit.raw.mode,
    endVisible: !document.getElementById("endScreen").classList.contains("hidden")
  }));
  ok(midClear.phase === "upgrade" && midClear.mode === "playing" && !midClear.endVisible,
    "D1：清完章末 BOSS 游戏继续推进（不结算）", JSON.stringify(midClear));

  // 末章 BOSS：无弱化系数；清完 = 通关
  const finBoss = await p.evaluate(() => {
    const a = window.__audit;
    window.__p4reset();
    a.runSettleNode(window.__audit.raw.run.nodes.findIndex(n => n.type === "boss" && n.final === true));
    return { plan: a.wavePlan(), scale3: window.CFG.runMap.chapterScale[2].hpMul };
  });
  ok(finBoss.plan.boss === true && finBoss.plan.hpMul === finBoss.scale3,
    "D1/D3：末章 BOSS 无弱化（基础 × 章 3 梯度）", JSON.stringify(finBoss.plan));
  await p.evaluate(() => { window.__p4clear(); window.__audit.raw.phase = "combat"; });
  // D3：末章 BOSS 清完不再直接结算 → 弹「领取结算 / 进入无尽」分岔面板
  await p.waitForFunction(() =>
    !document.getElementById("endlessPanel").classList.contains("hidden"), { timeout: 8000 }).catch(() => {});
  const finClear = await p.evaluate(() => ({
    gateVisible: !document.getElementById("endlessPanel").classList.contains("hidden"),
    paused: window.__audit.raw.paused, mode: window.__audit.raw.mode
  }));
  ok(finClear.gateVisible && finClear.paused && finClear.mode === "playing",
    "D1/D3：清完末章 BOSS → 弹通关分岔（不自动结算）", JSON.stringify(finClear));

  // 领取结算 → 通关结算画面 + 通关标记 + 首通奖励晶核 + 辅助槽装备
  const cores0 = await p.evaluate(() => window.__audit.meta.state().cores);
  const storyCores = await p.evaluate(() => window.CFG.endless.storyClearCores);   // node 侧没有 window，先在页面里取
  const finCash = await p.evaluate(() => window.__audit.finishStory());
  await p.waitForFunction(() => window.__audit.raw.mode === "end", { timeout: 6000 }).catch(() => {});
  const cashed = await p.evaluate(() => ({
    mode: window.__audit.raw.mode,
    endVisible: !document.getElementById("endScreen").classList.contains("hidden"),
    cleared: window.__audit.meta.isStoryCleared(),
    auxOwned: window.__audit.meta.state().equip.aux.owned,
    cores: window.__audit.meta.state().cores
  }));
  ok(cashed.mode === "end" && cashed.endVisible && cashed.cleared && cashed.auxOwned
    && cashed.cores === cores0 + storyCores,
    "D3：领取结算 → 通关 + story1 标记 + 辅助槽装备 + 奖励晶核",
    JSON.stringify({ 晶核前: cores0, 晶核后: cashed.cores, ...cashed }));

  // ---------- 【11】D2：BOSS 行为三型 —— 结构：章序 → kind ----------
  const kindOrder = await p.evaluate(() => window.CFG.runMap.chapterBossKinds);
  const kindsOk = gens.every(g => {
    const ks = g.bosses.map(b => b.kind);
    return ks.length === 3 && ks[0] === kindOrder[0] && ks[1] === kindOrder[1] && ks[2] === kindOrder[2]
      && g.bosses[2].final === true;
  });
  ok(kindsOk, "D2：3 个 BOSS 按章序挂行为类型（" + kindOrder.join("/") + "），末章=孵化者+final",
    JSON.stringify(gens.map(g => g.bosses.map(b => b.kind))));

  // ---------- 【12】D2：kind 通道 —— 真实节点结算 → startWave → BOSS 实体 ----------
  const d2chan = await p.evaluate(() => {
    const a = window.__audit, S = a.raw;
    window.__p4reset();
    a.runBegin(7);
    window.__p4reset();
    const idxs = [];
    S.run.nodes.forEach((n, i) => { if (n.type === "boss") idxs.push(i); });
    a.runSettleNode(idxs[0]);                       // 章 1 BOSS（破塔者）
    return { plan: a.wavePlan(), idxs };
  });
  ok(d2chan.plan.boss === true && d2chan.plan.bossKind === kindOrder[0],
    "D2：章 1 BOSS 结算 → wavePlan 带 bossKind=" + kindOrder[0], JSON.stringify(d2chan.plan));
  const midKind = await (async () => {
    await p.waitForFunction(() => window.__audit.bossKind() !== null, { timeout: 8000 }).catch(() => {});
    const k = await p.evaluate(() => ({ boss: window.__audit.bossKind(), wave: window.__audit.waveBossKind() }));
    await p.evaluate(() => window.__p4reset());
    return k;
  })();
  ok(midKind.boss === kindOrder[0] && midKind.wave === kindOrder[0],
    "D2：章 1 BOSS 实体携带行为类型（破塔者）", JSON.stringify(midKind));

  const finKindPlan = await p.evaluate(() => {
    const a = window.__audit, S = a.raw;
    window.__p4reset();
    const i = S.run.nodes.findIndex(n => n.type === "boss" && n.final === true);
    a.runSettleNode(i);
    return a.wavePlan();
  });
  ok(finKindPlan.boss === true && finKindPlan.bossKind === kindOrder[2],
    "D2：末章 BOSS 结算 → bossKind=孵化者", JSON.stringify(finKindPlan));

  // ---------- 【13】D2：拆塔型 —— 锁定真塔并拆塔 ----------
  await p.evaluate(() => {
    const a = window.__audit, S = a.raw;
    window.__p4reset();
    a.place("mg", 3, 3);
    a.spawnBossKind("breaker");
    const b = S.bossEnemy, tw = S.towers.find(t => !t.dead);
    // 把塔挪到 BOSS 旁 1.5 格（攻击距离 2.2 内）：行为测试只验拆塔逻辑，不验寻路
    tw.__d2hp0 = tw.hp;
    tw.pos.set(b.pos.x + 1.5, 0, b.pos.z);
    if (tw.mesh) tw.mesh.position.copy(tw.pos);
    window.__d2tw = true;
  });
  await p.waitForFunction(() => {
    const S = window.__audit.raw;
    const tw = S.towers.find(t => t.__d2hp0 != null);
    return !tw || tw.dead || tw.hp < tw.__d2hp0;
  }, { timeout: 15000 }).catch(() => {});
  const brk = await p.evaluate(() => {
    const S = window.__audit.raw;
    const tw = S.towers.find(t => t.__d2hp0 != null);
    const b = S.bossEnemy;
    const out = { hp0: tw ? tw.__d2hp0 : null, hp1: tw ? Math.round(tw.hp) : null,
      dead: tw ? !!tw.dead : true, kind: b ? b.bossKind : null };
    if (tw && b) out.dist = +b.pos.distanceTo(tw.pos).toFixed(2);
    return out;
  });
  ok((brk.hp1 < brk.hp0 || brk.dead) && brk.dist != null && brk.dist <= 2.6 && brk.kind === "breaker",
    "D2：拆塔型锁定真塔并造成伤害（塔掉血/被拆，BOSS 在攻击距离内）", JSON.stringify(brk));

  // ---------- 【14】D2：追击型 —— 追玩家并造成伤害 ----------
  await p.evaluate(() => {
    const a = window.__audit, S = a.raw;
    window.__p4reset();
    a.spawnBossKind("chaser");
    const b = S.bossEnemy;
    S.player.pos.set(b.pos.x + 1.5, 0, b.pos.z);     // 攻击距离 2.6 内
    S.player.hp = 100;
    S.player.down = false; S.player.soul = false;
    window.__d2dist0 = +b.pos.distanceTo(S.player.pos).toFixed(2);
  });
  await p.waitForFunction(() => window.__audit.state().playerHp < 100, { timeout: 15000 }).catch(() => {});
  const chs = await p.evaluate(() => ({ hp: window.__audit.state().playerHp, kind: window.__audit.bossKind() }));
  ok(chs.hp < 100 && chs.kind === "chaser",
    "D2：追击型追玩家并造成伤害", JSON.stringify({ 初始: 100, 后: chs.hp, kind: chs.kind }));

  // ---------- 【15】D2：召唤型 —— 全阶段周期召唤虫群 ----------
  await p.evaluate(() => {
    const a = window.__audit, S = a.raw, CFG = window.CFG;
    window.__p4reset();
    window.__d2sw0 = S.spawned.swarm || 0;
    a.spawnBossKind("summoner");
    S.bossSummonT = 0.05;                              // 首召倒计时原为 10 秒，测试提速
    CFG.boss.kinds.summoner.summonEvery = 0.5;         // 测试提速，结束后还原
  });
  await p.waitForFunction(() => {
    const S = window.__audit.raw;
    return (S.spawned.swarm || 0) >= window.__d2sw0 + 2;
  }, { timeout: 15000 }).catch(() => {});
  const sum = await p.evaluate(() => {
    const S = window.__audit.raw, CFG = window.CFG;
    CFG.boss.kinds.summoner.summonEvery = 8;           // 还原
    return { summoned: (S.spawned.swarm || 0) - window.__d2sw0, kind: window.__audit.bossKind() };
  });
  ok(sum.summoned >= 2 && sum.kind === "summoner",
    "D2：召唤型全阶段周期召唤虫群", JSON.stringify(sum));

  // ---------- 【16】D2：末章（孵化者）保留 T13 三阶段全套 ----------
  const ph3 = await p.evaluate(() => {
    const a = window.__audit, S = a.raw, CFG = window.CFG;
    window.__p4reset();
    a.spawnBossKind("summoner");
    const b = S.bossEnemy;
    return { kind: b.bossKind, phase: b.phase, immune: b.immune,
      hp: b.hp, ph0: CFG.boss.phases[0].hp, n: CFG.boss.phases.length };
  });
  ok(ph3.n === 3 && ph3.phase === 0 && ph3.hp === ph3.ph0 && ph3.immune === "weapon" && ph3.kind === "summoner",
    "D2：末章（孵化者）保留 T13 三阶段全套（阶段 1 武器免疫血量池原样）", JSON.stringify(ph3));

  // ---------- 【8】shop：3 槽 / 买不起置灰不扣费 / 能买 ----------
  const shop = await p.evaluate(() => {
    const a = window.__audit, S = a.raw;
    window.__p4reset();
    S.run.layer = 0;                     // D1 测试序推进过层号：重置，让 openMap 有可选节点
    S.material = 0;
    a.forceNode("shop");
    const cards = document.querySelectorAll("#shopGrid .up-card");
    const grid = document.getElementById("shopGrid");
    const slots = window.CFG.runMap.shop.slots.slice();
    return {
      n: cards.length, slots,
      cant: document.querySelectorAll("#shopGrid .up-card.cant").length,
      phase: a.state().phase, mat0: S.material
    };
  });
  // 买不起：真鼠标点第一张
  await clickBox("#shopGrid .up-card.cant");
  await sleep(200);
  const poor = await p.evaluate(() => ({
    mat: window.__audit.raw.material,
    extra: window.__audit.raw.extraSlot || 0,
    phase: window.__audit.state().phase
  }));
  ok(shop.n === 3 && shop.phase === "shop" && shop.cant === 3,
    "shop 节点：3 个槽位，买不起时全部置灰", JSON.stringify({ 槽位: shop.n, 置灰: shop.cant, slots: shop.slots }));
  ok(poor.mat === 0 && poor.extra === 0 && poor.phase === "shop",
    "买不起时点击不扣费、面板不关", JSON.stringify(poor));

  // 有建材：买「塔位 +1」
  const bought = await p.evaluate(() => {
    const a = window.__audit, S = a.raw;
    S.material = 100; a.addMaterial(0);          // 触发一次 HUD/置灰刷新
    const i = window.CFG.runMap.shop.slots.indexOf("extraSlot");
    const okBuy = a.buyShop(i);
    return { okBuy, extra: S.extraSlot || 0, mat: S.material, phase: a.state().phase };
  });
  ok(bought.okBuy === true && bought.extra === 1 && bought.mat === 70,
    "shop 买「塔位 +1」：扣 30、塔位 +1", JSON.stringify(bought));
  const shopClosed = await p.evaluate(() => window.__audit.closeShop());
  ok(shopClosed === "map", "离开商店后回到路线选择", JSON.stringify({ phase: shopClosed }));

  // ---------- 【9】event：3 个事件都能结算（含失败分支） ----------
  const evs = await p.evaluate(() => {
    const a = window.__audit, S = a.raw, CFG = window.CFG, out = {};
    window.__p4reset();

    // 商人：建材不足 = 失败分支
    S.material = 0;
    a.openEvent("merchant");
    out.merchantPoor = a.eventPick(0);
    out.merchantPoorMat = S.material;
    a.closeEvent();

    // 商人：建材足够
    S.material = 100; a.addMaterial(0);
    a.openEvent("merchant");
    out.merchantPay = a.eventPick(0);
    out.merchantMat = S.material;
    a.closeEvent();

    // 祭坛：扣 20 血换塔位
    S.player.hp = 100;
    const slot0 = S.extraSlot || 0;
    a.openEvent("altar");
    out.altar = a.eventPick(0);
    out.altarHp = Math.round(S.player.hp);
    out.altarSlot = (S.extraSlot || 0) - slot0;
    a.closeEvent();

    // 军械箱：拿弹药
    S.res.mechanical = 10; S.ammo = 10;
    a.openEvent("cache");
    out.cache = a.eventPick(0);
    out.cacheAmmo = S.res.mechanical;
    a.closeEvent();

    out.ids = a.eventIds();
    return out;
  });
  const evOk = evs.merchantPoor && evs.merchantPoor.ok === false && evs.merchantPoorMat === 0
    && evs.merchantPay && evs.merchantPay.ok === true && evs.merchantMat === 50
    && evs.altar && evs.altar.ok === true && evs.altarHp === 80 && evs.altarSlot === 1
    && evs.cache && evs.cache.ok === true && evs.cacheAmmo === 30;
  ok(evs.ids.length === 3 && evOk, "3 个事件都能触发并正确结算（含建材不足的失败分支）",
    JSON.stringify({ ids: evs.ids, 商人穷: evs.merchantPoor, 商人付: evs.merchantMat,
      祭坛: [evs.altarHp, evs.altarSlot], 军械: evs.cacheAmmo }));

  // ---------- 截图：地图覆盖层 ----------
  await p.evaluate(() => {
    const a = window.__audit, S = a.raw;
    window.__p4reset();
    a.runBegin(20261210);
    a.raw.extraSlot = 0;
    S.run.layer = 1;                       // 停在第一个分叉，看得到两条支线
    a.openMap();
  });
  await sleep(400);
  await p.screenshot({ path: out + "\\P4_节点地图.png" });

  const data = { seeds: gens.map(g => ({ seed: g.seed, nodes: g.nodes, sizes: g.sizes })),
    begin, five, rest, elite, eliteClear, shop, bought, evs };
  fs.writeFileSync(out + "\\P4_验收数据.json", JSON.stringify(data, null, 1), "utf8");

  console.log("PASS_COUNT", pass, "FAIL_COUNT", fail);
  console.log("ERRORS:", errs.length ? errs.join(" | ") : "none");
  await b.close();
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error("FATAL", e && e.stack || e); process.exit(2); });
