/* =====================================================================
 * P4 · 节点地图（runmap.js）
 * ---------------------------------------------------------------------
 * 为什么单独一个文件：main.js 已 5056 行 / 上限 5200，本卡光 DOM 面板就
 * 一百多行，写进去必破线。照 P3 的 perks.js 模式用工厂注入依赖。
 *
 * 结构（D1 三段结构）：
 *   一局生成 9–11 个节点，分 3 章，每章末固定 1 个 BOSS 锚点：
 *     章 1：首层固定 [combat] → 章内普通层 → [BOSS·章1]
 *     章 2 / 3：章内普通层 → [BOSS·章2/3]
 *   普通层每层 1–2 个可选项，同一层内不重复类型；相邻两层类型集合不相交
 *   —— 「沿任意路径走」都不会连续两个同类型节点（手册 4.7 #4 的判定基准）。
 *   章 1/2 的 BOSS 是章末锚点（血量弱化 0.55，D4 定案），清完继续推进；
 *   章 3 的 BOSS（node.final=true）清完 = 通关。BOSS 行为差异属 D2。
 *
 * 相位流转（单机）：
 *   开局 → pick 第 0 层(combat) → combat
 *   清波 → upgrade → consume → map（选下一层）
 *   map 选 combat/elite/boss → 立刻开波
 *   map 选 rest  → 结算后回 map
 *   map 选 shop  → 商店面板，离开后回 map
 *   map 选 event → 事件面板，结算后回 map
 *   boss 波清完 → endGame(true)（由 main.js 的 endWave 判定）
 *
 * 联机（NET 卡协议）：
 *   host：begin 也生成节点地图（seed 经 mapSeed 广播同步给队友），openMap/pickNode 正常用；
 *         settle 的战斗节点改发 nodeStart（服务端权威校验后刷怪并广播双方），非战斗节点本地
 *         结算后经 nodePass 通知队友。通关结算领取走服务端 storyEnd → gameover(win)。
 *   guest：begin 不生成地图（收 mapSeed 后生成同图但不开地图），相位链走到选路时回 prep
 *         等待，nodeStart(rest/shop/event) 时 netApplyNode 本地弹面板结算（建材走 P1 权威通道）。
 *   旧直线推进（服务端 waveTimer 自动接波）对不发 nodeStart 的旧客户端完全保留（T07/T08 兼容）。
 * ===================================================================== */
(function () {
  'use strict';

  window.createRunMap = function (ctx) {
    const CFG = ctx.CFG, S = ctx.S, R = CFG.runMap;
    const $ = id => document.getElementById(id);
    const LABEL = R.nodeLabel;

    const mapPanel = $('runMapPanel'), rmChain = $('rmChain');
    const shopPanel = $('shopPanel'), shopGrid = $('shopGrid');
    const eventPanel = $('eventPanel'), eventBody = $('eventBody');

    // 只有「本模块主动放掉的指针」才需要抓回来。开局那次不碰 ——
    // 额外的 requestPointerLock 一旦被浏览器丢掉，会触发 pointerlockchange 的自动暂停，
    // 整局会冻在暂停菜单里（回归全红就是这么来的）。
    let releasedByPanel = false;
    function dropPointer() { ctx.releasePointer(); releasedByPanel = true; }
    function takePointerBack() { if (releasedByPanel) { releasedByPanel = false; ctx.relock(); } }

    function setText(id, v) { const el = $(id); if (el) el.textContent = v; }
    function show(el) { if (el) el.classList.remove('hidden'); }
    function hide(el) { if (el) el.classList.add('hidden'); }
    function isNet() { return !!(S.net && S.net.active); }
    // NET ②：host 判定（与 main.js isHost 同源）
    function isHost() { return !!(S.net && S.net.active && S.net.role === 'host'); }

    // ---------------------------------------------------------------
    // 生成
    // ---------------------------------------------------------------
    // 自带 PRNG：全局 rand 会污染战斗逻辑，而且手册要求「不同 seed 生成不同路线」
    // 必须可复现，所以整条生成链只吃这一个确定性随机源。
    function mulberry32(a) {
      return function () {
        a |= 0; a = a + 0x6D2B79F5 | 0;
        let t = Math.imul(a ^ a >>> 15, 1 | a);
        t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
        return ((t ^ t >>> 14) >>> 0) / 4294967296;
      };
    }

    function pickType(rnd, exclude) {
      const pool = Object.keys(R.weights).filter(t => exclude.indexOf(t) < 0);
      if (!pool.length) return 'combat';
      let sum = 0;
      for (const t of pool) sum += R.weights[t];
      let r = rnd() * sum;
      for (const t of pool) { r -= R.weights[t]; if (r <= 0) return t; }
      return pool[pool.length - 1];
    }

    function makeNode(type, layer) {
      return { type, layer, gi: -1, done: false };
    }

    function generate(seed) {
      const rnd = mulberry32((seed >>> 0) || 1);
      const CH = R.chapters || 3;
      const total = R.minNodes + Math.floor(rnd() * (R.maxNodes - R.minNodes + 1));
      const midCount = total - 1 - CH;            // 去掉首 combat 与每章末 BOSS

      // 每章普通节点份额：每章 ≥1，其余随机摊（确定性 PRNG，可复现）
      const shares = new Array(CH).fill(1);
      for (let l = midCount - CH; l > 0; l--) shares[Math.floor(rnd() * CH)]++;

      // 章内把份额切成大小 1–2 的层（沿用原 P4 规则）；count≥2 的章保证至少一层有 2 选项
      function chapterSizes(count) {
        const sizes = [];
        let left2 = count;
        while (left2 > 0) {
          const want = (left2 >= 2 && rnd() < 0.55) ? 2 : 1;
          const s = Math.min(want, left2, R.layerMax);
          sizes.push(s); left2 -= s;
        }
        if (count >= 2 && sizes.indexOf(2) < 0) {
          sizes[0] = 2;
          const cut = sizes.lastIndexOf(1);
          if (cut > 0) sizes.splice(cut, 1);
        }
        return sizes;
      }

      const layers = [[makeNode(R.alwaysFirst, 0)]];
      layers[0][0].chapter = 0;               // D3：所有节点标章号（难度梯度按章乘）
      let prev = [R.alwaysFirst];
      for (let c = 0; c < CH; c++) {
        const sizes = chapterSizes(shares[c]);
        for (let i = 0; i < sizes.length; i++) {
          const types = [];
          for (let k = 0; k < sizes[i]; k++) {
            types.push(pickType(rnd, prev.concat(types)));
          }
          layers.push(types.map(t => { const n = makeNode(t, layers.length); n.chapter = c; return n; }));
          prev = types;
        }
        // 章末 BOSS 锚点（D1）：末章 final=true = 通关判定；
        // 前两章 final=false + 弱化血量。D2：按章序挂行为类型（破塔/追猎/孵化）
        const b = makeNode(R.alwaysLast, layers.length);
        b.chapter = c;
        b.final = (c === CH - 1);
        if (!b.final && R.chapterBoss) b.hpMul = R.chapterBoss.hpMul;
        b.kind = R.chapterBossKinds ? (R.chapterBossKinds[c] || null) : null;
        layers.push([b]);
        prev = [R.alwaysLast];
      }

      const nodes = [];
      let gi = 0;
      layers.forEach((layer, li) => layer.forEach(n => { n.gi = gi++; nodes.push(n); }));

      S.run = { nodes, layers, layer: 0, seed: seed >>> 0, path: [], cur: null,
                waveN: 0, evId: null, evDone: false, evResult: '', shopBought: 0 };
      return {
        nodes: nodes.map(n => n.type),
        layers: layers.map(l => l.map(n => n.type)),
        sizes: layers.map(l => l.length),
        // D1：BOSS 锚点元数据（层号 / 章号 / 是否末章），D2 追加 kind，供验收断言用
        bosses: nodes.filter(n => n.type === 'boss')
          .map(n => ({ layer: n.layer, chapter: n.chapter, final: n.final, kind: n.kind || null })),
        seed: S.run.seed
      };
    }

    // ---------------------------------------------------------------
    // 结算
    // ---------------------------------------------------------------
    function doRest() {
      const p = S.player;
      const maxHp = ctx.playerMaxHp();
      const before = p.hp;
      p.hp = Math.min(maxHp, p.hp + Math.round(maxHp * R.rest.healPct));
      const healed = Math.round(p.hp - before);
      if (R.rest.repairAll) ctx.repairAllTowers();
      ctx.floatText(p.pos, '+' + healed + ' 生命', 0x7ff0b8);
      ctx.toast('休息节点：生命 +' + healed + ' · 全场修塔');
      return { healed, hp: Math.round(p.hp), maxHp };
    }

    function settle(node) {
      const type = node.type;
      node.done = true;
      S.run.cur = node;
      S.run.path.push(type);
      if (node.layer != null) S.run.layer = node.layer + 1;

      if (type === 'combat' || type === 'elite' || type === 'boss') {
        S.run.waveN = (S.run.waveN || 0) + 1;
        const opts = { label: (LABEL[type] || [''])[0], nodeType: type };
        if (type === 'elite') {
          opts.hpMul = R.elite.hpMul;
          opts.countMul = R.elite.countMul;
        }
        if (type === 'boss') {
          opts.boss = true;
          // D1：章末 BOSS（非末章）用弱化血量；末章 = 原版 BOSS，通关判定
          if (node.final === false && node.hpMul) opts.hpMul = node.hpMul;
          // D2：行为类型透传（breaker/chaser/summoner）
          if (node.kind) opts.bossKind = node.kind;
        }
        // D3：章节难度梯度——每章的波（普通+BOSS）统一乘该章系数（逐章飙升）
        const sc = R.chapterScale && R.chapterScale[node.chapter || 0];
        if (sc) {
          opts.hpMul = (opts.hpMul || 1) * sc.hpMul;
          opts.countMul = (opts.countMul || 1) * sc.countMul;
        }
        // NET ②：联机 host → nodeStart 上报服务端权威开波（广播回双方统一驱动）
        if (isNet() && isHost() && ctx.netNodeStart) {
          ctx.netNodeStart(node, opts);
          takePointerBack();
          return { type, phase: S.phase, wave: S.wave, net: true };
        }
        ctx.startWave(S.run.waveN, opts);
        takePointerBack();                   // 离开面板回到战斗：把指针抓回来
        return { type, phase: S.phase, wave: S.wave };
      }
      if (type === 'rest') {
        const r = doRest();
        // NET ②：host 走过休息节点 → 通知队友本地结算（回血/修塔各自跑）
        if (isNet() && isHost() && ctx.netNodePass) ctx.netNodePass('rest');
        openMap();
        return { type, phase: S.phase, rest: r };
      }
      if (type === 'shop') {
        openShop();
        if (isNet() && isHost() && ctx.netNodePass) ctx.netNodePass('shop');
        return { type, phase: S.phase };
      }
      if (type === 'event') {
        openEvent(null);
        if (isNet() && isHost() && ctx.netNodePass) ctx.netNodePass('event');
        return { type, phase: S.phase, ev: S.run.evId };
      }
      openMap();
      return { type, phase: S.phase };
    }

    // ---------------------------------------------------------------
    // 地图面板
    // ---------------------------------------------------------------
    function currentOptions() {
      const layer = (S.run && S.run.layers[S.run.layer]) || [];
      return layer.filter(n => !n.done);
    }

    function render() {
      if (!rmChain) return;
      const cur = S.run.layer;
      const parts = [];
      S.run.layers.forEach((layer, li) => {
        if (li) parts.push('<span class="rm-arrow">›</span>');
        const cards = layer.map((n, k) => {
          const lb = LABEL[n.type] || [n.type, '#cfe0ff'];
          const active = li === cur && !n.done;
          const cls = 'rm-node t-' + n.type + (n.done ? ' done' : '') + (active ? ' act' : '');
          return `<div class="${cls}" data-i="${k}" data-layer="${li}" data-type="${n.type}">
            <span class="rm-ico">${n.done ? '✓' : (active ? (k + 1) : '·')}</span>
            <span class="rm-tag" style="color:${lb[1]}">${lb[0]}</span>
          </div>`;
        }).join('');
        parts.push(`<div class="rm-layer${li === cur ? ' cur' : ''}">${cards}</div>`);
      });
      rmChain.innerHTML = parts.join('');
      rmChain.onclick = e => {
        const el = e.target.closest ? e.target.closest('.rm-node.act') : null;
        if (!el) return;
        pickNode(+el.dataset.i);
      };
    }

    function openMap() {
      // NET ②：联机 guest 不开地图（被动跟随房主选路），回 prep 等待 nodeStart
      if (isNet() && !isHost()) {
        S.phase = 'prep'; S.phaseTimer = 3;
        ctx.toast('路线由房主推进…');
        return;
      }
      if (!S.run) { S.phase = 'prep'; S.phaseTimer = 3; return; }   // 还没生成过路线：退回旧流程，别卡死
      const opts = currentOptions();
      if (!opts.length) {
        S.run.layer++;
        if (S.run.layer < S.run.layers.length) return openMap();
        S.phase = 'prep'; S.phaseTimer = 3;
        return;
      }
      S.phase = 'map';
      dropPointer();                         // 地图要能用鼠标点，先放开指针锁
      hide(shopPanel); hide(eventPanel);
      render();
      show(mapPanel);
      setText('rmTitle', '路线选择 · 第 ' + (S.run.layer + 1) + ' / ' + S.run.layers.length + ' 段');
      setText('rmHint', opts.length > 1
        ? '两条支线，选一条 · 点节点或按 1-' + opts.length
        : '点节点继续 · 按 1 或回车');
    }

    function pickNode(i) {
      if (S.phase !== 'map') return null;
      const opts = currentOptions();
      const node = opts[i];
      if (!node) return null;
      hide(mapPanel);
      return settle(node);
    }

    // 强制结算一个指定类型（验收覆盖五类用）。不改层号，也不改写已生成路线。
    function forceNode(type) {
      if (!S.run) generate((Math.random() * 4294967296) >>> 0);
      hide(mapPanel);
      const node = { type, layer: null, gi: -1, done: true, forced: true };
      const r = settle(node);
      return r;
    }

    // ---------------------------------------------------------------
    // 商店
    // ---------------------------------------------------------------
    function renderShop() {
      if (!shopGrid) return;
      shopGrid.innerHTML = R.shop.slots.map((id, i) => {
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
      setText('shopTimer', '建材 ' + S.material);
    }

    function openShop() {
      S.phase = 'shop';
      dropPointer();
      S.run.shopBought = 0;
      reportShop();
      renderShop();
      show(shopPanel);
    }

    function reportShop() {
      if (shopGrid) {
        shopGrid.onclick = e => {
          const card = e.target.closest ? e.target.closest('.up-card') : null;
          if (!card) return;
          buyFromShop(+card.dataset.i);
        };
      }
    }

    function buyFromShop(i) {
      if (S.phase !== 'shop') return false;
      const id = R.shop.slots[i];
      const b = CFG.economy.buy[id];
      if (!b) return false;
      if (S.material < b.cost) { ctx.SFX.deny(); ctx.toast('建材不足：' + b.name); return false; }
      const ok = ctx.buy(id);          // 走 P1 的 buy：扣费、效果、联机上报都一致
      if (ok) { S.run.shopBought = (S.run.shopBought || 0) + 1; renderShop(); }
      return !!ok;
    }

    function closeShop() {
      if (S.phase !== 'shop') return null;
      hide(shopPanel);
      S.run.shopBought = S.run.shopBought || 0;
      openMap();
      return S.phase;
    }

    // ---------------------------------------------------------------
    // 事件
    // ---------------------------------------------------------------
    function renderEvent(ev, result) {
      if (!eventBody) return;
      const head = `<div class="ev-title">${ev.title}</div><div class="ev-desc">${ev.desc}</div>`;
      if (result) {
        eventBody.innerHTML = head +
          `<div class="ev-result">${result}</div>` +
          `<div class="ev-opts"><div class="up-card ev-btn" data-opt="ok"><div class="up-name">继续</div></div></div>`;
      } else {
        const opts = ev.options.map((t, i) =>
          `<div class="up-card ev-btn" data-opt="${i}">
             <div class="up-idx">[ ${i + 1} ]</div><div class="up-name">${t}</div>
           </div>`).join('');
        eventBody.innerHTML = head + `<div class="ev-opts">${opts}</div>`;
      }
      eventBody.onclick = e => {
        const el = e.target.closest ? e.target.closest('.up-card') : null;
        if (!el) return;
        const o = el.dataset.opt;
        if (o === 'ok') closeEvent();
        else resolveEvent(+o);
      };
    }

    function openEvent(evId) {
      const list = R.events;
      let ev = evId ? list.filter(e => e.id === evId)[0] : null;
      if (!ev) ev = list[Math.floor(Math.random() * list.length)];
      S.run.evId = ev.id;
      S.run.evDone = false;
      S.run.evResult = '';
      S.phase = 'event';
      dropPointer();
      renderEvent(ev, '');
      show(eventPanel);
    }

    function resolveEvent(opt) {
      const ev = R.events.filter(e => e.id === S.run.evId)[0];
      if (!ev || S.run.evDone) return null;
      let msg = '';

      if (ev.id === 'merchant') {
        if (opt === 0) {
          if (S.material < ev.cost) {
            ctx.SFX.deny(); ctx.toast('建材不足 ' + ev.cost);
            return { ok: false, reason: 'poor' };
          }
          ctx.addMaterial(-ev.cost);
          if (Math.random() < ev.outcomes.pay.chance) {
            const nm = ctx.grantPerk();
            msg = nm ? '商人兑现了承诺：' + nm : '商人兑现了承诺。';
          } else {
            msg = '商人收了 ' + ev.cost + ' 建材，什么也没给。';
          }
        } else msg = '你转身走开了。';
      } else if (ev.id === 'altar') {
        if (opt === 0) {
          if (S.player.hp <= ev.hp) { ctx.SFX.deny(); ctx.toast('生命不足，会直接倒下'); return { ok: false, reason: 'hp' }; }
          ctx.damagePlayerHp(ev.hp);
          S.extraSlot = (S.extraSlot || 0) + 1;
          msg = '祭坛吞掉 ' + ev.hp + ' 点生命，塔位 +1。';
        } else msg = '你没有碰那座祭坛。';
      } else if (ev.id === 'cache') {
        if (opt === 0) { ctx.addAmmo(ev.outcomes.ammo.ammo); msg = '弹药 +' + ev.outcomes.ammo.ammo; }
        else { ctx.addMaterial(ev.outcomes.scrap.material); msg = '拆成建材 +' + ev.outcomes.scrap.material; }
      }

      S.run.evDone = true;
      S.run.evResult = msg;
      renderEvent(ev, msg);
      ctx.SFX.upgrade();
      if (S.run.evTimer) clearTimeout(S.run.evTimer);
      S.run.evTimer = setTimeout(() => closeEvent(), 1600);
      return { ok: true, msg };
    }

    function closeEvent() {
      if (S.phase !== 'event') return null;
      if (S.run.evTimer) { clearTimeout(S.run.evTimer); S.run.evTimer = 0; }
      hide(eventPanel);
      openMap();
      return S.phase;
    }

    // ---------------------------------------------------------------
    // 开局 / 键盘
    // ---------------------------------------------------------------
    function begin(seed) {
      // NET ②：联机——host 正常生成地图并把 seed 同步给队友；guest 不生成（收 mapSeed 后
      // 由 generate 复刻同一张图，但不开地图、不选路）。开局第一波双方都由 nodeStart 驱动。
      if (isNet() && !isHost()) { ctx.startWave(1); return { net: true, guest: true }; }
      const s = seed == null ? ((Math.random() * 4294967296) >>> 0) : seed;
      generate(s);
      if (isNet() && isHost() && ctx.netSendMapSeed) ctx.netSendMapSeed(s);
      hide(mapPanel); hide(shopPanel); hide(eventPanel);
      const first = S.run.layers[0][0];
      return settle(first);
    }

    // NET ②：guest 应用 host 走过的非战斗节点（本地弹面板各自结算；建材走 P1 权威通道）
    function netApplyNode(type) {
      if (!S.run) return { type, skipped: true };
      const fake = { type, layer: null, gi: -1, done: true, forced: true, netPass: true };
      return settle(fake);
    }

    addEventListener('keydown', e => {
      const k = e.key;
      if (S.phase === 'map') {
        if (/^[1-9]$/.test(k)) { e.preventDefault(); pickNode(+k - 1); }
        else if (k === 'Enter') { e.preventDefault(); pickNode(0); }
        return;
      }
      if (S.phase === 'shop') {
        if (/^[1-9]$/.test(k)) {
          const i = +k - 1;
          if (i < R.shop.slots.length) { e.preventDefault(); buyFromShop(i); }
        } else if (k === 'Escape') { e.preventDefault(); closeShop(); }
        return;
      }
      if (S.phase === 'event') {
        if (/^[1-9]$/.test(k)) { e.preventDefault(); if (S.run.evDone) closeEvent(); else resolveEvent(+k - 1); }
        else if (k === 'Escape' || k === 'Enter') { e.preventDefault(); closeEvent(); }
      }
    });

    // ---------------------------------------------------------------
    // 对外 API
    // ---------------------------------------------------------------
    return {
      generate, begin, settle,
      openMap, pickNode, forceNode, currentOptions, netApplyNode,
      openShop, buyFromShop, closeShop,
      openEvent, resolveEvent, closeEvent,
      hideAll: () => { hide(mapPanel); hide(shopPanel); hide(eventPanel); },
      state: () => ({
        nodes: (S.run ? S.run.nodes : []).map(n => n.type),
        layers: (S.run ? S.run.layers : []).map(l => l.map(n => n.type)),
        idx: S.run ? S.run.layer : -1,
        path: S.run ? S.run.path.slice() : [],
        cur: S.run && S.run.cur ? S.run.cur.type : null,
        waveN: S.run ? S.run.waveN : 0,
        seed: S.run ? S.run.seed : 0,
        phase: S.phase,
        ev: S.run ? S.run.evId : null,
        evDone: !!(S.run && S.run.evDone),
        shopBought: S.run ? (S.run.shopBought || 0) : 0,
        options: currentOptions().map(n => n.type)
      })
    };
  };
})();
