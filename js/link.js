/* 塔连线系统（方案 v2.0 第三章「塔连线」）
 * 规则：同流派 + 距离 ≤ CFG.linkRange + 朝向夹角 ≤ CFG.linkAngle → 自动连线
 * 收益：每连线 +linkBonus；跨玩家（不同 owner）额外 +linkCrossBonus
 * 表现：两塔之间持续光束，连线成功时播放光环 + 提示
 */
window.LinkSystem = (function () {
  'use strict';

  var beams = [];        // { line, a, b }
  var sceneRef = null, Tref = null;

  function yawOf(t) { return t.yaw || 0; }

  function angleDiff(a, b) {
    var d = Math.abs(a - b) % (Math.PI * 2);
    if (d > Math.PI) d = Math.PI * 2 - d;
    return d;
  }

  function canLink(a, b, CFG) {
    if (!a || !b || a === b || a.dead || b.dead) return false;
    // P6：休眠塔不参与连线（没在输出，不该白拿/白给加成）；唤醒后由 wake 流程重建
    if (a.dormant || b.dormant) return false;
    if (a.cfg.school !== b.cfg.school) return false;
    if (a.pos.distanceTo(b.pos) > CFG.linkRange) return false;
    var limit = CFG.linkAngle * Math.PI / 180;
    return angleDiff(yawOf(a), yawOf(b)) <= limit;
  }

  function clearBeams() {
    for (var i = 0; i < beams.length; i++) {
      if (beams[i].line) {
        sceneRef.remove(beams[i].line);
        beams[i].line.geometry.dispose();
        beams[i].line.material.dispose();
      }
    }
    beams.length = 0;
  }

  function beamRadius(linkBonus, CFG) {
    // P6：光束粗细 = 加成强度。linkBonus 0 → r0(0.05)，到 bonusRef(0.5) → r1(0.09)
    var B = (CFG && CFG.towerVis && CFG.towerVis.beam) || { r0: 0.05, r1: 0.09, bonusRef: 0.5 };
    var k = Math.max(0, Math.min(1, (linkBonus || 0) / B.bonusRef));
    return B.r0 + (B.r1 - B.r0) * k;
  }

  function makeBeam(a, b, color, CFG) {
    // 加厚发光柱：细圆柱代替 1px 线，暗场景也能看见；半径随连线加成变粗（P6）
    var from = a.pos.clone(); from.y += 1.35;
    var to = b.pos.clone(); to.y += 1.35;
    var dir = new Tref.Vector3().subVectors(to, from);
    var len = dir.length();
    var r = beamRadius(a.linkBonus, CFG);
    var geo = new Tref.CylinderGeometry(r, r, len, 8, 1, true);
    var mat = new Tref.MeshBasicMaterial({
      color: color, transparent: true, opacity: 0.75,
      blending: Tref.AdditiveBlending, depthWrite: false, side: Tref.DoubleSide
    });
    var mesh = new Tref.Mesh(geo, mat);
    mesh.position.copy(from).addScaledVector(dir, 0.5);
    mesh.quaternion.setFromUnitVectors(new Tref.Vector3(0, 1, 0), dir.clone().normalize());
    sceneRef.add(mesh);
    return mesh;
  }

  var SCHOOL_COLOR = { arcane: 0x9d7bff, mechanical: 0x6ad7ff, melee: 0xffd166 };

  /** 重算所有连线并重建光束 */
  function rebuild(towers, scene, T, CFG, S) {
    sceneRef = scene; Tref = T;
    clearBeams();

    // 清空加成
    for (var i = 0; i < towers.length; i++) {
      towers[i].links = [];
      towers[i].linkBonus = 0;
    }

    var crossPairs = 0;
    for (var a = 0; a < towers.length; a++) {
      for (var b = a + 1; b < towers.length; b++) {
        var ta = towers[a], tb = towers[b];
        if (!canLink(ta, tb, CFG)) continue;

        var cross = ta.owner !== tb.owner;
        var bonus = CFG.linkBonus + (cross ? CFG.linkCrossBonus : 0);

        ta.links.push(tb); tb.links.push(ta);
        ta.linkBonus += bonus; tb.linkBonus += bonus;
        if (cross) crossPairs++;

        var color = SCHOOL_COLOR[ta.cfg.school] || 0xffffff;
        beams.push({ line: makeBeam(ta, tb, color, CFG), a: ta, b: tb });
      }
    }

    return { pairCount: beams.length, crossPairs: crossPairs };
  }

  /** 放塔后调用：重算 + 若有新连线则提示 */
  function onChanged(towers, scene, T, CFG, S, justPlaced) {
    var before = beams.length;
    var res = rebuild(towers, scene, T, CFG, S);
    if (justPlaced && res.pairCount > before) {
      if (typeof S.onLinkSuccess === 'function') S.onLinkSuccess(res, justPlaced);
    }
    return res;
  }

  function stats() {
    return beams.map(function (b) {
      return {
        a: b.a.type, b: b.b.type,
        sameOwner: b.a.owner === b.b.owner,
        dist: +b.a.pos.distanceTo(b.b.pos).toFixed(2),
        // P6：光束半径 / 端点坐标（验收 towerVisual(i).beamW 按位置匹配）
        radius: +b.line.geometry.parameters.radiusTop.toFixed(3),
        ax: +b.a.pos.x.toFixed(2), az: +b.a.pos.z.toFixed(2),
        bx: +b.b.pos.x.toFixed(2), bz: +b.b.pos.z.toFixed(2)
      };
    });
  }

  return { rebuild: rebuild, onChanged: onChanged, canLink: canLink, stats: stats };
})();
