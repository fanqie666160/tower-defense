/* ============================================================
 * save.js · 军械库存档层（M1 卡新增）
 * 职责：localStorage 读写 + 版本迁移 + 数据消毒（sanitize）
 * 纪律：界面层（metaui.js）与数据层（meta.js）不直接碰 localStorage，
 *       一切读写走本文件。存档版本不匹配 → 拒绝加载且不清档。
 * 存档 key: td_meta_save_v1（规格文档 §4.3）
 * ============================================================ */
(function () {
  'use strict';

  const KEY_BASE = 'td_meta_save_v1';
  const KEY_DEV = 'td_meta_save_dev_v1';                // P18 测试员版：独立存档，正式档不受影响
  const VERSION = 1;

  let KEY = KEY_BASE;

  // 携带位上限（规格 §3.1）与装备满阶（规格 §2.2）——消毒时用
  // P18：测试员版放开到 12（12 条天赋全带），正式版仍是 3
  let CARRY_MAX = 3;
  const CARRY_MAX_DEV = 12;
  const EQUIP_MAX_LVL = 5;   // P15：4→5（配 LVL_MULT 第 5 阶）

  // P18：?dev=1 走独立存档 + 放开携带位；不带参数完全回到正式档
  let DEV = false;
  function useDev(on) {
    DEV = !!on;
    KEY = DEV ? KEY_DEV : KEY_BASE;
    CARRY_MAX = DEV ? CARRY_MAX_DEV : 3;
    return DEV;
  }
  function detectDev() {
    try {
      return /(?:[?&])dev=1(?:&|$)/.test(String(window.location.search || ''));
    } catch (e) { return false; }
  }
  useDev(detectDev());
  try { if (typeof window !== 'undefined') window.__DEV_MODE = DEV; } catch (e) { /* 忽略 */ }

  function defaultSave() {
    return {
      version: VERSION,
      cores: 0,
      equip: {
        core:  { lvl: 1 },                       // 反应堆芯（初始已持有）
        armor: { lvl: 1 },                       // 堡垒板甲（初始已持有）
        power: { lvl: 1 },                       // 追击者护膝（初始已持有）
        aux:   { owned: false, lvl: 0 }          // 辅助槽（初始空，通关第 3 关获得）
      },
      talents: { unlocked: [], carried: [] },
      progress: { cleared: [], endlessEntered: false }
    };
  }

  const KNOWN_TALENTS = [
    't1','t2','t3','t4','t5','t6','t7','t8','t9','t10','t11','t12'
  ];

  function toInt(v, fallback) {
    const n = parseInt(v, 10);
    return Number.isFinite(n) ? n : fallback;
  }

  // 就地消毒：任何字段不合法都回退默认值，宁可丢数据不让坏数据进游戏
  function sanitize(data) {
    const d = defaultSave();
    if (!data || typeof data !== 'object') return d;

    d.cores = Math.max(0, toInt(data.cores, 0));

    const eq = data.equip;
    if (eq && typeof eq === 'object') {
      ['core', 'armor', 'power'].forEach(k => {
        if (eq[k] && typeof eq[k] === 'object') {
          d.equip[k].lvl = Math.min(EQUIP_MAX_LVL, Math.max(1, toInt(eq[k].lvl, 1)));
        }
      });
      if (eq.aux && typeof eq.aux === 'object') {
        d.equip.aux.owned = !!eq.aux.owned;
        d.equip.aux.lvl = d.equip.aux.owned
          ? Math.min(EQUIP_MAX_LVL, Math.max(1, toInt(eq.aux.lvl, 1)))
          : 0;
      }
    }

    const tal = data.talents;
    if (tal && typeof tal === 'object') {
      if (Array.isArray(tal.unlocked)) {
        d.talents.unlocked = tal.unlocked.filter(id => KNOWN_TALENTS.indexOf(id) >= 0);
      }
      if (Array.isArray(tal.carried)) {
        // carried 必须是 unlocked 的子集且 ≤ 上限，多余直接丢弃
        d.talents.carried = tal.carried
          .filter(id => d.talents.unlocked.indexOf(id) >= 0)
          .slice(0, CARRY_MAX);
      }
    }

    const pr = data.progress;
    if (pr && typeof pr === 'object') {
      if (Array.isArray(pr.cleared)) {
        d.progress.cleared = pr.cleared.filter(x => typeof x === 'string').slice(0, 16);
      }
      d.progress.endlessEntered = !!pr.endlessEntered;
    }

    return d;
  }

  function readRaw() {
    try { return localStorage.getItem(KEY); } catch (e) { return null; }
  }

  // 结果：{ save, fresh, corrupted, rejected }
  //  - fresh:  存的是默认档（无存档 / 损坏 / 版本不兼容）
  //  - rejected: 版本不兼容时附原始数据；此时【不覆盖】原存档，等显式迁移
  function load() {
    const raw = readRaw();
    if (raw == null) return { save: defaultSave(), fresh: true };

    let data = null;
    try { data = JSON.parse(raw); } catch (e) { data = null; }
    if (!data || typeof data !== 'object') {
      return { save: defaultSave(), fresh: true, corrupted: true };
    }
    if (data.version !== VERSION) {
      // 未来版本或非法版本：拒绝加载，保留原数据不清档（断言 3）
      return { save: defaultSave(), fresh: true, rejected: data };
    }
    return { save: sanitize(data), fresh: false };
  }

  function save(state) {
    try {
      localStorage.setItem(KEY, JSON.stringify(sanitize(state)));
      return true;
    } catch (e) {
      // 隐私模式 / 存储满：静默失败，游戏不崩，只是不持久
      return false;
    }
  }

  function clear() {
    try { localStorage.removeItem(KEY); } catch (e) { /* 忽略 */ }
  }

  // Node 环境下没有 localStorage：验证脚本直接测 sanitize/load 纯逻辑时可注入 mock
  function _injectFakeStorage(fake) {
    try {
      // 仅测试用途：把 window.localStorage 换成内存实现
      window.localStorage = fake;
      return true;
    } catch (e) { return false; }
  }

  const api = { VERSION, EQUIP_MAX_LVL, defaultSave, sanitize, load, save, clear, _injectFakeStorage, useDev, isDev: () => DEV };
  // KEY / CARRY_MAX 在测试员版会变，必须用 getter 暴露，别导出值拷贝
  Object.defineProperty(api, 'KEY', { get: () => KEY, enumerable: true });
  Object.defineProperty(api, 'CARRY_MAX', { get: () => CARRY_MAX, enumerable: true });
  Object.defineProperty(api, 'KEY_DEV', { get: () => KEY_DEV, enumerable: true });

  // 浏览器全局 + Node require 双出口（验证脚本可 require 纯逻辑）
  if (typeof window !== 'undefined') window.MetaSave = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
