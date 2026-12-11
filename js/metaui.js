/* ============================================================
 * metaui.js · 军械库界面层（M1 卡新增）
 * 职责：渲染军械库面板（装备页 + 天赋页），处理交互
 * 纪律：只碰 DOM 与 META 公开接口，不直接碰存档、不碰局内状态
 * 布局：主菜单入口按钮 → 全屏面板（规格文档 §1 信息架构）
 * ============================================================ */
(function () {
  'use strict';

  const M = window.META;
  const LVL_NAME = M.LVL_NAME;

  let activeTab = 'equip';
  let selectedEquip = 'core';

  const panel = () => document.getElementById('metaPanel');
  const body = () => document.getElementById('metaBody');

  // ---------- 装备页 ----------
  function equipSlotCard(d) {
    const s = M.state().equip[d.id];
    const owned = d.id === 'aux' ? s.owned : true;
    if (!owned) {
      return '<div class="meta-slot empty" data-eq="' + d.id + '">' +
        '<div class="ms-slot">' + d.slot + '</div>' +
        '<div class="ms-name">空槽位</div>' +
        '<div class="ms-stat">来源：' + d.source + '</div></div>';
    }
    const val = M.equipValue(d.id);
    const lvl = s.lvl;
    const sel = selectedEquip === d.id ? ' selected' : '';
    return '<div class="meta-slot' + sel + '" data-eq="' + d.id + '">' +
      '<div class="ms-slot">' + d.slot + '</div>' +
      '<div class="ms-name">' + d.name + ' ' + (LVL_NAME[lvl] || '') + '</div>' +
      '<div class="ms-stat">' + d.stat + ' +' + val + '%</div></div>';
  }

  function equipDetailHTML() {
    const d = M.equipDef(selectedEquip);
    const s = M.state().equip[selectedEquip];
    const owned = selectedEquip === 'aux' ? s.owned : true;
    if (!owned) {
      return '<div class="meta-detail"><div class="md-empty">尚未获得 · ' + d.source + '</div></div>';
    }
    const sum = M.summary().equip.find(x => x.id === selectedEquip);
    const maxed = sum.lvl >= 4;
    // 渲染时就算好上限：升阶会突破总加成上限 → 直接置灰（规格 §2.3）
    const other = M.totalPct() - sum.value;
    const overCap = !maxed && (other + sum.next > M.TOTAL_CAP_PCT);
    const rows = '<div class="md-row"><span>当前 ' + (LVL_NAME[sum.lvl] || '-') + '</span><b>' +
      d.stat + ' +' + sum.value + '%</b></div>';
    const nextRow = maxed
      ? '<div class="md-row"><span>已满阶</span><b>—</b></div>'
      : '<div class="md-row"><span>升至 ' + LVL_NAME[sum.lvl + 1] + '</span><b>' +
        d.stat + ' +' + sum.next + '%</b></div>';
    const cost = maxed
      ? '<div class="md-row"><span>升阶费用</span><b>—</b></div>'
      : '<div class="md-row"><span>升阶费用</span><b class="md-cost">晶核 ' + sum.nextCost + '</b></div>';
    const btn = maxed
      ? '<button class="meta-btn" disabled>已满阶</button>'
      : overCap
        ? '<button class="meta-btn" disabled>超出总加成上限</button>'
        : '<button class="meta-btn" id="metaUpgradeBtn"' +
          (M.state().cores < sum.nextCost ? ' disabled' : '') + '>升阶到 ' + LVL_NAME[sum.lvl + 1] + '</button>';
    return '<div class="meta-detail">' +
      '<div class="md-title">升阶面板 · 选中：' + d.name + '</div>' +
      rows + nextRow + cost + btn +
      '<div class="md-note">总加成 ' + M.totalPct() + '% / 上限 ' + M.TOTAL_CAP_PCT +
      '% · 超出上限无法升阶</div></div>';
  }

  function equipTabHTML() {
    const sum = M.summary();
    const pct = Math.min(100, Math.round(sum.totalPct / sum.cap * 100));
    return '<div class="meta-cols">' +
      '<div class="meta-col"><div class="mc-h">装备槽位</div>' +
      '<div class="meta-slots">' + sum.equip.map(e =>
        equipSlotCard(M.equipDef(e.id))).join('') + '</div>' +
      '<div class="mc-h">总加成 · 上限 ' + sum.cap + '%</div>' +
      '<div class="meta-meter"><div class="meta-meter-fill" style="width:' + pct + '%"></div></div>' +
      '<div class="meta-meter-txt"><span>当前 ' + sum.totalPct + '%</span><span>剩余 ' +
      Math.max(0, Math.round((sum.cap - sum.totalPct) * 10) / 10) + '%</span></div>' +
      '<div class="mc-note">局外只给起点优势，毕业套也无法替代局内操作。</div></div>' +
      '<div class="meta-col">' + equipDetailHTML() + '</div></div>';
  }

  // ---------- 天赋页 ----------
  function carryColHTML() {
    const s = M.state().talents;
    let items = '';
    for (let i = 0; i < s.carried.length; i++) {
      const d = M.TALENT_DEFS.find(t => t.id === s.carried[i]);
      items += '<div class="meta-carry filled" data-carry="' + d.id + '">' +
        '<div class="mcn">' + d.name + '</div><div class="mcs">已解锁 · 携带中 · 点击卸下</div></div>';
    }
    for (let i = s.carried.length; i < 3; i++) {
      items += '<div class="meta-carry"><div class="mcn">空携带位</div></div>';
    }
    return '<div class="meta-col carry-col"><div class="mc-h">携带位 · 最多 ' +
      M.state().talents.carried.length + '/3</div>' + items +
      '<div class="mc-note">解锁永久生效，但一局最多带 3 条——带哪 3 条是开局面板决策。</div></div>';
  }

  function talentRowHTML(t) {
    let right;
    if (!t.unlocked) {
      if (!t.prereqMet) {
        right = '<span class="meta-tag locked">需' + prereqText(t.prereq) + '</span>';
      } else {
        right = '<button class="meta-btn small" data-unlock="' + t.id + '"' +
          (M.state().cores < t.cost ? ' disabled' : '') + '>晶核 ' + t.cost + ' 解锁</button>';
      }
    } else {
      right = t.carried
        ? '<button class="meta-btn small ghost" data-carry-toggle="' + t.id + '">卸下</button>'
        : '<button class="meta-btn small" data-carry-toggle="' + t.id + '">携带</button>';
    }
    return '<div class="meta-talent' + (t.unlocked ? ' unlocked' : '') + '">' +
      '<div class="mt-main"><div class="mtn">' + t.name + '</div>' +
      '<div class="mtd">' + t.desc + ' · ' + t.origin + '</div></div>' + right + '</div>';
  }

  function prereqText(prereq) {
    if (prereq === 'level1') return '通关第 1 关';
    if (prereq === 'level2') return '通关第 2 关';
    if (prereq === 'endless') return '进入过无尽模式';
    return '';
  }

  function talentTabHTML() {
    return '<div class="meta-cols">' + carryColHTML() +
      '<div class="meta-col"><div class="mc-h">天赋池 · 效果全部来自现有词条系统</div>' +
      '<div class="meta-talents">' +
      M.summary().talents.map(talentRowHTML).join('') +
      '</div></div></div>';
  }

  // ---------- 主渲染 ----------
  function render() {
    const p = panel();
    if (!p || p.classList.contains('hidden')) return;
    document.getElementById('metaCoresTxt').textContent = String(M.state().cores);
    body().innerHTML = activeTab === 'equip' ? equipTabHTML() : talentTabHTML();
    document.querySelectorAll('.meta-tab').forEach(b => {
      b.classList.toggle('active', b.dataset.tab === activeTab);
    });
  }

  function open() {
    panel().classList.remove('hidden');
    render();
  }
  function close() { panel().classList.add('hidden'); }

  // ---------- 事件 ----------
  function bind() {
    const entry = document.getElementById('metaBtn');
    if (entry) entry.addEventListener('click', open);
    const closeBtn = document.getElementById('metaCloseBtn');
    if (closeBtn) closeBtn.addEventListener('click', close);

    document.querySelectorAll('.meta-tab').forEach(b => {
      b.addEventListener('click', () => { activeTab = b.dataset.tab; render(); });
    });

    body().addEventListener('click', e => {
      const slot = e.target.closest('[data-eq]');
      if (slot) { selectedEquip = slot.dataset.eq; render(); return; }

      const up = e.target.closest('#metaUpgradeBtn');
      if (up) {
        const r = M.upgradeEquip(selectedEquip);
        if (!r.ok && r.reason === 'cap_exceeded') { up.textContent = '超出总加成上限'; up.disabled = true; }
        render();
        return;
      }

      const ul = e.target.closest('[data-unlock]');
      if (ul) { M.unlockTalent(ul.dataset.unlock); render(); return; }

      const ct = e.target.closest('[data-carry-toggle]');
      if (ct) {
        const r = M.toggleCarry(ct.dataset.carryToggle);
        if (!r.ok && r.reason === 'carry_full') {
          // 携带位满：给出反馈不中断（断言 1 的界面表现）
          ct.textContent = '携带位已满';
          ct.disabled = true;
          return;
        }
        render();
        return;
      }

      const cy = e.target.closest('[data-carry]');
      if (cy) { M.toggleCarry(cy.dataset.carry); render(); return; }
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bind);
  } else {
    bind();
  }

  window.MetaUI = { open, close, render };
})();
