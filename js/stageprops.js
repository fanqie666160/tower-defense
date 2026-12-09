/* ============================================================
 * stageprops.js · P15 关卡专属场景装饰
 * 干什么：给线性关卡单独搭"不只是换个色调"的外景。
 *   第 1 关沿用 castle.js 的中世纪古堡；
 *   第 2 关「焦土空港」把古堡藏起来，改搭废土机场：
 *     烟尘天幕 / 断裂矮墙 / 探照灯塔 / 集装箱 / 弹坑 / 坠机残骸。
 * 纪律：纯视觉，不加碰撞、不改怪路、不动玩法；
 *   全部程序化几何，零外部资源，draw call 控制在 40 以内。
 * 接口：window.StageProps = { build(scene, kind), clear(), has() }
 * ============================================================ */
(function () {
  'use strict';
  const T = window.THREE;
  let group = null;

  function clear() {
    if (!group) return;
    group.traverse(function (o) {
      if (o.geometry) o.geometry.dispose();
      if (o.material) { if (o.material.map) o.material.map.dispose(); o.material.dispose(); }
    });
    if (group.parent) group.parent.remove(group);
    group = null;
  }
  function has() { return !!group; }

  function std(color, opt) {
    return new T.MeshStandardMaterial(Object.assign({ color: color, roughness: 0.92, metalness: 0.08 }, opt || {}));
  }
  function box(g, w, h, d, color, x, y, z, ry, rx, opt) {
    const m = new T.Mesh(new T.BoxGeometry(w, h, d), std(color, opt));
    m.position.set(x, y, z);
    if (ry) m.rotation.y = ry;
    if (rx) m.rotation.x = rx;
    g.add(m);
    return m;
  }
  function cyl(g, rt, rb, h, color, x, y, z, seg, opt) {
    const m = new T.Mesh(new T.CylinderGeometry(rt, rb, h, seg || 10), std(color, opt));
    m.position.set(x, y, z);
    g.add(m);
    return m;
  }

  // ---------- 烟尘天幕：把星空/月亮盖掉，改成暗红烟云 ----------
  function buildSkyDome(g) {
    const geo = new T.SphereGeometry(150, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.52);
    const m = new T.Mesh(geo, new T.MeshBasicMaterial({
      color: 0x3a1508, side: T.BackSide, fog: false, transparent: true, opacity: 0.94, depthWrite: false
    }));
    m.position.y = -6;
    m.renderOrder = -10;
    g.add(m);
    // 底部偏亮的一条地平线光带，避免天地交界处一刀切
    const ring = new T.Mesh(
      new T.CylinderGeometry(148, 148, 26, 32, 1, true),
      new T.MeshBasicMaterial({ color: 0xb2571f, side: T.BackSide, fog: false, transparent: true, opacity: 0.35, depthWrite: false })
    );
    ring.position.y = 4;
    g.add(ring);
  }

  // ---------- 外圈断墙：比古堡矮一半，留两处大缺口 ----------
  function buildBrokenWall(g, R) {
    const SEG = 14;
    const gap = [2, 3, 9, 10];        // 这几段不放墙 = 两处缺口
    for (let i = 0; i < SEG; i++) {
      if (gap.indexOf(i) >= 0) continue;
      const a = (i / SEG) * Math.PI * 2;
      const w = (Math.PI * 2 / SEG) * R * 0.92;
      const h = 2.6 + (i % 3) * 0.5;
      const m = box(g, w, h, 0.85, 0x4a3a2c, Math.cos(a) * R, h / 2, Math.sin(a) * R, -a + Math.PI / 2);
      // 墙顶缺口/豁牙
      if (i % 2 === 0) box(g, w * 0.32, 0.5, 0.95, 0x3a2c20, Math.cos(a) * R, h + 0.25, Math.sin(a) * R, -a + Math.PI / 2);
      m.castShadow = false;
    }
  }

  // ---------- 探照灯塔：4 座，塔顶一盏橙灯 ----------
  function buildLightTowers(g, R) {
    const spots = [[-1, -1], [1, -1], [-1, 1], [1, 1]];
    for (const s of spots) {
      const x = s[0] * (R - 3.5), z = s[1] * (R - 3.5);
      cyl(g, 0.35, 0.55, 9, 0x3b3730, x, 4.5, z, 8);
      box(g, 2.4, 0.28, 0.28, 0x2e2a24, x, 9, z, 0.7);
      const lamp = new T.Mesh(new T.SphereGeometry(0.42, 10, 8),
        new T.MeshBasicMaterial({ color: 0xffb347, fog: false }));
      lamp.position.set(x, 9.15, z);
      g.add(lamp);
      const glow = new T.Mesh(new T.SphereGeometry(1.5, 10, 8),
        new T.MeshBasicMaterial({ color: 0xff9a3c, transparent: true, opacity: 0.18, fog: false, depthWrite: false }));
      glow.position.set(x, 9.15, z);
      g.add(glow);
    }
  }

  // ---------- 集装箱：锈红 / 军绿 / 铁灰，错落摆在场边 ----------
  function buildContainers(g, R) {
    const list = [
      { x: -R + 7, z: -R + 9, ry: 0.4, c: 0x6d3a24, h: 2.4 },
      { x: -R + 8.5, z: -R + 12.5, ry: 0.4, c: 0x3f4a34, h: 2.4 },
      { x: R - 7, z: -R + 10, ry: -0.7, c: 0x39424a, h: 2.6 },
      { x: R - 9, z: 11, ry: 1.1, c: 0x5a3220, h: 2.2 },
      { x: -11, z: R - 8, ry: 1.55, c: 0x40473b, h: 2.4 }
    ];
    for (const it of list) {
      box(g, 6.2, it.h, 2.5, it.c, it.x, it.h / 2, it.z, it.ry);
      // 瓦楞：顶上两条浅槽
      box(g, 6.0, 0.12, 2.3, 0x000000, it.x, it.h + 0.02, it.z, it.ry, 0, { transparent: true, opacity: 0.18 });
    }
  }

  // ---------- 弹坑：暗坑 + 焦边环 ----------
  function buildCraters(g) {
    const list = [[16, -13, 4.2], [-18, 6, 3.4], [8, 19, 2.8]];
    for (const c of list) {
      const pit = new T.Mesh(new T.CircleGeometry(c[2], 20),
        new T.MeshBasicMaterial({ color: 0x140d07, transparent: true, opacity: 0.85, depthWrite: false }));
      pit.rotation.x = -Math.PI / 2;
      pit.position.set(c[0], 0.03, c[1]);
      g.add(pit);
      const rim = new T.Mesh(new T.RingGeometry(c[2], c[2] * 1.35, 20),
        new T.MeshBasicMaterial({ color: 0x3b2413, transparent: true, opacity: 0.55, depthWrite: false }));
      rim.rotation.x = -Math.PI / 2;
      rim.position.set(c[0], 0.025, c[1]);
      g.add(rim);
    }
  }

  // ---------- 坠机残骸：三块斜插的装甲板 + 一根断翼 ----------
  function buildWreck(g) {
    // 残骸只在场边：半径 24 外、板子放低，绝不能横在玩家视线上
    const base = [[24, 9, 0.9], [-25, -12, -0.4], [5, -25, 2.1]];
    for (const b of base) {
      box(g, 2.2, 0.2, 6.5, 0x4a4740, b[0], 0.85, b[1], b[2], 0.5);
      box(g, 0.8, 0.14, 3.0, 0x5c5346, b[0] + 1.0, 1.5, b[1] + 1.6, b[2] + 0.5, 0.22);
    }
    // 插在场边的断翼
    box(g, 0.3, 5.0, 1.4, 0x55503f, -22, 2.2, 16, 0.9, 0.2);
  }

  // ---------- 场外远山剪影：一排低矮暗色体块，压住地平线 ----------
  function buildDistantBlocks(g, R) {
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2 + 0.3;
      const d = R + 16 + (i % 3) * 7;
      const h = 4 + (i % 4) * 3.5;
      box(g, 10 + (i % 3) * 5, h, 8, 0x241812, Math.cos(a) * d, h / 2 - 1, Math.sin(a) * d, -a);
    }
  }

  // ============ 第 3 关：地心熔炉 ============
  // 穹顶岩层压顶 + 锯齿岩壁 + 辐射状熔岩裂缝 + 熔岩池 + 断裂石柱 + 矿车铁轨
  function lavaGlow(g, geo, color, x, y, z, ry, opacity) {
    const m = new T.Mesh(geo, new T.MeshBasicMaterial({
      color: color, transparent: true, opacity: opacity == null ? 0.85 : opacity,
      blending: T.AdditiveBlending, depthWrite: false, fog: false, side: T.DoubleSide
    }));
    m.position.set(x, y, z);
    if (ry) m.rotation.y = ry;
    g.add(m);
    return m;
  }

  // 穹顶：半圆黑岩内壁 + 顶部裂缝透出的橙光
  function buildCavityDome(g) {
    const dome = new T.Mesh(
      new T.SphereGeometry(120, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.46),
      new T.MeshBasicMaterial({ color: 0x1f110a, side: T.BackSide, fog: false })
    );
    dome.position.y = -8;
    g.add(dome);
    // 顶部裂缝天光：两层加色圆盘（外层暗、内层亮）
    const sky1 = new T.Mesh(new T.CircleGeometry(26, 24),
      new T.MeshBasicMaterial({ color: 0x8a2a08, side: T.DoubleSide, fog: false }));
    sky1.rotation.x = Math.PI / 2;
    sky1.position.y = 44;
    g.add(sky1);
    const sky2 = new T.Mesh(new T.CircleGeometry(14, 20),
      new T.MeshBasicMaterial({ color: 0xe06a18, side: T.DoubleSide, fog: false, transparent: true, opacity: 0.9 }));
    sky2.rotation.x = Math.PI / 2;
    sky2.position.y = 43.6;
    g.add(sky2);
  }

  // 外圈锯齿岩壁：高低错落，无缺口（地底没有逃生的地方）
  function buildJaggedCliffs(g, R) {
    const N = 16;
    for (let i = 0; i < N; i++) {
      const a = (i / N) * Math.PI * 2;
      const h = 7 + (i % 4) * 3.2;
      const w = 3.4 + (i % 3) * 1.4;
      const d = R + 2.5;
      box(g, w, h, 3.4, 0x33241b, Math.cos(a) * d, h / 2 - 1, Math.sin(a) * d, -a);
      // 顶端尖岩
      const tip = new T.Mesh(new T.ConeGeometry(w * 0.42, 2.6 + (i % 3), 5), std(0x3d2b20));
      tip.position.set(Math.cos(a) * d, h + 0.4, Math.sin(a) * d);
      tip.rotation.y = -a;
      g.add(tip);
    }
  }

  // 岩壁上的熔岩瀑布（3 道）
  function buildLavaFalls(g, R) {
    const angles = [0.5, 2.5, 4.4];
    for (const a of angles) {
      const x = Math.cos(a) * (R + 1.6), z = Math.sin(a) * (R + 1.6);
      const fall = lavaGlow(g, new T.PlaneGeometry(1.6, 9), 0xff6a1e, x, 4.2, z, -a + Math.PI / 2, 0.75);
      fall.renderOrder = 2;
      // 底部落地的一摊光
      const pool = lavaGlow(g, new T.CircleGeometry(2.6, 16), 0xff5a12, Math.cos(a) * (R - 1.6), 0.05, Math.sin(a) * (R - 1.6), 0, 0.6);
      pool.rotation.x = -Math.PI / 2;
    }
  }

  // 地面辐射状裂缝：8 条从核心外 9 米向外，外圈暗红 + 内芯亮橙（免得看着像铺了块橙色地毯）
  function buildLavaCracks(g) {
    const START = 9, LEN = 19;
    for (let i = 0; i < 8; i++) {
      const a = i * Math.PI / 4 + Math.PI / 8;
      const d = START + LEN / 2;
      const wide = new T.PlaneGeometry(1.25, LEN);
      wide.rotateX(-Math.PI / 2);
      lavaGlow(g, wide, 0xc4360a, Math.cos(a) * d, 0.035, Math.sin(a) * d, -a + Math.PI / 2, 0.55);
      const core = new T.PlaneGeometry(0.42, LEN * 0.94);
      core.rotateX(-Math.PI / 2);
      lavaGlow(g, core, 0xff8a2a, Math.cos(a) * (d - 0.4), 0.042, Math.sin(a) * (d - 0.4), -a + Math.PI / 2, 0.95);
    }
  }

  // 熔岩池：两处发光的岩浆坑
  function buildLavaPools(g) {
    const list = [[-16, 13, 3.4], [17, -12, 2.8]];
    for (const p of list) {
      const pit = new T.Mesh(new T.CircleGeometry(p[2], 18), new T.MeshBasicMaterial({ color: 0x2a0c04, fog: false }));
      pit.rotation.x = -Math.PI / 2;
      pit.position.set(p[0], 0.03, p[1]);
      g.add(pit);
      const lava = lavaGlow(g, new T.CircleGeometry(p[2] * 0.8, 18), 0xff6a18, p[0], 0.045, p[1], 0, 0.95);
      lava.rotation.x = -Math.PI / 2;
      const rim = lavaGlow(g, new T.RingGeometry(p[2] * 0.82, p[2] * 1.15, 18), 0xc43a0a, p[0], 0.05, p[1], 0, 0.45);
      rim.rotation.x = -Math.PI / 2;
    }
  }

  // 断裂石柱 + 火盆
  function buildPillarsAndBraziers(g, R) {
    const pillars = [[-20, -18, 7.5], [21, 17, 6.2], [-22, 16, 5.4], [18, -21, 8.0]];
    for (const p of pillars) {
      cyl(g, 1.15, 1.45, p[2], 0x34261d, p[0], p[2] / 2, p[1], 7);
      box(g, 2.6, 0.35, 2.6, 0x3b2b20, p[0], p[2] + 0.1, p[1], 0.3);
    }
    // 四角火盆
    const spots = [[-1, -1], [1, -1], [-1, 1], [1, 1]];
    for (const s of spots) {
      const x = s[0] * (R - 5), z = s[1] * (R - 5);
      cyl(g, 1.0, 1.5, 1.1, 0x3a2a20, x, 0.55, z, 8);
      const fire = new T.Mesh(new T.SphereGeometry(0.75, 10, 8),
        new T.MeshBasicMaterial({ color: 0xff8a2a, fog: false }));
      fire.position.set(x, 1.5, z);
      g.add(fire);
      lavaGlow(g, new T.SphereGeometry(2.2, 10, 8), 0xff6a18, x, 1.6, z, 0, 0.16);
    }
  }

  // 矿车 + 铁轨：锈迹工业感，贴边不挡路
  function buildMinecartRail(g) {
    // 两条铁轨（沿 x 轴，放在 z=+24 一侧）
    for (const dz of [-0.55, 0.55]) {
      box(g, 26, 0.12, 0.16, 0x3a3028, 2, 0.08, 24 + dz, 0);
    }
    for (let i = -6; i <= 6; i++) {
      box(g, 0.22, 0.1, 1.4, 0x2e241c, 2 + i * 2, 0.07, 24, 0);
    }
    // 三辆矿车
    for (const c of [[-8, 24, 0.2], [3, 24, -0.15], [14, 24, 0.1]]) {
      box(g, 2.0, 1.1, 1.4, 0x3d3129, c[0], 0.7, c[1], c[2]);
      box(g, 1.7, 0.5, 1.1, 0x1a1410, c[0], 1.35, c[1], c[2]);   // 车里的矿石黑影
    }
  }

  function buildLava(scene) {
    const R = (window.CFG && window.CFG.mapRadius) || 30;
    group = new T.Group();
    group.name = 'StageProps_Lava';
    buildCavityDome(group);
    buildJaggedCliffs(group, R);
    buildLavaFalls(group, R);
    buildLavaCracks(group);
    buildLavaPools(group);
    buildPillarsAndBraziers(group, R);
    buildMinecartRail(group);
    // 核心补光：熔岩反射的暖光，不加这个整场太黑、怪看不清（PointLight 单位是坎德拉）
    const lamp = new T.PointLight(0xff7a30, 1800, 65, 2);
    lamp.position.set(0, 6, 0);
    group.add(lamp);
    scene.add(group);
    return group;
  }

  function buildAirport(scene) {
    const R = (window.CFG && window.CFG.mapRadius) || 30;
    group = new T.Group();
    group.name = 'StageProps_Airport';
    buildSkyDome(group);
    buildDistantBlocks(group, R);
    buildBrokenWall(group, R + 1.5);
    buildLightTowers(group, R + 1);
    buildContainers(group, R);
    buildCraters(group);
    buildWreck(group);
    scene.add(group);
    return group;
  }

  const KINDS = { airport: buildAirport, lava: buildLava };

  function build(scene, kind) {
    clear();
    const fn = KINDS[kind];
    if (!fn) return null;
    return fn(scene);
  }

  window.StageProps = { build: build, clear: clear, has: has };
})();