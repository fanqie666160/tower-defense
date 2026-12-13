/* 双人塔防 P0 — 权威服（T07）
 * 运行：node server/index.js
 * 依赖：server/node_modules/ws（离线拷贝）
 */
const { WebSocketServer } = require("ws");

const PORT = 8100;
const TICK_HZ = 20;
const SNAP_HZ = 15;

// 服务端数值（与 js/config.js 对齐；服务器不读浏览器文件）
const CFG = {
  mapRadius: 30,
  coreHp: 300,
  weapon: { damage: 8, range: 22, spread: 0.02 },
  // 六把武器权威伤害（与 js/config.js 对齐）；客户端 shoot 带 weaponId，按此表扣血
  weapons: {
    staff: 16, dagger: 26, rifle: 8, chainsaw: 7, longsword: 15, shortbow: 13
  },
  // Boss 三阶段（削弱版，与单机一致）；每个阶段一套独立血量池
  boss: {
    phases: [
      { hp: 1200, immune: 'weapon', label: '武器免疫！', hint: '用塔打' },
      { hp: 750,  immune: 'tower',  label: '塔免疫！',   hint: '用武器打' },
      { hp: 1800, immune: 'none',   label: '全力！',     hint: '一起上' }
    ],
    transitionSec: 5
  },
  buildCd: 9,
  towerLimit: 5,
  soulTowerLimit: 2,
  placeRange: 12,
  // NET 卡：敌人表对齐 js/config.js（P2 四类 + hunter；行为字段同步拷贝）
  enemies: {
    swarm:   { hp: 15,   speed: 3.4, damage: 4,  scale: 0.65, flying: false },
    armored: { hp: 200,  speed: 1.3, damage: 12, scale: 1.25, flying: false },
    flyer:   { hp: 40,   speed: 2.7, damage: 8,  scale: 0.9,  flying: true },
    boss:    { hp: 1200, speed: 1.0, damage: 25, scale: 2.3,  flying: false, armor: 0.25 },
    hunter:  { hp: 80,   speed: 2.6, damage: 12, scale: 0.85, flying: false,
               debuff: 'disarm', range: 2, cooldown: 6 },
    breaker: { hp: 90,   speed: 3.0, damage: 8,  scale: 1.0,  flying: false,
               target: 'tower', atkRange: 1.7, atkCd: 1.2 },
    shielder:{ hp: 120,  speed: 1.6, damage: 10, scale: 1.1,  flying: false,
               shield: { arc: 60, mul: 0.3 } },
    bomber:  { hp: 45,   speed: 4.2, damage: 0,  scale: 0.8,  flying: false,
               explode: { trigger: 2.0, radius: 3.0, damage: 35, warn: 0.4 } },
    splitter:{ hp: 70,   speed: 1.8, damage: 9,  scale: 1.0,  flying: false, armor: 0.1,
               split: { count: 2, hp: 40 } },
    // ===== P16：关卡专属怪物池（与 js/config.js 同名同数值；联机走"近似版"行为）=====
    // 联机的完整机制限制：地表危害（燃烧区/熔岩池）、钻地潜行、击退 不模拟，
    // 全部退化成「走向目标 + 到达后扣血」——数值一致，机制单机才有。
    drone:    { hp: 35,  speed: 4.6, damage: 0,  scale: 0.85, flying: true,
                explode: { trigger: 2.5, radius: 3.5, damage: 30, warn: 0.4 } },
    dropod:   { hp: 160, speed: 1.2, damage: 0,  scale: 1.3,  flying: false, armor: 0.2,
                summon: { type: 'sapper', every: 7, count: 2 } },
    scavenger:{ hp: 70,  speed: 2.4, damage: 10, scale: 0.95, flying: false },
    sapper:   { hp: 60,  speed: 3.8, damage: 0,  scale: 0.9,  flying: false,
                explode: { trigger: 2.2, radius: 3.2, damage: 28, warn: 0.5 } },
    sentry:   { hp: 220, speed: 0,   damage: 8,  scale: 1.15, flying: false, armor: 0.3,
                target: 'player', range: 15, atkCd: 2.5 },
    magma:    { hp: 90,  speed: 2.2, damage: 12, scale: 1.0,  flying: false, armor: 0.15 },
    cinder:   { hp: 22,  speed: 5.2, damage: 0,  scale: 0.5,  flying: false,
                explode: { trigger: 1.8, radius: 2.6, damage: 18, warn: 0.25 } },
    slag:     { hp: 480, speed: 1.1, damage: 40, scale: 1.6,  flying: false, armor: 0.45,
                target: 'tower', atkRange: 2.2, atkCd: 1.6 },
    driller:  { hp: 200, speed: 3.0, damage: 15, scale: 1.1,  flying: false, armor: 0.1 },
    forge:    { hp: 600, speed: 1.4, damage: 12, scale: 1.5,  flying: false, armor: 0.3 },
    // P17：第 2 关第 5 波 BOSS「拾荒巨兽」。不走 CFG.boss 的三阶段血池，
    // 单条血 + 服务端 armor；三阶段（捡废铁加甲 / 拆零件投掷 / 冲撞推塔）
    // 由客户端 updateScrapper 按血量比例推，联机时两边各自表现，血量以服务端为准。
    boss_scrapper: { hp: 1300, speed: 1.15, damage: 34, scale: 1.0, flying: false, armor: 0.35 },
  boss_airtower: { hp: 2880, speed: 0.0, damage: 46, scale: 1.0, flying: false, armor: 0.22 },
  boss_dropship: { hp: 2000, speed: 1.35, damage: 30, scale: 1.0, flying: true, armor: 0.18 }
  },
  // NET 卡：波次表对齐 js/config.js（P2 混合表；nodeStart 模式下 mix 也可由 host 上报）
  waves: [
    { count: 12, mix: { swarm: 1 }, interval: 0.85 },
    { count: 13, mix: { swarm: 0.78, bomber: 0.22 }, interval: 0.8 },
    { count: 14, mix: { swarm: 0.5, armored: 0.15, shielder: 0.35 }, interval: 0.75 },
    { count: 16, mix: { swarm: 0.3, flyer: 0.2, breaker: 0.35, hunter: 0.15 }, interval: 0.7 },
    { count: 18, mix: { swarm: 0.25, armored: 0.12, bomber: 0.22, splitter: 0.26, hunter: 0.15 }, interval: 0.65 },
    { count: 1,  mix: { boss: 1 }, interval: 1 }
  ],
  // P13：主线结构表（与 js/config.js 的 structure 逐项对齐）。
  // waves[] 里那 6 条只当"怪物配方 + 基础间隔"的模板用，真正的数量/血量/批次从这里算，
  // 不能再拿 12~18 那套小数字当本波总量 —— 那是联机和单机怪量差三倍的根源。
  structure: {
    totalWaves: 15,
    bossWaves: [5, 10, 15],
    waveBossKinds: { 5: 'breaker', 10: 'chaser', 15: 'summoner' },
    hpGrowth: 0.10,
    countGrowth: 0.13,
    countMode: 'compound',   // 'compound' = ×(1+g)^(n-1)；'linear' = 1+(n-1)*g
    baseCount: 38,
    batchBase: 1,
    batchPerWave: 0.36,
    maxAlive: 112,
    intervalFloor: 0.16,
    intervalDecay: 0.955
  },
  // NET 卡：D2 BOSS 行为三型（与客户端 CFG.boss.kinds 对齐）
  bossKinds: {
    breaker:  { atkRange: 2.2, atkCd: 1.2, speedMul: 0.9 },   // 锁最近塔拆塔
    chaser:   { atkRange: 2.6, atkCd: 1.4, speedMul: 1.25 },  // 追玩家
    summoner: { summonEvery: 8, summonCount: 3 }              // 周期召唤虫群
  },
  // NET 卡：P5 协同参数（与客户端 CFG.coop 对齐）
  coop: { executeWindowMs: 1500, gift: { range: 3, ammo: 5, material: 10, cooldown: 3 } },
  // NET 卡：nodeStart 参数校验上限（host 上报，防手滑/作弊把波刷爆）
  nodeLimits: { maxCount: 50, maxHpMul: 10, maxCountMul: 4 },
  // 塔的权威数值（NET 卡对齐 js/config.js 九塔；attackMode 近似：summon→single / marker→不攻击）
  towers: {
    flame:   { hp: 120, range: 8,  kind: 'aura',   dps: 6, rate: 0.5 },
    frost:   { hp: 120, range: 8,  kind: 'aura',   dps: 2, rate: 0.5 },
    wall:    { hp: 160, range: 6,  kind: 'wall',   damage: 15, rate: 1 },
    mg:      { hp: 140, range: 15, kind: 'single', damage: 2.5, rate: 0.125 },
    pierce:  { hp: 150, range: 16, kind: 'single', damage: 20, rate: 0.8, armorMul: 2 },
    drone:   { hp: 130, range: 8,  kind: 'single', damage: 8, rate: 0.5 },
    execute: { hp: 110, range: 16, kind: 'single', damage: 18, rate: 1, executeLine: 0.3 },
    mark:    { hp: 100, range: 5,  kind: 'marker', damage: 0, rate: 1 },
    hound:   { hp: 130, range: 6,  kind: 'single', damage: 12, rate: 0.83 }
  }
};

const rooms = new Map();
let enemySeq = 1;

function room(code) {
  if (!rooms.has(code)) {
    rooms.set(code, {
      code, players: new Map(), enemies: [], towers: [],
      core: CFG.coreHp, wave: 0, tick: 0,
      spawning: 0, spawnLeft: 0, spawnAcc: 0, spawnInterval: 1,
      batch: 1,                     // P13：一次刷几只（随波次涨），与客户端 structure.batchPerWave 对齐
      clearSent: false,             // P13：本波清波事件是否已广播
      waveHpMul: 1, waveCountMul: 1,   // P13：本波血量/数量倍率（原来只广播不生效）
      waveTimer: 4, bossWave: false,
      material: {},                 // P1：建材按 playerId 记账（客户端只报增量，服务端裁定）
      // NET 卡：nodeStart 模式（true = 波次推进由 host 上报 nodeStart 驱动，不走 CFG.waves 直线）
      nodeMode: false, nodeType: 'combat', nodeBoss: false, nodeBossKind: null,
      spawnMix: null,               // nodeStart 上报的 mix（null = 用 CFG.waves 表）
      summonT: 0,                   // summoner 型 BOSS 召唤计时
      metaSet: null, metaOwner: null,   // NET ④：军械库共享属性（取双方更高）
      hitLog: new Map(),            // NET ①：enemyId -> { id, t } 最近一次玩家命中（协同处决窗口）
      started: false, over: false, nextId: 1, emptyTimer: null
    });
  }
  return rooms.get(code);
}

// 生成未被占用的 4 位房号
function genRoomCode() {
  for (let i = 0; i < 200; i++) {
    const c = String(1000 + Math.floor(Math.random() * 9000));
    if (!rooms.has(c)) return c;
  }
  return String(1000 + (Date.now() % 9000));
}

function send(ws, msg) {
  if (ws && ws.readyState === 1) ws.send(JSON.stringify(msg));
}
function broadcast(rm, msg) {
  const s = JSON.stringify(msg);
  for (const p of rm.players.values()) {
    if (p.ws && p.ws.readyState === 1) p.ws.send(s);
  }
}
function broadcastExcept(rm, exceptId, msg) {
  const s = JSON.stringify(msg);
  for (const [id, p] of rm.players) {
    if (id === exceptId) continue;
    if (p.ws && p.ws.readyState === 1) p.ws.send(s);
  }
}

// ===== 刷怪与推进 =====
// NET 卡：opts = { count, interval, mix, hpMul, boss, bossKind, nodeType, node }
// node=true 时进入 nodeStart 模式：波次推进不再由 waveTimer 直线驱动（旧路径对未上报节点模式完全保留）
function startWave(rm, n, opts) {
  opts = opts || {};
  // P17：记下当前关卡号（1/2/3），刷 BOSS 时要按关区分是哪个 boss
  if (opts.stage) rm.stage = Math.max(1, Math.min(9, Math.round(Number(opts.stage) || 1)));
  let cfg;
  if (opts.node) {
    // P17：nodeMode 的 mix 由 host 上报，第 2 关第 5 波的 boss 键在这里统一改写成 boss_scrapper，
    // 免得 host / guest 版本不一致时一边出老 BOSS 一边出新 BOSS
    const mix2 = Object.assign({}, opts.mix || {});
    if (mix2.boss && (rm.stage || 1) === 2 && n === 5) {
      delete mix2.boss;
      mix2.boss_scrapper = 1;
    }
    if (mix2.boss && (rm.stage || 1) === 2 && n === 10) {
      delete mix2.boss;
      mix2.boss_dropship = 1;
    }
    if (mix2.boss && (rm.stage || 1) === 2 && n === 15) {
      delete mix2.boss;
      mix2.boss_airtower = 1;
    }
    cfg = {
      count: opts.count,
      interval: opts.interval || 0.8,
      mix: mix2
    };
    rm.nodeMode = true;
    rm.nodeType = opts.nodeType || 'combat';
    rm.nodeBoss = !!opts.boss;
    rm.nodeBossKind = opts.bossKind || null;
    rm.waveHpMul = Math.min(CFG.nodeLimits.maxHpMul, opts.hpMul || 1);
    rm.waveCountMul = Math.min(CFG.nodeLimits.maxCountMul, opts.countMul || 1);
  } else {
    // P13：旧直线路径也要吃和单机同一套结构表 —— 原来直接读 CFG.waves[n-1]，
    // 那是 12~18 只的小数字表，而且只有 6 条，第 7 波就 return（联机必然卡死在第 7 波）。
    // 现在基数/曲线/血量成长/批次/间隔全部从 CFG.structure 派生，与客户端 startWave 对齐。
    const ST = CFG.structure;
    const tmpl = CFG.waves[n - 1] || CFG.waves[CFG.waves.length - 1];
    const isBoss = (ST.bossWaves || []).indexOf(n) >= 0;
    // P17：第 2 关第 5 波换成独立 BOSS「拾荒巨兽」，与客户端 startWave 的 S.bossType 判断保持一致
    const stageNo = rm.stage || 1;
    const bossType = (isBoss && stageNo === 2 && n === 5) ? 'boss_scrapper'
      : (isBoss && stageNo === 2 && n === 10) ? 'boss_dropship'
        : (isBoss && stageNo === 2 && n === 15) ? 'boss_airtower' : 'boss';
    const countMul = ST.countMode === 'linear'
      ? 1 + (n - 1) * ST.countGrowth
      : Math.pow(1 + ST.countGrowth, n - 1);
    const count = isBoss ? 1 : Math.max(1, Math.round((ST.baseCount || tmpl.count) * countMul));
    const interval = Math.max(ST.intervalFloor || 0.16,
      tmpl.interval * Math.pow(ST.intervalDecay || 0.955, n - 1));
    cfg = { count, interval, mix: isBoss ? { [bossType]: 1 } : tmpl.mix };
    rm.nodeMode = false;
    rm.nodeBoss = isBoss;
    rm.nodeBossKind = isBoss ? ((ST.waveBossKinds && ST.waveBossKinds[n]) || null) : null;
    rm.waveHpMul = 1 + (n - 1) * ST.hpGrowth;
    rm.waveCountMul = countMul;
    rm.batch = Math.max(1, Math.round((ST.batchBase || 1) + (n - 1) * (ST.batchPerWave || 0)));
  }
  rm.wave = n;
  rm.spawning = cfg.count;
  rm.spawnLeft = cfg.count;
  rm.spawnAcc = 0;
  rm.spawnInterval = cfg.interval;
  rm.waveTimer = 6;
  rm.clearSent = false;          // P13：每波开波都清一次清波标记，否则第 15 波的 final 广播会误伤后续
  rm.bossWave = rm.nodeBoss || !!cfg.mix.boss;
  rm.spawnMix = cfg.mix || null;
  rm.summonT = 0;
  console.log(`[room ${rm.code}] wave ${n} start (${cfg.count}${rm.nodeBossKind ? " " + rm.nodeBossKind : ""})`);
}

function spawnOne(rm) {
  // NET 卡：mix 来源优先级 = nodeStart 上报 > CFG.waves 表
  const cfg = rm.spawnMix ? { mix: rm.spawnMix } : (CFG.waves[rm.wave - 1] || { mix: { swarm: 1 } });
  let roll = Math.random(), acc = 0, type = "swarm";
  for (const k in cfg.mix) { acc += cfg.mix[k]; if (roll <= acc) { type = k; break; } }
  if (!CFG.enemies[type]) type = "swarm";
  const e = mkEnemy(type, Math.random() * Math.PI * 2, (CFG.mapRadius - 2), rm);
  rm.enemies.push(e);
}

// NET 卡：统一怪构造（splitter 分裂复用；x/z 由调用方给定）
// P13：第四个参数 rm 用来吃本波血量倍率 —— 原来 rm.waveHpMul 只广播不生效，
// 联机怪物从第 1 波到第 15 波都是同一条血，越打越软。
function mkEnemy(type, a, r, rm) {
  const ec = CFG.enemies[type];
  const hpMul = (rm && rm.waveHpMul) || 1;
  const e = {
    id: enemySeq++, type,
    x: Math.cos(a) * r, z: Math.sin(a) * r,
    hp: ec.hp * hpMul, maxHp: ec.hp * hpMul, atkCd: 0,
    faceX: 0, faceZ: 0            // shielder 正面判定：最近一次移动方向
  };
  if (ec.armor) e.armor = ec.armor;
  // Boss 出生进入阶段 1（武器免疫 → 用塔打），血量用阶段血量池初始化
  if (type === "boss") {
    e.phase = 0;
    e.maxHp = CFG.boss.phases[0].hp * hpMul;
    e.hp = CFG.boss.phases[0].hp * hpMul;
    e.immune = CFG.boss.phases[0].immune;
    e.transT = 0;
  }
  return e;
}

// ===== 塔投放校验（T08，顺序不可改） =====
function validatePlace(rm, me, m) {
  const p = rm.players.get(me);
  if (!p) return "TooFarFromPlayer";
  // 1 冷却
  if (p.buildCd > 0) return "OnCooldown";
  // 2 手牌（P0 手牌固定三座）
  if (!CFG.towers[m.type]) return "NotInHand";
  // 3 场上上限（常态 5 / 灵魂态 2）
  const limit = p.soul ? CFG.soulTowerLimit : CFG.towerLimit;
  if (rm.towers.filter(t => t.owner === me).length >= limit) return "OverCap";
  // 4 距离 / 落点
  const x = Number(m.x), z = Number(m.z);
  if (!isFinite(x) || !isFinite(z)) return "InvalidGround";
  if (Math.hypot(x - p.x, z - p.z) > CFG.placeRange) return "TooFarFromPlayer";
  if (Math.hypot(x, z) > CFG.mapRadius - 2 || Math.hypot(x, z) < 4) return "InvalidGround";
  return null;
}

// ===== 统一扣血（塔 / 武器共用）：免疫判定 + Boss 阶段血量池 =====
// source: 'weapon' | 'tower' | 'execute'；返回实际扣血量（0 = 被免疫吞掉）
// NET 卡新增可选参数：
//   hitDir { x, z } —— 射击/来源方向（weapon 传入），shielder 正面减伤判定用
//   opts { noExecute: true } —— 秒杀路径自身不再触发协同处决（防递归）
function damageEnemy(rm, e, dmg, source, by, hitDir, opts) {
  if (e.dead || e.hp <= 0) return 0;
  // 免疫：Boss 当前阶段对某来源免疫，或过渡中全免疫
  if (e.immune && (e.immune === source || e.immune === 'all')) {
    broadcast(rm, { type: "hit", enemyId: e.id, dmg: 0, immune: true, by: by || source });
    return 0;
  }
  // NET ③：shielder 正面 ±arc/2 度减伤（用来源位置→怪的方向与怪面朝方向夹角判定）
  const ec = CFG.enemies[e.type];
  if (ec && ec.shield && source === 'weapon' && hitDir && hitDir.fromX != null) {
    // 正面 = 怪的面朝方向（最近移动方向）。从怪看向射击者的向量与其面朝方向夹角小 → 打在正面
    const toShooterX = hitDir.fromX - e.x, toShooterZ = hitDir.fromZ - e.z;
    const len = Math.hypot(toShooterX, toShooterZ) || 1;
    const dot = ((e.faceX || 0) * toShooterX + (e.faceZ || 0) * toShooterZ) / len;
    if (dot > Math.cos((ec.shield.arc / 2) * Math.PI / 180)) {
      dmg = dmg * ec.shield.mul;
    }
  }
  // NET ①：协同处决裁决 —— 两个不同玩家在窗口内先后命中同一敌人。
  // 判定必须在本次扣血之前（否则 e.hp 已 ≤ 0，秒杀路径被入口短路）。
  if (by && by !== 'tower' && rm.players.has(by) && !(opts && opts.noExecute)) {
    const now = Date.now();
    const prev = rm.hitLog.get(e.id);
    if (prev && prev.id !== by && now - prev.t <= CFG.coop.executeWindowMs && !/^boss/.test(e.type)) {
      rm.hitLog.delete(e.id);
      const baseHp = Math.max(e.hp, 1);
      broadcast(rm, { type: "coopExecute", enemyId: e.id, by, withPlayer: prev.id,
        x: +e.x.toFixed(2), z: +e.z.toFixed(2) });
      return damageEnemy(rm, e, baseHp * 20, 'execute', by, null, { noExecute: true });
    }
    rm.hitLog.set(e.id, { id: by, t: now });
  }
  e.hp -= dmg;
  broadcast(rm, { type: "hit", enemyId: e.id, dmg: Math.round(dmg * 10) / 10, by: by || source });

  // Boss 血量池见底：不是直接死，而是进入 5 秒过渡 → 下一阶段
  if (e.hp <= 0 && e.type === "boss" && (e.phase || 0) < CFG.boss.phases.length - 1) {
    e.hp = 0;
    e.immune = 'all';
    e.transT = CFG.boss.transitionSec;
    const next = (e.phase || 0) + 1;
    const ph = CFG.boss.phases[next];
    broadcast(rm, { type: "bossPhase", phase: next, label: ph.label, hint: ph.hint, transSec: CFG.boss.transitionSec });
    console.log(`[room ${rm.code}] boss phase -> ${next + 1} (transition)`);
  }
  return dmg;
}

// ===== 塔的权威伤害 =====
// NET ③：塔伤吃所有者的 loadout 乘区（流派/词条/装备合成后的 towerDamageMul）
function stepTowers(rm, dt) {
  for (const t of rm.towers) {
    // 塔对象字段是 towerType（见 placeTower 广播）；旧写法 t.type 取到的是消息类型 "towerSpawn"，导致塔永不攻击
    const tc = CFG.towers[t.towerType || t.type];
    if (!tc) continue;
    // NET：塔可被打死（breaker 拆塔 / bomber 爆炸），死亡从场上移除
    if (t.hp <= 0) {
      rm.towers.splice(rm.towers.indexOf(t), 1);
      broadcast(rm, { type: "towerDestroy", towerId: t.id });
      continue;
    }
    const tdMul = (rm.players.get(t.owner) || {}).towerDamageMul || 1;
    t.cd = (t.cd || 0) - dt;
    if (t.cd > 0) continue;
    t.cd = tc.rate;
    if (tc.kind === 'aura') {
      for (const e of rm.enemies) {
        if (CFG.enemies[e.type].flying) continue;
        if (Math.hypot(e.x - t.x, e.z - t.z) <= tc.range) damageEnemy(rm, e, tc.dps * tc.rate * tdMul, 'tower', 'tower');
      }
    } else if (tc.kind === 'single') {
      let best = null, bd = tc.range;
      for (const e of rm.enemies) {
        const d = Math.hypot(e.x - t.x, e.z - t.z);
        if (d < bd) { bd = d; best = e; }
      }
      if (best) {
        let dmg = tc.damage * tdMul;
        if (tc.armorMul && best.armor) dmg *= tc.armorMul;
        if (tc.executeLine && best.hp / best.maxHp < tc.executeLine) dmg = best.hp + 9999;
        damageEnemy(rm, best, dmg, 'tower', 'tower');
      }
    }
    // wall（元素墙）/ marker（标记塔）：NET 卡联机近似——wall 走 aura 半径逻辑、marker 不造成伤害（客户端表现）
    else if (tc.kind === 'wall') {
      for (const e of rm.enemies) {
        if (Math.hypot(e.x - t.x, e.z - t.z) <= tc.range) damageEnemy(rm, e, tc.damage * tdMul, 'tower', 'tower');
      }
    }
  }
}

// ===== Boss 阶段推进 =====
function stepBoss(rm, dt) {
  for (const e of rm.enemies) {
    if (e.type !== 'boss' || !(e.transT > 0)) continue;
    e.transT -= dt;
    if (e.transT > 0) continue;
    e.transT = 0;
    const next = (e.phase || 0) + 1;
    const ph = CFG.boss.phases[next];
    if (!ph) { e.hp = 0; continue; }   // 兜底：不该发生（最后一阶段不走过渡）
    e.phase = next;
    e.maxHp = ph.hp;
    e.hp = ph.hp;
    e.immune = ph.immune === 'none' ? null : ph.immune;
    broadcast(rm, { type: "bossEnter", phase: next, label: ph.label, hint: ph.hint });
    console.log(`[room ${rm.code}] boss entered phase ${next + 1}`);
  }
}

// ===== 每 tick 推进 =====
function stepRoom(rm, dt) {
  rm.tick++;

  // 未开局或已结束：不刷怪、不推进（房主点开始后才真正开打）
  if (!rm.started || rm.over) return;

  // 玩家放置冷却 / 互赠冷却
  for (const p of rm.players.values()) {
    if (p.buildCd > 0) p.buildCd -= dt;
    if (p.giftCd > 0) p.giftCd = Math.max(0, p.giftCd - dt);
  }

  // 刷怪
  // P13：和客户端一致 —— 一窝一窝出（batch 随波次涨）、同屏存活按 maxAlive 收口。
  // 原来是每秒 1 只、没有上限，第 12 波 146 只会排成一条长队慢慢挤出来。
  if (rm.spawning > 0) {
    rm.spawnAcc -= dt;
    if (rm.spawnAcc <= 0) {
      rm.spawnAcc = rm.spawnInterval;
      const ST = CFG.structure || {};
      const batch = Math.max(1, rm.batch || 1);
      const room = (ST.maxAlive || 72) - rm.enemies.length;
      if (room > 0) {
        const n = Math.min(batch, rm.spawning, room);
        for (let i = 0; i < n; i++) spawnOne(rm);
        rm.spawning -= n;
      }
      // room <= 0：满屏，等玩家清一点，下一次 tick 再补
    }
  } else if (rm.enemies.length === 0 && rm.wave > 0) {
    if (rm.nodeMode) {
      // NET ②：nodeStart 模式下推进由 host 的 nodeStart 驱动；服务端只广播清波事件（每波只发一次）
      if (!rm.clearSent) {
        rm.clearSent = true;
        // P20：原来这里永远不发 final —— nodeMode 是联机主线的正常模式，
        // 结果最后一波清空后客户端拿不到 finalNode，永远不弹通关结算（卡在休整）。
        const total = (CFG.structure && CFG.structure.totalWaves) || 15;
        const last = rm.wave >= total;
        broadcast(rm, { type: "waveClear", wave: rm.wave, nodeType: rm.nodeType, boss: rm.nodeBoss, bossKind: rm.nodeBossKind, final: last });
        console.log(`[room ${rm.code}] wave ${rm.wave} clear (${rm.nodeType}${last ? ", final" : ""})`);
      }
    } else if (rm.wave < ((CFG.structure && CFG.structure.totalWaves) || CFG.waves.length)) {
      // 旧直线模式（T07/T08 兼容）：自动接下一波
      // P13：波数上限改用 structure.totalWaves（15），原来卡在 CFG.waves.length=6，联机打完第 6 波就停
      rm.waveTimer -= dt;
      if (rm.waveTimer <= 0) startWave(rm, rm.wave + 1);
    } else if (!rm.clearSent) {
      // P13：第 15 波清完 = 通关，广播一次 waveClear 让客户端走结算（原来这里什么都不发，联机永远不结算）
      rm.clearSent = true;
      broadcast(rm, { type: "waveClear", wave: rm.wave, nodeType: rm.nodeType, boss: rm.nodeBoss, bossKind: rm.nodeBossKind, final: true });
      console.log(`[room ${rm.code}] all waves clear`);
    }
  }

  stepTowers(rm, dt);
  stepBoss(rm, dt);

  // 怪物移动 / 攻击（NET ③：新怪行为 + BOSS 三型；Boss 过渡中站桩、不攻击）
  for (let i = rm.enemies.length - 1; i >= 0; i--) {
    const e = rm.enemies[i];
    const ec = CFG.enemies[e.type];
    const transitioning = e.type === 'boss' && e.transT > 0;
    if (e.hp <= 0 && !transitioning) {
      // NET ③：splitter 死亡裂 2 只
      if (ec.split) {
        for (let k = 0; k < ec.split.count; k++) {
          const s = mkEnemy('swarm', Math.random() * Math.PI * 2, Math.hypot(e.x, e.z) || 2, rm);
          s.hp = s.maxHp = ec.split.hp;
          s.x = e.x + (Math.random() - 0.5) * 1.5;
          s.z = e.z + (Math.random() - 0.5) * 1.5;
          rm.enemies.push(s);
        }
        broadcast(rm, { type: "split", enemyId: e.id });
      }
      rm.enemies.splice(i, 1);
      continue;
    }
    if (transitioning) continue;

    // NET ③：bomber 引信 —— 进入触发距离开始倒计时，到点范围爆炸（核心/玩家/塔都吃伤）
    if (ec.explode) {
      if (e.fuse != null) {
        e.fuse -= dt;
        if (e.fuse <= 0) {
          broadcast(rm, { type: "boom", x: +e.x.toFixed(2), z: +e.z.toFixed(2), radius: ec.explode.radius });
          for (const p of rm.players.values()) {
            if (Math.hypot(p.x - e.x, p.z - e.z) <= ec.explode.radius) playerDamage(rm, p, ec.explode.damage);
          }
          for (const t of rm.towers) {
            if (Math.hypot(t.x - e.x, t.z - e.z) <= ec.explode.radius) {
              t.hp -= ec.explode.damage;
              broadcast(rm, { type: "towerHp", towerId: t.id, hp: Math.max(0, Math.round(t.hp)) });
            }
          }
          if (Math.hypot(e.x, e.z) <= ec.explode.radius) rm.core = Math.max(0, rm.core - ec.explode.damage);
          rm.enemies.splice(i, 1);
          continue;
        }
      } else {
        // P16：爆炸怪不再只判核心 —— 玩家/塔进圈也要起爆（无人机俯冲下来就是冲人去的）
        let near = Math.hypot(e.x, e.z) <= ec.explode.trigger;
        if (!near) {
          for (const p of rm.players.values()) {
            if (!p.down && Math.hypot(p.x - e.x, p.z - e.z) <= ec.explode.trigger) { near = true; break; }
          }
        }
        if (!near) {
          for (const t of rm.towers) {
            if (Math.hypot(t.x - e.x, t.z - e.z) <= ec.explode.trigger) { near = true; break; }
          }
        }
        if (near) {
          e.fuse = ec.explode.warn;
          broadcast(rm, { type: "boomWarn", enemyId: e.id, t: ec.explode.warn });
          continue;   // 引信期停止移动（与单机一致：武装引信后不再走）
        }
      }
    }

    // P16：空投舱 —— 周期在玩家附近投虫群（不是攻击，不打断移动）
    if (ec.summon) {
      if (e.summonT == null) e.summonT = ec.summon.every * 0.6;
      e.summonT -= dt;
      if (e.summonT <= 0) {
        e.summonT = ec.summon.every;
        let bp = null;
        for (const p of rm.players.values()) { if (!p.down) { bp = p; break; } }
        for (let k = 0; k < ec.summon.count; k++) {
          const a = Math.random() * Math.PI * 2, rr = 4 + Math.random() * 3;
          const ne = mkEnemy(ec.summon.type, a, 1, rm);
          ne.x = (bp ? bp.x : 0) + Math.cos(a) * rr;
          ne.z = (bp ? bp.z : 0) + Math.sin(a) * rr;
          rm.enemies.push(ne);
        }
        broadcast(rm, { type: "bossSummon", count: ec.summon.count });
      }
    }

    // 目标选择：默认打核心；breaker（含破塔型 BOSS）锁最近塔；chaser（追猎型 BOSS）/hunter 追玩家
    const kindCfg = e.type === 'boss' && rm.nodeBossKind ? CFG.bossKinds[rm.nodeBossKind] : null;
    const isTowerHunter = (ec.target === 'tower') || (kindCfg && kindCfg.atkRange && rm.nodeBossKind === 'breaker');
    const isPlayerHunter = (e.type === 'hunter') || (ec.target === 'player') || (rm.nodeBossKind === 'chaser');
    let tx = 0, tz = 0, targetDist = Math.hypot(e.x, e.z);
    let atkRange = ec.atkRange || (kindCfg && kindCfg.atkRange) || 4.5;
    let speedMul = kindCfg && kindCfg.speedMul ? kindCfg.speedMul : 1;
    if (isTowerHunter && rm.towers.length) {
      let bt = null, bd = Infinity;
      for (const t of rm.towers) {
        const d = Math.hypot(t.x - e.x, t.z - e.z);
        if (d < bd) { bd = d; bt = t; }
      }
      if (bt) { tx = bt.x; tz = bt.z; targetDist = bd; atkRange = ec.atkRange || (kindCfg ? kindCfg.atkRange : 1.7); }
      else { tx = 0; tz = 0; targetDist = Math.hypot(e.x, e.z); }
    } else if (isPlayerHunter) {
      let bp = null, bd = Infinity;
      for (const p of rm.players.values()) {
        if (p.down) continue;               // 手册 D2：玩家倒地兜底打核心，不追倒地玩家
        const d = Math.hypot(p.x - e.x, p.z - e.z);
        if (d < bd) { bd = d; bp = p; }
      }
      if (bp) { tx = bp.x; tz = bp.z; targetDist = bd; atkRange = ec.range || (kindCfg ? kindCfg.atkRange : 2); }
      else { tx = 0; tz = 0; targetDist = Math.hypot(e.x, e.z); atkRange = 4.5; }   // 全倒地兜底核心
    }

    if (targetDist > atkRange) {
      const dirX = (tx - e.x) / (targetDist || 1), dirZ = (tz - e.z) / (targetDist || 1);
      e.faceX = dirX; e.faceZ = dirZ;          // shielder 正面判定用
      const k = (ec.speed * speedMul * dt) / (targetDist || 1);
      e.x += dirX * ec.speed * speedMul * dt;
      e.z += dirZ * ec.speed * speedMul * dt;
      void k;
    } else {
      e.atkCd -= dt;
      if (e.atkCd <= 0) {
        // NET： summoner 型 BOSS 周期召唤（非攻击）；其余按目标结算
        if (kindCfg && rm.nodeBossKind === 'summoner' && e.type === 'boss') {
          e.atkCd = kindCfg.summonEvery;
          rm.summonT++;
          for (let k = 0; k < kindCfg.summonCount; k++) {
            rm.enemies.push(mkEnemy('swarm', Math.random() * Math.PI * 2, Math.hypot(e.x, e.z), rm));
          }
          broadcast(rm, { type: "bossSummon", count: kindCfg.summonCount });
          continue;
        }
        e.atkCd = ec.atkCd || (kindCfg && kindCfg.atkCd) || 1.5;
        if (isTowerHunter && rm.towers.length) {
          // 拆塔：锁距离内最近塔扣 hp（塔死亡在 stepTowers 统一移除）
          let bt = null, bd = Infinity;
          for (const t of rm.towers) {
            const d = Math.hypot(t.x - e.x, t.z - e.z);
            if (d <= atkRange && d < bd) { bd = d; bt = t; }
          }
          if (bt) {
            bt.hp -= ec.damage;
            broadcast(rm, { type: "towerHp", towerId: bt.id, hp: Math.max(0, Math.round(bt.hp)) });
          } else {
            rm.core = Math.max(0, rm.core - ec.damage);   // 手册 D2：无塔兜底打核心
          }
        } else if (isPlayerHunter) {
          let bp = null, bd = Infinity;
          for (const p of rm.players.values()) {
            const d = Math.hypot(p.x - e.x, p.z - e.z);
            if (d <= atkRange && d < bd) { bd = d; bp = p; }
          }
          if (bp) {
            if (e.type === 'hunter') {
              // 猎手命中 → 缴械 debuff（客户端本地应用 disarmT）
              broadcast(rm, { type: "disarm", targetId: bp.id, dur: 2 });
            }
            playerDamage(rm, bp, ec.damage);
          } else {
            rm.core = Math.max(0, rm.core - ec.damage);
          }
        } else {
          // 原版：啃核心（普通怪 + BOSS 无目标兜底）
          rm.core = Math.max(0, rm.core - ec.damage);
        }
      }
    }
  }

  if (rm.core <= 0) {
    // 核心失守：标记结束、广播结算，让客户端显示失败画面（不再偷偷重置满血）
    rm.core = 0;
    rm.over = true;
    rm.started = false;
    rm.enemies.length = 0;
    rm.spawning = 0;
    broadcast(rm, { type: "gameover", win: false, wave: rm.wave });
    console.log(`[room ${rm.code}] GAME OVER - core destroyed at wave ${rm.wave}`);
  }
}

// NET：服务端扣玩家 hp 并广播（input 上报的 hp 会被它覆盖；客户端收到后同步本地）
function playerDamage(rm, p, dmg) {
  p.hp = Math.max(0, Math.round((p.hp || 100) - dmg));
  broadcast(rm, { type: "playerDamage", playerId: p.id, hp: p.hp });
}

// ===== 武器命中（服务端射线 × 球体） =====
function handleShoot(rm, me, m) {
  // 按玩家当前武器查权威伤害（不再所有武器写死 5 点）
  const shooter = rm.players.get(me) || {};
  let dmg = CFG.weapons[m.weaponId] || CFG.weapons[shooter.weaponId] || CFG.weapon.damage;
  const sourceWeapon = m.weaponId || shooter.weaponId;
  // NET ③：武器伤害乘区（C3 流派 + P3 词条 + T05 联动 + D4 装备，客户端合成后 loadout 上报）
  dmg *= (shooter.weaponDamageMul || 1);
  // shielder 正面判定需要射击者位置（m.ox/oz = 射线起点）
  const hitDir = (m.ox != null) ? { fromX: m.ox, fromZ: m.oz } : null;
  // 优先采用客户端射线命中的目标 id（所见即所得）：客户端准星命中谁就扣谁
  // 客户端已用真实怪模型做 raycast，比服务端用固定高度/半径的近似判定更准
  if (m.targetId != null) {
    const target = rm.enemies.find(e => e.id === m.targetId);
    if (target) { damageEnemy(rm, target, dmg, 'weapon', me, hitDir); return; }
  }
  // 兜底：没有 targetId 时用几何判定（兼容旧客户端）
  let dx = m.dx, dy = m.dy, dz = m.dz;
  const len = Math.hypot(dx, dy, dz) || 1;
  dx /= len; dy /= len; dz /= len;
  let best = null, bestT = Infinity;
  for (const e of rm.enemies) {
    const ec = CFG.enemies[e.type];
    const ex = e.x - m.ox, ey = (ec.flying ? 6 : 1.2) - m.oy, ez = e.z - m.oz;
    const t = ex * dx + ey * dy + ez * dz;
    if (t < 0 || t > CFG.weapon.range) continue;
    const px = ex - dx * t, py = ey - dy * t, pz = ez - dz * t;
    const perp = Math.hypot(px, py, pz);
    if (perp <= 0.95 * ec.scale && t < bestT) { bestT = t; best = e; }
  }
  if (!best) return;
  damageEnemy(rm, best, dmg, 'weapon', me, hitDir);
}

// ===== 连接 =====
const wss = new WebSocketServer({ port: PORT });

wss.on("connection", (ws) => {
  let me = null, rm = null;

  ws.on("message", (raw) => {
    let m; try { m = JSON.parse(raw); } catch { return; }
    // ===== 创建房间：由房主发起；可指定房号（如一键脚本），未指定则服务端分配 =====
    if (m.type === "create") {
      let want = String(m.room || "").trim().toUpperCase();
      // NET 卡修正：放宽为 3-16 位大写字母/数字/下划线 —— 兼容验收脚本 t07_065930 式房号（旧 3-8 位纯字母数字会把它们丢成随机号，join 端查不到）
      if (!/^[A-Z0-9_]{3,16}$/.test(want)) want = "";
      const code = (!want || rooms.has(want)) ? genRoomCode() : want;
      rm = room(code);
      me = "p" + rm.nextId++;
      rm.hostId = me;
      rm.players.set(me, { ws, id: me, name: m.name || "host", x: 0, z: 15, yaw: 0, hp: 100, buildCd: 0,
        weaponDamageMul: 1, towerDamageMul: 1, ammo: 0, giftCd: 0, metaPct: null });
      send(ws, { type: "created", room: rm.code, playerId: me, players: rm.players.size });
      console.log(`[room ${rm.code}] created by ${me} (${m.name || "host"})`);
      return;
    }

    // ===== 加入房间：必须已存在，且未满员 =====
    if (m.type === "join") {
      const code = String(m.room || "").trim().toUpperCase();   // NET 卡：create 侧房号统一大写存储，join 侧同样归一（URL/手输大小写均可入房）
      if (!code) { send(ws, { type: "joinFail", reason: "ROOM_EMPTY" }); return; }
      const target = rooms.get(code);
      if (!target) { send(ws, { type: "joinFail", room: code, reason: "ROOM_NOT_FOUND" }); return; }
      if (target.players.size >= 2) { send(ws, { type: "joinFail", room: code, reason: "ROOM_FULL" }); return; }
      rm = target;
      if (rm.emptyTimer) { clearTimeout(rm.emptyTimer); rm.emptyTimer = null; }
      me = "p" + rm.nextId++;
      rm.players.set(me, { ws, id: me, name: m.name || "player", x: 0, z: 15, yaw: 0, hp: 100, buildCd: 0,
        weaponDamageMul: 1, towerDamageMul: 1, ammo: 0, giftCd: 0, metaPct: null });
      send(ws, { type: "welcome", playerId: me, room: rm.code, seed: 1, players: rm.players.size, started: rm.started });
      broadcastExcept(rm, me, { type: "peer", playerId: me, name: m.name || "player", joined: true, players: rm.players.size });
      // 房间已有塔，补发给新玩家
      for (const t of rm.towers) send(ws, { type: "towerSpawn", ...t });
      send(ws, { type: "materialSync", material: rm.material });   // P1：建材表补发
      // NET ④：军械库共享属性补发（后加入方立即拿到「取更高」集合）
      if (rm.metaSet) send(ws, { type: "metaShare", set: rm.metaSet, owner: rm.metaOwner });
      // NET ②：节点模式下补发当前 wave 的 mode 标记（guest 侧 startWave 联机分支依赖 nodeMode 语义）
      console.log(`[room ${rm.code}] ${me} joined (players=${rm.players.size})`);
      return;
    }
    if (!rm || !me) return;

    // ===== 开局：房主点开始后才刷怪，避免在菜单里白掉血 =====
    if (m.type === "start") {
      // 已结束的房间重新开局：完整复位（核心/波次/敌人/结束标记）
      if (rm.over) {
        rm.over = false;
        rm.core = CFG.coreHp;
        rm.wave = 0;
        rm.tick = 0;
        rm.enemies.length = 0;
        rm.towers.length = 0;
        rm.spawning = 0; rm.spawnLeft = 0; rm.spawnAcc = 0; rm.spawnInterval = 1;
        rm.waveTimer = 4; rm.bossWave = false;
        rm.material = {};                                   // P1：重开清零建材
        rm.hitLog.clear(); rm.clearSent = false;            // NET：清协同处决窗口 / 清波标记
        rm.nodeMode = false; rm.nodeBossKind = null; rm.spawnMix = null;
        broadcast(rm, { type: "reset" });
        broadcast(rm, { type: "materialSync", material: rm.material });
        console.log(`[room ${rm.code}] reset by ${me}`);
      }
      if (!rm.started) {
        rm.started = true;
        // NET 卡：nodeMode（联机节点地图）由 host 的 nodeStart 驱动第一波；旧直线模式自动开波
        if (!m.nodeMode && rm.wave === 0) startWave(rm, 1);
        broadcast(rm, { type: "started", wave: rm.wave, nodeMode: !!m.nodeMode });
        console.log(`[room ${rm.code}] started by ${me}${m.nodeMode ? " (nodeMode)" : ""}`);
      }
      return;
    }

    if (m.type === "input") {
      const p = rm.players.get(me);
      if (p) { p.x = m.x; p.z = m.z; p.yaw = m.yaw; p.hp = m.hp; p.down = !!m.down; p.soul = !!m.soul; }
    } else if (m.type === "weapon") {
      // 玩家开局三选一的武器；存下来供伤害判定兜底（shoot 消息也带 weaponId）
      const p = rm.players.get(me);
      if (p && CFG.weapons[m.weaponId]) p.weaponId = m.weaponId;
    } else if (m.type === "placeTower") {
      // T08：四项校验（顺序不可改）
      const tt = m.towerType || m.towerId || m.tower;
      const reason = validatePlace(rm, me, Object.assign({}, m, { type: tt }));
      if (reason) {
        send(ws, { type: "placeReject", reqId: m.reqId, reason });
        return;
      }
      const p = rm.players.get(me);
      if (p) p.buildCd = CFG.buildCd;
      const tw = {
        id: "t" + (rm.towers.length + 1) + "_" + rm.tick, towerType: tt, owner: me,
        x: +Number(m.x).toFixed(2), z: +Number(m.z).toFixed(2), yaw: m.yaw || 0,
        hp: CFG.towers[tt].hp, cd: 0
      };
      rm.towers.push(tw);
      broadcast(rm, Object.assign({}, tw, { type: "towerSpawn" }));
    } else if (m.type === "shoot") {
      handleShoot(rm, me, m);
    } else if (m.type === "ping") {
      broadcast(rm, { type: "ping", playerId: me, x: m.x, z: m.z, kind: m.kind });
    } else if (m.type === "material") {
      // P1：建材只认服务端累加结果，客户端不许自己加（避免两端各加一遍）
      const d = Number(m.delta) || 0;
      const cur = rm.material[me] || 0;
      rm.material[me] = Math.max(0, cur + d);
      broadcast(rm, { type: "materialSync", material: rm.material });
    } else if (m.type === "loadout") {
      // NET ③：C3 流派 + P3 词条 + T05 联动 + D4 装备合成后的伤害乘区上报（只认数字与上限）
      const p = rm.players.get(me);
      if (!p) return;
      const w = Math.min(10, Math.max(0.1, Number(m.weaponDamageMul) || 1));
      const t = Math.min(10, Math.max(0.1, Number(m.towerDamageMul) || 1));
      p.weaponDamageMul = w;
      p.towerDamageMul = t;
      if (m.school) p.school = String(m.school).slice(0, 16);
      // NET ③：流派广播给队友（客户端据对方流派算共鸣/反应）
      if (p.school) broadcastExcept(rm, me, { type: "peerSchool", playerId: me, school: p.school });
      console.log(`[room ${rm.code}] ${me} loadout w=${w} t=${t} school=${p.school || "-"}`);
    } else if (m.type === "metaShare") {
      // NET ④：军械库共享属性 —— 双方上报各自的装备加成，服务端合成「取更高」集合广播。
      // 共享只在局内生效：服务端不落盘，双方存档互不写入。
      const p = rm.players.get(me);
      if (!p || !m.pct || typeof m.pct !== "object") return;
      const pct = {
        weaponDamagePct: Math.min(50, Math.max(0, Number(m.pct.weaponDamagePct) || 0)),
        hpPct:           Math.min(50, Math.max(0, Number(m.pct.hpPct) || 0)),
        moveSpeedPct:    Math.min(50, Math.max(0, Number(m.pct.moveSpeedPct) || 0)),
        towerDamagePct:  Math.min(50, Math.max(0, Number(m.pct.towerDamagePct) || 0))
      };
      p.metaPct = pct;
      p.name = String(m.name || p.name).slice(0, 20);
      // 合成：逐项取双方更高
      const all = [...rm.players.values()].filter(q => q.metaPct);
      if (all.length) {
        const mx = k => Math.max(...all.map(q => q.metaPct[k]));
        rm.metaSet = {
          weaponDamagePct: mx("weaponDamagePct"), hpPct: mx("hpPct"),
          moveSpeedPct: mx("moveSpeedPct"), towerDamagePct: mx("towerDamagePct")
        };
        rm.metaOwner = all.slice().sort((a, b) =>
          (b.metaPct.weaponDamagePct + b.metaPct.hpPct + b.metaPct.moveSpeedPct + b.metaPct.towerDamagePct)
          - (a.metaPct.weaponDamagePct + a.metaPct.hpPct + a.metaPct.moveSpeedPct + a.metaPct.towerDamagePct))[0].name;
        broadcast(rm, { type: "metaShare", set: rm.metaSet, owner: rm.metaOwner });
        console.log(`[room ${rm.code}] metaShare owner=${rm.metaOwner} ${JSON.stringify(rm.metaSet)}`);
      }
    } else if (m.type === "nodeStart") {
      // NET ②：节点地图联机 —— host 上报节点推进（服务端校验范围后权威开波）。
      // 校验：只有房主能发；参数在 nodeLimits 内；mix 键必须是已知怪类型。
      if (me !== rm.hostId) { send(ws, { type: "nodeReject", reason: "NOT_HOST" }); return; }
      const L = CFG.nodeLimits;
      const count = Math.min(L.maxCount, Math.max(1, Math.round(Number(m.count) || 1)));
      const nodeType = ["combat", "elite", "boss", "rest", "shop", "event"].includes(m.nodeType) ? m.nodeType : "combat";
      const bossKind = ["breaker", "chaser", "summoner"].includes(m.bossKind) ? m.bossKind : null;
      let mix = null;
      if (m.mix && typeof m.mix === "object") {
        mix = {};
        let sum = 0;
        for (const k in m.mix) {
          if (!CFG.enemies[k] || !(Number(m.mix[k]) > 0)) continue;
          mix[k] = Number(m.mix[k]); sum += mix[k];
        }
        if (!Object.keys(mix).length || sum <= 0) mix = null;
      }
      const n = Math.min(999, Math.max(1, Math.round(Number(m.wave) || rm.wave + 1)));
      // P15：关卡号（客户端的 15 波关卡，服务端只做校验与透传，布局由各端本地重建）
      const stage = Math.min(9, Math.max(1, Math.round(Number(m.stage) || 1)));
      rm.clearSent = false;
      startWave(rm, n, {
        node: true, count, interval: m.interval,
        mix: mix || CFG.waves[(n - 1) % (CFG.waves.length - 1)].mix,
        hpMul: m.hpMul, countMul: m.countMul,
        boss: nodeType === "boss" || !!m.boss, bossKind, nodeType,
        stage                            // P20：原来漏传，rm.stage 永远是 1，第 2 关 BOSS 一律刷成老 boss
      });
      // 广播给双方（guest 本地按同样参数走 startWave 的联机分支：本地不刷怪）
      broadcast(rm, { type: "nodeStart", wave: n, nodeType, count,
        hpMul: rm.waveHpMul, countMul: rm.waveCountMul,
        boss: nodeType === "boss" || !!m.boss, bossKind, mix: rm.spawnMix, interval: rm.spawnInterval, stage });
    } else if (m.type === "mapSeed") {
      // NET ②：host 把节点地图种子转发给队友（服务端不解析内容）
      broadcastExcept(rm, me, { type: "mapSeed", seed: m.seed >>> 0 });
    } else if (m.type === "nodePass") {
      // NET ②：host 走过非战斗节点（rest/shop/event）→ 转发给队友本地结算
      const t = ["rest", "shop", "event"].includes(m.nodeType) ? m.nodeType : null;
      if (t) broadcastExcept(rm, me, { type: "nodePass", nodeType: t });
    } else if (m.type === "storyEnd") {
      // NET ②：host 领取通关结算 → 广播 gameover(win) 让全队同步进入结算画面
      if (me !== rm.hostId) { send(ws, { type: "nodeReject", reason: "NOT_HOST" }); return; }
      rm.over = true;
      rm.started = false;
      broadcast(rm, { type: "gameover", win: true, wave: rm.wave });
      console.log(`[room ${rm.code}] story clear by ${me} (win)`);
    } else if (m.type === "gift") {
      // NET ①：互赠资源 —— 服务端校验距离/冷却，权威转账建材；弹药部分广播事件由双方本地记账。
      const p = rm.players.get(me);
      const q = rm.players.get(m.targetId);
      if (!p || !q || q.id === me) { send(ws, { type: "giftFail", reason: "NO_TARGET" }); return; }
      if ((p.giftCd || 0) > 0) { send(ws, { type: "giftFail", reason: "COOLDOWN", left: +p.giftCd.toFixed(2) }); return; }
      const d = Math.hypot(p.x - q.x, p.z - q.z);
      if (d > CFG.coop.gift.range) { send(ws, { type: "giftFail", reason: "RANGE", dist: +d.toFixed(2) }); return; }
      const cur = rm.material[me] || 0;
      if (cur < 1 && (p.ammo || 0) < 1) { send(ws, { type: "giftFail", reason: "EMPTY" }); return; }
      p.giftCd = CFG.coop.gift.cooldown;
      const giveMat = Math.min(CFG.coop.gift.material, cur);
      if (giveMat > 0) {
        rm.material[me] = cur - giveMat;
        rm.material[q.id] = (rm.material[q.id] || 0) + giveMat;
        broadcast(rm, { type: "materialSync", material: rm.material });
      }
      broadcast(rm, { type: "giftDone", from: me, to: q.id,
        ammo: CFG.coop.gift.ammo, material: giveMat });
      console.log(`[room ${rm.code}] ${me} -> ${q.id} gift (ammo ${CFG.coop.gift.ammo}, mat ${giveMat})`);
    }
  });

  ws.on("close", () => {
    if (!rm || !me) return;
    rm.players.delete(me);
    broadcast(rm, { type: "peer", playerId: me, joined: false, players: rm.players.size });
    console.log(`[room ${rm.code}] ${me} left (players=${rm.players.size})`);
    // 房间空了：延时回收，让房号可以为「房间不存在」所校验，也允许短暂重连
    if (rm.players.size === 0 && rooms.get(rm.code) === rm && !rm.emptyTimer) {
      rm.emptyTimer = setTimeout(() => {
        rm.emptyTimer = null;
        if (rm.players.size === 0 && rooms.get(rm.code) === rm) {
          rooms.delete(rm.code);
          console.log(`[room ${rm.code}] closed (empty)`);
        }
      }, 15000);
    }
  });
});

// 权威模拟 20 Hz（dt 用真实经过时间，避免定时器抖动导致冷却比现实慢）
let lastTickAt = Date.now();
setInterval(() => {
  const now = Date.now();
  let dt = (now - lastTickAt) / 1000;
  lastTickAt = now;
  if (dt > 0.25) dt = 0.25;
  for (const rm of rooms.values()) stepRoom(rm, dt);
}, 1000 / TICK_HZ);

// 快照 15 Hz
setInterval(() => {
  for (const rm of rooms.values()) {
    broadcast(rm, {
      type: "snapshot",
      tick: rm.tick,
      players: [...rm.players.values()].map(p => ({
        id: p.id, x: +p.x.toFixed(2), z: +p.z.toFixed(2), yaw: +(p.yaw || 0).toFixed(2), hp: Math.round(p.hp),
        down: !!p.down, soul: !!p.soul, cd: +(p.buildCd || 0).toFixed(2)
      })),
      enemies: rm.enemies.map(e => ({
        id: e.id, type: e.type, x: +e.x.toFixed(2), z: +e.z.toFixed(2), hp: Math.round(e.hp),
        // Boss 阶段信息：客户端据此显示阶段 HUD 与免疫提示
        ...(e.type === 'boss' ? { phase: e.phase || 0, immune: e.immune || null, maxHp: e.maxHp, transT: +(e.transT || 0).toFixed(2) } : {})
      })),
      core: Math.round(rm.core),
      wave: rm.wave
    });
  }
}, 1000 / SNAP_HZ);

console.log("authoritative server listening on :" + PORT);
