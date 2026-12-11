// C3 · 开局队友流派双选（实现在独立模块，避免 main.js 膨胀）
// 单机专用：选完武器 → 再选队友流派 → 玩家自己决定这局走共鸣还是反应
// 联机时 S.ally.school 由服务端下发，本模块不介入（main.js 联机分支原样）。
// 工厂模式照 perks.js / attackfx.js：ctx 注入依赖，返回 API。
window.createSchoolDraft = function (ctx) {
  const { CFG, S, D, setText, SFX, toast, onCommit } = ctx;
  const A = CFG.draft.ally;
  let cards = [];          // 当前展示的三张卡：{ school, name, color, outcome }
  let playerSchool = '';
  let timer = 0;

  // 玩家流派 + 队友流派 → 触发的共鸣/反应名（供卡片显示"后果"）
  function outcomeOf(ps, as) {
    const pair = [ps, as].sort().join('_');
    const isReso = ps === as;
    const def = isReso ? CFG.resonance[pair] : CFG.reaction[pair];
    return {
      pair,
      kind: isReso ? '共鸣' : '反应',
      name: def ? def.name : '无',
      desc: def ? def.desc : '无特殊加成'
    };
  }

  function buildCards() {
    return A.order.map(school => {
      const label = A.labels[school] || [school, '#cfe0ff'];
      const o = outcomeOf(playerSchool, school);
      return {
        school,
        name: label[0],
        color: label[1],
        pair: o.pair,
        outcome: o.kind + ' · ' + o.name,   // 卡片上写明后果，玩家才答得出"我做了什么决定"
        desc: o.desc
      };
    });
  }

  function render() {
    D.upGrid.innerHTML = cards.map((c, i) =>
      `<div class="up-card" data-i="${i}">
        <div class="up-idx">[ ${i + 1} ]</div>
        <div class="up-name"><span style="color:${c.color}">队友 · ${c.name}</span></div>
        <div class="up-desc"><b style="color:${c.color}">${c.outcome}</b><br>${c.desc}</div>
      </div>`
    ).join('');
  }

  function open(ps) {
    playerSchool = ps || 'mechanical';
    cards = buildCards();
    timer = A.timeout;
    S.schoolDraft = { step: 0, allyPicked: null, timer };
    S.phase = 'ally';
    S.phaseTimer = A.timeout;
    setText(D.upTitle, '开局 · 选择队友流派');
    setText(D.upFoot, '按 1 / 2 / 3 选择 · 决定这局走共鸣还是反应');
    setText(D.upTimer, Math.ceil(timer) + 's');
    render();
    D.upgradePanel.classList.remove('hidden');
  }

  // 默认策略：选一个与玩家不同的流派（先让玩家见到反应）
  function defaultIndex() {
    if (!A.defaultDiff) return 0;
    const i = A.order.indexOf(playerSchool);
    return i < 0 ? 0 : (i + 1) % A.order.length;
  }

  function pick(i) {
    if (S.phase !== 'ally' || i < 0 || i >= cards.length) return false;
    const c = cards[i];
    S.ally.school = c.school;
    S.schoolDraft.step = 1;
    S.schoolDraft.allyPicked = c.school;
    S.lastPair = '';                    // 强制下次 refreshSchool 重算流派加成
    D.upgradePanel.classList.add('hidden');
    SFX.upgrade();
    toast('流派组合：' + c.outcome);
    if (onCommit) onCommit(c);
    return true;
  }

  function update(dt) {
    if (S.phase !== 'ally') return;
    // S.schoolDraft.timer 为单一数据源（验收可逼近超时），模块 timer 仅渲染兜底
    timer = S.schoolDraft ? S.schoolDraft.timer : timer;
    timer -= dt;
    S.schoolDraft.timer = timer;
    S.phaseTimer = timer;
    setText(D.upTimer, Math.max(0, Math.ceil(timer)) + 's');
    if (timer <= 0) pick(defaultIndex());   // 超时不卡开局
  }

  function state() {
    return {
      phase: S.phase,
      step: S.schoolDraft ? S.schoolDraft.step : -1,
      timer: +timer.toFixed(2),
      player: playerSchool,
      ally: S.ally.school,
      cards: cards.map(c => ({ school: c.school, name: c.name, outcome: c.outcome, pair: c.pair }))
    };
  }

  // 验收钩子：任意时刻强制选择（跳过 phase 守卫的语义由 force 直接调 pick）
  function force(i) { return pick(i); }

  return { open, pick, update, state, force };
};
