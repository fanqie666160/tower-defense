/* 双人肉鸽塔防 P0 — 数值配置（所有可调参数集中在这里） */
window.CFG = {
  waveCount: 15,             // 闯关总波数（第 1~15 波，5/10/15 是 BOSS 波）
  waveInterval: 22,          // 波间休整秒数（休整阶段可按住 Q 提前结束）
  aimZoomDeg: 26,            // 开镜（按住 Y）把 FOV 收多少度；设置里的 FOV 为基准值

  // P7：经验与等级 —— 打小怪攒经验，升级才给三选一技能卡（不再每波硬塞）
  level: {
    baseExp: 55,             // 1 → 2 级所需经验
    expGrowth: 1.34,         // 每级需求 ×1.34
    maxLevel: 20,
    autoPickSec: 11,         // 卡片弹出后多久自动选第一张（防止一直挡视野）
    expByType: {             // 击杀经验（BOSS 另算）
      swarm: 6, bomber: 9, armored: 13, shielder: 13,
      flyer: 9, breaker: 15, hunter: 16, splitter: 11
    },
    bossExp: 180             // 击杀 BOSS 的经验
  },

  // P6：闯关主线结构 —— 线性连续波次，不再走节点地图 / 三选一弹窗。
  // 用户定调：每波刷一群怪 → 玩家防守 → 清完进入休整（顶部提示，不挡视野，按住 Q 跳过）
  // → 休整期可能遇到随机的「神秘事件」→ 第 5/10/15 波为 BOSS → 15 波打完选「无尽」或「回主菜单」
  structure: {
    totalWaves: 15,
    bossWaves: [5, 10, 15],
    bossKinds: { 5: 'breaker', 10: 'chaser', 15: 'summoner' },
    hpGrowth: 0.10,          // 每过一波，怪物血量 +10%（第 15 波约 ×2.4）
    // P13：数量原本走线性 `1+(n-1)*0.13`，可注释按复利写（"第 9 波约 100 只"），
    // 实测第 9 波只有 78 只、第 14 波 102 只，112 的同屏上限整个主线都碰不到。
    // 改成复利 ×1.13^(n-1) 才对得上设计意图：第 1 波 38 → 第 9 波 101 → 第 12 波起撞 112。
    // countMode 设 'linear' 可一键退回旧曲线。
    countGrowth: 0.13,
    countMode: 'compound',   // 'compound' = ×(1+g)^(n-1)；'linear' = 1+(n-1)*g
    // P12j：玩家反馈"每波怪太少"。基数 24→38、增长 12%→13%、同屏上限 72→112。
    // 第 1 波 38 只 → 第 9 波约 100 只 → 第 13 波起撞上 112 上限（靠刷新间隔继续加压）。
    baseCount: 38,
    batchBase: 1,            // 每 tick 刷几只的基数
    batchPerWave: 0.36,      // 每波 +0.36（第 7 波起 4 只一窝，第 12 波起 5 只）
    maxAlive: 112,           // 同屏存活上限，超过就暂停刷怪（保帧率）
    intervalFloor: 0.16,     // 刷怪间隔下限（秒），再快就一坨一起出
    intervalDecay: 0.955,    // 每波间隔 ×0.955
    rest: {
      sec: 22,               // 休整时长
      skipHold: 0.9,         // 按住 Q 蓄满多少秒跳过
      healPct: 0.18,         // 休整回血比例
      repairAll: true        // 休整自动修满全场塔
    },
    eventChance: 0.62,       // 每段休整触发随机事件的概率
    // 流浪商人：休整期从场外走到核心旁，靠近后按住 E 交易（用建材买）
    merchant: {
      spawnAt: [-19, 0, 25],   // 出场点（场外一角）
      standAt: [5.4, 0, 6.6],  // 摊位点（核心旁）
      walkSpeed: 2.6,
      interactRange: 5.0,      // 进入这个距离才提示「按住 E」
      holdSec: 0.75,           // 按住多久打开货单
      goods: [
        { id: 'ammo',     name: '一捆弹药', desc: '机械资源 +40',        cost: 8  },
        { id: 'material', name: '建材箱',   desc: '建材 +18',            cost: 14 },
        { id: 'heal',     name: '治疗药剂', desc: '生命 +40',            cost: 12 },
        { id: 'slot',     name: '塔位凭证', desc: '本局塔位 +1',         cost: 30 },
        { id: 'perk',     name: '神秘卷轴', desc: '随机一条塔类词条',     cost: 40 }
      ]
    },
    events: [
      { id: 'merchant', name: '流浪商人', weight: 4, color: '#ffc46a',
        desc: '披着旧斗篷的商人靠在石墙边，摊子上摆着几样东西。' },
      { id: 'supply',   name: '补给箱', weight: 3, color: '#7ee0ff',
        desc: '战斗里留下的补给箱还完好，撬开能拿到些东西。' },
      { id: 'engineer', name: '迷路的工程师', weight: 2, color: '#9dffcf',
        desc: '一位工程师被炮火吓住了，愿意留下来帮你加固防线。' },
      { id: 'omen',     name: '不祥的低语', weight: 2, color: '#ff8a8a',
        desc: '远处的黑暗里有东西在低语，下一波会更凶，但也会留下更多战利品。' }
    ]
  },
  coreHp: 300,
  playerHp: 100,
  allyHp: 100,
  buildCd: 9,                // 基础放塔冷却
  towerLimit: 5,             // 每人场上塔上限
  mapRadius: 45,

  // T22：第一人称战斗/换弹动作 + 第三人称队友动作（数值集中，__audit.animTune 可热调）
  anim: {
    breath: { y: 0.005, rx: 0.007, speed: 1.8 },          // 待机呼吸：缓慢起伏
    bob: { x: 0.014, y: 0.012, rz: 0.022, speed: 10 },     // 步伐摆动：走起来才明显
    flinch: { dur: 0.30, rx: 0.14, ry: 0.10, drop: 0.05 }, // 受击：武器被打歪
    dry: { dur: 0.18, drop: 0.055, rx: 0.11 },             // 空仓：扣扳机枪往下沉
    inspect: { dur: 2.8 },                                 // T24：检视动作（T 键）总时长
    reload: {
      tilt: 0.42, drop: 0.17, magDrop: 0.14, magSide: 0.30, magForward: 0.30, bolt: 0.14,
      out: [0.06, 0.30], pause: [0.30, 0.52], inn: [0.52, 0.76], boltAt: [0.76, 0.92]
    },
    ally: { stride: 0.46, armSwing: 0.26, bob: 0.045, fireKick: 0.30 },
    enemy: { lunge: 0.24 },
    // T23：蓄力姿态。bow=拉弓（弦后拉+弓臂受压+手随弦走），staff=举杖聚能
    // T50：短弓重做后 draw=弦扣后拉量（弦扣从 0.175 拉到 0.375）；side>0 拉弓时整弓向画心靠，
    // tilt>0 拉满时弓再多倒一点、箭口朝准星收（原来 handShift 已被「手挂弦扣点」取代）
    draw: {
      bow: { draw: 0.20, bend: 0.11, tilt: 0.10, drop: 0.02, push: 0.02, side: 0.03,
             steps: [0.18, 0.48, 0.78], fullAt: 0.86 },
      staff: { orb: 0.60, tilt: -0.16, drop: 0.035, push: 0.030,
               steps: [0.22, 0.54, 0.84], fullAt: 0.86 },
      release: { dur: 0.18, snap: 0.55 }        // 松手回弹：弦/球猛地弹回原位
    }
  },

  // T21：单人强力 AI 队友（所有数值集中，控制台 __audit.aiTune 可热调）
  ai: {
    enabled: true,
    moveSpeed: 6.2,          // 日常移动
    rushSpeed: 9.5,          // 救人/补核心时冲刺
    fireDamage: 10,          // 每发伤害（原版 7）
    fireInterval: 0.22,      // 开火间隔（原版 0.30）
    range: 30,               // 索敌半径
    threat: { boss: 3.0, armored: 2.2, hunter: 2.6, flyer: 1.3, swarm: 1.0,
              breaker: 2.4, bomber: 2.0, shielder: 1.8, splitter: 1.5 },
    build: {
      firstDelay: 2,         // 开局几秒后第一座塔
      interval: 5.5,         // 后续建塔间隔
      minR: 9, maxR: 15,     // 环核心半径
      lanes: 10,             // 候选方向数
      spacing: 3.2,          // 与已有塔的最小间距
      types: ['pierce', 'mg', 'flame', 'execute', 'frost', 'drone'],
      // C5：给玩家留塔位——队友自建塔上限收紧为 CFG.towerLimit - reserveForPlayer。
      // 逼近上限时 aiBuild 返回 false，队友转而修塔/射击（updateAlly 本就先修塔后补塔），
      // 消除「AI 抢塔位把玩家第 5/6 座顶成休眠」的归因混乱。设 0 = 关闭留位（回到旧行为）。
      reserveForPlayer: 1
    },
    repair: { interval: 3.5, range: 14, at: 0.70, amount: 32 },  // 塔血低于 70% 就修
    revive: { range: 2.6, rate: 0.55, maxDist: 60 },             // 约 1.8s 救起玩家
    core:   { interval: 10, at: 0.70, amount: 22, cap: 0.92 },   // 核心低于 70% 补，最多补到 92%
    towerChip: { radius: 1.7, mul: 0.55 }                        // 怪贴塔时啃塔（给维修一个真实用途）
  },

  // 塔连线（方案 v2.0 第三章）
  linkRange: 6,        // 连线最大距离（米）
  linkAngle: 45,       // 朝向夹角上限（度）
  fireAngle: 90,        // 扇形射界（度）
  heightGreen: 1.5,     // |Δh| ≤ 1.5m → 绿（最佳）
  heightYellow: 3.0,    // 1.5 < |Δh| ≤ 3.0 → 黄（一般），> 3 → 红（劣势）
  adjustWindow: 3,      // 落地后可调整朝向的秒数
  adjustRange: 5,       // 允许调整的距离（米）
  adjustLock: 0.5,      // 调整后的后摇（秒）
  linkBonus: 0.25,     // 每连线塔伤害加成
  linkCrossBonus: 0.25,// 跨玩家额外加成（合计 +50%）             // 地图半径

  // 三套流派资源（方案 v2.0 第四章）
  resources: {
    arcane:     { name: '法力', max: 100, onTowerKill: 3,  regen: 0, color: 0x9d7bff },
    mechanical: { name: '弹药', max: 30,  onTowerKill: 0,  regen: 0, packSize: 5, color: 0x6ad7ff },
    melee:      { name: '耐力', max: 100, onTowerKill: 0,  regen: 3, onHit: 5, color: 0xffcf6a }
  },

  // 流派共鸣（同流派两人）/ 流派反应（跨流派），方案 v2.0 第四章
  // key 一律用「排序后拼接」：arcane_arcane / mechanical_mechanical / melee_melee
  // C2 流派体感：towerBoost = 该组合下全场塔伤害倍率增量，接到 main.js 的 resoMul。
  // 【待原型验证】数值为设计区间取值，非行业基准：同流派共鸣 +10%，跨流派反应 +16%
  // （反应需两种流派搭配、更难凑，回报高于共鸣）；全部进 config 可热调。
  resonance: {
    arcane_arcane:       { name: '双附魔',   desc: '附魔可叠 2 层',           stack: 2,  towerBoost: 0.10 },
    mechanical_mechanical:{ name: '弹药共享', desc: '两人共用一个弹药池',      shared: true, towerBoost: 0.10 },
    melee_melee:         { name: '标记共享', desc: '一人的标记对两人塔生效',   towerBoost: 0.10 }
  },
  reaction: {
    arcane_mechanical:   { name: '电磁麻痹', desc: '法术+机械：命中麻痹 1 秒', duration: 1.0, color: 0x9d7bff, towerBoost: 0.16 },
    arcane_melee:        { name: '附魔斩击', desc: '冷兵器+法术：附魔斩额外 +30%', bonus: 0.3, towerBoost: 0.16 },
    mechanical_melee:    { name: '破甲弹幕', desc: '机械+冷兵器：破甲 50% / 3 秒', armorDown: 0.5, duration: 3, towerBoost: 0.16 }
  },

  // C3 开局队友流派双选：选完武器再选队友流派，让六条共鸣/反应单机全可达
  // 【待原型验证】timeout 沿用 economy.panelTimeout 量级；defaultDiff=超时选异流派（先让玩家见到反应）
  draft: {
    ally: {
      timeout: 8,
      defaultDiff: true,
      order: ['arcane', 'mechanical', 'melee'],
      labels: {
        arcane:     ['法术',   '#9d7bff'],
        mechanical: ['机械',   '#6ad7ff'],
        melee:      ['冷兵器', '#ffcf6a']
      }
    }
  },

  // 六把武器（T12）：开局三选一
  // kind: auto（连射）/ charged（蓄力）/ melee（近战连段）
  // 伤害/特效整体上调约 40~60%，让开局三选一有明显体感（联机伤害由服务端按 weaponId 查表）
  weapons: {
    staff: {
      id: 'staff', short: '法杖', name: '元素法杖', school: 'arcane', kind: 'charged',
      damage: 16, rof: 1.35, range: 16, charge: 0.7, chargeMul: 3, spread: 0.004,
      element: 'burn', color: 0x9d7bff,
      desc: '蓄力 0.7 秒，满蓄伤害 ×3'
    },
    dagger: {
      id: 'dagger', short: '匕首', name: '虚空匕首', school: 'arcane', kind: 'melee',
      damage: 22, rof: 2.8, range: 2.8, combo: [22, 24, 30], comboWindow: 1.0, color: 0xc9a0ff,
      dash: { dist: 4.2, t: 0.16 },
      // T48：三段连刺（快刺→反刺→虚空突刺）。突刺按下即冲刺，途中擦到的每个敌人各吃一次穿刺伤害
      comboSeq: [
        { name: '快刺', kind: 'stab', dmg: 22, hitAt: 0.38 },
        { name: '反刺', kind: 'stabR', dmg: 24, hitAt: 0.38 },
        { name: '虚空突刺', kind: 'thrust', dmg: 30, hitAt: 0.44, dash: true, pierce: { dmg: 12, radius: 1.35 } }   // T48b：hitAt 0.22→0.44，命中与刀身压平送出（u≈0.44）对齐
      ],
      desc: '三段连刺 22/24/30；第三段虚空突刺 4.2m，穿透沿途敌人每个 12'
    },
    rifle: {
      id: 'rifle', short: '步枪', name: '突击步枪', school: 'mechanical', kind: 'auto',
      damage: 8, rof: 6.5, mag: 30, reload: 1.4, range: 22,
      heatMax: 16, heatBlastRadius: 3.5, heatBlastMul: 3.5, spread: 0.016, color: 0xffd27f,
      desc: '连射，命中叠过热，满值爆炸弹'
    },
    chainsaw: {
      id: 'chainsaw', short: '链锯', name: '链锯剑', school: 'mechanical', kind: 'melee',
      damage: 6, rof: 9, range: 2.2, armorMul: 1.8, combo: [6, 8, 15], comboWindow: 1.0, color: 0xff8a5c,
      // T48：三段锯击 推进→回拉→撕裂；撕裂在 0.26s 里连锯三下（3×5），cdMul 放慢一点留出锯齿咬合时间
      comboSeq: [
        { name: '推进', kind: 'rev', dmg: 6, hitAt: 0.20 },
        { name: '回拉', kind: 'revR', dmg: 8, hitAt: 0.20 },
        { name: '撕裂', kind: 'rip', dmg: 5, cdMul: 2.2, beats: [
            { at: 0.14, dmg: 5 },
            { at: 0.44, dmg: 5 },
            { at: 0.76, dmg: 5, big: true }
          ] }
      ],
      desc: '三段锯击 推进/回拉/撕裂三连锯；对护甲目标 ×1.8'
    },
    longsword: {
      id: 'longsword', short: '长剑', name: '长剑', school: 'melee', kind: 'melee',
      damage: 15, rof: 1.7, range: 3, combo: [15, 18, 22, 44], comboRange: 2.8, comboWindow: 1.15, color: 0xffe08a,
      // T48：四段连斩 下劈→上撩→横扫→回旋斩。
      // 前三段：射线/扇形找主目标打全额，扇形内其余敌人吃 splash 溅射；
      // 第四段回旋斩两拍：第一拍前方 115° 大扇（全伤），第二拍全向新星（全伤 + 重击）
      comboSeq: [
        { name: '下劈', kind: 'down', dmg: 15, hitAt: 0.40, splash: 0.70 },
        { name: '上撩', kind: 'up',   dmg: 18, hitAt: 0.40, splash: 0.72 },
        { name: '横扫', kind: 'wide', dmg: 22, hitAt: 0.40, splash: 0.85 },
        { name: '回旋斩', kind: 'spin', cdMul: 1.12, beats: [
            { at: 0.36, dmg: 24, type: 'fan',  halfDeg: 115, range: 3.3 },
            { at: 0.70, dmg: 20, type: 'nova', radius: 3.0, big: true }
          ] }
      ],
      desc: '四段连斩 15/18/22/回旋斩 24+20（两拍范围斩，第二拍全向）'
    },
    shortbow: {
      id: 'shortbow', short: '短弓', name: '短弓', school: 'melee', kind: 'charged',
      damage: 13, rof: 2.2, range: 15, charge: 0.5, chargeMul: 2.5, spread: 0.006, color: 0xc7ffb0,
      desc: '蓄力 0.5 秒，满蓄伤害 ×2.5'
    }
  },

  weapon: {
    name: '突击步枪', school: 'mechanical', damage: 8, rof: 6.5, mag: 30, reload: 1.4,
    range: 22, heatMax: 16, heatBlastRadius: 3.5, heatBlastMul: 3.5,
    spread: 0.016
  },

  // 九种塔（P0 范围，T11 扩到 9 座）
  // attackMode：aura / single / summon / marker —— updateTowers 按此分派
  towers: {
    flame: {
      key: '1', name: '火焰塔', hp: 120, range: 8, color: 0xff7a3d, school: 'arcane',
      dps: 6, burnRadius: 4, burnDur: 3, burnStack: 3, rate: 0.5,
      attackMode: 'aura', kind: 'archetype',
      desc: '范围灼烧，可叠层，适合清虫群'
    },
    frost: {
      key: '2', name: '冰霜塔', hp: 120, range: 8, color: 0x7cd4ff, school: 'arcane',
      dps: 2, slow: 0.4, freezeStack: 3, freezeDur: 1.5, burnRadius: 4, rate: 0.5,
      attackMode: 'aura', kind: 'archetype',
      desc: '范围减速，叠 3 层冻结 1.5 秒'
    },
    wall: {
      key: '3', name: '元素墙', hp: 160, range: 6, color: 0x9d7bff, school: 'arcane',
      damage: 15, rate: 1, wallWidth: 6,
      attackMode: 'aura', kind: 'archetype',
      desc: '宽 6 米元素墙，穿过的怪持续受伤'
    },
    mg: {
      key: '4', name: '机枪塔', hp: 140, range: 15, color: 0x6ad7ff, school: 'mechanical',
      damage: 2.5, rate: 0.125, attackMode: 'single', kind: 'archetype',
      desc: '高射速单体，克制装甲'
    },
    pierce: {
      key: '5', name: '穿甲炮台', hp: 150, range: 16, color: 0xffb03d, school: 'mechanical',
      damage: 20, rate: 0.8, armorMul: 2, attackMode: 'single', kind: 'archetype',
      desc: '单发高伤，对护甲目标伤害翻倍'
    },
    drone: {
      key: '6', name: '无人机巢', hp: 130, range: 8, color: 0x8ef0ff, school: 'mechanical',
      attackMode: 'summon', kind: 'summon',
      summon: { hp: 40, damage: 8, rate: 0.5, range: 8, respawn: 12, speed: 6, color: 0x8ef0ff },
      desc: '召唤无人机自动追击，死亡 12 秒重召'
    },
    execute: {
      key: '7', name: '处决弩台', hp: 110, range: 16, color: 0xd6a8ff, school: 'melee',
      damage: 18, rate: 1, executeLine: 0.3, attackMode: 'single', kind: 'archetype',
      desc: '低血量目标直接斩杀'
    },
    mark: {
      key: '8', name: '标记塔', hp: 100, range: 5, color: 0xffe08a, school: 'melee',
      markDur: 4, rate: 1, attackMode: 'marker', kind: 'archetype',
      desc: '标记范围内目标，塔优先攻击且受伤 +10%'
    },
    hound: {
      key: '9', name: '傀儡猎犬', hp: 130, range: 6, color: 0xc9a0ff, school: 'melee',
      attackMode: 'summon', kind: 'summon',
      summon: { hp: 60, damage: 12, rate: 0.83, range: 2.2, respawn: 10, speed: 4.5, color: 0xc9a0ff },
      desc: '召唤猎犬缠斗，攻击附带标记'
    }
  },

  // 四类怪物
  enemies: {
    swarm:   { name: '虫群',   hp: 15,   speed: 3.4, armor: 0,    damage: 4,  flying: false, scale: 0.65 },
    armored: { name: '装甲精英', hp: 200, speed: 1.3, armor: 0.5, damage: 12, flying: false, scale: 1.25 },
    flyer:   { name: '飞行单位', hp: 40,  speed: 2.7, armor: 0,    damage: 8,  flying: true,  scale: 0.9 },
    boss:    { name: 'Boss',   hp: 1200, speed: 1.0, armor: 0.25, damage: 25, flying: false, scale: 2.3 },
    // ===== P17 第 2 关 BOSS ①：拾荒巨兽 =====
    // 四足废铁机甲兽，肩高 3.8 m / 含背上废铁堆 5.2 m，root.scale 1.0 直接落地
    // 三阶段：拾取加甲 → 投掷砸塔 → 暴走冲撞（行为在 main.js，血量走 CFG.boss.phases）
    boss_scrapper: { name: '拾荒巨兽', hp: 1300, speed: 1.15, armor: 0.35, damage: 34, flying: false, scale: 1.0,
                     bossProfile: 'scrapper' },
    // P17：第 2 关第 15 波关底 —— 空港塔台。9 m 六边玻璃舱 + 四液压腿，原地不动，
    // 三阶段：探照停摆 → 跑道轰炸 → 破舱召唤炮台（行为在 updateAirTower）
    boss_airtower: { name: '空港塔台', hp: 2880, speed: 0, armor: 0.22, damage: 46, flying: false, scale: 1.0,
                     bossProfile: 'airtower' },
    // P17：第 2 关第 10 波 —— 断翼运载机。悬停 20 m 投兵，掉两个旋翼后跌到 6 m
    boss_dropship: { name: '断翼运载机', hp: 2000, speed: 1.35, armor: 0.18, damage: 30, flying: true, scale: 1.0,
                     bossProfile: 'dropship' },
    // T13：猎手怪 —— 主动追玩家，命中缴械
    hunter:  { name: '猎手', hp: 80, speed: 2.6, armor: 0, damage: 12, flying: false, scale: 0.85,
               debuff: 'disarm', debuffDur: 2, range: 2, cooldown: 6 },

    // ===== P2：逼迫换应对的四类 =====
    // 每类都让「只堆 DPS」失效：锁塔 / 正面减伤 / 贴脸自爆 / 死亡分裂
    breaker:  { name: '破塔者', hp: 90,  speed: 3.0, armor: 0,    damage: 8,  flying: false, scale: 1.0,
                target: 'tower', atkRange: 1.7, atkCd: 1.2 },        // 无视玩家与核心，只锁最近塔
    shielder: { name: '护盾兵', hp: 120, speed: 1.6, armor: 0,    damage: 10, flying: false, scale: 1.1,
                shield: { arc: 60, mul: 0.3 } },                     // 正面 ±30° 减伤 70%
    bomber:   { name: '自爆虫', hp: 45,  speed: 4.2, armor: 0,    damage: 0,  flying: false, scale: 0.8,
                explode: { trigger: 2.0, radius: 3.0, damage: 35, warn: 0.4 } },
    splitter: { name: '分裂体', hp: 70,  speed: 1.8, armor: 0.1,  damage: 9,  flying: false, scale: 1.0,
                split: { count: 2, hp: 40 } },

    // ===== P16：关卡专属怪物池（第 2 关「焦土空港」/ 第 3 关「地心熔炉」）=====
    // 数值一律是「第 1 关口径」，实际血量 = hp × 本波 hpMul（关卡倍率已叠在里面）
    // 一、焦土空港：被丢弃的战争机器 + 寄生生物
    drone:     { name: '无人机',   hp: 35,  speed: 4.6, armor: 0,    damage: 0,  flying: true,  scale: 0.85,
                 explode: { trigger: 2.5, radius: 3.5, damage: 30, warn: 0.4 } },   // 俯冲自爆，柱状判定
    dropod:    { name: '空投舱',   hp: 160, speed: 1.2, armor: 0.2,  damage: 0,  flying: false, scale: 1.3,
                 // P16：投的是本关自己的兵（锈蚀工兵），不能把第 1 关的虫群拉进来
                 summon: { type: 'sapper', every: 7, count: 2, radius: [4, 7] } },
    scavenger: { name: '拾荒者',   hp: 70,  speed: 2.4, armor: 0,    damage: 10, flying: false, scale: 0.95,
                 scavenge: { hpPer: 0.08, spdPer: 0.04, max: 5 } },                 // 场上每死一只怪就变强
    sapper:    { name: '锈蚀工兵', hp: 60,  speed: 3.8, armor: 0,    damage: 0,  flying: false, scale: 0.9,
                 explode: { trigger: 2.2, radius: 3.2, damage: 28, warn: 0.5 },
                 hazard: 'burn' },                                                  // 炸完留燃烧区
    sentry:    { name: '废铁炮台', hp: 220, speed: 0,   armor: 0.3,  damage: 8,  flying: false, scale: 1.15,
                 ranged: { range: 15, every: 2.5, warn: 0.35, projSpeed: 26 },      // 站桩打曳光弹
                 rooted: true },

    // 二、地心熔炉：从岩浆里爬出来的东西
    magma:     { name: '熔岩爬虫', hp: 90,  speed: 2.2, armor: 0.15, damage: 12, flying: false, scale: 1.0,
                 hazardOnDeath: 'lava' },                                           // 死后留熔岩池
    cinder:    { name: '火种',     hp: 22,  speed: 5.2, armor: 0,    damage: 0,  flying: false, scale: 0.62,
                 explode: { trigger: 1.8, radius: 2.6, damage: 18, warn: 0.25 },
                 chain: { radius: 4.0 } },                                          // 死亡引爆附近火种
    slag:      { name: '熔渣巨像', hp: 480, speed: 1.1, armor: 0.45, damage: 40, flying: false, scale: 1.6,
                 target: 'tower', atkRange: 2.2, atkCd: 1.6,
                 ram: { radius: 3.0, damage: 22, knock: 3.5 } },                    // 撞塔带范围+击退
    driller:   { name: '钻地虫',   hp: 200, speed: 3.0, armor: 0.1,  damage: 15, flying: false, scale: 1.1,
                 burrow: { surfRange: 10, knock: 4.0 } },                           // 地下潜行，塔打不到
    forge:     { name: '熔炉守卫', hp: 600, speed: 1.4, armor: 0.3,  damage: 12, flying: false, scale: 1.5,
                 lob: { range: 16, every: 4, warn: 0.7, radius: 3.2, damage: 26, hazard: 'lava' } }  // 掷熔岩弹
  },

  // ===== P16：地面危害池（工兵燃烧区 / 熔岩爬虫 / 熔炉守卫落点共用）=====
  // 伤害走「每秒 dps、每 0.25 秒结算一次」，对玩家/队友/塔生效；核心不受影响（核心已经被打得够惨）
  hazard: {
    burn: { radius: 3.0, dps: 6,  life: 3.0, color: 0xff7a30, name: '燃烧区' },
    lava: { radius: 2.8, dps: 7,  life: 4.0, color: 0xff4a10, name: '熔岩池' },
    tick: 0.25
  },

  // T13：Boss 三阶段（每个阶段一套独立血量池 = phases[i].hp）
  // 削弱版：三阶段血量整体降到原值的一半左右，单/联机共用，避免后期过肉
  boss: {
    phases: [
      { hp: 1200, immune: 'weapon', label: '武器免疫！', hint: '用塔打' },
      { hp: 750,  immune: 'tower',  label: '塔免疫！',   hint: '用武器打' },
      { hp: 1800, immune: 'none',   label: '全力！',     hint: '一起上' }
    ],
    // P10：BOSS 强化 —— 三段血量都吃波次倍率（之前是死数 3750，第 45 波和第一只一样肉）
    // 主线第 15 波 ×2.4 ≈ 9000 血；无尽第 45 波 ×6.28 ≈ 23600 血
    hpWaveScale: 1.0,
    // 阶段越高越难破防：0.25 → 0.35 → 0.45（与护甲公式同口径，武器伤害直接要被砍）
    armorByPhase: [0.25, 0.35, 0.45],
    // 阶段越高走得越快（防风筝：玩家绕着核心跑圈，BOSS 必须追得上）
    speedPerPhase: 0.12,
    // P10：BOSS 一律不砸核心 —— 核心 300 血，被 BOSS 碰 12 下就穿，压力应该压在玩家身上
    noCoreDamage: true,
    transitionSec: 5,
    aoe: { radius: 8, damage: 25, warnSec: 2, every: 7 },
    // 召唤：从 BOSS 脚下 2.2–4.8m 的环里冒出来（原来从地图边缘刷，玩家看不见，像"只喊了一声"）
    summon: { every: 10, count: 4, type: 'swarm', radius: [2.2, 4.8] },
    // D2：BOSS 行为三型，按章序分配（1 章破塔 / 2 章追猎 / 3 章孵化=末章）。
    // 末章保留 T13 三阶段全套；前两章 BOSS 只换移动/攻击模式，数值 D4 定案（D2 行为三型实测通过）
    kinds: {
      breaker:  { label: '破塔者', atkRange: 2.2, atkCd: 1.2, speedMul: 0.9 },   // 锁最近塔拆塔，无塔兜底打核心
      chaser:   { label: '追猎者', atkRange: 2.6, atkCd: 1.4, speedMul: 1.25 }, // 追玩家，玩家倒地兜底打核心
      summoner: { label: '孵化者', summonEvery: 8, summonCount: 3 }              // 全阶段周期召唤虫群
    },
    // D3：BOSS 掉落晶核（局外养成货币的唯一局内来源）。D4 定案（D3 实测通道 P7 通过）：
    // BOSS 掉落是仪式感节点不膨胀；闯关一局总产出 = 30(结算) + 3+3+5 = 41 核
    coreDrop: { chapterBoss: 3, finalBoss: 5 }
  },

  // D3：无尽模式（用户定调：通关后解锁——局内清完末章 BOSS 弹分岔，主菜单按钮通关后点亮。
  // 闯关章节难度逐章飙升，不打无尽拿晶核升装备不一定打得过后面的章 → 无尽是养成闭环的产出端）
  // D4 闭环核算：玩家装备加成上限 +20%，growthHp 0.12 → hpMul=1.12^(waves-1)，
  // 第 15 波 ≈ ×4.9、第 20 波 ≈ ×8.6 → 15~20 波触顶 = 「无尽一把 10~20 波」的自洽节奏。
  endless: {
    everyBossWaves: 5,        // 每 5 波插一个 BOSS 波（复用表尾 boss 条，行为类型循环取 D2 三型）
    bossCount: 9,             // 无尽一共 9 个 BOSS（第 5…45 波），第 46 波是双生终极战
    twinKinds: ['breaker', 'summoner'],   // 终极战两只同时上场：破塔者 + 孵化者
    growthHp: 0.12,           // 每波血量 +12%（D4 定案：D3 实测曲线 1.12^n，见上方核算）
    growthCount: 0.11,        // 每波数量 +11%（P12j：与主线 13% 靠拢，无尽同样"怪多")
    coresPerWave: 4,          // P15：3→4 —— 关卡梯度拉大后，刷一轮无紧要能感受到装备进度（10 波 = 40 核 + 2 BOSS×3）
    storyClearCores: 30       // 首次领取闯关结算的晶核奖励（D4 调整 10→30：首通总量 41 核，够升一件装备到 II 并剩 1）
  },

  // T13：可破坏掩体
  cover: {
    hp: 100,
    spots: [[9, 9], [-9, 9], [9, -9], [-9, -9], [-5.5, 11]],
    drop: { material: 1, ammo: 1 }
  },

  // P1：局内经济（建材）。每波结束给一次消费选择，把一局决策次数从 ~6 提到 ≥14
  economy: {
    start: 0,
    onTowerKill: 2,      // 塔击杀一只怪
    onWaveClear: 5,      // 清完一波
    onCoverBreak: 1,     // 打碎一处掩体
    // C4 假决策修复：超时不再粉饰成「存着/跳过也算决策」。
    // timeoutPolicy: 'forfeit'=放弃本次（建材不退也不买，不计决策）；'autoFirst'=超时自动买第一张（算决策，防卡关用）
    panelTimeout: 8,     // 消费面板倒计时（秒），到点按 timeoutPolicy 处理
    timeoutPolicy: 'forfeit',
    timeoutCountsAsDecision: false,   // C4：超时是否计入决策计数（默认否，剔除假决策）
    buy: {
      repairAll: { cost: 20, name: '全场修塔', desc: '所有塔回满血' },
      extraSlot: { cost: 30, name: '塔位 +1',  desc: '本局塔上限 +1' },
      perk:      { cost: 40, name: '随机词条', desc: '随机获得一条塔类词条' }
    },
    // P3：放塔只吃冷却不吃建材，所以给每座塔一个「折算建材价值」，
    // 拆塔时按这个值返还。回收词条 = 100%，无词条 = 50%。
    sellValue: 12,
    sellNoPerkRatio: 0.5
  },

  // P4：节点地图（D1：三段结构，一局 9–11 个节点，每章末固定 1 个 BOSS 锚点）
  runMap: {
    minNodes: 9,
    maxNodes: 11,
    alwaysFirst: 'combat',
    alwaysLast: 'boss',
    // D1 三段结构：一局分 3 章，每章末固定 1 个 BOSS 节点；
    // 末章 BOSS = 通关判定，前两章 BOSS 清完继续推进（行为差异属 D2，本卡只放锚点）
    chapters: 3,
    chapterBoss: { hpMul: 0.55 },   // 章末 BOSS（非末章）血量弱化系数（D4 定案：D1/P4 实测通道生效）
    // D2：章末 BOSS 行为类型，按章序一一对应（末章=孵化者，保留三阶段全套）
    chapterBossKinds: ['breaker', 'chaser', 'summoner'],
    // D3：章节难度梯度（用户定调：逐章飙升，不打无尽拿晶核升装备打不动后面的章）。
    // 每章的普通波与 BOSS 波统一乘该章系数（D4 定案：D3 实测三 章 seed 7/11/23 逐章飙升，P7 通过）
    chapterScale: [
      { hpMul: 1.0,  countMul: 1.0 },    // 章 1：练手
      { hpMul: 1.35, countMul: 1.15 },   // 章 2：开始卡人
      { hpMul: 1.7,  countMul: 1.3 }     // 章 3：硬碰硬
    ],
    // 分层：首层 [combat]，每章末层 [boss]，章内每层出 1–2 个可选项（有选项才有路线决策）
    layerMax: 2,
    // 中间层出现权重
    weights: { combat: 0.42, rest: 0.18, elite: 0.18, shop: 0.12, event: 0.10 },
    rest:  { healPct: 0.3, repairAll: true, desc: '回复 30% 生命 + 全场修塔' },
    elite: { hpMul: 1.6, countMul: 0.7, rewardMaterial: 15, desc: '强化波次，清完给 15 建材' },
    shop:  { slots: ['perk', 'extraSlot', 'repairAll'], desc: '用建材买词条 / 塔位 / 修复' },
    // 节点显示
    nodeLabel: { combat: ['战斗', '#7ee0ff'], rest: ['休息', '#7ff0b8'],
                 elite: ['精英', '#ff9a5c'], shop: ['商店', '#ffd76a'],
                 event: ['事件', '#c79bff'], boss: ['首领', '#ff5f7a'] },
    events: [
      { id: 'merchant', title: '受伤的商人', desc: '给他 50 建材，可能换来一条词条',
        cost: 50, options: ['给钱', '走开'], outcomes: { pay: { perk: true, chance: 0.6 }, leave: {} } },
      { id: 'altar', title: '晶核祭坛', desc: '献祭 20 生命换 1 个塔位',
        hp: 20, options: ['献祭', '离开'], outcomes: { pay: { hp: -20, extraSlot: 1 }, leave: {} } },
      { id: 'cache', title: '废弃军械箱', desc: '补充弹药，或拆成建材',
        options: ['拿弹药', '拆建材'], outcomes: { ammo: { ammo: 20 }, scrap: { material: 20 } } }
    ]
  },

  // P5：双人协同（共享视野 / 协同处决 / 互赠资源）
  // 互赠键用 Z：G 已被 P3「过载自爆」占用，Z 与左手 WASD 同区且不冲突任何既有键
  coop: {
    spectate: { key: 'Tab', duration: 3, eye: 0.05 },      // 队友倒地/灵魂态才能看；eye = 相机相对队友脚的抬高
    execute:  { windowMs: 1500, bossImmune: true, ringRadius: 3.5 },
    gift:     { key: 'Z', range: 3, ammo: 5, material: 10, cooldown: 3, faceDot: 0.35 }
  },

  // P6：塔状态可视化（3D 血条 / 休眠灰化 / 过载冒烟 / 光束粗细）
  towerVis: {
    bar: { y: 2.4, w: 0.9, h: 0.14, pxNear: 110, pxFar: 6, pxPerM: 14 },  // 悬浮高度 / 世界宽高 / 距离→像素缩放（最小 6px）
    barColor: { bg: 0x101620, hi: 0x7ff0b8, mid: 0xffd166, lo: 0xff5f6a, dormant: 0x8a94a2 },
    dormant: { dim: 0.4 },                       // 休眠整体压暗到 40%
    smoke: { interval: 0.14, color: 0x9aa4ad },  // 过载（攻速加成）冒烟：发射间隔 / 灰色
    beam: { r0: 0.05, r1: 0.09, bonusRef: 0.5 }  // 光束半径随 linkBonus：0 → 0.05，0.5 → 0.09
  },

  // ===== C1 双核互锁：塔击杀 → 玩家武器临时增益 =====
  // 方向 tower→weapon，与 P3 词条 resonance（weapon→tower 充能）相反，独立命名空间。
  // 层数封顶 + 计时衰减，避免击杀密集时叠到失控；数值全在这里，代码无魔法数。
  linkFeed: {
    maxStack: 4,          // 增益层数上限
    duration: 6,          // 每次塔击杀刷新层数计时（秒）
    rofPerStack: 0.06,    // 每层武器攻速 +6%（满层 +24%）
    piercePerStack: 0.06, // 每层临时无视护甲 0.06（满层 0.24）；与词条破甲的永久减甲区分
    bossStacks: 2,        // Boss 击杀算 2 层
    toastEvery: 2         // 每 2 层飘一次字，避免刷屏
  },

  // ===== P3 质变词条参数（改机制，不是改数值）=====
  perks: {
    nomad:     { cd: 8, range: 9 },                    // 拖塔冷却 / 可拖取距离
    overload:  { cd: 12, radius: 4, mul: 10, range: 14 },   // 自爆：范围 / 伤害倍率 / 可引爆距离
    resonance: { step: 0.2, dur: 3, rateMul: 0.5 },     // 每次命中充能 / 满充攻速持续 / 冷却倍率（0.5 = 攻速×2）
    bloodpact: { hp: 20, cd: 15 },                      // 扣血 / 冷却
    feedback:  { ammo: 3 },                             // 塔击杀给武器弹药
    recycle:   { ratio: 1.0 }                           // 拆塔返还比例
  },

  // ===== P3 三件套：同时持有 need 里全部词条 → 收敛成一条流派 =====
  synergySets: [
    { id: 'loop', name: '武器-塔循环', need: ['resonance', 'feedback', 'nomad'],
      reloadBonus: 3, desc: '塔充能期间换弹，额外 +3 发' }
  ],

  // 波次配置：count = 数量，mix = 类型权重
  // P2：整体换成新表 —— 第 2 波起就混入新类型，逼玩家在前期就换应对
  // 偏离手册一处：第 4/5 波保留 hunter（手册新表没写），否则 T13 的猎手永远不刷、回归会红
  // P15：这张表现在只给「无尽模式」用（主线的 15 波已换成下面的 stages 关卡表）
  // ===== P15：线性关卡表（一关 = 完整 15 波）=====
  // 用户定案：一关就是原来那 15 波（第 5/10/15 波三个 BOSS、关内血倍与数量复利全保留），
  // 清完 15 波弹「进无尽刷晶核 / 结算回主菜单」，用晶核把装备养起来再去打下一关。
  // 每关独立一局：进关时词条/塔/建材/生命全部清零，只继承晶核、装备阶位、已解锁天赋。
  // waves: null = 用下面的 CFG.waves（第 1 关保持原样）；给了 waves 就是这一关专属的 15 波表。
  // theme / layout: null = 用默认场地；给了就重建地面配色 + 按 pattern 重排掩体。
  stages: [
    {
      id: 'stage1',
      name: '外墙缺口',
      waves: null,
      hpMul: 1.0,
      countMul: 1.0,
      theme: null,
      layout: null,
      decor: null,                     // null = 中世纪古堡（castle.js）
      bossKinds: null,                 // 用 structure.bossKinds（第 5 破塔 / 第 10 追猎 / 第 15 孵化）
      clearCores: 30,                  // 本关结算晶核
      tip: '原样的 15 波：白板就能过，先把节奏摸熟'
    },
    {
      id: 'stage2',
      name: '焦土空港',
      // P16：第 2 关专属 15 波，怪物池全部换成「废土空港」五类（旧九怪不再出场）
      // 1–4 拾荒者+无人机 → 6–9 空投舱+工兵燃烧区 → 11–14 炮台压后排，五类全混
      waves: [
        { count: 14, mix: { scavenger: 0.7, drone: 0.3 }, interval: 0.85 },
        { count: 15, mix: { scavenger: 0.6, drone: 0.4 }, interval: 0.82 },
        { count: 16, mix: { drone: 0.5, sapper: 0.5 }, interval: 0.8 },
        { count: 17, mix: { sapper: 0.6, scavenger: 0.4 }, interval: 0.78 },
        { count: 1,  mix: { boss: 1 }, interval: 1.0 },
        { count: 18, mix: { scavenger: 0.4, dropod: 0.2, sapper: 0.4 }, interval: 0.75 },
        { count: 19, mix: { dropod: 0.3, sapper: 0.35, drone: 0.35 }, interval: 0.73 },
        { count: 20, mix: { sentry: 0.2, scavenger: 0.4, dropod: 0.4 }, interval: 0.71 },
        { count: 21, mix: { sentry: 0.25, drone: 0.35, sapper: 0.4 }, interval: 0.69 },
        { count: 1,  mix: { boss: 1 }, interval: 1.0 },
        { count: 22, mix: { drone: 0.3, sapper: 0.3, scavenger: 0.2, sentry: 0.2 }, interval: 0.67 },
        { count: 23, mix: { dropod: 0.25, drone: 0.3, sapper: 0.25, sentry: 0.2 }, interval: 0.65 },
        { count: 24, mix: { sentry: 0.3, scavenger: 0.3, sapper: 0.2, drone: 0.2 }, interval: 0.63 },
        { count: 25, mix: { drone: 0.3, sapper: 0.25, dropod: 0.2, scavenger: 0.15, sentry: 0.1 }, interval: 0.61 },
        { count: 1,  mix: { boss: 1 }, interval: 1.0 }
      ],
      hpMul: 1.6,                      // 血量 ×1.6：白板过不去；4 件装备刷满（+47.6%）配 3 条天赋才稳
      countMul: 1.0,
      theme: {
        fog: 0x2a1408, sky: 0x120b06,
        ground: 0x2a2218, road: 0x3d3222, wall: 0x3a2e20,
        cap: 0x5a452c, merlon: 0x4d3a24, plat: 0x453722,
        tint: 0xd9a878, hemi: 0xffb877, sun: 0xffc98a, core: 0xffa64d   // 地面染色（乘算）+ 暖橙光照 + 核心光柱转橙
      },
      layout: { pattern: 'scatter', count: 11 },
      decor: 'airport',                // 废土空港：藏起古堡，换烟尘天幕/断墙/灯塔/集装箱/弹坑/残骸
      bossKinds: { 5: 'chaser', 10: 'breaker', 15: 'summoner' },
      clearCores: 60,
      tip: '焦土空港：无人机俯冲、空投舱放虫、拾荒者滚雪球、工兵烧地、炮台压后排，血量 ×1.6'
    },
    {
      id: 'stage3',
      name: '地心熔炉',
      // P16：第 3 关专属 15 波，怪物池全部换成「地心熔炉」五类
      // 1–4 火种+爬虫 → 6–9 巨像撞塔+钻地虫偷核心 → 11–14 熔炉守卫远程压制，五类全混
      waves: [
        { count: 16, mix: { cinder: 0.6, magma: 0.4 }, interval: 0.82 },
        { count: 17, mix: { cinder: 0.5, magma: 0.5 }, interval: 0.8 },
        { count: 18, mix: { magma: 0.6, slag: 0.4 }, interval: 0.78 },
        { count: 19, mix: { cinder: 0.4, magma: 0.4, slag: 0.2 }, interval: 0.76 },
        { count: 1,  mix: { boss: 1 }, interval: 1.0 },
        { count: 20, mix: { slag: 0.4, magma: 0.4, cinder: 0.2 }, interval: 0.73 },
        { count: 21, mix: { cinder: 0.4, driller: 0.3, magma: 0.3 }, interval: 0.71 },
        { count: 22, mix: { driller: 0.35, slag: 0.3, magma: 0.35 }, interval: 0.69 },
        { count: 23, mix: { forge: 0.2, cinder: 0.3, driller: 0.3, magma: 0.2 }, interval: 0.67 },
        { count: 1,  mix: { boss: 1 }, interval: 1.0 },
        { count: 24, mix: { slag: 0.3, driller: 0.3, magma: 0.4 }, interval: 0.65 },
        { count: 25, mix: { cinder: 0.3, forge: 0.2, slag: 0.25, driller: 0.25 }, interval: 0.63 },
        { count: 26, mix: { forge: 0.3, slag: 0.3, driller: 0.2, magma: 0.2 }, interval: 0.61 },
        { count: 28, mix: { cinder: 0.3, magma: 0.3, slag: 0.2, driller: 0.1, forge: 0.1 }, interval: 0.59 },
        { count: 1,  mix: { boss: 1 }, interval: 1.0 }
      ],
      hpMul: 1.75,                     // 血量 ×1.75：装备刷满 + 天赋补齐才打得动
      countMul: 1.1,
      theme: {
        fog: 0x1a0805, sky: 0x120503,
        ground: 0x1a1512, road: 0x2b2018, wall: 0x241a14,
        cap: 0x3a2a1e, merlon: 0x2e2118, plat: 0x322419,
        tint: 0xa87a58, hemi: 0xff7a3c, sun: 0xff5a2a, core: 0xffd0a0
      },
      layout: { pattern: 'ring', count: 14 },
      decor: 'lava',                   // 地心熔炉：穹顶岩层 + 锯齿岩壁 + 熔岩裂缝/瀑布/池 + 矿车
      bossKinds: { 5: 'breaker', 10: 'chaser', 15: 'summoner' },
      clearCores: 90,
      tip: '地心熔炉：火种连锁、爬虫留火、巨像撞塔、钻地虫偷核心、熔炉守卫远程压制，血量 ×1.75'
    }
  ],

  waves: [
    { count: 12, mix: { swarm: 1 }, interval: 0.85 },
    { count: 13, mix: { swarm: 0.78, bomber: 0.22 }, interval: 0.8 },
    { count: 14, mix: { swarm: 0.5, armored: 0.15, shielder: 0.35 }, interval: 0.75 },
    { count: 16, mix: { swarm: 0.3, flyer: 0.2, breaker: 0.35, hunter: 0.15 }, interval: 0.7 },
    { count: 18, mix: { swarm: 0.25, armored: 0.12, bomber: 0.22, splitter: 0.26, hunter: 0.15 }, interval: 0.65 },
    { count: 1,  mix: { boss: 1 }, interval: 1 }
  ],

  // 队友标点（T09）
  ping: {
    duration: 8, maxPerPlayer: 3, key: 'KeyQ',
    kinds: ['ground', 'enemy', 'tower', 'core'],
    colors: { ground: 0x6ff0d0, enemy: 0xff5c5c, tower: 0x6ad7ff, core: 0xffc46a }
  },

  // 武器-塔联动词条（T05，先做 6 条，每流派 2 条）
  synergies: [
    { id: 'flame_burn',   school: 'arcane',     tower: 'flame',   name: '蓄力灼烧', desc: '击杀燃烧目标 → 火焰塔叠层 +1（上限 +3）', maxStack: 3 },
    { id: 'arcane_mana',  school: 'arcane',     tower: 'flame',   name: '奥术回流', desc: '塔击杀额外 +2 法力', bonus: 2 },
    { id: 'mg_heat',      school: 'mechanical', tower: 'mg',      name: '过热同步', desc: '过热爆炸 → 机枪塔攻速 ×1.5 / 3 秒', rateMul: 0.67, dur: 3 },
    { id: 'pierce_armor', school: 'mechanical', tower: 'execute', name: '破甲弹药', desc: '命中护甲目标 → 护甲 -0.1', armorDown: 0.1 },
    { id: 'execute_line', school: 'melee',      tower: 'execute', name: '斩杀线',   desc: '命中目标 → 处决线 +5% / 3 秒', bonus: 0.05, dur: 3 },
    { id: 'mark_share',   school: 'melee',      tower: 'mark',    name: '标记共享', desc: '命中 → 目标被标记，塔优先攻击', dur: 3 }
  ],

  // ===== P9 词条参数（成长 / 机制 / 代价三类，全部可热调）=====
  traits: {
    growWave:   { perWave: 0.05 },      // 越战越勇：每清 1 波 +5% 武器伤害（本局永久）
    growKill:   { every: 25, mul: 0.04 }, // 屠戮计数：每累计 25 杀 +4%，无上限
    bounce:     { range: 9, mul: 0.60, hops: 2 },     // 弹跳：半径 / 伤害比 / 最多弹几次
    pierceShot: { count: 2, width: 1.7, depth: 24, falloff: 0.9 },  // 贯穿：个数 / 判定宽度 / 纵深 / 衰减
    frostShot:  { slow: 1.4, slowMul: 0.55, hits: 4, freeze: 0.7 },  // 冰霜：减速时长 / 减速比 / 几次冻结 / 冻结时长
    towerAura:  { range: 5.5, mul: 0.30 },            // 塔共鸣：塔周围半径 / 武器伤害加成
    glassCannon:{ dmg: 0.85, hpMul: 0.60 },           // 玻璃大炮：伤害加成 / 生命上限倍率
    disarm:     { chargePer: 0.22 }                   // 断械：BOSS 免疫武器时，每发给最近塔的充能
  },

  // ===== P9 卡池稀有度 =====
  // common 数值 / rare 机制 / legend 流派核心（第 5·10·15 波后必出一张金）
  rarity: {
    weights: { common: 52, rare: 38, legend: 10 },
    legendPityBlank: 2,     // 连续 2 次全白 → 第 3 次必出蓝或金
    maxCommonStack: 3       // 同一条数值词条最多叠 3 层
  },

  // 三选一强化池（kind: weapon = 角色项 / tower = 放置物项 / util = 通用）
  // rarity：common 纯数值（可叠 3 层）/ rare 改机制 / legend 流派核心
  upgrades: [
    { id: 'dmg',    kind: 'weapon', rarity: 'common', name: '高压弹头',   desc: '武器伤害 +35%',  apply: s => s.mods.weaponDamage *= 1.35 },
    { id: 'rof',    kind: 'weapon', rarity: 'common', name: '轻型枪机',   desc: '武器射速 +30%',  apply: s => s.mods.weaponRof *= 1.30 },
    { id: 'mag',    kind: 'weapon', rarity: 'common', name: '扩容弹匣',   desc: '弹匣 +15 发',    apply: s => s.mods.magBonus += 15 },
    { id: 'reload', kind: 'weapon', rarity: 'common', name: '快速装填',   desc: '换弹速度 +40%',  apply: s => s.mods.reloadMul *= 0.60 },
    { id: 'cd',     kind: 'tower',  rarity: 'common', name: '快速部署',   desc: '放塔冷却 -30%',  apply: s => s.mods.buildCdMul *= 0.70 },
    { id: 'tower',  kind: 'tower',  rarity: 'common', name: '精炼弹药',   desc: '所有塔伤害 +50%', apply: s => s.mods.towerDamage *= 1.50 },
    { id: 'range',  kind: 'tower',  rarity: 'common', name: '延伸射界',   desc: '所有塔射程 +30%', apply: s => s.mods.towerRange *= 1.30 },
    { id: 'heat',   kind: 'tower',  rarity: 'common', name: '过载核心',   desc: '过热爆炸半径 +2m', apply: s => s.mods.heatRadius += 2 },
    { id: 'heal',   kind: 'util',   rarity: 'common', name: '战地急救',   desc: '立即回复 60 点生命', apply: s => s.player.hp = Math.min(window.playerMaxHp ? window.playerMaxHp() : CFG.playerHp, s.player.hp + 60) },
    { id: 'core',   kind: 'util',   rarity: 'common', name: '核心护盾',   desc: '核心立即回复 45 点', apply: s => s.core.hp = Math.min(CFG.coreHp, s.core.hp + 45) },
    { id: 'speed',  kind: 'util',   rarity: 'common', name: '轻量护甲',   desc: '移动速度 +20%',  apply: s => s.mods.moveSpeed *= 1.20 },
    { id: 'energy', kind: 'util',   rarity: 'common', name: '共鸣电池',   desc: '合击能量获取 +50%', apply: s => s.mods.energyGain *= 1.50 },

    // ===== P9 成长型：随波次/击杀自我放大，专治"血量涨得比账面快" =====
    { id: 'grow_wave', kind: 'util', rarity: 'rare', name: '越战越勇',
      desc: '每清 1 波，武器伤害 +5%（本局永久，无尽无限叠）',
      apply: s => { s.traits = s.traits || {}; s.traits.grow_wave = 1; } },
    { id: 'grow_kill', kind: 'util', rarity: 'rare', name: '屠戮计数',
      desc: '每累计 25 杀，全场伤害 +4%（无上限）',
      apply: s => { s.traits = s.traits || {}; s.traits.grow_kill = 1; } },

    // ===== P9 机制型：换打法 =====
    { id: 'bounce', kind: 'weapon', rarity: 'rare', name: '弹跳弹',
      desc: '命中后弹向 9m 内最近的另一个敌人（60% 伤害，最多 2 次）',
      apply: s => { s.traits = s.traits || {}; s.traits.bounce = 1; } },
    { id: 'pierce_shot', kind: 'weapon', rarity: 'rare', name: '贯穿弹',
      desc: '子弹沿视线再穿透 2 个目标（90% 伤害）',
      apply: s => { s.traits = s.traits || {}; s.traits.pierce_shot = 1; } },
    { id: 'frost_shot', kind: 'weapon', rarity: 'rare', name: '冰霜弹',
      desc: '命中减速 45% 持续 1.4 秒，连续 4 次命中冻结 0.7 秒',
      apply: s => { s.traits = s.traits || {}; s.traits.frost_shot = 1; } },
    { id: 'tower_aura', kind: 'tower', rarity: 'rare', name: '塔共鸣',
      desc: '站在塔 5.5m 内，武器伤害 +30%',
      apply: s => { s.traits = s.traits || {}; s.traits.tower_aura = 1; } },
    { id: 'disarm', kind: 'weapon', rarity: 'rare', name: '断械',
      desc: 'BOSS 武器免疫期间，你的伤害给最近塔充能（5 发充满 → 攻速 ×2）',
      apply: s => { s.traits = s.traits || {}; s.traits.disarm = 1; } },

    // ===== P9 代价型（legend：第 5·10·15 波后的升级必出一张）=====
    { id: 'glass_cannon', kind: 'weapon', rarity: 'legend', name: '玻璃大炮',
      desc: '武器伤害 +85%，但生命上限 -40%',
      apply: s => {
        s.traits = s.traits || {}; s.traits.glass_cannon = 1;
        s.hpMul = CFG.traits.glassCannon.hpMul;
        s.player.hp = Math.min(window.playerMaxHp ? window.playerMaxHp() : CFG.playerHp, s.player.hp);
      } },

    // ===== P3 质变词条（kind: tower，进塔池；apply 是空壳，真正效果由 grantPerk 挂到 S.perks）=====
    { id: 'perk_nomad',     kind: 'tower', rarity: 'rare',   perk: 'nomad',     name: '游牧', desc: '塔可移动：按住 V 拖到新位置（冷却 8 秒）', apply: () => {} },
    { id: 'perk_overload',  kind: 'tower', rarity: 'legend', perk: 'overload',  name: '过载', desc: '按 G 让最近一座塔自爆，范围内 10 倍伤害', apply: () => {} },
    { id: 'perk_resonance', kind: 'tower', rarity: 'legend', perk: 'resonance', name: '共振', desc: '武器命中给最近塔充能，满充 3 秒攻速 ×2', apply: () => {} },
    { id: 'perk_recycle',   kind: 'tower', rarity: 'rare',   perk: 'recycle',   name: '回收', desc: '按 X 拆塔返还 100% 建材（无词条 50%）', apply: () => {} },
    { id: 'perk_bloodpact', kind: 'tower', rarity: 'rare',   perk: 'bloodpact', name: '血祭', desc: '按 H 扣 20 生命，立刻免费放一座塔', apply: () => {} },
    { id: 'perk_feedback',  kind: 'tower', rarity: 'rare',   perk: 'feedback',  name: '反哺', desc: '塔击杀给武器 +3 弹药', apply: () => {} }
  ],

  // ===== T19 打击冲击力（手感参数，全部可热调：__audit.juiceTune）=====
  juice: {
    // 顿帧（秒）。hit=普通命中 / heavy=重击 / kill=击杀 / cap=上限 / slow=顿帧期间逻辑时间缩放
    hitStop: { hit: 0.034, heavy: 0.078, kill: 0.105, cap: 0.120, slow: 0.08 },
    // 屏幕震动：命中/重击/击杀强度，decay=每秒衰减速度（越大越脆）
    // autoMul：连射武器每发都震会晃眼，自动武器按比例收一点，靠"频率"堆手感
    shake: { hit: 0.55, heavy: 1.0, kill: 1.7, decay: 6.5, autoMul: 0.70 },
    // 击杀镜头冲击：FOV 先压 fov 度、再 back 秒回弹；dip=镜头瞬时下沉（米）
    punch: { fov: 6, dip: 0.055, back: 0.12 },
    // 受击三层：闪白/击退/形变（秒），dist=击退视觉距离（米）
    hit3: { white: 0.075, knock: 0.30, squash: 0.10, dist: 0.34 },
    // 枪口：show=是否显示火光几何（用户要求关掉，枪口不再直接冒光）/ pulse=是否闪光补光
    // flashT/lightT=保持时长 / lightPeak=补光峰值（5.2 会过曝糊住视线，4.0 刚好炸）
    muzzle: { show: false, pulse: false, flashT: 0.042, lightT: 0.085, lightPeak: 3.2 },
    // 伤害数字：大伤害阈值 / 同值合并窗口（ms）
    dmg: { bigAt: 30, mergeMs: 240 },
    // 后坐视觉倍率（只放大位移与旋转，曲线峰值 1.06 不变）
    kick: { pos: 0.20, rot: 0.22 },
    // 击杀白闪（全屏 DOM 叠加）：小怪小闪 / Boss 大闪 / killMs=淡出时长
    flash: { kill: 0.45, boss: 0.72, killMs: 150 },
    // T20：近战挥砍动作。dur=一个完整挥砍周期（秒）/ reach=刃尖横扫行程（相机局部米）
    // roll=挥砍时镜头随刀的侧倾（弧度）
    swing: {
      down: { dur: 0.30, reach: 0.26, roll: 0.030 },   // 长剑一段：右上抬手 → 斜劈左下
      up:   { dur: 0.30, reach: 0.24, roll: 0.026 },   // 长剑二段：反手撩斩
      wide: { dur: 0.34, reach: 0.32, roll: 0.038 },   // 长剑三段：横扫
      stab: { dur: 0.17, reach: 0.36, roll: 0.012 },   // 匕首：直刺
      rev:  { dur: 0.11, reach: 0.06, roll: 0.004 },   // 链锯：高频抖动咬合，不划弧
      // T48 多段打击新增
      spin:  { dur: 0.46, reach: 0.34, roll: 0.050 },  // 长剑四段：回旋斩（两圈十字扫）
      stabR: { dur: 0.17, reach: 0.36, roll: 0.012 },  // 匕首二段：反手刺（镜像）
      thrust:{ dur: 0.24, reach: 0.46, roll: 0.020 },  // 匕首三段：虚空突刺
      revR:  { dur: 0.11, reach: 0.06, roll: 0.004 },  // 链锯二段：回拉
      rip:   { dur: 0.26, reach: 0.11, roll: 0.010 }   // 链锯三段：撕裂三连锯
    },
    // T20：近战扇形判定（半角 + 副目标伤害系数）—— 一刀扫到一片才有"扫"的感觉
    cone: { halfDeg: 58, splashMul: 0.72 },
    // T20：高速近战（链锯）每发都在打，顿帧/震动必须收，否则镜头一直在抖
    fastMelee: { hitStop: 0.016, shakeMul: 0.40, knockMul: 1.15 },
    // T20：近战命中把敌人推得更远（重量感来自"打飞"）
    meleeKnockMul: 1.9,
    // T23：六把武器各自的命中权重。同一把枪打中不该和弓/剑一个动静，
    // 这里只改"顿帧/震动/击退/火星"四个乘数，音色由 audio.js 按 shot 分派。
    perWeapon: {
      rifle:     { stop: 1.00, shake: 1.00, knock: 1.00, spark: 0xffe0a0, shot: 'rifle' },
      shortbow:  { stop: 1.22, shake: 0.82, knock: 1.40, spark: 0xc7ffb0, shot: 'bow' },
      staff:     { stop: 1.34, shake: 1.10, knock: 1.25, spark: 0x9d7bff, shot: 'staff' },
      longsword: { stop: 1.45, shake: 1.15, knock: 1.55, spark: 0xffe08a, shot: 'sword' },
      dagger:    { stop: 1.05, shake: 0.70, knock: 1.10, spark: 0xc9a0ff, shot: 'dagger' },
      chainsaw:  { stop: 1.00, shake: 0.55, knock: 1.15, spark: 0xff8a5c, shot: 'saw' }
    },
    // T23：换弹音按武器族分派（金属弹匣 / 抽箭搭弦 / 法力回流 / 磨刃 / 引擎回火）
    reloadTone: { rifle: 'metal', shortbow: 'arrow', staff: 'arcane',
                  dagger: 'whet', longsword: 'whet', chainsaw: 'engine' },
    // T23：步枪抛壳 + 短弓箭矢（飞行体只负责视觉，伤害仍即时结算，手感不被延迟毁掉）
    eject: { count: 2, speed: 3.6, life: 0.42, color: 0xffcf6a },
    arrow: { life: 0.15, len: 0.55, color: 0xc7ffb0 },
    // T24：脚步声。dist=每走多远响一步（米）；runMul=跑步步频倍率；surface=地面材质
    footstep: { dist: 1.8, runMul: 1.35, surface: 'stone', enabled: true },
    // T24：背景音乐。menu=combat 自动按游戏状态切换；volume 在 audio.js 里经 musicBus 控制
    bgm: { enabled: true, menuOnLoad: true, duckOnShot: true },
    // T16：本体差异化攻击表现（纯视觉，不改伤害判定；全部可热调）
    // charge=法杖蓄力粒子从四周螺旋收拢进杖头能量球；trail=长剑挥砍时刀尖逐帧残留的光点拖影
    t16: {
      charge: { count: 12, radius: 0.42, near: 0.05, life: 0.5, spin: 3.4, emitEvery: 0.05,
                color: 0x9d7bff, size: 0.028 },
      trail:  { count: 16, life: 0.26, size: 0.045, emitEvery: 0.018, color: 0xffe08a }
    }
  },

  // S1：设置面板（灵敏度 / 音量 / 画质 / FOV / 准星）。存档走独立 key td_settings_v1，
  // 不进 meta 存档（save.js VERSION 迁移依赖不受污染）。数值全部在这里，settings.js 不写魔法数。
  settings: {
    storageKey: 'td_settings_v1',
    version: 1,
    sens:     { min: 1, max: 10, def: 5, mulAt1: 0.35, mulAt10: 2.2 },   // 线性映射到鼠标乘数（1→0.35，10→2.2）
    volume:   { min: 0, max: 100, def: 40, gainMax: 0.75 },              // 主音量百分比；40 × 0.75 = 0.30 = 原默认增益
    musicVol: { min: 0, max: 100, def: 70, gainMax: 0.85 },              // 音乐音量；70 × 0.85 ≈ 原默认听感
    fov:      { min: 70, max: 105, def: 75 },
    crosshair:{ sizes: [2, 3, 4, 6], def: 3, armPx: 3,                   // armPx: 档位 × 3 = 臂长像素（3 → 9px ≈ 原 8px）
                colors: ['#ffffff', '#6ff0d0', '#ff6b6b', '#ffd24a'], defColor: 0 },
    quality:  ['high', 'mid', 'low'],   // 复用 main.js 的 applyQuality（high ≤1.5 / mid 1 / low 0.8 像素比）
    defQuality: 'high'
  }
};
