/* =====================================================================
 * S1：设置面板（灵敏度 / 音量 / 画质 / FOV / 准星）
 * ---------------------------------------------------------------------
 * - 存档走独立 key（CFG.settings.storageKey = td_settings_v1），绝不碰 meta 存档
 * - 损坏 / 版本不符 → 静默回默认值，不清档、不报错
 * - set() 立即生效 + 立即落盘（不需要「保存」按钮）
 * - applyAll() 启动时执行一次：五项全部生效
 * 所有数值读 CFG.settings，本文件零魔法数。
 * ===================================================================== */
(function () {
  'use strict';

  window.createSettings = function (ctx) {
    const C = ctx.CFG.settings;
    const applyQuality = ctx.applyQuality;
    const getCamera = ctx.getCamera || (() => null);   // 工厂创建早于 initRenderer → 惰性取用
    const getRenderer = ctx.getRenderer || (() => null);

    // ---------- 状态与存档 ----------
    const defaults = () => ({
      version: C.version,
      sens: C.sens.def,
      volume: C.volume.def,
      musicVol: C.musicVol.def,
      fov: C.fov.def,
      chSize: C.crosshair.def,
      chColor: C.crosshair.defColor,
      quality: C.defQuality
    });
    let st = defaults();

    function load() {
      try {
        const raw = localStorage.getItem(C.storageKey);
        if (!raw) return;                            // 首次：保持默认
        const o = JSON.parse(raw);
        if (!o || o.version !== C.version || typeof o !== 'object') return;   // 版本不符 → 默认
        if (inRange(o.sens, C.sens)) st.sens = o.sens;
        if (inRange(o.volume, C.volume)) st.volume = o.volume;
        if (inRange(o.musicVol, C.musicVol)) st.musicVol = o.musicVol;
        if (inRange(o.fov, C.fov)) st.fov = o.fov;
        if (C.crosshair.sizes.indexOf(o.chSize) >= 0) st.chSize = o.chSize;
        if (typeof o.chColor === 'number' && o.chColor >= 0 && o.chColor < C.crosshair.colors.length) st.chColor = o.chColor;
        if (C.quality.indexOf(o.quality) >= 0) st.quality = o.quality;
      } catch (e) { /* 乱码/JSON 坏 → 回默认，不清档 */ }
    }
    function inRange(v, cfg) {
      return typeof v === 'number' && v >= cfg.min && v <= cfg.max;
    }
    function save() {
      try { localStorage.setItem(C.storageKey, JSON.stringify(st)); } catch (e) { /* 隐私模式等：设置不落盘但不崩 */ }
    }

    // ---------- 生效 ----------
    function sensMul(sens) {
      const s = sens == null ? st.sens : sens;
      const t = (s - C.sens.min) / (C.sens.max - C.sens.min);          // 0..1
      return C.sens.mulAt1 + t * (C.sens.mulAt10 - C.sens.mulAt1);
    }
    function applySens() { /* 灵敏度是查询式（main.js 每帧问 sensMul()），无需主动写 */ }
    function applyVolume() {
      if (window.SFX && window.SFX.setMaster) window.SFX.setMaster(st.volume);
    }
    function applyMusicVol() {
      if (window.BGM && window.BGM.setVolume) window.BGM.setVolume(st.musicVol);
    }
    function applyFov() {
      const cam = getCamera();
      if (cam) { cam.fov = st.fov; cam.updateProjectionMatrix(); }
    }
    function applyCrosshair() {
      const root = document.documentElement.style;
      root.setProperty('--ch-color', C.crosshair.colors[st.chColor]);
      root.setProperty('--ch-len', (st.chSize * C.crosshair.armPx) + 'px');
    }
    function applyQualitySetting() {
      if (applyQuality) applyQuality(st.quality);
    }

    function applySafe() {
      // 不依赖 renderer/camera 的三项：AudioContext 未建时音量在 audio.js 内暂存，ensure 后补生效
      applyVolume(); applyMusicVol(); applyCrosshair();
    }
    function applyAll() {
      applySafe(); applyFov(); applyQualitySetting();
    }

    // ---------- set：立即生效 + 立即落盘 ----------
    function set(key, val) {
      switch (key) {
        case 'sens':     if (inRange(val, C.sens))     { st.sens = val; applySens(); } break;
        case 'volume':   if (inRange(val, C.volume))   { st.volume = val; applyVolume(); } break;
        case 'musicVol': if (inRange(val, C.musicVol)) { st.musicVol = val; applyMusicVol(); } break;
        case 'fov':      if (inRange(val, C.fov))      { st.fov = val; applyFov(); } break;
        case 'chSize':   if (C.crosshair.sizes.indexOf(val) >= 0) { st.chSize = val; applyCrosshair(); } break;
        case 'chColor':  if (typeof val === 'number' && val >= 0 && val < C.crosshair.colors.length) { st.chColor = val; applyCrosshair(); } break;
        case 'quality':  if (C.quality.indexOf(val) >= 0) { st.quality = val; applyQualitySetting(); } break;
        default: break;
      }
      save();
      return st[key];
    }
    function reset() {
      st = defaults();
      applyAll();
      save();
      if (ui.body) render();                        // 面板开着时同步控件
      return getAll();
    }
    function getAll() {
      return {
        sens: st.sens, volume: st.volume, musicVol: st.musicVol, fov: st.fov,
        chSize: st.chSize, chColor: st.chColor, quality: st.quality
      };
    }

    // ---------- 面板 UI ----------
    const ui = { body: null };
    const $ = id => document.getElementById(id);

    function row(label, ctrlHtml, valueHtml) {
      return '<div class="set-row"><span class="set-label">' + label + '</span>' +
        '<span class="set-ctrl">' + ctrlHtml + '</span>' +
        '<span class="set-val" data-valkey>' + (valueHtml || '') + '</span></div>';
    }
    function render() {
      if (!ui.body) ui.body = $('settingsBody');
      if (!ui.body) return;
      const g = getAll();
      const seg = (key, opts, cur, fmt) => opts.map(o =>
        '<button class="set-seg' + (o === cur ? ' active' : '') + '" data-setkey="' + key + '" data-setval="' + o + '">' +
        (fmt ? fmt(o) : o) + '</button>').join('');
      ui.body.innerHTML =
        row('鼠标灵敏度',
          '<input type="range" id="setSens" min="' + C.sens.min + '" max="' + C.sens.max + '" step="1" value="' + g.sens + '">',
          g.sens.toFixed(1) + ' ×') +
        row('主音量',
          '<input type="range" id="setVol" min="' + C.volume.min + '" max="' + C.volume.max + '" step="5" value="' + g.volume + '">',
          g.volume + '%') +
        row('音乐音量',
          '<input type="range" id="setMusic" min="' + C.musicVol.min + '" max="' + C.musicVol.max + '" step="5" value="' + g.musicVol + '">',
          g.musicVol + '%') +
        row('视场角（FOV）',
          '<input type="range" id="setFov" min="' + C.fov.min + '" max="' + C.fov.max + '" step="1" value="' + g.fov + '">',
          g.fov + '°') +
        row('准星大小', seg('chSize', C.crosshair.sizes, g.chSize)) +
        row('准星颜色', seg('chColor', C.crosshair.colors.map((c, i) => i), g.chColor,
          i => '<i class="set-dot" style="background:' + C.crosshair.colors[i] + '"></i>')) +
        row('画质', seg('quality', C.quality, g.quality, q => ({ high: '高', mid: '中', low: '低' }[q])));
      bindPanel();
    }

    function refreshVals() {
      if (!ui.body) return;
      const g = getAll();
      const setVal = (sel, txt) => { const el = ui.body.querySelector(sel); if (el) el.textContent = txt; };
      setVal('[data-valkey]', '');                  // 占位清空（实际逐行更新）
      const vals = ui.body.querySelectorAll('.set-val');
      if (vals[0]) vals[0].textContent = g.sens.toFixed(1) + ' ×';
      if (vals[1]) vals[1].textContent = g.volume + '%';
      if (vals[2]) vals[2].textContent = g.musicVol + '%';
      if (vals[3]) vals[3].textContent = g.fov + '°';
    }
    function markActive(key) {
      ui.body.querySelectorAll('[data-setkey="' + key + '"]').forEach(b =>
        b.classList.toggle('active', String(b.dataset.setval) === String(st[key])));
    }

    function bindPanel() {
      const wire = (id, key, fmt) => {
        const el = $(id);
        if (!el) return;
        el.addEventListener('input', () => {
          set(key, Number(el.value));
          refreshVals();
          if (fmt) fmt();
        });
      };
      wire('setSens', 'sens'); wire('setVol', 'volume'); wire('setMusic', 'musicVol'); wire('setFov', 'fov');
      ui.body.querySelectorAll('[data-setkey]').forEach(b => {
        b.addEventListener('click', () => {
          const k = b.dataset.setkey;
          const v = k === 'quality' ? b.dataset.setval : Number(b.dataset.setval);
          set(k, v);
          markActive(k);
        });
      });
    }

    function open() {
      const panel = $('settingsPanel');
      if (!panel) return;
      render();
      panel.classList.remove('hidden');
    }
    function close() { const panel = $('settingsPanel'); if (panel) panel.classList.add('hidden'); }
    function isOpen() { const panel = $('settingsPanel'); return !!panel && !panel.classList.contains('hidden'); }

    // ---------- 事件绑定（主菜单 / 暂停菜单 / 底部按钮） ----------
    function bind() {
      const entry = $('settingsBtn');
      if (entry) entry.addEventListener('click', () => { open(); });
      const pauseEntry = $('pauseSettingsBtn');
      if (pauseEntry) pauseEntry.addEventListener('click', () => { open(); });
      const closeBtn = $('settingsCloseBtn');
      if (closeBtn) closeBtn.addEventListener('click', close);
      const resetBtn = $('settingsResetBtn');
      if (resetBtn) resetBtn.addEventListener('click', reset);
    }

    // ---------- 启动 ----------
    load();
    bind();

    return {
      get: key => st[key],
      set, getAll, reset, applySafe, applyAll,
      sensMul, render, open, close, isOpen
    };
  };
})();
