/* ============================================================
 * meta.js · 军械库数据层（M1 卡新增）
 * 职责：装备 4 槽 + 天赋 12 条的定义与全部规则逻辑
 * 纪律（规格文档 §0 分工红线）：
 *   - 装备管属性数值，不做随机词条不做稀有度
 *   - 天赋管玩法规则，效果全部指向现有系统，不新增机制
 *   - 晶核是唯一局外货币，永不与局内建材互换
 * 数值 D4 平衡卡已回填（定案依据见各处注释；闭环总账：全消费 2740 核）
 * 本卡只做界面+数据层；局内生效钩子（BOSS 掉落 / 无尽产出 / 局内加成）
 * 属后续卡，见规格文档 §7
 * ============================================================ */
(function () {
  'use strict';

  const Save = window.MetaSave;

  // ---------- 装备定义（规格 §2.1 / §2.2；D3 定案：装备专属属性，4 槽各一条主属性） ----------
  // basePct: I 级数值(%)；每升一阶 ×mult；总加成上限只累计百分比属性
  // D3 局内接线：core→S.mods.weaponDamage，armor→生命上限，power→S.mods.moveSpeed，aux→S.mods.towerDamage
  const EQUIP_DEFS = [
    { id: 'core',  slot: '核心', name: '反应堆芯',   stat: '武器伤害', basePct: 7, source: '首次击败拆塔型 BOSS' },
    { id: 'armor', slot: '装甲', name: '堡垒板甲',   stat: '生命上限', basePct: 6, source: '首次击败追击型 BOSS' },
    { id: 'power', slot: '动力', name: '追击者护膝', stat: '移动速度', basePct: 4, source: '首次击败召唤型 BOSS' },
    { id: 'aux',   slot: '辅助', name: '增幅谐振器', stat: '塔伤害', basePct: 3, source: '首次通关第 3 关' }
  ];
  const LVL_MULT = [0, 1.0, 1.5, 2.0, 2.5, 3.4];      // 索引=等级，0 位弃用（P15 加第 5 阶）
  const LVL_NAME = [0, 'I', 'II', 'III', 'IV', 'V'];
  // D4 定案：L2=40 —— 首通总量 41 核（结算 30 + 章末 BOSS 3+3 + 末章 5），打完一局闯关
  // 立刻能升第一件装备到 II 并剩 1 核；L3≈一轮无尽 15 波（45+9=54 核）；L4 是终阶大目标。
  // 每件全程 370，4 件满阶 1480。
  const UPGRADE_COST = [0, 0, 40, 110, 220, 380];      // 升到 L2/L3/L4/L5 的晶核费用（P15 加 L5=380）
  // P15 定案：20 → 70 —— 关卡梯度拉大（第 2 关血量 ×2.2），20% 的天花板补不回来。
  // 4 件满配 = core 17 + armor 13.6 + power 10.2 + aux 6.8 = 47.6，仍受 70% 总上限约束；
  // 想全堆输出/血量时才会真正撞到 70 的墙，逼出取舍。
  const TOTAL_CAP_PCT = 70;                             // 总加成上限

  // ---------- 天赋定义（规格 §3.2，全部有现有系统出处） ----------
  const TALENT_DEFS = [
    { id: 't1',  name: '先行储备',   cat: '规则', cost: 60,  prereq: null,
      desc: '开局建材 +20',                            origin: 'economy 建材' },
    { id: 't2',  name: '免费奠基',   cat: '规则', cost: 80,  prereq: null,
      desc: '首座塔免建材',                            origin: '放塔流程' },
    { id: 't3',  name: '起始塔位',   cat: '规则', cost: 100, prereq: 'level1',
      desc: '开局塔上限 +1',                           origin: 'extraSlot' },
    { id: 't4',  name: '预装质变',   cat: '规则', cost: 120, prereq: 'level1',
      desc: '开局自带 1 条质变词条（三选一）',          origin: '质变池6条' },
    { id: 't5',  name: '广撒网',     cat: '规则', cost: 150, prereq: 'level2',
      desc: '三选一备选 +1（3→4 选）',                 origin: 'draft 三选一' },
    { id: 't6',  name: '维修班',     cat: '数值', cost: 100, prereq: null,
      desc: '全场修塔费用 20→15',                      origin: 'repairAll' },
    { id: 't7',  name: '核心工程',   cat: '数值', cost: 100, prereq: 'level1',
      desc: '核心修复效率 +25%',                       origin: '核心回血规则' },
    { id: 't8',  name: '便宜代价',   cat: '数值', cost: 120, prereq: 'level2',
      desc: '复活核心扣减 5%→3%',                      origin: 'revive 扣核心' },
    { id: 't9',  name: '拆解工学',   cat: '数值', cost: 80,  prereq: null,
      desc: '无词条拆塔返还 50%→60%',                  origin: 'perk_recycle' },
    { id: 't10', name: '战利品',     cat: '收益', cost: 90,  prereq: 'level1',
      desc: '清波建材 +5→+7',                          origin: '清波结算' },
    { id: 't11', name: '商人网络',   cat: '收益', cost: 110, prereq: 'level2',
      desc: '事件收益 +25%',                           origin: '事件3种' },
    { id: 't12', name: '晶核共鸣',   cat: '收益', cost: 150, prereq: 'endless',
      desc: '无尽模式晶核产出 +20%',                   origin: '晶核产出规则' }
  ];

  // ---------- 状态 ----------
  let state = null;
  let lastLoad = null; // 保留 load 结果（含 rejected 信息）供诊断

  function init() {
    lastLoad = Save.load();
    state = lastLoad.save;
    return lastLoad;
  }

  function persist() { Save.save(state); }

  // ---------- 晶核 ----------
  function addCores(n) {
    const v = Math.round(Number(n) || 0);
    if (v < 0 && state.cores + v < 0) return false;   // 断言 4：永不为负
    state.cores = Math.max(0, state.cores + v);
    persist();
    return true;
  }
  function spendCores(n) {
    const v = Math.round(Number(n) || 0);
    if (v < 0 || state.cores < v) return false;       // 余额不足拒绝
    state.cores -= v;
    persist();
    return true;
  }

  // ---------- 装备 ----------
  function equipDef(id) { return EQUIP_DEFS.find(d => d.id === id) || null; }
  function equipState(id) { return state.equip[id]; }
  function equipOwned(id) {
    const e = equipState(id);
    return e && (id === 'aux' ? e.owned : true);
  }
  function equipValue(id) {
    const d = equipDef(id), e = equipState(id);
    if (!d || !e || !equipOwned(id) || !e.lvl) return 0;
    return Math.round(d.basePct * LVL_MULT[e.lvl] * 10) / 10;
  }
  function totalPct() {
    return Math.round(EQUIP_DEFS.reduce((s, d) => s + equipValue(d.id), 0) * 10) / 10;
  }
  function nextValueIfUpgraded(id) {
    const d = equipDef(id), e = equipState(id);
    if (!d || !e || e.lvl >= Save.EQUIP_MAX_LVL) return null;
    return Math.round(d.basePct * LVL_MULT[e.lvl + 1] * 10) / 10;
  }

  // 升阶：上限检查（规格 §2.3 断言 2）→ 费用检查 → 落账
  function upgradeEquip(id) {
    const d = equipDef(id), e = equipState(id);
    if (!d || !e || !equipOwned(id)) return { ok: false, reason: 'not_owned' };
    if (e.lvl >= Save.EQUIP_MAX_LVL) return { ok: false, reason: 'max_level' };
    const nv = nextValueIfUpgraded(id);
    const other = totalPct() - equipValue(id);
    if (other + nv > TOTAL_CAP_PCT) return { ok: false, reason: 'cap_exceeded', cap: TOTAL_CAP_PCT };
    const cost = UPGRADE_COST[e.lvl + 1];
    if (state.cores < cost) return { ok: false, reason: 'no_cores', cost };
    state.cores -= cost;
    e.lvl += 1;
    persist();
    return { ok: true, lvl: e.lvl, value: equipValue(id), total: totalPct() };
  }

  // ---------- 天赋 ----------
  function talentDef(id) { return TALENT_DEFS.find(t => t.id === id) || null; }
  function prereqMet(prereq) {
    if (!prereq) return true;
    if (prereq === 'endless') return !!state.progress.endlessEntered;
    return state.progress.cleared.indexOf(prereq) >= 0;
  }
  function unlockTalent(id) {
    const d = talentDef(id);
    if (!d) return { ok: false, reason: 'unknown' };
    if (state.talents.unlocked.indexOf(id) >= 0) return { ok: false, reason: 'already' };
    if (!prereqMet(d.prereq)) return { ok: false, reason: 'prereq', prereq: d.prereq };
    if (state.cores < d.cost) return { ok: false, reason: 'no_cores', cost: d.cost };
    state.cores -= d.cost;
    state.talents.unlocked.push(id);
    persist();
    return { ok: true };
  }
  // 携带切换：必须已解锁；携带 ≤3（断言 1）
  function toggleCarry(id) {
    if (state.talents.unlocked.indexOf(id) < 0) return { ok: false, reason: 'not_unlocked' };
    const i = state.talents.carried.indexOf(id);
    if (i >= 0) { state.talents.carried.splice(i, 1); persist(); return { ok: true, carried: false }; }
    if (state.talents.carried.length >= Save.CARRY_MAX) {
      return { ok: false, reason: 'carry_full', max: Save.CARRY_MAX };
    }
    state.talents.carried.push(id);
    persist();
    return { ok: true, carried: true };
  }

  // ---------- 进度（D3：局内生产钩子调用） ----------
  function markCleared(levelId) {
    if (typeof levelId !== 'string' || !levelId) return false;
    if (state.progress.cleared.indexOf(levelId) < 0) state.progress.cleared.push(levelId);
    persist();
    return true;
  }
  function markEndless() { state.progress.endlessEntered = true; persist(); return true; }
  function grantEquip(id) {
    const e = equipState(id);
    if (!e) return false;
    if (id === 'aux') { e.owned = true; e.lvl = Math.max(1, e.lvl); }
    persist();
    return true;
  }
  // D3：主菜单无尽入口解锁判定 = 闯关（story1）已领取结算
  function isStoryCleared() { return state.progress.cleared.indexOf('story1') >= 0; }

  // ---------- D3：装备专属属性 → 局内 mods 读取（供 main.js 开局叠加） ----------
  // 属性映射（用户定调装备专属属性）：core=武器伤害 / armor=生命上限 / power=移动速度 / aux=塔伤害
  // 返回百分比数值（已按阶位放大、受总上限约束），main.js 侧换算成倍率
  function equipMods() {
    const out = { weaponDamagePct: 0, hpPct: 0, moveSpeedPct: 0, towerDamagePct: 0 };
    for (const d of EQUIP_DEFS) {
      const v = equipValue(d.id);
      if (!v) continue;
      if (d.id === 'core') out.weaponDamagePct += v;
      else if (d.id === 'armor') out.hpPct += v;
      else if (d.id === 'power') out.moveSpeedPct += v;
      else if (d.id === 'aux') out.towerDamagePct += v;
    }
    return out;
  }

  // ---------- 汇总 ----------
  function summary() {
    return {
      cores: state.cores,
      totalPct: totalPct(),
      cap: TOTAL_CAP_PCT,
      equip: EQUIP_DEFS.map(d => ({
        id: d.id, slot: d.slot, name: d.name, stat: d.stat, source: d.source,
        lvl: equipState(d.id).lvl,
        lvlName: LVL_NAME[equipState(d.id).lvl] || '-',
        owned: equipOwned(d.id),
        value: equipValue(d.id),
        next: nextValueIfUpgraded(d.id),
        nextCost: equipState(d.id).lvl < Save.EQUIP_MAX_LVL ? UPGRADE_COST[equipState(d.id).lvl + 1] : null
      })),
      talents: TALENT_DEFS.map(t => ({
        id: t.id, name: t.name, desc: t.desc, cat: t.cat, cost: t.cost,
        origin: t.origin, prereq: t.prereq, prereqMet: prereqMet(t.prereq),
        unlocked: state.talents.unlocked.indexOf(t.id) >= 0,
        carried: state.talents.carried.indexOf(t.id) >= 0
      })),
      carriedCount: state.talents.carried.length,
      carryMax: Save.CARRY_MAX
    };
  }

  // ---------- P18：测试员版一键满配（?dev=1 才走） ----------
  // 只补权限、不动数值：关卡全开 / 12 条天赋全解锁且全带 / 4 件装备全 V 阶 / 晶核 9999
  function devSeed() {
    const p = state.progress;
    let touched = false;
    ['stage1', 'stage2', 'story1'].forEach(id => {
      if (p.cleared.indexOf(id) < 0) { p.cleared.push(id); touched = true; }
    });
    if (!p.endlessEntered) { p.endlessEntered = true; touched = true; }
    TALENT_DEFS.forEach(t => {
      if (state.talents.unlocked.indexOf(t.id) < 0) { state.talents.unlocked.push(t.id); touched = true; }
      if (state.talents.carried.indexOf(t.id) < 0 && state.talents.carried.length < Save.CARRY_MAX) {
        state.talents.carried.push(t.id); touched = true;
      }
    });
    EQUIP_DEFS.forEach(d => {
      const e = state.equip[d.id];
      if (!e) return;
      if (d.id === 'aux' && !e.owned) { e.owned = true; e.lvl = Math.max(1, e.lvl); touched = true; }
      if (e.lvl < Save.EQUIP_MAX_LVL) { e.lvl = Save.EQUIP_MAX_LVL; touched = true; }
    });
    if (state.cores < 9999) { state.cores = 9999; touched = true; }
    if (touched) persist();
    return { touched, cores: state.cores, carryMax: Save.CARRY_MAX };
  }

  // ---------- 出口 ----------
  init();
  let devSeedInfo = null;
  if (typeof window !== 'undefined' && window.__DEV_MODE) devSeedInfo = devSeed();

  const META = {
    EQUIP_DEFS, TALENT_DEFS, LVL_MULT, LVL_NAME, UPGRADE_COST, TOTAL_CAP_PCT,
    addCores, spendCores,
    upgradeEquip, equipDef, equipValue, totalPct,
    unlockTalent, toggleCarry,
    markCleared, markEndless, grantEquip, isStoryCleared, equipMods,
    summary, state: () => state, lastLoad: () => lastLoad,
    devSeed, devSeedInfo: () => devSeedInfo, isDev: () => !!(window.__DEV_MODE)
  };

  if (typeof window !== 'undefined') {
    window.META = META;
    // 验证脚本入口：不动 main.js，自己挂到 __audit 上（与既有纪律一致）。
    // 注意：main.js 加载更晚，会用 window.__audit = {...} 整体覆盖，
    // 所以挂载函数在立即执行之余，还要在 load 事件后再补挂一次。
    const attachAudit = () => {
      window.__audit = window.__audit || {};
      window.__audit.meta = {
        summary: () => META.summary(),
        addCores: n => META.addCores(n),
        upgradeEquip: id => META.upgradeEquip(id),
        unlockTalent: id => META.unlockTalent(id),
        toggleCarry: id => META.toggleCarry(id),
        markCleared: id => META.markCleared(id),
        markEndless: () => META.markEndless(),
        grantEquip: id => META.grantEquip(id),
        isStoryCleared: () => META.isStoryCleared(),
        equipMods: () => META.equipMods(),
        state: () => META.state(),
        devSeed: () => META.devSeed(),
        devSeedInfo: () => META.devSeedInfo(),
        isDev: () => META.isDev()
      };
    };
    attachAudit();
    if (document.readyState === 'complete') {
      // 已加载完再覆盖过一轮的，也再补一次
      setTimeout(attachAudit, 0);
    } else {
      window.addEventListener('load', attachAudit);
    }
    if (typeof module !== 'undefined' && module.exports) module.exports = META;
  }
})();
