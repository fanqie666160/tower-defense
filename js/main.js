/* 双人肉鸽塔防 P0 — 主引擎
   第一人称移动/射击 · 右键轮盘放塔 · AI队友 · 救援/灵魂态/合击 · 三选一
   优化：静态合批 / 特效对象池 / 射线代理 / 自适应画质 / HUD 缓存 */
(function () {
  'use strict';
  const T = window.THREE, CFG = window.CFG, SFX = window.SFX, M = window.Models;
  const $ = id => document.getElementById(id);
  const V3 = (x, y, z) => new T.Vector3(x || 0, y || 0, z || 0);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const rand = (a, b) => a + Math.random() * (b - a);
  const pick = arr => arr[Math.floor(Math.random() * arr.length)];

  const D = {
    viewport: $('viewport'), hud: $('hud'), start: $('startScreen'), end: $('endScreen'), pause: $('pauseScreen'),
    waveTxt: $('waveTxt'), coreBar: $('coreBar'), coreTxt: $('coreTxt'), enemyTxt: $('enemyTxt'),
    hpBar: $('hpBar'), hpTxt: $('hpTxt'), weaponName: $('weaponName'), ammoTxt: $('ammoTxt'), heatBar: $('heatBar'), reloadHint: $('reloadHint'),
    expBar: $('expBar'), lvTxt: $('lvTxt'),
    arcaneTxt: $('arcaneTxt'), meleeTxt: $('meleeTxt'),
    allyHpBar: $('allyHpBar'), allyEnergyBar: $('allyEnergyBar'), allyState: $('allyState'),
    buildCd: $('buildCd'), ultCd: $('ultCd'), buildSlot: $('buildSlot'), ultSlot: $('ultSlot'),
    toast: $('toast'), waveBanner: $('waveBanner'), phaseBanner: $('phaseBanner'),
    // P6：休整阶段 UI（顶部细条 + 右侧事件卡）
    restBar: $('restBar'), restTitle: $('restTitle'), restTime: $('restTime'), restSkipFill: $('restSkipFill'),
    restEvent: $('restEvent'), restEventTitle: $('restEventTitle'), restEventDesc: $('restEventDesc'),
    restEventActs: $('restEventActs'), restEventClose: $('restEventClose'),
    merchantHint: $('merchantHint'), merchantHintTxt: $('merchantHintTxt'), merchantHoldFill: $('merchantHoldFill'),
    cardHint: $('cardHint'),
    soulOverlay: $('soulOverlay'), damageVignette: $('damageVignette'),
    wheel: $('wheel'), wheelSectors: $('wheelSectors'), wheelCdTxt: $('wheelCdTxt'),
    upgradePanel: $('upgradePanel'), upGrid: $('upGrid'), upTimer: $('upTimer'), upTitle: $('upTitle'), upFoot: $('upFoot'),
    endTag: $('endTag'), endTitle: $('endTitle'), endSub: $('endSub'), endStats: $('endStats'),
    endlessTitle: $('endlessTitle'), endlessSub: $('endlessSub'), endlessReward: $('endlessReward'),
    fatal: $('fatal'), crosshair: $('crosshair'), hitmark: $('hitmark'),
    impactFlash: $('impactFlash'),
    // P1：建材经济（HUD 建材行 + 消费面板）
    matTxt: $('matTxt'),
    consumePanel: $('consumePanel'), consumeGrid: $('consumeGrid'),
    consumeTimer: $('consumeTimer'), consumeTitle: $('consumeTitle'), consumeFoot: $('consumeFoot'),
    fpsVal: $('fpsVal'), fpsDraw: $('fpsDraw')
  };

  // ===== 状态 =====
  // T12：CFG.weapon 指向当前武器的完整数据（保留旧字段名，已有代码不用改）
  CFG.weapon = CFG.weapons.rifle;

  const S = {
    mode: 'menu', paused: false, phase: 'prep', phaseTimer: 0, wave: 1,
    // P7：等级 / 经验 / 升级卡队列
    level: 1, exp: 0, expNeed: Math.round(55 * 1), pendingLevels: 0,
    draftOpen: false, levelDraft: false, restResume: false,
    nextWaveHpMul: 1,
    merchant: null, merchantShopOpen: false,
    waveHpMul: 1,                       // P4：精英节点按倍率加血（普通节点恒为 1）
    lockVoluntary: false,               // P4：本次丢锁是主动放开的（不触发自动暂停）
    run: null,                          // P4：节点地图状态（由 js/runmap.js 维护）
    quality: 'high', frameSamples: [], lowFpsCount: 0,
    fpsFrames: 0, fpsElapsed: 0, fpsCurrent: 0,
    adjustTarget: null, adjustLock: 0,
    core: { hp: CFG.coreHp, mesh: null },
    player: {
      pos: V3(0, 1.7, 14), hp: CFG.playerHp, energy: 0, down: false, soul: false,
      yaw: 0, pitch: 0, vy: 0, onGround: true, ammo: CFG.weapon.mag, heat: 0,
      reloading: 0, fireCd: 0, buildCd: 0, sprint: 0, weaponKick: 0,
      kickT: 1, kickPeak: 1,             // T16B：后坐曲线进度(0→1)与峰值倍率
      reviveProgress: 0, soulTimer: 0, reviving: false,
      charging: 0, comboIdx: -1,           // T12：蓄力进度 / 近战连段下标
      // T48：多段打击 —— 连段窗口计时 / 待结算的命中节拍队列 / 突刺沿途穿刺
      comboAt: 0, comboWeapon: '', meleeQueue: [],
      dashT: 0, dashDir: null, dashLeft: 0, dashSpd: 20, dashPierce: null, dashHitSet: null, // T12：匕首三段冲刺
      // T20：近战挥砍（1=收招完毕，0=刚开始抡）。swingOff 是叠加在基准位姿上的偏移量
      swingT: 1, swingKind: '', swingDur: 0.2, swingArcAt: 0, swingArcDone: true,
      swingOff: { x: 0, y: 0, z: 0, rx: 0, ry: 0, rz: 0 },
      // T22：换弹/待机/受击三套偏移量，和挥砍一样叠加在基准位姿上
      reloadDur: 0, reloadStage: '', reloadOff: { x: 0, y: 0, z: 0, rx: 0, ry: 0, rz: 0 },
      idleOff: { x: 0, y: 0, z: 0, rx: 0, ry: 0, rz: 0 },
      // T23：蓄力拉弓/聚能姿态偏移，和换弹、挥砍一样叠加
      drawOff: { x: 0, y: 0, z: 0, rx: 0, ry: 0, rz: 0 },
      // T24：检视动作（T 键）。inspectT 是剩余秒数，>0 表示正在检视
      inspectT: 0, inspectOff: { x: 0, y: 0, z: 0, rx: 0, ry: 0, rz: 0 },
      flinchT: 0, dryT: 0
    },
    reloadU: 0, reloadStage: '', animFreeze: false,  // T22：换弹进度与截图冻结（__audit.animPose）
    // T23：蓄力姿态 / 分段音 / 松手回弹。drawFreeze ≥0 时冻结在指定进度供截图与验收采样
    drawU: 0, drawStage: '', drawStep: -1, drawFull: false, releaseT: 0, drawFreeze: -1,
    swingRoll: 0, slashCount: 0,          // T20：挥砍时的镜头侧倾 / 弧光计数（调试用）
    gameT: 0,                            // T48：战斗内累计游戏时间（秒，随 dt 走）—— 连段窗口按它算，不受暂停/顿帧/掉帧影响
    hitStop: 0,                          // T16B J1：顿帧剩余秒数（T19 上限 0.12）
    fovPunch: 0, camDip: 0,              // T19：击杀镜头冲击（FOV 压角 / 镜头下沉）
    aimHeld: false, aim: 0,              // 开镜：按住 Y 收 FOV；aim 是 0..1 的平滑值
    fx: { flashT: 0, lightT: 0, hitmarkT: 0, chT: 0, domFlash: 0 },   // T16B：同帧计时器
    feedback: { fire: 0, hit: 0, kill: 0, lastAt: 0 },        // T16B：三通道计数（调试用）
    shotCount: 0, dmgMerge: null, hitStreak: 0, hitAt: 0,   // T19：连击升调
    __kickPeak: 0, __hitStopPeak: 0, __fpsAvg: 0,
    ally: {
      pos: V3(-8, 1.7, 8), hp: CFG.allyHp, energy: 0, down: false, soul: false,
      school: 'mechanical',
      fireCd: 0, buildCd: 0, reviveProgress: 0, aim: 0, soulTimer: 0,
      // T21：强力 AI 的独立计时器与战绩
      repairCd: 0, coreCd: 0, playerRevive: 0, aiBuilt: 0, aiRepaired: 0, aiCoreHeals: 0, aiRevives: 0,
      // P5：队友独立资源账户（玩家互赠转入；AI 自己不产弹药/建材）
      ammo: 0, material: 0
    },
    resonanceBonus: 0, reactionBonus: 0, lastPair: '',
    mods: {
      weaponDamage: 1, weaponRof: 1, magBonus: 0, reloadMul: 1, buildCdMul: 1,
      towerDamage: 1, towerRange: 1, heatRadius: 0, moveSpeed: 1, energyGain: 1
    },
    towers: [], enemies: [], proxies: [], markers: [],
    lastSynergy: null, lastSynergyAt: 0,
    res: { arcane: 0, mechanical: CFG.resources.mechanical.max, melee: 0 },
    ammo: CFG.resources.mechanical.max,
    // P1：局内建材经济 / 塔位加购 / 消费面板状态
    material: CFG.economy.start, extraSlot: 0, consumeTimer: 0, consumeCards: [], consumeOpened: 0,
    // C4：拆开「面板弹出」与「真实决策」——主动决策 / 超时放弃分开计
    decisionsMade: 0, decisionsTimeout: 0,
    // C1：双核互锁——塔击杀→武器临时增益（tower→weapon，独立于 S.mods，不会被词条刷新冲掉）
    towerFeed: { stack: 0, t: 0, fed: 0, peak: 0 },
    // P3：质变词条（改机制的 6 条）/ 拖塔中 / 三个主动技能冷却 / 三件套状态
    perks: {}, movingTower: null, nomadCd: 0, overloadCd: 0, bloodpactCd: 0, synergyOn: {},
    keys: {}, mouse: { down: false }, wheelOpen: false, wheelSel: 'flame',
    preview: null, pointerLocked: false, cursorMode: false, lockPending: false, rmbDown: false,
    kills: 0, shots: 0, hits: 0, buildCount: 0, ults: 0, revives: 0,
    // D3：无尽模式 / 装备属性 / 晶核产出
    endless: false, pendingEndless: false, metaMaxHp: 1, runCores: 0, endlessCores: 0,
    upgradeChoices: [], selectedUpgrade: -1,
    weaponChoices: [], weaponId: 'rifle', viewShake: 0,
    // T13：Boss 三阶段 / 猎手缴械 / 可破坏掩体 / AOE 预警
    bossEnemy: null, bossPhase: 0, bossTrans: null, bossAoe: null, bossAoeCd: CFG.boss.aoe.every,
    bossSummonT: 0, disarmT: 0, covers: [], floats: [], aoeRing: null, spawned: {},
    // P16：地面危害池（工兵燃烧区/熔岩池）+ 敌方弹丸（炮台曳光弹/熔炉守卫熔岩弹）
    hazards: [], ebullets: [],
    draftPity: { weapon: 0, tower: 0 }, lastDraft: null,
    net: { active: false, seq: 0, inputAcc: 0, snapTick: 0,
      id: null, role: '', busy: false, startPending: false, started: false,
      urlGuest: false, retry: 0, pendingRoom: '', pendingName: '' },
    remotePlayers: {}, netEnemies: {},
    // T24：脚步声累计位移（按移动距离触发，不走时速一致）
    stepDist: 0,
    lastTime: 0, acc: 0, hudCache: {}
  };

  // ===== 渲染初始化 =====
  let renderer, scene, camera, composer, bloomPass, gradePass, sun, weaponModel, muzzleFlash, weaponLight;
  let gtaoPass, ssaoPass, smaaPass;   // 第二轮：AO（高 GTAO / 中 SSAO）+ SMAA（lib/postfx.global.js）
  let arenaGroup, proxyGroup, fxGroup, previewGroup;

  // 2026-12-18：WebGL 创建兜底 —— 部分内置浏览器/关硬件加速的浏览器对 powerPreference:'high-performance' 或 antialias 直接拒绝，
  // 这里逐个降级重试；全失败时给出可读的中文诊断（而不是把英文堆栈糊在屏幕上）。
  function createRendererSafe() {
    const variants = [
      { antialias: true, powerPreference: 'high-performance' },
      { antialias: true, powerPreference: 'default' },
      { antialias: false, powerPreference: 'default' },
      { antialias: false }
    ];
    let lastErr = null;
    for (let i = 0; i < variants.length; i++) {
      try { return new T.WebGLRenderer(variants[i]); } catch (e) { lastErr = e; }
    }
    let diag = 'unknown';
    try {
      const c = document.createElement('canvas');
      const g2 = c.getContext('webgl2');
      const g1 = g2 ? null : c.getContext('webgl');
      diag = g2 ? 'webgl2-ok' : (g1 ? 'webgl1-only' : 'no-webgl');
    } catch (e) { diag = 'probe-err'; }
    let hint;
    if (diag === 'no-webgl') hint = '当前浏览器没有可用的 WebGL（通常是「使用图形加速/硬件加速」被关闭，或内置浏览器裁剪了图形能力）。\n请改用 Edge / Chrome 打开本页面（或在浏览器设置里开启硬件加速后重启浏览器）。';
    else if (diag === 'webgl1-only') hint = '当前浏览器只支持 WebGL 1，本游戏渲染器（three r170）需要 WebGL 2。\n请改用新版 Edge / Chrome 打开本页面。';
    else hint = 'WebGL 上下文创建失败（GPU 不可用或被其它 3D 页面占满）。\n可尝试刷新页面、关闭其它 3D/视频页面，或改用 Edge / Chrome 打开。';
    const err = new Error(hint);
    err.__fatalMsg = '无法创建 WebGL 渲染器（诊断：' + diag + '）\n' + hint + (lastErr ? '\n\n原始错误：' + lastErr.message : '');
    throw err;
  }

  function initRenderer() {
    renderer = createRendererSafe();
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.setSize(innerWidth, innerHeight, false);   // false: 不写内联样式，尺寸交给 CSS 撑满
    renderer.toneMapping = T.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.16;                 // 场景美化 P0：1.36 偏高 → 整屏发灰；压到 1.16 换回对比
    renderer.outputColorSpace = T.SRGBColorSpace;
    // 场景美化 P0：开启真实阴影。castle.js / models.js 里 castShadow 早就设了，之前 renderer 没开 shadowMap 全是空转
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = T.PCFSoftShadowMap;
    renderer.info.autoReset = false; // 手动重置，统计一帧全部 draw call
    D.viewport.appendChild(renderer.domElement);

    scene = new T.Scene();
    scene.background = new T.Color(0x1a2c4a);
    // 打磨：雾密度 0.0095→0.0072，远处敌人不再糊进蓝灰背景（雾色仍随关卡主题走）
    scene.fog = new T.FogExp2(0x1a2c4a, 0.0072);

    camera = new T.PerspectiveCamera(75, innerWidth / innerHeight, 0.1, 250);
    camera.position.copy(S.player.pos);

    // V2 满月营地：半球光提亮一档，暖阳光改为冷月光（方向与 scenery.js 满月一致）
    // 场景美化 P0：Hemi 2.3→1.55，把被洗平的暗部还给阴影；热度由墙根火把/火盆的暖点光补
    // 场景美化 B 路线：HDRI/IBL 接管环境光后 Hemi 1.55→0.72→0.55，避免 环境光+半球光 叠成一片平光
    scene.add(new T.HemisphereLight(0xa9c2ea, 0x3c4c6a, 0.55));
    sun = new T.DirectionalLight(0xc4d8ff, 1.7);
    sun.position.set(62, 70, -63);
    // 场景美化 P0：月光投影（正交阴影盒盖住整座古堡 R≈56；2048 贴图 ≈ 6cm/texel）
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.left = -60; sun.shadow.camera.right = 60;
    sun.shadow.camera.top = 60; sun.shadow.camera.bottom = -60;
    sun.shadow.camera.near = 20; sun.shadow.camera.far = 190;
    sun.shadow.bias = -0.0005;
    sun.shadow.normalBias = 0.06;
    scene.add(sun);
    sun.target.position.set(0, 0, 0);
    scene.add(sun.target);

    const comp = new T.EffectComposer(renderer);
    comp.addPass(new T.RenderPass(scene, camera));
    bloomPass = new T.UnrealBloomPass(new T.Vector2(innerWidth, innerHeight), 0.62, 0.6, 0.80);   // 打磨：强度 0.55→0.62、阈值 0.85→0.80，萤石/塔灯/核心真的会发光
    comp.addPass(bloomPass);
    comp.addPass(new T.OutputPass());
    // 场景美化 P0：调色 pass（放在 OutputPass 之后，作用在已色调映射的 sRGB 上）
    // 暗部偏冷蓝 / 亮部偏暖 + 轻微对比 + 暗角：把"一片灰蓝"拆出冷暖与纵深
    gradePass = new T.ShaderPass({
      uniforms: { tDiffuse: { value: null }, uVig: { value: 0.46 }, uCon: { value: 1.05 }, uTone: { value: 0.50 } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: [
        'uniform sampler2D tDiffuse; uniform float uVig, uCon, uTone; varying vec2 vUv;',
        'void main(){',
        '  vec4 c = texture2D(tDiffuse, vUv);',
        '  float l = dot(c.rgb, vec3(0.2126, 0.7152, 0.0722));',
        '  vec3 cool = vec3(0.90, 0.96, 1.10);',
        '  vec3 warm = vec3(1.07, 1.00, 0.90);',
        '  c.rgb *= mix(vec3(1.0), mix(cool, warm, smoothstep(0.10, 0.70, l)), uTone);',
        '  c.rgb = (c.rgb - 0.5) * uCon + 0.5;',
        '  vec2 q = vUv - 0.5;',
        '  c.rgb *= clamp(1.0 - uVig * dot(q, q) * 1.55, 0.0, 1.0);',
        '  gl_FragColor = vec4(max(c.rgb, 0.0), c.a);',
        '}'
      ].join('\n')
    });
    comp.addPass(gradePass);

    // ===== 第二轮：SSAO / GTAO + SMAA（lib/postfx.global.js＝three r170 官方 examples 打的全局版）=====
    // 管线顺序：RenderPass → AO（高=GTAO / 中=SSAO / 低=关）→ Bloom → OutputPass → 调色 grade → SMAA（高/中）→ 屏幕
    // AO 渲染在 0.5× 分辨率（GTAO 还要多跑一遍 Poisson 降噪），省 3/4 填充率；SMAA 3 个 pass 在 LDR 终图上做边缘抗锯齿
    const PFX = window.PostFX;
    if (PFX) {
      try {
        const pr0 = renderer.getPixelRatio();
        const w0 = Math.max(2, Math.round(innerWidth * pr0 * 0.5)), h0 = Math.max(2, Math.round(innerHeight * pr0 * 0.5));
        gtaoPass = new PFX.GTAOPass(scene, camera, w0, h0);
        gtaoPass.output = PFX.GTAOPass.OUTPUT.Default;
        gtaoPass.blendIntensity = 0.9;
        // 尺度按米：塔 2~3 m、墙 13.5 m；radius 0.55 m 的接触阴影足够把垛口/扶壁/塔基的缝隙压出来
        gtaoPass.updateGtaoMaterial({ radius: 0.55, distanceExponent: 1.2, thickness: 1.0, distanceFallOff: 1.0, scale: 1.0, samples: 16, screenSpaceRadius: false });
        gtaoPass.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, radiusExponent: 2, rings: 2, samples: 16 });
        gtaoPass.enabled = false;
        comp.insertPass(gtaoPass, 1);

        ssaoPass = new PFX.SSAOPass(scene, camera, w0, h0, 16);
        // 尺度按米：核半径压小（0.35 m）+ minDistance 抬高（≈0.3 m）——否则掠射角下整片地面会被自己遮成黑噪点
        ssaoPass.kernelRadius = 0.35;
        ssaoPass.minDistance = 0.0012;   // 线性深度归一化（far=250 → ≈0.30 m）
        ssaoPass.maxDistance = 0.06;     // ≈15 m
        ssaoPass.enabled = false;
        comp.insertPass(ssaoPass, 2);

        smaaPass = new PFX.SMAAPass(Math.round(innerWidth * pr0), Math.round(innerHeight * pr0));
        smaaPass.enabled = false;
        comp.addPass(smaaPass);
        console.log('[PostFX] AO+SMAA ready (GTAO high / SSAO mid / SMAA high+mid)');
      } catch (e) {
        console.warn('[PostFX] 初始化失败，退回仅 Bloom:', e && e.message || e);
        gtaoPass = ssaoPass = smaaPass = null;
      }
    }
    composer = comp;

    proxyGroup = new T.Group(); scene.add(proxyGroup);
    fxGroup = new T.Group(); scene.add(fxGroup);
    previewGroup = new T.Group(); scene.add(previewGroup);

    arenaGroup = M.makeArena(); arenaGroup.name = 'ArenaRoot'; scene.add(arenaGroup);
    if (window.Scenery) Scenery.init(scene, camera, CFG);   // 场景氛围 L1~L6
    if (window.Decor) Decor.init(scene);                    // 场景美化 P1：Sculta 道具层（路灯/火盆，GLB 失败自动退回程序化）
    if (window.Pbr) Pbr.init(scene, renderer);              // 场景美化 B 路线：HDRI/IBL + PBR 石材贴图（异步，失败静默退回 P0/P1）
    if (window.MatUp) MatUp.init(scene, renderer);          // 第二轮：塔/古堡道具/石灯柱/木箱 贴图升级（异步，失败静默保持原材质）
    // 中世纪古堡：包住整个战场的外围城墙（自带地面关掉，沿用 scenery 的地面，避免叠面）
    if (window.Castle) {
      try { Castle.init(scene, camera, CFG, { ground: false }); }
      catch (e) { console.warn('[Castle] init failed', e); }
    }
    S.core.mesh = M.makeCore(); S.core.mesh.position.set(0, 0, 0); scene.add(S.core.mesh);

    // 队友可见模型（联机远端玩家 / 单机 AI 队友共用）：青色人形机甲 + 脚下识别光环
    S.ally.mesh = M.makeAllyModel();          // 程序化版先顶上，写实 glb 到了再换
    S.ally.mesh.visible = false;
    scene.add(S.ally.mesh);
    // 写实重甲兵（混元3D + 绑骨 + idle/walk/run）：异步加载，失败就继续用程序化版
    (function loadAllyRigged() {
      const url = 'assets/ally/ally_anim.glb';
      const swap = function (root) {
        if (!root) return;
        const old = S.ally.mesh;
        root.position.copy(old.position);
        root.rotation.y = old.rotation.y;
        root.visible = old.visible;
        S.ally.mesh = root;
        S.ally.rigged = true;
        scene.add(root);
        if (old && old.parent) old.parent.remove(old);
      };
      if (M.allyGLBState().ready) return;    // 已经加载过（重开场景时不重复请求）
      M.ensureGLBPack(function () { M.loadAllyGLB(url, swap); });
    })();
    S.ally.ring = new T.Mesh(
      new T.RingGeometry(0.85, 1.15, 24),
      new T.MeshBasicMaterial({ color: 0x4fd8c0, transparent: true, opacity: 0.45, side: T.DoubleSide, depthWrite: false, fog: false })
    );
    S.ally.ring.rotation.x = -Math.PI / 2;
    S.ally.ring.visible = false;
    scene.add(S.ally.ring);

    setWeaponModel(S.weaponId);      // T14：按武器 id 建对应模型，并套上该武器的握持位姿
    // T14：挂在相机上的武器补光（只照到 2.6m 内，不会点亮整个场地）
    weaponLight = new T.PointLight(0xdce8ff, 2.35, 3.4, 2);
    weaponLight.position.set(0.16, 0.10, 0.05);
    camera.add(weaponLight);
    scene.add(camera);
    WANIM.buildSlashRig();                 // T20：近战刀光（挂在相机上的弧形光带）

    buildWheel();
    applyQuality(S.quality);
    addEventListener('resize', onResize);
  }

  // AO 渲染目标尺寸：跟随画质像素比的 0.5×（全屏 quad 输出不受影响，AO 贴图由线性采样放大）
  function setAOSize(pr) {
    const w = Math.max(2, Math.round(innerWidth * pr * 0.5)), h = Math.max(2, Math.round(innerHeight * pr * 0.5));
    if (gtaoPass && gtaoPass.enabled) gtaoPass.setSize(w, h);
    if (ssaoPass && ssaoPass.enabled) ssaoPass.setSize(w, h);
  }

  function onResize() {
    camera.aspect = innerWidth / innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(innerWidth, innerHeight, false);   // false: 不写内联样式，尺寸交给 CSS 撑满
    composer.setSize(innerWidth, innerHeight);
    setAOSize(renderer.getPixelRatio());
  }

  // ===== 画质 =====
  function applyQuality(q) {
    S.quality = q;
    const pr = q === 'high' ? Math.min(devicePixelRatio || 1, 1.5) : q === 'mid' ? 1 : 0.8;
    renderer.setPixelRatio(pr);
    renderer.setSize(innerWidth, innerHeight, false);   // false: 不写内联样式，尺寸交给 CSS 撑满
    // 第二轮修复：composer 的 renderTarget 像素比在构造时只取了一次；画质切换时必须同步，否则高→中/低 后后处理仍按旧分辨率跑
    if (composer && composer.setPixelRatio) composer.setPixelRatio(pr);
    composer.setSize(innerWidth, innerHeight);
    if (bloomPass) bloomPass.enabled = q !== 'low';
    // 场景美化 P0：低画质关阴影、关调色 pass（点光由 Scenery.setQuality 一并关）
    if (sun) sun.castShadow = q !== 'low';
    if (gradePass) gradePass.enabled = q !== 'low';
    // 第二轮：AO + SMAA 分档（低画质自动全关）
    if (gtaoPass) gtaoPass.enabled = q === 'high';
    if (ssaoPass) ssaoPass.enabled = q === 'mid';
    if (smaaPass) {
      smaaPass.enabled = q !== 'low';
      smaaPass.setSize(Math.round(innerWidth * pr), Math.round(innerHeight * pr));
    }
    setAOSize(pr);
    if (window.Scenery) Scenery.setQuality(q);
    S.frameSamples.length = 0; S.lowFpsCount = 0;
    toast('画质：' + ({ high: '高', mid: '中', low: '低' })[q]);
    syncQualityButtons();
  }

  // 主界面画质按钮高亮（菜单态 toast 在 HUD 里看不到，靠高亮反馈）
  function syncQualityButtons() {
    document.querySelectorAll('.qbtn').forEach(b => {
      b.classList.toggle('active', b.dataset.q === S.quality);
    });
  }

  // ===== 特效对象池（实现在 js/fx.js）=====
  const FX = window.createFx({ T, V3, rand, CFG, getFxGroup: () => fxGroup });

  // ===== S1：设置面板（实现在 js/settings.js）。启动即 applyAll：灵敏度/音量/画质/FOV/准星全部生效 =====
  const SETTINGS = window.createSettings({
    CFG,
    applyQuality,
    getCamera: () => camera,          // 工厂创建早于相机 init → 惰性取用（第三次踩这坑，直接按惯例写）
    getRenderer: () => renderer
  });
  window.SETTINGS = SETTINGS;
  SETTINGS.applySafe();            // 音量/准星先生效；画质/FOV 等 initRenderer 之后再全量 applyAll

  // ===== T16 本体差异化攻击表现（实现在 js/attackfx.js）=====
  const AFX = window.createAttackFx({
    T, V3, rand, CFG, S, getFxGroup: () => fxGroup,
    getCamera: () => camera, getWeaponModel: () => weaponModel, muzzleWorld
  });

  // ===== HUD 工具 =====
  let toastTimer = 0;
  function toast(msg, dur) {
    D.toast.textContent = msg;
    D.toast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => D.toast.classList.remove('show'), dur || 1800);
  }
  function banner(el, text, dur) {
    el.textContent = text; el.classList.add('show');
    setTimeout(() => el.classList.remove('show'), dur || 1800);
  }
  function setText(el, v) {
    const k = el.id;
    if (S.hudCache[k] !== v) { S.hudCache[k] = v; el.textContent = v; }
  }
  function setBar(el, ratio) {
    const v = Math.round(clamp(ratio, 0, 1) * 1000) / 10 + '%';
    const k = el.id;
    if (S.hudCache[k] !== v) { S.hudCache[k] = v; el.style.width = v; }
  }

  // ===== P1：局内建材经济 =====
  // 联机：建材由服务端裁定（见 server/index.js 的 material/materialSync），
  // 客户端在联机态只发增量、不本地加，否则两端各加一遍会对不上。
  function addMaterial(n) {
    if (!n) return S.material;
    if (S.net.active) {
      if (window.Net && Net.connected) Net.send({ type: 'material', delta: n });
      return S.material;
    }
    S.material = Math.max(0, S.material + n);
    refreshMaterialHud();
    return S.material;
  }
  function refreshMaterialHud() {
    if (D.matTxt) setText(D.matTxt, String(S.material));
    // 面板开着时同步刷新「买不起」的置灰状态（战斗中塔击杀会实时进账）
    if (S.phase === 'consume' && S.consumeCards.length) renderConsume();
    // P7：商人货单开着时也要跟着刷新，否则钱够了按钮还是灰的
    if (S.merchantShopOpen) renderMerchantShop();
  }
  function consumeFootText() {
    // C4：明示跳过有代价——主动存着才算决策；超时=放弃本次、不计入决策
    const skip = CFG.economy.timeoutPolicy === 'autoFirst'
      ? '超时自动买第一张' : '超时=放弃本次（不计决策）';
    return '按 1 / 2 / 3 购买 · 4 / Esc 主动存着 · ' + skip + '（建材 ' + S.material + '）';
  }
  function playerTowerLimit() {
    return S.player.soul ? 2 : CFG.towerLimit + (S.extraSlot || 0);
  }

  // ===== P7：经验 / 等级 =====
  // 击杀小怪攒经验 → 升一级 → 弹一次三选一技能卡（升级才给，不是每波硬塞）
  function expNeedFor(lv) {
    return Math.round(CFG.level.baseExp * Math.pow(CFG.level.expGrowth, lv - 1));
  }
  function updateExpHud() {
    if (D.lvTxt) setText(D.lvTxt, String(S.level));
    if (D.expBar) setBar(D.expBar, Math.min(1, S.exp / Math.max(1, S.expNeed)));
  }
  function addExp(n) {
    if (n <= 0) return;
    S.exp += n;
    let guard = 0;
    while (S.exp >= S.expNeed && S.level < CFG.level.maxLevel && guard++ < 8) {
      S.exp -= S.expNeed;
      S.level++;
      S.expNeed = expNeedFor(S.level);
      S.pendingLevels = (S.pendingLevels || 0) + 1;
      SFX.upgrade();
      floatText(V3(S.player.pos.x, 2.2, S.player.pos.z), 'Lv.' + S.level, 0xffd43b);
      toast('等级提升 · Lv.' + S.level + ' · 可选一张技能卡');
    }
    updateExpHud();
  }
  // 每帧尝试把排队的升级卡弹出来（战斗中开，休整期不打断）
  function tryOpenLevelDraft() {
    if (!S.pendingLevels || S.pendingLevels <= 0) return;
    if (S.draftOpen) return;
    if (S.phase !== 'combat') return;
    if (S.player.down || S.player.soul) return;
    S.pendingLevels--;
    openLevelDraft();
  }
  function openLevelDraft() {
    S.draftOpen = true;
    S.levelDraft = true;
    S.restResume = false;                 // P14：升级卡不是休整期面板，清掉这个标记，否则 updatePhase 会一直 return（倒计时冻结）
    S.cardHidden = false;                 // P9：新卡一出来一定是展开的
    if (D.cardHint) D.cardHint.classList.add('hidden');
    S.phase = 'upgrade';
    S.phaseTimer = CFG.level.autoPickSec;
    setText(D.upTitle, 'Lv.' + S.level + ' · 选择一项技能');
    setText(D.upFoot, '按 1 / 2 / 3 选择 · 按 C 收起面板边打边想 · ' + CFG.level.autoPickSec + ' 秒后自动选第一张');
    S.upgradeChoices = rollUpgrades(3);
    if (!S.upgradeChoices.length) {           // P14 双保险：真抽到 0 张也不许把阶段留在 upgrade（否则怪不刷、波次不走）
      S.draftOpen = false; S.levelDraft = false; S.cardHidden = false;
      S.phase = 'combat';
      D.upgradePanel.classList.add('hidden');
      toast('技能池已空 · 本次升级跳过', 2000);
      return;
    }
    S.selectedUpgrade = -1;
    renderUpgrades();
    D.upgradePanel.classList.remove('hidden');
  }

  // P9：技能卡收起 / 展开 —— 收起时面板消失、倒计时冻结，玩家可以照常走位开枪，
  // 想好了再按 C 展开来选；1/2/3 在收起状态下还给武器切换，不会误选卡。
  function toggleCardPanel() {
    if (S.phase !== 'upgrade') return false;
    S.cardHidden = !S.cardHidden;
    if (S.cardHidden) {
      D.upgradePanel.classList.add('hidden');
      if (D.cardHint) D.cardHint.classList.remove('hidden');
      setText(D.upTimer, '');
    } else {
      D.upgradePanel.classList.remove('hidden');
      if (D.cardHint) D.cardHint.classList.add('hidden');
    }
    if (SFX.build) SFX.build();          // 收起/展开统一用一声轻的 UI 提示音
    return S.cardHidden;
  }

  function buildWheel() {
    // T11：按 CFG.towers 动态生成扇区（9 座塔 = 9 扇区，数字键 1–9）
    const types = Object.keys(CFG.towers);
    const n = types.length;
    let html = '';
    types.forEach((t, i) => {
      const cfg = CFG.towers[t];
      const color = '#' + cfg.color.toString(16).padStart(6, '0');
      const a0 = -Math.PI / 2 + (i - 0.5) * (Math.PI * 2 / n);
      const a1 = -Math.PI / 2 + (i + 0.5) * (Math.PI * 2 / n);
      const p0 = [200 + Math.cos(a0) * 60, 200 + Math.sin(a0) * 60];
      const p1 = [200 + Math.cos(a0) * 165, 200 + Math.sin(a0) * 165];
      const p2 = [200 + Math.cos(a1) * 165, 200 + Math.sin(a1) * 165];
      const p3 = [200 + Math.cos(a1) * 60, 200 + Math.sin(a1) * 60];
      const mid = 200 + Math.cos((a0 + a1) / 2) * 118;
      const midy = 200 + Math.sin((a0 + a1) / 2) * 118;
      html += `<path class="wheel-sector" data-tower="${t}" d="M${p0[0]},${p0[1]} L${p1[0]},${p1[1]} A165,165 0 0,1 ${p2[0]},${p2[1]} L${p3[0]},${p3[1]} A60,60 0 0,0 ${p0[0]},${p0[1]} Z" fill="${color}22" stroke="${color}" stroke-width="2"/>`;
      html += `<text class="wheel-label" style="font-size:${n > 6 ? 11 : 15}px" x="${mid}" y="${midy}" text-anchor="middle">${i + 1} ${cfg.name}</text>`;
    });
    D.wheelSectors.innerHTML = html;
  }

  // ===== 输入 =====
  const raycaster = new T.Raycaster();
  const groundPlane = new T.Plane(V3(0, 1, 0), 0);
  const tmpV = new T.Vector3();

  // ===== 指针锁定生命周期 + 插件遮罩清扫（实现在 js/inputguard.js）=====
  const IG = window.createInputGuard({ S, setLockHint, onResize, getRenderer: () => renderer });

  function bindInput() {
    // 【手势根治】Alt 完全交给输入法：中文用户切中英文要按 Alt，原来"短按 Alt = 切光标模式"
    // 会在切输入法时误触发 → 释放指针 → 鼠标手势插件拿到屏幕坐标 → 画蓝色螺旋 + 弹「无效手势」。
    // 光标模式改用反引号 ` 键（Esc / 中键仍保留），Alt 不再被游戏拦截。
    addEventListener('keydown', e => {
      if (e.key === 'Escape') {
        e.preventDefault(); if (e.repeat) return;
        if (SETTINGS.isOpen()) { SETTINGS.close(); return; }        // S1：设置面板内 Esc 只关面板，不进暂停
        if (S.phase === 'consume') { closeConsume('save'); return; }   // C4：Esc = 主动存着（算决策），不进暂停
        if (S.merchantShopOpen) { closeMerchantShop(); return; }        // P7：Esc 先关商人货单
        if (S.phase === 'upgrade' && S.restResume) { closeUpgrade(); return; }   // P6：休整期强化面板 Esc 返回休整
        if (S.phase === 'shop' || S.phase === 'event') return;     // P4：商店/事件自己处理 Esc，别顺手开暂停菜单
        togglePause(); return;                                    // Esc = 暂停菜单；按住不重复切换
      }
      if (e.key === '`' || e.key === '~') { e.preventDefault(); toggleCursorMode(); return; }  // 光标模式快捷键
      // Alt+Enter 切换全屏（F11 是浏览器级，被浏览器吃了；Esc 在全屏下会被浏览器先拿去退出全屏）
      if (e.altKey && e.key === 'Enter') { e.preventDefault(); toggleFullscreen(); return; }
      // P5：Tab 共享视野。必须 preventDefault，否则浏览器把焦点跳去地址栏/下一个控件
      // P6：休整阶段 Tab 改为「打开可选强化」（Q 留给了跳过休整，强化挪到 Tab）
      if (e.key === 'Tab') {
        e.preventDefault();
        if (S.mode === 'playing' && !S.paused && !e.repeat) {
          if (S.phase === 'rest') {
            if (!openRestUpgrade()) return;
          } else if (S.phase === 'upgrade' && S.restResume) { closeUpgrade(); return; }
          else COOP.trySpectate();
        }
        return;
      }
      const k = e.key.toLowerCase();
      S.keys[k] = true;
      if (S.mode !== 'playing' || S.paused) return;
      if (k === 'r') startReload();
      if (k === 'f') tryUlt();
      // P3 质变词条主动键：V 拖塔（按住）/ G 过载自爆 / H 血祭 / X 拆塔
      if (k === 'v' && !e.repeat) PERK.nomadPickup();
      if (k === 'g' && !e.repeat) PERK.overloadBlast();
      // P5 双人协同：Tab 共享视野 / Z 互赠资源（G 已被过载占用）
      if (k === 'z' && !e.repeat) COOP.tryGift();
      if (k === 'h' && !e.repeat) PERK.bloodPact();
      if (k === 'x' && !e.repeat) {
        const t = nearestPlayerTower(CFG.perks.nomad.range);
        if (t) PERK.sellTower(t); else { SFX.deny(); toast('附近没有可拆的塔'); }
      }
      if (k === 't') WANIM.startInspect();          // T24：检视武器（F 被大招占用，沿用 TF2 的 T 惯例）
      if (k === 'c' && !e.repeat) toggleCardPanel();  // P9：收起 / 展开技能卡
      if (k === 'y' && !e.repeat) S.aimHeld = true;    // 开镜备选键（右键按住是主用法）
      if (k === 'p') applyQuality(S.quality === 'high' ? 'mid' : S.quality === 'mid' ? 'low' : 'high');
      if (/^[1-9]$/.test(k)) {
        const idx = +k - 1;
        if (S.wheelOpen) {
          const list = Object.keys(CFG.towers);
          if (list[idx]) selectTower(list[idx]);
        } else if (S.phase === 'weapon' && idx < 3) chooseWeapon(idx);
        else if (S.phase === 'ally' && idx < 3) SCHOOL.pick(idx);
        else if (S.phase === 'upgrade' && !S.cardHidden && idx < 3) chooseUpgrade(idx);
        else if (S.phase === 'consume') {
          if (idx < 3) buy(S.consumeCards[idx]);
          else if (idx === 3) closeConsume('save');    // C4：4 = 主动存着（算决策）
        }
      }
      if (k === 'e') {
        // P7：商人旁边按 E 是交易，不是救队友
        const mch = S.merchant;
        const nearMerchant = mch && mch.state === 'wait'
          && S.player.pos.distanceTo(mch.mesh.position) < CFG.structure.merchant.interactRange;
        if (!nearMerchant) tryRevive();
      }
      // P6：休整阶段 Q 专用于「按住跳过」，不再放标点；B 打开可选采购
      if (k === 'q') { if (S.phase !== 'rest') placeMarker(); }
      if (k === 'b' && !e.repeat && S.phase === 'rest') openRestConsume();
      if (k === ' ') { if (S.player.onGround && !S.player.down && !S.player.soul) { S.player.vy = 7; S.player.onGround = false; } e.preventDefault(); }
    });
    addEventListener('keyup', e => {
      // Alt 不再参与光标模式切换，keyup 直接放行（交给输入法切中英文）
      const kk = e.key.toLowerCase();
      S.keys[kk] = false;
      // P3 游牧：松开 V 落塔
      if (kk === 'v' && S.movingTower) PERK.nomadDrop();
      if (kk === 'y') S.aimHeld = false;                 // 开镜：松开 Y 退镜
    });
    // 注意：必须走捕获阶段。窗口捕获先于 document，手势插件（挂在 document 上）才收不到事件
    addEventListener('mousedown', e => {
      SFX.resume();
      // T24：首次交互后懒启动菜单音乐（浏览器自动播放策略要求先有用户手势）
      if (S.mode === 'menu' && CFG.juice.bgm.enabled && CFG.juice.bgm.menuOnLoad && window.BGM && !window.BGM.playing) {
        window.BGM.start('menu');
      }
      if (S.mode !== 'playing' || S.paused) return;
      if (S.cursorMode && !IG.EMBEDDED) {
        if (e.button === 1) { toggleCursorMode(); return; }      // 中键永远是开关
        // 光标模式下点画面 = 直接回游戏；点网页控件/浏览器 UI 不动它
        if (e.button === 0 && !hitUI(e.target)) setCursorMode(false);
        return;
      }
      // 丢锁后第一次点击只做一件事：把指针抓回来。这一下不当成开火/放塔
      // P4：点面板上的卡片/节点/按钮不抢锁 —— 否则点第一下就重新锁住指针，
      // 后面的点击全落到画布上，面板等于点不动（地图尤其明显）。
      if (!IG.EMBEDDED && !S.pointerLocked) { if (!hitUI(e.target)) relockPointer(); return; }
      if (IG.EMBEDDED) S.dragLook = true;             // 内嵌：按住左键拖动 = 转视角
      if (e.button === 0) {
        S.mouse.down = true;
        if (S.wheelOpen) confirmBuild(); else shoot();
      } else if (e.button === 1) {
        toggleCursorMode();                      // 中键：呼出 / 收回光标
} else if (e.button === 2) {
        if (tryAdjustTower()) return;
        // 步枪：按住右键 = 开镜，快速单击（≤180ms）= 开/收塔轮盘
        if (S.weaponId === 'rifle') {
          S.rmbT0 = performance.now();
          S.rmbMoved = 0;
          S.aimHeld = true;
          return;
        }
        // 其他五把武器没有开镜，右键单击照旧开轮盘
        if (S.wheelOpen) { openWheel(false); return; }   // 再点一次右键 = 取消轮盘
        openWheel(true);
      }
    }, true);
    addEventListener('mouseup', e => {
      if (e.button === 2) {
        S.rmbDown = false;                        // 手势隔离：右键按住态结束
        if (S.rmbT0) {                            // 步枪的开镜按下记录
          const held = performance.now() - S.rmbT0;
          S.rmbT0 = 0;
          S.aimHeld = false;                      // 抬起即退镜
          if (held <= 180 && (S.rmbMoved || 0) < 6 && S.mode === 'playing'
            && !S.paused && S.pointerLocked && S.weaponId === 'rifle') {
            if (S.wheelOpen) openWheel(false);     // 快速单击 = 开/收塔轮盘
            else openWheel(true);
          }
        }
      }
      if (e.button === 0) { S.dragLook = false; }   // 内嵌拖动转视角结束
      if (e.button === 0) {
        const wasDown = S.mouse.down;          // 只有真正按下过才允许“松手开火”
        S.mouse.down = false;
        if (wasDown && !S.wheelOpen) releaseCharge();   // T12：蓄力武器在松手时开火
      }
      // 右键松手不再关闭轮盘（单击开轮盘，移动选塔，左键确认）
      // 关闭轮盘：左键确认 / 再次右键 / 丢锁 / 暂停
    }, true);
    // 屏蔽浏览器的默认鼠标/触摸手势（右键菜单、拖拽、滑动返回、双指缩放）
    const killDefault = e => e.preventDefault();
    addEventListener('contextmenu', killDefault);
    addEventListener('dragstart', killDefault);
    addEventListener('selectstart', killDefault);
    addEventListener('gesturestart', killDefault);
    addEventListener('gesturechange', killDefault);
    addEventListener('drop', killDefault);
    addEventListener('dragover', killDefault);
    renderer.domElement.addEventListener('dragstart', killDefault);
    renderer.domElement.addEventListener('mousedown', e => { if (e.button !== 0) e.preventDefault(); });

    // ===== 手势隔离（真正的病根）=====
    // 画面上的蓝色螺旋 + 「无效手势」不是浏览器自带功能，是「鼠标手势插件」（crxMouse 这一类）
    // 在按住右键拖动时画的，它在 document 上监听 mousedown。
    // 我们在 window 捕获阶段就把右键事件停掉，插件拿不到 mousedown 就画不出手势。
    // P4：.rm-node 是节点地图的可点节点，必须一起放行 —— 否则下面的 sealGesture
    // 会在捕获阶段把 click 掐掉，地图上点什么都点不动。
    const UI_SEL = 'button, .up-card, .rm-node, a, input, select, textarea';
    const hitUI = t => !!(t && t.closest && t.closest(UI_SEL));
    const sealGesture = e => {
      if (S.mode !== 'playing') return;          // 菜单/结算阶段不拦，否则按钮点不动
      if (hitUI(e.target)) return;
      // 只在 mouse 事件上 preventDefault：对 pointerdown 做 preventDefault 会让 Chrome
      // 直接吞掉后续的 mousedown（中键第二次按下就收不到了），所以 pointer 事件只拦传播
      if ((e.type === "mousedown" || e.type === "mouseup") && (e.button === 1 || e.button === 2)) e.preventDefault();
      // stopImmediatePropagation：stopPropagation 只挡「其他节点」，挡不住注册在同一 window
      // 节点上的插件监听器；immediate 才会连同同节点的后续监听器一起截断，手势插件拿不到右键起点
      e.stopImmediatePropagation();
    };
    ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'click', 'auxclick', 'dblclick']
      .forEach(t => addEventListener(t, sealGesture, true));
    IG.installGuard();                            // F04：插件遮罩清扫（定义在 bindInput 外，审计接口也要用）
    // 走捕获阶段：先于挂在 document 上的手势插件拿到 mousemove。游戏算完视角/选塔后，
    // 右键按住期间立刻截断，插件收不到移动轨迹 → 画不出螺旋，也不会弹「无效手势」。
    const handleLook = e => {
if (S.mode !== 'playing' || S.paused) return;
      // 右键按住期间的累计位移：区分「按住开镜」与「按住拖拽选塔」
      if (S.rmbT0) S.rmbMoved = (S.rmbMoved || 0) + Math.abs(e.movementX || 0) + Math.abs(e.movementY || 0);
      const p = S.player;
      // 轮盘打开：移动鼠标（不按任何键）即可选扇区。此时视角不转。
      if (S.wheelOpen) {
        const dx = e.movementX, dy = e.movementY;
        if (Math.abs(dx) + Math.abs(dy) > 3) {
          const a = Math.atan2(dy, dx) + Math.PI / 2;
          const idx = ((Math.round(a / (Math.PI * 2 / 3)) % 3) + 3) % 3;
          selectTower(['flame', 'mg', 'execute'][idx]);
        }
        // 轮盘期间连移动轨迹也不外泄，双保险
        if (!hitUI(e.target)) e.stopImmediatePropagation();
        return;
      }
      const canLook = S.pointerLocked || (IG.EMBEDDED && S.dragLook);
      if (!canLook) return;
      const sens = SETTINGS.sensMul() * (1 - 0.35 * (S.aim || 0));     // S1：灵敏度；开镜时线性降敏
      p.yaw -= e.movementX * 0.0022 * sens;
      p.pitch = clamp(p.pitch - e.movementY * 0.0022 * sens, -1.35, 1.35);
    };
    addEventListener('mousemove', handleLook, true);
    // 部分手势插件改听 pointermove；轮盘打开时同样截断
    addEventListener('pointermove', e => {
      if (S.wheelOpen && S.mode === 'playing' && !hitUI(e.target)) e.stopImmediatePropagation();
    }, true);
    document.addEventListener('pointerlockchange', () => {
      S.pointerLocked = document.pointerLockElement === renderer.domElement;
      if (S.pointerLocked) {
        S.cursorMode = false;                    // 锁上了 = 回到战斗模式
        S.lockPending = false;
        try { onResize(); } catch (_) {}          // 锁上后再校一次画布尺寸
        IG.verifyLockGeometry();                     // 300ms 后复核几何，不对就释放
      } else {
        S.mouse.down = false;                    // 丢锁时 mouseup 可能永远收不到，别卡住开火状态
        S.rmbDown = false;                       // 手势隔离：丢锁时清掉右键按住态，避免误截正常移动
        // 内嵌模式本来就不锁，丢锁事件只是浏览器拒绝的表现，不能因此把光标放出来
        // Esc 退出指针锁 / 意外丢锁 → 自动进暂停菜单；主动光标模式、三选一阶段不误触发
        const voluntary = S.lockVoluntary;
        S.lockVoluntary = false;
        if (!voluntary && !IG.EMBEDDED && S.mode === 'playing' && !S.paused && !S.cursorMode && S.phase === 'combat') { pauseGame(); return; }
        if (!IG.EMBEDDED && S.mode === 'playing') { S.cursorMode = true; openWheel(false); }
      }
      syncCursor();
    });
    document.addEventListener('pointerlockerror', () => setLockHint(true));
    // ===== 丢焦点必释放（T15 核心）=====
    addEventListener('blur', IG.releasePointer);
    addEventListener('pagehide', IG.releasePointer);
    addEventListener('beforeunload', IG.releasePointer);
    document.addEventListener('visibilitychange', () => { if (document.hidden) IG.releasePointer(); });
    // 看门狗：仍有指针锁定但窗口已失焦 → 强制释放（WebView2 / 内嵌面板常见）
    setInterval(() => {
      if (document.pointerLockElement && !document.hasFocus()) IG.releasePointer();
    }, 500);

    // ===== 主界面：折叠区 / 画质 / 联机 =====
    document.querySelectorAll('.menu-toggle').forEach(btn => {
      btn.addEventListener('click', () => {
        const fold = $(btn.dataset.fold);
        const open = btn.classList.toggle('open');
        if (fold) fold.classList.toggle('open', open);
      });
    });
    document.querySelectorAll('.qbtn').forEach(btn => {
      btn.addEventListener('click', () => {
        applyQuality(btn.dataset.q);
        SETTINGS.set('quality', btn.dataset.q);   // S1：菜单画质按钮同样持久化（applyQuality 内已 toast，不重复）
        syncQualityButtons();
      });
    });
    syncQualityButtons();

    // ===== 联机：创建房间 / 加入房间 / 复制房号 =====
    $('createRoomBtn').addEventListener('click', () => {
      if (S.net.busy) return;
      const name = ($('nameInput').value || 'host').trim() || 'host';
      setNetStatus('正在连接服务器并创建房间…', 'wait');
      S.net.active = true;
      S.net.role = 'host';
      if (!window.Net || !Net.create(name)) {
        setNetStatus('无法发起连接：浏览器不支持 WebSocket 或被拦截。', 'err');
        return;
      }
      S.net.busy = true;
      $('createRoomBtn').disabled = true;
    });

    $('joinBtn').addEventListener('click', () => {
      if (S.net.busy) return;
      const room = ($('roomInput').value || '').trim();
      if (!room) { setNetStatus('请先输入队友给你的房间号。', 'err'); return; }
      const name = ($('nameInput').value || 'player').trim() || 'player';
      setNetStatus('正在加入房间 ' + room + ' …', 'wait');
      S.net.active = true;
      S.net.role = 'guest';
      if (!window.Net || !Net.join(room, name)) {
        setNetStatus('无法发起连接：浏览器不支持 WebSocket 或被拦截。', 'err');
        return;
      }
      S.net.busy = true;
      $('joinBtn').disabled = true;
    });

    $('copyRoomBtn').addEventListener('click', () => {
      const code = ($('roomCodeTxt').textContent || '').trim();
      if (!code || code === '----') return;
      const done = () => { $('copyRoomBtn').textContent = '已复制'; setTimeout(() => { $('copyRoomBtn').textContent = '复制'; }, 1200); };
      try {
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(code).then(done, () => fallbackCopy(code, done));
        } else fallbackCopy(code, done);
      } catch (_) { fallbackCopy(code, done); }
    });

    $('startBtn').addEventListener('click', () => {
      enterFullscreen();                 // 点击开始就是用户手势，顺手进全屏：地址栏/浏览器手势提示都会被盖住
      startGame(1);
    });
    // P15：第 2 / 3 关入口（上一关领过结算才解锁）
    for (const n of [2, 3]) {
      const btn = $('stage' + n + 'Btn');
      if (!btn) continue;
      btn.addEventListener('click', () => {
        if (stageUnlocked(n)) startGame(n);
        else { SFX.deny(); toast('先通关第 ' + (n - 1) + ' 关才能进第 ' + n + ' 关'); }
      });
    }
    // D3：主菜单无尽入口（通关闯关一次后解锁）+ 分岔面板双按钮
    $('endlessBtn').addEventListener('click', startEndlessFromMenu);
    $('btnEndlessCash').addEventListener('click', finishStory);
    $('btnEndlessGo').addEventListener('click', startEndless);
    refreshEndlessBtn();
    refreshStageBtn();
    $('restartBtn').addEventListener('click', () => location.reload());
    // 暂停菜单：继续 / 重新开局 / 返回主界面（主界面沿用现有开始界面，暂留空）
    $('resumeBtn').addEventListener('click', resumeGame);
    $('restartGameBtn').addEventListener('click', () => {
      try { sessionStorage.setItem('tdAutoStart', '1'); } catch (_) {}
      location.reload();
    });
    $('menuBtn').addEventListener('click', () => {
      try { sessionStorage.removeItem('tdAutoStart'); } catch (_) {}
      location.reload();
    });
    // D3：无尽局主动退出（暂停菜单）——按已坚持波数结晶核后结算
    $('pauseEndlessBtn').addEventListener('click', () => {
      D.pause.classList.add('hidden');
      endGame(true);
    });
    // 三选一面板：鼠标未锁定时也能直接点卡（选武器 / 选强化）
    D.upGrid.addEventListener('click', e => {
      const card = e.target.closest ? e.target.closest('.up-card') : null;
      if (!card) return;
      const i = +card.dataset.i;
      if (S.phase === 'weapon') chooseWeapon(i);
      else if (S.phase === 'ally') SCHOOL.pick(i);
      else if (S.phase === 'upgrade') chooseUpgrade(i);
    });
    // P1：消费面板点击购买（建材不足的卡也接点击，由 buy 里 deny 提示）
    if (D.consumeGrid) D.consumeGrid.addEventListener('click', e => {
      const card = e.target.closest ? e.target.closest('.up-card') : null;
      if (!card || S.phase !== 'consume') return;
      buy(card.dataset.id || S.consumeCards[+card.dataset.i]);
    });
  }

  // ===== 玩家 =====
  function updatePlayer(dt) {
    const p = S.player;
    S.gameT = (S.gameT || 0) + dt;             // T48：战斗内累计游戏时间（连段窗口 / 命中节拍都按它算）
    if (p.down && !p.soul) {
      // 倒地：原地，视角可动
    } else {
      const fwd = V3(-Math.sin(p.yaw), 0, -Math.cos(p.yaw));
      const right = V3(Math.cos(p.yaw), 0, -Math.sin(p.yaw));
      const mv = new T.Vector3();
      if (S.keys['w']) mv.add(fwd);
      if (S.keys['s']) mv.sub(fwd);
      if (S.keys['d']) mv.add(right);
      if (S.keys['a']) mv.sub(right);
      if (mv.lengthSq() > 0) mv.normalize();
      S.moving = mv.lengthSq() > 0;
      let speed = (S.keys['shift'] ? 9.2 : 5.8) * S.mods.moveSpeed;
      if (p.soul) speed *= 1.5;
      if (p.reviving) speed *= 0.5;
      const moveBefore = p.pos.clone();
      p.pos.addScaledVector(mv, speed * dt);
      // T24：脚步声——按实际水平位移累计，落地且非灵魂态才响；跑步缩短步距
      if (CFG.juice.footstep.enabled && S.moving && p.onGround && !p.soul && !p.down) {
        const travelled = Math.hypot(p.pos.x - moveBefore.x, p.pos.z - moveBefore.z);
        const stride = CFG.juice.footstep.dist / (S.keys['shift'] ? CFG.juice.footstep.runMul : 1);
        S.stepDist += travelled;
        if (S.stepDist >= stride) { S.stepDist = 0; SFX.footstep(CFG.juice.footstep.surface, !!S.keys['shift']); }
      } else { S.stepDist = 0; }
      // T12/T48：匕首虚空突刺 —— 按 dash 配置速度推进；途中擦到的敌人逐个吃一次穿刺伤害
      if (p.dashT > 0 && p.dashDir) {
        const step = Math.min(p.dashLeft, (p.dashSpd || 20) * dt);
        p.pos.addScaledVector(p.dashDir, step);
        p.dashLeft -= step;
        p.dashT -= dt;
        if (p.dashPierce && p.dashPierce.dmg > 0) {
          const PR = p.dashPierce, rad = PR.radius || 1.3;
          if (!p.dashHitSet) p.dashHitSet = new Set();
          for (const e of S.enemies.slice()) {
            if (e.dead || p.dashHitSet.has(e)) continue;
            if (Math.hypot(e.pos.x - p.pos.x, e.pos.z - p.pos.z) > rad) continue;
            p.dashHitSet.add(e);                        // 同一次突刺每个敌人只穿一次
            const w = CFG.weapon;
            const mul = ((w.armorMul && e.armor > 0) ? w.armorMul : 1) * S.mods.weaponDamage;
            damageEnemy(e, PR.dmg * mul, 'weapon', { melee: true });
            FX.sparkDir(V3(e.pos.x, e.pos.y + 1.0, e.pos.z), w.color || 0xc9a0ff, 6, p.dashDir.clone());
            if (!S.meleeLog) S.meleeLog = [];
            S.meleeLog.push({ w: w.id, idx: p.comboIdx, name: '穿刺', kind: 'thrust', type: 'pierce', dmg: PR.dmg, big: false,
              targets: 1, hit: true, t: Math.round(performance.now()) });
            if (S.meleeLog.length > 80) S.meleeLog.shift();
          }
        }
        if (p.dashLeft <= 0 || p.dashT <= 0) { p.dashT = 0; p.dashLeft = 0; p.dashPierce = null; p.dashHitSet = null; }
      }
      p.vy -= 20 * dt;
      p.pos.y += p.vy * dt;
      // 古堡台座/石阶：脚下的站立面由 Castle.groundY 给出（0 表示平地），有台面就踩上去
      const floorY = 1.7 + ((window.Castle && Castle.groundY) ? Castle.groundY(p.pos.x, p.pos.z) : 0);
      if (p.pos.y <= floorY) { p.pos.y = floorY; p.vy = 0; p.onGround = true; }
      const r = Math.hypot(p.pos.x, p.pos.z);
      if (r > CFG.mapRadius - 1.5) {
        p.pos.x *= (CFG.mapRadius - 1.5) / r;
        p.pos.z *= (CFG.mapRadius - 1.5) / r;
      }
    }
    camera.position.copy(p.pos);
    camera.rotation.set(p.pitch, p.yaw, 0, 'YXZ');
    // T12/T19：命中/击杀的屏幕震动（打中东西必须有画面回应）
    if (S.viewShake > 0) {
      camera.rotation.x += rand(-1, 1) * 0.012 * S.viewShake;
      camera.rotation.z += rand(-1, 1) * 0.018 * S.viewShake;
      S.viewShake = Math.max(0, S.viewShake - dt * CFG.juice.shake.decay);
    }
    // 视野晃动：灵魂态（穿模）时幅度降到 50%
    const swayAmp = (p.soul ? 0.5 : 1) * (S.moving ? 1 : 0.25);
    S.swayAmp = swayAmp;
    if (S.moving) camera.rotation.z += Math.sin(performance.now() * 0.006) * 0.006 * swayAmp;
    camera.rotation.z += S.swingRoll || 0;   // T20：挥砍时镜头随刀侧倾
    JFX.updateCameraPunch(dt);                 // T19：FOV 冲击 + 镜头下沉回弹

    // 开镜：只有突击步枪有，按住右键（Y 是备选键）
    const aimWant = (S.aimHeld && S.weaponId === 'rifle' && !S.wheelOpen
      && S.mode === 'playing' && !S.paused && !S.down
      && S.phase !== 'upgrade' && S.phase !== 'shop' && S.phase !== 'event'
      && S.phase !== 'consume' && S.phase !== 'runmap') ? 1 : 0;
    S.aim += (aimWant - S.aim) * Math.min(1, dt * 14);
    if (S.aim < 0.002) S.aim = 0;
    const fovBase = (window.SETTINGS && SETTINGS.get) ? SETTINGS.get('fov') : 75;
    const fovAim = fovBase - CFG.aimZoomDeg * S.aim - (S.fovPunch || 0);
    if (Math.abs(camera.fov - fovAim) > 0.01) {
      camera.fov = fovAim;
      camera.updateProjectionMatrix();
    }

    // 武器后坐力动画（T16B：曲线驱动；T19：位移/旋转倍率放大，冲得更狠）
    // T22：待机呼吸 / 换弹 / 空仓 / 受击四套偏移都在下面合成，互不覆盖
    WANIM.updateIdleAnim(dt);
    WANIM.updateReload(dt);
    if (weaponModel && weaponModel.userData.animReloadStop) {   // P1：换弹结束/被打断 → 骨架动画回 Idle
      if (p.reloading > 0) S._rlAnimOn = true;
      else if (S._rlAnimOn) { S._rlAnimOn = false; try { weaponModel.userData.animReloadStop(); } catch (e) {} }
    }
    WANIM.updateInspect(dt);                    // T24：检视动作（换弹期间保持冻结位姿，交给打断逻辑处理）
    WANIM.updateKick(dt);                       // 顿帧期间也更新，避免曲线停在峰值
    WANIM.updateSwing(dt);                      // T20：近战挥砍（远程武器 swingT 恒为 1，偏移为 0）
    WANIM.updateSlash(dt);                      // T20：刀光衰减
    if (weaponModel && weaponModel.userData.animTick) weaponModel.userData.animTick(dt);   // P1：整枪 glb 骨架动画（Idle 呼吸 / Shot 后坐）
    const bp = weaponModel.userData.basePos, br = weaponModel.userData.baseRot;
    const so = p.swingOff, ro = p.reloadOff, io = p.idleOff, dw = p.drawOff, ins = p.inspectOff;   // T23：叠加蓄力姿态；T24：检视
    weaponModel.position.set(
      bp[0] + io.x + ro.x + dw.x + ins.x + Math.sin(performance.now() * 0.003) * p.weaponKick * 0.05 + so.x,
      bp[1] + io.y + ro.y + dw.y + ins.y + so.y,
      bp[2] + io.z + ro.z + dw.z + ins.z + p.weaponKick * CFG.juice.kick.pos + so.z
    );
    weaponModel.rotation.set(
      br[0] + io.rx + ro.rx + dw.rx + ins.rx - p.weaponKick * CFG.juice.kick.rot + so.rx,
      br[1] + io.ry + ro.ry + dw.ry + ins.ry + so.ry,
br[2] + io.rz + ro.rz + dw.rz + ins.rz + so.rz
    );
    // 开镜：枪身向画面中线收、略微下压后撤，做出「抬枪贴腮」的过渡
    if (weaponModel && S.aim > 0.001) {
      weaponModel.position.x *= (1 - 0.70 * S.aim);
      weaponModel.position.y -= 0.05 * S.aim;
      weaponModel.position.z += 0.12 * S.aim;
    }
    // T16：长剑挥砍（非链锯 rev）在刀锋扫出段逐帧留下刀尖光点拖影；必须在位姿算完后取世界坐标
    if (CFG.weapon.id === 'longsword' && p.swingT < 1 && p.swingKind !== 'rev'
        && p.swingT * (p.swingDur || 0.2) >= (p.swingDur || 0.2) * 0.24) AFX.trailEmit(dt);

    // 计时器
    p.fireCd = Math.max(0, p.fireCd - dt);
    updateMeleeQueue(dt);                      // T48：近战命中节拍到点结算 + 连段窗口超时回退
    p.buildCd = Math.max(0, p.buildCd - dt);
    // C1：塔链增益计时衰减，到点清层（层数封顶在 feedWeaponFromTower 里保证）
    if (S.towerFeed.t > 0) {
      S.towerFeed.t = Math.max(0, S.towerFeed.t - dt);
      if (S.towerFeed.t <= 0) S.towerFeed.stack = 0;
    }
    // T13：缴械倒计时；护符墙（wall 塔）4m 内立即净化
    if (S.disarmT > 0) {
      S.disarmT -= dt;
      for (const tw of S.towers) {
        if (tw.dead || tw.type !== 'wall') continue;
        if (tw.pos.distanceTo(p.pos) < 4) {
          S.disarmT = 0;
          toast('护符墙净化了缴械');
          floatText(p.pos, '净化', 0x6ff0d0);
          break;
        }
      }
      if (S.disarmT <= 0) { S.disarmT = 0; D.crosshair.style.borderColor = ''; }
    }
    // T22：换弹计时/补弹/分段音效统一由 WANIM.updateReload 处理（这里不再重复递减）
    if (S.mouse.down && !S.wheelOpen && S.phase === 'combat' && !p.down && !p.soul) shoot();
    updateCharge(dt);
    WANIM.updateDraw(dt);                        // T23：拉弓/聚能姿态 + 分段蓄力音

    // 灵魂态
    if (p.soul) {
      p.soulTimer -= dt;
      if (p.soulTimer <= 0) { damageCore(CFG.coreHp * 0.15); p.soulTimer = 30; toast('灵魂态超时，核心受损！'); }
    }
    // 受伤红边衰减
    const vg = parseFloat(D.damageVignette.dataset.v || '0');
    if (vg > 0) {
      const nv = Math.max(0, vg - dt * 2);
      D.damageVignette.dataset.v = nv;
      D.damageVignette.style.boxShadow = `inset 0 0 ${120 * nv}px rgba(255,0,0,${0.5 * nv})`;
    }
  }

  function muzzleWorld() {
    // T14：枪口位置随武器走（每把武器建模时写进 userData.muzzle）
    const mz = weaponModel.userData.muzzle || { x: 0, y: 0, z: -1.33 };
    return weaponModel.localToWorld(V3(mz.x, mz.y, mz.z));
  }

  // 通用命中射线（T13：掩体也会挡子弹）
  function castHit(spread, range) {
    raycaster.setFromCamera(V3(rand(-spread, spread), rand(-spread, spread)), camera);
    const hits = raycaster.intersectObjects(proxyGroup.children, false);
    for (const h of hits) {
      const cv = h.object.userData.cover;
      if (cv && !cv.dead) return { enemy: null, point: h.point, cover: cv };
      const e = h.object.userData.enemy;
      if (e && !e.dead) return { enemy: e, point: h.point };
    }
    return { enemy: null, point: raycaster.ray.at(range, new T.Vector3()) };
  }

  // 命中代理同步：BOSS 用一组球拼出人体轮廓并跟随朝向。
  // 单个 0.85×scale 的球只能罩住腰腹，打头、手臂、腿都会穿模打不中。
  function syncProxies(e) {
    const cfg = e.cfg;
    e.proxy.position.copy(e.pos);
    if (!cfg.flying) e.proxy.position.y += 0.9 * cfg.scale;
    // P16 钻地虫潜行：代理球沉到地下 40 米 —— 射线判不中，也够不到塔的射程圈
    if (e.burrowed) e.proxy.position.y -= 40;
    if (!e.extraProxies) return;
    const ca = Math.cos(e.yaw || 0), sa = Math.sin(e.yaw || 0);
    for (let i = 0; i < e.extraProxies.length; i++) {
      const sp = e.extraProxies[i], o = sp.userData.off;
      sp.position.set(
        e.pos.x + o[0] * ca + o[2] * sa,
        e.pos.y + o[1],
        e.pos.z - o[0] * sa + o[2] * ca
      );
    }
  }

  function dropProxies(e) {
    if (!e) return;
    proxyGroup.remove(e.proxy);
    if (e.extraProxies) for (let i = 0; i < e.extraProxies.length; i++) proxyGroup.remove(e.extraProxies[i]);
  }

  // ===== T16B/T19 打击反馈（实现在 js/impactfx.js）=====
  const JFX = window.createImpactFx({ S, CFG, D, getCamera: () => camera });


  // J2：后坐力曲线 —— 前 22% 冲到峰值，保持到 42%，之后 ease-out 回弹并过冲
  // ===== 武器动作系统（实现在 js/weaponanim.js）=====
  const WANIM = window.createWeaponAnim({
    S, CFG, T, V3, SFX, D, setText,
    getWeaponModel: () => weaponModel, getCamera: () => camera
  });

  // J3：开火帧四通道同帧触发（武器位移 / 枪口几何 / 光源 / 音效）
  function fireFeedback(opts) {
    const o = opts || {};
    const M = CFG.juice.muzzle;
    WANIM.startKick(o.kick == null ? 1 : o.kick);
    // P1 方案一：整枪 glb 自带的开火动作（AK_Shot）；程序化步枪没有这个钩子
    if (weaponModel && weaponModel.userData.animShot) { try { weaponModel.userData.animShot(); } catch (e) {} }
    // T26：枪口不再直接冒光 —— show/pulse 两个开关默认关闭（改 CFG.juice.muzzle 可单独恢复）
    if (muzzleFlash && M.show !== false) { muzzleFlash.visible = true; S.fx.flashT = M.flashT; }
    if (weaponLight && M.pulse !== false) { weaponLight.intensity = M.lightPeak; S.fx.lightT = M.lightT; }
    if (typeof SFX !== 'undefined') SFX.shoot(CFG.weapon.id);   // T23：音色按武器分派
    // T23：连射武器独有的抛壳节奏（近战/弓/杖都没有，不共用同一套开火反馈）
    if (CFG.weapon.id === 'rifle') {
      const E = CFG.juice.eject;
      const right = V3(1, 0, 0).applyQuaternion(camera.quaternion);
      const at = muzzleWorld().addScaledVector(right, 0.10);   // T26：起点右移，弹壳不再横穿准星
      for (let i = 0; i < E.count; i++) FX.shell(at.clone().addScaledVector(right, 0.04 + i * 0.03), right, E.color);
    }
    S.shotCount++;
    S.feedback.fire++; S.feedback.lastAt = performance.now();
  }

  // 同帧计时器（替代 setTimeout：多通道不会错开 1-2 帧）
  function updateFireFx(dt) {
    const f = S.fx;
    if (f.flashT > 0) { f.flashT -= dt; if (f.flashT <= 0 && muzzleFlash) muzzleFlash.visible = false; }
    if (f.lightT > 0) { f.lightT -= dt; if (f.lightT <= 0 && weaponLight) weaponLight.intensity = 2.35; }
    if (f.hitmarkT > 0) { f.hitmarkT -= dt; if (f.hitmarkT <= 0) D.hitmark.style.opacity = '0'; }
    if (f.chT > 0) { f.chT -= dt; if (f.chT <= 0) D.crosshair.style.transform = ''; }
  }

  function pulseHitmark(hold) {
    D.hitmark.style.opacity = '1';
    S.fx.hitmarkT = hold || 0.26;
  }

  // J5：敌人受击三层。材质是共享的（vmat），必须懒克隆，否则全场一起闪
  function enemyMats(e) {
    if (e.mats) return e.mats;
    e.mats = [];
    e.mesh.traverse(o => {
      if (!o.isMesh || !o.material) return;
      o.material = o.material.clone();
      o.material.userData = o.material.userData || {};
      e.mats.push(o.material);
    });
    return e.mats;
  }

  // 命中调用点：顿帧 / 屏幕震动 / 闪白 / 击退 / 形变 / 火星 / 飘字 / 音 / 准心，一次齐活
  function onWeaponHit(e, dmg, opts) {
    const o = opts || {};
    const J = CFG.juice, H = J.hit3;
    const heavy = !!o.heavy || dmg >= J.dmg.bigAt;      // T19：大伤害自动升格为重击
    const dir = new T.Vector3().subVectors(e.pos, camera.position); dir.y = 0;
    if (dir.lengthSq() < 0.0001) dir.set(0, 0, 1); else dir.normalize();
    // 队友开火：只让敌人"被打中"（闪白/击退/火星），玩家的镜头、准心、耳朵一概不参与
    if (o.ally) {
      for (const m of enemyMats(e)) {
        if (!m.emissive) continue;
        m.emissive.setHex(0xffffff); m.emissiveIntensity = 1.0;
      }
      e.whiteT = H.white; e.knockT = H.knock; e.squashT = H.squash;
      e.hitDir = (e.hitDir || V3()).copy(dir);
      FX.sparkDir(V3(e.pos.x, e.pos.y + 1.0, e.pos.z), 0x9be8ff, 3, dir.clone().negate());
      return;
    }
    // T20：近战/高速近战的分级：一刀必须"顿"得更实，链锯每 111ms 一发则必须收
    const FM = J.fastMelee || { hitStop: 0.016, shakeMul: 0.40, knockMul: 1.15 };
    const fast = CFG.weapon.id === 'chainsaw';
    const melee = !!o.melee || CFG.weapon.kind === 'melee';
    // T23：每把武器的命中权重不同 —— 弓闷、杖嗡、剑沉、匕首脆、链锯碎、枪干脆
    const PW = (J.perWeapon || {})[CFG.weapon.id] || {};
    const stopMul = PW.stop || 1, shMul = PW.shake || 1, knMul = PW.knock || 1;
    JFX.hitStop((fast ? FM.hitStop : (heavy ? J.hitStop.heavy : (melee ? J.hitStop.hit * 1.15 : J.hitStop.hit))) * stopMul);
    // T19：打中必须有震动，这是"打到东西"的第一证据；自动武器每发都震会晃眼，按 autoMul 收一点
    const auto = CFG.weapon.kind === 'auto';
    JFX.shakeAt((heavy ? J.shake.heavy
      : auto ? J.shake.hit * J.shake.autoMul
      : fast ? J.shake.hit * FM.shakeMul
      : melee ? J.shake.hit * 1.15
      : J.shake.hit) * shMul);
    for (const m of enemyMats(e)) {
      if (!m.emissive) continue;
      m.emissive.setHex(0xffffff); m.emissiveIntensity = 1.2;   // 1.6 会在 bloom 下糊成白块
    }
    e.whiteT = H.white;
    e.hitDir = (e.hitDir || V3()).copy(dir);
    e.knockT = H.knock;                                 // T19：击退距离 0.34m，目标要"被打得往后一顿"
    // T20：近战把敌人推得更远（重量感来自"打飞"，枪械不需要）
    e.knockMul = (fast ? FM.knockMul : (melee ? (J.meleeKnockMul || 1.9) : 1)) * knMul;
    e.squashT = H.squash;
    // J6：每 3 发喷一次全额火星，其余只喷 5 个
    const n = (S.shotCount % 3 === 0) ? 14 : 5;
    FX.sparkDir(V3(e.pos.x, e.pos.y + 1.0, e.pos.z), PW.spark || o.color || 0xffe0a0, n, dir.clone().negate());
    floatDamage(e.pos, Math.round(dmg), heavy);
    // T19：连击升调 —— 700ms 内继续命中就升半音，连打的手感从"重复"变成"爬升"
    const now = performance.now();
    S.hitStreak = (now - (S.hitAt || 0) < 700) ? Math.min(9, (S.hitStreak || 0) + 1) : 1;
    S.hitAt = now;
    SFX.hit(S.hitStreak, PW.shot);   // T23：命中音色跟着武器走
    pulseHitmark(0.26);
    S.fx.chT = 0.10; D.crosshair.style.transform = 'scale(1.13)';   // T19：准心收束一下
    S.feedback.hit++; S.feedback.lastAt = performance.now();
  }

  // 每帧维护受击三层（击退只改视觉，不动 e.pos，否则 AI 会把敌人推着走）
  function updateEnemyHitVisual(e, dt) {
    if (e.whiteT > 0) {
      e.whiteT -= dt;
      if (e.whiteT <= 0 && e.mats) for (const m of e.mats) if (m.emissive) m.emissive.setHex(0x000000);
    }
    if (e.knockT > 0) {
      e.knockT = Math.max(0, e.knockT - dt);
      const k = e.knockT / JFX.hit3.knock;
      e.mesh.position.addScaledVector(e.hitDir, JFX.knockDist() * (e.knockMul || 1) * k * k);
    }
    if (e.squashT > 0) {
      e.squashT = Math.max(0, e.squashT - dt);
      const u = 1 - e.squashT / JFX.hit3.squash;
      const s = Math.sin(u * Math.PI);
      // P2 修正：root 自带 cfg.scale，形变必须乘在基准上；原来写死 1 会让被击中的怪突然变大
      const k = e.cfg ? e.cfg.scale : 1;
      e.mesh.scale.set(k * (1 + s * 0.10), k * (1 + s * 0.10), k * (1 + s * 0.16));   // T19：形变加深
    } else if (e.mesh.scale.x !== (e.cfg ? e.cfg.scale : 1)) {
      e.mesh.scale.setScalar(e.cfg ? e.cfg.scale : 1);
    }
  }

  // J6：伤害数字同屏 ≤8，同值窗口内合并成「12×3」；T19：大伤害走金色放大 + 弹出动画
  function floatDamage(pos, val, big) {
    const now = performance.now();
    const last = S.dmgMerge;
    const win = CFG.juice.dmg.mergeMs;
    if (last && last.el && last.el.parentNode && now - last.at < win && last.val === val) {
      last.n++; last.at = now;
      last.el.textContent = val + '×' + last.n;
      last.el.classList.remove('grow'); void last.el.offsetWidth; last.el.classList.add('grow');
      return;
    }
    const el = floatText(pos, String(val), (big ? 0xffd166 : 0xffe9a8), true);
    if (big) el.classList.add('big');
    S.dmgMerge = { el, val, n: 1, at: now };
  }

  // 近战/蓄力的补强反馈：命中音已由 onWeaponHit 统一播放，这里不再叠一次
  function hitFeedback() {
    pulseHitmark(0.26);                   // T16B：同帧计时器，不再用 setTimeout
    JFX.shakeAt(CFG.juice.shake.hit);         // T19：近战/蓄力命中同样给震动
  }

  // T12：按武器类型分派
  function shoot() {
    const w = CFG.weapon, p = S.player;
    if (p.down || p.soul) return;
    WANIM.cancelInspect();                     // T24：开火打断检视
    if (S.disarmT > 0) { floatText(p.pos, '缴械中', 0xbbbbbb); SFX.deny(); return; }   // T13
    if (w.kind === 'melee') return meleeAttack(w);
    if (w.kind === 'charged') return;      // 蓄力武器由松手触发 releaseCharge
    fireAuto(w);
  }

  // T48：近战连段表（没配 comboSeq 的武器按旧 combo 字段退化，保证兼容）
  function meleeSeq(w) {
    if (w && Array.isArray(w.comboSeq) && w.comboSeq.length) return w.comboSeq;
    const n = Array.isArray(w.combo) ? w.combo.length : (w.combo || 2);
    const out = [];
    for (let i = 0; i < n; i++) {
      out.push({
        name: '第' + (i + 1) + '段',
        kind: w.id === 'chainsaw' ? 'rev' : w.id === 'dagger' ? 'stab' : (i === 0 ? 'down' : i === 1 ? 'up' : 'wide'),
        dmg: Array.isArray(w.combo) ? w.combo[i] : w.damage,
        hitAt: 0.40, splash: w.id === 'longsword' ? 0.72 : 0
      });
    }
    return out;
  }

  // T48：近战起手 —— 按 comboSeq 取本段（名称/动作/伤害/节拍），命中判定排进 meleeQueue，到挥砍命中帧才结算
  function meleeAttack(w) {
    const p = S.player;
    if (S.disarmT > 0) { floatText(p.pos, '缴械中', 0xbbbbbb); SFX.deny(); return; }   // T13
    if (p.fireCd > 0) return;
    const seq = meleeSeq(w);
    const nowT = S.gameT || 0;                 // 连段窗口按游戏时间算（暂停 / 顿帧 / 掉帧不误伤）
    // 连段窗口：隔太久没接上（或换了武器）就从第一段重新起手
    if (p.comboIdx < 0 || p.comboWeapon !== w.id || nowT - (p.comboAt || 0) > (w.comboWindow || 1.1)) p.comboIdx = -1;
    p.comboIdx = (p.comboIdx + 1) % seq.length;
    p.comboAt = nowT; p.comboWeapon = w.id;
    const st = seq[p.comboIdx];
    const isLast = p.comboIdx === seq.length - 1;
    p.fireCd = (1 / (w.rof * S.mods.weaponRof * towerFeedRof())) * (st.cdMul || 1);   // C1：塔链攻速增益；终结段可按 cdMul 放慢
    // T20：位移交给挥砍曲线，枪式后坐只留一点点（否则刀会"往回缩"，像后坐不像挥砍）
    fireFeedback({ kick: w.id === 'chainsaw' ? 0.22 : 0.30 });
    S.shots++;
    WANIM.startSwing(st.kind);
    const dur = WANIM.swingCfg(st.kind).dur;
    // 多段节拍：beats 有就按 beats 排（回旋斩 2 拍 / 撕裂 3 拍）；没有就按 hitAt 单拍
    const beats = (Array.isArray(st.beats) && st.beats.length) ? st.beats : [{ at: st.hitAt != null ? st.hitAt : 0.40, dmg: st.dmg }];
    if (!p.meleeQueue) p.meleeQueue = [];
    for (const bt of beats) p.meleeQueue.push({ t: dur * bt.at, w, st, beat: bt, idx: p.comboIdx, isLast });
    // 匕首虚空突刺：按下即冲刺（手感不延迟），途中擦到的敌人逐个吃穿刺伤害
    if (st.dash || (isLast && w.dash && !Array.isArray(w.comboSeq))) {
      const dcfg = (st.dash && typeof st.dash === 'object') ? st.dash : (w.dash || { dist: 4, t: 0.15 });
      p.dashT = dcfg.t; p.dashDir = V3(-Math.sin(p.yaw), 0, -Math.cos(p.yaw)); p.dashLeft = dcfg.dist;
      p.dashSpd = dcfg.dist / Math.max(0.02, dcfg.t);
      p.dashHitSet = new Set();
      p.dashPierce = (st.pierce && st.pierce.dmg > 0) ? st.pierce : null;
      FX.ring(p.pos.clone().setY(0.2), 1.2, w.color, 0.25);
    }
    S.lastMelee = { weapon: w.id, idx: p.comboIdx, n: seq.length, name: st.name || '', kind: st.kind, beats: beats.length, t: Math.round(performance.now()), at: +nowT.toFixed(3) };
  }

  // T48：推进近战命中队列（在挥砍命中帧结算）+ 连段窗口超时把 HUD 回退到 0 段
  function updateMeleeQueue(dt) {
    const p = S.player;
    const q = p.meleeQueue;
    if (q && q.length) {
      for (let i = 0; i < q.length;) {
        q[i].t -= dt;
        if (q[i].t <= 0) { const it = q.splice(i, 1)[0]; meleeResolve(it); }
        else i++;
      }
    }
    if (p.comboIdx >= 0) {
      const w = CFG.weapon;
      if (p.comboWeapon !== w.id || (((S.gameT || 0) - (p.comboAt || 0) > (w.comboWindow || 1.1)) && !(q && q.length))) p.comboIdx = -1;
    }
  }

  // T48：近战一拍的实际判定（在挥砍命中帧执行）。
  // beat.type: hit=单体主目标全额 + 扇形溅射（长剑前三段）/ fan=前方大扇全员全额（回旋斩第一拍）/ nova=全向新星（第二拍）
  function meleeResolve(it) {
    const p = S.player;
    const w = it.w, st = it.st, beat = it.beat || {};
    if (p.down || p.soul) return;
    if (CFG.weapon.id !== w.id) return;                  // 已切武器：这一刀作废
    const CONE = CFG.juice.cone || { halfDeg: 58, splashMul: 0.72 };
    const dmg = beat.dmg != null ? beat.dmg : (st.dmg != null ? st.dmg : w.damage);
    const color = w.color || 0xffe08a;
    const fwd = V3(-Math.sin(p.yaw), 0, -Math.cos(p.yaw));
    const type = beat.type || st.type || 'hit';
    const range = beat.range || st.range || ((it.isLast && w.comboRange && type === 'hit') ? w.comboRange : w.range);
    const WDMG = S.mods.weaponDamage;
    const mulOf = (e) => ((w.armorMul && e.armor > 0) ? w.armorMul : 1) * WDMG;   // 链锯对护甲 ×1.8
    const opts = { melee: true };
    if (beat.big) opts.heavy = true;
    const cosA = (e, halfDeg, rmax) => {
      const dx = e.pos.x - p.pos.x, dz = e.pos.z - p.pos.z, d = Math.hypot(dx, dz);
      if (d > rmax) return -2;
      return (dx * fwd.x + dz * fwd.z) / (d || 1) - Math.cos(halfDeg * Math.PI / 180);
    };
    let hitAny = false, hitPoint = null, struck = 0;
    const hitOne = (e, amt, isPrimary) => {
      struck++;
      damageEnemy(e, amt * mulOf(e), 'weapon', opts);
      hitAny = true;
      if (isPrimary || !hitPoint) hitPoint = e.pos.clone();
    };

    if (type === 'fan' || type === 'nova') {
      // 范围拍：扇形 / 全向，每个敌人吃全额（不打折），不走射线
      const half = beat.halfDeg != null ? beat.halfDeg : (st.halfDeg != null ? st.halfDeg : 100);
      const rad = type === 'nova' ? (beat.radius || st.radius || 3) : range;
      let first = null;
      for (const e of S.enemies.slice()) {
        if (e.dead) continue;
        const ok = type === 'nova'
          ? Math.hypot(e.pos.x - p.pos.x, e.pos.z - p.pos.z) <= rad + 0.4
          : cosA(e, half, rad + 0.8) >= 0;
        if (!ok) continue;
        if (!first) first = e;
        hitOne(e, dmg);
      }
      hitPoint = first ? first.pos.clone() : V3(p.pos.x + fwd.x * 1.6, p.pos.y - 0.9, p.pos.z + fwd.z * 1.6);
      if (type === 'nova') {
        FX.ring(p.pos.clone().setY(0.2), rad, color, 0.34);
        FX.ring(p.pos.clone().setY(0.15), rad * 0.6, 0xffffff, 0.22);
      } else {
        FX.ring(hitPoint.clone(), 1.6, color, 0.26);
      }
    } else {
      // 单体拍：射线优先（掩体会挡），没打到敌人就用扇形兜底
      const cosHalf = Math.cos(CONE.halfDeg * Math.PI / 180);
      const h = castHit(0, range);
      let target = (h.enemy && h.point.distanceTo(camera.position) <= range + 0.4) ? h.enemy : null;
      if (!target && !h.cover) {
        let best = null, bd = 1e9;
        for (const e of S.enemies) {
          if (e.dead) continue;
          const dx = e.pos.x - p.pos.x, dz = e.pos.z - p.pos.z, d = Math.hypot(dx, dz);
          if (d > range + 0.8) continue;
          if ((dx * fwd.x + dz * fwd.z) / (d || 1) < cosHalf) continue;
          if (d < bd) { bd = d; best = e; }
        }
        target = best;
      }
      hitPoint = h.point;
      if (h.cover) {
        damageCover(h.cover, dmg * WDMG);      // T13：打碎掩体
        hitAny = true;                          // 砍到箱子也算打中，必须有反馈
      } else if (target) {
        hitOne(target, dmg, true);
        // 扇形溅射：长剑式"一刀扫一片"（splash=0 表示不做，如匕首直刺/链锯）
        const splash = st.splash != null ? st.splash : (beat.splash != null ? beat.splash : (w.id === 'longsword' ? CONE.splashMul : 0));
        if (splash > 0) {
          for (const e of S.enemies.slice()) {
            if (e === target || e.dead) continue;
            if (cosA(e, CONE.halfDeg, range + 0.8) < 0) continue;
            hitOne(e, dmg * splash);
            FX.sparkDir(V3(e.pos.x, e.pos.y + 1.0, e.pos.z), color, 4, fwd.clone());
          }
        }
        // 旧字段兼容（没配 comboSeq 的武器）：终结段以目标为心的 comboRange 范围斩
        if (it.isLast && w.comboRange && !Array.isArray(w.comboSeq)) {
          FX.ring(target.pos.clone(), w.comboRange, color, 0.3);
          for (const e of S.enemies) {
            if (e === target || e.dead) continue;
            if (e.pos.distanceTo(target.pos) <= w.comboRange) hitOne(e, dmg * 0.6);
          }
        }
      }
    }
    if (struck > 0) S.hits++;
    // T48：命中日志（每拍一条，验收/调试用）
    if (!S.meleeLog) S.meleeLog = [];
    S.meleeLog.push({ w: w.id, idx: it.idx, name: st.name || '', kind: st.kind, type, dmg, big: !!beat.big,
      targets: struck, hit: hitAny, t: Math.round(performance.now()) });
    if (S.meleeLog.length > 80) S.meleeLog.shift();
    // T20：删掉"枪口→命中点"的激光（那是远程武器的语言），改成沿刃口扫出的火星
    if (hitAny) {
      const rk = beat.big ? 1.8 : (type === 'nova' ? 1.5 : 0.9);
      FX.ring(hitPoint.clone(), rk, color, beat.big ? 0.30 : 0.22);
      const side = V3(-fwd.z, 0, fwd.x);                    // 横扫方向：与朝向垂直
      FX.sparkDir(V3(hitPoint.x, hitPoint.y + 1.0, hitPoint.z), color,
        w.id === 'chainsaw' ? 6 : (beat.big ? 16 : 10), side);
      hitFeedback();
      if (beat.big) JFX.shakeAt((CFG.juice.shake.heavy || 1) * 1.15);   // 终结拍再补一次重震
      // 连段提示：准星脉冲（走同帧计时器，不用 setTimeout）
      D.crosshair.style.transform = 'scale(' + (beat.big ? 1.45 : 1.35) + ')';
      S.fx.chT = 0.11;
    }
  }

  // 蓄力：按住累积，松手释放
  function updateCharge(dt) {
    const w = CFG.weapon, p = S.player;
    if (w.kind !== 'charged') return;
    if (!S.mouse.down || p.down || p.soul || S.phase !== 'combat') return;
    if (S.disarmT > 0) return;                       // T13：缴械时不蓄力
    p.charging = Math.min(w.charge, (p.charging || 0) + dt);
    const full = p.charging >= w.charge - 0.01;
    const col = full ? '#' + w.color.toString(16).padStart(6, '0') : '#ffffff';
    if (D.crosshair.style.borderColor !== col) D.crosshair.style.borderColor = col;
    const q = p.charging / w.charge;
    D.crosshair.style.transform = full ? 'scale(1.55)' : 'scale(' + (1 + q * 0.45).toFixed(2) + ')';
    // T23：准心外圈随蓄力收紧发亮，满蓄再跳一档（不用改 HTML，纯 inline 样式）
    D.crosshair.style.boxShadow = full
      ? '0 0 22px 7px ' + col + 'aa, inset 0 0 12px ' + col + '77'
      : '0 0 ' + (4 + 12 * q).toFixed(1) + 'px ' + (1 + 2 * q).toFixed(1) + 'px ' + col + '55';
    // T16：法杖蓄力时粒子从四周螺旋收拢进杖头能量球（纯视觉，伤害判定不变）
    if (w.id === 'staff' && q > 0.02) AFX.chargeEmit(dt, q);
  }

  function releaseCharge() {
    const w = CFG.weapon, p = S.player;
    if (w.kind !== 'charged') return;
    if (S.mode !== 'playing') { p.charging = 0; return; }
    const c = p.charging || 0;
    AFX.clearCharge();                         // T16：松手即收束残粒，不遗留到下一发
    // T23：松手瞬间记下弦/球拉到哪儿，WANIM.updateDraw 会让它猛地弹回原位
    S.releaseFrom = Math.min(1, c / (w.charge || 1));
    S.releaseT = CFG.anim.draw.release.dur;
    S.drawStep = -1; S.drawFull = false;      // 下一次蓄力重新触发分段音
    p.charging = 0;
    D.crosshair.style.borderColor = '';
    D.crosshair.style.transform = '';
    D.crosshair.style.boxShadow = '';
    if (p.down || p.soul) return;
    if (S.disarmT > 0) { floatText(p.pos, '缴械中', 0xbbbbbb); SFX.deny(); return; }   // T13
    if (p.fireCd > 0) return;
    // 点一下也要打出去（否则玩家会以为卡了）：最低按 0.1 秒蓄力算
    const eff = Math.max(c, 0.1);
    p.fireCd = 1 / (w.rof * S.mods.weaponRof * towerFeedRof());   // C1：塔链攻速增益
    const full = c >= w.charge - 0.02;
    const mul = full ? w.chargeMul : 0.6 + 0.4 * (eff / w.charge);
    fireFeedback({ kick: full ? 1.35 : 1.0 });   // T16B：蓄满后坐更重
    // T23：蓄力武器射完各自补弹 —— 弓搭下一支箭、杖回流法力
    if (SFX.reloadFor) SFX.reloadFor(w.id, 'topup');
    S.shots++;
    // T23：满蓄释放音分家 —— 法杖爆裂，短弓靠放弦声本身（满蓄提示已在蓄满那一刻响过）
    if (full) {
      if (w.id === 'staff') SFX.boom();
      FX.ring(camera.position.clone().add(camera.getWorldDirection(new T.Vector3()).multiplyScalar(3)), 1.2, w.color, 0.35);
    }
    const h = castHit((w.spread || 0.004) * (1 - 0.55 * S.aim), w.range);
    // T23：短弓射的是箭，不是激光；法杖保留聚能光束
    if (w.id === 'shortbow') {
      const A = CFG.juice.arrow;
      FX.arrow(muzzleWorld(), h.point, A.color, A.life);
    } else FX.beam(muzzleWorld(), h.point, w.color);
    if (h.cover) {
      damageCover(h.cover, w.damage * mul * S.mods.weaponDamage);   // T13
    } else if (h.enemy && h.point.distanceTo(camera.position) <= w.range) {
      S.hits++;
      damageEnemy(h.enemy, w.damage * mul * S.mods.weaponDamage, 'weapon');
      if (w.element) { h.enemy.burn = 4 * mul; h.enemy.burnT = 3; }
      hitFeedback();
    }
  }

  // 连射武器（突击步枪）
  function fireAuto(w) {
    const p = S.player;
    if (S.disarmT > 0) { floatText(p.pos, '缴械中', 0xbbbbbb); return; }   // T13
    if (p.fireCd > 0 || p.reloading > 0 || p.ammo <= 0) {
      if (p.ammo <= 0 && p.reloading <= 0) {
        p.dryT = CFG.anim.dry.dur;             // T22：空仓扣扳机，枪往下沉一下
        startReload();
      }
      return;
    }
    p.ammo--;
    p.fireCd = 1 / (w.rof * S.mods.weaponRof * towerFeedRof());   // C1：塔链攻速增益
    fireFeedback();                       // T16B：后坐曲线 + 枪口 + 光源 + 音效 同帧
    S.shots++;

    const spread = w.spread * (1 - 0.55 * S.aim);       // 开镜收敛弹道散布
    raycaster.setFromCamera(V3(rand(-spread, spread), rand(-spread, spread)), camera);
    const hits = raycaster.intersectObjects(proxyGroup.children, false);
    let target = null, hitPoint = null;
    for (const h of hits) {
      const cv = h.object.userData.cover;
      if (cv && !cv.dead) { damageCover(cv, w.damage * S.mods.weaponDamage); hitPoint = h.point; break; }  // T13
      const e = h.object.userData.enemy;
      if (e && !e.dead) { target = e; hitPoint = h.point; break; }
    }
    const end = hitPoint ? hitPoint.clone() : raycaster.ray.at(w.range, new T.Vector3());
    FX.beam(muzzleWorld(), end, 0xffd27f);
    if (target) {
      S.hits++;
      // T19：命中反馈统一交给 onWeaponHit（这里再补一次 hitmark/SFX 会把它 260ms 的保持
      // 用 90ms 的 setTimeout 掐断，等于把自己的反馈盖掉）
      damageEnemy(target, w.damage * S.mods.weaponDamage, 'weapon');
      // 过热
      p.heat += 1;
      if (p.heat >= w.heatMax) {
        p.heat = 0;
        FX.ring(target.pos, w.heatBlastRadius + S.mods.heatRadius, 0xff8844, 0.45);
        SFX.boom();
        // 过热同步：全场机枪塔攻速 ×1.5 / 3 秒
        const sh = SYN('mg_heat');
        if (sh) {
          let any = false;
          for (const tw of S.towers) {
            if (tw.dead || tw.type !== 'mg') continue;
            tw.rateBonusT = sh.dur; tw.rateBonusMul = sh.rateMul; any = true;
          }
          if (any) syn('mg_heat');
        }
        for (const e of S.enemies) {
          if (!e.dead && e.pos.distanceTo(target.pos) < w.heatBlastRadius + S.mods.heatRadius)
            damageEnemy(e, w.heatMax * w.heatBlastMul * S.mods.weaponDamage, 'heat');
        }
      }
    }
    // 持续射击时自动换弹
    if (p.ammo <= 0) startReload();
  }

  function startReload() {
    const p = S.player;
    if (p.reloading > 0 || p.ammo >= (CFG.weapon.mag || 0) + S.mods.magBonus) return;
    WANIM.cancelInspect();                     // T24：换弹打断检视
    p.reloading = CFG.weapon.reload * S.mods.reloadMul;
    p.reloadDur = p.reloading;
    if (weaponModel && weaponModel.userData.animReload) { try { weaponModel.userData.animReload(p.reloading); } catch (e) {} }   // P1：整枪 glb 播 AK_Reload
    p.reloadStage = p.reloadStageLast = '';
    S.reloadU = 0; S.reloadStage = '';
    S.animFreeze = false;
    // P3 三件套「武器-塔循环」：有塔正处在共振充能（攻速加成）期间换弹，额外补 3 发。
    // 注：本工程换弹本就不扣储备弹（只有开火才扣），所以效果做成「额外 +3 发」而不是字面的「不消耗」。
    const loopSet = CFG.synergySets.find(s => s.id === 'loop');
    if (loopSet && S.synergyOn && S.synergyOn.loop && S.towers.some(t => !t.dead && t.rateBonusT > 0)) {
      SRES.add('mechanical', loopSet.reloadBonus);
      floatText(S.player.pos, '循环 · 弹药 +' + loopSet.reloadBonus, 0x7ce8ff);
    }
    if (SFX.reloadFor) SFX.reloadFor(CFG.weapon.id, 'out');   // 第一段：按武器族分派
    else SFX.reload();
  }

  // ===== 塔放置 =====
  function openWheel(open) {
    if (S.mode !== 'playing' || S.player.down || S.player.soul) return;
    S.wheelOpen = open;
    D.wheel.classList.toggle('hidden', !open);
    if (open) {
      selectTower(S.wheelSel);
      D.wheelCdTxt.textContent = S.player.buildCd > 0 ? S.player.buildCd.toFixed(1) + 's' : '就绪';
    } else {
      previewGroup.clear();
    }
  }
  function selectTower(type) {
    S.wheelSel = type;
    for (const el of D.wheelSectors.querySelectorAll('.wheel-sector'))
      el.classList.toggle('sel', el.dataset.tower === type);
    updatePreview();
  }
  function groundPoint() {
    raycaster.setFromCamera(V3(0, 0), camera);
    const p = new T.Vector3();
    if (!raycaster.ray.intersectPlane(groundPlane, p) || raycaster.ray.direction.y > -0.02) {
      // 准星接近水平时，落在玩家前方 8 米
      p.set(S.player.pos.x - Math.sin(S.player.yaw) * 8, 0, S.player.pos.z - Math.cos(S.player.yaw) * 8);
    }
    if (Math.hypot(p.x, p.z) > CFG.mapRadius - 2) return null;
    if (p.distanceTo(V3(0, p.y, 0)) < 5) return null;
    if (p.distanceTo(S.player.pos) > 14) return null;
    return p;
  }
  function updatePreview() {
    previewGroup.clear();
    if (!S.wheelOpen) return;
    const p = groundPoint();
    if (!p) return;
    const cfg = CFG.towers[S.wheelSel];
    const valid = S.player.buildCd <= 0 && countTowers('player') < playerTowerLimit() && !tooClose(p);
    const color = valid ? 0x6ff0d0 : 0xff6b6b;
    const ring = new T.Mesh(
      new T.RingGeometry(0.9, 1.05, 24),
      new T.MeshBasicMaterial({ color, transparent: true, opacity: 0.8, side: T.DoubleSide, depthWrite: false })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.copy(p); ring.position.y = 0.08;
    previewGroup.add(ring);
    const range = cfg.range * S.mods.towerRange;
    // —— 扇形射界（90°），朝向 = 玩家→落点方向
    const half = (CFG.fireAngle * Math.PI / 180) / 2;
    // RingGeometry 局部 0° 在 +X；绕 X=-90° 后局部 +Y 映射到世界 -Z
    // 故扇形中心朝向玩家→落点方向的旋转角 = atan2(-dz, dx)
    const yaw = Math.atan2(S.player.pos.z - p.z, p.x - S.player.pos.x);

    // 高低差判定
    const dh = Math.abs(p.y - S.player.pos.y);
    const heightColor = dh <= CFG.heightGreen ? 0x4ade80
      : dh <= CFG.heightYellow ? 0xfacc15 : 0xf87171;

    const sector = new T.Mesh(
      new T.RingGeometry(0.6, range, 40, 1, -half, half * 2),
      new T.MeshBasicMaterial({ color: heightColor, transparent: true, opacity: 0.28,
        side: T.DoubleSide, depthWrite: false })
    );
    sector.rotation.x = -Math.PI / 2;
    sector.rotation.z = yaw;           // RingGeometry 在 XY 平面，绕 Z 转即绕世界 Y 转
    // 抬高到落点环之上，避免被地面深度遮挡
    sector.position.copy(p); sector.position.y = 0.12;
    previewGroup.add(sector);

    // 保留一圈极淡的全向射程线，便于判断距离
    const circle = new T.Mesh(
      new T.RingGeometry(range - 0.05, range, 48),
      new T.MeshBasicMaterial({ color, transparent: true, opacity: 0.12,
        side: T.DoubleSide, depthWrite: false })
    );
    circle.rotation.x = -Math.PI / 2;
    circle.position.copy(p); circle.position.y = 0.065;
    previewGroup.add(circle);
  }
  function tooClose(p) {
    return S.towers.some(t => t.pos.distanceTo(p) < 2.2);
  }
  function countTowers(owner) {
    return S.towers.filter(t => t.owner === owner && !t.dead).length;
  }
  function confirmBuild(at) {
    // at：可选的强制落点（__audit.buildAt 验收用），不给就走地面射线
    const p = at || groundPoint();
    if (!p) { SFX.deny(); toast('这里不能放塔'); return false; }
    const limit = playerTowerLimit();      // P1：CFG.towerLimit + 已购塔位
    if (S.player.buildCd > 0) { SFX.deny(); toast('放置冷却中 ' + S.player.buildCd.toFixed(1) + 's'); return false; }
    // P6：超上限不再拒绝——可以继续放，但塔休眠（不攻击/灰显），上限提升或有塔被拆后自动唤醒
    const overLimit = countTowers('player') >= limit;
    if (tooClose(p)) { SFX.deny(); toast('离其他塔太近'); return false; }
    if (S.net.active && S.net.id) {
      // 联机：本地先造幽灵塔（预测），服务器通过后转正
      requestPlaceTower(S.wheelSel, p);
    } else {
      placeTower(S.wheelSel, p, 'player', overLimit);
    }
    S.player.buildCd = CFG.buildCd * S.mods.buildCdMul * (S.player.soul ? 2 : 1);
    S.buildCount++;
    openWheel(false);
    SFX.build();
    toast(overLimit ? '塔位不足：' + CFG.towers[S.wheelSel].name + ' 休眠中（买塔位/有塔被拆后自动唤醒）'
                    : '已放置 ' + CFG.towers[S.wheelSel].name);
    return true;
  }
  function tryAdjustTower() {
    const now = performance.now() * 0.001;
    let best = null;
    for (const t of S.towers) {
      if (t.dead) continue;
      if (now - (t.placedAt || 0) > CFG.adjustWindow) continue;
      if (S.player.pos.distanceTo(t.pos) > CFG.adjustRange) continue;
      if (!best || t.pos.distanceTo(S.player.pos) < best.pos.distanceTo(S.player.pos)) best = t;
    }
    if (!best) return false;
    S.adjustTarget = best;
    S.adjustLock = CFG.adjustLock;
    best.yaw = Math.atan2(S.player.pos.x - best.pos.x, S.player.pos.z - best.pos.z);
    if (window.LinkSystem) window.LinkSystem.rebuild(S.towers, scene, T, CFG, S);
    toast('调整朝向：' + Math.round(best.yaw * 180 / Math.PI) + '°', 1200);
    return true;
  }
  function placeTower(type, pos, owner, dormant) {
    const cfg = CFG.towers[type];
    const mesh = M.makeTower(type);
    mesh.position.copy(pos);
    scene.add(mesh);
    const yawToCore = Math.atan2(-pos.x, 0 - pos.z);
    const tw = {
      type, cfg, owner, pos: pos.clone(), mesh, hp: cfg.hp, maxHp: cfg.hp,
      cd: 0, dead: false, anim: rand(0, 10), placedAt: performance.now() * 0.001,
      // P6：超上限放置的塔休眠（不攻击/灰显/不连线），活跃数回到上限内自动唤醒
      dormant: !!dormant,
      yaw: Math.atan2(pos.x - S.player.pos.x, pos.z - S.player.pos.z),
      links: [], linkBonus: 0
    };
    S.towers.push(tw);
    if (tw.dormant) TVIS.setDormant(tw, true);   // P6：休眠塔立刻灰显
    FX.ring(pos, 1.5, cfg.color, 0.5);
    if (window.LinkSystem) {
      const res = window.LinkSystem.onChanged(S.towers, scene, T, CFG, S, tw);
      if (res && res.pairCount > 0) {
        FX.ring(pos, 3.2, 0x7ce8ff, 0.6);
        toast('连线成功！' + (res.crossPairs > 0 ? '跨玩家加成 +50%' : '塔伤害 +25%'), 1800);
      }
    }
    return tw;
  }

  // T21：塔被拆掉要真正从场上移除，否则维修/重建逻辑永远看不到空位
  // P3：silent=true 时不再播「被摧毁」提示（卖塔/过载自爆会自己给反馈）
  function destroyTower(t, silent) {
    if (!t || t.dead) return;
    t.dead = true;
    scene.remove(t.mesh);
    const i = S.towers.indexOf(t);
    if (i >= 0) S.towers.splice(i, 1);
    FX.ring(t.pos, 2.4, 0xff7a55, 0.5);
    if (window.LinkSystem) window.LinkSystem.rebuild(S.towers, scene, T, CFG, S);
    if (!silent) toast((t.owner === 'ally' ? '队友的' : '你的') + ((t.cfg && t.cfg.name) || '塔') + ' 被摧毁');
  }

  function repairTower(t, amount) {
    if (!t || t.dead) return 0;
    const before = t.hp;
    t.hp = Math.min(t.maxHp, t.hp + amount);
    const got = t.hp - before;
    if (got > 0.5) {
      FX.ring(t.pos, 1.7, 0x6ff0d0, 0.32);
      floatText(t.pos.clone().setY(2.1), '+' + Math.round(got), 0x7ff0d8);
    }
    return got;
  }

  function tryRevive() {
    const p = S.player;
    if (S.ally.down) {
      if (p.pos.distanceTo(S.ally.pos) < 3) {
        S.ally.reviveProgress += 0.6;
        p.reviving = true;
        toast('救援中 ' + Math.round(S.ally.reviveProgress * 100) + '%');
        if (S.ally.reviveProgress >= 1) reviveAlly();
      } else toast('靠近队友才能救援');
    } else if (p.soul) {
      const altar = V3(0, 0, 5);
      if (p.pos.distanceTo(altar) < 4) {
        p.reviveProgress += 0.28;
        toast('重生读条 ' + Math.round(p.reviveProgress * 100) + '%');
        if (p.reviveProgress >= 1) reviveSelf();
      } else toast('到核心旁重生祭坛复活');
    }
  }
  function reviveAlly() {
    S.ally.down = false; S.ally.soul = false;
    S.ally.hp = CFG.allyHp * 0.5;
    S.ally.energy *= 0.5;
    S.ally.reviveProgress = 0;
    S.revives++;
    SFX.revive();
    toast('队友已救起！', 2600);
    FX.ring(S.ally.pos, 3, 0x6ff0d0, 0.7);
  }
  // ===== 灵魂态表现（T10）：武器半透明 + 边缘发光，退出恢复 =====
  function setSoulVisual(on) {
    if (!weaponModel) return;
    weaponModel.traverse(o => {
      if (!o.isMesh || !o.material) return;
      if (!o.material.__soulBase) {
        o.material = o.material.clone();
        o.material.__soulBase = { opacity: o.material.opacity, transparent: o.material.transparent, color: o.material.color ? o.material.color.getHex() : null };
      }
      const base = o.material.__soulBase;
      if (on) {
        o.material.transparent = true;
        o.material.opacity = 0.35;
        if (o.material.color) o.material.color.setHex(0x9d7bff);
      } else {
        o.material.transparent = base.transparent;
        o.material.opacity = base.opacity;
        if (o.material.color && base.color !== null) o.material.color.setHex(base.color);
      }
      o.material.needsUpdate = true;
    });
  }

  function reviveSelf() {
    const p = S.player;
    p.soul = false; p.down = false;
    setSoulVisual(false);
    p.hp = playerMaxHp() * 0.5;
    p.energy = 0; p.buildCd = CFG.buildCd * S.mods.buildCdMul;
    p.reviveProgress = 0;
    p.pos.set(0, 1.7, 5);
    damageCore(CFG.coreHp * 0.05);
    SFX.revive();
    D.soulOverlay.classList.add('hidden');
    toast('复活成功，核心 -5%', 2600);
  }

  // ===== 队友标点（T09） =====
  function makeMarkerMesh(kind, pos) {
    const color = CFG.ping.colors[kind] || 0x6ff0d0;
    const m = new T.Mesh(
      new T.OctahedronGeometry(0.35),
      new T.MeshBasicMaterial({ color: color, transparent: true, opacity: 0.9 })
    );
    m.position.copy(pos); m.position.y += 2;
    // 地面标点额外套一个平躺圆环，便于远处识别
    if (kind === 'ground') {
      const ring = new T.Mesh(
        new T.RingGeometry(0.5, 0.75, 20),
        new T.MeshBasicMaterial({ color: color, transparent: true, opacity: 0.55, side: T.DoubleSide, depthWrite: false })
      );
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = -1.9;
      m.add(ring);
    }
    scene.add(m);
    return m;
  }

  function addMarker(kind, pos, remote) {
    if (!remote) {
      // 每人同时最多 3 个活跃标记，超出移除最旧
      const mine = S.markers.filter(m => m.owner === 'player');
      if (mine.length >= CFG.ping.maxPerPlayer) {
        const old = mine[0];
        scene.remove(old.mesh);
        S.markers.splice(S.markers.indexOf(old), 1);
      }
    }
    const mesh = makeMarkerMesh(kind, pos);
    S.markers.push({ mesh, life: CFG.ping.duration, kind, owner: remote ? 'ally' : 'player' });
  }

  function placeMarker() {
    raycaster.setFromCamera(V3(0, 0), camera);
    let kind = 'ground', pos = null;
    const hits = raycaster.intersectObjects(proxyGroup.children, false);
    if (hits.length) {
      const e = hits[0].object.userData.enemy;
      if (e && !e.dead) { kind = 'enemy'; pos = e.pos.clone(); }
    }
    if (!pos) {
      // 塔 / 核心 用同一射线做近似判定（准星附近）
      let nearestTower = null, nd = 2.2;
      for (const tw of S.towers) {
        if (tw.dead) continue;
        const d = tw.pos.distanceTo(camera.position.clone().add(raycaster.ray.direction.clone().multiplyScalar(8)));
        if (d < nd) { nd = d; nearestTower = tw; }
      }
      if (nearestTower) { kind = 'tower'; pos = nearestTower.pos.clone(); }
      else {
        // 核心：只在准星确实指向核心、且距离合理时才算
        const cp = new T.Vector3();
        raycaster.ray.closestPointToPoint(V3(0, 2, 0), cp);
        const nearCore = cp.distanceTo(V3(0, 2, 0)) < 3 && cp.distanceTo(camera.position) < 30;
        if (nearCore) { kind = 'core'; pos = V3(0, 0, 0); }
        else {
          pos = new T.Vector3();
          if (!raycaster.ray.intersectPlane(groundPlane, pos)) return;
        }
      }
    }
    addMarker(kind, pos, false);
    if (S.net.active && window.Net && Net.connected) {
      Net.send({ type: 'ping', x: +pos.x.toFixed(2), z: +pos.z.toFixed(2), kind: kind });
    }
  }

  // 队友倒地方向箭头（屏幕边缘）
  let allyArrowEl = null, allyDistEl = null;
  function updateAllyArrow() {
    if (!allyArrowEl) {
      allyArrowEl = document.createElement('div');
      allyArrowEl.id = 'allyArrow';
      allyArrowEl.style.cssText = 'position:absolute;width:0;height:0;border-left:9px solid transparent;border-right:9px solid transparent;border-bottom:16px solid #ff5c5c;opacity:0;transition:opacity .2s;pointer-events:none;z-index:6;filter:drop-shadow(0 0 6px rgba(255,80,80,.9))';
      D.hud.appendChild(allyArrowEl);
      allyDistEl = document.createElement('div');
      allyDistEl.id = 'allyDist';
      allyDistEl.style.cssText = 'position:absolute;font-size:11px;color:#ffb3b3;opacity:0;transition:opacity .2s;pointer-events:none;z-index:6;white-space:nowrap';
      D.hud.appendChild(allyDistEl);
    }
    const a = S.ally;

    // 同步队友可见模型：联机=远端玩家坐标，单机=AI 队友坐标
    if (a.mesh) {
      const hasPeer = S.net.active ? Object.keys(S.remotePlayers).length > 0 : true;
      a.mesh.visible = hasPeer && S.mode === 'playing';
      if (a.mesh.visible) {
        a.mesh.position.set(a.pos.x, (window.Castle && Castle.groundY) ? Castle.groundY(a.pos.x, a.pos.z) : 0, a.pos.z);
        a.mesh.rotation.y = -(a.aim || 0);          // 朝向远端玩家 yaw
        if (a.down) { a.mesh.rotation.z = 1.35; a.mesh.position.y = -0.35; }  // 倒地
        else { a.mesh.rotation.z = 0; }
        if (a.soul) a.mesh.visible = false;         // 灵魂态不显示实体
      }
      if (a.ring) {
        a.ring.visible = a.mesh.visible && !a.down;
        a.ring.position.set(a.pos.x, 0.06, a.pos.z);
        a.ring.material.opacity = 0.32 + 0.13 * Math.sin(performance.now() * 0.003);
      }
    }

    const show = (a.down || a.soul) && !S.player.soul;
    if (!show) { allyArrowEl.style.opacity = '0'; allyDistEl.style.opacity = '0'; return; }

    const v = a.pos.clone().project(camera);
    let x = v.x, y = v.y;
    if (v.z > 1) { x = -x; y = -y; }           // 在身后时翻转到屏幕另一侧
    const w = innerWidth, h = innerHeight;
    const edge = 0.84;
    const k = Math.max(Math.abs(x), Math.abs(y)) || 1;
    x /= k; y /= k;
    const sx = (x * edge * 0.5 + 0.5) * w;
    const sy = (-y * edge * 0.5 + 0.5) * h;
    allyArrowEl.style.left = (sx - 9) + 'px';
    allyArrowEl.style.top = (sy - 8) + 'px';
    const ang = Math.atan2(-y, x) * 180 / Math.PI + 90;
    allyArrowEl.style.transform = 'rotate(' + ang.toFixed(0) + 'deg)';
    allyArrowEl.style.opacity = '1';
    const dist = S.player.pos.distanceTo(a.pos);
    allyDistEl.textContent = S.ally.soul ? '队友灵魂态 ' + Math.ceil(S.ally.soulTimer) + 's' : '队友倒地 ' + dist.toFixed(0) + 'm';
    allyDistEl.style.left = Math.min(w - 120, Math.max(8, sx + 14)) + 'px';
    allyDistEl.style.top = Math.min(h - 30, Math.max(8, sy - 6)) + 'px';
    allyDistEl.style.opacity = '1';
  }


  // ===== 敌人 =====
  // P2：四类新敌人走 makeEnemyVariant（独立配色 + 识别特征），旧类型仍走 makeEnemy
  const VARIANT_TYPES = { breaker: 1, shielder: 1, bomber: 1, splitter: 1 };
  // P16：模型有正面（机头/炮口/口器/炉口）的新怪，行进时要整体转向
  const TURN_TYPES = { drone: 1, sapper: 1, scavenger: 1, sentry: 1, magma: 1, slag: 1, driller: 1, forge: 1 };

  function spawnEnemy(type, atAngle) {
    const cfg = CFG.enemies[type];
    // P9：成批刷怪时共用同一个出生角（±小抖动），怪会聚成一窝往核心推，
    // 穿透和范围伤害才有用武之地；单刷仍走全场随机角
    const a = atAngle != null ? atAngle + rand(-0.10, 0.10) : rand(0, Math.PI * 2);
    const r = CFG.mapRadius - 2 - rand(0, 2.5);
    const pos = V3(Math.cos(a) * r, cfg.flying ? rand(5, 7) : 1, Math.sin(a) * r);
    return spawnEnemyAt(type, pos);
  }

  // 指定落点刷怪（P2 分裂体分裂、验收脚本定点投放都用它）
  function spawnEnemyAt(type, pos, opts) {
    const cfg = CFG.enemies[type];
    const mesh = VARIANT_TYPES[type] ? M.makeEnemyVariant(type) : M.makeEnemy(type);
    mesh.position.copy(pos);
    scene.add(mesh);
    const proxy = new T.Mesh(
      new T.SphereGeometry(0.85 * cfg.scale, 6, 4),
      new T.MeshBasicMaterial({ visible: false })
    );
    proxy.position.copy(pos);
    if (!cfg.flying) proxy.position.y += (type === 'boss_airtower' ? 3.4 : 0.9 * cfg.scale);
    proxyGroup.add(proxy);

    // BOSS：额外挂 7 个球拼出人体轮廓（偏移以 cfg.scale 为单位），
    // 让头/肩/双臂/双腿都能被打中，而不是只有一个腰腹球
    let extraProxies = null;
    if (type === 'boss' || type === 'boss_scrapper' || type === 'boss_airtower' || type === 'boss_dropship') {
      // boss_scrapper 是矮胖四足，命中球直接按米摆（scale 1.0）
      const shells = type === 'boss_dropship' ? [
        [-4.0, -0.7, 0, 1.45], [-1.0, 0.1, 0, 1.85], [2.0, 0.2, 0, 1.75], [4.3, -0.1, 0, 1.15],
        [-2.2, -2.4, 1.25, 0.85], [-2.2, -2.4, -1.25, 0.85], [1.5, -2.4, 1.25, 0.85], [1.5, -2.4, -1.25, 0.85]
      ] : type === 'boss_airtower' ? [
        [0, 0.90, 0, 1.30],       // 支腿根部
        [0, 2.20, 0, 1.15],       // 塔柱
        [0, 3.55, 0, 1.70],       // 托盘
        [0, 4.75, 0, 1.75],       // 玻璃舱（核心区）
        [0, 6.00, 0, 1.55],       // 顶盖
        [0, 6.95, 0, 1.05],       // 雷达碟
        [-2.00, 1.05, 0, 0.70],   // 左侧支腿
        [2.00, 1.05, 0, 0.70]     // 右侧支腿
      ] : type === 'boss_scrapper' ? [
        [0, 1.30, 0, 1.55],       // 四条腿
        [0, 2.85, 0, 1.60],       // 躯干
        [0, 2.42, 1.28, 0.78],    // 头
        [0, 4.35, 0, 1.45],       // 背上废铁堆（可打掉护甲层）
        [-1.55, 2.10, 0, 0.82],   // 左臂
        [1.55, 2.10, 0, 0.82]     // 右臂（投掷臂）
      ] : [
        [0, 1.00, 0, 1.50],      // 胯
        [0, 2.35, 0, 1.85],      // 胸
        [0, 4.15, 0, 1.62],      // 头肩（抬到能盖住 12.1m 的头顶，原来只到 11.2m）
        [-1.50, 2.45, 0, 1.10],  // 左臂
        [1.50, 2.45, 0, 1.10],   // 右臂
        [-0.80, 0.60, 0, 0.98],  // 左腿
        [0.80, 0.60, 0, 0.98]    // 右腿
      ];
      extraProxies = [];
      for (let si = 0; si < shells.length; si++) {
        const sh = shells[si];
        const sp = new T.Mesh(
          new T.SphereGeometry(sh[3] * cfg.scale, 8, 6),
          new T.MeshBasicMaterial({ visible: false })
        );
        sp.userData.off = [sh[0] * cfg.scale, sh[1] * cfg.scale, sh[2] * cfg.scale];
        sp.position.set(pos.x + sp.userData.off[0], pos.y + sp.userData.off[1], pos.z + sp.userData.off[2]);
        proxyGroup.add(sp);
        extraProxies.push(sp);
      }
    }

    // 血条（2 draw call，仅受伤时显示）
    const barW = type === 'boss_scrapper' ? 3.6 : (type === 'boss_airtower' ? 3.2 : 1.4 * cfg.scale);
    const barBg = new T.Mesh(new T.PlaneGeometry(barW, 0.14),
      new T.MeshBasicMaterial({ color: 0x220000, transparent: true, opacity: 0.8, side: T.DoubleSide, depthTest: false }));
    const barFg = new T.Mesh(new T.PlaneGeometry(barW, 0.14),
      new T.MeshBasicMaterial({ color: (type === 'boss' || type === 'boss_scrapper' || type === 'boss_airtower') ? 0xff4455 : 0x6ff0d0, side: T.DoubleSide, depthTest: false }));
    barBg.position.copy(pos);
    barBg.position.y += cfg.flying ? 1.2 : (type === 'boss_scrapper' ? 6.1 : (type === 'boss_airtower' ? 10.4 : 2.3 * cfg.scale));
    barFg.position.copy(barBg.position); barFg.position.z += 0.01;
    barBg.visible = false; barFg.visible = false;
    scene.add(barBg); scene.add(barFg);

    const e = {
      type, cfg, pos, mesh, proxy, barBg, barFg, extraProxies,
      hp: Math.round(cfg.hp * (S.waveHpMul || 1)),
      maxHp: Math.round(cfg.hp * (S.waveHpMul || 1)), burn: 0, burnT: 0, slow: 0,
      armor: cfg.armor || 0, marked: false, markT: 0, execBonus: 0, execBonusT: 0,
      lastSource: null,
      dead: false, atkCd: 0, seed: rand(0, 10), immune: null, immuneT: 0, reached: false,
      // P2：朝向（护盾夹角判定用）、自爆引信、分裂标记
      yaw: Math.atan2(-pos.x, -pos.z),
      fuse: 0, fuseArmed: false,
      fromSplit: !!(opts && opts.fromSplit),
      variant: !!VARIANT_TYPES[type],
      // P16：新怪各自的状态位 —— 钻地潜行 / 空投计时 / 炮台开火 / 熔炉投弹 / 拾荒叠层
      burrowed: !!(cfg.burrow), scavStack: 0,
      summonT: cfg.summon ? cfg.summon.every * 0.35 : 0,
      shootT: cfg.ranged ? 0.9 : 0,
      lobT: cfg.lob ? 1.4 : 0
    };
    // 分裂出来的小怪血量另给，避免用 swarm 的 15 血
    if (opts && opts.hp) { e.hp = opts.hp; e.maxHp = opts.hp; }
    proxy.userData.enemy = e;
    if (extraProxies) for (let pi = 0; pi < extraProxies.length; pi++) extraProxies[pi].userData.enemy = e;
    S.spawned[type] = (S.spawned[type] || 0) + 1;   // T13：累计生成数（验收用，不受死亡影响）
    // T13：Boss 出生即进入阶段 1（血量池按阶段维护）
    if (type === 'boss') {
      const ph0 = CFG.boss.phases[0];
      const bmul = (S.waveHpMul || 1) * (CFG.boss.hpWaveScale || 1);   // P10：BOSS 血量吃波次倍率
      e.phase = 0;
      e.maxHp = Math.round(ph0.hp * bmul);
      e.hp = e.maxHp;
      e.armor = (CFG.boss.armorByPhase || [])[0] != null ? CFG.boss.armorByPhase[0] : e.armor;
      e.immune = ph0.immune === 'none' ? null : ph0.immune;
      // D2：行为类型（S.bossKind 由 startWave 按章末锚点设置；forceNode/联机无 kind = 原版行为）
      e.bossKind = S.bossKind || null;
      S.bossEnemy = e;
      S.bossPhase = 0;
      S.bossSummonT = CFG.boss.summon.every;
      S.bossAoeCd = CFG.boss.aoe.every;
    }
    if (type === 'boss_airtower') {
      // P17：空港塔台 —— 单条总血，阶段由 updateAirTower 按血量百分比推
      const bmul = (S.waveHpMul || 1) * (CFG.boss.hpWaveScale || 1);
      e.phase = 0;
      e.maxHp = Math.round(cfg.hp * bmul);
      e.hp = e.maxHp;
      e.armor = cfg.armor;
      e.immune = null;
      e.bossKind = null;
      e.bossProfile = 'airtower';
      e.radarYaw = 0;
      e.sag = 0;
      e.sagT = 0;
      e.spotYaw = 0;
      e.sweepCd = AIRTOWER.sweepEvery;
      e.bombCd = AIRTOWER.bombEvery;
      e.bombPend = null;
      e.glassBroken = false;
      e.spawnT = AIRTOWER.turretEvery;
      S.bossEnemy = e;
      S.bossPhase = 0;
    }
    if (type === 'boss_dropship') {
      const bmul = (S.waveHpMul || 1) * (CFG.boss.hpWaveScale || 1);
      e.phase = 0;
      e.maxHp = Math.round(cfg.hp * bmul);
      e.hp = e.maxHp;
      e.armor = cfg.armor;
      e.immune = null;
      e.bossKind = null;
      e.bossProfile = 'dropship';
      e.hoverY = DROPSHIP.hoverHigh;
      e.dropT = 1.5;
      e.strafeT = 3.0;
      e.rotorAlive = 1;
      e.crashed = false;
      S.bossEnemy = e;
      S.bossPhase = 0;
    }
    // P17：拾荒巨兽 —— 单条总血（不吃三阶段血池），阶段由 updateScrapper 按血量百分比推
    if (type === 'boss_scrapper') {
      const bmul = (S.waveHpMul || 1) * (CFG.boss.hpWaveScale || 1);
      e.phase = 0;
      e.maxHp = Math.round(cfg.hp * bmul);
      e.hp = e.maxHp;
      e.armor = cfg.armor;
      e.immune = null;
      e.bossKind = null;
      e.bossProfile = 'scrapper';
      e.scrapLayer = 0;
      e.pickCd = SCRAP.pickEvery;
      e.throwCd = SCRAP.throwEvery;
      e.throwPend = null;
      S.bossEnemy = e;
      S.bossPhase = 0;
    }
    S.enemies.push(e);
    return e;
  }

  // ===== T13：可破坏掩体 =====
  function addCoverAt(x, z) {
    const mesh = M.makeCover();
    mesh.position.set(x, 0, z);
    scene.add(mesh);
    const proxy = new T.Mesh(new T.SphereGeometry(1.05, 6, 4), new T.MeshBasicMaterial({ visible: false }));
    proxy.position.set(x, 0.7, z);
    proxyGroup.add(proxy);
    const c = { pos: V3(x, 0.7, z), hp: CFG.cover.hp, maxHp: CFG.cover.hp, mesh, proxy, dead: false };
    proxy.userData.cover = c;
    S.covers.push(c);
  }

  function initCovers() {
    if (S.covers.length) return;
    for (const spot of CFG.cover.spots) addCoverAt(spot[0], spot[1]);
  }

  // ===== P15：关卡场地 —— 每关换一套地面配色 + 重排掩体 =====
  function clearCovers() {
    for (const c of S.covers) {
      if (c.mesh) scene.remove(c.mesh);
      if (c.proxy) proxyGroup.remove(c.proxy);
    }
    S.covers.length = 0;
  }

  // 按 layout.pattern 生成掩体点：确定性的（同一关每次进位置一致，玩家能记住地形）
  function buildCoverSpots(layout) {
    const pts = [];
    const R = CFG.mapRadius, lo = 7, hi = R - 4;
    const pt = (x, z) => { if (Math.hypot(x, z) >= lo && Math.hypot(x, z) <= hi) pts.push([x, z]); };
    const pat = layout.pattern || 'scatter';
    const n = layout.count || 8;
    if (pat === 'lanes') {
      const half = Math.ceil(n / 2);
      for (let i = 0; i < half; i++) {
        const z = half > 1 ? -18 + i * (36 / (half - 1)) : 0;
        pt(-9, z); pt(9, z);
      }
    } else if (pat === 'ring') {
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2;
        pt(Math.cos(a) * 15, Math.sin(a) * 15);
      }
    } else if (pat === 'cross') {
      const arm = Math.max(1, Math.floor(n / 4));
      for (let i = 0; i < arm; i++) {
        const d = 9 + i * 5;
        pt(d, 0); pt(-d, 0); pt(0, d); pt(0, -d);
      }
    } else if (pat === 'fortress') {
      for (let i = 0; i < n; i++) {
        const sx = i % 2 === 0 ? 1 : -1, sz = i % 4 < 2 ? 1 : -1;
        const d = 12 + Math.floor(i / 4) * 6;
        pt(sx * d, sz * d);
      }
    } else {   // scatter / sparse：绕核心一圈错位撒点
      const step = (Math.PI * 2) / Math.max(1, n);
      for (let i = 0; i < n; i++) {
        const a = i * step + (i % 2 ? 0.42 : 0);
        const r = 11 + (i % 3) * 5;
        pt(Math.cos(a) * r, Math.sin(a) * r);
      }
    }
    return pts.slice(0, n);
  }

  // 进关时调一次：theme 有值就重建场地与雾色，layout 有值就清空旧掩体重排
  function applyStageLayout(stg) {
    if (!stg) return;
    S._layoutStage = stg.id;              // 标记本关布局已铺好（devJump 判断用）
    const th = stg.theme;
    // P15：地面/雾/天空的实际载体是 scenery（arena 的大圆盘被它盖在下面），
    // 所以换地图要同时改 scenery 的染色与雾色，否则只有掩体变了、地面还是原色。
    if (window.Scenery && Scenery.setTheme) Scenery.setTheme(th || null);
    // 灯光：有关卡主题就用主题色，回第 1 关必须复位（否则会一直带着上一关的暖光）
    scene.traverse(o => {
      if (o.isHemisphereLight) o.color.setHex((th && th.hemi != null) ? th.hemi : 0xa9c2ea);
      else if (o.isDirectionalLight) o.color.setHex((th && th.sun != null) ? th.sun : 0xc4d8ff);
    });
    if (scene.fog && th && th.fog != null) scene.fog.color.setHex(th.fog);
    // 场地本体每关都重建（不能只在有主题时重建，否则从第 2 关回第 1 关会留着暖色平台）
    if (arenaGroup) scene.remove(arenaGroup);
    arenaGroup = M.makeArena(th || undefined);
    arenaGroup.name = 'ArenaRoot';       // B 路线：js/pbr.js 按名字找它的 staticMesh 换石材贴图
    scene.add(arenaGroup);
    // 外景：第 2 关「焦土空港」把古堡藏起来，改搭废土机场；其它关还原古堡
    const decor = stg.decor || null;
    if (window.Castle && Castle.setVisible) Castle.setVisible(!decor);
    // scenery 的松树/草石/星空也要让位，否则废土天上飘着黑松树
    if (window.Scenery && Scenery.setDecorVisible) Scenery.setDecorVisible(!decor);
    // B 路线：第 1 关夜空交给 HDRI 全景；第 2/3 关把背景让回关卡天穹
    if (window.Pbr && Pbr.setStage) Pbr.setStage(decor);
    if (window.StageProps) {
      StageProps.clear();
      if (decor) StageProps.build(scene, decor);
    }
    if (stg.layout) {
      clearCovers();
      for (const p of buildCoverSpots(stg.layout)) addCoverAt(p[0], p[1]);
    }
  }

  function damageCover(c, amount) {
    if (!c || c.dead) return;
    c.hp -= amount;
    FX.spark(c.pos, 0xc9a06a, 3);
    if (c.hp <= 0) breakCover(c);
  }

  function breakCover(c) {
    if (c.dead) return;
    c.dead = true;
    FX.spark(c.pos, 0x8a6a42, 16);
    SFX.kill();
    scene.remove(c.mesh);
    proxyGroup.remove(c.proxy);
    const d = CFG.cover.drop;
    SRES.add('mechanical', d.ammo);
    addMaterial(CFG.economy.onCoverBreak);                  // P1：打碎掩体进建材
    S.player.buildCd = Math.max(0, S.player.buildCd - 2);   // 建材折算：部署冷却 -2 秒
    floatText(c.pos, '建材 +' + CFG.economy.onCoverBreak + ' · 弹药 +' + d.ammo, 0xe0c088);
  }

  function coverAt(p) {
    for (const c of S.covers) {
      if (c.dead) continue;
      if (c.pos.distanceTo(p) < 2.4) return c;
    }
    return null;
  }

  // ===== T13：世界坐标飘字（免疫「0」/ 掉落提示） =====
  function floatText(pos, text, color, isDmg) {
    const el = document.createElement('div');
    if (isDmg) el.className = 'floatText';    // T16B：伤害数字标记，便于取证与限量
    el.textContent = text;
    el.style.cssText = 'position:fixed;left:-999px;top:-999px;pointer-events:none;z-index:40;' +
      'font:700 20px/1 "Microsoft YaHei",sans-serif;white-space:nowrap;' +
      'color:#' + (color || 0xffffff).toString(16).padStart(6, '0') + ';' +
      'text-shadow:0 0 6px rgba(0,0,0,.95),0 2px 4px #000;transform:translate(-50%,-50%)';
    document.body.appendChild(el);
    S.floats.push({ el, pos: V3(pos.x, pos.y, pos.z), t: 1 });
    if (S.floats.length > 24) { const o = S.floats.shift(); if (o) o.el.remove(); }
    return el;
  }

  function updateFloats(dt) {
    for (let i = S.floats.length - 1; i >= 0; i--) {
      const f = S.floats[i];
      f.t -= dt * 1.1;
      f.pos.y += dt * 1.6;
      if (f.t <= 0) { f.el.remove(); S.floats.splice(i, 1); continue; }
      const v = f.pos.clone().project(camera);
      if (v.z > 1) { f.el.style.display = 'none'; continue; }
      f.el.style.display = '';
      f.el.style.left = ((v.x * 0.5 + 0.5) * innerWidth).toFixed(1) + 'px';
      f.el.style.top = ((-v.y * 0.5 + 0.5) * innerHeight).toFixed(1) + 'px';
      f.el.style.opacity = Math.min(1, f.t * 1.6).toFixed(2);
    }
  }

  // ===== T13：Boss 三阶段 UI =====
  function initBossUI() {
    if (S.bossHudEl) return;
    const F = '"Microsoft YaHei",sans-serif';
    const hud = document.createElement('div');
    hud.style.cssText = 'position:fixed;top:62px;left:50%;transform:translateX(-50%);width:460px;display:none;' +
      'z-index:30;text-align:center;font:600 12px/1.5 ' + F + ';color:#ffd9dd;text-shadow:0 2px 6px #000';
    hud.innerHTML = '<div id="bossTitle" style="letter-spacing:1px"></div>' +
      '<div style="height:8px;background:rgba(255,255,255,.12);border-radius:4px;overflow:hidden;margin-top:4px">' +
      '<i id="bossFill" style="display:block;height:100%;width:100%;background:linear-gradient(90deg,#ff4d6d,#ffb347)"></i></div>';
    document.body.appendChild(hud);
    S.bossHudEl = hud;

    const big = document.createElement('div');
    big.style.cssText = 'position:fixed;top:36%;left:50%;transform:translate(-50%,-50%);display:none;z-index:35;' +
      'text-align:center;pointer-events:none;font-family:' + F;
    big.innerHTML = '<div id="pbLabel" style="font-weight:800;font-size:46px;letter-spacing:4px;color:#ff5566;' +
      'text-shadow:0 0 26px rgba(255,60,90,.95),0 6px 24px #000"></div>' +
      '<div id="pbHint" style="font-weight:600;font-size:18px;color:#ffe9a8;margin-top:10px;text-shadow:0 2px 8px #000"></div>' +
      '<div style="width:320px;height:8px;margin:14px auto 0;background:rgba(255,255,255,.15);border-radius:4px;overflow:hidden">' +
      '<i id="pbBar" style="display:block;height:100%;width:100%;background:#ff4d4d"></i></div>' +
      '<div id="pbCd" style="font-weight:700;font-size:14px;color:#ffd9dd;margin-top:6px;text-shadow:0 2px 6px #000"></div>';
    document.body.appendChild(big);
    S.phaseBigEl = big;
  }

  function showPhaseBig(label, hint) {
    if (!S.phaseBigEl) return;
    S.phaseBigEl.querySelector('#pbLabel').textContent = label;
    S.phaseBigEl.querySelector('#pbHint').textContent = hint;
    S.phaseBigEl.style.display = '';
  }
  function renderPhaseCd(t, total) {
    if (!S.phaseBigEl) return;
    S.phaseBigEl.querySelector('#pbBar').style.width = Math.max(0, t / total * 100).toFixed(1) + '%';
    S.phaseBigEl.querySelector('#pbCd').textContent = '阶段切换 ' + Math.max(0, t).toFixed(1) + 's';
  }
  function hidePhaseBig() { if (S.phaseBigEl) S.phaseBigEl.style.display = 'none'; }

  function updateBossHud() {
    if (!S.bossHudEl) return;
    const e = S.bossEnemy;
    if (!e || e.dead) { S.bossHudEl.style.display = 'none'; return; }
    S.bossHudEl.style.display = '';
    const imm = e.immune === 'all' ? '过渡中' : e.immune === 'weapon' ? '武器免疫 → 用塔打'
      : e.immune === 'tower' ? '塔免疫 → 用武器打' : '无免疫 → 全力输出';
    S.bossHudEl.querySelector('#bossTitle').textContent =
      'BOSS · ' + (e.type === 'boss_scrapper' ? (e.cfg.name || '拾荒巨兽') + ' · '
        : e.type === 'boss_airtower' ? (e.cfg.name || '空港塔台') + ' · '
        : e.type === 'boss_dropship' ? (e.cfg.name || '断翼运载机') + ' · ' : '')
      + (e.bossKind && CFG.boss.kinds[e.bossKind] ? CFG.boss.kinds[e.bossKind].label + ' · ' : '')
      + '阶段 ' + ((e.phase || 0) + 1) + ' / 3 · ' + imm;
    S.bossHudEl.querySelector('#bossFill').style.width = Math.max(0, e.hp / e.maxHp * 100).toFixed(1) + '%';
  }

  // ===== T13：AOE 预警圈 =====
  function startBossAoe(e) {
    const A = CFG.boss.aoe;
    if (!S.aoeRing) {
      const ring = new T.Mesh(new T.RingGeometry(0.9, 1, 64),
        new T.MeshBasicMaterial({ color: 0xff4d4d, transparent: true, opacity: 0.4, side: T.DoubleSide, depthWrite: false }));
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = 0.14;
      scene.add(ring);
      S.aoeRing = ring;
      const fill = new T.Mesh(new T.CircleGeometry(0.98, 48),
        new T.MeshBasicMaterial({ color: 0xff4d4d, transparent: true, opacity: 0.1, side: T.DoubleSide, depthWrite: false }));
      fill.rotation.x = -Math.PI / 2;
      fill.position.y = 0.12;
      scene.add(fill);
      S.aoeFill = fill;
    }
    S.aoeRing.visible = true;
    S.aoeFill.visible = true;
    S.aoeRing.position.set(e.pos.x, 0.14, e.pos.z);
    S.aoeFill.position.set(e.pos.x, 0.12, e.pos.z);
    S.aoeRing.scale.setScalar(A.radius);
    S.aoeFill.scale.setScalar(A.radius);
    S.bossAoe = { pos: V3(e.pos.x, 0, e.pos.z), t: A.warnSec, total: A.warnSec, r: A.radius, owner: e };
  }

  function explodeBossAoe(a) {
    const A = CFG.boss.aoe;
    if (a.owner) a.owner.aoeSlam = 0.55;      // 砸下：挥臂 + 上身前压
    FX.ring(V3(a.pos.x, 0.3, a.pos.z), a.r, 0xff4d4d, 0.6);
    FX.spark(V3(a.pos.x, 1.2, a.pos.z), 0xff4d4d, 26);
    SFX.boom();
    S.viewShake = 1;
    if (S.player.pos.distanceTo(a.pos) <= a.r && !S.player.soul) damagePlayer(A.damage);
    if (S.ally.pos.distanceTo(a.pos) <= a.r) damageAlly(A.damage);
  }

  function enterBossPhase(e, idx) {
    const ph = CFG.boss.phases[idx];
    const bmul = (S.waveHpMul || 1) * (CFG.boss.hpWaveScale || 1);
    e.phase = idx;
    e.maxHp = Math.round(ph.hp * bmul);
    e.hp = e.maxHp;
    // P10：阶段护甲递增（0.25 → 0.35 → 0.45），越到后面越难破防
    const arm = CFG.boss.armorByPhase && CFG.boss.armorByPhase[idx];
    if (arm != null) e.armor = arm;
    e.immune = ph.immune === 'none' ? null : ph.immune;
    S.bossPhase = idx;
    S.bossSummonT = CFG.boss.summon.every;
    S.bossAoeCd = Math.max(2, CFG.boss.aoe.every * 0.6);
    banner(D.waveBanner, '阶段 ' + (idx + 1) + ' · ' + ph.label + ' · ' + ph.hint, 2400);
    SFX.wave();
  }

  function beginBossTransition(e) {
    const next = (e.phase || 0) + 1;
    if (next >= CFG.boss.phases.length) { killEnemy(e); return; }
    const ph = CFG.boss.phases[next];
    e.hp = 0;
    e.immune = 'all';
    S.bossTrans = { t: CFG.boss.transitionSec, next, e };
    showPhaseBig(ph.label, '现在该做什么：' + ph.hint);
    renderPhaseCd(CFG.boss.transitionSec, CFG.boss.transitionSec);
    SFX.boom();
  }

  function updateBoss(dt) {
    // 联机：Boss 阶段/AOE/召唤由服务端权威驱动（快照+事件同步），本地不跑 AI，
    // 否则会在本地重复 spawnEnemy、重复 AOE 伤害，造成两端状态不一致。
    if (S.net.active) return;
    const B = CFG.boss;
    if (S.bossTrans) {
      const tr = S.bossTrans;
      tr.t -= dt;
      renderPhaseCd(Math.max(0, tr.t), B.transitionSec);
      if (tr.t <= 0) {
        S.bossTrans = null;
        enterBossPhase(tr.e, tr.next);
        hidePhaseBig();
      }
      return;
    }
    const e = S.bossEnemy;
    if (!e || e.dead) {
      if (S.aoeRing) S.aoeRing.visible = false;
      if (S.aoeFill) S.aoeFill.visible = false;
      S.bossAoe = null;
      return;
    }
    // 验收探针：把 BOSS 钉在固定点（建模截图用；否则它边走边被掩体挡住）
    if (S.bossFreeze) {
      e.pos.x = S.bossFreeze[0];
      e.pos.z = S.bossFreeze[1];
      if (e.mesh) { e.mesh.position.x = e.pos.x; e.mesh.position.z = e.pos.z; }
      return;
    }
    // P17：拾荒巨兽 / 空港塔台 / 断翼运载机自己管节奏，不吃这里的 AOE + 召唤 + 阶段血池
    if (e.type === 'boss_scrapper' || e.type === 'boss_airtower' || e.type === 'boss_dropship') {
      if (S.aoeRing) S.aoeRing.visible = false;     // 别留上一只 BOSS 的红圈
      if (S.aoeFill) S.aoeFill.visible = false;
      S.bossAoe = null;
      return;
    }
    if (S.bossAoe) {
      const a = S.bossAoe;
      a.t -= dt;
      const k = 1 - Math.max(0, a.t) / a.total;
      const t = performance.now() * 0.02;
      const base = 0.2 + 0.7 * k;                       // 0.2 → 0.9
      S.aoeRing.material.opacity = Math.max(0.12, Math.min(1, base + 0.07 * Math.sin(t)));   // 脉动
      S.aoeFill.material.opacity = (0.05 + 0.18 * k) * (0.8 + 0.2 * Math.sin(t));
      if (a.t <= 0) {
        S.aoeRing.visible = false; S.aoeFill.visible = false;
        explodeBossAoe(a);
        S.bossAoe = null;
        S.bossAoeCd = B.aoe.every;
      }
    } else {
      S.bossAoeCd -= dt;
      if (S.bossAoeCd <= 0) startBossAoe(e);
    }
    // D2：召唤型（孵化者）全阶段周期召唤；无 kind 的原版 BOSS 保持阶段 3 才召唤
    const SK = e.bossKind ? CFG.boss.kinds[e.bossKind] : null;
    const SU = B.summon;
    const rr = Array.isArray(SU.radius) ? SU.radius : [2.2, 4.8];
    const burstFrom = (pos, n) => {          // P10：从 BOSS 脚下冒出来，而不是地图边缘
      for (let i = 0; i < n; i++) {
        const a = Math.random() * Math.PI * 2;
        const r = rr[0] + Math.random() * Math.max(0.001, rr[1] - rr[0]);
        spawnEnemyAt(SU.type, V3(pos.x + Math.cos(a) * r, 1, pos.z + Math.sin(a) * r));
      }
      FX.ring(V3(pos.x, 0.35, pos.z), rr[1] + 1.2, 0x8bd44a, 0.5);
      FX.spark(V3(pos.x, 0.5, pos.z), 0x8bd44a, 18);
    };
    if (SK && SK.summonEvery) {
      S.bossSummonT -= dt;
      if (S.bossSummonT <= 0) {
        S.bossSummonT = SK.summonEvery;
        burstFrom(e.pos, SK.summonCount);
        banner(D.phaseBanner, 'BOSS 召唤虫群！', 1800);
      }
    } else if ((e.phase || 0) === B.phases.length - 1) {
      S.bossSummonT -= dt;
      if (S.bossSummonT <= 0) {
        S.bossSummonT = SU.every;
        burstFrom(e.pos, SU.count);
        banner(D.phaseBanner, 'BOSS 召唤虫群！', 1800);
      }
    }
  }

  // P10b：BOSS 的“顺手拆家”——感知半径内只要有活塔，就先砸塔（radius 比攻击距离多给 1m 余量）
  function bossTowerInReach(e, radius) {
    let best = null, bd = Infinity;
    for (const t of S.towers) {
      if (t.dead) continue;
      const d = e.pos.distanceTo(t.pos);
      if (d <= radius && d < bd) { bd = d; best = t; }
    }
    return best ? { tw: best, d: bd } : null;
  }

  // ===== P17：拾荒巨兽（第 2 关第 5 波 BOSS）=====
  // P0 拾荒：每 8 秒从地上捡一块废铁焊到身上，护甲一层层叠（上限 5 层，每层 +8%）
  // P1 投掷：血 <65% 后开始拆自己背上的零件往塔上砸，落点先画预警圈再砸（附带 3 秒停摆）
  // P2 暴走：血 <35% 冲撞最近的塔，撞到把塔推离 4 米并砸停 3 秒
  const SCRAP = {
    armorPer: 0.08, maxLayers: 5, pickEvery: 8,
    throwEvery: 5, throwDmg: 130, throwRadius: 3.2, throwWarn: 0.9, throwPlayerDmg: 22,
    chargeMul: 1.45, chargeReach: 4.6, pushDist: 4, stunSec: 3, pushLock: 7
  };

  function updateScrapper(e, dt, cfg) {
    const pct = e.hp / Math.max(1, e.maxHp);
    const phase = pct > 0.65 ? 0 : (pct > 0.35 ? 1 : 2);
    if (phase !== (e.phase || 0)) {
      e.phase = phase;
      S.bossPhase = phase;
      if (phase === 1) { banner(D.phaseBanner, '拾荒巨兽开始拆零件投掷！', 2000); FX.ring(e.pos, 6, 0xff6a1a, 0.7); }
      if (phase === 2) { banner(D.phaseBanner, '拾荒巨兽暴走冲撞！', 2000); FX.ring(e.pos, 8, 0xff3a1a, 0.9); SFX.boom(); }
    }
    const slowMul = e.frozen > 0 ? 0 : (e.slow > 0 ? 0.55 : 1);
    const spd = cfg.speed * slowMul * (phase === 2 ? SCRAP.chargeMul : 1);

    /* 四足步态：按本帧实际位移推进相位，站着不动就收敛到很小幅度。
       P0 慢走小步 → P2 冲撞大步，步频跟着速度走。 */
    const mvx = e.pos.x - (e._gx === undefined ? e.pos.x : e._gx);
    const mvz = e.pos.z - (e._gz === undefined ? e.pos.z : e._gz);
    e._gx = e.pos.x; e._gz = e.pos.z;
    const moved = Math.hypot(mvx, mvz) > 0.0015;
    e.gaitT = (e.gaitT || 0) + dt * (moved ? 1 : 0);
    if (window.Models && Models.poseScrapLegs) {
      const amp = moved ? (0.22 + (phase === 2 ? 0.14 : 0)) : 0.02;
      // 投掷预警期间两条前腿逐帧抬起，配合整体前倾做"举零件"的姿态
      let lift = 0;
      if (e.throwPend && e.throwPend.t > 0) {
        const k = 1 - Math.max(0, e.throwPend.t) / Math.max(0.01, SCRAP.throwWarn);
        lift = -0.62 * Math.min(1, k);
      }
      Models.poseScrapLegs(e.mesh, e.gaitT * (phase === 2 ? 9.5 : 6.2), amp, lift);
    }

    /* 投掷落地结算（预警期间先挂着） */
    if (e.throwCd > 0) e.throwCd -= dt;
    if (e.throwPend && e.throwPend.t > 0) {
      const p = e.throwPend;
      p.t -= dt;
      if (p.t <= 0) {
        // 砸地：范围内塔扣血 + 停摆，范围内玩家吃伤害，地面留燃烧
        for (const tw of S.towers) {
          if (tw.dead) continue;
          if (Math.hypot(tw.pos.x - p.x, tw.pos.z - p.z) <= SCRAP.throwRadius) {
            tw.hp -= SCRAP.throwDmg;
            tw.stunT = Math.max(tw.stunT || 0, SCRAP.stunSec);
            FX.spark(V3(tw.pos.x, 1.4, tw.pos.z), 0xff8a3c, 14);
            floatText(V3(tw.pos.x, 2.4, tw.pos.z), '-停摆', 0xff8a3c);
            if (tw.hp <= 0) destroyTower(tw);
          }
        }
        if (!S.player.down && !S.player.soul &&
            Math.hypot(S.player.pos.x - p.x, S.player.pos.z - p.z) <= SCRAP.throwRadius) damagePlayer(SCRAP.throwPlayerDmg);
        FX.ring(V3(p.x, 0.4, p.z), SCRAP.throwRadius, 0xff6a1a, 0.6);
        FX.spark(V3(p.x, 0.6, p.z), 0x8a5a30, 20);
        JFX.shakeAt(7);
        spawnHazard(p.x, p.z, 'burn');
        SFX.boom();
        e.throwPend = null;
      }
    }

    /* P0：拾荒加甲 —— 蹲下捡废铁，护甲叠层 */
    e.pickCd = (e.pickCd || SCRAP.pickEvery) - dt;
    if (e.pickCd <= 0) {
      e.pickCd = SCRAP.pickEvery;
      const layer = e.scrapLayer || 0;
      if (layer < SCRAP.maxLayers) {
        e.scrapLayer = layer + 1;
        e.armor = Math.min(0.75, 0.35 + e.scrapLayer * SCRAP.armorPer);
        FX.ring(e.pos, 3.2, 0xffa040, 0.5);
        FX.spark(V3(e.pos.x, 0.6, e.pos.z), 0x9a8a70, 10);
        floatText(V3(e.pos.x, 5.6, e.pos.z), '护甲 +8%', 0xffa040);
      }
    }

    /* P1+：投掷 —— 拆背上的零件砸最近的塔（没塔就砸核心附近地面） */
    if (phase >= 1 && e.throwCd <= 0 && !e.throwPend) {
      e.throwCd = SCRAP.throwEvery;
      let tw = null, bd = Infinity;
      for (const t of S.towers) {
        if (t.dead) continue;
        const d = Math.hypot(t.pos.x - e.pos.x, t.pos.z - e.pos.z);
        if (d < bd) { bd = d; tw = t; }
      }
      const to = tw ? V3(tw.pos.x, 0.1, tw.pos.z) : V3(0, 0.1, 0);
      e.throwPend = { x: to.x, z: to.z, t: SCRAP.throwWarn };
      e.armTarget = -1.5;                 // 举臂
      if (e.scrapLayer > 0) {             // 拆一层护甲下来当弹药
        e.scrapLayer--;
        e.armor = Math.min(0.75, 0.35 + e.scrapLayer * SCRAP.armorPer);
      }
      FX.ring(V3(to.x, 0.1, to.z), SCRAP.throwRadius, 0xff3a1a, SCRAP.throwWarn);
      banner(D.phaseBanner, '零件来袭！离开红圈', 1200);
      SFX.deny();
    }
    if (e.armTarget !== undefined && !e.throwPend) e.armTarget = (phase === 2 ? -0.55 : 0);   // P2 常驻低头冲刺

    /* 位移：P2 冲塔，其余阶段朝核心压 */
    if (phase === 2) {
      let tw = null, bd = Infinity;
      for (const t of S.towers) {
        if (t.dead) continue;
        if ((t.pushLockT || 0) > 0) continue;      // 刚被撞飞的塔，锁定期内不再选它
        const d = Math.hypot(t.pos.x - e.pos.x, t.pos.z - e.pos.z);
        if (d < bd) { bd = d; tw = t; }
      }
      if (tw) {
        const dx = tw.pos.x - e.pos.x, dz = tw.pos.z - e.pos.z;
        const d = Math.hypot(dx, dz);
        if (d > 2.4) {
          e.pos.x += dx / d * spd * dt;
          e.pos.z += dz / d * spd * dt;
        } else {
          e.atkCd -= dt;
          if (e.atkCd <= 0) {
            e.atkCd = 1.6;
            // 冲撞：把塔沿"巨兽→塔"方向推 4 米并砸停 3 秒
            const nx = dx / (d || 1), nz = dz / (d || 1);
            tw.pos.x += nx * SCRAP.pushDist; tw.pos.z += nz * SCRAP.pushDist;
            if (tw.mesh) tw.mesh.position.copy(tw.pos);
            tw.stunT = Math.max(tw.stunT || 0, SCRAP.stunSec);
            tw.pushLockT = SCRAP.pushLock;    // 撞过的塔进入锁定，避免追着一座塔反复推飞
            tw.hp -= cfg.damage * 2;
            e.atkAnim = 1;
            FX.spark(V3(tw.pos.x, 1.4, tw.pos.z), 0xff8a3c, 18);
            JFX.shakeAt(9);
            floatText(V3(tw.pos.x, 2.6, tw.pos.z), '被撞飞！', 0xff6a3a);
            if (tw.hp <= 0) destroyTower(tw);
          }
        }
      } else {
        // 没塔：冲向核心方向找人
        const dx = -e.pos.x, dz = -e.pos.z, d = Math.hypot(dx, dz);
        if (d > 1) { e.pos.x += dx / d * spd * dt; e.pos.z += dz / d * spd * dt; }
      }
    } else {
      // P0/P1：朝核心压，压到 6 米停住原地拾荒（不砸核心，压力打在玩家/塔上）
      if (Math.hypot(e.pos.x, e.pos.z) > 6) stepToward(e, 0, 0, spd, dt);
    }

    /* 贴身近战：撞到玩家/队友就砸 */
    if (!S.player.down && !S.player.soul &&
        Math.hypot(S.player.pos.x - e.pos.x, S.player.pos.z - e.pos.z) < 3.2) {
      e.atkCd -= dt;
      if (e.atkCd <= 0) { e.atkCd = 1.8; damagePlayer(cfg.damage); e.atkAnim = 1; JFX.shakeAt(5); }
    }
  }

  // ===== P17：空港塔台（第 2 关第 15 波关底 BOSS）=====
  // 固定不动（speed 0），输出全靠三套"管制手段"：
  // P0 探照：雷达慢转 + 探照灯扫，每 9 s 锁一座塔，光柱压 2.4 s 后塔停摆 3 s 并掉血
  // P1 跑道轰炸：每 11 s 沿三条平行跑道各落一弹，预警 2.4 s，半径 4.2 m，150 伤 + 留火
  // P2 管制失效：玻璃舱被打碎，核心暴露（护甲清零、易伤），每 10 s 召唤 2 座废铁炮台
  const AIRTOWER = {
    sweepEvery: 9, sweepWarn: 2.4, sweepStun: 3, sweepDmg: 55, sweepRadius: 2.6,
    bombEvery: 11, bombWarn: 2.4, bombDmg: 150, bombRadius: 4.2, bombLines: 3, bombGap: 7.5,
    turretEvery: 10, turretCount: 2, turretType: 'sentry',
    radarSpin: 0.55
  };

  /* 塔台探照光柱：懒创建，一个塔台一条。geo 底部在 y=0 向上长，
     用 setFromUnitVectors 把 +Y 掰到"灯口→目标"的方向上 */
  function ensureTowerBeam(e) {
    if (e.beam) return e.beam;
    // 双层锥体：外层宽而淡（空气散射），内芯细而亮（灯芯），叠起来才像探照灯
    const mk = (rTop, rBot, color) => {
      const geo = new T.CylinderGeometry(rTop, rBot, 1, 16, 1, true);
      geo.translate(0, 0.5, 0);
      const mat = new T.MeshBasicMaterial({
        color: color, transparent: true, opacity: 0,
        blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide
      });
      const m = new T.Mesh(geo, mat);
      m.frustumCulled = false;
      return m;
    };
    const outer = mk(0.55, 2.05, 0xffd98a);
    outer.name = 'towerBeam';
    const inner = mk(0.16, 0.62, 0xfff6dc);
    outer.add(inner);
    outer.visible = false;
    scene.add(outer);
    e.beam = outer;
    e.beamMats = [outer.material, inner.material];
    return outer;
  }

  function dropTowerBeam(e) {
    if (!e.beam) return;
    scene.remove(e.beam);
    e.beam.traverse(function (o) {
      if (o.geometry) o.geometry.dispose();
      if (o.material) o.material.dispose();
    });
    e.beam = null;
    e.beamMats = null;
  }

  function updateAirTower(e, dt, cfg) {
    const now = performance.now() * 0.001;
    const pct = e.hp / Math.max(1, e.maxHp);
    const phase = pct > 0.65 ? 0 : (pct > 0.35 ? 1 : 2);
    if (phase !== (e.phase || 0)) {
      e.phase = phase;
      S.bossPhase = phase;
      if (phase === 1) {
        banner(D.phaseBanner, '空港塔台开启跑道轰炸！', 2000);
        FX.ring(e.pos, 9, 0xff8a3c, 0.8);
        SFX.boom();
      }
      if (phase === 2) {
        banner(D.phaseBanner, '塔台管制失效 · 核心暴露！', 2200);
        e.glassBroken = true;
        e.armor = 0;
        if (window.Models && Models.airTowerGlassBreak) Models.airTowerGlassBreak(e.mesh, true);
        FX.ring(e.pos, 10, 0xff3a1a, 1.0);
        FX.spark(V3(e.pos.x, 5.0, e.pos.z), 0x9fd8e8, 26);
        JFX.shakeAt(10);
        SFX.boom();
      }
    }

    /* --- 攻击姿势：锁定就咬住目标，两盏灯转向并把光柱压下来 --- */
    const ap = e.sweepPend;
    let aimArg = null;
    let lockK = 0;
    if (ap) {
      lockK = 1 - Math.max(0, ap.t) / Math.max(0.01, AIRTOWER.sweepWarn);
      aimArg = {
        yaw: Math.atan2(ap.x - e.pos.x, ap.z - e.pos.z),
        up: 0.30 + 0.30 * lockK,
        recoil: lockK > 0.82 ? (lockK - 0.82) / 0.18 : 0
      };
    } else if (e.bombPend) {
      // 轰炸投放时舱体压一下再弹回（后坐），灯不做转向
      const bt = 1 - Math.max(0, e.bombPend.t) / Math.max(0.01, AIRTOWER.bombWarn);
      aimArg = { recoil: 0.55 + 0.45 * Math.sin(bt * Math.PI) };
    } else if (phase === 2) {
      aimArg = { recoil: 0.18 + 0.12 * Math.sin(now * 9) };   // 破舱后持续轻微震颤
    }
    e.radarYaw = (e.radarYaw || 0) + dt * AIRTOWER.radarSpin * (ap ? 4.5 : (e.bombPend ? 2.2 : 1));
    e.spotYaw = Math.sin(now * 0.7) * 0.55;
    const sag = phase === 2 ? 0.30 + Math.sin(now * 2.6) * 0.06
      : (ap ? 0.10 + 0.08 * lockK : (phase === 1 ? 0.08 : 0));
    if (window.Models && Models.poseAirTowerGLB) {
      Models.poseAirTowerGLB(e.mesh, e.radarYaw, sag, e.spotYaw, aimArg);
    }

    /* 光柱：锁定期间从灯口拉到目标点，越接近结算越亮 */
    const beam = ensureTowerBeam(e);
    if (ap && beam) {
      const lamps = (window.Models && Models.airTowerLampWorld) ? Models.airTowerLampWorld(e.mesh) : [];
      const from = lamps.length ? lamps[0] : V3(e.pos.x, 8.4, e.pos.z);
      const dir = new T.Vector3(from.x - ap.x, from.y - 0.15, from.z - ap.z);
      const L = dir.length();
      beam.position.set(ap.x, 0.15, ap.z);
      beam.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), dir.clone().normalize());
      beam.scale.set(1, Math.max(0.1, L), 1);
      const op = 0.05 + 0.11 * lockK;
      beam.material.opacity = op;
      if (e.beamMats && e.beamMats[1]) e.beamMats[1].opacity = op * 2.6;
      beam.visible = true;
    } else if (beam) {
      beam.visible = false;
    }

    /* --- P0+：探照锁定 --- */
    if (e.sweepCd > 0) e.sweepCd -= dt;
    if (e.sweepCd <= 0 && !e.sweepPend) {
      e.sweepCd = AIRTOWER.sweepEvery;
      let tw = null, bd = Infinity;
      for (const t of S.towers) {
        if (t.dead) continue;
        if ((t.stunT || 0) > 1) continue;         // 已经在停摆的不重复锁
        const d = Math.hypot(t.pos.x - e.pos.x, t.pos.z - e.pos.z);
        if (d < bd) { bd = d; tw = t; }
      }
      if (tw) {
        e.sweepPend = { tw: tw, x: tw.pos.x, z: tw.pos.z, t: AIRTOWER.sweepWarn };
        FX.ring(V3(tw.pos.x, 0.12, tw.pos.z), AIRTOWER.sweepRadius, 0xffe08a, AIRTOWER.sweepWarn);
        banner(D.phaseBanner, '探照锁定！塔会被压停摆', 1300);
        SFX.deny();
      }
    }
    if (e.sweepPend) {
      const p = e.sweepPend;
      p.t -= dt;
      if (p.t <= 0) {
        const tw = p.tw;
        if (tw && !tw.dead) {
          tw.hp -= AIRTOWER.sweepDmg;
          tw.stunT = Math.max(tw.stunT || 0, AIRTOWER.sweepStun);
          FX.spark(V3(p.x, 1.6, p.z), 0xffe08a, 16);
          floatText(V3(p.x, 2.6, p.z), '-停摆', 0xffe08a);
          if (tw.hp <= 0) destroyTower(tw);
        }
        FX.ring(V3(p.x, 0.3, p.z), AIRTOWER.sweepRadius, 0xffd060, 0.5);
        e.sweepPend = null;
      }
    }

    /* --- P1+：跑道轰炸（三条平行线） --- */
    if (phase >= 1) {
      if (e.bombCd > 0) e.bombCd -= dt;
      if (e.bombCd <= 0 && !e.bombPend) {
        e.bombCd = AIRTOWER.bombEvery;
        const ang = Math.atan2(-e.pos.z, -e.pos.x);           // 塔台 → 核心
        const perp = ang + Math.PI / 2;
        const list = [];
        for (let i = 0; i < AIRTOWER.bombLines; i++) {
          const off = (i - (AIRTOWER.bombLines - 1) / 2) * AIRTOWER.bombGap;
          const bx = e.pos.x * 0.42 + Math.cos(perp) * off;
          const bz = e.pos.z * 0.42 + Math.sin(perp) * off;
          list.push({ x: bx, z: bz });
          FX.ring(V3(bx, 0.12, bz), AIRTOWER.bombRadius, 0xff3a1a, AIRTOWER.bombWarn);
        }
        e.bombPend = { list: list, t: AIRTOWER.bombWarn };
        banner(D.phaseBanner, '跑道轰炸！离开红色跑道线', 1600);
        SFX.deny();
      }
      if (e.bombPend) {
        const p = e.bombPend;
        p.t -= dt;
        if (p.t <= 0) {
          for (const b of p.list) {
            for (const tw of S.towers) {
              if (tw.dead) continue;
              if (Math.hypot(tw.pos.x - b.x, tw.pos.z - b.z) <= AIRTOWER.bombRadius) {
                tw.hp -= AIRTOWER.bombDmg;
                tw.stunT = Math.max(tw.stunT || 0, 2.2);
                FX.spark(V3(tw.pos.x, 1.4, tw.pos.z), 0xff8a3c, 14);
                if (tw.hp <= 0) destroyTower(tw);
              }
            }
            if (!S.player.down && !S.player.soul &&
                Math.hypot(S.player.pos.x - b.x, S.player.pos.z - b.z) <= AIRTOWER.bombRadius) {
              damagePlayer(34);
            }
            FX.ring(V3(b.x, 0.4, b.z), AIRTOWER.bombRadius, 0xff6a1a, 0.6);
            FX.spark(V3(b.x, 0.6, b.z), 0x8a5a30, 18);
            spawnHazard(b.x, b.z, 'burn');
          }
          JFX.shakeAt(8);
          SFX.boom();
          e.bombPend = null;
        }
      }
    }

    /* --- P2：召唤废铁炮台 --- */
    if (phase === 2) {
      if (e.spawnT > 0) e.spawnT -= dt;
      if (e.spawnT <= 0) {
        e.spawnT = AIRTOWER.turretEvery;
        for (let i = 0; i < AIRTOWER.turretCount; i++) {
          const a = now * 1.9 + i * Math.PI;
          spawnEnemyAt(AIRTOWER.turretType, V3(e.pos.x + Math.cos(a) * 3.4, 0, e.pos.z + Math.sin(a) * 3.4));
        }
        FX.ring(e.pos, 6.5, 0xffa040, 0.6);
        floatText(V3(e.pos.x, 4.2, e.pos.z), '炮台上线', 0xffa040);
      }
    }
  }

  // ===== P17：断翼运载机（第 2 关第 10 波 BOSS）=====
  // 悬停轰炸机：机体不吃地面近战，只有把四个吊挂旋翼打掉两个才会掉高度
  // P0 悬停投兵：20 m 高，每 6.5 s 开舱投 2 只
  // P1 低空掠射：14 m 高，机炮扫塔 + 投兵不断
  // P2 失衡砸地：6 m 高且持续下沉，落地冲击波伤塔伤人
  const DROPSHIP = {
    hoverHigh: 11.5, hoverLow: 8.5, hoverCrash: 4.2,
    dropEvery: 6.5, dropCount: 2, dropType: 'swarm',
    strafeEvery: 5.5, strafeDmg: 26, strafeR: 3.0,
    rotorStep: 0.25
  };

  function updateDropship(e, dt, cfg) {
    const now = performance.now() * 0.001;
    const pct = e.hp / Math.max(1, e.maxHp);
    const phase = pct > 0.65 ? 0 : (pct > 0.35 ? 1 : 2);
    if (phase !== (e.phase || 0)) {
      e.phase = phase;
      S.bossPhase = phase;
      if (phase === 1) { banner(D.phaseBanner, '运载机压低高度 · 开始掠射！', 2000); FX.ring(e.pos, 9, 0xff8a3c, 0.7); SFX.boom(); }
      if (phase === 2) { banner(D.phaseBanner, '运载机失衡 · 正在砸下来！', 2200); FX.ring(e.pos, 10, 0xff3a1a, 0.9); JFX.shakeAt(9); SFX.boom(); }
    }

    /* 旋翼存活比：每掉 25% 血掉一台，掉两台悬停高度直接跌到 6 m */
    const alive = Math.max(0, 1 - Math.floor((1 - pct) / DROPSHIP.rotorStep) * DROPSHIP.rotorStep);
    e.rotorAlive = alive;

    let targetY = phase === 0 ? DROPSHIP.hoverHigh : phase === 1 ? DROPSHIP.hoverLow : DROPSHIP.hoverCrash;
    if (alive <= 0.5 && phase < 2) targetY = Math.min(targetY, DROPSHIP.hoverCrash);
    e.hoverTarget = targetY;                     // 目标高度（断言用，hoverY 是平滑后的实际值）
    const hk = phase === 2 ? dt * 5.5 : dt * 2.2;   // 失衡坠落比平飞换高快得多
    e.hoverY = e.hoverY === undefined ? targetY : e.hoverY + (targetY - e.hoverY) * Math.min(1, hk);
    const hy = e.hoverY + Math.sin(now * 1.1) * 0.35;     // 悬停微浮动

    /* --- 攻击姿势：投兵仰头开舱 / 掠射压头侧倾 / 砸地翻滚 --- */
    e.dropAnim = Math.max(0, (e.dropAnim || 0) - dt * 1.15);
    e.strafeAnim = Math.max(0, (e.strafeAnim || 0) - dt * 1.7);
    const da = Math.min(1, e.dropAnim || 0), sa = Math.min(1, e.strafeAnim || 0);
    let pitch = Math.sin(now * 0.7 + 1) * 0.035 + da * 0.17 - sa * 0.26;
    let roll = Math.sin(now * 0.9) * 0.035 + sa * 0.16 * Math.sin(now * 11);
    let boost = 1 + da * 0.5 + sa * 1.7;
    if (e.crashed) { pitch = -0.32; roll = 0.52 + Math.sin(now * 2.6) * 0.03; boost = 0.18; }

    /* 高度同步到表现层：机体、主命中球、附加球全部跟着抬 */
    e.pos.y = hy;                                // updateEnemies 末尾会用 e.pos 覆盖 mesh，必须回写
    e.mesh.position.set(e.pos.x, hy, e.pos.z);
    e.mesh.rotation.x = pitch;
    e.mesh.rotation.z = roll;
    if (window.Models && Models.poseDropshipRotors) {
      Models.poseDropshipRotors(e.mesh, now, alive, {
        open: da, swing: Math.sin(now * 2.4) * 0.35 + sa * 0.5, boost: boost
      });
    }
    if (e.proxy) e.proxy.position.set(e.pos.x, hy - 0.4, e.pos.z);
    if (e.extraProxies) {
      for (const sp of e.extraProxies) {
        const o = sp.userData.off;
        sp.position.set(e.pos.x + o[0], hy + o[1], e.pos.z + o[2]);
      }
    }
    if (e.barBg) { e.barBg.position.set(e.pos.x, hy + 6.2, e.pos.z); e.barFg.position.set(e.pos.x, hy + 6.2, e.pos.z + 0.01); }

    /* 水平移动：朝核心慢慢压，不走 stepToward（那是地面逻辑） */
    const dx = -e.pos.x, dz = -e.pos.z, dd = Math.hypot(dx, dz);
    const spd = cfg.speed * (phase === 2 ? 1.35 : 1);
    if (dd > 9) { e.pos.x += dx / dd * spd * dt; e.pos.z += dz / dd * spd * dt; }

    /* P0+：开舱投兵 */
    if (e.dropT > 0) e.dropT -= dt;
    if (e.dropT <= 0) {
      e.dropT = DROPSHIP.dropEvery;
      e.dropAnim = 1;
      for (let i = 0; i < DROPSHIP.dropCount; i++) {
        const a = now * 2.3 + i * Math.PI;
        spawnEnemyAt(DROPSHIP.dropType, V3(e.pos.x + Math.cos(a) * 1.6, 0, e.pos.z + Math.sin(a) * 1.6));
      }
      FX.ring(V3(e.pos.x, 0.2, e.pos.z), 3.0, 0xffa040, 0.5);
      floatText(V3(e.pos.x, hy + 2, e.pos.z), '空投！', 0xffa040);
    }

    /* P1+：掠射——对场上最近的塔扫射 */
    if (phase >= 1) {
      if (e.strafeT > 0) e.strafeT -= dt;
      if (e.strafeT <= 0) {
        e.strafeT = DROPSHIP.strafeEvery;
        e.strafeAnim = 1;
        let tw = null, bd = Infinity;
        for (const t of S.towers) {
          if (t.dead) continue;
          const d = Math.hypot(t.pos.x - e.pos.x, t.pos.z - e.pos.z);
          if (d < bd) { bd = d; tw = t; }
        }
        if (tw) {
          tw.hp -= DROPSHIP.strafeDmg;
          FX.spark(V3(tw.pos.x, 1.5, tw.pos.z), 0xffd060, 16);
          FX.line && FX.line(V3(e.pos.x, hy, e.pos.z), V3(tw.pos.x, 1.5, tw.pos.z), 0xffe08a, 0.18);
          if (tw.hp <= 0) destroyTower(tw);
        }
        if (!S.player.down && !S.player.soul &&
            Math.hypot(S.player.pos.x - e.pos.x, S.player.pos.z - e.pos.z) < DROPSHIP.strafeR) damagePlayer(18);
        SFX.shoot && SFX.shoot();
      }
    }

    /* P2：落地冲击波 */
    if (phase === 2 && hy < 5.4 && !e.crashed) {
      e.crashed = true;
      JFX.shakeAt(14);
      FX.ring(V3(e.pos.x, 0.4, e.pos.z), 9, 0xff5a1a, 1.0);
      FX.spark(V3(e.pos.x, 1.2, e.pos.z), 0x8a5a30, 30);
      for (const tw of S.towers) {
        if (tw.dead) continue;
        if (Math.hypot(tw.pos.x - e.pos.x, tw.pos.z - e.pos.z) <= 9) {
          tw.hp -= 120;
          tw.stunT = Math.max(tw.stunT || 0, 2.5);
          FX.spark(V3(tw.pos.x, 1.4, tw.pos.z), 0xff8a3c, 14);
          if (tw.hp <= 0) destroyTower(tw);
        }
      }
      if (!S.player.down && !S.player.soul &&
          Math.hypot(S.player.pos.x - e.pos.x, S.player.pos.z - e.pos.z) <= 9) damagePlayer(38);
      spawnHazard(e.pos.x, e.pos.z, 'burn');
      SFX.boom();
    }
  }

  function updateEnemies(dt) {
    const now = performance.now() * 0.001;
    for (let i = S.enemies.length - 1; i >= 0; i--) {
      const e = S.enemies[i];
      if (e.dead) {
        if (e.beam) dropTowerBeam(e);
        S.enemies.splice(i, 1); continue;
      }
      const cfg = e.cfg;
      const px0 = e.pos.x, pz0 = e.pos.z;   // P2：本帧位移 → 朝向

      // 联机：位置/血量由快照驱动，本端只做表现
      if (S.net.active) {
        if (!cfg.flying && window.Castle && Castle.groundY) e.pos.y = Castle.groundY(e.pos.x, e.pos.z);
        e.mesh.position.copy(e.pos);
        if (cfg.flying) e.mesh.position.y += Math.sin(now * 3 + e.seed) * 0.35;
        syncProxies(e);
        const an = e.mesh.userData.anim;
        if (an) an.rotation.y = Math.sin(now * (cfg.flying ? 12 : 7) + e.seed) * (cfg.flying ? 0.5 : 0.16);
        if (e.type === 'flyer' && an) an.rotation.z = Math.sin(now * 12 + e.seed) * 0.4;
        const hurt = e.hp < e.maxHp;
        e.barBg.visible = hurt; e.barFg.visible = hurt;
        if (hurt) {
          e.barBg.position.copy(e.pos); e.barBg.position.y += cfg.flying ? 1.3 : 2.5 * cfg.scale;
          e.barFg.position.copy(e.barBg.position); e.barFg.position.z += 0.02;
          e.barFg.scale.x = Math.max(0.01, e.hp / e.maxHp);
          e.barFg.position.x = e.barBg.position.x - (1 - e.barFg.scale.x) * 0.7 * cfg.scale;
          e.barBg.lookAt(camera.position); e.barFg.lookAt(camera.position);
        }
        continue;
      }

      // T13：旧的「每 9 秒自动轮换免疫」已删除，Boss 阶段改由 updateBoss 按血量池推进

      // T13：阶段过渡中 Boss 站桩不动（免得玩家边看大字边被打）
      if (e.type === 'boss' && S.bossTrans && S.bossTrans.e === e) continue;

      const isHunter = e.type === 'hunter';
      const isBreaker = e.type === 'breaker';
      // P16：所有带 explode 的地面怪（自爆虫 / 锈蚀工兵 / 火种）共用自爆分支；无人机走自己的俯冲分支
      const isBomber = !!cfg.explode && !cfg.flying;
      const hCfg = CFG.enemies.hunter;
      // P16：飞行 / 潜地 / 站桩的怪不能被木箱卡住 —— 它们的近战拆解力是 0，会永久堵死在掩体前
      const blocked = (isHunter || cfg.flying || e.burrowed || cfg.rooted) ? null : coverAt(e.pos);
      if (blocked) {
        e.atkCd -= dt;
        // 拆解力为 0 的怪（空投舱/工兵）按 25 的固定速度碾碎掩体，只拖延 2~3 秒
        if (e.atkCd <= 0) { e.atkCd = 1.2; damageCover(blocked, cfg.damage > 0 ? cfg.damage : 25); }
      } else if (isHunter) {
        // 猎手：主动追玩家（不追核心）
        const toP = tmpV.subVectors(S.player.pos, e.pos);
        toP.y = 0;
        const dp = toP.length();
        if (dp > hCfg.range - 0.2) {
          if (dp > 0.001) { toP.normalize(); e.pos.addScaledVector(toP, cfg.speed * (e.frozen > 0 ? 0 : e.slow > 0 ? 0.55 : 1) * dt); }
        } else {
          e.atkCd -= dt;
          if (e.atkCd <= 0 && !S.player.down && !S.player.soul) {
            e.atkCd = hCfg.cooldown;
            damagePlayer(cfg.damage);
            disarmPlayer(hCfg.debuffDur);
          }
        }
      } else if (isBreaker) {
        // P2 破塔者：只锁最近未死的塔，走到 atkRange 内停下拆塔；塔死换下一座
        let tw = null, bd = Infinity;
        for (const t of S.towers) {
          if (t.dead) continue;
          const d = e.pos.distanceTo(t.pos);
          if (d < bd) { bd = d; tw = t; }
        }
        const spd = cfg.speed * (e.frozen > 0 ? 0 : e.slow > 0 ? 0.55 : 1);
        if (tw) {
          const ar = cfg.atkRange || 1.7;
          if (bd > ar) {
            const dir = tmpV.subVectors(tw.pos, e.pos); dir.y = 0;
            if (dir.lengthSq() > 1e-6) { dir.normalize(); e.pos.addScaledVector(dir, spd * dt); }
          } else {
            e.atkCd -= dt;
            if (e.atkCd <= 0) {
              e.atkCd = cfg.atkCd || 1.2;
              tw.hp -= cfg.damage;
              e.atkAnim = 1;
              FX.spark(tw.pos.clone().setY(1.2), 0xff7a3d, 5);
              if (tw.hp <= 0) destroyTower(tw);
            }
          }
        } else {
          // 场上没塔：兜底走向核心，否则这一波永远清不完
          const toCore = tmpV.set(0, e.pos.y, 0).sub(e.pos);
          if (toCore.length() > 4.5) { toCore.normalize(); e.pos.addScaledVector(toCore, spd * dt); }
          else { e.reached = true; e.atkCd -= dt; if (e.atkCd <= 0) { e.atkCd = 1.5; damageCore(cfg.damage); } }
        }
      } else if (isBomber) {
        // P2 自爆虫：贴到核心/玩家/任一塔的 trigger 内 → 预警 warn 秒 → 范围爆炸自毁
        const ex = cfg.explode;
        let near = e.pos.length() < 4.5 + ex.trigger;
        if (!near && e.pos.distanceTo(S.player.pos) < ex.trigger) near = true;
        if (!near) {
          for (const t of S.towers) {
            if (!t.dead && e.pos.distanceTo(t.pos) < ex.trigger) { near = true; break; }
          }
        }
        if (near || e.fuseArmed) {
          if (!e.fuseArmed) { e.fuseArmed = true; e.fuse = ex.warn; SFX.deny(); }
          e.fuse -= dt;
          if (e.fuse <= 0) { bomberExplode(e); continue; }
        } else {
          const toCore = tmpV.set(0, e.pos.y, 0).sub(e.pos);
          if (toCore.length() > 4.5) { toCore.normalize(); e.pos.addScaledVector(toCore, cfg.speed * dt); }
        }
      } else if (e.type === 'drone') {
        // P16 无人机：飞到玩家上方俯冲，进入 trigger 自爆；玩家倒地则改撞核心
        const ex = cfg.explode;
        const canHit = !S.player.down && !S.player.soul;
        const tx = canHit ? S.player.pos.x : 0, tz = canHit ? S.player.pos.z : 0;
        const fl = Math.hypot(tx - e.pos.x, tz - e.pos.z);
        if (e.fuseArmed) {
          e.fuse -= dt;
          if (e.fuse <= 0) { bomberExplode(e); continue; }
        } else if (fl < ex.trigger) {
          e.fuseArmed = true; e.fuse = ex.warn; SFX.deny();
        } else {
          const spd = cfg.speed * (e.frozen > 0 ? 0 : e.slow > 0 ? 0.55 : 1);
          stepToward(e, tx, tz, spd, dt);
          // 越近越低：巡航 5.5 米压到 2 米，视觉上是俯冲而不是平移
          const wantY = 2.0 + Math.max(0, Math.min(1, (fl - 2) / 14)) * 3.5;
          e.pos.y += (wantY - e.pos.y) * Math.min(1, dt * 3);
        }
      } else if (e.type === 'dropod') {
        // P16 空投舱：缓慢走向核心；每 6 秒在玩家周围投 3 只虫群
        const sm = cfg.summon;
        e.summonT -= dt;
        if (e.summonT <= 0) {
          e.summonT = sm.every;
          const canHit = !S.player.down && !S.player.soul;
          const bx = canHit ? S.player.pos.x : 0, bz = canHit ? S.player.pos.z : 0;
          for (let si = 0; si < sm.count; si++) {
            const a = rand(0, Math.PI * 2), rr = rand(sm.radius[0], sm.radius[1]);
            spawnEnemyAt(sm.type, V3(bx + Math.cos(a) * rr, 1, bz + Math.sin(a) * rr));
          }
          FX.ring(V3(e.pos.x, 0.6, e.pos.z), 3.4, 0xff8a3a, 0.5);
          SFX.deny();
        }
        const spd = cfg.speed * (e.frozen > 0 ? 0 : e.slow > 0 ? 0.55 : 1);
        stepToward(e, 0, 0, spd, dt);
      } else if (e.type === 'scavenger') {
        // P16 拾荒者：走向核心，速度吃「场上死了几只怪」的叠层（叠层在 killEnemy 里加）
        const sc = cfg.scavenge;
        const spd = cfg.speed * (1 + sc.spdPer * (e.scavStack || 0)) * (e.frozen > 0 ? 0 : e.slow > 0 ? 0.55 : 1);
        const d = stepToward(e, 0, 0, spd, dt);
        if (d < 4.5) {
          e.reached = true;
          e.atkCd -= dt;
          if (e.atkCd <= 0) { e.atkCd = 1.5; damageCore(cfg.damage); FX.ring(V3(0, 0, 0), 3, 0xff4455, 0.4); }
        }
      } else if (e.type === 'sentry') {
        // P16 废铁炮台：站桩不动，每 2.5 秒朝玩家打一发曳光弹（0.35 秒飞行，能躲）
        const rg = cfg.ranged;
        e.shootT -= dt;
        const canHit = !S.player.down && !S.player.soul;
        if (e.shootT <= 0 && canHit && e.pos.distanceTo(S.player.pos) < rg.range) {
          e.shootT = rg.every;
          e.atkAnim = 1;
          const from = V3(e.pos.x, e.pos.y + 2.0, e.pos.z);
          const to = S.player.pos.clone();
          to.y = 1.2;
          spawnEBullet(from, to, { dmg: cfg.damage, dur: 0.35, color: 0xffd24a });
          FX.spark(from, 0xffd24a, 6);
          SFX.shoot('rifle');
        }
      } else if (e.type === 'slag') {
        // P16 熔渣巨像：锁最近塔撞过去；撞到塔 → 塔掉血 + 玩家被震退
        const spd = cfg.speed * (e.frozen > 0 ? 0 : e.slow > 0 ? 0.55 : 1);
        const ram = cfg.ram;
        let tw = null, bd = Infinity;
        for (const t of S.towers) {
          if (t.dead) continue;
          const d = e.pos.distanceTo(t.pos);
          if (d < bd) { bd = d; tw = t; }
        }
        if (tw) {
          if (bd > cfg.atkRange) stepToward(e, tw.pos.x, tw.pos.z, spd, dt);
          else {
            e.atkCd -= dt;
            if (e.atkCd <= 0) {
              e.atkCd = cfg.atkCd;
              tw.hp -= cfg.damage;
              e.atkAnim = 1;
              FX.spark(tw.pos.clone().setY(1.2), 0xff7a3d, 14);
              FX.ring(V3(tw.pos.x, 0.4, tw.pos.z), ram.radius, 0xff6a1a, 0.5);
              if (Math.hypot(S.player.pos.x - tw.pos.x, S.player.pos.z - tw.pos.z) < ram.radius) {
                damagePlayer(ram.damage);
                knockPlayer(tw.pos.x, tw.pos.z, ram.knock);
              }
              JFX.shakeAt(4);
              if (tw.hp <= 0) destroyTower(tw);
            }
          }
        } else {
          // 无塔兜底砸核心，否则这一波清不完
          const d = stepToward(e, 0, 0, spd, dt);
          if (d < 4.5) { e.atkCd -= dt; if (e.atkCd <= 0) { e.atkCd = 1.6; damageCore(cfg.damage); } }
        }
      } else if (e.type === 'driller') {
        // P16 钻地虫：地下潜行（塔选不中、子弹打不到），到核心 10 米内钻出并震退玩家
        const bur = cfg.burrow;
        const spd = cfg.speed * (e.frozen > 0 ? 0 : e.slow > 0 ? 0.55 : 1);
        const d = stepToward(e, 0, 0, spd, dt);
        if (e.burrowed && d < bur.surfRange) {
          e.burrowed = false;
          e.atkCd = 1.0;
          FX.ring(V3(e.pos.x, 0.4, e.pos.z), 4.2, 0xff8a2a, 0.6);
          FX.spark(V3(e.pos.x, 0.5, e.pos.z), 0x8a5a2a, 16);
          JFX.shakeAt(5);
          if (Math.hypot(S.player.pos.x - e.pos.x, S.player.pos.z - e.pos.z) < 5) knockPlayer(e.pos.x, e.pos.z, bur.knock);
          SFX.hit();
        }
        if (!e.burrowed && d < 4.5) {
          e.reached = true;
          e.atkCd -= dt;
          if (e.atkCd <= 0) { e.atkCd = 1.5; damageCore(cfg.damage); FX.ring(V3(0, 0, 0), 3, 0xff4455, 0.4); }
        }
      } else if (e.type === 'forge') {
        // P16 熔炉守卫：站在 16 米外掷熔岩弹（落点预警 0.7 秒，落地留熔岩池）
        const lb = cfg.lob;
        const spd = cfg.speed * (e.frozen > 0 ? 0 : e.slow > 0 ? 0.55 : 1);
        if (Math.hypot(e.pos.x, e.pos.z) > lb.range) stepToward(e, 0, 0, spd, dt);
        e.lobT -= dt;
        if (e.lobT <= 0 && !S.player.down && !S.player.soul) {
          e.lobT = lb.every;
          e.atkAnim = 1;
          const from = V3(e.pos.x, e.pos.y + 2.2, e.pos.z);
          const to = S.player.pos.clone();
          to.y = 0.5;
          spawnEBullet(from, to, { dmg: lb.damage, dur: lb.warn, hazard: lb.hazard,
            radius: lb.radius, color: 0xff6a1a, warn: true, arc: true });
          SFX.deny();
        }
      } else if (e.type === 'boss_scrapper') {
        // P17 拾荒巨兽：三阶段行为全在本函数里（不吃 CFG.boss 的 AOE/免疫）
        updateScrapper(e, dt, cfg);
      } else if (e.type === 'boss_airtower') {
        // P17 空港塔台：原地不动，探照 / 跑道轰炸 / 破舱召唤
        updateAirTower(e, dt, cfg);
      } else if (e.type === 'boss_dropship') {
        // P17 断翼运载机：悬停投兵 / 掠射 / 砸地
        updateDropship(e, dt, cfg);
      } else if (e.type === 'boss' && e.bossKind === 'breaker') {
        // D2 拆塔型：锁定最近未死的塔，走到攻击距离内拆塔；无塔兜底走向核心
        const K = CFG.boss.kinds.breaker;
        const spd = cfg.speed * K.speedMul * (e.frozen > 0 ? 0 : e.slow > 0 ? 0.55 : 1);
        let tw = null, bd = Infinity;
        for (const t of S.towers) {
          if (t.dead) continue;
          const d = e.pos.distanceTo(t.pos);
          if (d < bd) { bd = d; tw = t; }
        }
        if (tw) {
          if (bd > K.atkRange) {
            const dir = tmpV.subVectors(tw.pos, e.pos); dir.y = 0;
            if (dir.lengthSq() > 1e-6) { dir.normalize(); e.pos.addScaledVector(dir, spd * dt); }
          } else {
            e.atkCd -= dt;
            if (e.atkCd <= 0) {
              e.atkCd = K.atkCd;
              tw.hp -= cfg.damage;
              e.atkAnim = 1;
              FX.spark(tw.pos.clone().setY(1.2), 0xff7a3d, 8);
              if (tw.hp <= 0) destroyTower(tw);
            }
          }
        } else {
          // P10：拆塔型 BOSS 场上无塔也不砸核心 —— 转去追人
          const canHit = !S.player.down && !S.player.soul;
          const toP = tmpV.subVectors(S.player.pos, e.pos); toP.y = 0;
          const dp = toP.length();
          if (canHit && dp > 3.2) { if (dp > 0.001) { toP.normalize(); e.pos.addScaledVector(toP, spd * dt); } }
          else if (canHit) {
            e.atkCd -= dt;
            if (e.atkCd <= 0) { e.atkCd = K.atkCd; damagePlayer(cfg.damage); e.atkAnim = 1; }
          }
          // 玩家也倒地：原地蓄力（AOE 由 updateBoss 驱动），不再碰核心
        }
      } else if (e.type === 'boss' && e.bossKind === 'chaser') {
        // D2 追击型：追玩家；P10b 攻击范围内有塔就优先拆塔
        const K = CFG.boss.kinds.chaser;
        const spd = cfg.speed * K.speedMul * (1 + (CFG.boss.speedPerPhase || 0) * (e.phase || 0))
          * (e.frozen > 0 ? 0 : e.slow > 0 ? 0.55 : 1);
        const near = bossTowerInReach(e, K.atkRange + 1.0);       // 优先目标：够得着的塔
        if (near) {
          if (near.d > K.atkRange) {
            const dir = tmpV.subVectors(near.tw.pos, e.pos); dir.y = 0;
            if (dir.lengthSq() > 1e-6) { dir.normalize(); e.pos.addScaledVector(dir, spd * dt); }
          } else {
            e.atkCd -= dt;
            if (e.atkCd <= 0) {
              e.atkCd = K.atkCd;
              near.tw.hp -= cfg.damage;
              e.atkAnim = 1;
              FX.spark(near.tw.pos.clone().setY(1.2), 0xff7a3d, 8);
              if (near.tw.hp <= 0) destroyTower(near.tw);
            }
          }
        } else if (!S.player.down && !S.player.soul) {
          const toP = tmpV.subVectors(S.player.pos, e.pos);
          toP.y = 0;
          const dp = toP.length();
          if (dp > K.atkRange - 0.2) {
            if (dp > 0.001) { toP.normalize(); e.pos.addScaledVector(toP, spd * dt); }
          } else {
            e.atkCd -= dt;
            if (e.atkCd <= 0) {
              e.atkCd = K.atkCd;
              damagePlayer(cfg.damage);
              e.atkAnim = 1;
            }
          }
        } else {
          // P10：玩家倒地/离魂时不砸核心 —— 转去拆塔；没塔就原地（AOE 会替它清场）
          let tw2 = null, bd2 = Infinity;
          for (const t of S.towers) {
            if (t.dead) continue;
            const d = e.pos.distanceTo(t.pos);
            if (d < bd2) { bd2 = d; tw2 = t; }
          }
          if (tw2) {
            if (bd2 > K.atkRange) {
              const dir = tmpV.subVectors(tw2.pos, e.pos); dir.y = 0;
              if (dir.lengthSq() > 1e-6) { dir.normalize(); e.pos.addScaledVector(dir, spd * dt); }
            } else {
              e.atkCd -= dt;
              if (e.atkCd <= 0) { e.atkCd = K.atkCd; tw2.hp -= cfg.damage; e.atkAnim = 1; if (tw2.hp <= 0) destroyTower(tw2); }
            }
          }
        }
      } else if (e.type === 'boss') {
        // P10 通用 BOSS（孵化者 / 无 kind 原版）：追人，绝不砸核心
        const K = e.bossKind ? CFG.boss.kinds[e.bossKind] : null;
        const ph = e.phase || 0;
        const spd = cfg.speed * (K && K.speedMul ? K.speedMul : 1)
          * (1 + (CFG.boss.speedPerPhase || 0) * ph)          // 阶段越后越快，防风筝
          * (e.frozen > 0 ? 0 : e.slow > 0 ? 0.55 : 1);
        const canHit = !S.player.down && !S.player.soul;
        const toP = tmpV.subVectors(S.player.pos, e.pos); toP.y = 0;
        const dp = toP.length();
        const reach = (K && K.atkRange) || 3.4;
        const near = bossTowerInReach(e, reach + 1.0);           // P10b：够得着的塔优先
        if (near) {
          if (near.d > reach) {
            const dir = tmpV.subVectors(near.tw.pos, e.pos); dir.y = 0;
            if (dir.lengthSq() > 1e-6) { dir.normalize(); e.pos.addScaledVector(dir, spd * dt); }
          } else {
            e.atkCd -= dt;
            if (e.atkCd <= 0) {
              e.atkCd = (K && K.atkCd) || 1.4;
              near.tw.hp -= cfg.damage;
              e.atkAnim = 1;
              FX.spark(near.tw.pos.clone().setY(1.2), 0xff7a3d, 8);
              if (near.tw.hp <= 0) destroyTower(near.tw);
            }
          }
        } else if (canHit) {
          if (dp > reach) { if (dp > 0.001) { toP.normalize(); e.pos.addScaledVector(toP, spd * dt); } }
          else {
            e.atkCd -= dt;
            if (e.atkCd <= 0) { e.atkCd = (K && K.atkCd) || 1.5; damagePlayer(cfg.damage); e.atkAnim = 1; }
          }
        } else {
          // 玩家倒了：拆最近的塔，没塔就原地憋 AOE
          let tw2 = null, bd2 = Infinity;
          for (const t of S.towers) {
            if (t.dead) continue;
            const d = e.pos.distanceTo(t.pos);
            if (d < bd2) { bd2 = d; tw2 = t; }
          }
          if (tw2) {
            if (bd2 > 2.6) {
              const dir = tmpV.subVectors(tw2.pos, e.pos); dir.y = 0;
              if (dir.lengthSq() > 1e-6) { dir.normalize(); e.pos.addScaledVector(dir, spd * dt); }
            } else {
              e.atkCd -= dt;
              if (e.atkCd <= 0) { e.atkCd = 1.4; tw2.hp -= cfg.damage; e.atkAnim = 1; if (tw2.hp <= 0) destroyTower(tw2); }
            }
          }
        }
      } else {
        const toCore = tmpV.set(0, e.pos.y, 0).sub(e.pos);
        const dist = toCore.length();
        if (dist > 4.5) {
          toCore.normalize();
          const spd = cfg.speed * (e.frozen > 0 ? 0 : e.slow > 0 ? 0.55 : 1) * (e.type === 'boss' && e.immune ? 1.15 : 1);
          e.pos.addScaledVector(toCore, spd * dt);
        } else {
          e.reached = true;
          e.atkCd -= dt;
          if (e.atkCd <= 0) {
            e.atkCd = 1.5;
            damageCore(cfg.damage);
            FX.ring(V3(0, 0, 0), 3, 0xff4455, 0.4);
          }
        }
        // 攻击附近玩家 / 队友 / 塔（T21：塔会掉血，队友的维修才有真实作用）
        e.atkCd -= dt;
        if (e.atkCd <= 0 && !cfg.flying) {
          const dp = e.pos.distanceTo(S.player.pos);
          const da = e.pos.distanceTo(S.ally.pos);
          let tw = null;
          const chip = CFG.ai.towerChip;
          if (chip && chip.radius > 0) {
            for (const t of S.towers) {
              if (!t.dead && e.pos.distanceTo(t.pos) < chip.radius) { tw = t; break; }
            }
          }
          if (tw) {
            tw.hp -= Math.max(1, cfg.damage * (chip ? chip.mul : 0.5));
            e.atkCd = 1.2;
            FX.spark(tw.pos.clone().setY(1.2), 0xffb060, 4);
            if (tw.hp <= 0) destroyTower(tw);
          }
          else if (dp < 2.6 && !S.player.down && !S.player.soul) { damagePlayer(cfg.damage); e.atkCd = 1.4; e.atkAnim = 1; }
          else if (da < 2.6 && !S.ally.down) { damageAlly(cfg.damage); e.atkCd = 1.4; e.atkAnim = 1; }
        }
      }

      // 地面单位随古堡台座抬高（飞行怪不受影响）
      if (!cfg.flying && window.Castle && Castle.groundY) e.pos.y = Castle.groundY(e.pos.x, e.pos.z);
      e.mesh.position.copy(e.pos);
      // P16 钻地虫潜行：模型压进地下，只留隆起的土脊 + 一点抖动
      if (e.type === 'driller' && e.burrowed) e.mesh.position.y -= 0.55 + Math.sin(now * 9 + e.seed) * 0.06;
      if (cfg.flying) e.mesh.position.y += Math.sin(now * 3 + e.seed) * 0.35;
      updateEnemyHitVisual(e, dt);        // T16B：闪白/击退/形变（只动 mesh，不动 e.pos）
      // P2：新怪朝向行进方向 —— 护盾弧面、撞角、颚部才有意义（放在形变之后，免得被 scale 重置覆盖）
      // BOSS 也必须转：之前只对 variant 生效，巨兽追击时看起来像整体平移
      if (e.variant || e.type === 'boss' || TURN_TYPES[e.type]) {
        const dx = e.pos.x - px0, dz = e.pos.z - pz0;
        if (dx * dx + dz * dz > 1e-8) e.yaw = Math.atan2(dx, dz);
        e.mesh.rotation.y = e.yaw;
        // 自爆虫：引信期间膨胀脉动，给玩家 0.4 秒的反应窗
        if (e.type === 'bomber' && e.fuseArmed) {
          const w = (e.cfg.explode && e.cfg.explode.warn) || 0.4;
          const kk = 1 - Math.max(0, e.fuse) / w;
          e.mesh.scale.setScalar(e.cfg.scale * (1 + 0.38 * kk + 0.05 * Math.sin(now * 42)));
        }
      }
      syncProxies(e);
      // 动画：腿摆动 / 翅膀扇动 / 攻击前冲预备
      const anim = e.mesh.userData.anim;
      if (anim) anim.rotation.y = Math.sin(now * (cfg.flying ? 12 : 7) + e.seed) * (cfg.flying ? 0.5 : 0.16);
      if (e.type === 'flyer') anim.rotation.z = Math.sin(now * 12 + e.seed) * 0.4;
      if (e.atkAnim > 0) {                       // T22：出手瞬间上身向前一探
        e.atkAnim = Math.max(0, e.atkAnim - dt * 3);
        const eb = e.mesh.userData.body;
        if (eb) eb.rotation.x = -e.atkAnim * CFG.anim.enemy.lunge;
      }
      /* Boss 抡臂砸地：AOE 预警 2 秒里把双臂举过头，落点瞬间砸下，然后回位 */
      const arms = e.mesh.userData.arms;
      if (arms) {
        const casting = S.bossAoe && S.bossAoe.owner === e;
        const slamT = e.aoeSlam || 0;
        let target = 0;
        if (casting) {
          const p = 1 - Math.max(0, S.bossAoe.t) / Math.max(0.001, S.bossAoe.total);
          target = -1.35 * (0.26 + 0.74 * p);           // 0.26 → 1.00 的举臂进度
        } else if (slamT > 0) {
          target = -0.45;                                // 砸到身前
          e.aoeSlam = Math.max(0, slamT - dt);
        } else if (e.armTarget !== undefined) {
          target = e.armTarget;                          // P17 拾荒巨兽：投掷时举臂（-1.5 → 0）
          /* glb 版没有分件，整只绕髋旋转，同样弧度会前倾到贴地，收敛到 30%（≈26°） */
          if (e.mesh && e.mesh.userData.arms && e.mesh.userData.arms.single) target *= 0.30;
        }
        const k = Math.min(1, dt * 13);
        e.armAngle = (e.armAngle || 0) + (target - (e.armAngle || 0)) * k;
        if (window.Models && Models.poseBossArms) Models.poseBossArms(e.mesh, e.armAngle);
        const eb2 = e.mesh.userData.body;
        if (eb2) {
          if (casting) {
            const p = 1 - Math.max(0, S.bossAoe.t) / Math.max(0.001, S.bossAoe.total);
            eb2.rotation.x = -0.20 * p;                  // 蓄力后仰
          } else if (slamT > 0) {
            eb2.rotation.x = 0.22 * Math.min(1, slamT / 0.55);   // 砸下前压
          } else {
            eb2.rotation.x *= 0.86;                      // 松手回位
          }
        }
      }

      /* BOSS 步态：两条腿反相绕髋前后摆，重心随步伐起伏；停下时腿回位 */
      if (arms && arms.legL && arms.legR && window.Models && Models.poseBossLegs) {
        const moved = Math.hypot(e.pos.x - px0, e.pos.z - pz0);
        const want = moved > 0.0015 ? 1 : 0;
        e.walkAmp = (e.walkAmp || 0) + (want - (e.walkAmp || 0)) * Math.min(1, dt * 7);
        if (e.walkAmp > 0.002) {
          e.walkT = (e.walkT || 0) + dt * 5.6;
          const sw = Math.sin(e.walkT + e.seed);
          // 摆幅压到 0.16：外层还有 CFG.enemies.boss.scale(2.3) 的放大，
          // 幅度过大会让腿端位移到 1 米量级，看起来像在劈叉
          const amp = 0.16 * e.walkAmp;
          Models.poseBossLegs(e.mesh, sw * amp, -sw * amp);
          // 迈步时重心上抬：两条腿各抬一次，所以是 2 倍频
          e.mesh.position.y += Math.abs(sw) * 0.05 * e.walkAmp;
        } else {
          Models.poseBossLegs(e.mesh, 0, 0);
        }
      }

      // 灼烧
      if (e.burnT > 0) {
        e.burnT -= dt;
        damageEnemy(e, e.burn * dt, 'burn');
      }
      if (e.slow > 0) e.slow -= dt;
      if (e.shieldFlash > 0) e.shieldFlash -= dt;   // P2：护盾受击高亮

      // 血条
      const hurt = e.hp < e.maxHp;
      e.barBg.visible = hurt; e.barFg.visible = hurt;
      if (hurt) {
        e.barBg.position.copy(e.pos); e.barBg.position.y += cfg.flying ? 1.3 : 2.5 * cfg.scale;
        e.barFg.position.copy(e.barBg.position); e.barFg.position.z += 0.02;
        e.barFg.scale.x = Math.max(0.01, e.hp / e.maxHp);
        e.barFg.position.x = e.barBg.position.x - (1 - e.barFg.scale.x) * 0.7 * cfg.scale;
        e.barBg.lookAt(camera.position); e.barFg.lookAt(camera.position);
      }
    }
  }

  // P2/P16 自爆：范围伤害（玩家/队友/塔/核心）+ 自毁。
  // 自毁不算击杀，所以不走 killEnemy —— 否则会误给建材、误触发击杀顿帧。
  // P16：判定改成「水平距离」—— 无人机在 5~7 米高空引爆时，3D 距离会把半径 3.5 的爆炸判成空爆。
  function bomberExplode(e) {
    const ex = (e.cfg && e.cfg.explode) || { radius: 3, damage: 35 };
    const p = e.pos;
    const R = ex.radius;
    FX.ring(V3(p.x, 0.4, p.z), R, 0xffb040, 0.6);
    FX.spark(p, 0xffb040, 18);
    SFX.hit();
    const flat = (o) => Math.hypot(o.x - p.x, o.z - p.z);
    if (flat(S.player.pos) < R && !S.player.down && !S.player.soul) damagePlayer(ex.damage);
    if (flat(S.ally.pos) < R && !S.ally.down) damageAlly(ex.damage);
    if (Math.hypot(p.x, p.z) < R + 4.5) damageCore(ex.damage);
    for (const t of S.towers.slice()) {
      if (t.dead) continue;
      if (flat(t.pos) < R) {
        t.hp -= ex.damage;
        FX.spark(t.pos.clone().setY(1.2), 0xffb060, 6);
        if (t.hp <= 0) destroyTower(t);
      }
    }
    // P16：工兵炸完留燃烧区
    if (e.cfg && e.cfg.hazard) spawnHazard(p.x, p.z, e.cfg.hazard);
    // P16：火种连锁 —— 引爆半径内其他火种
    if (e.cfg && e.cfg.chain) chainDetonate(e);
    e.dead = true;
    scene.remove(e.mesh, e.barBg, e.barFg);
    dropProxies(e);
    if (e.mats) { for (const m of e.mats) m.dispose(); e.mats = null; }
  }

  // ===== P16：地面危害池（工兵燃烧区 / 熔岩爬虫 / 熔炉守卫落点）=====
  // 共用一套：地面圆盘 + 每 tick 对玩家/队友/塔结算 dps。核心免疫（核心已经被打得够惨）。
  // 联机不生成：服务端不模拟地表伤害，双端会立刻不同步 —— 单机才有完整机制。
  const HAZARD_GEO = {};
  function hazardGeo(r) {
    const k = r.toFixed(2);
    if (!HAZARD_GEO[k]) HAZARD_GEO[k] = new T.CircleGeometry(r, 22);
    return HAZARD_GEO[k];
  }
  function spawnHazard(x, z, kind) {
    if (S.net.active) return null;
    const H = (CFG.hazard && CFG.hazard[kind]) || CFG.hazard.burn;
    const mesh = new T.Mesh(hazardGeo(H.radius), new T.MeshBasicMaterial({
      color: H.color, transparent: true, opacity: 0.4, side: T.DoubleSide, depthWrite: false
    }));
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(x, 0.06, z);
    scene.add(mesh);
    const h = { x, z, r: H.radius, dps: H.dps, life: H.life, max: H.life, kind, mesh, tickAcc: 0 };
    S.hazards.push(h);
    return h;
  }

  // 敌方弹丸：sentry 的直线曳光弹（hazard=null）/ forge 的抛射熔岩弹（hazard='lava'）
  const EBULLET_GEO = new T.SphereGeometry(0.18, 6, 4);
  function spawnEBullet(from, to, opts) {
    opts = opts || {};
    const mesh = new T.Mesh(EBULLET_GEO, new T.MeshBasicMaterial({ color: opts.color || 0xffd24a }));
    mesh.position.copy(from);
    scene.add(mesh);
    let warnRing = null;
    if (opts.warn) {
      warnRing = new T.Mesh(hazardGeo(opts.radius || 3.2), new T.MeshBasicMaterial({
        color: 0xff3a1a, transparent: true, opacity: 0.34, side: T.DoubleSide, depthWrite: false
      }));
      warnRing.rotation.x = -Math.PI / 2;
      warnRing.position.set(to.x, 0.07, to.z);
      scene.add(warnRing);
    }
    const b = {
      from: from.clone(), to: to.clone(), t: 0, dur: opts.dur || 0.35, mesh, warnRing,
      dmg: opts.dmg || 8, radius: opts.radius || 0, hazard: opts.hazard || null, arc: !!opts.arc
    };
    S.ebullets.push(b);
    return b;
  }

  // 火种连锁：按 0.06 秒间隔依次引爆，形成一条"炸开的链"（不递归，避免爆栈）
  const chainQueue = [];
  function chainDetonate(e) {
    const R = (e.cfg.chain && e.cfg.chain.radius) || 4;
    FX.ring(V3(e.pos.x, 0.4, e.pos.z), R, 0xff8a2a, 0.35);
    for (const o of S.enemies) {
      if (o.dead || o === e || !o.cfg.chain || o.__chained) continue;
      if (Math.hypot(o.pos.x - e.pos.x, o.pos.z - e.pos.z) > R) continue;
      o.__chained = true;
      chainQueue.push({ e: o, t: 0.06 + Math.random() * 0.05 });
    }
  }

  // 清掉所有地面危害 / 在飞的敌方弹丸 / 待引爆的连锁（开局与收关都调）
  function clearHazards() {
    for (const h of S.hazards) { scene.remove(h.mesh); h.mesh.material.dispose(); }
    S.hazards.length = 0;
    for (const b of S.ebullets) {
      scene.remove(b.mesh);
      b.mesh.material.dispose();
      if (b.warnRing) { scene.remove(b.warnRing); b.warnRing.material.dispose(); }
    }
    S.ebullets.length = 0;
    chainQueue.length = 0;
  }

  function updateHazards(dt) {
    if (hazardHurtCd > 0) hazardHurtCd -= dt;
    // ① 地面危害
    for (let i = S.hazards.length - 1; i >= 0; i--) {
      const h = S.hazards[i];
      h.life -= dt;
      if (h.life <= 0) {
        scene.remove(h.mesh);
        h.mesh.material.dispose();
        S.hazards.splice(i, 1);
        continue;
      }
      h.mesh.material.opacity = 0.16 + 0.24 * Math.min(1, h.life / 0.8);
      h.tickAcc += dt;
      if (h.tickAcc < CFG.hazard.tick) continue;
      h.tickAcc -= CFG.hazard.tick;
      const dmg = h.dps * CFG.hazard.tick;
      const pl = S.player, al = S.ally;
      if (!pl.down && !pl.soul && Math.hypot(pl.pos.x - h.x, pl.pos.z - h.z) < h.r) hazardHurtPlayer(dmg);
      if (!al.down && Math.hypot(al.pos.x - h.x, al.pos.z - h.z) < h.r) damageAlly(dmg);
      for (const t of S.towers) {
        if (t.dead) continue;
        if (Math.hypot(t.pos.x - h.x, t.pos.z - h.z) < h.r + 0.4) {
          t.hp -= dmg;
          if (t.hp <= 0) destroyTower(t);
        }
      }
    }
    // ② 敌方弹丸
    for (let i = S.ebullets.length - 1; i >= 0; i--) {
      const b = S.ebullets[i];
      b.t += dt;
      const k = Math.min(1, b.t / b.dur);
      b.mesh.position.lerpVectors(b.from, b.to, k);
      if (b.arc) b.mesh.position.y += Math.sin(k * Math.PI) * 3.2;
      if (b.warnRing) b.warnRing.material.opacity = 0.14 + 0.28 * (1 - k);
      if (k < 1) continue;
      scene.remove(b.mesh);
      b.mesh.material.dispose();
      if (b.warnRing) { scene.remove(b.warnRing); b.warnRing.material.dispose(); }
      const p = b.to;
      const flatP = Math.hypot(S.player.pos.x - p.x, S.player.pos.z - p.z);
      const flatA = Math.hypot(S.ally.pos.x - p.x, S.ally.pos.z - p.z);
      if (b.hazard) {
        FX.ring(V3(p.x, 0.3, p.z), b.radius || 3.2, 0xff6a1a, 0.55);
        if (flatP < (b.radius || 3.2) && !S.player.down && !S.player.soul) damagePlayer(b.dmg);
        if (flatA < (b.radius || 3.2) && !S.ally.down) damageAlly(b.dmg);
        spawnHazard(p.x, p.z, b.hazard);
      } else {
        FX.spark(V3(p.x, 1.2, p.z), 0xffd24a, 5);
        if (flatP < 1.7 && !S.player.down && !S.player.soul) damagePlayer(b.dmg);
        if (flatA < 1.7 && !S.ally.down) damageAlly(b.dmg);
      }
      S.ebullets.splice(i, 1);
    }
    // ③ 火种连锁队列
    for (let i = chainQueue.length - 1; i >= 0; i--) {
      chainQueue[i].t -= dt;
      if (chainQueue[i].t > 0) continue;
      const o = chainQueue[i].e;
      chainQueue.splice(i, 1);
      if (o && !o.dead) bomberExplode(o);
    }
  }

  // 干净的"朝目标走一步"：返回走完后的水平距离（新怪统一用它，别各写一份向量数学）
  function stepToward(e, tx, tz, spd, dt) {
    const dx = tx - e.pos.x, dz = tz - e.pos.z;
    const d = Math.hypot(dx, dz);
    if (d < 1e-4) return 0;
    const k = Math.min(d, spd * dt) / d;
    e.pos.x += dx * k;
    e.pos.z += dz * k;
    return d - Math.min(d, spd * dt);
  }

  // 把玩家沿「远离 (fx,fz)」方向推开 dist 米（巨像撞击 / 钻地虫钻出）
  function knockPlayer(fx, fz, dist) {
    const p = S.player;
    if (p.down || p.soul) return;
    const dx = p.pos.x - fx, dz = p.pos.z - fz;
    const d = Math.hypot(dx, dz) || 1;
    p.pos.x += dx / d * dist;
    p.pos.z += dz / d * dist;
    const r = Math.hypot(p.pos.x, p.pos.z);
    const maxR = CFG.mapRadius - 3;
    if (r > maxR) { p.pos.x *= maxR / r; p.pos.z *= maxR / r; }
    JFX.shakeAt(2.5);
  }

  // ===== 联机（T07）：服务器权威 =====
  // T08：投放失败的中文提示
  const REJECT_TEXT = {
    OnCooldown: '放置冷却中',
    NotInHand: '手牌里没有这座塔',
    OverCap: '场上已达上限',
    TooFarFromPlayer: '距离太远（上限 12 米）',
    InvalidGround: '这里不能放塔',
    Timeout: '服务器未响应，投放失败'
  };
  const netGhosts = {};

  function setGhostVisual(tw, on) {
    tw.mesh.traverse(o => {
      if (!o.isMesh || !o.material) return;
      o.material = o.material.clone();
      o.material.transparent = true;
      o.material.opacity = on ? 0.42 : 1;
      o.material.depthWrite = !on;
      if (on) o.material.color && o.material.color.setHex(0x7ce8ff);
    });
  }

  function requestPlaceTower(type, pos) {
    const reqId = 'r' + (++S.net.seq);
    const tw = placeTower(type, pos, 'player');
    if (!tw) return null;
    tw.ghost = true; tw.reqId = reqId;
    setGhostVisual(tw, true);
    netGhosts[reqId] = tw;
    Net.send({ type: 'placeTower', reqId, towerType: type,
      x: +pos.x.toFixed(2), z: +pos.z.toFixed(2), yaw: +(S.player.yaw || 0).toFixed(2) });
    // 3 秒未回应 → 按拒绝处理
    setTimeout(() => { if (netGhosts[reqId]) rejectGhost(reqId, 'Timeout'); }, 3000);
    return tw;
  }

  function rejectGhost(reqId, reason) {
    const tw = netGhosts[reqId];
    if (!tw) return;
    delete netGhosts[reqId];
    tw.dead = true;
    scene.remove(tw.mesh);
    const i = S.towers.indexOf(tw);
    if (i >= 0) S.towers.splice(i, 1);
    SFX.deny();
    toast(REJECT_TEXT[reason] || ('投放失败：' + reason), 2000);
  }

  // ===== 联机 UI =====
  function setNetStatus(text, kind) {
    const el = $('netStatus');
    if (!el) return;
    el.textContent = text || '';
    el.className = 'net-status' + (kind ? ' ' + kind : '');
  }

  function fallbackCopy(text, done) {
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
      if (done) done();
    } catch (_) {
      setNetStatus('复制失败，请手动记下房间号：' + text, 'err');
    }
  }

  function showRoomCode(code) {
    const box = $('roomBox'), txt = $('roomCodeTxt'), st = $('roomState');
    if (txt) txt.textContent = code;
    if (box) box.classList.remove('hidden');
    if (st) { st.textContent = '等待队友加入…（把房号发给对方）'; st.className = 'rb-state'; }
    const fold = $('foldNet');
    if (fold) fold.classList.add('open');
    const toggle = document.querySelector('.menu-toggle[data-fold="foldNet"]');
    if (toggle) toggle.classList.add('open');
  }

  function updateRoomState(players) {
    const st = $('roomState');
    if (!st) return;
    if (players >= 2) { st.textContent = '队友已加入，可以点「开始游戏」了'; st.className = 'rb-state ready'; }
    else { st.textContent = '等待队友加入…（把房号发给对方）'; st.className = 'rb-state'; }
  }

  function unlockNetButtons() {
    S.net.busy = false;
    const c = $('createRoomBtn'), j = $('joinBtn');
    if (c) c.disabled = false;
    if (j) j.disabled = false;
  }

  function afterJoined(m, role) {
    S.net.id = m.playerId;
    S.net.active = true;
    S.net.urlGuest = false;
    S.net.role = role;
    const ni = $('nameInput'); if (ni && ni.value) S.net.name = ni.value;   // NET ④：metaShare 显示名
    unlockNetButtons();
    if (m.room) {
      const ri = $('roomInput'); if (ri) ri.value = m.room;
      showRoomCode(m.room);
      updateRoomState(m.players || 1);
    }
    if (role === 'host') {
      setNetStatus('房间已创建：' + m.room + '　把房号发给队友，队友加入后即可开始。', 'ok');
      toast('已创建房间 ' + m.room, 2600);
    } else {
      setNetStatus('已加入房间 ' + m.room + '（' + m.playerId + '）。', 'ok');
      toast('已加入房间 ' + m.room, 2600);
    }
    // 如果玩家已经点了开始（或 URL 带 autostart），补发一次 start
    if (S.net.startPending && window.Net && Net.connected) {
      Net.start();
      S.net.startPending = false;
    }
  }

  const JOIN_FAIL_TEXT = {
    ROOM_NOT_FOUND: '房间不存在。请向主机确认房号，或让主机先点「创建房间」。',
    ROOM_FULL: '房间已满（最多 2 人）。',
    ROOM_EMPTY: '请先输入房间号。'
  };

  function initNet() {
    if (!window.Net) return;

    Net.on('created', m => afterJoined(m, 'host'));
    Net.on('welcome', m => afterJoined(m, S.net.role || 'guest'));

    Net.on('joinFail', m => {
      // 一键脚本会同时开两个窗口，队友可能比主机先加载：短暂重试等待房间被创建
      if (S.net.urlGuest && m.reason === 'ROOM_NOT_FOUND' && S.net.retry < 25) {
        S.net.retry++;
        setNetStatus('正在等待主机创建房间 ' + S.net.pendingRoom + ' …（' + S.net.retry + '/25）', 'wait');
        setTimeout(() => {
          if (S.net.urlGuest && window.Net && !Net.connected) {
            Net.join(S.net.pendingRoom, S.net.pendingName);
          }
        }, 600);
        return;
      }
      unlockNetButtons();
      S.net.id = null;
      const txt = JOIN_FAIL_TEXT[m.reason] || ('加入失败：' + m.reason);
      setNetStatus(txt, 'err');
      toast(txt, 3200);
    });

    Net.on('neterror', m => {
      unlockNetButtons();
      S.net.id = null;
      const url = m.url || ('ws://' + (location.hostname || '127.0.0.1') + ':8100');
      setNetStatus('连不上联机服务器（' + url + '）。请确认主机已运行 server/index.js，且防火墙放行 8100。', 'err');
      toast('连不上联机服务器', 3000);
    });

    Net.on('netclose', () => {
      S.net.id = null;
      setNetStatus('与服务器断开连接。', 'err');
    });

    Net.on('peer', m => {
      if (m.joined) { toast('队友已进入房间', 1800); updateRoomState(m.players || 2); }
      else {
        toast('队友离开了', 1800);
        const st = $('roomState');
        if (st) { st.textContent = '队友已离开，等待重新加入…'; st.className = 'rb-state'; }
      }
    });

    Net.on('started', m => { S.net.started = true; if (m.wave) S.wave = m.wave; });

    // 核心失守：服务端权威判定，客户端显示失败结算（而非靠快照血量猜测）
    // NET ②：win=true = host 领取结算通关 → 双方结算；guest 侧同领首通奖励（各自存档）
    Net.on('gameover', m => {
      if (S.mode !== 'playing') return;
      S.core.hp = 0;
      setBar(D.coreBar, 0); setText(D.coreTxt, '0');
      S.wave = m.wave || S.wave;
      const win = m.win !== false;
      if (win && S.net.storyPending && window.META) {
        META.markCleared('story1');
        META.grantEquip('aux');
        META.addCores(CFG.endless.storyClearCores);
        S.runCores = (S.runCores || 0) + CFG.endless.storyClearCores;
        S.net.storyPending = false;
      }
      endGame(win);
    });
    // 房间复位（重开）：清掉上一局的联机实体，准备重新开局
    Net.on('reset', () => {
      for (const k in S.netEnemies) {
        const e = S.netEnemies[k];
        if (e && e.mesh) { scene.remove(e.mesh, e.barBg, e.barFg); dropProxies(e); }
      }
      S.netEnemies = {};
      S.core.hp = CFG.coreHp;
      S.material = CFG.economy.start; refreshMaterialHud();   // P1：重开清零
      setBar(D.coreBar, 1); setText(D.coreTxt, String(CFG.coreHp));
      S.net.started = false;
    });

    Net.on('snapshot', applySnapshot);

    // ===== NET 卡：联机同步四笔（节点地图 / 协同处决·互赠 / 流派词条新怪 / 军械库共享）=====
    // NET ②：房主把节点地图种子同步给队友（双方同一张图；guest 不开地图，被动跟随）
    Net.on('mapSeed', m => {
      if (isHost()) return;
      if (window.RUNMAP && RUNMAP.generate) RUNMAP.generate(m.seed >>> 0);
      S.net.mapReady = true;
    });
    // NET ②：节点开波（host 上报 → 服务端权威校验/刷怪 → 广播双方；本地联机分支不刷怪）
    Net.on('nodeStart', m => {
      S.net.nodeType = m.nodeType || 'combat';
      S.net.finalNode = !!(m.boss && m.final);
      S.net.storyPending = !!(m.boss && m.final);      // NET ②：末章 BOSS 开打 → 通关结算待领取
      // P15：房主上报的关卡号 —— guest 据此重建同一张场地（第 2 关照旧换图换怪）
      if (m.stage) S.stage = Math.max(1, Math.round(m.stage));
      startWave(m.wave, {
        hpMul: m.hpMul, countMul: m.countMul, boss: !!m.boss,
        bossKind: m.bossKind, nodeType: m.nodeType,
        label: m.nodeType === 'elite' ? '精英' : (m.nodeType === 'boss' ? '首领' : '战斗')
      });
    });
    // NET ②：host 走过非战斗节点（rest/shop/event）→ 队友本地弹面板结算（建材走 P1 权威通道）
    Net.on('nodePass', m => {
      S.net.nodeType = m.nodeType;
      S.net.finalNode = false;
      if (window.RUNMAP && RUNMAP.netApplyNode) RUNMAP.netApplyNode(m.nodeType);
    });
    // NET ②：服务端清波判定 → 本地走相位链（强化 → 消费 → 选路）
    Net.on('waveClear', m => {
      if (S.mode !== 'playing' || S.paused) return;
      S.net.nodeType = m.nodeType || 'combat';
      S.net.finalNode = !!(m.boss && m.final);
      endWave();
    });
    // NET ①：协同处决由服务端裁决（1.5s 窗口双命中）；本端只放表现
    Net.on('coopExecute', m => {
      if (window.Coop && Coop.showExecute) Coop.showExecute(m.x, m.z);
      else {
        FX.ring(V3(m.x, 0.5, m.z), 3, 0xffd166, 0.55);
        SFX.execute();
      }
      toast('协同处决！' + (m.by === S.net.id ? '你们' : ''));
    });
    // NET ①：互赠结果（建材由服务端 materialSync 权威同步；弹药双方本地记账）
    Net.on('giftDone', m => {
      const poolKey = 'mechanical';
      if (m.from === S.net.id) {
        SRES.take(poolKey, m.ammo);
        toast('已给队友 ' + m.ammo + ' 弹药 / ' + m.material + ' 建材');
      } else if (m.to === S.net.id) {
        if (SRES.gain) SRES.gain(poolKey, m.ammo); else S.res[poolKey] = (S.res[poolKey] || 0) + m.ammo;
        toast('队友送来 ' + m.ammo + ' 弹药 / ' + m.material + ' 建材');
      }
      SFX.upgrade();
    });
    Net.on('giftFail', m => {
      const why = { COOLDOWN: '互赠冷却 ' + (m.left || 0).toFixed(1) + 's', RANGE: '队友太远了', EMPTY: '没有可给的东西', NO_TARGET: '队友不在这里' };
      toast(why[m.reason] || ('互赠失败：' + m.reason));
      SFX.deny();
    });
    // NET ③：服务端扣玩家血（chaser/bomber 等），本地同步（input 上报会带新值）
    Net.on('playerDamage', m => {
      if (m.playerId === S.net.id) S.player.hp = m.hp;
    });
    // NET ③：猎手缴械（联机）；本端应用既有 disarmT
    Net.on('disarm', m => {
      if (m.targetId === S.net.id) { S.disarmT = m.dur || 2; toast('被猎手缴械！'); }
    });
    // NET ③：队友流派上报广播 → 存下并重算共鸣/反应（联机的 C3/共鸣体感）
    Net.on('peerSchool', m => {
      if (m.playerId === S.net.id) return;
      S.net.peerSchool = m.school;
      refreshSchool();
      toast('队友流派：' + m.school);
    });
    // NET ③：塔掉血 / 被拆（breaker 拆塔、bomber 爆炸）——按服务端 towerId 对账本地塔
    Net.on('towerHp', m => {
      const t = S.towers.find(x => x.netId === m.towerId);
      if (t) t.hp = m.hp;
    });
    Net.on('towerDestroy', m => {
      const i = S.towers.findIndex(x => x.netId === m.towerId);
      if (i >= 0) {
        const t = S.towers[i];
        if (t.mesh) scene.remove(t.mesh);
        S.towers.splice(i, 1);
        toast('一座塔被摧毁了');
        SFX.boom();
      }
    });
    // NET ③：自爆虫爆炸表现（伤害已由服务端裁定并走 playerDamage/towerHp/core 快照）
    Net.on('boomWarn', m => { const e = S.netEnemies[String(m.enemyId)]; if (e) floatText(e.pos, '引爆！', 0xff5c5c); });
    Net.on('boom', m => { FX.ring(V3(m.x, 0.5, m.z), m.radius, 0xff8a3d, 0.6); SFX.boom(); });
    // NET ④：军械库共享属性（双方上报 → 服务端逐项取更高 → 广播）
    Net.on('metaShare', m => {
      S.net.metaSet = m.set;
      S.net.metaOwner = m.owner;
      applyMetaMods();
      if (m.set) toast('本次使用「' + m.owner + '」的养成加成（取双方更高）', 3200);
    });
    // NET ②：host 领取结算通关 → 服务端广播 gameover(win) 给全队
    Net.on('storyEnd', () => { });   // 事件本体由服务端 gameover(win:true) 承载，这里占位防未处理警告

    // P1：建材以服务端为准。服务端存的是「按 playerId 的建材表」，取自己那一格。
    Net.on('materialSync', m => {
      if (!m || !m.material) return;
      S.material = Math.max(0, m.material[S.net.id] || 0);
      refreshMaterialHud();
    });

    Net.on('towerSpawn', m => {
      const type = m.towerType || m.type || m.tower;
      if (S.towers.some(t => t.netId === m.id)) return;
      // 优先把本地幽灵塔转正（同类型、落点相近）
      let ghost = null, gd = 2.5;
      for (const k in netGhosts) {
        const g = netGhosts[k];
        if (g.type !== type) continue;
        const d = Math.hypot(g.pos.x - m.x, g.pos.z - m.z);
        if (d < gd) { gd = d; ghost = g; }
      }
      if (ghost) {
        delete netGhosts[ghost.reqId];
        ghost.ghost = false;
        ghost.netId = m.id;
        ghost.hp = m.hp; ghost.maxHp = m.hp;
        setGhostVisual(ghost, false);
        return;
      }
      const tw = placeTower(type, V3(m.x, 0, m.z), m.owner === S.net.id ? 'player' : 'ally');
      if (tw) tw.netId = m.id;
    });
    Net.on('placeReject', m => { rejectGhost(m.reqId, m.reason); });
    Net.on('ping', m => {
      if (m.playerId === S.net.id) return;      // 自己的标点本地已生成
      addMarker(m.kind || 'ground', V3(m.x, 0, m.z), true);
    });
    Net.on('hit', m => {
      const e = S.netEnemies[String(m.enemyId)] || S.netEnemies[m.enemyId];
      if (e) {
        D.hitmark.style.opacity = '1';
        setTimeout(() => { D.hitmark.style.opacity = '0'; }, 80);
        // 伤害飘字：免疫飘「免疫」+白色，命中飘实际伤害数字
        if (m.immune) floatText(e.pos, '免疫', 0xffffff);
        else if (m.dmg > 0) floatText(e.pos, String(Math.round(m.dmg)), 0xffe08a);
      }
    });

    // Boss 阶段切换：大字提示 + 倒计时条（联机）
    Net.on('bossPhase', m => {
      showPhaseBig(m.label, '现在该做什么：' + m.hint);
      renderPhaseCd(m.transSec, m.transSec);
      SFX.boom();
    });
    Net.on('bossEnter', m => {
      hidePhaseBig();
      banner(D.waveBanner, '阶段 ' + ((m.phase || 0) + 1) + ' · ' + m.label + ' · ' + m.hint, 2200);
      SFX.wave();
    });

    // URL 直接带房间：?room=XXXX（加入）或 ?room=XXXX&host=1（创建这个房号）
    const q = new URLSearchParams(location.search);
    const roomParam = q.get('room');
    const nameParam = q.get('name');
    if (nameParam) { const ni = $('nameInput'); if (ni) ni.value = nameParam; }
    if (roomParam) {
      const name = nameParam || (($('nameInput') || {}).value) || 'player';
      const ri = $('roomInput'); if (ri) ri.value = roomParam;
      S.net.active = true;
      S.net.busy = true;
      const c = $('createRoomBtn'), j = $('joinBtn');
      if (c) c.disabled = true;
      if (j) j.disabled = true;
      if (q.get('host') === '1' || q.get('create') === '1') {
        S.net.role = 'host';
        setNetStatus('正在创建房间 ' + roomParam + ' …', 'wait');
        Net.create(name, roomParam);
      } else {
        S.net.role = 'guest';
        S.net.urlGuest = true;
        S.net.retry = 0;
        S.net.pendingRoom = roomParam;
        S.net.pendingName = name;
        setNetStatus('正在加入房间 ' + roomParam + ' …', 'wait');
        Net.join(roomParam, name);
      }
    }
  }

  function applySnapshot(m) {
    S.net.snapTick = m.tick;
    // 核心血量以服务器为准
    if (typeof m.core === 'number' && m.core !== S.core.hp) {
      S.core.hp = m.core;
      setBar(D.coreBar, S.core.hp / CFG.coreHp);
      setText(D.coreTxt, Math.ceil(S.core.hp));
    }
    if (m.wave && m.wave !== S.wave) S.wave = m.wave;

    // 远端玩家
    const rp = {};
    for (const p of m.players) {
      if (p.id === S.net.id) continue;
      rp[p.id] = { x: p.x, z: p.z, yaw: p.yaw, hp: p.hp, down: !!p.down, soul: !!p.soul };
    }
    S.remotePlayers = rp;
    // 联机时把远端玩家镜像到 S.ally，复用队友 HUD / 方向箭头
    const firstPeer = Object.keys(rp)[0];
    if (firstPeer) {
      const r = rp[firstPeer];
      S.ally.pos.set(r.x, 1.7, r.z);
      S.ally.hp = r.hp;
      S.ally.down = r.down;
      S.ally.soul = r.soul;
      if (typeof r.yaw === 'number') S.ally.aim = r.yaw;   // 队友朝向同步到可见模型
      if (r.soul) S.ally.soulTimer = S.ally.soulTimer || 0;
    }

    // 怪物：按 id 复用，不新建重复对象
    if (S.mode !== 'playing') return;
    const seen = new Set();
    for (const se of m.enemies) {
      const key = String(se.id);
      seen.add(key);
      let e = S.netEnemies[key];
      if (!e) {
        e = spawnEnemy(se.type || 'swarm');
        e.netId = se.id;
        S.netEnemies[key] = e;
      }
      e.pos.x = se.x; e.pos.z = se.z;
      e.hp = se.hp;
      // Boss 阶段/免疫同步（联机）：让 S.bossEnemy 指向联机 Boss，复用阶段 HUD 与飘 0 逻辑
      // P20：P17 的三只独立 BOSS（boss_scrapper / airtower / dropship）也是 BOSS，
      // 必须挂上 S.bossEnemy 才有 BOSS 血条与「BOSS · 拾荒巨兽」标题；
      // 但它们不走服务端 CFG.boss 三阶段血池（阶段由客户端按血量比例自推），
      // 所以 phase / maxHp / immune / transT 只给老 `boss` 同步，否则快照会把自推的阶段刷回 0。
      if (isBossType(e.type)) {
        S.bossEnemy = e;
        if (e.type === 'boss') {
          e.phase = se.phase || 0;
          e.maxHp = se.maxHp || e.maxHp;
          e.immune = se.immune || null;
          e.transT = se.transT || 0;
        }
      }
      // 血量归零：立即完整移除，不能只标记 dead。
      // 例外：Boss 阶段过渡中 hp=0 但仍站着，不能移除（过渡结束服务端会给下一阶段血量）。
      const bossTransitioning = e.type === 'boss' && se.transT > 0;
      if (e.hp <= 0 && !e.dead && !bossTransitioning) {
        e.dead = true;
        scene.remove(e.mesh, e.barBg, e.barFg);
        dropProxies(e);
        if (e === S.bossEnemy) S.bossEnemy = null;
      }
    }
    for (const id in S.netEnemies) {
      const e = S.netEnemies[id];
      if (!seen.has(id)) {
        if (e) {
          if (!e.dead) { e.dead = true; scene.remove(e.mesh, e.barBg, e.barFg); dropProxies(e); }
          delete S.netEnemies[id];
        }
      }
    }
  }

  function netSendInput() {
    const p = S.player;
    Net.send({ type: 'input', seq: ++S.net.seq, x: +p.pos.x.toFixed(2), z: +p.pos.z.toFixed(2),
      yaw: +p.yaw.toFixed(3), hp: Math.round(p.hp), down: !!p.down, soul: !!p.soul });
  }

  // ===== 流派判定（T04） =====
  // ===== NET 卡：联机同步辅助 =====
  // 房主判定：节点地图选路 / 结算领取只由房主发起（服务端同款校验）
  function isHost() { return !!(S.net && S.net.active && S.net.role === 'host'); }
  window.__auditIsHost = isHost;

  // NET ②：host 选定战斗节点 → 上报服务端权威开波（参数 settle 已算好，含章梯度/精英/弱化）
  // 广播回双方走 Net.on('nodeStart') 统一开波，host 不直接本地 startWave（防重复开波）
  function netNodeStart(node, opts) {
    if (!window.Net || !Net.connected) { startWave(S.run.waveN, opts); return; }
    const isBoss = opts.nodeType === 'boss';
    // P15：联机也要按「当前关卡」的怪表上报，否则第 2 关在队友那边会退回第 1 关的怪
    const stg = (!S.endless && CFG.stages) ? CFG.stages[Math.max(1, Math.min(S.stage || 1, CFG.stages.length)) - 1] : null;
    const cfg = isBoss ? CFG.waves[CFG.waves.length - 1]
      : ((stg && stg.waves) ? (stg.waves[S.run.waveN - 1] || stg.waves[stg.waves.length - 1])
        : CFG.waves[(S.run.waveN - 1) % (CFG.waves.length - 1)]);
    Net.send({ type: 'nodeStart', wave: S.run.waveN, nodeType: opts.nodeType,
      stage: S.stage || 1,
      count: Math.max(1, Math.round(cfg.count * (opts.countMul || 1))),
      interval: cfg.interval, mix: cfg.mix,
      hpMul: opts.hpMul || 1, countMul: opts.countMul || 1,
      boss: isBoss, bossKind: opts.bossKind || null, final: !!node.final });
  }
  // NET ②：host 走过非战斗节点（rest/shop/event）→ 通知队友本地弹面板结算
  function netNodePass(nodeType) {
    if (window.Net && Net.connected) Net.send({ type: 'nodePass', nodeType });
  }
  // NET ②：host 开局把节点地图种子同步给队友
  function netSendMapSeed(seed) {
    if (window.Net && Net.connected) Net.send({ type: 'mapSeed', seed: seed >>> 0 });
  }
  // NET ③：伤害乘区上报（C3 流派 + P3 词条 + T05 联动 + D4 装备，本地合成后服务端应用）
  // 状态变化点调用：startGame / pickAllySchool / 选词条 / 买词条
  function netReportLoadout() {
    if (!S.net.active || !window.Net || !Net.connected) return;
    const reso = 1 + (S.resonanceBonus || 0) + (S.reactionBonus || 0);
    Net.send({ type: 'loadout',
      weaponDamageMul: S.mods.weaponDamage || 1,
      towerDamageMul: (S.mods.towerDamage || 1) * reso,
      school: playerSchool() });
  }
  // NET ④：军械库共享属性上报（startGame 时一次；服务端逐项取双方更高）
  function netSendMeta() {
    if (!S.net.active || !window.Net || !Net.connected || !window.META) return;
    const em = META.equipMods();
    Net.send({ type: 'metaShare', pct: em, name: S.net.name || '玩家' });
  }

  function playerSchool() { return CFG.weapon.school || 'mechanical'; }
  function allySchool() {
    // NET ③：联机取队友上报的流派（loadout → 服务端 peerSchool 广播）；单机取 AI 队友
    if (S.net.active) return S.net.peerSchool || 'mechanical';
    return S.ally.school || 'mechanical';
  }

  // 同流派 → arcane_arcane；跨流派 → 排序后拼接（arcane_melee 等）
  function schoolPair() { return [playerSchool(), allySchool()].sort().join('_'); }

  function activeResonance() {
    const pair = schoolPair();
    const parts = pair.split('_');
    if (parts[0] === parts[1]) return CFG.resonance[pair] || null;   // 共鸣
    return CFG.reaction[pair] || null;                              // 反应
  }

  // 屏幕中上小字：显示当前共鸣/反应名称，2 秒后淡出
  let schoolTagEl = null, schoolTagTimer = 0;
  function ensureSchoolTag() {
    if (schoolTagEl || !D.hud) return;
    schoolTagEl = document.createElement('div');
    schoolTagEl.id = 'schoolTag';
    schoolTagEl.style.cssText = [
      'position:absolute', 'top:62px', 'left:50%', 'transform:translateX(-50%)',
      'font-size:12px', 'letter-spacing:1px', 'padding:4px 12px', 'border-radius:8px',
      'background:rgba(8,14,28,.72)', 'border:1px solid rgba(120,190,255,.28)',
      'color:#bcd8ff', 'opacity:0', 'transition:opacity .45s', 'pointer-events:none',
      'white-space:nowrap', 'z-index:5'
    ].join(';');
    D.hud.appendChild(schoolTagEl);
  }
  function showSchoolTag(name, kind) {
    ensureSchoolTag(); if (!schoolTagEl) return;
    schoolTagEl.textContent = (kind === 'resonance' ? '流派共鸣 · ' : '流派反应 · ') + name;
    schoolTagEl.style.opacity = '1';
    clearTimeout(schoolTagTimer);
    schoolTagTimer = setTimeout(() => { if (schoolTagEl) schoolTagEl.style.opacity = '0'; }, 2000);
  }
  function refreshSchool() {
    const pair = schoolPair();
    if (pair === S.lastPair) return;
    const first = !S.lastPair;
    S.lastPair = pair;
    const r = activeResonance();
    // C2 流派体感接通：共鸣/反应按 CFG 的 towerBoost 给全场塔伤加成（原 T05 占位恒 0）
    // 同流派=共鸣进 resonanceBonus；跨流派=反应进 reactionBonus；两者都汇入 resoMul
    const isReso = pair.split('_')[0] === pair.split('_')[1];
    const boost = r ? (r.towerBoost || 0) : 0;
    S.resonanceBonus = isReso ? boost : 0;
    S.reactionBonus = isReso ? 0 : boost;
    if (r && !first) showSchoolTag(r.name, isReso ? 'resonance' : 'reaction');
  }

  // ===== 三套流派资源（T03） =====
  const SRES = {
    add(k, v) {
      const cfg = CFG.resources[k]; if (!cfg) return;
      S.res[k] = Math.min(cfg.max, S.res[k] + v);
      if (k === 'mechanical') S.ammo = S.res.mechanical;   // 兼容旧字段
      SRES.sync();
    },
    take(k, v) {
      if (S.res[k] < v) return false;
      S.res[k] -= v;
      if (k === 'mechanical') S.ammo = S.res.mechanical;
      SRES.sync();
      return true;
    },
    sync() {
      if (D.arcaneTxt) setText(D.arcaneTxt, Math.floor(S.res.arcane) + ' / ' + CFG.resources.arcane.max);
      if (D.meleeTxt) setText(D.meleeTxt, Math.floor(S.res.melee) + ' / ' + CFG.resources.melee.max);
    }
  };

  // ===== 武器-塔联动（T05） =====
  const SYN = id => CFG.synergies.find(s => s.id === id);
  function syn(id) {
    S.lastSynergy = id;
    S.lastSynergyAt = performance.now();
  }

  // ===== P3 质变词条（实现在 js/perks.js，避免 main.js 继续膨胀）=====
  const PERK = window.createPerks({
    S, CFG, D, T, scene, FX, SFX, toast, floatText, banner, shakeAt: JFX.shakeAt,
    groundPoint, tooClose, countTowers, playerTowerLimit,
    placeTower, destroyTower, damageEnemy, damagePlayer, addMaterial
  });
  const hasPerk = id => PERK.hasPerk(id);
  const applyUpgrade = u => PERK.applyUpgrade(u);
  const synergyActive = () => PERK.synergyActive();
  const nearestPlayerTower = r => PERK.nearestPlayerTower(r);

  // ===== P9 成长/机制词条（实现在 js/traits.js）=====
  const TR = window.createTraits({
    S, CFG, T, FX, SFX, floatText, damageEnemy,
    getCamera: () => camera               // 工厂创建时相机还没 init，惰性取
  });
  const hasTrait = id => TR.has(id);

  // ===== P5 双人协同（实现在 js/coop.js）=====
  const COOP = window.createCoop({
    S, CFG, toast, floatText, FX, SFX, SRES, addMaterial, damageEnemy,
    Net: () => window.Net,               // NET ①：互赠消息走 Net（惰性取，避免加载序问题）
    getCamera: () => camera      // 工厂创建时相机还没 init，走惰性取用
  });

  // ===== P6 塔状态可视化（实现在 js/towerfx.js）=====
  const TVIS = window.createTowerVis({
    S, CFG, T, FX, toast, countTowers, playerTowerLimit,
    getCamera: () => camera, getScene: () => scene, LinkSystem: window.LinkSystem
  });

  // P2 护盾夹角判定：伤害来源相对敌人朝向的夹角 ≤ arc/2 即被正面挡住。
  // 来源取不到位置时（灼烧/持续伤害）一律不挡，避免「莫名其妙不掉血」。
  function shieldBlocks(e, source, opts) {
    const sh = e.cfg.shield;
    if (!sh) return false;
    let ox, oz;
    if (opts && opts.from) { ox = opts.from.x; oz = opts.from.z; }
    else if (source === 'weapon' || source === 'heat' || source === 'melee' || source === 'ult') {
      ox = camera.position.x; oz = camera.position.z;
    } else {
      // 塔/灼烧：取最近塔位置（塔是主要来源）；没塔就退回相机
      let best = null, bd = Infinity;
      for (const t of S.towers) {
        if (t.dead) continue;
        const d = t.pos.distanceToSquared(e.pos);
        if (d < bd) { bd = d; best = t; }
      }
      ox = best ? best.pos.x : camera.position.x;
      oz = best ? best.pos.z : camera.position.z;
    }
    const dx = ox - e.pos.x, dz = oz - e.pos.z;
    const len = Math.hypot(dx, dz);
    if (len < 1e-4) return false;
    const fx = Math.sin(e.yaw || 0), fz = Math.cos(e.yaw || 0);   // 敌人正面（+Z 经 yaw）
    const dot = (dx / len) * fx + (dz / len) * fz;
    const ang = Math.acos(Math.max(-1, Math.min(1, dot))) * 180 / Math.PI;
    return ang <= sh.arc / 2;
  }

  function damageEnemy(e, amount, source, opts) {
    if (e.dead) return;
    // T13：免疫要「看得见」——飘 0 字 + 格挡音，不能静默吞掉
    if (e.immune && (e.immune === source || e.immune === 'all')) {
      // P9 断械：BOSS 武器免疫期间把伤害转成最近塔的充能，玩家不至于站着干看
      if (source === 'weapon' && e.type === 'boss' && hasTrait('disarm')) TR.dumpToTower(e, amount);
      if (e.type === 'boss') {
        floatText(e.pos, '0', 0xffffff);
        SFX.deny(); SFX.hit();
        D.hitmark.style.opacity = '1';
        setTimeout(() => { D.hitmark.style.opacity = '0'; }, 80);
      }
      return;
    }
    // 联机：本地不扣血，武器伤害交给服务器判定
    if (S.net.active) {
      if (source === 'weapon') {
        const o = camera.position;
        const dir = tmpV.subVectors(e.pos, o).normalize();
        Net.send({ type: 'shoot', seq: ++S.net.seq, weaponId: S.weaponId,
          ox: +o.x.toFixed(2), oy: +o.y.toFixed(2), oz: +o.z.toFixed(2),
          dx: +dir.x.toFixed(3), dy: +dir.y.toFixed(3), dz: +dir.z.toFixed(3),
          targetId: e.netId });   // 所见即所得：准星命中谁就扣谁，绕开服务端高度/射程近似判定的误差
      }
      return;
    }
    let dmg = amount;
    // P9：武器伤害总乘区（越战越勇 / 屠戮计数 / 塔共鸣 / 玻璃大炮）。
    // chain 伤害（贯穿、弹跳）在进来之前已经按当发伤害算过，这里不重复乘，否则会指数爆炸
    if (source === 'weapon' && !(opts && opts.chain)) dmg *= TR.weaponDamageMul();
    // C1：塔链临时穿透——只对玩家武器/过热生效，队友武器不吃；与词条破甲的永久减甲分开算
    const tfPierce = ((source === 'weapon' || source === 'heat') && !(opts && opts.ally)) ? towerFeedPierce() : 0;
    if (source !== 'burn' && e.armor) dmg *= (1 - Math.max(0, e.armor - tfPierce));
    // P2 护盾兵：正面挡下 70%。飘「盾」做反馈，0.3 秒内只飘一次免得刷屏
    if (e.type === 'shielder' && source !== 'burn' && dmg > 0 && shieldBlocks(e, source, opts)) {
      dmg *= e.cfg.shield.mul;
      if (!(e.shieldFlash > 0)) floatText(e.pos, '盾', 0x9fe0ff);
      e.shieldFlash = 0.3;
    }
    // P3 共振：武器命中 → 最近塔充能（满充 → 3 秒攻速 ×2）
    if (source === 'weapon' && dmg > 0 && hasPerk('resonance')) PERK.chargeNearestTower(e);
    e.hp -= dmg;
    e.lastSource = source;
    // 伤害飘字：塔/灼烧走简单飘字；玩家武器命中由 onWeaponHit 统一接管（合并 + 三层反馈）
    const isWeaponHit = (source === 'weapon' || source === 'heat');
    // T19：记录这一击是谁打的——队友击杀不该触发玩家的击杀冲击
    if (isWeaponHit) e.lastOwner = (opts && opts.ally) ? 'ally' : 'player';
    if (dmg > 0 && source !== 'burn' && !isWeaponHit) {
      floatText(e.pos, String(Math.round(dmg)), 0x8fd0ff);
    }
    // 玩家/队友 命中（source=weapon）→ 斩杀线、标记共享
    if (source === 'weapon' && e.hp > 0) {
      const sx = SYN('execute_line');
      if (sx) { e.execBonus = sx.bonus; e.execBonusT = sx.dur; syn('execute_line'); }
      const sm = SYN('mark_share');
      if (sm) { e.marked = true; e.markT = sm.dur; syn('mark_share'); }
    }
    // 破甲弹药：玩家（武器 / 过热）打护甲目标 → 护甲递减
    // P17：拾荒巨兽例外 —— 它的护甲是背上焊的废铁层，只能靠"打掉废铁堆"削，不能被普通破甲偷走
    if ((source === 'weapon' || source === 'heat') && e.armor > 0 && e.type !== 'boss_scrapper') {
      const s = SYN('pierce_armor');
      e.armor = Math.max(0, e.armor - (s ? s.armorDown : 0));
      syn('pierce_armor');
    }
    // P9：机制词条（冰霜 / 贯穿 / 弹跳）—— 放在击杀判定之前，打死的那一发也要触发
    if (source === 'weapon' && dmg > 0 && !(opts && opts.chain)) TR.onWeaponHit(e, dmg);
    if (e.hp <= 0) {
      // T13：Boss 血量池见底 → 5 秒过渡 → 下一阶段（而不是直接死）
      if (e.type === 'boss' && (e.phase || 0) < CFG.boss.phases.length - 1) { beginBossTransition(e); return; }
      killEnemy(e);
      return;
    }
    // T16B：玩家武器命中才触发打击感（塔的持续伤害不能顿帧，否则整局都在卡）
    // P5 协同处决：记录放在击杀判定之后——第二刀本身打死就不需要处决，
    // 处决发生在 onWeaponHit 之前，保证玩家的命中反馈（震动/顿帧/准心）永远不被吞
    if (source === 'weapon' && dmg > 0) COOP.noteHit(e, (opts && opts.ally) ? 'ally' : 'player');
    if (isWeaponHit) onWeaponHit(e, dmg, opts);
  }

  // ===== C1 双核互锁：塔击杀 → 玩家武器临时增益（tower→weapon）=====
  // 与 P3 词条 resonance（武器命中→塔充能）方向相反，独立字段、独立命名空间。
  // 不写 S.mods：词条刷新（perks）不会把临时增益冲掉；层数封顶 + 计时衰减，不会叠到失控。
  function towerFeedRof() {
    const L = CFG.linkFeed, F = S.towerFeed;
    return 1 + (L.rofPerStack || 0) * (F ? F.stack : 0);
  }
  function towerFeedPierce() {
    const L = CFG.linkFeed, F = S.towerFeed;
    return (L.piercePerStack || 0) * (F ? F.stack : 0);
  }
  function feedWeaponFromTower(kind) {
    const L = CFG.linkFeed, F = S.towerFeed;
    const add = kind === 'boss' ? (L.bossStacks || 1) : 1;
    const before = F.stack;
    F.stack = Math.min(L.maxStack, F.stack + add);
    F.t = L.duration;                       // 每次击杀刷新时长，不是累加
    F.fed++;
    if (F.stack > F.peak) F.peak = F.stack;
    if (F.stack > before && (F.stack % (L.toastEvery || 2) === 0 || F.stack === L.maxStack)) {
      floatText(S.player.pos, '塔链 · 攻速 +' + Math.round((towerFeedRof() - 1) * 100) + '%', 0x9d7bff);
    }
    return F.stack;
  }

  // P19：P17 之后 BOSS 分型号（boss / boss_scrapper / boss_airtower / boss_dropship）。
  // 凡是「这只算不算 BOSS」的判断都必须走这里，否则新 BOSS 会静默漏掉
  // 击杀经验、大招能量、晶核掉落、合击伤害上限这些跟 type === 'boss' 绑死的分支。
  function isBossType(t) { return t === 'boss' || String(t).indexOf('boss_') === 0; }

  function killEnemy(e) {
    if (e.dead) return;
    e.dead = true;
    S.kills++;
    // P7：击杀给经验 —— BOSS 单独算，其余按类型表
    addExp(isBossType(e.type) ? CFG.level.bossExp
      : (CFG.level.expByType[e.type] || 6));
    // T16B J1：击杀顿帧。只认玩家击杀——塔清场/队友补刀也顿帧会让后期一卡一卡
    // P5 注：协同处决的击杀不额外吃击杀冲击——触发那一刀的命中反馈（顿帧/震动）
    // 已经在 onWeaponHit 给了，再叠 0.105s 击杀顿帧会把「手感断言」顶爆（T19 实测）
    const byPlayer = (e.lastSource === 'weapon' || e.lastSource === 'heat' || e.lastSource === 'player')
      && e.lastOwner !== 'ally';
    if (byPlayer) {
      const J = CFG.juice, boss = isBossType(e.type);
      // T19：击杀冲击 —— 顿帧 + 强震 + 白闪 + FOV 冲击 + 镜头下沉。
      // 成片击杀（一次爆炸死一堆）只在 150ms 内触发一次"重击"，否则会连着停成幻灯片
      const now = performance.now();
      if (now - (S.__killFxAt || 0) > 150) {
        S.__killFxAt = now;
        JFX.hitStop(boss ? J.hitStop.cap : J.hitStop.kill);
        JFX.impactFlash(boss ? J.flash.boss : J.flash.kill);
        JFX.punchCamera(boss ? 7 : 2.5, boss ? 0.10 : 0.035);
      }
      JFX.shakeAt(J.shake.kill);
      S.feedback.kill++; S.feedback.lastAt = performance.now();
    }
    // T19：击杀粒子加倍（Boss 再翻一倍），让"炸开"看得见
    const boost = byPlayer ? 2 : 1;
    FX.spark(e.pos, isBossType(e.type) ? 0xffcc66 : 0x8bd44a, (isBossType(e.type) ? 20 : 8) * boost);
    if (isBossType(e.type)) FX.ring(e.pos, 8, 0xffcc66, 0.9);
    else FX.ring(V3(e.pos.x, 0.3, e.pos.z), 1.3, 0x9be06a, 0.35);
    SFX.kill();
    scene.remove(e.mesh, e.barBg, e.barFg);
    dropProxies(e);
    // T16B：受击闪白克隆出来的独立材质要释放，否则每波敌人都在漏材质
    if (e.mats) { for (const m of e.mats) m.dispose(); e.mats = null; }
    // 塔击杀 → 法力
    const killedByTower = (e.lastSource === 'tower' || e.lastSource === 'burn');
    if (killedByTower) {
      addMaterial(CFG.economy.onTowerKill);   // P1：塔击杀进建材
      feedWeaponFromTower(e.type);            // C1：塔击杀→武器攻速/穿透临时增益（射击回到主干）
      SRES.add('arcane', CFG.resources.arcane.onTowerKill);
      // P3 反哺：塔击杀给武器弹药
      if (hasPerk('feedback')) SRES.add('mechanical', CFG.perks.feedback.ammo);
      const sm = SYN('arcane_mana');          // 奥术回流：额外 +2
      if (sm) { SRES.add('arcane', sm.bonus); syn('arcane_mana'); }
    }
    // 玩家击杀 → 耐力
    if (e.lastSource === 'player') SRES.add('melee', CFG.resources.melee.onHit);
    // 蓄力灼烧：玩家击杀燃烧目标 → 最近火焰塔叠层 +1
    if (e.lastSource === 'weapon' && e.burn > 0) {
      const s = SYN('flame_burn');
      let nearest = null, nd = Infinity;
      for (const tw of S.towers) {
        if (tw.dead || tw.type !== 'flame') continue;
        const d = tw.pos.distanceTo(e.pos);
        if (d < nd) { nd = d; nearest = tw; }
      }
      if (nearest && s) {
        nearest.burnStackBonus = Math.min(s.maxStack, (nearest.burnStackBonus || 0) + 1);
        syn('flame_burn');
      }
    }
    S.player.energy = Math.min(100, S.player.energy + (isBossType(e.type) ? 100 : e.type === 'armored' ? 20 : 5) * S.mods.energyGain);
    S.ally.energy = Math.min(100, S.ally.energy + (isBossType(e.type) ? 100 : e.type === 'armored' ? 20 : 5));
    if (isBossType(e.type)) {
      // P8：双生终极战 —— 一只倒下还有另一只，血条/阶段接着跟到剩下那只
      if (e === S.bossEnemy) {
        const other = S.enemies.find(x => x.type === 'boss' && !x.dead && x !== e);
        if (other) {
          S.bossEnemy = other;
          S.bossPhase = other.phase || 0;
          S.bossSummonT = CFG.boss.summon.every;
          S.bossAoeCd = CFG.boss.aoe.every;
        }
      }
      // D1：末章 BOSS = 通关；章末 BOSS（final=false）只播报，继续推进
      const curNode = S.run && S.run.cur;
      const finalBoss = S.endless ? (S.wave % CFG.endless.everyBossWaves === 0)
        : !(curNode && curNode.type === 'boss' && curNode.final === false);
      // D3：BOSS 掉落晶核（局外养成货币的局内产出端，单机 only；联机由服务端记账）
      if (!S.net.active && window.META) {
        const drop = S.endless
          ? CFG.boss.coreDrop.chapterBoss
          : (finalBoss ? CFG.boss.coreDrop.finalBoss : CFG.boss.coreDrop.chapterBoss);
        META.addCores(drop);
        S.runCores = (S.runCores || 0) + drop;
        floatText(e.pos, '+' + drop + ' 晶核', 0x9fe8ff);
        toast('晶核 +' + drop + ' · 已存入军械库');
      }
      banner(D.waveBanner, finalBoss ? 'BOSS 已击败！' : '章末 BOSS 已击败 · 继续深入', 3000);
      SFX.win();
      // D3：单机末章 BOSS 击杀不再延时结算——由 endWave 弹「领取结算 / 进入无尽」分岔
      if (finalBoss && !S.endless && !S.net.active) { /* 分岔在 endWave 触发 */ }
    }
    // P2 分裂体：死亡裂成 count 只小虫。带 fromSplit 的不再分裂，否则会无限裂
    const sp = e.cfg.split;
    if (sp && !e.fromSplit) {
      for (let i = 0; i < sp.count; i++) {
        const a = (Math.PI * 2 * i) / sp.count + e.seed;
        const p = V3(e.pos.x + Math.cos(a) * 0.9, 1, e.pos.z + Math.sin(a) * 0.9);
        spawnEnemyAt('swarm', p, { hp: sp.hp, fromSplit: true });
      }
      FX.ring(V3(e.pos.x, 0.4, e.pos.z), 2.2, 0xb07cff, 0.5);
    }
    // P16 熔岩爬虫：死亡在原地留一摊熔岩池
    if (e.cfg.hazardOnDeath) spawnHazard(e.pos.x, e.pos.z, e.cfg.hazardOnDeath);
    // P16 火种被打死也要连锁：把邻居推入引爆队列（自己已经死了，不再炸一次）
    if (e.cfg.chain) chainDetonate(e);
    // P16 拾荒者：场上每死一只怪 → 血 +8% / 速 +4%，最多 5 层（滚雪球，逼玩家先点掉它）
    for (const o of S.enemies) {
      if (o.dead) continue;
      const sc = o.cfg.scavenge;
      if (!sc || (o.scavStack || 0) >= sc.max) continue;
      o.scavStack = (o.scavStack || 0) + 1;
      const add = o.maxHp * sc.hpPer;
      o.maxHp += add;
      o.hp += add;
      floatText(o.pos, '叠 ' + o.scavStack, 0xffcc44);
    }
  }

  // ===== 塔攻击（T11：按 attackMode 分派，不加第 4 种伤害分支） =====
  function towerTarget(tw, range) {
    let best = null, bestD = range, markedBest = null, markedD = range;
    for (const e of S.enemies) {
      if (e.dead) continue;
      if (e.burrowed) continue;      // P16 钻地虫潜行时塔打不到（代理沉到地下，射线也判不中）
      const d = tw.pos.distanceTo(e.pos);
      if (e.marked && d < markedD) { markedD = d; markedBest = e; }
      if (d < bestD) { bestD = d; best = e; }
    }
    return markedBest || best;
  }

  // 光环型：火焰 / 冰霜 / 元素墙
  function updateAuraTower(tw, dt, range, resoMul) {
    tw.cd = tw.cfg.rate;
    const radius = (tw.cfg.burnRadius || 4) + range * 0.5;
    let hit = false;
    if (tw.type === 'flame') {
      const stackCap = tw.cfg.burnStack + (tw.burnStackBonus || 0);
      for (const e of S.enemies) {
        if (e.dead || e.cfg.flying || e.burrowed) continue;
        if (e.pos.distanceTo(tw.pos) < radius) {
          const flameDps = tw.cfg.dps * S.mods.towerDamage * (1 + tw.linkBonus) * resoMul;
          e.burn = Math.min(flameDps * 3, tw.cfg.dps * stackCap * (1 + tw.linkBonus));
          e.burnT = tw.cfg.burnDur;
          hit = true;
        }
      }
      if (hit) FX.ring(tw.pos, radius, 0xff7a3d, 0.3);
    } else if (tw.type === 'frost') {
      for (const e of S.enemies) {
        if (e.dead || e.cfg.flying || e.burrowed) continue;
        if (e.pos.distanceTo(tw.pos) < radius) {
          e.slow = Math.max(e.slow, 0.6 * tw.cfg.slow);       // 减速持续
          e.freeze = (e.freeze || 0) + dt;                     // 每秒叠层
          if (e.freeze >= tw.cfg.freezeStack) {
            e.freeze = 0;
            e.frozen = tw.cfg.freezeDur;
            e.slow = Math.max(e.slow, tw.cfg.freezeDur);
          }
          hit = true;
        }
      }
      if (hit) FX.ring(tw.pos, radius, 0x7cd4ff, 0.28);
    } else {
      // 元素墙：范围内持续伤害
      const dmg = tw.cfg.damage * S.mods.towerDamage * (1 + tw.linkBonus) * resoMul * 0.5;
      for (const e of S.enemies) {
        if (e.dead || e.cfg.flying || e.burrowed) continue;
        if (e.pos.distanceTo(tw.pos) < radius) {
          damageEnemy(e, dmg, 'tower');
          hit = true;
        }
      }
      if (hit) FX.ring(tw.pos, radius, 0x9d7bff, 0.25);
    }
  }

  // 单体型：机枪 / 穿甲 / 处决
  function updateSingleTower(tw, best, range, resoMul) {
    tw.cd = tw.cfg.rate * (tw.rateBonusT > 0 ? tw.rateBonusMul : 1);
    const base = tw.cfg.damage * S.mods.towerDamage * (1 + tw.linkBonus) * resoMul;
    if (tw.type === 'execute') {
      const execLine = tw.cfg.executeLine + (best.execBonus || 0);
      const dmg = best.hp / best.maxHp < execLine ? best.hp + 9999 : base;
      damageEnemy(best, dmg, 'tower');
      const from = tw.pos.clone(); from.y += 1.5;
      FX.beam(from, best.pos.clone().add(V3(0, 1, 0)), 0xd6a8ff);
    } else if (tw.type === 'pierce') {
      // 对护甲目标翻倍
      const mul = best.armor > 0 ? tw.cfg.armorMul : 1;
      damageEnemy(best, base * mul, 'tower');
      const from = tw.pos.clone(); from.y += 1.4;
      FX.beam(from, best.pos.clone().add(V3(0, 1, 0)), 0xffb03d);
    } else {
      damageEnemy(best, base, 'tower');
      const from = tw.pos.clone(); from.y += 1.3;
      FX.beam(from, best.pos.clone().add(V3(0, 1, 0)), 0x6ad7ff);
    }
  }

  // 召唤型：无人机 / 傀儡猎犬
  function updateSummonTower(tw, dt) {
    const sc = tw.cfg.summon;
    if (!tw.pet) {
      const mesh = new T.Mesh(
        new T.OctahedronGeometry(tw.type === 'drone' ? 0.38 : 0.45),
        new T.MeshStandardMaterial({ color: sc.color, emissive: sc.color, emissiveIntensity: 0.5, roughness: 0.5 })
      );
      mesh.position.copy(tw.pos);
      scene.add(mesh);
      tw.pet = { mesh, hp: sc.hp, maxHp: sc.hp, cd: 0, dead: false, respawnT: 0 };
    }
    const pet = tw.pet;
    if (pet.dead) {
      pet.respawnT -= dt;
      if (pet.respawnT <= 0) {
        pet.dead = false; pet.hp = sc.hp;
        pet.mesh.visible = true;
        pet.mesh.position.copy(tw.pos);
      }
      return;
    }
    // 找目标并追击
    let target = null, bd = 14;
    for (const e of S.enemies) {
      if (e.dead) continue;
      const d = pet.mesh.position.distanceTo(e.pos);
      if (d < bd) { bd = d; target = e; }
    }
    if (target) {
      const to = target.pos.clone().sub(pet.mesh.position); to.y = 0;
      const dist = to.length();
      if (dist > sc.range) {
        to.normalize();
        pet.mesh.position.addScaledVector(to, sc.speed * dt);
      }
      pet.cd -= dt;
      if (dist <= sc.range + 0.4 && pet.cd <= 0) {
        pet.cd = sc.rate;
        damageEnemy(target, sc.damage * S.mods.towerDamage, 'tower');
        if (tw.type === 'hound') { target.marked = true; target.markT = 2; }
        FX.beam(pet.mesh.position.clone(), target.pos.clone().add(V3(0, 1, 0)),
          tw.type === 'drone' ? 0x8ef0ff : 0xc9a0ff);
      }
    }
    if (tw.type === 'drone') pet.mesh.position.y = 3.4 + Math.sin(performance.now() * 0.003 + tw.anim) * 0.3;
    else pet.mesh.position.y = 0.8;
  }

  // 标记型：标记塔
  function updateMarkerTower(tw, dt, range) {
    tw.cd = tw.cfg.rate;
    let any = false;
    for (const e of S.enemies) {
      if (e.dead) continue;
      if (e.pos.distanceTo(tw.pos) < range) {
        e.marked = true; e.markT = tw.cfg.markDur;
        any = true;
      }
    }
    if (any) FX.ring(tw.pos, range, 0xffe08a, 0.22);
  }

  function updateTowers(dt) {
    // P3：主动技能冷却衰减 + 拖塔跟随准星
    if (S.nomadCd > 0) S.nomadCd = Math.max(0, S.nomadCd - dt);
    if (S.overloadCd > 0) S.overloadCd = Math.max(0, S.overloadCd - dt);
    if (S.bloodpactCd > 0) S.bloodpactCd = Math.max(0, S.bloodpactCd - dt);
    if (S.movingTower) PERK.nomadUpdate();
    const now = performance.now() * 0.001;
    const resoMul = 1 + S.resonanceBonus + S.reactionBonus;
    for (const tw of S.towers) {
      if (tw.dead) continue;
      if (tw.ghost) continue;          // T08：幽灵塔不参与攻击
      if (tw.dormant) continue;        // P6：休眠塔不攻击（唤醒由 TVIS.update 处理）
      if (tw.pushLockT > 0) tw.pushLockT -= dt;                // P17：撞飞锁定计时
      if (tw.stunT > 0) { tw.stunT -= dt; continue; }   // P17：被拾荒巨兽投掷/冲撞砸停
      tw.cd -= dt;
      if (tw.rateBonusT > 0) tw.rateBonusT -= dt;
      const range = tw.cfg.range * S.mods.towerRange;

      // 标记 / 处决线的计时统一在这里衰减
      for (const e of S.enemies) {
        if (e.dead) continue;
        if (e.markT > 0) e.markT -= dt; else e.marked = false;
        if (e.execBonusT > 0) e.execBonusT -= dt; else e.execBonus = 0;
        if (e.slow > 0) e.slow -= dt;
        if (e.frozen > 0) e.frozen -= dt;
      }

      const mode = tw.cfg.attackMode || 'single';
      if (mode === 'summon') { updateSummonTower(tw, dt); continue; }
      if (mode === 'marker') { if (tw.cd <= 0) updateMarkerTower(tw, dt, range); continue; }

      const best = towerTarget(tw, range);
      const turret = tw.mesh.userData.turret;
      if (turret) {
        turret.position.y = 0.9 + Math.sin(now * 2 + tw.anim) * 0.03;
        if (best) {
          const dx = best.pos.x - tw.pos.x, dz = best.pos.z - tw.pos.z;
          const ang = Math.atan2(dx, dz);
          let diff = ang - turret.rotation.y;
          while (diff > Math.PI) diff -= Math.PI * 2;
          while (diff < -Math.PI) diff += Math.PI * 2;
          turret.rotation.y += diff * Math.min(1, dt * 8);
        }
      }
      if (tw.cd > 0 || !best) continue;

      if (mode === 'aura') {
        // 光环塔不要求单体目标，范围伤害直接结算
        updateAuraTower(tw, dt, range, resoMul);
      } else {
        updateSingleTower(tw, best, range, resoMul);
      }
    }
  }

  // ===== 伤害与灵魂态 =====
  function damageCore(v) {
    if (S.core.hp <= 0) return;
    S.core.hp = Math.max(0, S.core.hp - v);
    setBar(D.coreBar, S.core.hp / CFG.coreHp);
    setText(D.coreTxt, Math.ceil(S.core.hp));
    if (S.core.hp <= 0) endGame(false);
  }
  function damagePlayer(v) {
    const p = S.player;
    if (p.down || p.soul) return;
    p.hp = Math.max(0, p.hp - v);
    D.damageVignette.dataset.v = '1';
    p.flinchT = CFG.anim.flinch.dur;           // T22：被打中时武器跟着歪一下
    SFX.hurt();
    if (p.hp <= 0) {
      p.down = true;
      checkSoul();
    }
  }
  // P16：地表危害的连续伤害 —— 每 0.25 秒浇 1.5 伤，不能每次都播 hurt 音/闪红，否则像被疯狂连打
  let hazardHurtCd = 0;
  function hazardHurtPlayer(v) {
    const p = S.player;
    if (p.down || p.soul) return;
    p.hp = Math.max(0, p.hp - v);
    if (hazardHurtCd <= 0) {
      hazardHurtCd = 0.6;
      D.damageVignette.dataset.v = '1';
      SFX.hurt();
    }
    if (p.hp <= 0) { p.down = true; checkSoul(); }
  }
  // T13：猎手缴械（2 秒内不能开火，护符墙可净化）
  function disarmPlayer(dur) {
    if (S.player.down || S.player.soul) return;
    S.disarmT = Math.max(S.disarmT, dur);
    D.crosshair.style.borderColor = '#8a8a8a';
    floatText(S.player.pos, '缴械 ' + dur.toFixed(0) + 's', 0xbbbbbb);
    toast('被猎手缴械！靠近护符墙可净化', 1800);
    SFX.deny();
  }

  function damageAlly(v) {
    const a = S.ally;
    if (a.down) return;
    a.hp = Math.max(0, a.hp - v);
    if (a.hp <= 0) { a.down = true; checkSoul(); }
  }
  function checkSoul() {
    if (S.player.down && S.ally.down) {
      S.player.down = false; S.player.soul = true; S.player.soulTimer = 30;
      S.ally.down = false; S.ally.soul = true; S.ally.soulTimer = 30;
      D.soulOverlay.classList.remove('hidden');
      setSoulVisual(true);
      banner(D.phaseBanner, '双双倒地 · 灵魂态补防', 3000);
      SFX.soul();
      // 超过上限的塔休眠
      const mine = S.towers.filter(t => t.owner === 'player').slice(2);
      mine.forEach(t => { t.mesh.visible = false; });
      toast('场上超过 2 座的塔已休眠', 3000);
    }
  }

  // ===== AI 队友 =====
  // ===== 队友可见模型同步（单机 AI / 联机远端共用）=====
  // 另一条会话线建了 makeAllyModel 但把 visible 写死后没有任何地方打开 —— 这里补上：
  // 每帧把模型/光环钉到 S.ally.pos，朝向跟随 aim，倒地侧躺、灵魂态半透明。
  function updateAllyVisual(dt) {
    const a = S.ally, mesh = a.mesh;
    if (!mesh) return;
    const show = S.mode === 'playing' && !S.paused && !(!a.down && !a.soul && S.net.active && false);
    mesh.visible = show;
    if (S.ally.ring) S.ally.ring.visible = show;
    if (!show) return;

    mesh.position.set(a.pos.x, (window.Castle && Castle.groundY) ? Castle.groundY(a.pos.x, a.pos.z) : 0, a.pos.z);
    if (S.ally.ring) {
      S.ally.ring.position.set(a.pos.x, 0.06, a.pos.z);
      S.ally.ring.material.color.setHex(a.soul ? 0x9d7bff : a.down ? 0xff5c5c : 0x4fd8c0);
      S.ally.ring.material.opacity = (a.down || a.soul) ? 0.32 : 0.38 + Math.sin(performance.now() * 0.0026) * 0.12;
    }

    // 朝向：AI 用 aim（逻辑里每帧算），联机用同步过来的 yaw；模型正面 +Z
    const want = typeof a.aim === 'number' ? a.aim : (a.lookYaw || 0);
    let d = want - (a.yaw || 0);
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    a.yaw = (a.yaw || 0) + d * Math.min(1, dt * 9);
    mesh.rotation.y = a.yaw;

    // T22：用位移估算速度，驱动迈腿/摆臂/身体起伏（静止时呼吸仍在，跑起来幅度才放大）
    if (!a.lastPos) a.lastPos = a.pos.clone();
    const step = Math.hypot(a.pos.x - a.lastPos.x, a.pos.z - a.lastPos.z);
    a.lastPos.copy(a.pos);
    const speed = dt > 0 ? step / dt : 0;
    a.speed = a.speed == null ? speed : a.speed * 0.72 + speed * 0.28;
    const mv = Math.min(1, a.speed / (CFG.ai.moveSpeed || 6));
    a.fireAnim = Math.max(0, (a.fireAnim || 0) - dt * 6);
    const at = performance.now() / 1000, A = CFG.anim.ally;

    // 倒地侧躺 / 灵魂态半透明（用模型自己 clone 的独立材质，绝不动共享 vmat）
    const body = mesh.userData && mesh.userData.body;

    // 写实重甲兵（带动画）：按速度在 idle / walk / run 之间淡入淡出，肢体不再手工摆
    if (mesh.userData && mesh.userData.rigged) {
      const acts = mesh.userData.actions || {};
      const sp = a.speed || 0;
      const cur = mesh.userData.curAnim || null;
      // 阈值带死区：速度在阈值附近抖动时，每抖一次都会多留一路动画权重（三路同时播会互相拉扯）
      let want = cur;
      if (a.down || a.soul) want = 'idle';
      else if (cur === 'run') want = sp < 3.4 ? (sp < 1.0 ? 'idle' : 'walk') : 'run';
      else if (cur === 'walk') want = sp > 4.6 ? 'run' : (sp < 0.8 ? 'idle' : 'walk');
      else want = sp > 4.6 ? 'run' : (sp > 1.1 ? 'walk' : 'idle');
      if (want !== cur && acts[want]) {
        const next = acts[want];
        next.reset().setEffectiveWeight(1).play().fadeIn(0.22);
        for (const k in acts) if (k !== want) acts[k].fadeOut(0.22);
        mesh.userData.curAnim = want;
      }
      // 播放速率跟随实际移动速度，脚步不打滑
      const playing = acts[mesh.userData.curAnim];
      if (playing) {
        const ts = mesh.userData.curAnim === 'run' ? Math.min(1.35, Math.max(0.80, sp / 5.4))
          : mesh.userData.curAnim === 'walk' ? Math.min(1.30, Math.max(0.75, sp / 2.0)) : 1;
        playing.setEffectiveTimeScale(ts);
      }
      if (mesh.userData.mixer) mesh.userData.mixer.update(dt);
      // 倒地：整只模型向侧翻（骨骼动画照播，人已经躺下）
      const g = mesh.userData.glb;
      const tiltR = a.down ? 1.30 : 0;
      if (g) g.rotation.z += (tiltR - g.rotation.z) * Math.min(1, dt * 9);
      // 灵魂态：把克隆出来的材质统一转半透明 + 换紫光
      const mats = mesh.userData.fxMats;
      if (mats && mats.length) {
        const soul = !!a.soul;
        for (const mat of mats) {
          if (mat.transparent !== soul) { mat.transparent = soul; mat.needsUpdate = true; }
          mat.opacity = soul ? 0.38 : 1;
          if (mat.emissive) mat.emissive.setHex(soul ? 0x5b3fbf : (mat.userData.baseEmissive || 0));
        }
      }
      return;
    }

    if (body) {
      const tilt = a.down ? 1.32 : 0;
      body.rotation.z += (tilt - body.rotation.z) * Math.min(1, dt * 10);
      const leanX = a.soul ? -0.25 : (a.down ? 0 : mv * 0.07);
      body.rotation.x += (leanX - body.rotation.x) * Math.min(1, dt * 8);
      const BREATH = CFG.anim.breath;
      const idle = Math.sin(at * BREATH.speed) * BREATH.y * 2.5;     // P11：站桩也有呼吸，不是雕像
      const bobY = a.down ? -0.02 : idle + Math.sin(at * 10) * A.bob * mv;
      body.position.y += (bobY - body.position.y) * Math.min(1, dt * 10);

      // 四肢：跑动时前后交替摆动；右臂开火瞬间往后一顿，再平滑回位
      const arms = mesh.userData.arms || [], legs = mesh.userData.legs || [];
      for (let i = 0; i < arms.length; i++) {
        const swing = Math.sin(at * 9 + i * Math.PI) * A.armSwing * mv;
        const kick = i === 1 ? A.fireKick * a.fireAnim : 0;
        const target = (arms[i].userData.base || 0) + swing + kick;
        arms[i].rotation.x += (target - arms[i].rotation.x) * Math.min(1, dt * 14);
      }
      for (let i = 0; i < legs.length; i++) {
        const ph = at * 9 + i * Math.PI;
        const target = Math.sin(ph) * A.stride * mv;
        legs[i].rotation.x += (target - legs[i].rotation.x) * Math.min(1, dt * 14);
        // P11：膝盖跟着步态屈伸 —— 腿向后摆（sin>0）时小腿收起，落地那一下伸直
        const kn = legs[i].userData.knee;
        if (kn) {
          const knee = 0.12 + Math.max(0, Math.sin(ph)) * A.stride * 1.5 * mv;
          kn.rotation.x += (knee - kn.rotation.x) * Math.min(1, dt * 14);
        }
      }
      // 独立材质：首次遍历时克隆，避免全场一起变色
      // P11：队友模型现在是多材质桶（迷彩服 / 护甲 / 皮肤发光件），必须逐个克隆，
      //      否则灵魂态只有第一块变透，其余部件还是实心的
      if (!body.userData.fxMats) {
        const mats = [];
        body.traverse(o => {
          if (o.isMesh && o.material && !o.material.userData.allyFx) {
            const m = o.material.clone();
            m.userData.allyFx = true;
            m.userData.baseEmissive = m.emissive ? m.emissive.getHex() : 0;
            o.material = m;
            mats.push(m);
          }
        });
        body.userData.fxMats = mats;
      }
      const mats = body.userData.fxMats;
      if (mats && mats.length) {
        const soul = !!a.soul;
        for (const mat of mats) {
          if (mat.transparent !== soul) { mat.transparent = soul; mat.needsUpdate = true; }
          mat.opacity = soul ? 0.38 : 1;
          if (mat.emissive) mat.emissive.setHex(soul ? 0x5b3fbf : (mat.userData.baseEmissive || 0));
        }
      }
    }
  }

  // T21：强力单人 AI —— 救玩家 > 守核心 > 修塔 > 建塔 > 跟随射击
  // 所有数值来自 CFG.ai，热调入口 __audit.aiTune()
  function aiMoveTo(goal, speed, dt, stop) {
    const a = S.ally;
    const dir = goal.clone().sub(a.pos); dir.y = 0;
    const d = dir.length();
    if (d <= (stop || 1.4)) return true;
    dir.multiplyScalar(1 / d);
    a.pos.addScaledVector(dir, Math.min(d - (stop || 1.4), speed * dt));
    const r = Math.hypot(a.pos.x, a.pos.z);
    if (r > CFG.mapRadius - 2) { a.pos.x *= (CFG.mapRadius - 2) / r; a.pos.z *= (CFG.mapRadius - 2) / r; }
    a.pos.y = 1.7;
    return false;
  }

  function aiShoot(dt) {
    const a = S.ally, J = CFG.ai;
    a.fireCd = Math.max(0, a.fireCd - dt);
    let target = null, best = -1e9;
    for (const e of S.enemies) {
      if (e.dead) continue;
      const d = a.pos.distanceTo(e.pos);
      if (d > J.range) continue;
      const th = (J.threat && J.threat[e.type]) || 1;
      const score = th * 100 - d * 3 + (1 - e.hp / e.maxHp) * 15;
      if (score > best) { best = score; target = e; }
    }
    if (!target) return;
    const dx = target.pos.x - a.pos.x, dz = target.pos.z - a.pos.z;
    a.aim = Math.atan2(dx, dz);
    if (a.fireCd > 0) return;
    a.fireCd = J.fireInterval;
    a.fireAnim = 1;                            // T22：抬枪后坐动画（只驱动队友模型，不碰玩家镜头）
    // T19：队友开火不替玩家触发镜头反馈（震动/白闪/顿帧只认本人）
    damageEnemy(target, J.fireDamage, 'weapon', { ally: true });
    FX.beam(a.pos.clone().add(V3(0, 1.3, 0)), target.pos.clone().add(V3(0, 1, 0)), 0x6ff0d0);
  }

  // C5：队友自建塔上限（给玩家留位后收紧），下限 1 保证队友至少能建一座
  function aiBuildCap() {
    const reserve = Math.max(0, CFG.ai.build.reserveForPlayer || 0);
    return Math.max(1, CFG.towerLimit - reserve);
  }
  function aiBuild() {
    const a = S.ally, B = CFG.ai.build;
    if (S.phase !== 'combat') return false;
    // C5：给玩家留塔位。队友自建上限 = 每人上限 - reserveForPlayer（默认 5-1=4）。
    // 达到上限就停建返回 false —— updateAlly 里 aiShoot/aiServiceTowers 已在前，队友自然转修塔/射击。
    if (countTowers('ally') >= aiBuildCap()) return false;

    // 按敌人来袭方向打分：哪个扇区怪多就往哪补塔，而不是随机撒点
    const counts = new Array(B.lanes).fill(0);
    for (const e of S.enemies) {
      if (e.dead) continue;
      const ang = Math.atan2(e.pos.z, e.pos.x);
      const lane = ((Math.round(ang / (Math.PI * 2) * B.lanes) % B.lanes) + B.lanes) % B.lanes;
      counts[lane] += ((CFG.ai.threat && CFG.ai.threat[e.type]) || 1);
    }
    let lane = a.aiBuilt % B.lanes;
    let bestScore = -1;
    for (let i = 0; i < B.lanes; i++) {
      const s = counts[i] * 10 + rand(0, 2) - (i === lane ? 0.5 : 0);
      if (s > bestScore) { bestScore = s; lane = i; }
    }
    const jitter = rand(-0.18, 0.18);
    const ang = lane / B.lanes * Math.PI * 2 + jitter;
    for (let r = B.maxR; r >= B.minR - 0.1; r -= 1.5) {
      const p = V3(Math.cos(ang) * r, 0, Math.sin(ang) * r);
      if (S.towers.some(t => !t.dead && t.pos.distanceTo(p) < B.spacing)) continue;
      if (S.covers.some(c => !c.dead && c.pos.distanceTo(p) < 1.8)) continue;
      if (p.distanceTo(S.player.pos) < 2.5) continue;
      // 敌群构成决定塔型：重甲用穿甲，虫群/飞行用范围灼烧，其余按序轮换
      const types = S.enemies.filter(e => !e.dead);
      const heavy = types.filter(e => e.type === 'armored' || e.type === 'boss').length;
      const swarm = types.filter(e => e.type === 'swarm' || e.type === 'flyer').length;
      let type = B.types[a.aiBuilt % B.types.length];
      if (heavy >= 2) type = 'pierce';
      else if (swarm >= 4) type = 'flame';
      if (!CFG.towers[type]) type = 'mg';
      placeTower(type, p, 'ally');
      a.aiBuilt++; a.buildCd = B.interval;
      S.buildCount++;
      toast('队友部署了' + CFG.towers[type].name, 1600);
      return true;
    }
    return false;
  }

  function aiRevivePlayer(dt) {
    const a = S.ally, p = S.player, R = CFG.ai.revive;
    if (a.pos.distanceTo(p.pos) <= R.range) {
      a.playerRevive += R.rate * dt;
      a.aim = Math.atan2(p.pos.x - a.pos.x, p.pos.z - a.pos.z);
      if (a.playerRevive >= 1) {
        p.down = false; p.hp = playerMaxHp() * 0.5; p.reviveProgress = 0;
        a.playerRevive = 0; a.aiRevives++; S.revives++;
        SFX.revive(); FX.ring(p.pos, 3, 0x6ff0d0, 0.7);
        toast('队友把你救起来了！', 2600);
      }
    } else {
      aiMoveTo(p.pos, CFG.ai.rushSpeed, dt, R.range * 0.8);
    }
  }

  function aiServiceCore(dt) {
    const a = S.ally, C = CFG.ai.core;
    a.coreCd = Math.max(0, a.coreCd - dt);
    const core = V3(0, 0, 0);
    const close = a.pos.distanceTo(core) < 8;
    if (!close) aiMoveTo(core, CFG.ai.rushSpeed, dt, 6);
    if (close && a.coreCd <= 0 && S.core.hp < CFG.coreHp * C.cap) {
      const before = S.core.hp;
      S.core.hp = Math.min(CFG.coreHp * C.cap, S.core.hp + C.amount);
      setBar(D.coreBar, S.core.hp / CFG.coreHp);
      setText(D.coreTxt, Math.ceil(S.core.hp));
      a.coreCd = C.interval; a.aiCoreHeals++;
      FX.ring(core, 3.2, 0x7ff0d8, 0.5);
      toast('队友修复核心 +' + Math.round(S.core.hp - before), 1800);
    }
  }

  function aiServiceTowers(dt) {
    const a = S.ally, R = CFG.ai.repair;
    a.repairCd = Math.max(0, a.repairCd - dt);
    let best = null, worst = 1;
    for (const t of S.towers) {
      if (t.dead || t.hp / t.maxHp >= R.at) continue;
      const ratio = t.hp / t.maxHp;
      if (ratio < worst) { worst = ratio; best = t; }
    }
    if (!best) return false;
    if (aiMoveTo(best.pos, CFG.ai.moveSpeed, dt, 2.0) && a.repairCd <= 0) {
      const got = repairTower(best, R.amount);
      if (got > 0.5) { a.aiRepaired++; a.repairCd = R.interval; }
    }
    return true;
  }

  function updateAlly(dt) {
    // 联机模式下没有 AI 队友（另一个玩家就是队友）
    if (!CFG.ai.enabled || S.net.active) return;
    const a = S.ally, J = CFG.ai;
    if (a.soul || a.down) return;       // 灵魂态/倒地不行动
    a.buildCd = Math.max(0, a.buildCd - dt);
    a.playerRevive = Math.max(0, a.playerRevive - dt * 0.35);

    // 1) 玩家倒地：放下一切冲过去救
    if (S.player.down && !S.player.soul) { aiRevivePlayer(dt); aiShoot(dt); return; }

    aiShoot(dt);                        // 赶路时也持续输出，这是"强力"的基础

    // 2) 核心告急：回防并修复
    if (S.core.hp < CFG.coreHp * J.core.at) { aiServiceCore(dt); return; }

    // 3) 有残血塔：去修
    if (aiServiceTowers(dt)) return;

    // 4) 补塔：冷却到 / 有空位就补
    if (a.buildCd <= 0) aiBuild();

    // 5) 自主作战：不再跟随玩家 —— 自己找最近的怪打，没怪就在防线内巡逻
    let nearest = null, nd = 1e9;
    for (const e of S.enemies) {
      if (e.dead) continue;
      const d = Math.hypot(a.pos.x - e.pos.x, a.pos.z - e.pos.z);
      if (d < nd) { nd = d; nearest = e; }
    }
    if (nearest) {
      // 走到 7m 就够（射程 30m），不贴脸；也不越过防线追出太远
      const goal = nearest.pos.clone();
      const gr = Math.hypot(goal.x, goal.z);
      if (gr > 26) goal.multiplyScalar(26 / Math.max(1e-3, gr));
      a.aim = Math.atan2(goal.x - a.pos.x, goal.z - a.pos.z);
      aiMoveTo(goal, J.moveSpeed, dt, 7);
    } else {
      // 巡逻：在核心外围环游，每 6~11 秒换一个落点，不往玩家身上贴
      a.patrolT = (a.patrolT == null ? 0 : a.patrolT) - dt;
      const dg = a.patrolGoal ? Math.hypot(a.pos.x - a.patrolGoal.x, a.pos.z - a.patrolGoal.z) : 0;
      if (!a.patrolGoal || a.patrolT <= 0 || dg < 2.2) {
        const ang = Math.random() * Math.PI * 2;
        const rad = 8 + Math.random() * 6;
        a.patrolGoal = V3(Math.cos(ang) * rad, 0, Math.sin(ang) * rad);
        a.patrolT = 6 + Math.random() * 5;
      }
      a.aim = Math.atan2(a.patrolGoal.x - a.pos.x, a.patrolGoal.z - a.pos.z);
      aiMoveTo(a.patrolGoal, J.moveSpeed * 0.55, dt, 1.6);
    }
  }

  // ===== 合击 =====
  function tryUlt() {
    const p = S.player, a = S.ally;
    if (S.ults > 0 || p.energy < 100 || a.energy < 100 || p.pos.distanceTo(a.pos) > 10 || p.down || p.soul) {
      if (p.energy < 100) toast('武器能量不足');
      else if (a.energy < 100) toast('队友能量不足');
      else if (p.pos.distanceTo(a.pos) > 10) toast('离队友太远（需 10 米内）');
      return;
    }
    p.energy = 0; a.energy = 0;
    S.ults++;
    const center = p.pos.clone().add(a.pos).multiplyScalar(0.5);
    FX.ring(center, 8, 0xa5b4fc, 1.2);
    SFX.ult();
    banner(D.phaseBanner, '合击 · 全场清场！', 2600);
    for (let i = S.enemies.length - 1; i >= 0; i--) {
      const e = S.enemies[i];
      if (e.dead || e.pos.distanceTo(center) > 8) continue;
      if (e.type === 'swarm' || e.type === 'flyer') killEnemy(e);
      else damageEnemy(e, e.maxHp * (isBossType(e.type) ? 0.05 : 0.3), 'ult');
    }
  }

  // ===== T14：按武器 id 重建第一人称模型（含握持位姿）=====
  function setWeaponModel(weaponId) {
    const hold = (M.WEAPON_HOLD && M.WEAPON_HOLD[weaponId]) || M.WEAPON_HOLD.rifle;
    // 必须先销毁旧模型：每切一次会留下 2 个 BufferGeometry，不释放就是内存泄漏
    if (weaponModel) {
      camera.remove(weaponModel);
      weaponModel.traverse(o => {
        if (!o.isMesh) return;
        // T16B：枪口火光几何按武器缓存共享，销毁会切断缓存，下次切回来就没了
        if (o.geometry && !o.geometry.userData.shared) o.geometry.dispose();
        if (o.material && (o.material.__soulBase || o.material.userData.own)) o.material.dispose();
      });
    }
    weaponModel = M.makeWeapon(weaponId);
    // 调试：?wpos=x,y,z&wrot=x,y,z 覆盖持枪位姿（只在手部对位时用，不影响正常玩法）
    try {
      const _q = new URLSearchParams(location.search);
      if (_q.get('wpos')) { const v = _q.get('wpos').split(',').map(Number); if (v.length === 3) hold.pos = v; }
      if (_q.get('wrot')) { const v = _q.get('wrot').split(',').map(Number); if (v.length === 3) hold.rot = v; }
    } catch (e) {}
    // FOV 75 下 0.6m 处的模型透视畸变极大，整体缩到 0.58 才看得出完整轮廓
    // T25：允许每把武器自带 scale（AK 重做后比原来短，0.55 才不顶到画面右下角）
    weaponModel.scale.setScalar(hold.scale || 0.58);
    // 基准位姿写进 userData：后坐力/摆动动画都从这里取，不再写死步枪的 -0.55 / 0.32
    weaponModel.userData.basePos = hold.pos.slice();
    weaponModel.userData.baseRot = hold.rot.slice();
    weaponModel.position.set(hold.pos[0], hold.pos[1], hold.pos[2]);
    weaponModel.rotation.set(hold.rot[0], hold.rot[1], hold.rot[2]);
    camera.add(weaponModel);
    muzzleFlash = weaponModel.userData.flash;
    if (S.player && S.player.soul) setSoulVisual(true);   // 灵魂态期间切武器，透明度要跟上
  }

  // ===== T12：武器切换 =====
  function setWeapon(id) {
    const w = CFG.weapons[id];
    if (!w) return false;
    CFG.weapon = w;                       // 保留 CFG.weapon 名字，旧代码全部照旧
    S.weaponId = id;
    setWeaponModel(id);                   // T14：模型/位姿/枪口闪光一起换
    const p = S.player;
    p.ammo = (w.mag || 0) + (w.mag ? S.mods.magBonus : 0);
    p.reloading = 0; p.reloadDur = 0; p.reloadStage = p.reloadStageLast = '';
    p.reloadOff.x = p.reloadOff.y = p.reloadOff.z = 0;
    p.reloadOff.rx = p.reloadOff.ry = p.reloadOff.rz = 0;
    p.flinchT = p.dryT = 0; S.reloadU = 0; S.reloadStage = ''; S.animFreeze = false;
    if (D.reloadHint) D.reloadHint.classList.add('hidden');
    p.heat = 0; p.charging = 0; p.comboIdx = -1;
    p.comboAt = 0; p.comboWeapon = ''; p.meleeQueue = [];        // T48：连段窗口 / 待结算节拍
    p.dashT = 0; p.dashLeft = 0; p.dashPierce = null; p.dashHitSet = null;
    // T23：切武器必须归零蓄力姿态，否则弓的弦会保持上一把的拉开位置
    S.drawU = 0; S.drawStage = ''; S.drawStep = -1; S.drawFull = false;
    S.releaseT = 0; S.releaseFrom = 0; S.drawFreeze = -1;
    const dw = p.drawOff;
    dw.x = dw.y = dw.z = dw.rx = dw.ry = dw.rz = 0;
    WANIM.drawPose(0, dw);
    // T20：切武器必须把挥砍状态清干净，否则新武器会继承上一把的半途刀姿
    p.swingT = 1; p.swingKind = ''; p.swingDur = 0.2; p.swingArcDone = true;
    const so = p.swingOff;
    so.x = so.y = so.z = so.rx = so.ry = so.rz = 0;
    S.swingRoll = 0;
    D.crosshair.style.borderColor = '';
    D.crosshair.style.transform = '';
    if (D.weaponName) {
      D.weaponName.style.whiteSpace = 'nowrap';      // 防止「突击步枪」被折成竖排
      D.weaponName.style.color = (SCHOOL_LABEL[w.school] || SCHOOL_LABEL.melee)[1];
    }
    return true;
  }

  // 从 6 把里随机 3 把，且至少覆盖 2 个流派
  function rollWeaponChoices(n) {
    n = n || 3;
    const all = Object.keys(CFG.weapons);
    const pool = all.slice(), picked = [];
    while (picked.length < n && pool.length) picked.push(pool.splice(Math.floor(Math.random() * pool.length), 1)[0]);
    if (new Set(picked.map(id => CFG.weapons[id].school)).size < 2 && picked.length) {
      const other = all.find(id => !picked.includes(id) && CFG.weapons[id].school !== CFG.weapons[picked[0]].school);
      if (other) picked[picked.length - 1] = other;
    }
    return picked;
  }

  const SCHOOL_LABEL = { arcane: ['法术', '#9d7bff'], mechanical: ['机械', '#6ad7ff'], melee: ['冷兵器', '#ffcf6a'] };

  function openWeaponDraft() {
    S.weaponChoices = rollWeaponChoices(3);
    S.phase = 'weapon';
    setText(D.upTitle, '开局 · 选择你的武器');
    setText(D.upFoot, '按 1 / 2 / 3 选择 · 选定后立刻开战');
    setText(D.upTimer, '选武器');
    D.upGrid.innerHTML = S.weaponChoices.map((id, i) => {
      const w = CFG.weapons[id];
      const s = SCHOOL_LABEL[w.school] || SCHOOL_LABEL.melee;
      return `<div class="up-card" data-i="${i}">
        <div class="up-idx">[ ${i + 1} ]</div>
        <div class="up-name">${w.name}<span style="font-size:10px;margin-left:6px;padding:1px 5px;border-radius:4px;background:rgba(255,255,255,.08);color:${s[1]}">${s[0]}</span></div>
        <div class="up-desc">${w.desc}</div>
      </div>`;
    }).join('');
    D.upgradePanel.classList.remove('hidden');
  }

  function chooseWeapon(i) {
    if (S.phase !== 'weapon' || i < 0 || i >= S.weaponChoices.length) return;
    WANIM.cancelInspect();                     // T24：切枪打断检视（旧模型即将销毁）
    setWeapon(S.weaponChoices[i]);
    S.weaponChoices = [];
    closeUpgrade();
    SFX.upgrade();
    toast('武器：' + CFG.weapon.name);
    // 联机：把武器选择告知服务端（按 weaponId 查权威伤害），并在选完后通知服务端开局。
    // NET：nodeMode=true → 服务端不自动开波；联机也走流派双选（loadout 上报）+ 节点地图
    if (S.net.active) {
      if (window.Net && Net.connected) {
        Net.send({ type: 'weapon', weaponId: S.weaponId });
        Net.start(true);
      } else {
        S.net.startPending = true;   // 还没连上，afterJoined 会补发 start
      }
      S.net.awaitingWeapon = false;
    }
    // C3：选完武器 → 先选队友流派（决定共鸣/反应）→ 再进节点地图
    // D3：无尽模式跳过流派选择与节点地图，直接连续波次
    if (S.endless) startWave(1);
    else SCHOOL.open(playerSchool());
  }

  // ===== 波次与三选一 =====
  // P4：opts = { hpMul, countMul, boss, label, nodeType }，只作用于本次刷怪。
  // 波次表是循环取的（节点数可能多于 waves 条数），boss 固定用表尾那条。
  function startWave(n, opts) {
    opts = opts || {};
    // 上一波的刷怪计时器必须先停：否则跳波/重开会在同屏跑多个 setInterval，怪越刷越多
    if (S.waveTimer) { clearInterval(S.waveTimer); S.waveTimer = null; }
    S.wave = n;
    S.phase = 'combat';
    // 开波时把休整 UI / 商人货单收干净（跳波、验收直刷时也不会顶在 BOSS 血条上）
    if (D.restBar) D.restBar.classList.add('hidden');
    if (D.restEvent) D.restEvent.classList.add('hidden');
    S.merchantShopOpen = false;
    if (D.merchantHint) D.merchantHint.classList.add('hidden');
    const E = CFG.endless;
    // D3：无尽模式——不走节点地图，波次连续递增，每 everyBossWaves 波插一个 BOSS 波（三型循环）。
    // 波号用无尽内计数器（S.endlessWaves），从进无尽那一刻从 1 重新数，曲线/BOSS 周期都不受闯关波号影响
    if (S.endless) {
      S.endlessWaves = (S.endlessWaves || 0) + 1;
      const k = S.endlessWaves - 1;
      // P8：9 个 BOSS（第 5…45 波），第 46 波是两只终极 BOSS 同场
      const twinWave = E.bossCount * E.everyBossWaves + 1;
      const isTwin = S.endlessWaves === twinWave;
      const isBoss = opts.boss || isTwin || (S.endlessWaves % E.everyBossWaves === 0);
      opts.boss = isBoss;
      opts.twin = isTwin;
      if (isBoss && !isTwin) {
        opts.bossKind = ['breaker', 'chaser', 'summoner'][Math.floor(k / E.everyBossWaves) % 3];
      }
      opts.hpMul = (opts.hpMul || 1) * (1 + E.growthHp * k);
      opts.countMul = (opts.countMul || 1) * (1 + E.growthCount * k);
      opts.label = isTwin ? '终极' : '无尽';
    }
    const ST = CFG.structure;
    // P15：线性关卡——一关 = 完整 15 波。stg 是本关配置（第 1 关 waves/theme/layout 都是 null，等于原样）
    const stageN = Math.max(1, Math.min(S.stage || 1, (CFG.stages || []).length || 1));
    const stg = (!S.endless && CFG.stages && CFG.stages.length) ? CFG.stages[stageN - 1] : null;
    // 进关第一波时换场地（换配色 + 重排掩体）；关内后续波次不动
    // P20：联机 nodeStart 可能直接从中途波号开波（重连 / 直接进第 5 波），
    // 只认 n===1 会留在上一关的场景里（HUD 写着第 2 关，画面还是第 1 关城墙）。
    // 补一条「本关布局标记不符就补铺」——applyStageLayout 是重建式实现，重复调用不叠。
    if (stg && (n === 1 || S._layoutStage !== stg.id)) applyStageLayout(stg);
    // P6：主线走固定结构 —— 第 5/10/15 波是 BOSS，其余为普通波；难度按波号线性增长
    const isBoss = !!opts.boss || opts.nodeType === 'boss'
      || (!S.endless && ST.bossWaves.indexOf(n) >= 0);
    if (!S.endless && !opts.hpMul) {
      // P15：关卡血量倍率叠在关内曲线上（第 2 关 ×2.2）
      opts.hpMul = (1 + (n - 1) * ST.hpGrowth) * ((stg && stg.hpMul) || 1) * (S.nextWaveHpMul || 1);
      // P13：数量曲线可切 —— 复利（默认，撞 112 上限）或旧线性（1+(n-1)g）
      opts.countMul = (ST.countMode === 'linear'
        ? (1 + (n - 1) * ST.countGrowth)
        : Math.pow(1 + ST.countGrowth, n - 1)) * ((stg && stg.countMul) || 1);
    }
    S.nextWaveHpMul = 1;                       // 「不祥的低语」只作用于下一波
    // D2：BOSS 行为类型（breaker/chaser/summoner），随波次透传到刷怪层
    // P15：关卡可以覆盖 BOSS 顺序（第 2 关是 追猎/破塔/孵化）
    S.bossKind = isBoss
      ? (opts.bossKind || (!S.endless ? ((stg && stg.bossKinds && stg.bossKinds[n]) || ST.bossKinds[n]) : null) || null)
      : null;
    const bkCfg = isBoss && S.bossKind ? CFG.boss.kinds[S.bossKind] : null;
    // P17：第 2 关第 5 波「拾荒巨兽」、第 15 波关底「空港塔台」，各自独立模型 + 三阶段行为
    S.bossType = (isBoss && !S.endless && !opts.twin && stageN === 2 && n === 5) ? 'boss_scrapper'
      : (isBoss && !S.endless && !opts.twin && stageN === 2 && n === 10) ? 'boss_dropship'
        : (isBoss && !S.endless && !opts.twin && stageN === 2 && n === 15) ? 'boss_airtower'
        : 'boss';
    const last = CFG.waves[CFG.waves.length - 1];
    // P15：本关专属 15 波表优先；第 1 关仍走原表（前 5 条循环，末条是 BOSS 位）
    const cfg = isBoss
      ? last
      : ((stg && stg.waves) ? (stg.waves[n - 1] || stg.waves[stg.waves.length - 1])
        : CFG.waves[(n - 1) % (CFG.waves.length - 1)]);
    if (!cfg) { endGame(true); return; }
    S.waveHpMul = opts.hpMul || 1;
    // BOSS 波固定 1 只（双生战 2 只）：数量倍率只作用于小怪波，否则后期一屏 5 个 BOSS
    // P9：小怪基数改用 structure.baseCount（24 起），不再吃旧 waves 表里 12–18 的小数字
    const baseCount = ST.baseCount || cfg.count;
    const count = opts.twin ? 2 : (isBoss ? 1 : Math.max(1, Math.round(baseCount * (opts.countMul || 1))));
    S.wavePlan = { count, hpMul: S.waveHpMul, countMul: opts.countMul || 1, boss: isBoss, twin: !!opts.twin, type: opts.nodeType || 'combat', bossKind: S.bossKind, stage: stg ? stageN : 0 };
    const stageTag = stg ? ('第 ' + stageN + ' 关 · ') : '';
    // P19：第 2 关 BOSS 换成了独立型号（拾荒巨兽/断翼运载机/空港塔台），
    // banner 不能再一律报旧 bossKind 的 label（否则「拾荒巨兽」会被写成「追猎者」）
    const bossLabel = (isBoss && S.bossType && S.bossType !== 'boss' && CFG.enemies[S.bossType])
      ? CFG.enemies[S.bossType].name
      : (bkCfg ? bkCfg.label : '');
    banner(D.waveBanner, opts.twin
      ? '终极 BOSS · 双生降世'
      : (isBoss
        ? (S.endless
            ? '无尽 · 第 ' + n + ' 波 BOSS' + (bossLabel ? ' · ' + bossLabel : '')
            : stageTag + 'BOSS' + (bossLabel ? ' · ' + bossLabel : ''))
        : (S.endless
            ? '无尽 · 第 ' + n + ' 波'
            : stageTag + '第 ' + n + ' 波' + (opts.label && opts.label !== '战斗' ? ' · ' + opts.label : ''))), 2200);
    SFX.wave();
    // 联机：怪物由服务器刷，本端不刷
    if (S.net.active) { S.spawnTimerActive = false; return; }
    // P8：终极双生战 —— 两只 BOSS 一次性同时放出来（不走间隔刷怪）
    if (opts.twin) {
      const kinds = E.twinKinds || ['breaker', 'summoner'];
      for (let ti = 0; ti < 2; ti++) {
        S.bossKind = kinds[ti % kinds.length];
        spawnEnemyAt('boss', V3(ti === 0 ? -7 : 7, 0, 30));
      }
      // S.bossEnemy 会被后一只覆盖，指回先出来的那只（HUD 从它开始跟）
      const firstBoss = S.enemies.find(x => x.type === 'boss' && !x.dead);
      if (firstBoss) S.bossEnemy = firstBoss;
      S.spawnTimerActive = false;
      return;
    }
    let spawned = 0;
    S.spawnTimerActive = true;
    // P9：批次刷怪 —— 一波几十只逐只出场太拖沓，改成「一窝一窝」出场，
    // 同时把间隔随波次压短；同屏存活超过 maxAlive 就暂停补怪，保帧率
    const batch = Math.max(1, Math.round((ST.batchBase || 1) + (n - 1) * (ST.batchPerWave || 0)));
    const interval = Math.max(ST.intervalFloor || 0.16, cfg.interval * Math.pow(ST.intervalDecay || 0.955, n - 1));
    // P9：整波只从两条路进 —— 怪会汇成两股洪流往核心压，才有一列纵队给穿透、
    // 才有一团密堆给范围伤害；原来每 tick 全随机角，屏上是"满天星"，什么都穿不到。
    // 其中一路固定从玩家正前方来（不至于整波都在背后，玩家一脸茫然），另一路偏侧后。
    const frontA = Math.atan2(-Math.cos(S.player.yaw), -Math.sin(S.player.yaw));
    const sideA = frontA + (Math.random() < 0.5 ? 1 : -1) * rand(1.9, 2.6);
    const flows = [frontA, sideA];
    const timer = setInterval(() => {
      if (S.paused) return;                 // 暂停：跳过本次刷怪，不终止定时器
      if (S.mode !== 'playing' || spawned >= count) {
        clearInterval(timer);
        S.spawnTimerActive = false;
        return;
      }
      let alive = 0;
      for (const e of S.enemies) if (!e.dead) alive++;
      // P13：同屏上限原来只判「满了就 return」，可一窝最多 5 只，一次补怪能顶到 117。
      // 改成按剩余空位收口，上限才真的是上限。
      const room = (ST.maxAlive || 72) - alive;
      if (room <= 0) return;                       // 满屏了，等玩家清一点再补
      const ang = flows[spawned % 2] + rand(-0.24, 0.24);
      for (let bi = 0; bi < batch && bi < room && spawned < count; bi++) {
        let roll = Math.random(), acc = 0, type = 'swarm';
        for (const k in cfg.mix) { acc += cfg.mix[k]; if (roll <= acc) { type = k; break; } }
        if (isBoss) type = S.bossType || 'boss';     // P17：BOSS 波按关卡换型号
        spawnEnemy(type, ang);
        spawned++;
      }
      if (spawned >= count) { clearInterval(timer); S.spawnTimerActive = false; }
    }, interval * 1000);
    S.waveTimer = timer;
  }

  // ===== 三选一抽取（P9：稀有度加权 + 传说保底 + 同类叠层上限）=====
  function pickOne(arr) { return arr[Math.floor(Math.random() * arr.length)]; }

  // P14：卡池被抽空（所有词条都到叠层上限）时的兜底卡。
  // 不加这张，rollUpgrades 会返回空数组 → 升级面板弹出但一张卡都没有 → 阶段卡在 upgrade，怪不刷、波次不推进。
  const FALLBACK_UPGRADE = {
    id: '__refill', kind: 'util', rarity: 'common', name: '应急补给',
    desc: '回复 40 生命 · 核心 +25 · 建材 +30',
    apply: s => {
      const maxHp = window.playerMaxHp ? window.playerMaxHp() : CFG.playerHp;
      s.player.hp = Math.min(maxHp, s.player.hp + 40);
      s.core.hp = Math.min(CFG.coreHp, s.core.hp + 25);
      s.material = (s.material || 0) + 30;
    }
  };

  function rollUpgrades(n) {
    n = n || 3;
    const pool = CFG.upgrades;
    const R = CFG.rarity || { weights: { common: 52, rare: 38, legend: 10 }, legendPityBlank: 2, maxCommonStack: 3 };
    const taken = id => (S.cardCount && S.cardCount[id]) || 0;
    const maxOf = u => (u.rarity === 'common' ? Math.min(u.maxStack || R.maxCommonStack, R.maxCommonStack) : 1);
    const avail = u => taken(u.id) < maxOf(u);

    const picked = [];
    const add = u => { if (u && !picked.some(x => x.id === u.id)) picked.push(u); };

    function rarityW(u) {
      const base = (R.weights && R.weights[u.rarity || 'common']) || 50;
      // 连续全白惩罚：把白卡权重压下去，不是硬禁（池子空时还能出）
      const weak = (S.blankStreak || 0) >= (R.legendPityBlank || 2) && (u.rarity || 'common') === 'common';
      return weak ? base * 0.15 : base;
    }
    function pickWeighted(list) {
      let total = 0;
      const w = list.map(u => { const x = rarityW(u); total += x; return x; });
      let roll = Math.random() * total;
      for (let i = 0; i < list.length; i++) { roll -= w[i]; if (roll <= 0) return list[i]; }
      return list[list.length - 1];
    }

    // ① BOSS 波后的第一次升级：必出一张传说（池里还有的话）
    if (S.forceLegend) {
      S.forceLegend = false;
      const legends = pool.filter(u => u.rarity === 'legend' && avail(u));
      if (legends.length) add(pickWeighted(legends));
    }

    // ② 结构约束：至少 1 张角色项（武器）+ 1 张放置物项（塔）
    const weaponPool = pool.filter(u => u.kind === 'weapon' && avail(u));
    const towerPool = pool.filter(u => u.kind === 'tower' && avail(u));
    if (weaponPool.length) { add(pickWeighted(weaponPool)); S.draftPity.weapon = 0; } else S.draftPity.weapon++;
    if (towerPool.length) { add(pickWeighted(towerPool)); S.draftPity.tower = 0; } else S.draftPity.tower++;

    // ③ 补足剩下的：整池加权（已满层的自动排除）
    let guard = 0;
    while (picked.length < n && guard++ < 60) {
      const rest = pool.filter(u => avail(u) && !picked.some(x => x.id === u.id));
      if (!rest.length) break;
      add(pickWeighted(rest));
    }
    // ④ 池子彻底抽空 → 兜底卡顶上，绝不能返回空数组（空数组会让升级面板空白卡死）
    if (!picked.length) picked.push(FALLBACK_UPGRADE);
    // ⑤ 连白计数：整轮一张蓝/金都没有就记一次
    S.blankStreak = picked.every(u => (u.rarity || 'common') === 'common') ? (S.blankStreak || 0) + 1 : 0;
    S.lastDraft = picked;
    return picked;
  }

  function endWave() {
    addMaterial(CFG.economy.onWaveClear);          // P1：清完一波进建材
    const cur = S.run && S.run.cur;
    // P4：精英节点清完额外给建材。NET ②：联机用 nodeStart 下发的节点类型
    if ((cur && cur.type === 'elite') || (!cur && S.net.active && S.net.nodeType === 'elite')) {
      addMaterial(CFG.runMap.elite.rewardMaterial);
      toast('精英节点清空 · 建材 +' + CFG.runMap.elite.rewardMaterial);
    }
    // P6：主线通关 = 打完第 15 波（末位 BOSS）。清完直接弹「无尽 / 回主菜单」分岔。
    // NET ②：联机的 final 标记由 host 的 nodeStart 下发（S.net.finalNode）
    const ST = CFG.structure;
    // P8：无尽打完 9 个 BOSS 后的双生终极战清空 = 无尽通关
    if (S.endless && S.endlessWaves >= CFG.endless.bossCount * CFG.endless.everyBossWaves + 1) {
      banner(D.phaseBanner, '双生已陨落 · 无尽通关', 3200);
      SFX.win();
      endGame(true);
      return;
    }
    const finalHit = !S.endless
      && (S.net.active
        ? (S.net.nodeType === 'boss' && S.net.finalNode)
        : S.wave >= ST.totalWaves);
    if (finalHit) { openEndlessGate(); return; }
    // 每波清除后核心自动修复 12%（不溢出上限）——T18「核心太脆」增强
    if (S.core.hp > 0 && S.core.hp < CFG.coreHp) {
      const before = S.core.hp;
      S.core.hp = Math.min(CFG.coreHp, S.core.hp + Math.round(CFG.coreHp * 0.12));
      setBar(D.coreBar, S.core.hp / CFG.coreHp);
      setText(D.coreTxt, Math.ceil(S.core.hp));
      if (window.__audit && window.__audit.floatText) window.__audit.floatText({ x: 0, y: 3, z: 0 }, '+' + (S.core.hp - before) + ' 核心修复', 0x7ff0d8);
      toast('核心修复 +' + (S.core.hp - before));
    }
    // P6：不再弹三选一（挡住视野、打断节奏）→ 进入休整阶段
    enterRest();
  }

  // ===== P6：休整阶段 =====
  // 顶部细条提示 + 倒计时 + 按住 Q 跳过；期间可自由走动/放塔，随机事件走右侧小卡
  function enterRest() {
    const ST = CFG.structure;
    // P21【卡死修复·第二道防线】进休整前把升级卡面板与选卡锁状态收干净。
    // 任何路径只要让 draftOpen/levelDraft 残留为 true，后面 tryOpenLevelDraft 会因 draftOpen 早退、
    // openRestUpgrade 会因 draftOpen 拒绝打开 → 整局再也弹不出卡。pendingLevels 不动，卡不丢。
    // 注意这里不能调 closeUpgrade()：它会把 phase 改回 combat/prep，覆盖掉本函数的 rest。
    if (S.draftOpen || S.levelDraft || S.phase === 'upgrade') {
      D.upgradePanel.classList.add('hidden');
      if (D.cardHint) D.cardHint.classList.add('hidden');
      S.draftOpen = false;
      S.levelDraft = false;
      S.cardHidden = false;
      S.restResume = false;
    }
    S.phase = 'rest';
    S.restTimer = ST.rest.sec;
    S.restSkip = 0;
    S.restSkipping = false;
    S.restEventId = null;
    S.restUpgradeUsed = false;        // P14：每次休整只准在强化面板里拿一张卡（原来可以反复 Tab 无限抽）
    D.restBar.classList.remove('hidden');
    setText(D.restTitle, S.endless
      ? ('无尽 · 第 ' + S.wave + ' 波已清除')
      : ('第 ' + S.wave + ' 波已清除 · 共 ' + ST.totalWaves + ' 波'));
    setText(D.restTime, Math.ceil(S.restTimer));
    D.restSkipFill.style.width = '0%';
    // 休整福利：回血 + 修塔（和节点地图时代的休息节点一致）
    const p = S.player, maxHp = playerMaxHp();
    if (!p.down && !p.soul && p.hp < maxHp) {
      const before = p.hp;
      p.hp = Math.min(maxHp, p.hp + Math.round(maxHp * ST.rest.healPct));
      setText(D.hpTxt, Math.ceil(p.hp));
      setBar(D.hpBar, p.hp / maxHp);
      if (p.hp > before) toast('休整 · 生命 +' + Math.round(p.hp - before));
    }
    if (ST.rest.repairAll) S.towers.forEach(t => { if (!t.dead) t.hp = t.maxHp; });
    // 下一波预告（BOSS 波提前打招呼，玩家有时间布防）
    const next = S.wave + 1;
    if (!S.endless && ST.bossWaves.indexOf(next) >= 0) {
      banner(D.phaseBanner, 'BOSS 将至 · 第 ' + next + ' 波', 2600);
    }
    // P9：打完 BOSS 波 → 这一轮升级必出一张传说卡
    if (ST.bossWaves.indexOf(S.wave) >= 0) S.forceLegend = true;
    rollRestEvent();
  }

  // 休整阶段的随机「神秘事件」：只出在右侧小卡里，不占画面中心
  function rollRestEvent() {
    const ST = CFG.structure;
    D.restEvent.classList.add('hidden');
    if (Math.random() > ST.eventChance) return;
    const pool = ST.events || [];
    if (!pool.length) return;
    let total = 0; pool.forEach(e => total += e.weight || 1);
    let roll = Math.random() * total, ev = pool[pool.length - 1];
    for (const e of pool) { roll -= (e.weight || 1); if (roll <= 0) { ev = e; break; } }
    openRestEvent(ev);
  }

  function openRestEvent(ev) {
    S.restEventId = ev.id;
    // 流浪商人不再用卡片：真的把模型叫上场，走到核心旁边等玩家过来
    if (ev.id === 'merchant') { spawnMerchant(); return; }
    D.restEvent.classList.remove('hidden');
    setText(D.restEventTitle, ev.name);
    D.restEventTitle.style.color = ev.color || '#dff0ff';
    setText(D.restEventDesc, ev.desc || '');
    D.restEventActs.innerHTML = '';
    D.restEventClose.onclick = closeRestEvent;
    D.restEventClose.textContent = '关闭';
    if (ev.id === 'merchant') {
      // 商人：直接把三件货摆出来，点一下成交，不用再开面板
      ['repairAll', 'extraSlot', 'perk'].forEach(id => addRestAct(
        CFG.economy.buy[id].name + ' · ' + CFG.economy.buy[id].desc, '建材 ' + CFG.economy.buy[id].cost,
        () => buyFromRest(id)
      ));
    } else if (ev.id === 'supply') {
      addRestAct('撬开箱子', '建材 +12 · 弹药补满', () => {
        addMaterial(12); SRES.add('mechanical', CFG.resources.mechanical.max);
        SFX.upgrade(); toast('补给箱：建材 +12 · 弹药补满');
        finishRestEvent('撬开了补给箱');
      });
    } else if (ev.id === 'engineer') {
      addRestAct('请他留下加固防线', '本局塔位 +1', () => {
        S.extraSlot = (S.extraSlot || 0) + 1;
        SFX.upgrade(); toast('工程师留下：塔位 +1（当前 ' + playerTowerLimit() + '）');
        finishRestEvent('工程师加入了你');
      });
    } else if (ev.id === 'omen') {
      addRestAct('盯住黑暗（接战）', '下波怪物 +25% 血量 · 建材 +18', () => {
        S.nextWaveHpMul = (S.nextWaveHpMul || 1) * 1.25;
        addMaterial(18); SFX.upgrade(); toast('低语散去：下一波更凶，建材 +18');
        finishRestEvent('你选择了迎战');
      });
      addRestAct('避开它（稳一手）', '无事发生', () => finishRestEvent('你选择了谨慎'));
    }
  }

  function addRestAct(label, costTxt, fn) {
    const b = document.createElement('div');
    b.className = 're-btn';
    b.innerHTML = '<span>' + label + '</span><em>' + (costTxt || '') + '</em>';
    b.onclick = () => { if (b.classList.contains('cant')) { SFX.deny(); return; } fn(); };
    D.restEventActs.appendChild(b);
  }

  function buyFromRest(id) {
    const b = CFG.economy.buy[id];
    if (!b) return;
    if (S.material < b.cost) { SFX.deny(); toast('建材不足：' + b.name); return; }
    S.material -= b.cost;
    if (id === 'repairAll') S.towers.forEach(t => { if (!t.dead) t.hp = t.maxHp; });
    if (id === 'extraSlot') S.extraSlot = (S.extraSlot || 0) + 1;
    if (id === 'perk') grantRandomTowerPerk();
    SFX.upgrade(); refreshMaterialHud();
    toast('已购买：' + b.name);
    S.restBought = (S.restBought || 0) + 1;
    // 商人库存有限：买一件就收摊
    finishRestEvent('成交：' + b.name);
  }

  function finishRestEvent(msg) {
    D.restEventActs.innerHTML = '<div class="re-result">' + msg + '</div>';
    setTimeout(() => D.restEvent.classList.add('hidden'), 1400);
  }

  function closeRestEvent() {
    D.restEvent.classList.add('hidden');
    if (S.merchantShopOpen) S.merchantShopOpen = false;
  }

  function endRest(skipped) {
    if (S.phase !== 'rest') return;
    S.phase = 'prep';
    D.restBar.classList.add('hidden');
    D.restEvent.classList.add('hidden');
    S.restSkip = 0;
    merchantLeave();                 // P7：商人收摊走人
    if (skipped) toast('已跳过休整');
    startWave(S.wave + 1);
  }

  // ===== P7：流浪商人 —— 真模型走到核心旁，玩家靠近按住 E 交易 =====
  function spawnMerchant() {
    if (S.merchant) return S.merchant;
    if (!window.Models || !Models.makeMerchantModel) return null;
    const MC = CFG.structure.merchant;
    const mesh = Models.makeMerchantModel();
    const from = V3(MC.spawnAt[0], 0, MC.spawnAt[2]);
    const to = V3(MC.standAt[0], 0, MC.standAt[2]);
    mesh.position.copy(from);
    scene.add(mesh);
    S.merchant = { mesh, from, to, target: to, state: 'walk', walkT: 0, hold: 0, idleT: 0 };
    D.restEvent.classList.add('hidden');        // 商人上场时先收掉其它事件卡，买卖用同一张卡位
    banner(D.phaseBanner, '流浪商人来了', 1800);
    toast('有商队从场地外走进来了…');
    return S.merchant;
  }

  function despawnMerchant() {
    if (!S.merchant) return;
    scene.remove(S.merchant.mesh);
    // 商人身上的点光/自发光材质单独释放（其余已 collapse 成共享材质，不能动）
    const lamp = S.merchant.mesh.userData.lamp;
    if (lamp && lamp.material) lamp.material.dispose();
    S.merchant = null;
    S.merchantShopOpen = false;
    D.merchantHint.classList.add('hidden');
    D.restEvent.classList.add('hidden');
  }

  // 休整结束 → 商人收起摊子慢慢走出去
  function merchantLeave() {
    if (!S.merchant) return;
    if (S.merchant.state === 'leave') return;
    S.merchant.state = 'leave';
    S.merchant.target = S.merchant.from;
    S.merchantShopOpen = false;
    D.merchantHint.classList.add('hidden');
    D.restEvent.classList.add('hidden');
    toast('流浪商人收摊走了');
  }

  function updateMerchant(dt) {
    const mm = S.merchant;
    if (!mm) return;
    const MC = CFG.structure.merchant;
    const mesh = mm.mesh, legs = mesh.userData.legs || [];
    if (mm.state === 'walk' || mm.state === 'leave') {
      const dir = new T.Vector3().subVectors(mm.target, mesh.position); dir.y = 0;
      const d = dir.length();
      if (d < 0.3) {
        if (mm.state === 'walk') { mm.state = 'wait'; mesh.position.copy(mm.target); }
        else { despawnMerchant(); return; }
      } else {
        dir.normalize();
        mesh.position.addScaledVector(dir, Math.min(d, MC.walkSpeed * dt));
        mesh.rotation.y = Math.atan2(dir.x, dir.z);
        mm.walkT += dt;
        const swing = Math.sin(mm.walkT * 6.4) * 0.42;
        if (legs[0]) legs[0].rotation.x = swing;
        if (legs[1]) legs[1].rotation.x = -swing;
        mesh.userData.body.position.y = Math.abs(Math.sin(mm.walkT * 6.4)) * 0.05;
      }
    } else if (mm.state === 'wait') {
      // 站定：腿回正、呼吸起伏、转向玩家（像在招呼客人）
      if (legs[0]) legs[0].rotation.x *= 0.86;
      if (legs[1]) legs[1].rotation.x *= 0.86;
      mesh.userData.body.position.y = Math.sin(performance.now() * 0.0016) * 0.018;
      const wantYaw = Math.atan2(S.player.pos.x - mesh.position.x, S.player.pos.z - mesh.position.z);
      let dy = wantYaw - mesh.rotation.y;
      while (dy > Math.PI) dy -= Math.PI * 2;
      while (dy < -Math.PI) dy += Math.PI * 2;
      mesh.rotation.y += dy * Math.min(1, dt * 4.5);
      mm.idleT += dt;
      const lamp = mesh.userData.lampLight;
      if (lamp) lamp.intensity = 1.9 + Math.sin(performance.now() * 0.0035) * 0.35;
      const dist = Math.hypot(S.player.pos.x - mesh.position.x, S.player.pos.z - mesh.position.z);   // 水平距离，别被眼高吃掉
      const near = dist < MC.interactRange && !S.player.down && !S.player.soul;
      const show = near && !S.merchantShopOpen;
      D.merchantHint.classList.toggle('hidden', !show);
      if (show) {
        // 用真实时间计蓄力：低帧率机器上 dt 会被 clamp，按 dt 累加会「怎么按都按不满」
        if (S.keys['e']) {
          if (!mm.holdStart) mm.holdStart = performance.now();
          mm.hold = (performance.now() - mm.holdStart) / 1000;
          if (mm.hold >= MC.holdSec) { mm.hold = 0; mm.holdStart = 0; openMerchantShop(); }
        } else {
          mm.holdStart = 0;
          mm.hold = 0;
        }
        if (D.merchantHoldFill) D.merchantHoldFill.style.width = Math.min(100, (mm.hold / MC.holdSec) * 100) + '%';
      } else {
        mm.hold = 0; mm.holdStart = 0;
        if (D.merchantHoldFill) D.merchantHoldFill.style.width = '0%';
      }
      // 商店开着时玩家走远了 → 自动收起
      if (S.merchantShopOpen && dist > MC.interactRange + 2.5) closeMerchantShop();
    }
  }

  function openMerchantShop() {
    S.merchantShopOpen = true;
    D.merchantHint.classList.add('hidden');
    D.restEvent.classList.remove('hidden');
    setText(D.restEventTitle, '流浪商人');
    D.restEventTitle.style.color = '#ffc46a';
    setText(D.restEventDesc, '「都是好东西，看中了就说话。」');
    D.restEventClose.onclick = closeMerchantShop;
    D.restEventClose.textContent = '收摊';
    renderMerchantShop();
    SFX.upgrade();
  }
  function closeMerchantShop() {
    S.merchantShopOpen = false;
    D.restEvent.classList.add('hidden');
  }
  function renderMerchantShop() {
    if (!D.restEventActs) return;
    D.restEventActs.innerHTML = '';
    const goods = CFG.structure.merchant.goods;
    goods.forEach(g => {
      const can = S.material >= g.cost;
      const b = document.createElement('div');
      b.className = 're-btn' + (can ? '' : ' cant');
      b.innerHTML = '<span>' + g.name + '<br><span style="font-size:11px;color:#8fa6c4">' + g.desc + '</span></span>' +
        '<em>建材 ' + g.cost + '</em>';
      b.onclick = () => buyMerchantGood(g);
      D.restEventActs.appendChild(b);
    });
  }
  function buyMerchantGood(g) {
    if (S.material < g.cost) { SFX.deny(); toast('建材不够'); return; }
    S.material -= g.cost;
    refreshMaterialHud();
    if (g.id === 'ammo') SRES.add('mechanical', 40);
    else if (g.id === 'material') addMaterial(18);
    else if (g.id === 'heal') {
      const mx = playerMaxHp();
      S.player.hp = Math.min(mx, S.player.hp + 40);
      setText(D.hpTxt, Math.ceil(S.player.hp)); setBar(D.hpBar, S.player.hp / mx);
    }
    else if (g.id === 'slot') S.extraSlot = (S.extraSlot || 0) + 1;
    else if (g.id === 'perk') grantRandomTowerPerk();
    SFX.upgrade();
    toast('购得：' + g.name + '（建材 -' + g.cost + '）');
    renderMerchantShop();
  }

  const KIND_LABEL = { weapon: ['角色', '#7ee0ff'], tower: ['放置物', '#ffc46a'], util: ['通用', '#9fb4d0'] };
  const RARITY_LABEL = { common: ['普通', '#9fb4d0'], rare: ['稀有', '#6ad7ff'], legend: ['传说', '#ffcf5c'] };
  function renderUpgrades() {
    D.upGrid.innerHTML = S.upgradeChoices.map((u, i) => {
      const k = KIND_LABEL[u.kind] || KIND_LABEL.util;
      const rar = u.rarity || 'common';
      const r = RARITY_LABEL[rar] || RARITY_LABEL.common;
      const stack = (S.cardCount && S.cardCount[u.id]) || 0;
      const stackTxt = (rar === 'common' && stack)
        ? `<span class="up-stack">已叠 ${stack}/${(CFG.rarity && CFG.rarity.maxCommonStack) || 3}</span>` : '';
      return `<div class="up-card r-${rar}${i === S.selectedUpgrade ? ' sel' : ''}" data-i="${i}">
        <div class="up-idx">[ ${i + 1} ]</div>
        <div class="up-name">${u.name}<span class="up-rar" style="color:${r[1]}">${r[0]}</span>${stackTxt}
          <span style="font-size:10px;margin-left:6px;padding:1px 5px;border-radius:4px;background:rgba(255,255,255,.08);color:${k[1]}">${k[0]}</span></div>
        <div class="up-desc">${u.desc}</div>
      </div>`;
    }).join('');
  }
  function chooseUpgrade(i) {
    if (S.phase !== 'upgrade' || i < 0 || i >= S.upgradeChoices.length) return;
    const u = S.upgradeChoices[i];
    applyUpgrade(u);                        // P3：数值词条走 apply，机制词条走 grantPerk
    // P9：卡池层数记账 —— 数值卡最多叠 3 层就不再出，机制/传说卡只出一次
    if (!S.cardCount) S.cardCount = {};
    S.cardCount[u.id] = (S.cardCount[u.id] || 0) + 1;
    SFX.upgrade();
    toast('已选择：' + u.name);
    if (S.restResume) S.restUpgradeUsed = true;   // P14：休整期的一次抽取记到本波，防止反复开面板刷满卡池
    closeUpgrade();                 // P6：强化是可选动作，选完回到原来的阶段
  }
  function closeUpgrade() {
    D.upgradePanel.classList.add('hidden');
    S.draftOpen = false;
    S.cardHidden = false;                    // P9：结算/关闭时收起状态一起归位
    if (D.cardHint) D.cardHint.classList.add('hidden');
    if (S.levelDraft) {             // P7：升级卡 → 选完直接回战斗
      S.levelDraft = false;
      S.phase = 'combat';
      return;
    }
    if (S.restResume) { S.restResume = false; S.phase = 'rest'; return; }   // 休整期打开的 → 继续休整
    S.phase = 'prep';
    S.phaseTimer = 3;
  }

  // P6：休整期手动打开强化 / 采购（不再自动弹窗挡视野）
  function openRestUpgrade() {
    if (S.phase !== 'rest' || S.draftOpen) return false;
    if (S.restUpgradeUsed) {                 // P14：本波休整已经拿过一张了，别再开面板
      toast('本次休整已选过强化 · 下一波再来', 1600);
      return false;
    }
    S.draftOpen = true;
    S.restResume = true;
    S.cardHidden = false;
    if (D.cardHint) D.cardHint.classList.add('hidden');
    S.phase = 'upgrade';
    S.phaseTimer = 9999;            // 冻结强化倒计时：让玩家按自己节奏挑
    setText(D.upTitle, '休整 · 选择一项强化');
    setText(D.upFoot, '按 1 / 2 / 3 选择 · 按 C 收起面板 · Esc 或再按 Tab 返回休整');
    S.upgradeChoices = rollUpgrades(3);
    S.selectedUpgrade = -1;
    renderUpgrades();
    D.upgradePanel.classList.remove('hidden');
    return true;
  }
  function openRestConsume() {
    if (S.phase !== 'rest') return false;
    S.restResume = true;
    openConsume();
    S.consumeTimer = 9999;          // 休整期采购没有超时压力
    setText(D.consumeTimer, '');
    return true;
  }

  // ===== P1：建材消费面板（复用 .up-card 样式，独立 DOM，不和强化面板抢状态）=====
  function openConsume() {
    D.upgradePanel.classList.add('hidden');     // 强化面板若还开着，先收掉，避免两块叠在一起
    RUNMAP.hideAll();                          // P4：地图/商店/事件也别压在消费面板上面
    S.phase = 'consume';
    S.consumeTimer = CFG.economy.panelTimeout;
    S.consumeCards = ['repairAll', 'extraSlot', 'perk'];
    S.consumeOpened = (S.consumeOpened || 0) + 1;
    renderConsume();
    D.consumePanel.classList.remove('hidden');
    setText(D.consumeTitle, '战斗间隙 · 建材消费');
    setText(D.consumeTimer, Math.ceil(S.consumeTimer) + 's');
    setText(D.consumeFoot, consumeFootText());
  }
  function renderConsume() {
    if (!D.consumeGrid) return;
    D.consumeGrid.innerHTML = S.consumeCards.map((id, i) => {
      const b = CFG.economy.buy[id];
      if (!b) return '';
      const can = S.material >= b.cost;
      return `<div class="up-card${can ? '' : ' cant'}" data-i="${i}" data-id="${id}">
        <div class="up-idx">[ ${i + 1} ]</div>
        <div class="up-name">${b.name}</div>
        <div class="up-desc">${b.desc}</div>
        <div class="up-cost">建材 ${b.cost}${can ? '' : ' · 不足'}</div>
      </div>`;
    }).join('');
  }
  // C4：决策计数。只有玩家主动作为（买 / 明确存着）才算决策；超时按 config 开关处理。
  function recordDecision(kind) {
    if (kind === 'buy' || kind === 'save') S.decisionsMade = (S.decisionsMade || 0) + 1;
    else if (kind === 'timeout' && CFG.economy.timeoutCountsAsDecision) S.decisionsMade = (S.decisionsMade || 0) + 1;
    if (kind === 'timeout') S.decisionsTimeout = (S.decisionsTimeout || 0) + 1;
  }
  function closeConsume(reason) {
    if (S.phase !== 'consume') return;
    // C4：只有显式 reason 才记账；'buy'/'save' 算主动决策，'timeout' 按 config 开关
    if (reason) recordDecision(reason);
    D.consumePanel.classList.add('hidden');
    S.consumeTimer = 0;
    S.consumeCards = [];
    // P6：休整期打开的采购 → 关掉就回休整，不进节点地图
    if (S.restResume) { S.restResume = false; S.phase = 'rest'; return; }
    // P4：强化 + 消费都选完后，才轮到「选下一段路」。
    // NET ②：联机也走节点地图——host 开地图选路（settle → nodeStart）；guest 回 prep 等 nodeStart
    if (S.net.active) {
      if (RUNMAP && RUNMAP.openMap) RUNMAP.openMap(); else { S.phase = 'prep'; S.phaseTimer = 3; }
      return;
    }
    // D3：无尽模式不回节点地图——消费选完直接开下一波
    if (S.endless) { startWave(S.wave + 1); return; }
    RUNMAP.openMap();
  }
  function buy(id) {
    const b = CFG.economy.buy[id];
    if (!b || S.material < b.cost) { SFX.deny(); toast('建材不足：' + (b ? b.name : id)); return false; }
    S.material -= b.cost;
    // 联机：扣费也要报给服务端裁定（服务端广播 materialSync 后本地会被覆盖成权威值）
    if (S.net.active && window.Net && Net.connected) Net.send({ type: 'material', delta: -b.cost });
    if (id === 'repairAll') S.towers.forEach(t => { if (!t.dead) t.hp = t.maxHp; });
    if (id === 'extraSlot') S.extraSlot = (S.extraSlot || 0) + 1;
    if (id === 'perk') grantRandomTowerPerk();
    SFX.upgrade();
    closeConsume('buy');            // C4：主动购买 = 一次真决策
    refreshMaterialHud();
    toast('已购买：' + b.name);
    return true;
  }
  // 随机一条「塔类」词条（P3：池子里已有 6 条机制型，applyUpgrade 会分派到 grantPerk）
  function grantRandomTowerPerk() {
    const pool = CFG.upgrades.filter(u => u.kind === 'tower');
    if (!pool.length) return null;
    const u = pick(pool);
    applyUpgrade(u);
    return u.name;
  }

  // 休整阶段每帧：倒计时 + 按住 Q 蓄力跳过（松开回退，避免误触）
  function updateRest(dt) {
    const R = CFG.structure.rest;
    S.restTimer -= dt;
    setText(D.restTime, Math.max(0, Math.ceil(S.restTimer)));
    // 用真实时间蓄力（同商人）：与帧率无关，按住满 skipHold 秒就跳
    const holding = !!S.keys['q'] && !S.player.down;
    if (holding) {
      if (!S.restHoldStart) S.restHoldStart = performance.now();
      S.restSkip = (performance.now() - S.restHoldStart) / 1000;
      if (S.restSkip >= R.skipHold) { S.restHoldStart = 0; endRest(true); return; }
    } else {
      S.restHoldStart = 0;
      S.restSkip = 0;
    }
    if (D.restSkipFill) D.restSkipFill.style.width = Math.min(100, (S.restSkip / R.skipHold) * 100) + '%';
    if (S.restTimer <= 0) endRest(false);
  }

  function updatePhase(dt) {
    // P6：休整阶段 —— 只跑休整倒计时 / 按住 Q 跳过，期间玩家照常走动放塔
    if (S.phase === 'rest') { updateRest(dt); return; }
    // P6：休整期打开的强化/采购面板：冻结倒计时，等玩家自己关
    if (S.restResume) {
      if (S.phase === 'consume' || S.phase === 'upgrade') return;
      S.restResume = false;
    }
    // P1：消费面板是本地 UI，联机也要跑倒计时（否则面板永远不关）
    if (S.phase === 'consume') {
      S.consumeTimer -= dt;
      setText(D.consumeTimer, Math.max(0, Math.ceil(S.consumeTimer)) + 's');
      if (S.consumeTimer <= 0) {
        // C4：超时不再粉饰成「存着」。默认 forfeit=放弃本次（不计决策）；autoFirst=自动买第一张（防卡关）
        if (CFG.economy.timeoutPolicy === 'autoFirst' && S.consumeCards.length) {
          const first = S.consumeCards[0];
          if (S.material >= (CFG.economy.buy[first] || {}).cost) buy(first);   // buy() 内 closeConsume('buy') 记账
          else closeConsume('timeout');
        } else {
          closeConsume('timeout');
          toast('超时 · 放弃本次消费');   // C4：明示跳过有代价，不再伪装成「存着」
        }
      }
      return;
    }
    // C3：开局队友流派双选（单机限定，放在联机 return 之前；联机由服务端下发流派不走这）
    if (S.phase === 'ally') { SCHOOL.update(dt); return; }
    // 联机：波次与胜负由服务器推进
    if (S.net.active) return;
    if (S.phase === 'combat') {
      // P4：不再用 waveCount 截断波次，是否通关交给 endWave 按 boss 节点判定
      // P21【卡死修复】清波与弹升级卡必须互斥。原顺序是「先 tryOpenLevelDraft()（phase→upgrade）
      // 再判 enemies 空 endWave()（phase→rest）」——两句不是 else-if，同一帧都会跑（外层 if 已判过 combat）。
      // 结果：升级卡面板开着、休整条也开着、phase 却是 rest；而 updatePhase 首行对 rest 直接 return
      // → 卡片倒计时永久冻结在弹出那一帧（截图里的 10s），1/2/3 被 chooseUpgrade 的
      // phase==='upgrade' 守卫拒掉、C 被 toggleCardPanel 的同款守卫拒掉 → 面板挡视野且关不掉。
      // 改成「该清波就先清波并 return」，pendingLevels 不清零，下一波开波后照常弹卡。
      if (S.enemies.length === 0 && !S.spawnTimerActive) { endWave(); return; }
      tryOpenLevelDraft();                     // P7：攒够经验的升级卡在这里弹
    } else if (S.phase === 'prep') {
      S.phaseTimer -= dt;
      if (S.phaseTimer <= 0) startWave(S.wave + 1);
    } else if (S.phase === 'upgrade') {
      // P14：choices 为空是死锁源头（chooseUpgrade 会直接 return），发现就立刻收面板回战斗
      if (!S.upgradeChoices || !S.upgradeChoices.length) { closeUpgrade(); return; }
      // P9：面板收起时冻结倒计时 —— 玩家可以边打边想，想好了按 C 展开再选
      if (S.cardHidden) { setText(D.upTimer, ''); return; }
      S.phaseTimer -= dt;
      setText(D.upTimer, Math.max(0, Math.ceil(S.phaseTimer)) + 's');
      if (S.phaseTimer <= 0) {
        if (S.levelDraft) chooseUpgrade(0);      // P7：升级卡超时自动拿第一张，不一直挡着
        else { closeUpgrade(); openConsume(); }  // 旧流程：超时也照给消费机会
      }
    }
  }

  // ===== 标记 / 灵魂态队友 =====
  function updateMarkers(dt) {
    for (let i = S.markers.length - 1; i >= 0; i--) {
      const m = S.markers[i];
      m.life -= dt;
      m.mesh.rotation.y += dt * 2;
      m.mesh.position.y += Math.sin(performance.now() * 0.004 + i) * 0.005;
      if (m.life <= 0) {
        scene.remove(m.mesh);
        S.markers.splice(i, 1);
      }
    }
  }
  function updateSoul(dt) {
    const p = S.player, a = S.ally;
    if (!p.soul && !a.soul) return;
    // 灵魂共鸣：距离 3 米内冷却恢复正常
    const near = p.pos.distanceTo(a.pos) < 3;
    if (p.soul) {
      if (near) p.buildCd = Math.max(0, p.buildCd - dt * 2); // 抵消翻倍
      // 灵魂态不能攻击：强制清空开火
      S.mouse.down = false;
    }
    if (a.soul) {
      a.soulTimer -= dt;
      if (a.soulTimer <= 0) {
        a.soul = false; a.hp = CFG.allyHp * 0.5; a.pos.set(3, 1.7, 5);
        toast('队友已复活', 2200);
      }
    }
  }

  // ===== HUD =====
  // 指针锁丢失提示：不放出系统光标（放出就会被拖拽手势接管），改用一条轻提示
  let lockHintEl = null, lastLockHint = null;
  function setLockHint(on, text) {
    const key = on ? (text || '鼠标已释放 · 点一下画面继续') : '';
    if (key === lastLockHint) return;
    lastLockHint = key;
    if (!lockHintEl) {
      lockHintEl = document.createElement('div');
      lockHintEl.id = 'lockHint';
      document.body.appendChild(lockHintEl);
    }
    lockHintEl.textContent = key;
    lockHintEl.classList.toggle('hidden', !on);
  }
  let lockRetryTimer = 0, lockRetryN = 0;
  function relockPointer() {
    lockRetryN = 0;
    S.lockPending = true;
    attemptLock();
  }
  function attemptLock() {
    if (IG.EMBEDDED) { S.lockPending = false; S.cursorMode = false; syncCursor(); return; }   // 内嵌不锁
    // 锁之前先保证画布与窗口同尺寸：Chromium 的指针锁定会把系统光标夹进 canvas 矩形，
    // 画布若停在旧尺寸（如 1024x576），玩家光标就只能在那块区域活动。
    try { onResize(); } catch (_) {}
    // 根因拦截：画布没铺满窗口时绝不请求锁定，否则系统光标会被夹进小矩形
    if (!IG.canvasFillsWindow()) {
      S.lockPending = false;
      S.cursorMode = true;
      setLockHint(true, '画布未铺满窗口，已改用拖动视角');
      syncCursor();
      return;
    }
    if (S.mode !== 'playing' || document.pointerLockElement) { S.lockPending = false; return; }
    try {
      const pr = renderer.domElement.requestPointerLock();
      if (pr && pr.catch) pr.catch(onLockFail);
    } catch (_) { onLockFail(); }
  }
  // Chrome 在 Esc/主动退出后约 1.2s 内拒绝再次锁指针，所以失败要退避重试，否则会卡在“没锁也没光标”
  function onLockFail() {
    if (!S.lockPending) return;
    if (lockRetryN++ >= 4) { S.lockPending = false; return; }
    clearTimeout(lockRetryTimer);
    lockRetryTimer = setTimeout(attemptLock, 700);
  }
  // ===== 光标模式：` / Esc / 中键 切换（Alt 已让给输入法，根治手势误触）=====
  // 开：放开指针锁 + 显示系统光标，游戏继续跑但不再转视角、不能开火
  // 关：重新抓指针，回到正常战斗
  function setCursorMode(on) {
    if (S.mode !== 'playing' || S.paused) return;
    if (S.phase === 'weapon' || S.phase === 'upgrade') return;   // 这两个阶段本来就放开鼠标
    if (on === S.cursorMode) return;
    S.mouse.down = false;
    if (on) {
      S.cursorMode = true;
      openWheel(false);
      if (document.pointerLockElement) document.exitPointerLock();
      setLockHint(true, '光标模式 · ` / Esc / 中键 回到游戏');
      syncCursor();
    } else {
      // 只“请求”回锁：真正锁上之后由 pointerlockchange 把 cursorMode 关掉。
      // 这样 Chrome 的 Esc 冷却导致请求被拒时，会停在光标模式而不是变成“没光标也没锁”的怪状态。
      relockPointer();
    }
  }
  function toggleCursorMode() { setCursorMode(!S.cursorMode); }
  // 光标策略：只有「需要点东西」的阶段才把系统光标放出来，其余时间一律隐藏。
  // 战斗中即使指针锁丢了也不放光标——一旦放出，拖拽就会被系统/插件接管成「无效手势」。
  let lastCursorNeed = null;
  function syncCursor() {
    // P7：升级卡是战斗中弹出的，不能让鼠标解锁（否则玩家正开火会突然点空）→ 保持锁定，用 1/2/3 选
    const need = S.mode !== 'playing' || S.paused
      || S.phase === 'weapon'
      || (S.phase === 'upgrade' && !S.levelDraft)
      || S.cursorMode;
    if (need === lastCursorNeed) return;
    lastCursorNeed = need;
    document.body.classList.toggle('show-cursor', need);
  }

  function updateHUD() {
    const p = S.player, a = S.ally, w = CFG.weapon;
    // P6：主线显示「当前 / 总波数」，无尽显示已坚持波数
    // P15：主线再带上当前关卡号，玩家随时知道在打第几关
    setText(D.waveTxt, S.endless
      ? ('无尽 ' + (S.endlessWaves || S.wave))
      : ((CFG.stages && CFG.stages.length > 1 ? '第 ' + (S.stage || 1) + ' 关 · ' : '')
        + S.wave + ' / ' + CFG.structure.totalWaves));
    setText(D.enemyTxt, String(S.enemies.length));
    updateExpHud();                          // P7：等级 / 经验条
    setText(D.hpTxt, Math.ceil(p.hp));
    setBar(D.hpBar, p.hp / playerMaxHp());
    // T12：弹药槽跟着武器走（近战/蓄力没有弹匣）    if (D.weaponName) setText(D.weaponName, w.short || w.name);
    if (w.kind === 'auto') {
      setText(D.ammoTxt, p.ammo + ' / ' + ((w.mag || 0) + S.mods.magBonus));
      setBar(D.heatBar, p.heat / w.heatMax);
    } else if (w.kind === 'charged') {
      setText(D.ammoTxt, p.charging > 0 ? Math.round(p.charging / w.charge * 100) + '%' : '蓄力');
      setBar(D.heatBar, Math.min(1, (p.charging || 0) / w.charge));
    } else {
      // T48：连段显示当前段名与进度（连段窗口超时后回 0）
      const seqH = meleeSeq(w), segN = seqH.length;
      if (p.comboIdx >= 0 && p.comboWeapon === w.id) {
        setText(D.ammoTxt, '连段 ' + (p.comboIdx + 1) + '/' + segN + ' · ' + (seqH[p.comboIdx].name || ''));
      } else {
        setText(D.ammoTxt, '连段 0/' + segN + ' · ' + (seqH[0].name || '') + '起手');
      }
      setBar(D.heatBar, 0);
    }
    D.reloadHint.classList.toggle('hidden', p.reloading <= 0);
    setBar(D.allyHpBar, a.hp / CFG.allyHp);
    setBar(D.allyEnergyBar, a.energy / 100);
    const astate = a.soul ? '灵魂态 ' + Math.ceil(a.soulTimer) + 's'
      : a.down ? '倒地 · 需要救援' : a.energy >= 100 ? '合击就绪' : '作战中';
    setText(D.allyState, astate);
    D.allyState.classList.toggle('danger', a.down || a.soul);
    D.buildCd.textContent = p.buildCd > 0 ? p.buildCd.toFixed(1) : '';
    D.ultCd.textContent = p.energy < 100 ? Math.floor(p.energy) + '%' : '';
    D.buildSlot.classList.toggle('ready', p.buildCd <= 0);
    D.ultSlot.classList.toggle('ready', p.energy >= 100 && a.energy >= 100);
    if (S.wheelOpen) D.wheelCdTxt.textContent = p.buildCd > 0 ? p.buildCd.toFixed(1) + 's' : '就绪';
  }

  // ===== 暂停菜单（Esc）=====
  // 用独立的 S.paused，不改 S.mode：刷怪定时器在 mode!=='playing' 时会 clearInterval 永久停掉，
  // 改 mode 会导致恢复后这一波不再刷怪；paused 只让本帧逻辑跳过，恢复后原样继续。
  function pauseGame() {
    if (S.mode !== 'playing' || S.paused) return;
    S.paused = true;
    S.mouse.down = false;
    S.rmbDown = false;
    openWheel(false);
    // D3：无尽局暂停菜单显示「结束无尽」按钮（领取晶核退出）
    const pb = document.getElementById('pauseEndlessBtn');
    if (pb) pb.classList.toggle('hidden', !S.endless);
    D.pause.classList.remove('hidden');
    if (document.pointerLockElement) document.exitPointerLock();
    syncCursor();
    if (window.BGM) window.BGM.pause();    // T24：暂停时停配乐调度
  }
  function resumeGame() {
    if (!S.paused) return;
    S.paused = false;
    D.pause.classList.add('hidden');
    if (window.BGM) window.BGM.resume();   // T24：恢复配乐
    S.lastTime = performance.now();      // 丢弃暂停时长，避免恢复瞬间出现大 dt
    syncCursor();
    try { const pr = renderer.domElement.requestPointerLock(); if (pr && pr.catch) pr.catch(() => {}); } catch (_) {}
  }
  // ===== 全屏 =====
  // 浏览器自带的鼠标手势提示、地址栏都是浏览器 UI，页面放大盖不住，只有真·全屏（Fullscreen API）能遮。
  function enterFullscreen() {
    try {
      const el = document.documentElement;
      if (!document.fullscreenElement && el.requestFullscreen) {
        el.requestFullscreen({ navigationUI: 'hide' }).catch(() => {});
      }
    } catch (_) { /* 被策略拒绝就安静退回窗口模式 */ }
  }
  function exitFullscreen() {
    try {
      if (document.fullscreenElement && document.exitFullscreen) document.exitFullscreen().catch(() => {});
    } catch (_) {}
  }
  function toggleFullscreen() {
    if (document.fullscreenElement) exitFullscreen(); else enterFullscreen();
  }

  function togglePause() { S.paused ? resumeGame() : pauseGame(); }

  // ===== 开始 / 结束 =====
  // ===== P4：节点地图（实现在 js/runmap.js，避免 main.js 破 5200 行）=====
  // 只注入能力，不含任何节点逻辑：选完节点该进哪个相位由 runmap 自己决定，
  // main.js 只提供「开一波怪 / 加建材 / 加弹药 / 修塔 / 扣血 / 发词条」这些原语。
  const RUNMAP = window.createRunMap({
    CFG, S,
    startWave: (n, opts) => startWave(n, opts),
    // NET ②：host 选定节点 → 上报服务端权威开波（nodeStart 广播回双方统一驱动）
    netNodeStart: (node, opts) => netNodeStart(node, opts),
    netNodePass: t => netNodePass(t),
    netSendMapSeed: s => netSendMapSeed(s),
    playerMaxHp: () => playerMaxHp(),   // D3：装甲装备「生命上限」属性接入
    repairAllTowers: () => S.towers.forEach(t => { if (!t.dead) t.hp = t.maxHp; }),
    addMaterial: n => addMaterial(n),
    addAmmo: n => SRES.add('mechanical', n),
    damagePlayerHp: n => { S.player.hp = Math.max(1, S.player.hp - n); },
    buy: id => buy(id),
    grantPerk: () => grantRandomTowerPerk(),
    // 面板要能点 → 开面板时放开指针；选完战斗节点再抓回来（都在用户手势里调用，浏览器允许）
    releasePointer: () => IG.releasePointer(),
    relock: () => { if (!document.pointerLockElement) relockPointer(); },
    floatText, toast, SFX
  });

  // ===== C3 开局队友流派双选（实现在 js/schooldraft.js）=====
  // 放在 RUNMAP 之后：onCommit 运行时才引用 RUNMAP / refreshSchool，TDZ 安全
  const SCHOOL = window.createSchoolDraft({
    CFG, S, D, setText, SFX, toast,
    onCommit: () => {
      // 选完队友流派 → 刷新流派体感（C2 的 resonanceBonus/reactionBonus）
      refreshSchool();
      // P6：主线改为线性 15 波，不再走节点地图 → 直接开第 1 波
      if (S.net.active && RUNMAP && RUNMAP.begin) { RUNMAP.begin(); return; }
      startWave(1);
    }
  });

  // D3：生命上限动态化（装甲装备「生命上限」属性生效点）
  function playerMaxHp() {
    return Math.round(CFG.playerHp * (S.metaMaxHp || 1) * (S.hpMul || 1));
  }
  window.playerMaxHp = playerMaxHp;   // config.js 的 heal apply 运行时引用

  // D3：每局开局 mods 归位 + 叠加军械库装备专属属性（core=武器伤害 / power=移速 / aux=塔伤害）
  // armor(生命上限) 走 S.metaMaxHp → playerMaxHp()。数值全部来自 META.equipMods()（总上限 20% 内）
  const MODS_BASE = { weaponDamage: 1, weaponRof: 1, magBonus: 0, reloadMul: 1, buildCdMul: 1,
    towerDamage: 1, towerRange: 1, heatRadius: 0, moveSpeed: 1, energyGain: 1 };
  function applyMetaMods() {
    Object.assign(S.mods, MODS_BASE);
    S.metaMaxHp = 1;
    if (!window.META) return;
    // NET ④：联机用服务端合成的共享集合（双方逐项取更高）；单机用本地存档
    const em = S.net.active && S.net.metaSet ? S.net.metaSet : META.equipMods();
    if (S.net.active && !S.net.metaSet) return;      // 联机但还没收到共享集合：先按无加成开局
    S.mods.weaponDamage *= 1 + em.weaponDamagePct / 100;
    S.mods.moveSpeed   *= 1 + em.moveSpeedPct / 100;
    S.mods.towerDamage *= 1 + em.towerDamagePct / 100;
    S.metaMaxHp = 1 + em.hpPct / 100;
    netReportLoadout();                              // NET ③：乘区变化同步服务端
  }

  function startGame(stage) {
    SFX.resume();
    S.mode = 'playing';
    S.paused = false;
    S.cursorMode = false;
    // P15：关卡选择 —— 进第几关；每关独立一局（词条/塔/建材/生命全在下面清零，只继承军械库）
    S.stage = Math.max(1, Math.min(parseInt(stage, 10) || 1, (CFG.stages || []).length || 1));
    S.endless = !!S.pendingEndless;        // 上一局残留的无尽标记必须清掉，否则进第 2 关会沿用无尽曲线
    S.endlessWaves = 0;
    S.pendingEndless = false;
    S.restUpgradeUsed = false;
    S.merchantShopOpen = false;
    applyMetaMods();                       // D3：装备属性每局生效
    // NET：联机开局上报——军械库共享属性（服务端取双方更高广播）+ 伤害乘区
    if (S.net.active) { S.net.metaSet = null; S.net.finalNode = false; S.net.storyPending = false; netSendMeta(); netReportLoadout(); }
    S.material = CFG.economy.start;       // P1：每局建材清零
    S.extraSlot = 0;
    // P7：等级与经验每局重置
    S.level = 1; S.exp = 0; S.expNeed = expNeedFor(1);
    S.pendingLevels = 0; S.draftOpen = false; S.levelDraft = false; S.restResume = false;
    S.cardHidden = false;
    if (D.cardHint) D.cardHint.classList.add('hidden');
    S.nextWaveHpMul = 1;
    if (S.merchant) despawnMerchant();          // P7：商人属于单局，重开清掉
    updateExpHud();
    S.consumeOpened = 0;
    S.decisionsMade = 0; S.decisionsTimeout = 0;   // C4：决策计数每局清零
    // P3：每局词条清零（开局不该带上一局的流派）
    S.perks = {}; S.synergyOn = {}; S.movingTower = null;
    S.nomadCd = 0; S.overloadCd = 0; S.bloodpactCd = 0;
    // P9：成长/机制词条、卡池计数、代价型生命倍率，每局全部归位
    S.traits = {}; S.cardCount = {}; S.hpMul = 1;
    S.blankStreak = 0; S.forceLegend = false; S.cardDrawn = 0;
    S.player.hp = playerMaxHp();           // D3：开局满血（上限随装甲属性浮动）
    refreshMaterialHud();
    if (CFG.juice.bgm.enabled && window.BGM) window.BGM.setMode('combat');   // T24：切战斗配乐
    D.start.classList.add('hidden');
    D.hud.classList.remove('hidden');
    try { const pr = renderer.domElement.requestPointerLock(); if (pr && pr.catch) pr.catch(() => {}); } catch (_) {}
    S.lastTime = performance.now();
    initCovers();          // T13：可破坏掩体
    clearHazards();        // P16：上一局残留的燃烧区/熔岩池不能带进新关
    initBossUI();          // T13：Boss 阶段 UI
    // 单人 / 联机都要三选一：联机时玩家各自选武器（服务端按 weaponId 查权威伤害）
    // 联机开局时序：先选武器 → chooseWeapon 里再通知服务端 start，避免怪已刷出而玩家还没选武器
    S.net.awaitingWeapon = S.net.active;
    openWeaponDraft();
  }

  // ===== D3：无尽模式 / 通关分岔 =====
  // 用户定调：①闯关章节难度逐章飙升（不打无尽拿晶核升装备不一定打得过后面的章）；
  //          ②无尽入口 = 局内清完末章 BOSS 弹分岔 + 主菜单按钮（通关一次后解锁）
  function openEndlessGate() {
    if (S.mode !== 'playing') return;
    if (!document.getElementById('endlessPanel').classList.contains('hidden')) return;  // 幂等
    S.paused = true;                                // 冻结战斗，让玩家安心选
    // P15：一关 = 15 波，清完就来这里选「进无尽刷晶核 / 结算回主菜单」
    const stageN = Math.max(1, S.stage || 1);
    const stg = CFG.stages && CFG.stages[stageN - 1];
    const clearCores = (stg && stg.clearCores) || CFG.endless.storyClearCores;
    S.stageClearCores = clearCores;
    D.endlessTitle.textContent = '第 ' + stageN + ' 关已清空 · 首领已击败';
    // NET ②：联机分岔——「进入无尽」联机不开放（本卡范围外）；双方各自弹面板、各自结算存档，
    // 由房主领取触发服务端 gameover(win) 同步全队
    const net = S.net.active;
    D.endlessSub.textContent = net
      ? (isHost() ? '结算并结束本局（联机无尽暂未开放）' : '房主结算后本局结束…')
      : ('这段防线守住了：结算回主菜单，或继续进入无尽模式刷晶核'
        + (CFG.stages && CFG.stages[stageN] ? '（第 ' + (stageN + 1) + ' 关「' + CFG.stages[stageN].name + '」已解锁，回主菜单即可进入）' : ''));
    D.endlessReward.textContent = '结算奖励：晶核 +' + clearCores;
    const btnGo = document.getElementById('btnEndlessGo');
    if (btnGo) btnGo.classList.toggle('hidden', net);
    const btnCash = document.getElementById('btnEndlessCash');
    if (btnCash) btnCash.disabled = net && !isHost();
    document.getElementById('endlessPanel').classList.remove('hidden');
    if (document.pointerLockElement) document.exitPointerLock();
  }

  // 「领取结算」：标记通关存档 + 首通奖励晶核 + 结算画面。NET：host 领取 → 服务端广播 gameover(win)
  function finishStory() {
    document.getElementById('endlessPanel').classList.add('hidden');
    const stageN = Math.max(1, S.stage || 1);
    const stg = CFG.stages && CFG.stages[stageN - 1];
    const clearCores = S.stageClearCores || (stg && stg.clearCores) || CFG.endless.storyClearCores;
    if (window.META) {
      META.markCleared('story1');                    // 兼容旧判定（无尽解锁用）
      if (stg && stg.id) META.markCleared(stg.id);   // stage1 / stage2
      META.grantEquip('aux');                       // 辅助槽装备：首次领结算获得
      META.addCores(clearCores);
      S.runCores = (S.runCores || 0) + clearCores;
    }
    if (S.net.active && window.Net && Net.connected && isHost()) {
      Net.send({ type: 'storyEnd' });               // 服务端广播 gameover(win:true)，guest 同步结算
    }
    S.paused = false;
    endGame(true);
  }

  // 「进入无尽」：不结算，从下一波连续推进
  function startEndless() {
    document.getElementById('endlessPanel').classList.add('hidden');
    if (window.META) META.markEndless();
    S.endless = true;
    S.endlessWaves = 0;                    // 无尽波计数从 1 重新数（曲线/BOSS 周期不受闯关波号影响）
    S.paused = false;
    if (S.run) S.run.endless = true;
    S.runCores = S.runCores || 0;
    toast('无尽模式 · 每波更强 · 每 ' + CFG.endless.everyBossWaves + ' 波一个 BOSS · 结算按波数结晶核');
    startWave(S.wave + 1);
  }

  // 主菜单无尽入口按钮态（通关一次后点亮）
  function refreshEndlessBtn() {
    const btn = document.getElementById('endlessBtn');
    if (!btn || !window.META) return;
    const cleared = META.isStoryCleared();
    btn.classList.toggle('locked', !cleared);
    btn.textContent = cleared ? '无尽模式 · 刷晶核' : '无尽模式 · 通关闯关后解锁';
  }

  // ===== P15：关卡解锁（第 N 关要求第 N-1 关领过结算）=====
  function stageUnlocked(n) {
    if (n <= 1) return true;
    if (!window.META) return false;
    const prev = CFG.stages && CFG.stages[n - 2];
    if (!prev) return false;
    const st = META.state();
    const cleared = (st && st.progress && st.progress.cleared) || [];
    return cleared.indexOf(prev.id) >= 0;
  }

  function refreshStageBtn() {
    // P15：第 2、3 关按钮统一刷新（未解锁灰显，解锁后显示关名与血量倍率）
    for (const n of [2, 3]) {
      const btn = document.getElementById('stage' + n + 'Btn');
      if (!btn) continue;
      const ok = stageUnlocked(n);
      const stg = CFG.stages && CFG.stages[n - 1];
      btn.classList.toggle('locked', !ok);
      btn.textContent = ok
        ? ('第 ' + n + ' 关 · ' + (stg ? stg.name : '') + ' · 血量 ×' + (stg ? stg.hpMul : ''))
        : ('第 ' + n + ' 关 · 通关第 ' + (n - 1) + ' 关后解锁');
    }
  }

  // 主菜单「无尽模式」开局
  function startEndlessFromMenu() {
    if (window.META && !META.isStoryCleared()) { SFX.deny(); toast('先通关闯关模式，才能进入无尽'); return; }
    S.pendingEndless = true;
    try { sessionStorage.removeItem('tdAutoStart'); } catch (_) {}
    startGame();
  }

  function endGame(win) {
    S.mode = 'end';
    S.paused = false;
    if (window.BGM) window.BGM.stop();     // T24：结算时停背景乐，让胜负音效独占
    D.pause.classList.add('hidden');
    D.restBar.classList.add('hidden');          // P6：结算时收起休整条/事件卡
    D.restEvent.classList.add('hidden');
    clearInterval(S.waveTimer);
    clearHazards();        // P16：结算时地面残留一并清掉
    if (document.pointerLockElement) document.exitPointerLock();
    // D3：无尽结算——晶核 = 无尽坚持波数 × 每波产出，入军械库存档
    if (S.endless && window.META) {
      S.endlessCores = Math.max(0, Math.round((S.endlessWaves || 0) * CFG.endless.coresPerWave));
      META.addCores(S.endlessCores);
    }
    // P4：结算不再用波数，改用节点数（走完几个节点 / 一共几个节点）
    const totalNodes = CFG.structure.totalWaves;
    const reached = S.wave;
    if (S.endless) {
      D.endTag.textContent = '无尽结算';
      D.endTitle.textContent = '坚持了 ' + (S.endlessWaves || 0) + ' 波';
      D.endSub.textContent = S.endlessCores > 0
        ? '结晶核 +' + S.endlessCores + ' · 已存入军械库，去升级装备再战'
        : '晶核 +0 · 去军械库看看装备';
      D.endStats.innerHTML = `
      <div>坚持波数 <b>${S.endlessWaves || 0}</b></div>
      <div>击杀敌人 <b>${S.kills}</b></div>
      <div>结晶核 <b>+${S.endlessCores || 0}</b></div>
      <div>放置防御塔 <b>${S.buildCount}</b></div>
      <div>合击次数 <b>${S.ults}</b></div>
      <div>命中率 <b>${S.shots ? Math.round(S.hits / S.shots * 100) : 0}%</b></div>`;
      D.end.classList.remove('hidden');
      SFX.win();
      return;
    }
    D.endTag.textContent = win ? '任务完成' : '任务失败';
    D.endTitle.textContent = win ? '胜利' : '核心失守';
    const sN = Math.max(1, S.stage || 1);
    const sName = (CFG.stages && CFG.stages[sN - 1] && CFG.stages[sN - 1].name) || '';
    D.endSub.textContent = win
      ? ('第 ' + sN + ' 关' + (sName ? '「' + sName + '」' : '') + '已打通')
      : ('核心血量归零 · 倒在第 ' + sN + ' 关第 ' + reached + ' 波');
    D.endStats.innerHTML = `
      <div>击杀敌人 <b>${S.kills}</b></div>
      <div>关卡进度 <b>第 ${sN} 关 · ${reached} / ${totalNodes} 波</b></div>
      <div>放置防御塔 <b>${S.buildCount}</b></div>
      <div>合击次数 <b>${S.ults}</b></div>
      <div>救援队友 <b>${S.revives}</b></div>
      <div>命中率 <b>${S.shots ? Math.round(S.hits / S.shots * 100) : 0}%</b></div>`;
    D.end.classList.remove('hidden');
    win ? SFX.win() : SFX.lose();
  }

  // ===== 主循环 =====
  function loop(now) {
    // file:// 双击打开时 fetch 被禁，模型必须从 js/glbpack.js 的 base64 里解析。
    // 注入脚本是异步的：这一帧先按 url 试一次（会失败），pack 到货后清掉失败标记自动重试
    if (!S._glbBooted && window.Models && Models.ensureGLBPack) {
      S._glbBooted = true;
      Models.ensureGLBPack(function (ok) {
        if (!ok || !Models.resetGLBLoads) return;
        Models.resetGLBLoads();
        if (S.weaponId === 'staff' || S.weaponId === 'longsword') { try { setWeaponModel(S.weaponId); } catch (e) {} }
      });
    }
    // Boss 用混元3D 生成的 glb（异步，失败自动回退程序化形体）
  try {
    if (window.Models && Models.loadBossGLB) {
      Models.loadBossGLB('assets/boss/boss.glb?v=9', function (s) {
        console.log('[BossGLB]', s ? '已接入 glb Boss' : '使用程序化 Boss');
      });
    }
  } catch (e) { console.warn('[BossGLB] init failed', e); }

    // 第 2 关 BOSS「拾荒巨兽」独立 glb（混元3D → Blender，失败回退程序化版）
  try {
    if (window.Models && Models.loadScrapGLB) {
      Models.loadScrapGLB('assets/boss/scrapper.glb?v=1', function (s) {
        console.log('[ScrapGLB]', s ? '已接入 glb 拾荒巨兽' : '使用程序化拾荒巨兽');
      });
    }
  } catch (e) { console.warn('[ScrapGLB] init failed', e); }

    // 第 2 关关底 BOSS「空港塔台」glb（纯 Blender 程序化，失败回退方块塔）
  try {
    if (window.Models && Models.loadAirTowerGLB) {
      Models.loadAirTowerGLB('assets/boss/airtower.glb?v=1', function (s) {
        console.log('[AirTowerGLB]', s ? '已接入 glb 空港塔台' : '使用程序化空港塔台');
      });
    }
  } catch (e) { console.warn('[AirTowerGLB] init failed', e); }

    // 第 2 关第 10 波 BOSS「断翼运载机」glb（图生3D/程序化机身 + 程序化四旋翼）
  try {
    if (window.Models && Models.loadDropshipGLB) {
      Models.loadDropshipGLB('assets/boss/dropship.glb?v=1', function (s) {
        console.log('[DropGLB]', s ? '已接入 glb 断翼运载机' : '使用程序化运载机');
      });
    }
  } catch (e) { console.warn('[DropGLB] init failed', e); }

    // 塔 glb（火焰塔 / 机枪塔；失败自动回退程序化）
  try {
    if (window.Models && Models.loadTowerGLB) {
            Models.loadTowerGLB('flame', 'assets/towers/tower_flame.glb?v=1', function (s) {
        console.log('[TowerGLB]', s ? '已接入 glb 火焰塔' : '使用程序化火焰塔');
      });
            Models.loadTowerGLB('mg', 'assets/towers/tower_mg.glb?v=1', function (s) {
        console.log('[TowerGLB]', s ? '已接入 glb 机枪塔' : '使用程序化机枪塔');
      });
            ['frost', 'wall', 'pierce', 'drone'].forEach(function (t) {
        Models.loadTowerGLB(t, 'assets/towers/tower_' + t + '.glb?v=1', function (s) {
          console.log('[TowerGLB]', s ? '已接入 glb ' + t + ' 塔' : '使用程序化 ' + t + ' 塔');
        });
      });
    }
  } catch (e) { console.warn('[TowerGLB] init failed', e); }

    // 元素法杖 glb（第一人称武器；失败自动回退程序化法杖）
  try {
    if (window.Models && Models.loadStaffGLB) {
      Models.loadStaffGLB('assets/weapons/staff_arcane.glb?v=1', function (s) {
        console.log('[StaffGLB]', s ? '已接入 glb 元素法杖' : '使用程序化元素法杖');
        // glb 通常比三选一慢一拍：若玩家此刻已握着法杖，重建一次让新模型立刻上镜
        if (s && S.weaponId === 'staff') { try { setWeaponModel('staff'); } catch (e) {} }
      });
    }
  } catch (e) { console.warn('[StaffGLB] init failed', e); }

    // 晶核长剑 glb（第一人称武器；失败自动回退程序化长剑）
  try {
    if (window.Models && Models.loadLongswordGLB) {
      Models.loadLongswordGLB('assets/weapons/longsword_crystal.glb?v=1', function (s) {
        console.log('[LongswordGLB]', s ? '已接入 glb 晶核长剑' : '使用程序化长剑');
        // glb 晚到就重建手上武器，让新模型立刻上镜
        if (s && S.weaponId === 'longsword') { try { setWeaponModel('longsword'); } catch (e) {} }
      });
    }
  } catch (e) { console.warn('[LongswordGLB] init failed', e); }

  // P1 方案一：第一人称整枪 + 双臂 glb（AK-74M + 持枪双手，CC-BY-4.0 Cransh）。
  // 晚到就重建手上的武器；只有加载失败（或 ?rifleglb=0 回退）才去加载旧的单手 glb。
  try {
    if (window.Models && Models.loadRifleGLB) {
      Models.loadRifleGLB('assets/arms/ak74m/ak74_arms.glb?v=1', function (r) {
        console.log('[RifleGLB]', r ? '已接入整枪+双臂 glb' : '回退程序化步枪 + 右手 glb');
        if (r) { try { setWeaponModel(S.weaponId || 'rifle'); } catch (e) {} return; }
        try {
          if (Models.loadHandGLB) {
            Models.loadHandGLB('assets/hand/hand_r_grip.glb?v=3', function (h) {
              console.log('[HandGLB]', h ? '已接入写实右手 glb' : '使用程序化手');
              if (h) { try { setWeaponModel(S.weaponId || 'rifle'); } catch (e) {} }
            });
          }
        } catch (e2) { console.warn('[HandGLB] init failed', e2); }
      });
    }
  } catch (e) { console.warn('[RifleGLB] init failed', e); }

  requestAnimationFrame(loop);
    const rawDt = (now - S.lastTime) / 1000 || 0;
    let dt = Math.min(0.05, rawDt);
    S.lastTime = now;
    // T16B J1：顿帧。递减用真实时间，缩放后的 dt 只喂逻辑，渲染照常刷新
    if (S.hitStop > 0) {
      S.hitStop = Math.max(0, S.hitStop - rawDt);
      dt *= CFG.juice.hitStop.slow;        // T19：0.08 → 顿得更"死"（120ms 上限防止卡顿）
    }
    if (S.adjustLock > 0) S.adjustLock -= dt;
    renderer.info.reset();

    // 帧率显示：每 0.5 秒统计一次真实帧数
    if (rawDt > 0 && rawDt < 1) { S.fpsFrames++; S.fpsElapsed += rawDt; }
    if (S.fpsElapsed >= 0.5) {
      S.fpsCurrent = Math.round(S.fpsFrames / S.fpsElapsed);
      setText(D.fpsVal, String(S.fpsCurrent));
      const color = S.fpsCurrent >= 50 ? '#6ff0d0' : S.fpsCurrent >= 30 ? '#ffd43b' : '#ff6b6b';
      if (D.fpsVal.style.color !== color) D.fpsVal.style.color = color;
      S.fpsFrames = 0; S.fpsElapsed = 0;
    }

    // 自适应画质：连续低帧自动降档
    if (S.mode === 'playing' && !S.paused && dt > 0.001) {
      S.frameSamples.push(1 / dt);
      if (S.frameSamples.length > 90) S.frameSamples.shift();
      if (S.frameSamples.length === 90) {
        const avg = S.frameSamples.reduce((a, b) => a + b, 0) / 90;
        if (avg < 28 && S.quality !== 'low') { S.lowFpsCount++; if (S.lowFpsCount > 2) { applyQuality(S.quality === 'high' ? 'mid' : 'low'); S.lowFpsCount = 0; } }
        else S.lowFpsCount = 0;
      }
    }

    // 联机：20 Hz 上报输入（菜单阶段也发，便于验收与观战）
    if (S.net.active && window.Net && Net.connected) {
      S.net.inputAcc += dt;
      if (S.net.inputAcc >= 0.05) { S.net.inputAcc = 0; netSendInput(); }
    }

    if (S.mode === 'playing' && !S.paused) {
      refreshSchool();
      updatePlayer(dt);
      updateAlly(dt);
      updateAllyVisual(dt);   // 队友模型/光环每帧跟随
      COOP.update(dt);        // P5：共享视野相机 / 互赠冷却 / 协同处决窗口
      TVIS.update(dt);        // P6：血条 billboard / 过载冒烟 / 休眠唤醒
      updateMerchant(dt);     // P7：流浪商人走向核心 / 站定待客
      updateEnemies(dt);
      updateHazards(dt);         // P16：燃烧区/熔岩池 + 敌方弹丸 + 火种连锁
      updateTowers(dt);
      updateBoss(dt);            // T13：阶段/AOE/召唤
      updateFloats(dt);          // T13：飘字
      updateSoul(dt);
      updatePhase(dt);
      updateMarkers(dt);
      updateAllyArrow();
      updateBossHud();
      // 耐力：不攻击时每秒回复
      if (!S.mouse.down) SRES.add('melee', CFG.resources.melee.regen * dt);
      FX.update(dt);
      AFX.update(dt);                            // T16：蓄力聚拢粒子 / 刀尖拖影 逐帧推进
      updatePreview();
      updateHUD();
    }
    // 主界面：相机绕核心缓慢环绕，实时 3D 场景作为动态背景（仅菜单态，不进战斗逻辑）
    if (S.mode === 'menu') {
      const t = now * 0.00013;
      const radius = 22;
      camera.position.set(Math.cos(t) * radius, 8.5, Math.sin(t) * radius);
      camera.lookAt(0, 2.2, 0);
    }
    // 核心呼吸灯
    if (S.core.mesh && S.core.mesh.userData.coreLight)
      S.core.mesh.userData.coreLight.intensity = 1.2 + Math.sin(now * 0.002) * 0.35;
    if (S.core.mesh.userData.crystal) S.core.mesh.userData.crystal.rotation.y += dt * 0.22;
    else S.core.mesh.rotation.y += dt * 0.08;
    if (window.Scenery) Scenery.update(dt, now * 0.001, S);   // 场景氛围动画
if (window.Castle) Castle.update(dt, now * 0.001, S);      // 古堡（静态，占位）
    // 打磨：主菜单期间收起第一人称武器，别让剑/枪穿出菜单面板挡字
    if (weaponModel) weaponModel.visible = D.start.classList.contains('hidden');
    syncCursor();
    setLockHint(
      S.mode === 'playing' && !S.paused && !S.pointerLocked && S.phase !== 'weapon' && S.phase !== 'upgrade',
      S.cursorMode ? '光标模式 · ` / Esc / 中键 回到游戏' : '鼠标已释放 · 点一下画面继续'
    );

    if (S.quality === 'low') renderer.render(scene, camera);
    else composer.render();
    setText(D.fpsDraw, 'DC ' + renderer.info.render.calls);
  }

  // ===== 启动 =====
  initNet();
  try {
    initRenderer();
    SETTINGS.applyAll();           // S1：渲染器就绪后全量生效（画质/FOV/准星/音量）
    bindInput();
    FX.init(70);
    window.__TD = {
      S, renderer, scene, camera, FX, startGame, applyQuality,
      get matup() { return window.MatUp ? window.MatUp.info() : null; },   // 第二轮验收探针：贴图升级（MatUp）状态
      // 第二轮验收探针：当前后处理链与各 pass 开关 / 像素比（低画质应全关）
      get postfx() {
        const tagOf = p => (p === gtaoPass ? 'gtao' : p === ssaoPass ? 'ssao' : p === smaaPass ? 'smaa' : p === bloomPass ? 'bloom' : p === gradePass ? 'grade' : 'pass');
        return {
          pfx: !!window.PostFX,
          gtao: gtaoPass ? { enabled: gtaoPass.enabled, intensity: gtaoPass.blendIntensity } : null,
          ssao: ssaoPass ? { enabled: ssaoPass.enabled, radius: ssaoPass.kernelRadius } : null,
          smaa: smaaPass ? { enabled: smaaPass.enabled } : null,
          passes: composer ? composer.passes.map(p => tagOf(p) + ':' + (p.enabled !== false ? 'on' : 'off')) : [],
          pixelRatio: renderer.getPixelRatio()
        };
      },
      spawnEnemy, damageEnemy, killEnemy, endWave, checkSoul, tryUlt, reviveSelf, closeUpgrade,
      cam: () => ({ x: +camera.position.x.toFixed(2), y: +camera.position.y.toFixed(2),
                    z: +camera.position.z.toFixed(2), yaw: +camera.rotation.y.toFixed(3) }),   // P5 共享视野验收
      get drawCalls() { return renderer.render(scene, camera), renderer.info.render.calls; }
    };
  // T16B：强制对最近敌人打一次武器命中（验收用，不依赖真实瞄准）
  function forceHit() {
    let e = null, best = Infinity;
    for (const x of S.enemies) {
      if (x.dead) continue;
      const d = x.pos.distanceTo(S.player.pos);
      if (d < best) { best = d; e = x; }
    }
    if (!e) {
      e = spawnEnemy('swarm');
      e.pos.set(S.player.pos.x - Math.sin(S.player.yaw) * 7, 1, S.player.pos.z - Math.cos(S.player.yaw) * 7);
      e.mesh.position.copy(e.pos);
      e.proxy.position.copy(e.pos);
    }
    if (e.hp <= 2) e.hp = Math.max(50, e.maxHp);
    damageEnemy(e, 1, 'weapon', { color: 0xffd27f });
    return { type: e.type, hp: Math.round(e.hp), hitStop: +S.hitStop.toFixed(4) };
  }
  addEventListener('__forceHit', () => forceHit());   // T16B 验收钩子


    window.__audit = {
    state: () => ({
      wave: S.wave, core: S.core.hp, towers: S.towers.filter(t => !t.dead).length,
      enemies: S.enemies.filter(e => !e.dead).length,
      playerHp: S.player.hp, ammo: S.ammo, buildCd: +S.player.buildCd.toFixed(2),
      soul: S.player.soul, down: S.player.down, phase: S.phase,
      // T13 追加
      hunters: S.enemies.filter(e => !e.dead && e.type === 'hunter').length,
      bossHp: S.bossEnemy && !S.bossEnemy.dead ? Math.round(S.bossEnemy.hp) : 0,
      bossPhase: (S.bossEnemy && S.bossEnemy.phase) || 0,
      bossImmune: S.bossEnemy ? S.bossEnemy.immune : null,
      covers: S.covers.filter(c => !c.dead).length,
      disarm: +S.disarmT.toFixed(2),
      // P15 追加：关卡号 / 本关血量倍率 / 无尽标记
      stage: S.stage || 1, stageName: (CFG.stages && CFG.stages[(S.stage || 1) - 1] || {}).name || '',
      waveHpMul: +(S.waveHpMul || 1).toFixed(2), endless: !!S.endless,
      // P15：当前场上怪的种类分布（验收"每关小怪不一样"用）
      types: (() => {
        const o = {};
        for (const e of S.enemies) if (!e.dead) o[e.type] = (o[e.type] || 0) + 1;
        return o;
      })()
    }),
    res: () => ({ ...S.res }),
    // ===== P16 怪物池探针 =====
    // pool(): 场上的地面危害 / 敌方弹丸 / 潜行中的钻地虫 / 每只怪的类型与叠层
    pool: () => ({
      hazards: S.hazards.map(h => ({ kind: h.kind, x: +h.x.toFixed(1), z: +h.z.toFixed(1), life: +h.life.toFixed(2) })),
      bullets: S.ebullets.length,
      burrowed: S.enemies.filter(e => !e.dead && e.burrowed).length,
      detail: S.enemies.filter(e => !e.dead).slice(0, 40).map(e => ({
        type: e.type, hp: Math.round(e.hp), maxHp: Math.round(e.maxHp),
        stack: e.scavStack || 0, y: +e.pos.y.toFixed(2), burrowed: !!e.burrowed, fuse: e.fuseArmed ? +e.fuse.toFixed(2) : null
      }))
    }),
    // spawnType(type, x, z)：定点刷一只指定怪（验收/调试），返回落点与初始血量
    spawnType: (type, x, z) => {
      if (!CFG.enemies[type]) return null;
      const e = spawnEnemyAt(type, V3(x != null ? x : 7, 1, z != null ? z : 7));
      return e ? { type: e.type, hp: Math.round(e.hp), maxHp: Math.round(e.maxHp), burrowed: !!e.burrowed } : null;
    },
    // hazard(x, z, kind)：手动铺一片地面危害（测伤害用）
    spawnHazard: (x, z, kind) => { const h = spawnHazard(x, z, kind || 'burn'); return h ? { kind: h.kind, r: h.r, dps: h.dps } : null; },
    // arena()：机制单测用的干净场地 —— 停刷怪、清怪、回满核心与玩家、关掉结算界面
    arena: () => {
      if (S.waveTimer) clearInterval(S.waveTimer);
      S.waveTimer = null; S.spawnTimerActive = false;
      for (const e of S.enemies) if (!e.dead) e.dead = true;
      S.core.hp = CFG.coreHp;
      setBar(D.coreBar, 1);
      setText(D.coreTxt, Math.ceil(CFG.coreHp));
      S.player.hp = window.playerMaxHp ? window.playerMaxHp() : CFG.playerHp;
      S.player.down = false; S.player.soul = false;
      S.ally.hp = CFG.allyHp; S.ally.down = false;
      S.paused = false; S.phase = 'combat';       // 探针用途：别让休整/升级面板把镜头挡死
      if (S.mode === 'end') { S.mode = 'playing'; D.end.classList.add('hidden'); }
      if (D.upgradePanel) D.upgradePanel.classList.add('hidden');
      if (D.restBar) D.restBar.classList.add('hidden');
      clearHazards();
      return true;
    },
    // P6 验收：休整阶段状态（条是否在、倒计时、按住 Q 的蓄力、当前事件）
    rest: () => ({
      phase: S.phase, wave: S.wave,
      timer: +(S.restTimer || 0).toFixed(2), skip: +(S.restSkip || 0).toFixed(2),
      bar: !D.restBar.classList.contains('hidden'),
      card: !D.restEvent.classList.contains('hidden'),
      ev: S.restEventId, title: D.restEventTitle ? D.restEventTitle.textContent : '',
      acts: D.restEventActs ? D.restEventActs.children.length : 0,
      nextHpMul: +(S.nextWaveHpMul || 1).toFixed(2), material: S.material, slots: S.extraSlot || 0
    }),
    // 验收：休整期直接弹出某个事件（不依赖随机）
    forceRestEvent: (id) => {
      const ev = (CFG.structure.events || []).find(e => e.id === id);
      if (!ev) return null;
      openRestEvent(ev);
      return S.restEventId;
    },
    // 验收：结束本波 —— 停刷怪 + 清场，让 updatePhase 走到 endWave
    endWaveNow: () => {
      if (S.phase !== 'combat') return false;
      clearInterval(S.waveTimer); S.spawnTimerActive = false;
      S.enemies.forEach(e => { e.dead = true; });
      return true;
    },
    // P7 验收：经验 / 等级 / 升级卡
    level: () => ({
      lv: S.level, exp: S.exp, need: S.expNeed, pending: S.pendingLevels,
      draft: S.draftOpen, cardOpen: !D.upgradePanel.classList.contains('hidden'),
      choices: S.upgradeChoices ? S.upgradeChoices.map(u => u.name) : [],
      rarities: S.upgradeChoices ? S.upgradeChoices.map(u => u.rarity || 'common') : [],
      // P14：诊断用 —— 卡死时能直接看出是阶段/倒计时/休整标记哪一项不对
      phase: S.phase, phaseTimer: +(+S.phaseTimer || 0).toFixed(2), restResume: !!S.restResume,
      cardHidden: !!S.cardHidden, levelDraft: !!S.levelDraft
    }),
    // P9 验收：词条 / 卡池 / 数量曲线
    traits: () => ({ ...(S.traits || {}) }),
    cardCount: () => ({ ...(S.cardCount || {}) }),
    weaponMul: () => +TR.weaponDamageMul().toFixed(4),
    giveTrait: (id) => {
      const u = CFG.upgrades.find(x => x.id === id);
      if (!u) return false;
      applyUpgrade(u);
      S.cardCount = S.cardCount || {};
      S.cardCount[id] = (S.cardCount[id] || 0) + 1;
      return true;
    },
    rollDraft: (n) => rollUpgrades(n || 3).map(u => ({ id: u.id, rarity: u.rarity || 'common', kind: u.kind })),
    forceLegend: (v) => { S.forceLegend = !!v; },
    // 在玩家正前方排一列怪（测穿透），或在身边围一圈（测弹跳/冰霜）
    lineEnemies: (count, gap, dist) => {
      const p = S.player;
      const fx = -Math.sin(p.yaw), fz = -Math.cos(p.yaw);
      const out = [];
      for (let i = 0; i < count; i++) {
        const d = (dist || 8) + i * (gap || 2.5);
        out.push(spawnEnemyAt('swarm', V3(p.pos.x + fx * d, 1, p.pos.z + fz * d)).type);
      }
      return out.length;
    },
    clusterEnemies: (count, radius) => {
      const p = S.player;
      for (let i = 0; i < count; i++) {
        const a = (i / count) * Math.PI * 2;
        const r = (radius || 6) + rand(-0.6, 0.6);
        spawnEnemyAt('swarm', V3(p.pos.x + Math.cos(a) * r, 1, p.pos.z + Math.sin(a) * r));
      }
      return count;
    },
    enemyHps: () => S.enemies.filter(e => !e.dead).map(e => +e.hp.toFixed(1)),
    // 验收：停掉本波刷怪（不清场），便于在干净环境里测穿透/弹跳
    stopSpawn: () => { if (S.waveTimer) clearInterval(S.waveTimer); S.waveTimer = null; S.spawnTimerActive = false; return true; },
    spawnCount: () => S.enemies.filter(e => !e.dead).length,
    enemyPos: () => S.enemies.filter(e => !e.dead).slice(0, 10).map(e => [+e.pos.x.toFixed(1), +e.pos.z.toFixed(1)]),
    playerPos: () => [+S.player.pos.x.toFixed(1), +S.player.pos.z.toFixed(1), +S.player.yaw.toFixed(2)],
    // 验收：直接把武器换成指定型号（测穿透/冰霜要保证是远程枪）
    forceWeapon: (id) => { try { setWeapon(id); S.player.ammo = 30; return S.weaponId; } catch (e) { return 'fail:' + e.message; } },
    // 验收：清空排队的升级卡（测试刷经验后不想被面板挡住画面）
    cardHiddenNow: () => !!S.cardHidden,
    phaseTimer: () => +(S.phaseTimer || 0).toFixed(2),
    toggleCard: () => toggleCardPanel(),
    clearPending: () => {
      S.pendingLevels = 0; S.draftOpen = false; S.levelDraft = false;
      if (S.phase === 'upgrade') S.phase = 'combat';
      D.upgradePanel.classList.add('hidden');
      return true;
    },
    // 验收：绕开输入层直接开一枪，走完整「射击→伤害→机制词条」链路
    traitHit: (i, dmg) => {
      const live = S.enemies.filter(x => !x.dead);
      const e = live[i || 0];
      if (!e) return null;
      const before = live.map(x => +x.hp.toFixed(1));
      damageEnemy(e, dmg || 20, 'weapon');
      return {
        before,
        after: live.map(x => +x.hp.toFixed(1)),
        dead: live.map(x => !!x.dead),
        status: live.map(x => ({ slow: +(x.slow || 0).toFixed(2), frozen: +(x.frozen || 0).toFixed(2) }))
      };
    },
    // 验收：直接开一枪（绕开指针锁定，测真实射击链路）
    fireOnce: () => {
      const w = CFG.weapon;
      if (w.kind === 'melee') { meleeAttack(w); return 'melee:' + w.id; }
      if (w.kind === 'charged') { S.player.charging = w.charge; releaseCharge(); return 'charged:' + w.id; }
      S.player.ammo = Math.max(S.player.ammo, 5); S.player.fireCd = 0; S.player.reloading = 0;
      fireAuto(w);
      return w.id;
    },
    enemyStatus: () => S.enemies.filter(e => !e.dead).map(e => ({
      hp: +e.hp.toFixed(1), slow: +(e.slow || 0).toFixed(2), frozen: +(e.frozen || 0).toFixed(2)
    })),
    wavePlan: () => (S.wavePlan ? { count: S.wavePlan.count, hpMul: +S.wavePlan.hpMul.toFixed(3), boss: S.wavePlan.boss } : null),
    addExp: (n) => { addExp(n); return S.level; },
    // P7 验收：商人状态 + 直接把他挪到摊位门口 / 拉出商店
    merchant: () => {
      const m = S.merchant;
      if (!m) return null;
      return { state: m.state, shop: !!S.merchantShopOpen, hold: +(m.hold || 0).toFixed(2),
        pos: [+m.mesh.position.x.toFixed(2), +m.mesh.position.z.toFixed(2)],
        dist: +Math.hypot(S.player.pos.x - m.mesh.position.x, S.player.pos.z - m.mesh.position.z).toFixed(2),
        hint: !D.merchantHint.classList.contains('hidden') };
    },
    spawnMerchant: () => { const m = spawnMerchant(); return !!m; },
    warpMerchant: () => {
      if (!S.merchant) return false;
      S.merchant.mesh.position.copy(S.merchant.to).add(V3(0, 0, 0.6));
      return true;
    },
    openMerchantShop: () => { openMerchantShop(); return S.merchantShopOpen; },
    merchantBuy: (i) => {
      const g = CFG.structure.merchant.goods[i];
      if (!g) return null;
      buyMerchantGood(g);
      return { id: g.id, material: S.material };
    },
    // P8 验收：无尽结构
    enterEndless: () => { S.endless = true; S.endlessWaves = 0; S.wave = 0; startWave(1); return S.endlessWaves; },
    jumpEndless: (w) => {
      if (!S.endless) S.endless = true;
      S.enemies.forEach(e => { e.dead = true; });
      S.endlessWaves = w - 1; S.wave = w - 1;
      startWave(w);
      return { wave: S.endlessWaves, plan: S.wavePlan };
    },
    bossCountNow: () => S.enemies.filter(e => e.type === 'boss' && !e.dead).length,
    forceResume: () => { S.paused = false; if (D.pause) D.pause.classList.add('hidden'); return true; },
    // 调试探针：把玩家瞬移到指定坐标/朝向（截图与验收用）
    teleport: (x, z, yaw, pitch) => {
      S.player.pos.x = x; S.player.pos.z = z; S.player.pos.y = 1.7;
      if (typeof yaw === 'number') S.player.yaw = yaw;
      if (typeof pitch === 'number') S.player.pitch = pitch;
      S.player.vy = 0;
      return { x: S.player.pos.x, z: S.player.pos.z, yaw: S.player.yaw, pitch: S.player.pitch };
    },
    // —— P1：局内建材经济 ——
    economy: () => ({ material: S.material, extraSlot: S.extraSlot || 0, phase: S.phase,
      consumeTimer: +(S.consumeTimer || 0).toFixed(2), opened: S.consumeOpened || 0,
      towerLimit: playerTowerLimit(),
      // C4：决策计数——made=主动决策，timeout=超时放弃次数，policy=当前超时策略
      decisionsMade: S.decisionsMade || 0, decisionsTimeout: S.decisionsTimeout || 0,
      timeoutPolicy: CFG.economy.timeoutPolicy, timeoutCountsAsDecision: !!CFG.economy.timeoutCountsAsDecision }),
    addMaterial: (n) => addMaterial(n),
    buy: (id) => buy(id),
    openConsume: () => { openConsume(); return S.phase; },
    closeConsume: () => { closeConsume(); return S.phase; },
    // —— P4：节点地图 / 商店 / 事件 ——
    runMap: () => RUNMAP.state(),
    runMapGen: (seed) => RUNMAP.generate((seed >>> 0) || 1),
    runBegin: (seed) => RUNMAP.begin(seed),
    pickNode: (i) => RUNMAP.pickNode(i),
    forceNode: (type) => RUNMAP.forceNode(type),
    // D1 验收探针：按 nodes 索引结算真实节点（含章末 BOSS 的 hpMul / final 通道）
    runSettleNode: (i) => { const n = S.run && S.run.nodes[i]; return n ? RUNMAP.settle(n) : null; },
    // D2 验收探针：当前 boss 实体的行为类型 / 指定类型直刷一只 BOSS（行为单测用）
    bossKind: () => (S.bossEnemy && !S.bossEnemy.dead) ? (S.bossEnemy.bossKind || null) : null,
    waveBossKind: () => (S.wavePlan && S.wavePlan.bossKind) || null,
    spawnBossKind: (kind) => { S.bossKind = kind; const e = spawnEnemy('boss'); return e ? { kind: e.bossKind, hp: e.hp } : null; },
    // 建模验收：把 BOSS 钉在固定坐标（传 null 解冻）
    freezeBoss: (x, z) => {
      S.bossFreeze = (typeof x === 'number') ? [x, z] : null;
      return S.bossFreeze;
    },
    // 动作验收：朝向角、根节点实际 rotation.y、双腿四元数、步态幅度
    bossRig: () => {
      const e = S.bossEnemy;
      if (!e || !e.mesh) return null;
      const it = e.mesh.userData.arms || {};
      const q = (o) => o ? [+o.quaternion.x.toFixed(3), +o.quaternion.y.toFixed(3),
        +o.quaternion.z.toFixed(3), +o.quaternion.w.toFixed(3)] : null;
      return {
        yaw: +e.yaw.toFixed(3),
        meshRotY: +e.mesh.rotation.y.toFixed(3),
        legL: q(it.legL), legR: q(it.legR), armL: q(it.L),
        walkAmp: +(e.walkAmp || 0).toFixed(3),
        pos: [+e.pos.x.toFixed(2), +e.pos.z.toFixed(2)],
        box: (function () {
          const b = new T.Box3().setFromObject(e.mesh);
          const parts = [];
          e.mesh.traverse(function (o) {
            if (!o.isMesh) return;
            const bb = new T.Box3().setFromObject(o);
            parts.push({
              n: o.name,
              s: [+(bb.max.x - bb.min.x).toFixed(2), +(bb.max.y - bb.min.y).toFixed(2), +(bb.max.z - bb.min.z).toFixed(2)],
              c: [+((bb.max.x + bb.min.x) / 2).toFixed(2), +((bb.max.y + bb.min.y) / 2).toFixed(2), +((bb.max.z + bb.min.z) / 2).toFixed(2)],
              p: [+o.position.x.toFixed(2), +o.position.y.toFixed(2), +o.position.z.toFixed(2)],
              sc: [+o.scale.x.toFixed(2), +o.scale.y.toFixed(2), +o.scale.z.toFixed(2)],
              q: [+o.quaternion.x.toFixed(2), +o.quaternion.y.toFixed(2), +o.quaternion.z.toFixed(2), +o.quaternion.w.toFixed(2)]
            });
          });
          return {
            size: [+(b.max.x - b.min.x).toFixed(2), +(b.max.y - b.min.y).toFixed(2), +(b.max.z - b.min.z).toFixed(2)],
            minY: +b.min.y.toFixed(2),
            scale: +e.mesh.scale.x.toFixed(3),
            parts: parts
          };
        })()
      };
    },
    // 命中验收：从屏幕中心打一条射线，返回被打中的敌人（用来验证头/胸/腿都能命中）
    // withMesh=true 时附带射线打到 BOSS 实体模型的距离与命中点高度，用来区分「代理球没盖住」和「压根没瞄到」
    probeAim: (withMesh) => {
      raycaster.setFromCamera(V3(0, 0), camera);
      const hits = raycaster.intersectObjects(proxyGroup.children, false);
      let out = null;
      for (const h of hits) {
        const en = h.object.userData.enemy;
        if (en && !en.dead) { out = { type: en.type, hp: Math.round(en.hp), d: +h.distance.toFixed(2) }; break; }
      }
      if (withMesh) {
        const e = S.bossEnemy;
        if (e && !e.dead && e.mesh) {
          const mh = raycaster.intersectObject(e.mesh, true)[0];
          out = Object.assign({}, out || {}, {
            meshD: mh ? +mh.distance.toFixed(2) : null,
            meshY: mh ? +mh.point.y.toFixed(2) : null
          });
        }
      }
      return out;
    },
    // 建模验收探针：BOSS 世界坐标 + 实际生效材质（贴图是否真的挂上了）
    bossInfo: () => {
      const e = S.bossEnemy;
      if (!e || e.dead || !e.mesh) return null;
      const p = new T.Vector3();
      e.mesh.getWorldPosition(p);
      let m = null;
      e.mesh.traverse(o => { if (!m && o.isMesh && o.material) m = o.material; });
      return {
        pos: [+p.x.toFixed(2), +p.y.toFixed(2), +p.z.toFixed(2)],
        mat: m ? {
          name: m.name, map: !!m.map, normal: !!m.normalMap,
          mapW: (m.map && m.map.image) ? m.map.image.width : 0,
          color: m.color ? m.color.getHexString() : null,
          rough: m.roughness, metal: m.metalness,
          emissive: m.emissive ? m.emissive.getHexString() : null
        } : null
      };
    },
    // P10 验收探针：BOSS 血量/护甲/阶段/召唤是否真的刷在身边
    bossStats: () => {
      const e = S.bossEnemy;
      if (!e) return null;
      let near = 0;
      for (const x of S.enemies) {
        if (!x.dead && x.type === 'swarm' && x.pos.distanceTo(e.pos) < 7) near++;
      }
      return {
        hp: Math.round(e.hp), maxHp: Math.round(e.maxHp), phase: e.phase || 0,
        armor: +((e.armor == null ? 0 : e.armor).toFixed(2)), immune: e.immune,
        kind: e.bossKind || null, pos: [+e.pos.x.toFixed(1), +e.pos.z.toFixed(1)],
        swarmNear: near, summonT: +(S.bossSummonT || 0).toFixed(1),
        trans: S.bossTrans ? +S.bossTrans.t.toFixed(1) : 0,
        distCore: +Math.hypot(e.pos.x, e.pos.z).toFixed(2)
      };
    },
    damageBoss: (dmg) => {
      const e = S.bossEnemy;
      if (!e || e.dead) return null;
      damageEnemy(e, dmg || 1, 'burn');       // burn 不吃护甲/免疫，纯净扣血 → 走正常阶段转换
      return { hp: Math.round(e.hp), phase: e.phase || 0, trans: !!S.bossTrans };
    },
    // 验收用：把 5 秒转场直接推到结束（软渲染下真实要等 50 秒）
    skipBossTransition: () => {
      if (!S.bossTrans) return false;
      S.bossTrans.t = 0.001;
      return true;
    },
    // D3 验收探针：无尽模式 / 分岔面板 / 装备属性
    endless: () => ({ endless: !!S.endless, endlessWaves: S.endlessWaves || 0, wave: S.wave, paused: !!S.paused, mode: S.mode,
      plan: S.wavePlan ? { count: S.wavePlan.count, hpMul: +S.wavePlan.hpMul.toFixed(3), boss: S.wavePlan.boss, bossKind: S.wavePlan.bossKind } : null,
      runCores: S.runCores || 0 }),
    openEndlessGate: () => { openEndlessGate(); return { paused: S.paused, visible: !document.getElementById('endlessPanel').classList.contains('hidden') }; },
    finishStory: () => { finishStory(); return { mode: S.mode, cleared: window.META && META.isStoryCleared() }; },
    startEndless: () => { startEndless(); return { endless: !!S.endless, wave: S.wave }; },
    modsInfo: () => ({ weaponDamage: +S.mods.weaponDamage.toFixed(3), moveSpeed: +S.mods.moveSpeed.toFixed(3),
      towerDamage: +S.mods.towerDamage.toFixed(3), metaMaxHp: +((S.metaMaxHp || 1).toFixed(3)),
      playerMaxHp: playerMaxHp(), hp: S.player.hp }),
    endlessBtnState: () => { const b = document.getElementById('endlessBtn');
      return b ? { locked: b.classList.contains('locked'), text: b.textContent } : null; },
    refreshEndlessBtn: () => { refreshEndlessBtn(); const b = document.getElementById('endlessBtn');
      return b ? { locked: b.classList.contains('locked'), text: b.textContent } : null; },
    openMap: () => { RUNMAP.openMap(); return S.phase; },
    openShop: () => { RUNMAP.openShop(); return S.phase; },
    buyShop: (i) => RUNMAP.buyFromShop(i),
    closeShop: () => RUNMAP.closeShop(),
    openEvent: (id) => { RUNMAP.openEvent(id); return S.phase; },
    eventPick: (i) => RUNMAP.resolveEvent(i),
    closeEvent: () => RUNMAP.closeEvent(),
    eventIds: () => CFG.runMap.events.map(e => e.id),
    runCfg: () => JSON.parse(JSON.stringify(CFG.runMap)),
    wavePlan: () => S.wavePlan || null,
    // —— P3：质变词条 + 三件套 ——
    grantPerk: (id) => PERK.grantPerk(id),
    perks: () => ({ ...(S.perks || {}) }),
    perkState: () => ({
      perks: Object.keys(S.perks || {}),
      synergy: synergyActive(),
      loopOn: !!(S.synergyOn && S.synergyOn.loop),
      nomadCd: +(S.nomadCd || 0).toFixed(2),
      overloadCd: +(S.overloadCd || 0).toFixed(2),
      bloodpactCd: +(S.bloodpactCd || 0).toFixed(2),
      moving: S.movingTower ? S.movingTower.type : null
    }),
    // 拖塔：不按键也能验（pickup → moveTo → 冷却）
    nomadStart: () => PERK.nomadPickup(),
    nomadMoveTo: (x, z) => { const tw = S.movingTower; if (!tw) return false; tw.pos.set(x, tw.pos.y, z); tw.mesh.position.copy(tw.pos); return PERK.nomadDrop(V3(x, tw.pos.y, z)); },
    nomadState: () => ({ moving: !!S.movingTower, cd: +(S.nomadCd || 0).toFixed(2),
      towers: S.towers.filter(t => !t.dead).map(t => ({ type: t.type, x: +t.pos.x.toFixed(2), z: +t.pos.z.toFixed(2) })) }),
    // 过载自爆
    overload: () => PERK.overloadBlast(),
    // 血祭：扣血换塔（可强制落点）
    bloodpact: (x, z) => PERK.bloodPact(x == null ? null : V3(x, 0, z)),
    // 验收用：临时收回词条（验「缺一件 → 三件套不成立」）
    revokePerk: (id) => { if (S.perks) delete S.perks[id]; PERK.checkSynergySets(); return !hasPerk(id); },
    // 拆塔返还（走真实 sellTower）
    sellNearest: () => { const t = nearestPlayerTower(CFG.perks.nomad.range); return t ? { type: t.type, got: PERK.sellTower(t) } : null; },
    towerCharge: () => S.towers.filter(t => !t.dead).map(t => ({
      type: t.type, charge: +((t.charge || 0)).toFixed(2),
      rateBonusT: +((t.rateBonusT || 0)).toFixed(2), rateBonusMul: t.rateBonusMul || 1
    })),
    perkCfg: () => JSON.parse(JSON.stringify(CFG.perks)),
    synergySets: () => CFG.synergySets.map(s => ({ id: s.id, need: s.need.slice(),
      reloadBonus: s.reloadBonus, desc: s.desc })),
    // 把敌人挪到塔边上（测共振/过载半径）
    parkEnemyNear: (towerIdx, dist) => {
      const t = S.towers.filter(x => !x.dead)[towerIdx || 0];
      const list = S.enemies.filter(e => !e.dead);
      const e = list[0];
      if (!t || !e) return null;
      const d = dist == null ? 2 : dist;
      e.pos.set(t.pos.x + d, e.pos.y, t.pos.z);
      e.mesh.position.copy(e.pos);
      e.proxy.position.copy(e.pos);
      return { tower: t.type, enemy: e.type, hp: +e.hp.toFixed(1), d };
    },
    // —— P2：四类新敌人 ——
    enemyInfo: () => S.enemies.filter(e => !e.dead).map(e => ({
      type: e.type, hp: Math.round(e.hp), maxHp: Math.round(e.maxHp),
      x: +e.pos.x.toFixed(1), z: +e.pos.z.toFixed(1),
      yaw: +((e.yaw || 0) * 180 / Math.PI).toFixed(0),
      fuse: +(e.fuse || 0).toFixed(2), fromSplit: !!e.fromSplit
    })),
    // 定点伤害：走真实 damageEnemy，可指定来源位置，用来测护盾夹角
    hitEnemy: (i, dmg, source, from) => {
      const list = S.enemies.filter(e => !e.dead);
      const e = list[i];
      if (!e) return null;
      const before = e.hp;
      damageEnemy(e, dmg, source || 'weapon', from ? { from: V3(from.x, from.y || 1, from.z) } : undefined);
      return { type: e.type, before: +before.toFixed(1), after: +e.hp.toFixed(1),
        lost: +(before - e.hp).toFixed(1), dead: !!e.dead };
    },
    // 把敌人摆到指定点并朝指定角（测护盾正/背面）
    placeEnemy: (i, x, z, yawDeg) => {
      const list = S.enemies.filter(e => !e.dead);
      const e = list[i];
      if (!e) return null;
      e.pos.set(x, e.pos.y, z);
      e.yaw = (yawDeg || 0) * Math.PI / 180;
      e.mesh.position.copy(e.pos);
      e.mesh.rotation.y = e.yaw;
      e.proxy.position.copy(e.pos);
      return { type: e.type, x: +e.pos.x.toFixed(2), z: +e.pos.z.toFixed(2), yawDeg: yawDeg || 0 };
    },
    clearEnemies: () => { for (const e of S.enemies) { if (!e.dead) e.dead = true; } return S.enemies.length; },
    towerHp: () => S.towers.filter(t => !t.dead).map(t => ({ type: t.type, hp: +t.hp.toFixed(1) })),
    // 走真实 confirmBuild（含冷却/上限/间距判定），只是把落点强制指定
    buildAt: (type, x, z) => { if (type) S.wheelSel = type; S.player.buildCd = 0; return confirmBuild(V3(x, 0, z)); },
    net: () => ({ id: window.Net && Net.id, room: window.Net && Net.room,
      connected: !!(window.Net && Net.connected), active: S.net.active,
      role: S.net.role, started: S.net.started, busy: S.net.busy,
      status: ($('netStatus') || {}).textContent || '',
      hasRoom: !!($('roomBox') && !$('roomBox').classList.contains('hidden')),
      remote: Object.keys(S.remotePlayers).length, tick: S.net.snapTick,
      ghosts: Object.keys(netGhosts).length }),
    // 队友可见模型自查（验收：联机/单机都能在场景里看到队友）
    ally: () => ({
      hasMesh: !!S.ally.mesh,
      visible: !!(S.ally.mesh && S.ally.mesh.visible),
      ring: !!(S.ally.ring && S.ally.ring.visible),
      x: +S.ally.pos.x.toFixed(2), z: +S.ally.pos.z.toFixed(2),
      aim: +((S.ally.aim || 0) * 180 / Math.PI).toFixed(0),
      down: !!S.ally.down, soul: !!S.ally.soul
    }),
    // P11 验收：把队友摆到指定点、指定朝向（建模/动作截图用）
    placeAlly: (x, z, aim) => {
      S.ally.pos.set(x, S.ally.pos.y || 1.7, z);
      if (typeof aim === 'number') { S.ally.aim = aim; S.ally.yaw = aim; }
      S.ally.lastPos && S.ally.lastPos.set(x, S.ally.pos.y, z);
      if (S.ally.mesh) S.ally.mesh.position.set(x, 0, z);
      return { x: +S.ally.pos.x.toFixed(2), z: +S.ally.pos.z.toFixed(2) };
    },
    // P12 验收：写实重甲兵状态（是否已换成 glb、当前播哪个动画、材质数）
    allyIsRigged: () => !!(S.ally.mesh && S.ally.mesh.userData && S.ally.mesh.userData.rigged),
    allyAnimState: () => {
      const m = S.ally.mesh;
      if (!m || !m.userData || !m.userData.rigged) return null;
      const acts = m.userData.actions || {};
      const w = {};
      for (const k in acts) w[k] = +acts[k].getEffectiveWeight().toFixed(2);
      return { cur: m.userData.curAnim || null, weights: w, speed: +(S.ally.speed || 0).toFixed(2), clips: m.userData.clipNames || [] };
    },
    allyMatState: () => {
      const m = S.ally.mesh;
      if (!m || !m.userData) return null;
      const mats = m.userData.fxMats || [];
      return { count: mats.length, opaque: mats.filter(x => !x.transparent).length, maps: mats.filter(x => !!x.map).length };
    },
    // P11 验收：读队友四肢关节角（上臂 / 肘 / 髋 / 膝），确认分段真的在动
    allyRig: () => {
      const m = S.ally.mesh;
      if (!m || !m.userData) return null;
      const rd = (o) => o ? +o.rotation.x.toFixed(3) : null;
      return {
        body: rd(m.userData.body),
        arms: (m.userData.arms || []).map(a => ({ upper: rd(a), elbow: rd(a.userData.elbow) })),
        legs: (m.userData.legs || []).map(l => ({ hip: rd(l), knee: rd(l.userData.knee) })),
        meshes: (() => { let n = 0; m.traverse(o => { if (o.isMesh) n++; }); return n; })()
      };
    },
    // T22：战斗/换弹动作自查（验收脚本只读这些字段，不猜画面）
    anim: () => {
      const p = S.player, a = S.ally, m = weaponModel && weaponModel.userData.magazine;
      const r = (o) => ({ x: +o.x.toFixed(3), y: +o.y.toFixed(3), z: +o.z.toFixed(3),
        rx: +o.rx.toFixed(3), ry: +o.ry.toFixed(3), rz: +o.rz.toFixed(3) });
      const am = a && a.mesh;
      return {
        reloading: +p.reloading.toFixed(3), dur: +(p.reloadDur || 0).toFixed(3),
        u: +(S.reloadU || 0).toFixed(3), stage: S.reloadStage || p.reloadStage || '',
        off: r(p.reloadOff), idle: r(p.idleOff),
        flinch: +p.flinchT.toFixed(3), dry: +p.dryT.toFixed(3),
        mag: m ? { y: +m.position.y.toFixed(3), op: +m.material.opacity.toFixed(3), visible: m.visible } : null,
        ally: {
          speed: +(a.speed || 0).toFixed(2), fire: +(a.fireAnim || 0).toFixed(2),
          legs: ((am && am.userData.legs) || []).map(o => +o.rotation.x.toFixed(3)),
          arms: ((am && am.userData.arms) || []).map(o => +o.rotation.x.toFixed(3)),
          armBases: ((am && am.userData.arms) || []).map(o => +(o.userData.base || 0).toFixed(3)),
          bodyX: am && am.userData.body ? +am.userData.body.rotation.x.toFixed(3) : 0,
          bodyY: am && am.userData.body ? +am.userData.body.position.y.toFixed(3) : 0
        }
      };
    },
    hurt: (v) => { damagePlayer(v == null ? 8 : v); return +(S.player.flinchT || 0).toFixed(3); },
    animPose: (u) => {                          // 冻结换弹某一帧（截图/确定性断言）
      const p = S.player;
      if (!(p.reloading > 0)) {
        p.reloading = (CFG.weapon.reload || 1.4) * S.mods.reloadMul;
        p.reloadDur = p.reloading;
      }
      S.animFreeze = true;
      const uu = Math.max(0, Math.min(1, +u || 0));
      const st = WANIM.reloadPose(uu, p.reloadOff);
      const m = weaponModel && weaponModel.userData.magazine;
      const mr = WANIM.magRest(m);
      if (m) { m.position.set(mr.x + st.magX, mr.y + st.magY, mr.z + st.magZ); m.material.opacity = st.magOp; }
      // T33：冻结帧也要把握弹匣的左手摆到位，否则截图里手和弹匣是分离的
      const mh = weaponModel && weaponModel.userData.magHand;
      if (mh && mh.userData.rest) {
        const r0 = mh.userData.rest;
        const sag = (1 - st.magOp) * 0.22;
        mh.position.set(r0.x + st.magX * 0.25, r0.y + st.magY * 0.62 - sag, r0.z + st.magZ * 0.55);
      }
      S.reloadU = uu; S.reloadStage = p.reloadStage = st.stage;
      if (D.reloadHint) setText(D.reloadHint, '换弹中… ' + Math.round(uu * 100) + '%');
      return window.__audit.anim();
    },
    animFree: () => {
      S.animFreeze = false;
      const p = S.player;
      p.reloading = 0; p.reloadDur = 0; p.reloadStage = p.reloadStageLast = '';
      S.reloadU = 0; S.reloadStage = '';
      return true;
    },
    inspect: () => ({ t: S.player.inspectT, u: S.inspectU || 0, off: { ...S.player.inspectOff } }),   // T24
    animTune: (patch) => {
      const q = patch || {};
      for (const k of Object.keys(q)) {
        if (q[k] && typeof q[k] === 'object' && !Array.isArray(q[k]) && CFG.anim[k] && typeof CFG.anim[k] === 'object') Object.assign(CFG.anim[k], q[k]);
        else CFG.anim[k] = q[k];
      }
      return JSON.parse(JSON.stringify(CFG.anim));
    },
    // T21：强力 AI 自查 / 热调 / 强制触发（验收用）
    ai: () => ({
      enabled: !!CFG.ai.enabled, built: S.ally.aiBuilt, repaired: S.ally.aiRepaired,
      coreHeals: S.ally.aiCoreHeals, revives: S.ally.aiRevives,
      buildCd: +S.ally.buildCd.toFixed(2), repairCd: +S.ally.repairCd.toFixed(2),
      coreCd: +S.ally.coreCd.toFixed(2), playerRevive: +S.ally.playerRevive.toFixed(2),
      allyTowers: countTowers('ally'), x: +S.ally.pos.x.toFixed(2), z: +S.ally.pos.z.toFixed(2)
    }),
    aiCfg: () => JSON.parse(JSON.stringify(CFG.ai)),
    aiTune: (patch) => {
      const p = patch || {};
      for (const k of Object.keys(p)) {
        if (p[k] && typeof p[k] === 'object' && !Array.isArray(p[k]) && CFG.ai[k] && typeof CFG.ai[k] === 'object') Object.assign(CFG.ai[k], p[k]);
        else CFG.ai[k] = p[k];
      }
      return JSON.parse(JSON.stringify(CFG.ai));
    },
    aiBuildNow: () => aiBuild(),
    // C5：AI 留位探针——验收「队友塔数不越界、玩家仍有塔位」
    aiBuildReserve: () => ({
      allyTowers: countTowers('ally'), playerTowers: countTowers('player'),
      cap: aiBuildCap(), reserve: CFG.ai.build.reserveForPlayer || 0,
      towerLimit: CFG.towerLimit, playerLimit: playerTowerLimit(),
      canBuild: countTowers('ally') < aiBuildCap(),   // 队友是否还会再建
      playerCanPlace: countTowers('player') < playerTowerLimit()  // 玩家是否还有活跃塔位
    }),
    aiRepairNow: () => {
      // 强制验收：把 AI 送到残血塔旁再修，避免距离因素让断言变成时序赌博
      const t = S.towers.find(x => !x.dead && x.hp < x.maxHp * CFG.ai.repair.at);
      if (t) S.ally.pos.set(t.pos.x + 1.2, 1.7, t.pos.z);
      S.ally.repairCd = 0;
      return aiServiceTowers(1);
    },
    aiCoreNow: () => {
      S.ally.pos.set(4, 1.7, 0); S.ally.coreCd = 0;
      const before = S.core.hp; aiServiceCore(1); return +(S.core.hp - before).toFixed(1);
    },
    aiReviveNow: () => {
      S.ally.pos.set(S.player.pos.x + 1.2, 1.7, S.player.pos.z);
      const before = S.player.down; aiRevivePlayer(2);
      return { before, down: S.player.down, hp: Math.round(S.player.hp) };
    },
    // —— P5：双人协同 ——
    // —— S1：设置面板 ——
    settings: () => Object.assign(SETTINGS.getAll(), { appliedFov: camera ? camera.fov : null }),
    setSetting: (k, v) => SETTINGS.set(k, v),
    sensProbe: mx => {                       // 该 movementX 下的 yaw 变化量（走与 handleLook 完全相同的算式，改完即恢复）
      const p = S.player, before = p.yaw;
      p.yaw -= mx * 0.0022 * SETTINGS.sensMul();
      const d = Math.abs(p.yaw - before);
      p.yaw = before;
      return d;
    },
    settingsOpen: () => SETTINGS.open(),
    settingsClose: () => SETTINGS.close(),
    coop: () => COOP.state(),
    // —— NET 卡：联机同步自查（metaShare / peerSchool / 节点状态） ——
    netMeta: () => ({ metaSet: S.net.metaSet || null, metaOwner: S.net.metaOwner || null,
      peerSchool: S.net.peerSchool || null, nodeType: S.net.nodeType || null,
      storyPending: !!S.net.storyPending, host: isHost() }),
    coopSpectate: () => COOP.trySpectate(),
    coopGift: () => COOP.tryGift(),
    simAlliesHit: (i) => {            // AI 队友「补一刀」：走真实 ally 命中分支
      const list = S.enemies.filter(e => !e.dead);
      const e = list[i == null ? 0 : i];
      if (!e) return null;
      const before = e.hp;
      damageEnemy(e, 1, 'weapon', { ally: true });
      return { type: e.type, before: +before.toFixed(1), after: +e.hp.toFixed(1), dead: !!e.dead };
    },
    setAllyState: (o) => { Object.assign(S.ally, o || {}); return { down: !!S.ally.down, soul: !!S.ally.soul }; },
    allyTo: (x, z) => { S.ally.pos.set(x, 1.7, z); return { x: +S.ally.pos.x.toFixed(2), z: +S.ally.pos.z.toFixed(2) }; },
    allyRes: () => ({ ammo: S.ally.ammo || 0, material: S.ally.material || 0 }),
    // —— P6：塔状态可视化 ——
    towerVisual: (i) => TVIS.towerVisual(i),
    towerVisSet: (on) => { TVIS.setVisible(!!on); return TVIS.isVisible(); },
    smokeCount: () => TVIS.smokeCount(),
    beamStats: () => (window.LinkSystem ? LinkSystem.stats() : []),
    placeRequest: (type, x, z) => { const tw = requestPlaceTower(type, V3(x, 0, z)); return !!tw; },
    ping: () => placeMarker(),
    pings: () => S.markers.map(m => ({ kind: m.kind, owner: m.owner, life: +m.life.toFixed(2) })),
    soul: () => {
      let op = null;
      if (weaponModel) weaponModel.traverse(o => { if (op === null && o.isMesh && o.material) op = +o.material.opacity.toFixed(2); });
      return { player: S.player.soul, ally: S.ally.soul, sway: +(S.swayAmp || 1).toFixed(2), opacity: op };
    },
    synergies: () => CFG.synergies.map(s => s.id),
    towerTypes: () => Object.keys(CFG.towers),
    lastSynergy: () => S.lastSynergy,
    draft: () => ({ pity: { ...S.draftPity }, last: S.lastDraft && S.lastDraft.map(u => u.kind) }),
    rollDraft: () => rollUpgrades(3).map(u => ({ id: u.id, rarity: u.rarity || 'common', kind: u.kind })),
    schoolPair: () => ({ player: playerSchool(), ally: allySchool(), pair: schoolPair(),
      resonance: (activeResonance() && activeResonance().name) || null,
      kind: schoolPair().split('_')[0] === schoolPair().split('_')[1] ? 'resonance' : 'reaction',
      // C2：暴露体感加成供验收取证
      resoBonus: S.resonanceBonus, reactBonus: S.reactionBonus,
      resoMul: 1 + S.resonanceBonus + S.reactionBonus }),
    // C3：开局队友流派双选探针
    schoolDraft: () => SCHOOL.state(),
    pickAllySchool: (i) => { const ok = SCHOOL.force(i); return { ok, ...SCHOOL.state() }; },
    openSchoolDraft: (ps) => { if (ps) CFG.weapon.school = ps; SCHOOL.open(ps || playerSchool()); return SCHOOL.state(); },
    towers: () => S.towers.map(t => ({ type: t.type, owner: t.owner, hp: +t.hp.toFixed(0),
      linkBonus: +t.linkBonus.toFixed(2), links: t.links.length,
      yaw: +((t.yaw || 0) * 180 / Math.PI).toFixed(1),
      pos: [+t.pos.x.toFixed(2), +t.pos.z.toFixed(2)] })),
    links: () => window.LinkSystem ? window.LinkSystem.stats() : [],
    stats: () => ({ kills: S.kills, shots: S.shots, hits: S.hits,
      buildCount: S.buildCount, ults: S.ults, revives: S.revives }),
    give: (n) => { S.ammo = Math.min(999, S.ammo + n); },
    // —— T16B：打击爽感自查 ——
    juice: () => ({
      hitStop: +(S.hitStop || 0).toFixed(4),
      hitStopPeak: +(S.__hitStopPeak || 0).toFixed(4),
      kick: +(S.player.weaponKick || 0).toFixed(3),
      kickPeakSeen: S.__kickPeak || 0,
      particles: FX.active ? FX.active.length : 0,
      floatTexts: document.querySelectorAll('.floatText').length,
      fps: S.__fpsAvg || 0,
      hitmark: getComputedStyle(D.hitmark).opacity,
      fire: S.feedback.fire, hit: S.feedback.hit, kill: S.feedback.kill,
      flash: !!(muzzleFlash && muzzleFlash.visible),
      light: weaponLight ? +weaponLight.intensity.toFixed(2) : 0,
      // —— T19：冲击力自查 ——
      shake: +(S.viewShake || 0).toFixed(3),
fov: +camera.fov.toFixed(2), aim: +(S.aim || 0).toFixed(2), aimHeld: !!S.aimHeld,
      fovPunch: +(S.fovPunch || 0).toFixed(2),
      camDip: +(S.camDip || 0).toFixed(3),
      domFlash: S.fx.domFlash || 0,
      flashOpacity: +(parseFloat(getComputedStyle(D.impactFlash).opacity) || 0).toFixed(2),
      bigNums: document.querySelectorAll('.floatText.big').length,
      hitStreak: S.hitStreak || 0,
      // —— T20：近战挥砍自查 ——
      swing: {
        kind: S.player.swingKind || '', t: +S.player.swingT.toFixed(3),
        roll: +(S.swingRoll || 0).toFixed(4), slashCount: S.slashCount || 0,
        arcOn: !!(WANIM.slashRig() && WANIM.slashRig().children.some(o => o.visible)),
        off: {
          x: +S.player.swingOff.x.toFixed(3), y: +S.player.swingOff.y.toFixed(3), z: +S.player.swingOff.z.toFixed(3),
          rx: +S.player.swingOff.rx.toFixed(3), ry: +S.player.swingOff.ry.toFixed(3), rz: +S.player.swingOff.rz.toFixed(3)
        }
      }
    }),
    // T20：把武器停在挥砍的任意一帧（截图/取证用），dur 拉到 1e6 让进度几乎不走
    swingPose: (kind, u) => {
      const p = S.player;
      p.swingKind = kind; p.swingDur = 1e6; p.swingT = Math.max(0, Math.min(0.999, u));
      p.swingArcDone = true; p.swingArcs = [];
      WANIM.swingPose(kind, p.swingT, p.swingOff);
      S.swingRoll = WANIM.swingCfg(kind).roll * 2.2 * (p.swingOff.ry || 0);
      return { kind, u: p.swingT, off: { ...p.swingOff } };
    },
    swingFree: () => {                       // 恢复正常挥砍节奏
      const p = S.player;
      p.swingT = 1; p.swingDur = 0.2; p.swingArcDone = true; p.swingArcs = [];
      p.swingOff.x = p.swingOff.y = p.swingOff.z = p.swingOff.rx = p.swingOff.ry = p.swingOff.rz = 0;
      S.swingRoll = 0; return true;
    },
    slashProbe: () => { const SR = WANIM.slashRig(); return SR ? SR.children.map(o => ({
      key: o.userData.key, on: o.visible,
      op: +o.userData.matB.opacity.toFixed(3), rot: +o.rotation.z.toFixed(2), z: o.position.z
    })) : []; },
    // T48：清掉所有刀光/弧光（截图前用；冻结态一并解除）
    slashClear: () => {
      const SR = WANIM.slashRig();
      if (SR) SR.children.forEach(o => {
        o.visible = false; o.userData.hold = false; o.userData.life = 0; o.userData.max = 1;
        o.userData.matB.opacity = 0; o.userData.matR.opacity = 0;
      });
      return true;
    },
    slashShow: (kind) => { WANIM.showSlash(kind); return true; },
    // 截图用：把弧光停在最亮的中间态（life 拉到 1e9 就不会衰减掉）
    slashFreeze: (kind) => {
      WANIM.showSlash(kind);
      const SR = WANIM.slashRig();
      const g = SR && SR.children.find(o => o.userData.key === kind);
      if (!g) return false;
      g.userData.life = 1e9; g.userData.max = 1e9; g.userData.hold = true;
      g.rotation.z = (g.userData.cfg.rot0 + g.userData.cfg.rot1) * 0.5;
      return true;
    },
    meleeInfo: () => {
      const w = CFG.weapon, seq = meleeSeq(w), p = S.player;
      return {
        weapon: S.weaponId, combo: p.comboIdx, seqLen: seq.length, cone: CFG.juice.cone, knock: CFG.juice.meleeKnockMul,
        queue: (p.meleeQueue || []).map(q => ({ t: +q.t.toFixed(3), idx: q.idx, name: q.st.name || '', type: (q.beat.type || q.st.type || 'hit'), dmg: q.beat.dmg })),
        last: S.lastMelee || null,
        seq: seq.map(s => ({ name: s.name || '', kind: s.kind, dmg: s.dmg, beats: (s.beats || []).map(b => ({ at: b.at, dmg: b.dmg, type: b.type || 'hit' })) })),
        comboAt: +(p.comboAt || 0).toFixed(2), gameT: +(S.gameT || 0).toFixed(2), comboWeapon: p.comboWeapon
      };
    },
    // T48：把连段直接跳到指定段（验收用；不扣冷却）
    meleeForce: (idx) => {
      const p = S.player, w = CFG.weapon, seq = meleeSeq(w);
      if (w.kind !== 'melee') return null;
      // 把 comboIdx 预置成「下一刀正好打到第 idx 段」（meleeAttack 里会再 +1 取模）
      p.comboIdx = (((idx == null ? 1 : idx) - 2) % seq.length + seq.length) % seq.length;
      p.comboAt = S.gameT || 0; p.comboWeapon = w.id; p.fireCd = 0;
      meleeAttack(w);
      return S.lastMelee;
    },
    // T48：清空命中队列与连段（验收到期回退用）
    meleeReset: () => { const p = S.player; p.comboIdx = -1; p.meleeQueue = []; p.comboAt = 0; p.comboWeapon = ''; return true; },
    // T48：近战命中日志（每拍结算时记一条，验收用）
    meleeLog: () => (S.meleeLog || []).slice(),
    meleeLogClear: () => { S.meleeLog = []; return true; },
    // —— T16 本体差异化：蓄力聚拢粒子 / 刀尖拖影 自查 ——
    t16: () => AFX.stats(),
    t16ForceMotes: (n) => AFX.forceMotes(n),      // 取证：冻结出清晰的聚拢粒子分布
    t16ForceTrail: (n) => AFX.forceTrail(n),      // 取证：冻结出清晰的刀尖拖影弧线
    t16Unfreeze: () => AFX.unfreeze(),            // 取证结束：恢复正常特效
    t16Tune: (patch) => {
      if (patch) for (const k of ['charge', 'trail']) if (patch[k]) Object.assign(CFG.juice.t16[k], patch[k]);
      return JSON.parse(JSON.stringify(CFG.juice.t16));
    },
    resetKickPeak: () => { S.__kickPeak = 0; S.__hitStopPeak = 0; return true; },
    hitOnce: () => forceHit(),
    hitTune: () => ({ ...JFX.hit3 }),
    juiceTune: (o) => { Object.assign(JFX.hit3, o || {}); return { ...JFX.hit3 }; },
    // T19：读/写整块手感参数（验证震动强度、FOV 冲击可热调）
    juiceCfg: () => JSON.parse(JSON.stringify(CFG.juice)),
    juicePatch: (path, v) => {
      const seg = String(path || '').split('.');
      let o = CFG.juice;
      for (let i = 0; i < seg.length - 1; i++) { if (!o[seg[i]]) return null; o = o[seg[i]]; }
      o[seg[seg.length - 1]] = v;
      return CFG.juice;
    },
    // T19：强行触发一次击杀冲击（不杀敌，只看镜头/白闪）
    punchTest: () => { JFX.punchCamera(); JFX.impactFlash(CFG.juice.flash.kill); JFX.shakeAt(CFG.juice.shake.kill); return { fov: +camera.fov.toFixed(2), domFlash: S.fx.domFlash }; },
    // 受击三层状态（同一帧内断言，无头环境帧率低也能抓到）
    enemyHit: () => {
      const e = S.enemies.find(x => !x.dead && (x.whiteT > 0 || x.knockT > 0 || x.squashT > 0))
        || S.enemies.find(x => !x.dead);
      if (!e) return null;
      const m = e.mats && e.mats[0];
      return { whiteT: +(e.whiteT || 0).toFixed(3), knockT: +(e.knockT || 0).toFixed(3),
        squashT: +(e.squashT || 0).toFixed(3),
        emissive: m && m.emissive ? m.emissive.getHexString() : null,
        scale: [+e.mesh.scale.x.toFixed(3), +e.mesh.scale.z.toFixed(3)],
        cloned: !!e.mats, hp: Math.round(e.hp) };
    },
    // 枪口取景：返回枪口在屏幕上的像素坐标 + 火光半径（像素量测用）
    flashProbe: (ms) => {
      const hold = (ms || 400) / 1000;
      if (muzzleFlash) { muzzleFlash.visible = true; S.fx.flashT = hold; }
      if (weaponLight) { weaponLight.intensity = CFG.juice.muzzle.lightPeak; S.fx.lightT = hold; }
      const core = muzzleFlash && muzzleFlash.userData.core;
      const wp = core ? core.getWorldPosition(new T.Vector3())
        : (muzzleFlash ? muzzleWorld() : new T.Vector3());
      const p = wp.project(camera);
      return { x: +((p.x * 0.5 + 0.5) * innerWidth).toFixed(1),
        y: +((-p.y * 0.5 + 0.5) * innerHeight).toFixed(1),
        w: innerWidth, h: innerHeight,
        r: muzzleFlash && muzzleFlash.userData.core ? +muzzleFlash.userData.core.geometry.parameters.radius.toFixed(3) : 0 };
    },
    // 只挪位置（朝向/俯仰沿用当前值）
    teleportPos: (x, z) => { S.player.pos.set(x, 1.7, z); },    // —— C1：双核互锁（塔击杀 → 武器临时增益）——
    towerFeed: () => {
      const F = S.towerFeed, L = CFG.linkFeed, rof = S.mods.weaponRof;
      return {
        stack: F.stack, t: +F.t.toFixed(3), fed: F.fed, peak: F.peak,
        cap: L.maxStack, duration: L.duration,
        rofMul: +towerFeedRof().toFixed(4), pierce: +towerFeedPierce().toFixed(4),
        fireCdBase: +(1 / (CFG.weapon.rof * rof)).toFixed(4),
        fireCdNow: +(1 / (CFG.weapon.rof * rof * towerFeedRof())).toFixed(4)
      };
    },
    forceTowerKill: (n, kind) => {
      for (let i = 0; i < Math.max(1, n | 0); i++) feedWeaponFromTower(kind || 'swarm');
      return window.__audit.towerFeed();
    },
    // 走真实 damageEnemy→killEnemy 链路验证「塔击杀」确实触发增益（不是只调 feed 函数）
    killByTower: (type) => {
      const e = spawnEnemyAt(type || 'swarm', V3(2, 1, 2));
      if (!e) return null;
      const before = { fed: S.towerFeed.fed, stack: S.towerFeed.stack };
      damageEnemy(e, e.hp + 100, 'tower');
      return { before, after: { fed: S.towerFeed.fed, stack: S.towerFeed.stack }, dead: !!e.dead };
    },
    // 同一发武器伤害打同一类护甲目标：验证塔链穿透提高实际输出
    armorProbe: (stacks) => {
      S.towerFeed.stack = 0; S.towerFeed.t = 0;
      for (let i = 0; i < Math.min(stacks, CFG.linkFeed.maxStack); i++) feedWeaponFromTower('swarm');
      const e = spawnEnemyAt('armored', V3(2, 1, 2));
      const hp0 = e.hp, armor = e.armor;
      damageEnemy(e, 100, 'weapon');
      return { hp0, hp1: e.hp, armor, dealt: +(hp0 - e.hp).toFixed(2), pierce: +towerFeedPierce().toFixed(3) };
    },
    decayTowerFeed: (sec) => {
      S.towerFeed.t = Math.max(0, S.towerFeed.t - Math.max(0, sec || 0));
      if (S.towerFeed.t <= 0) S.towerFeed.stack = 0;
      return window.__audit.towerFeed();
    },
    resetTowerFeed: () => {
      S.towerFeed.stack = 0; S.towerFeed.t = 0; S.towerFeed.fed = 0; S.towerFeed.peak = 0;
      return window.__audit.towerFeed();
    },
    raw: S,
    // 打磨：非法塔型不再抛栈（演示时在控制台手打也不会崩），改为返回可用塔型清单
    place: (type, x, z, owner) => {
      if (!CFG.towers || !CFG.towers[type]) {
        return { ok: false, reason: 'unknown tower type: ' + type, types: Object.keys(CFG.towers || {}) };
      }
      placeTower(type, V3(x, 0, z), owner || 'player');
      return { ok: true, type: type };
    },
    adjust: () => tryAdjustTower(),

    // —— T12：武器 ——
    weapons: () => Object.keys(CFG.weapons),
    weaponInfo: () => ({ id: S.weaponId, name: CFG.weapon.name, kind: CFG.weapon.kind,
      school: CFG.weapon.school, ammo: S.player.ammo, charging: +(S.player.charging || 0).toFixed(2) }),
    // —— T23：蓄力姿态 / 差异化反馈自查 ——
    drawPose: (u) => {
      S.drawFreeze = Math.max(0, Math.min(1, u == null ? 0 : u));
      const st = WANIM.drawPose(S.drawFreeze, S.player.drawOff);
      S.drawU = S.drawFreeze; S.drawStage = st.stage;
      return st;
    },
    drawFree: () => {
      S.drawFreeze = -1; S.releaseT = 0; S.releaseFrom = 0;
      S.drawStep = -1; S.drawFull = false;
      return WANIM.drawPose(0, S.player.drawOff);
    },
    setDraw: (u) => {
      S.player.charging = (u == null ? 0 : +u) * (CFG.weapon.charge || 1);
      return +S.player.charging.toFixed(3);
    },
    draw: () => {
      const B = weaponModel && weaponModel.userData.bow;
      const A = weaponModel && weaponModel.userData.staff;
      const f = n => +Number(n || 0).toFixed(3);
      return {
        u: +S.drawU.toFixed(3), stage: S.drawStage, step: S.drawStep,
        full: !!S.drawFull, releaseT: +Number(S.releaseT || 0).toFixed(3), freeze: S.drawFreeze,
        off: { ...S.player.drawOff },
        bow: B ? {
          upperX: f(B.upper.rotation.x), lowerX: f(B.lower.rotation.x),
          // T50：弦扣点 = bow.hand.position（拉弦手整只手挂在弦扣上），静止在 z=brace
          nockX: f(B.hand.position.x), nockY: f(B.hand.position.y), nockZ: f(B.hand.position.z),
          upY: f(B.sUp.scale.y), dnY: f(B.sDn.scale.y),
          upZ: f(B.sUp.position.z), dnZ: f(B.sDn.position.z),
          arrow: !!B.arrow.visible, hand: !!B.hand.visible, head: !!B.head.visible,
          handZ: f(B.hand.position.z)
        } : null,
        staff: A ? { visible: !!A.orb.visible, scale: f(A.orb.scale.x), opacity: f(A.orb.material.opacity) } : null
      };
    },
    sfx: () => (SFX.log ? SFX.log.slice() : []),
    sfxClear: () => { if (SFX.clearLog) SFX.clearLog(); return true; },
    // T24：背景乐与脚步验收状态
    audio: () => ({
      bgm: window.BGM ? { mode: window.BGM.mode, playing: window.BGM.playing, step: window.BGM.step } : null,
      footstepCfg: { ...(CFG.juice.footstep || {}) }, stepDist: +(S.stepDist || 0).toFixed(3)
    }),
    weaponFx: () => ({
      id: S.weaponId, kind: CFG.weapon.kind,
      perWeapon: CFG.juice.perWeapon, reloadTone: CFG.juice.reloadTone, draw: CFG.anim.draw
    }),
    // —— T14：第一人称武器模型自查 ——
    weapon: () => {
      let meshes = 0, tris = 0;
      // 只统计武器主体：枪口火光（3 个 mesh）不算模型复杂度
      const part = weaponModel ? (weaponModel.userData.part || weaponModel) : null;
      if (part) part.traverse(o => {
        if (!o.isMesh || !o.geometry) return;
        meshes++;
        const g = o.geometry;
        tris += (g.index ? g.index.count : g.attributes.position.count) / 3;
      });
      return {
        id: S.weaponId,
        model: weaponModel ? weaponModel.userData.weaponId : null,
        meshes, tris: Math.round(tris),
        pos: weaponModel ? [+weaponModel.position.x.toFixed(2), +weaponModel.position.y.toFixed(2), +weaponModel.position.z.toFixed(2)] : null,
        rot: weaponModel ? [+weaponModel.rotation.x.toFixed(3), +weaponModel.rotation.y.toFixed(3), +weaponModel.rotation.z.toFixed(3)] : null,
        base: weaponModel ? weaponModel.userData.basePos.slice() : null,
        baseRot: weaponModel ? weaponModel.userData.baseRot.slice() : null,
        muzzle: weaponModel && weaponModel.userData.muzzle
          ? [+weaponModel.userData.muzzle.x.toFixed(2), +weaponModel.userData.muzzle.y.toFixed(2), +weaponModel.userData.muzzle.z.toFixed(2)]
          : null
      };
    },
    // —— T14：显存/几何计数（验证切武器不泄漏）——
    mem: () => ({ geo: renderer.info.memory.geometries, tex: renderer.info.memory.textures }),
    // —— F02b：光标模式 ——
    cursor: () => ({
      mode: S.cursorMode, locked: !!document.pointerLockElement,
      showCursor: document.body.classList.contains("show-cursor"),
      bodyCursor: getComputedStyle(document.body).cursor,
      hint: lockHintEl ? (!lockHintEl.classList.contains("hidden") ? lockHintEl.textContent : "") : "",
      wheel: !!S.wheelOpen
    }),
    toggleCursor: () => { toggleCursorMode(); return S.cursorMode; },
    // 主界面（场景沉浸）
    menu: () => ({
      visible: !D.start.classList.contains('hidden'),
      mode: S.mode,
      quality: S.quality,
      cameraPos: [+camera.position.x.toFixed(2), +camera.position.y.toFixed(2), +camera.position.z.toFixed(2)],
      folds: [...document.querySelectorAll('.menu-fold')].map(f => ({ id: f.id, open: f.classList.contains('open') })),
      activeQ: (document.querySelector('.qbtn.active') || {}).dataset?.q || null
    }),
    // 暂停菜单（Esc）
    pause: () => ({ paused: S.paused, mode: S.mode, visible: !D.pause.classList.contains('hidden'),
      locked: !!document.pointerLockElement, enemies: S.enemies.length, wave: S.wave,
      phase: S.phase, coreHp: +S.core.hp.toFixed(1), playerHp: +S.player.hp.toFixed(1) }),
    togglePause: () => { togglePause(); return S.paused; },
    lock: () => ({ embedded: IG.EMBEDDED, locked: !!document.pointerLockElement,
      cursorMode: S.cursorMode, hasFocus: document.hasFocus(), dragLook: S.dragLook }),
    weaponDraftOpen: () => S.phase === 'weapon',    weaponDraft: () => S.weaponChoices.slice(),
    rollWeapons: () => rollWeaponChoices(3),
    pickWeapon: (id) => {
      if (S.phase !== 'weapon') return false;
      const list = S.weaponChoices;
      const idx = id ? list.indexOf(id) : 0;
      chooseWeapon(idx >= 0 ? idx : 0);
      return true;
    },
    setWeapon: (id) => setWeapon(id),
    // 无鼠标锁也能打一发（验收用）：连射=一次射击，蓄力=满蓄释放，近战=一次挥击
    fire: (chargeSec) => {
      const w = CFG.weapon, p = S.player;
      if (w.kind === 'charged') {
        p.fireCd = 0;
        p.charging = Math.min(w.charge, chargeSec === undefined ? w.charge : chargeSec);
        releaseCharge();
      } else if (w.kind === 'melee') {
        p.fireCd = 0;
        meleeAttack(w);
      } else {
        p.fireCd = 0; p.ammo = Math.max(p.ammo, 1); p.reloading = 0;
        fireAuto(w);
      }
      return { shots: S.shots, hits: S.hits, kind: w.kind };
    },

    // —— T13：Boss / 猎手 / 掩体 ——
    boss: () => {
      const e = S.bossEnemy;
      if (!e) return null;
      return { phase: e.phase, hp: Math.round(e.hp), maxHp: e.maxHp, immune: e.immune,
        trans: S.bossTrans ? { t: +S.bossTrans.t.toFixed(2), next: S.bossTrans.next } : null,
        aoe: S.bossAoe ? { t: +S.bossAoe.t.toFixed(2), r: S.bossAoe.r } : null,
        aoeCd: +S.bossAoeCd.toFixed(2),
        arms: (function () {
          const a = e.mesh && e.mesh.userData && e.mesh.userData.arms;
          if (!a || !a.L || !a.R) return null;
          return { L: +(e.armAngle || 0).toFixed(2), R: +(e.armAngle || 0).toFixed(2), glb: !!a.proc === false,
                   body: +((e.mesh.userData.body || { rotation: { x: 0 } }).rotation.x).toFixed(2),
                   slam: +(e.aoeSlam || 0).toFixed(2) };
        })(),
        bigVisible: !!(S.phaseBigEl && S.phaseBigEl.style.display !== 'none'),
        hudVisible: !!(S.bossHudEl && S.bossHudEl.style.display !== 'none') };
    },
    // 强制推进到第 i 阶段（0 基），走真实 5 秒过渡
    bossPhase: (i) => {
      const e = S.bossEnemy || S.enemies.find(x => x.type === 'boss' && !x.dead);
      if (!e) return false;
      const next = Math.max(0, Math.min(CFG.boss.phases.length - 1, i | 0));
      S.bossEnemy = e;
      const ph = CFG.boss.phases[next];
      e.hp = 0; e.immune = 'all';
      S.bossTrans = { t: CFG.boss.transitionSec, next, e };
      showPhaseBig(ph.label, '现在该做什么：' + ph.hint);
      renderPhaseCd(CFG.boss.transitionSec, CFG.boss.transitionSec);
      return true;
    },
    bossHp: (v) => { if (S.bossEnemy) S.bossEnemy.hp = v; },
    bossAoeNow: () => { const e = S.bossEnemy; if (!e || S.bossAoe) return false; startBossAoe(e); return true; },
    placeTower: (type, x, z) => { const tw = placeTower(type, V3(x, 0, z), 'player'); return !!tw; },
    towerInfo: () => S.towers.map(tw => ({ type: tw.type, p: [+tw.pos.x.toFixed(2), +tw.pos.y.toFixed(2), +tw.pos.z.toFixed(2)], s: tw.mesh.scale.toArray().map(v => +v.toFixed(2)), ch: tw.mesh.children.length, glTF: !!tw.mesh.userData.glTF })),
    playerPos: () => [+S.player.pos.x.toFixed(2), +S.player.pos.y.toFixed(2), +S.player.pos.z.toFixed(2)],
    bossArm: () => { const e = S.bossEnemy; return e ? +(e.armAngle || 0).toFixed(3) : null; },
    jumpWave: (n) => { startWave(n); },
    // P18 测试员版：清场后直接切到第 n 波（1–15），BOSS 波照常按 S.bossType 选型
    devJump: (n) => {
      const w = Math.max(1, Math.min(15, parseInt(n, 10) || 1));
      if (S.mode !== 'playing') return { ok: false, reason: 'not_playing', mode: S.mode };
      // 无尽模式波号语义不同（越跳越乱，且 endless 波表按序号无限延伸），直接拒绝
      if (S.endless) return { ok: false, reason: 'endless' };
      // 联机波次是服务端权威：本地 startWave 会被 startWave 的联机分支拦下，
      // 原来这里仍然返回 ok:true（假成功，玩家点了没反应）。直接拒绝并说明。
      if (S.net.active) return { ok: false, reason: 'net' };
      if (S.waveTimer) { clearInterval(S.waveTimer); S.waveTimer = null; }
      for (const e of S.enemies) {
        if (e.mesh && e.mesh.parent) e.mesh.parent.remove(e.mesh);
        if (e.beam) dropTowerBeam(e);            // 走统一出口，geometry/material 一起 dispose
        for (const k of ['barBg', 'barFg']) if (e[k] && e[k].parent) e[k].parent.remove(e[k]);
        e.dead = true;
      }
      S.enemies.length = 0;
      if (S.ebullets) S.ebullets.length = 0;
      try { clearHazards(); } catch (e) { /* 老版本没有危害系统 */ }
      S.bossEnemy = null;
      S.bossPhase = 0;
      S.bossAoe = null;
      // 跳波时如果还停在"选武器"面板上，直接收掉（否则面板会一直挡在准星前面）
      if (D.upgradePanel) D.upgradePanel.classList.add('hidden');
      if (D.restBar) D.restBar.classList.add('hidden');
      // 场景布局只在每关第 1 波铺；跳波绕过第 1 波时要补一次（applyStageLayout 是重建式，重复调用不会叠）
      const sn = Math.max(1, Math.min(S.stage || 1, (CFG.stages || []).length || 1));
      const stg = (!S.endless && CFG.stages) ? CFG.stages[sn - 1] : null;
      if (stg && S._layoutStage !== stg.id) applyStageLayout(stg);
      startWave(w);
      return { ok: true, wave: S.wave, boss: S.bossType || null, phase: S.phase };
    },
    spawn: (type, x, z) => {
      // P2：改走 spawnEnemyAt —— 旧写法先随机刷再挪位置，会多跑一次 makeEnemy 的坐标分支
      const y = CFG.enemies[type].flying ? 5 : 1;
      return spawnEnemyAt(type, V3(x == null ? 0 : x, y, z == null ? 0 : z));
    },
    enemies: () => S.enemies.filter(e => !e.dead).map(e => ({ type: e.type, hp: Math.round(e.hp),
      pos: [+e.pos.x.toFixed(1), +e.pos.z.toFixed(1)], immune: e.immune || null })),
    covers: () => S.covers.map(c => ({ hp: Math.round(c.hp), dead: c.dead, pos: [+c.pos.x.toFixed(1), +c.pos.z.toFixed(1)] })),
    spawned: () => ({ ...S.spawned }),
    damageCover: (i, v) => damageCover(S.covers[i], v),
    disarm: () => ({ t: +S.disarmT.toFixed(2) }),
    aoeRing: () => S.aoeRing ? { visible: S.aoeRing.visible, opacity: +S.aoeRing.material.opacity.toFixed(2),
      scale: +S.aoeRing.scale.x.toFixed(1), color: S.aoeRing.material.color.getHexString() } : null,
    guard: () => {
      let suspects = 0;
      for (const el of Array.from(document.body.children)) if (IG.pluginLayer(el)) suspects++;
      return { killed: IG.guardKilled(), suspects, roots: IG.ourRoots.slice() };
    },
    guardSweep: () => IG.sweepGuard(),
    floats: () => S.floats.map(f => f.el.textContent)
  };
  requestAnimationFrame(loop);
  // 「重新游戏」：reload 后自动开局；URL ?autostart=1 供一键联机脚本自动开局
  try {
    const autoURL = new URLSearchParams(location.search).get('autostart') === '1';
    if (sessionStorage.getItem('tdAutoStart') === '1' || autoURL) {
      sessionStorage.removeItem('tdAutoStart');
      startGame();
      // autostart 供一键联机脚本/验收用：自动选第一把武器，避免卡在三选一面板
      if (S.phase === 'weapon' && S.weaponChoices.length) chooseWeapon(0);
    }
  } catch (_) {}
  } catch (e) {
    D.fatal.textContent = (e && e.__fatalMsg) ? ('游戏初始化失败：\n' + e.__fatalMsg) : ('游戏初始化失败：\n' + (e && e.stack || e));
    D.fatal.classList.remove('hidden');
    console.error(e);
  }
})();













