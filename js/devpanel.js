/* ============================================================
 * devpanel.js · 测试员版 UI（P18）
 * 只在 ?dev=1 时生效：
 *   · 右上角「测试员」徽章 → 点开看当前满配状态
 *   · 局内右下侧「跳波」面板 → 1–15 直接切波，BOSS 波单独描边
 * 权限放在 meta.js 的 devSeed()，这里只管界面。
 * ============================================================ */
(function () {
  'use strict';
  if (!window.__DEV_MODE) return;

  const CSS = `
  #devBadge{position:fixed;top:10px;right:12px;z-index:9000;display:flex;gap:7px;align-items:center;
    padding:5px 11px;border-radius:20px;background:rgba(20,16,12,.86);border:1px solid #c8a24a;
    color:#ffd88a;font:600 12px/1 system-ui;letter-spacing:.6px;cursor:pointer;
    -webkit-backdrop-filter:blur(6px);backdrop-filter:blur(6px);user-select:none}
  #devBadge:hover{background:rgba(44,34,18,.95)}
  #devBadge b{color:#ffe9b0}
  #devBadge span{color:#8f8368;font-weight:400;letter-spacing:0}
  #devCard{position:fixed;top:46px;right:12px;z-index:9001;padding:12px 14px;border-radius:10px;
    background:rgba(16,12,8,.96);border:1px solid #c8a24a;color:#e8d9b8;
    font:12px/1.75 system-ui;min-width:214px;box-shadow:0 10px 30px rgba(0,0,0,.5)}
  #devCard .dc-h{color:#ffd88a;font-weight:700;letter-spacing:1px;margin-bottom:6px}
  #devCard .dc-k{color:#8f8368;display:inline-block;width:74px}
  #devCard .dc-v{color:#ffe9b0}
  #devCard .dc-note{margin-top:8px;padding-top:7px;border-top:1px solid rgba(200,162,74,.22);
    color:#8f8368;font-size:11px;line-height:1.6}
  #devJump{position:absolute;right:12px;top:41%;z-index:600;display:flex;flex-direction:column;gap:5px;
    padding:8px 9px;border-radius:10px;background:rgba(18,14,10,.74);
    border:1px solid rgba(200,162,74,.45);font:500 11px/1 system-ui;color:#e8d9b8;
    -webkit-backdrop-filter:blur(4px);backdrop-filter:blur(4px)}
  #devJump .dj-h{font-size:10px;letter-spacing:1.2px;color:#c8a24a;text-align:center;white-space:nowrap}
  #devJump .dj-h em{font-style:normal;color:#ffe9b0;font-weight:700}
  #devJump .dj-row{display:flex;gap:3px}
  #devJump button{width:26px;height:23px;border-radius:5px;border:1px solid rgba(200,162,74,.42);
    background:rgba(40,32,22,.92);color:#e8d9b8;font:600 11px system-ui;cursor:pointer;padding:0}
  #devJump button:hover{background:#4a3a22;color:#fff}
  #devJump button.boss{border-color:#ff7a3d;color:#ffb27a}
  #devJump button.boss:hover{background:#5a2a12;color:#ffd7bd}
  #devJump button.cur{background:#c8a24a;color:#1a1408;border-color:#ffe0a0}
  `;

  const style = document.createElement('style');
  style.textContent = CSS;
  document.head.appendChild(style);

  // ---------- 右上角徽章 ----------
  const badge = document.createElement('div');
  badge.id = 'devBadge';
  badge.innerHTML = '<b>测试员</b><span>?dev=1</span>';
  badge.title = '点击查看当前生效的权限';
  document.body.appendChild(badge);

  let card = null;
  function buildCardHTML() {
    const M = window.META;
    if (!M) return '<div class="dc-h">测试员模式</div><div>META 还没加载</div>';
    const s = M.summary();
    const st = M.state();
    const lv = s.equip.map(e => e.name + ' ' + (e.owned ? (e.lvlName || '-') : '未持有')).join('<br>');
    const tal = s.talents.filter(t => t.unlocked).length;
    const carried = s.talents.filter(t => t.carried).length;
    return '<div class="dc-h">测试员模式已开启</div>' +
      '<div><span class="dc-k">存档</span><span class="dc-v">' + window.MetaSave.KEY + '</span></div>' +
      '<div><span class="dc-k">已通关</span><span class="dc-v">' + (st.progress.cleared.join(' / ') || '无') + '</span></div>' +
      '<div><span class="dc-k">天赋</span><span class="dc-v">解锁 ' + tal + ' / ' + s.talents.length +
      '，携带 ' + carried + ' / ' + s.carryMax + '</span></div>' +
      '<div><span class="dc-k">装备</span><span class="dc-v">' + lv + '</span></div>' +
      '<div><span class="dc-k">总加成</span><span class="dc-v">' + s.totalPct + '% / 上限 ' + s.cap + '%</span></div>' +
      '<div><span class="dc-k">晶核</span><span class="dc-v">' + s.cores + '</span></div>' +
      '<div class="dc-note">这里只放权限、不动数值：血量/伤害/波表与正式版完全一致。<br>' +
      '关掉 <b>?dev=1</b> 立刻回到正式存档。</div>';
  }
  function toggleCard() {
    if (card) { card.remove(); card = null; return; }
    card = document.createElement('div');
    card.id = 'devCard';
    card.innerHTML = buildCardHTML();
    document.body.appendChild(card);
  }
  badge.addEventListener('click', toggleCard);

  // ---------- 局内跳波面板 ----------
  const hud = document.getElementById('hud');
  if (!hud) return;

  const panel = document.createElement('div');
  panel.id = 'devJump';

  function btn(n, isBoss) {
    return '<button data-wave="' + n + '"' + (isBoss ? ' class="boss" title="第 ' + n + ' 波 · BOSS"' : '') +
      '>' + (isBoss ? n + 'B' : n) + '</button>';
  }
  panel.innerHTML =
    '<div class="dj-h">跳波 · 现在 <em id="djNow">--</em></div>' +
    '<div class="dj-row">' + [1, 2, 3, 4, 5].map(n => btn(n, n === 5)).join('') + '</div>' +
    '<div class="dj-row">' + [6, 7, 8, 9, 10].map(n => btn(n, n === 10)).join('') + '</div>' +
    '<div class="dj-row">' + [11, 12, 13, 14, 15].map(n => btn(n, n === 15)).join('') + '</div>';
  hud.appendChild(panel);

  const nowEl = panel.querySelector('#djNow');

  function toast(msg) {
    if (window.toast) { window.toast(msg); return; }
    const t = document.createElement('div');
    t.textContent = msg;
    t.style.cssText = 'position:fixed;left:50%;bottom:16%;transform:translateX(-50%);z-index:9500;' +
      'padding:8px 16px;border-radius:8px;background:rgba(16,12,8,.92);border:1px solid #c8a24a;' +
      'color:#ffe9b0;font:600 13px system-ui;pointer-events:none';
    document.body.appendChild(t);
    setTimeout(() => t.remove(), 1400);
  }

  panel.addEventListener('click', (ev) => {
    const b = ev.target.closest('button[data-wave]');
    if (!b) return;
    const n = parseInt(b.getAttribute('data-wave'), 10);
    if (!window.__audit || !window.__audit.devJump) { toast('跳波接口没就绪'); return; }
    const r = window.__audit.devJump(n);
    if (!r || !r.ok) {
      toast(r && r.reason === 'not_playing' ? '先开一关再跳波'
        : (r && r.reason === 'endless' ? '无尽模式不支持跳波（波号会乱）'
          : (r && r.reason === 'net' ? '联机时波次由服务器推进，不能跳波' : '跳波失败')));
      return;
    }
    toast('已跳到第 ' + r.wave + ' 波' + (r.boss && r.boss !== 'boss' ? ' · ' + r.boss.replace('boss_', '') : (r.boss ? ' · BOSS' : '')));
    refresh();
  });

  function refresh() {
    const S = window.__TD && window.__TD.S;
    if (!S) return;
    const w = S.wave || 0;
    if (nowEl) nowEl.textContent = w ? w + ' / 15' : '--';
    panel.querySelectorAll('button[data-wave]').forEach(b => {
      b.classList.toggle('cur', parseInt(b.getAttribute('data-wave'), 10) === w);
    });
  }
  refresh();
  setInterval(refresh, 400);

  // 进游戏 HUD 才显示；面板跟着 #hud 一起隐现，不用额外管
  window.__devUI = { refresh, toggleCard };
})();