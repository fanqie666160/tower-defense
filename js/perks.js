/* P3 质变词条（改机制，不改数值）
 * 独立成文件的原因：main.js 有 5200 行上限，6 条 perk 的实现 + 三件套约 180 行，
 * 塞回主文件会破线。这里用工厂注入依赖，避免和 main.js 的闭包耦合。
 *
 * 所有词条状态挂在 S.perks 上；主动技能冷却也挂在 S 上（nomadCd / overloadCd / bloodpactCd）。
 */
(function () {
  'use strict';

  window.createPerks = function createPerks(ctx) {
    const { S, CFG, D, T, scene, FX, SFX, toast, floatText, banner, shakeAt,
      groundPoint, tooClose, countTowers, playerTowerLimit,
      placeTower, destroyTower, damageEnemy, damagePlayer, addMaterial } = ctx;

    function hasPerk(id) { return !!(S.perks && S.perks[id]); }

    function grantPerk(id) {
      if (!id) return false;
      if (!S.perks) S.perks = {};
      const had = !!S.perks[id];
      S.perks[id] = true;
      if (!had) {
        const u = CFG.upgrades.find(x => x.perk === id);
        const nm = u ? u.name : id;
        toast('质变词条：' + nm, 2200);
        floatText(S.player.pos, nm, 0xd6a8ff);
        if (SFX.upgrade) SFX.upgrade();
        checkSynergySets();
      }
      return true;
    }

    // 统一入口：数值词条走 apply，机制词条走 grantPerk（配置里 apply 是空壳）
    function applyUpgrade(u) {
      if (!u) return;
      if (u.perk) grantPerk(u.perk);
      else if (typeof u.apply === 'function') u.apply(S);
    }

    // 三件套：need 全部持有才算成立
    function synergyActive() {
      return CFG.synergySets.filter(s => s.need.every(k => hasPerk(k))).map(s => s.id);
    }
    function checkSynergySets() {
      for (const set of CFG.synergySets) {
        const on = set.need.every(k => hasPerk(k));
        const prev = !!(S.synergyOn && S.synergyOn[set.id]);
        S.synergyOn[set.id] = on;
        if (on && !prev) {
          banner(D.waveBanner, set.name + ' 成立', 2600);
          if (SFX.win) SFX.win(); else if (SFX.upgrade) SFX.upgrade();
          toast(set.desc, 3200);
        }
      }
    }

    function nearestPlayerTower(range) {
      let best = null, bd = Infinity;
      for (const t of S.towers) {
        if (t.dead || t.owner !== 'player') continue;
        const d = t.pos.distanceTo(S.player.pos);
        if (range != null && d > range) continue;
        if (d < bd) { bd = d; best = t; }
      }
      return best;
    }

    // —— 游牧：按住 V 拖塔 ——
    function nomadPickup() {
      if (!hasPerk('nomad')) { SFX.deny(); toast('没有「游牧」词条'); return false; }
      if (S.movingTower) return true;
      if (S.nomadCd > 0) { SFX.deny(); toast('拖塔冷却 ' + S.nomadCd.toFixed(1) + 's'); return false; }
      const tw = nearestPlayerTower(CFG.perks.nomad.range);
      if (!tw) { SFX.deny(); toast('附近没有可拖动的塔'); return false; }
      S.movingTower = tw;
      tw.moving = true;
      tw.movingFrom = tw.pos.clone();
      if (SFX.build) SFX.build();
      toast('拖动 ' + tw.cfg.name + '：移动准星，松手落位', 1600);
      return true;
    }
    function nomadUpdate() {
      const tw = S.movingTower;
      if (!tw) return;
      const p = groundPoint();
      if (!p) return;
      tw.pos.copy(p);
      tw.mesh.position.copy(p);
    }
    function nomadDrop(at) {
      const tw = S.movingTower;
      if (!tw) return false;
      S.movingTower = null;
      tw.moving = false;
      const p = (at || groundPoint() || tw.pos).clone();
      const near = Math.hypot(p.x, p.z) <= CFG.mapRadius - 2
        && !S.towers.some(o => o !== tw && !o.dead && o.pos.distanceTo(p) < 2.2);
      if (!near) {
        if (tw.movingFrom) { tw.pos.copy(tw.movingFrom); tw.mesh.position.copy(tw.pos); }
        SFX.deny(); toast('这里不能放，塔留在原地');
      } else {
        tw.pos.copy(p); tw.mesh.position.copy(p);
        FX.ring(p, 1.6, 0x7ce8ff, 0.4);
      }
      if (window.LinkSystem) window.LinkSystem.rebuild(S.towers, scene, T, CFG, S);
      S.nomadCd = CFG.perks.nomad.cd;
      if (SFX.build) SFX.build();
      return near;
    }

    // —— 过载：G 引爆最近一座塔 ——
    function overloadBlast() {
      if (!hasPerk('overload')) { SFX.deny(); toast('没有「过载」词条'); return null; }
      if (S.overloadCd > 0) { SFX.deny(); toast('过载冷却 ' + S.overloadCd.toFixed(1) + 's'); return null; }
      const P = CFG.perks.overload;
      const tw = nearestPlayerTower(P.range);
      if (!tw) { SFX.deny(); toast('附近没有可引爆的塔'); return null; }
      const base = tw.cfg.damage || tw.cfg.dps || 10;
      const dmg = base * P.mul * S.mods.towerDamage;
      const pos = tw.pos.clone(), name = tw.cfg.name;
      let hit = 0;
      for (const e of S.enemies) {
        if (e.dead) continue;
        if (e.pos.distanceTo(pos) > P.radius) continue;
        damageEnemy(e, dmg, 'tower');
        hit++;
      }
      FX.ring(pos, P.radius, 0xffb03d, 0.6);
      FX.spark(pos, 0xffcc66, 26);
      shakeAt(1.6);
      destroyTower(tw, true);
      S.overloadCd = P.cd;
      toast('过载自爆：' + name + ' → ' + hit + ' 个目标受 ' + Math.round(dmg) + ' 伤害', 1800);
      return { hit, dmg: Math.round(dmg), tower: tw.type };
    }

    // —— 血祭：H 扣血换一座免费塔 ——
    function bloodPact(at) {
      if (!hasPerk('bloodpact')) { SFX.deny(); toast('没有「血祭」词条'); return false; }
      if (S.bloodpactCd > 0) { SFX.deny(); toast('血祭冷却 ' + S.bloodpactCd.toFixed(1) + 's'); return false; }
      const P = CFG.perks.bloodpact;
      if (S.player.hp <= P.hp) { SFX.deny(); toast('血量不够，血祭会直接倒下'); return false; }
      const p = at || groundPoint();       // at：验收可强制落点
      if (!p) { SFX.deny(); toast('这里不能放塔'); return false; }
      if (tooClose(p)) { SFX.deny(); toast('离其他塔太近'); return false; }
      if (countTowers('player') >= playerTowerLimit()) { SFX.deny(); toast('塔数量已达上限'); return false; }
      damagePlayer(P.hp);
      placeTower(S.wheelSel, p, 'player');
      S.buildCount++;
      S.bloodpactCd = P.cd;
      FX.ring(p, 2.2, 0xff5c5c, 0.6);
      floatText(S.player.pos, '-' + P.hp + ' HP', 0xff6b6b);
      if (SFX.build) SFX.build();
      toast('血祭：' + CFG.towers[S.wheelSel].name + ' 已就位', 1800);
      return true;
    }

    // —— 回收：拆塔返还建材（有词条 100%，无词条 50%）——
    function towerSellValue(t) {
      const ratio = hasPerk('recycle') ? CFG.perks.recycle.ratio : CFG.economy.sellNoPerkRatio;
      return Math.round(CFG.economy.sellValue * ratio);
    }
    function sellTower(t) {
      if (!t || t.dead) return 0;
      const v = towerSellValue(t);
      addMaterial(v);
      destroyTower(t, true);
      toast('拆塔返还建材 +' + v);
      return v;
    }

    // —— 共振：武器命中 → 最近塔充能，满充 3 秒攻速 ×2 ——
    function chargeNearestTower(e) {
      let best = null, bd = Infinity;
      for (const tw of S.towers) {
        if (tw.dead || tw.owner !== 'player') continue;
        const d = tw.pos.distanceTo(e.pos);
        if (d < bd) { bd = d; best = tw; }
      }
      if (!best) return;
      const R = CFG.perks.resonance;
      best.charge = Math.min(1, (best.charge || 0) + R.step);
      if (best.charge >= 1) {
        best.charge = 0;
        best.rateBonusT = R.dur;
        best.rateBonusMul = R.rateMul;
        floatText(best.pos, '共振 ×2', 0x9fe0ff);
        FX.ring(best.pos, 2.2, 0x7ce8ff, 0.45);
      }
    }

    return {
      hasPerk, grantPerk, applyUpgrade, synergyActive, checkSynergySets, nearestPlayerTower,
      nomadPickup, nomadUpdate, nomadDrop, overloadBlast, bloodPact,
      towerSellValue, sellTower, chargeNearestTower
    };
  };
})();
