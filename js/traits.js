/* P9 成长型 / 机制型词条（traits）
 * 为什么独立成文件：main.js 已经接近行数上限，这里只放"命中之后发生什么"和"伤害乘区怎么算"，
 * 用工厂注入依赖，不碰 main.js 的闭包。
 *
 * 三条主线：
 *   ① 成长型（grow_wave / grow_kill）：随波次、随击杀自己变大，专治"怪物血量涨得比玩家账面快"
 *   ② 机制型（bounce / pierce_shot / frost_shot / tower_aura / disarm）：换打法，不是换数字
 *   ③ 代价型（glass_cannon）：伤害换生命，制造真抉择
 *
 * 所有词条层数挂在 S.traits[id]（数字 = 层数），0/undefined = 没有。
 */
(function () {
  'use strict';

  window.createTraits = function createTraits(ctx) {
    const { S, CFG, T, FX, SFX, floatText, damageEnemy, getCamera } = ctx;

    function count(id) { return (S.traits && S.traits[id]) || 0; }
    function has(id) { return count(id) > 0; }

    // —— 塔共鸣：玩家是否站在任意一座自家塔的作用半径内 ——
    function inTowerAura() {
      const P = CFG.traits.towerAura;
      if (!S.player || !S.player.pos) return false;
      const r2 = P.range * P.range;
      for (const tw of S.towers) {
        if (tw.dead || tw.owner !== 'player') continue;
        const dx = tw.pos.x - S.player.pos.x, dz = tw.pos.z - S.player.pos.z;
        if (dx * dx + dz * dz <= r2) return true;
      }
      return false;
    }

    // —— 武器伤害总乘区（只作用于玩家武器，塔伤害单独走 S.mods.towerDamage）——
    function weaponDamageMul() {
      const P = CFG.traits;
      let m = 1;
      if (has('grow_wave')) {
        const waves = Math.max(0, (S.wave || 1) - 1);
        m *= 1 + P.growWave.perWave * waves * count('grow_wave');
      }
      if (has('grow_kill')) {
        const steps = Math.floor((S.kills || 0) / P.growKill.every);
        m *= 1 + P.growKill.mul * steps * count('grow_kill');
      }
      if (has('tower_aura') && inTowerAura()) m *= 1 + P.towerAura.mul * count('tower_aura');
      if (has('glass_cannon')) m *= 1 + P.glassCannon.dmg;
      return m;
    }

    // —— 断械：BOSS 免疫武器时把伤害转成最近塔的充能 ——
    function dumpToTower(e, dmg) {
      const P = CFG.traits.disarm;
      let best = null, bd = Infinity;
      for (const tw of S.towers) {
        if (tw.dead || tw.owner !== 'player') continue;
        const d = tw.pos.distanceTo(e.pos);
        if (d < bd) { bd = d; best = tw; }
      }
      if (!best) return false;
      const R = CFG.perks.resonance;
      best.charge = Math.min(1, (best.charge || 0) + P.chargePer * count('disarm'));
      if (best.charge >= 1) {
        best.charge = 0;
        best.rateBonusT = R.dur;
        best.rateBonusMul = R.rateMul;
        floatText(best.pos, '断械 · 攻速 ×2', 0x9fe0ff);
        FX.ring(best.pos, 2.2, 0x7ce8ff, 0.45);
        if (SFX.upgrade) SFX.upgrade();
      }
      return true;
    }

    // —— 冰霜：命中减速，连续 N 次冻结 ——
    function applyFrost(e) {
      const P = CFG.traits.frostShot;
      e.slow = Math.max(e.slow || 0, P.slow);
      e.frostAcc = ((e.frostAcc || 0) + 1);
      if (e.frostAcc >= P.hits) {
        e.frostAcc = 0;
        // BOSS 免控：只吃减速，不冻结（否则阶段机被打断，玩家也无聊）
        if (e.type !== 'boss') {
          e.frozen = Math.max(e.frozen || 0, P.freeze);
          FX.ring(e.pos.clone(), 1.2, 0x9fe0ff, 0.35);
        }
      }
    }

    // —— 弹跳：命中后弹向附近另一个敌人，逐跳递减 ——
    function applyBounce(e, dmg) {
      const P = CFG.traits.bounce;
      const hops = P.hops * count('bounce');
      const seen = new Set([e]);
      let from = e;
      for (let i = 0; i < hops; i++) {
        let best = null, bd = P.range;
        for (const o of S.enemies) {
          if (o.dead || seen.has(o)) continue;
          const d = o.pos.distanceTo(from.pos);
          if (d < bd) { bd = d; best = o; }
        }
        if (!best) break;
        seen.add(best);
        FX.beam(from.pos.clone().setY(from.pos.y + 1.0), best.pos.clone().setY(best.pos.y + 1.0), 0x8fd8ff);
        damageEnemy(best, dmg * P.mul * Math.pow(0.8, i), 'weapon', { chain: true });
        from = best;
      }
    }

    // —— 贯穿：沿视线方向继续穿透（要求大致在同一线上，才叫"穿透"）——
    // 判定只看水平面：子弹是平射，用 3D 垂距会被"相机比怪高"的固定高度差带偏，
    // 结果就是远处明明在同一条线上的怪被漏掉（一开始就是这么错的）。
    function applyPierce(e, dmg) {
      const P = CFG.traits.pierceShot;
      const cam = getCamera().position;
      const vx0 = e.pos.x - cam.x, vz0 = e.pos.z - cam.z;
      const d0 = Math.hypot(vx0, vz0);
      if (d0 < 0.001) return;
      const dx = vx0 / d0, dz = vz0 / d0;
      const cands = [];
      for (const o of S.enemies) {
        if (o.dead || o === e) continue;
        if (Math.abs(o.pos.y - e.pos.y) > 3.5) continue;
        const vx = o.pos.x - cam.x, vz = o.pos.z - cam.z;
        const t = vx * dx + vz * dz;
        if (t < d0 + 0.6 || t > d0 + P.depth) continue;
        const perp = Math.abs(-vx * dz + vz * dx);   // 水平垂距
        if (perp > P.width) continue;
        cands.push({ o, t });
      }
      if (!cands.length) return;
      cands.sort((a, b) => a.t - b.t);
      const n = Math.min(cands.length, P.count * count('pierce_shot'));
      const head = e.pos.clone().setY(e.pos.y + 1.0);
      for (let i = 0; i < n; i++) {
        const o = cands[i].o;
        FX.beam(head, o.pos.clone().setY(o.pos.y + 1.0), 0xfff0b0);
        damageEnemy(o, dmg * Math.pow(P.falloff, i + 1), 'weapon', { chain: true });
      }
    }

    // 武器命中统一入口（damageEnemy 里调，chain 伤害不会再次进来）
    function onWeaponHit(e, dmg) {
      if (!e || e.dead || dmg <= 0) return;
      if (has('frost_shot')) applyFrost(e);
      if (has('pierce_shot')) applyPierce(e, dmg);
      if (has('bounce')) applyBounce(e, dmg);
    }

    // 词条层数 +1（由 main.js 的 chooseUpgrade 记账）
    function grant(id) {
      if (!S.traits) S.traits = {};
      S.traits[id] = (S.traits[id] || 0) + 1;
      const u = CFG.upgrades.find(x => x.id === id);
      if (u) floatText(S.player.pos, u.name, 0xd6a8ff);
    }

    return { count, has, weaponDamageMul, onWeaponHit, dumpToTower, grant, inTowerAura };
  };
})();
