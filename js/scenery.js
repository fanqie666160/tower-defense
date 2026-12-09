/* 双人肉鸽塔防 P0 — 场景氛围增强模块 V2「满月营地」
   V2 目标：夜景做亮做美 —— 满月 + 星河 + 篝火营地感，整体亮度比 V1 高一档。
   仍为独立模块：只负责视觉，不碰玩法数值与状态逻辑。
   window.Scenery 暴露 init(scene, camera, CFG) / update(dt, now, state) / setQuality(q) / mood()。
   回滚方式：删掉本文件 + 移除 index.html 的 script 标签 + 还原 main.js 三处接入即可。 */
(function () {
  'use strict';
  const T = window.THREE;
  let scene = null, camera = null, CFG = null, quality = 'high';
  let skyGroup, sky, starsA, starsB, milky, nebulas = [], moon, moonHalo;
  let ground, guide, shadow, coreRing, warnRing, pools, dust;
  let mountains, props, glowProps, wallDeco, beam, runeRing, horizon;   // horizon：地平线光晕（打磨）
  let torchFlames = [], torchLights = [];
  let dustData = null, dustSpeed = null, shadowDummy = null;
  const SHADOW_MAX = 180;
  const DUST_COUNT = 240;

  // 氛围状态机：night 常态 / danger Boss 波。fog+背景色+警戒环颜色平滑过渡
  const MOODS = {
    night:  { fog: 0x1a2c4a, density: 0.0095, warn: 0x4aa8d8, warnOp: 0.2 },
    danger: { fog: 0x2a1a2e, density: 0.012, warn: 0xd85a6a, warnOp: 0.3 }
  };
  let moodName = 'night';
  const fogCur = new T.Color(0x1a2c4a), warnCur = new T.Color(0x4aa8d8);
  let densCur = 0.012, warnOpCur = 0.2;
  // P15：关卡主题覆盖 —— 第 2 关起每关一套雾色/地面染色，null = 用氛围机原色
  let theme = null;
  function setTheme(th) {
    theme = th || null;
    if (ground) {
      if (theme && theme.tint != null) ground.material.color.setHex(theme.tint);
      else ground.material.color.setHex(0xffffff);
    }
    // 核心光柱/光环跟着场景走：第 2 关暖橙，回第 1 关复位青绿
    const core = (theme && theme.core != null) ? theme.core : 0x6ff0d0;
    if (beam) beam.material.color.setHex(core);
    if (coreRing) coreRing.material.color.setHex(core);
    if (runeRing) runeRing.material.color.setHex(theme && theme.core != null ? 0xffb466 : 0x8af0dc);
  }

  // P15：关卡换景时整组装饰显隐 —— 第 2 关走废土机场，古堡松树/草石/星空要让位
  // B 路线：hdriSky=true 时天空交给 HDRI 全景（js/pbr.js），程序化天穹组继续隐藏
  let hdriSky = false;
  function setDecorVisible(v) {
    const list = [mountains, props, glowProps, wallDeco];
    for (let i = 0; i < list.length; i++) if (list[i]) list[i].visible = !!v;
    decorVisible = !!v;
    if (skyGroup) skyGroup.visible = decorVisible && !hdriSky;
    syncLights();
  }
  function setHdriSky(v) {
    hdriSky = !!v;
    if (skyGroup) skyGroup.visible = decorVisible && !hdriSky;
  }

  // ---------- 通用：程序化贴图（零外部依赖，离线可用） ----------
  function radialTexture(inner, outer) {
    const cv = document.createElement('canvas'); cv.width = cv.height = 128;
    const ctx = cv.getContext('2d');
    const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, inner); g.addColorStop(1, outer);
    ctx.fillStyle = g; ctx.fillRect(0, 0, 128, 128);
    const tex = new T.CanvasTexture(cv);
    if ('colorSpace' in tex) tex.colorSpace = T.SRGBColorSpace;
    return tex;
  }

  // 满月夜地面：月光石板 + 杂色 + 淡网格（比 V1 亮一档）
  function groundTexture() {
    // 打磨：256→512，加石缝暗线/亮边与磨损亮斑，近景不再是糊在一起的噪点
    const TILE = 512;
    const cv = document.createElement('canvas'); cv.width = cv.height = TILE;
    const ctx = cv.getContext('2d');
    ctx.fillStyle = '#2a3444'; ctx.fillRect(0, 0, TILE, TILE);
    for (let i = 0; i < 9600; i++) {
      const x = Math.random() * TILE, y = Math.random() * TILE;
      const v = 34 + Math.random() * 34;
      ctx.fillStyle = 'rgba(' + v + ',' + (v + 10) + ',' + (v + 16) + ',0.5)';
      ctx.fillRect(x, y, 1, 1);
    }
    // 石缝：每 64px 一道暗线 + 紧贴的细亮边，做出铺装的厚度感
    for (let i = 0; i <= TILE; i += 128) {
      ctx.fillStyle = 'rgba(12,18,28,0.30)';
      ctx.fillRect(i, 0, 2, TILE); ctx.fillRect(0, i, TILE, 2);
      ctx.fillStyle = 'rgba(150,165,185,0.06)';
      ctx.fillRect(i + 2, 0, 1, TILE); ctx.fillRect(0, i + 2, TILE, 1);
    }
    // 月光斑驳：随机浅色石板
    for (let i = 0; i < 60; i++) {
      const x = Math.random() * TILE, y = Math.random() * TILE;
      const s = 14 + Math.random() * 34;
      ctx.fillStyle = 'rgba(120,150,200,' + (0.04 + Math.random() * 0.06) + ')';
      ctx.beginPath(); ctx.ellipse(x, y, s, s * 0.7, Math.random() * 3, 0, 7); ctx.fill();
    }
    // 磨损亮斑：被踩亮的石面，给地面一点不规则的亮部
    for (let i = 0; i < 14; i++) {
      const x = Math.random() * TILE, y = Math.random() * TILE;
      const s = 8 + Math.random() * 18;
      ctx.fillStyle = 'rgba(185,200,220,' + (0.03 + Math.random() * 0.04) + ')';
      ctx.beginPath(); ctx.ellipse(x, y, s, s * 0.6, Math.random() * 3, 0, 7); ctx.fill();
    }
    const tex = new T.CanvasTexture(cv);
    tex.wrapS = tex.wrapT = T.RepeatWrapping;
    tex.repeat.set(9, 9);
    if ('colorSpace' in tex) tex.colorSpace = T.SRGBColorSpace;
    return tex;
  }

  function tag(obj, layer) { obj.userData.scenery = layer; return obj; }

  // 顶点色合并工具：把 {geo, color, matrix} 列表合成 1 个网格
  function mergeColored(items, mat) {
    const geos = [];
    for (const it of items) {
      const g = it.geo.index ? it.geo.toNonIndexed() : it.geo;   // 统一非索引，否则 merge 失败
      if (it.matrix) g.applyMatrix4(it.matrix);
      const c = new T.Color(it.color);
      const n = g.attributes.position.count;
      const arr = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) { arr[i * 3] = c.r; arr[i * 3 + 1] = c.g; arr[i * 3 + 2] = c.b; }
      g.setAttribute('color', new T.BufferAttribute(arr, 3));
      for (const k of Object.keys(g.attributes)) {
        if (k !== 'position' && k !== 'normal' && k !== 'uv' && k !== 'color') g.deleteAttribute(k);
      }
      geos.push(g);
    }
    const mesh = new T.Mesh(T.mergeGeometries(geos, false), mat ||
      new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, metalness: 0.05 }));
    return mesh;
  }
  function mat4(x, y, z, ry, s, rx, rz) {
    const m = new T.Matrix4();
    const q = new T.Quaternion().setFromEuler(new T.Euler(rx || 0, ry || 0, rz || 0));
    m.compose(new T.Vector3(x, y, z), q, new T.Vector3(s || 1, s || 1, s || 1));
    return m;
  }

  // ---------- L1-V2 天穹组：渐变穹顶 + 双层星星 + 星河 + 星云 + 满月 ----------
  function buildSky() {
    skyGroup = new T.Group();
    const R = 220;
    const geo = new T.SphereGeometry(R, 32, 16);
    const pos = geo.attributes.position;
    const col = new Float32Array(pos.count * 3);
    const top = new T.Color(0x0d1a32);
    const hor = new T.Color(0x3a547c);
    const bot = new T.Color(0x141e34);
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i) / R;
      const c = y >= 0
        ? hor.clone().lerp(top, Math.min(1, y * 1.5))
        : hor.clone().lerp(bot, Math.min(1, -y * 1.3));
      col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
    }
    geo.setAttribute('color', new T.BufferAttribute(col, 3));
    sky = new T.Mesh(geo, new T.MeshBasicMaterial({
      vertexColors: true, side: T.BackSide, fog: false, depthWrite: false
    }));
    sky.renderOrder = -1000;
    skyGroup.add(sky);

    // 星星：上层亮星（大颗）+ 下层暗星（密），全部固定像素大小
    const starPalette = [0xdfe8ff, 0xaac4ff, 0xffe0b0, 0xffffff];
    function makeStars(count, size, opacity, band) {
      const arr = new Float32Array(count * 3);
      const cols = new Float32Array(count * 3);
      for (let i = 0; i < count; i++) {
        let dir;
        if (band) {
          // 星河：沿一条倾斜大圆带聚集
          const t = Math.random() * Math.PI * 2;
          const spread = (Math.random() + Math.random() - 1) * 0.22;
          dir = new T.Vector3(Math.cos(t), spread, Math.sin(t)).normalize();
          dir.applyAxisAngle(new T.Vector3(1, 0, 0), 0.95);
        } else {
          // 普通星：上半球均匀
          const u = Math.random(), v = Math.random();
          const th = u * Math.PI * 2, ph = Math.acos(Math.max(0.03, 1 - v * 0.96));
          dir = new T.Vector3(Math.sin(ph) * Math.cos(th), Math.cos(ph), Math.sin(ph) * Math.sin(th));
        }
        arr[i * 3] = dir.x * R * 0.94; arr[i * 3 + 1] = dir.y * R * 0.94; arr[i * 3 + 2] = dir.z * R * 0.94;
        const c = new T.Color(starPalette[(Math.random() * starPalette.length) | 0]);
        cols[i * 3] = c.r; cols[i * 3 + 1] = c.g; cols[i * 3 + 2] = c.b;
      }
      const g = new T.BufferGeometry();
      g.setAttribute('position', new T.BufferAttribute(arr, 3));
      g.setAttribute('color', new T.BufferAttribute(cols, 3));
      const p = new T.Points(g, new T.PointsMaterial({
        size, sizeAttenuation: false, vertexColors: true, transparent: true,
        opacity, depthWrite: false, fog: false
      }));
      p.renderOrder = -999;
      skyGroup.add(p);
      return p;
    }
    starsA = makeStars(150, 2.4, 0.95, false);   // 亮星
    starsB = makeStars(380, 1.3, 0.55, false);   // 暗星
    milky = makeStars(520, 1.5, 0.5, true);      // 星河带

    // 星云：星河带上的三团柔光
    const nebCols = ['rgba(150,120,220,0.32)', 'rgba(90,150,220,0.28)', 'rgba(200,130,180,0.22)'];
    const bandAxis = new T.Vector3(1, 0, 0);
    for (let i = 0; i < 3; i++) {
      const t = i / 3 * Math.PI * 2 + 0.7;
      const dir = new T.Vector3(Math.cos(t), (i - 1) * 0.16, Math.sin(t)).normalize()
        .applyAxisAngle(bandAxis, 0.95);
      const m = new T.Mesh(new T.PlaneGeometry(52, 52), new T.MeshBasicMaterial({
        map: radialTexture(nebCols[i], 'rgba(0,0,0,0)'), transparent: true,
        blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide, fog: false
      }));
      m.position.copy(dir).multiplyScalar(R * 0.9);
      m.lookAt(0, 0, 0);
      m.renderOrder = -998;
      skyGroup.add(m); nebulas.push(m);
    }

    // 满月 + 光晕（方向与 main.js 月光平行光一致）
    const moonDir = new T.Vector3(0.55, 0.62, -0.56).normalize();
    moon = new T.Mesh(new T.CircleGeometry(9, 32), new T.MeshBasicMaterial({
      color: 0xf2f5ff, fog: false, depthWrite: false
    }));
    moon.position.copy(moonDir).multiplyScalar(R * 0.93);
    moon.lookAt(0, 0, 0);
    moon.renderOrder = -997;
    skyGroup.add(moon);
    moonHalo = new T.Mesh(new T.PlaneGeometry(64, 64), new T.MeshBasicMaterial({
      map: radialTexture('rgba(214,226,255,0.8)', 'rgba(170,195,255,0)'),
      transparent: true, blending: T.AdditiveBlending, depthWrite: false,
      side: T.DoubleSide, fog: false
    }));
    moonHalo.position.copy(moon.position);
    moonHalo.lookAt(0, 0, 0);
    moonHalo.renderOrder = -998;
    skyGroup.add(moonHalo);

    scene.add(skyGroup);
  }

  // ---------- L2-V2 地面质感 ----------
  function buildGround(R) {
    const geo = new T.CircleGeometry(R, 64);
    geo.rotateX(-Math.PI / 2);
    ground = new T.Mesh(geo, new T.MeshStandardMaterial({
      map: groundTexture(), roughness: 0.9, metalness: 0.05
    }));
    ground.position.y = 0.01;
    tag(ground, 'ground');
    scene.add(ground);
  }

  // 不挡路不挡核心的散布点检测
  function okSpot(x, z, R) {
    const r = Math.sqrt(x * x + z * z);
    if (r < 6.2 || r > R - 3.6) return false;             // 核心平台内 / 城墙边不放
    for (let i = 0; i < 4; i++) {                          // 四条路 ±3m 不放
      const a = i / 4 * Math.PI * 2;
      const d = Math.abs(Math.cos(a) * z - Math.sin(a) * x) * -1 +
        Math.abs(Math.sin(a) * x + Math.cos(a) * z);
      if (Math.abs(Math.sin(a) * x + Math.cos(a) * z) < 3.4 &&
        Math.cos(a) * x + Math.sin(a) * z > 2) return false;
    }
    return true;
  }

  // ---------- L2-V2 地表点缀：碎石 + 草丛 + 发光萤石（各 1 draw call） ----------
  // V3：簇状自然分布——石头成堆、草成片，告别均匀随机撒点的"噪点感"
  function buildProps(R) {
    const gauss = () => (Math.random() + Math.random() + Math.random() - 1.5);  // 近高斯，σ≈0.5
    const rocks = [], grass = [], glows = [];
    const rand2 = () => ({ a: Math.random() * Math.PI * 2, r: 6.5 + Math.random() * (R - 12) });
    const center = () => {                                       // 合法簇中心
      for (let t = 0; t < 40; t++) {
        const { a, r } = rand2();
        const x = Math.cos(a) * r, z = Math.sin(a) * r;
        if (okSpot(x, z, R)) return { x, z };
      }
      return null;
    };

    // 石堆：30 簇 × 每簇 2~4 块，扁圆低多边形，贴地配色
    for (let c = 0; c < 30; c++) {
      const ctr = center(); if (!ctr) continue;
      const n = 2 + (Math.random() * 3 | 0);
      for (let i = 0; i < n; i++) {
        const x = ctr.x + gauss() * 2.2, z = ctr.z + gauss() * 2.2;
        if (!okSpot(x, z, R)) continue;
        const s = 0.18 + Math.random() * 0.42;
        const g = new T.IcosahedronGeometry(s, 0);
        g.scale(1, 0.5 + Math.random() * 0.2, 1);                // 压扁：风化石感
        // 打磨：碎石从偏蓝的 0x3a4a66/0x34425c/0x2e3c56 改成暖灰石材，别再在灰白石板地上跳成一片蓝点
        const col = [0x4c5158, 0x565b62, 0x424750][(Math.random() * 3) | 0];
        rocks.push({ geo: g, color: col,
          matrix: mat4(x, s * 0.28, z, Math.random() * 3, 1, (Math.random() - 0.5) * 0.3, (Math.random() - 0.5) * 0.3) });
      }
    }

    // 草片：34 片 × 每片 3~6 簇，矮而暗，月光下的冷绿
    for (let c = 0; c < 34; c++) {
      const ctr = center(); if (!ctr) continue;
      const n = 3 + (Math.random() * 4 | 0);
      for (let i = 0; i < n; i++) {
        const x = ctr.x + gauss() * 1.6, z = ctr.z + gauss() * 1.6;
        if (!okSpot(x, z, R)) continue;
        const h = 0.14 + Math.random() * 0.16;
        const g = new T.ConeGeometry(0.05 + Math.random() * 0.025, h, 4);
        // 打磨：草片提一档亮度+降饱和，夜景里不再是一撮黑点
        const col = [0x2b4a3f, 0x274438, 0x33564a][(Math.random() * 3) | 0];
        grass.push({ geo: g, color: col,
          matrix: mat4(x, h / 2, z, Math.random() * 3, 1, (Math.random() - 0.5) * 0.6, (Math.random() - 0.5) * 0.6) });
      }
    }

    props = mergeColored(rocks.concat(grass));
    tag(props, 'props');
    scene.add(props);

    // 萤石：跟着石堆走（石堆边缘发一点微光），2~3 颗一小撮
    for (let c = 0; c < 14; c++) {
      const ctr = center(); if (!ctr) continue;
      const n = 2 + (Math.random() * 2 | 0);
      for (let i = 0; i < n; i++) {
        const x = ctr.x + gauss() * 1.8, z = ctr.z + gauss() * 1.8;
        if (!okSpot(x, z, R)) continue;
        const s = 0.05 + Math.random() * 0.05;
        const g = new T.SphereGeometry(s, 6, 4);
        g.translate(x, s, z);
        glows.push(g);
      }
    }
    glowProps = new T.Mesh(T.mergeGeometries(glows, false),
      new T.MeshBasicMaterial({ color: 0x45e0d0, transparent: true, opacity: 0.75,
        blending: T.AdditiveBlending, depthWrite: false }));
    tag(glowProps, 'glowProps');
    scene.add(glowProps);
  }

  // ---------- L2-V2 远山剪影（两圈锥山，1 draw call） ----------
  function buildMountains(R) {
    const items = [];
    for (let i = 0; i < 26; i++) {
      const a = i / 26 * Math.PI * 2 + Math.random() * 0.15;
      const r = R + 42 + Math.random() * 34;
      const h = 20 + Math.random() * 18;
      // 打磨：远山 0x1c2b47 → 0x24344f，别在天上糊成一块黑
      items.push({ geo: new T.ConeGeometry(9 + Math.random() * 8, h, 5),
        color: 0x24344f, matrix: mat4(Math.cos(a) * r, h / 2 - 2, Math.sin(a) * r, Math.random() * 3) });
    }
    for (let i = 0; i < 18; i++) {
      const a = i / 18 * Math.PI * 2 + Math.random() * 0.2;
      const r = R + 16 + Math.random() * 20;
      const h = 9 + Math.random() * 11;
      // 打磨：近山 0x223454 → 0x2a3d5e，和地面新底色接上
      items.push({ geo: new T.ConeGeometry(6 + Math.random() * 5, h, 5),
        color: 0x2a3d5e, matrix: mat4(Math.cos(a) * r, h / 2 - 1.5, Math.sin(a) * r, Math.random() * 3) });
    }
    mountains = mergeColored(items);
    tag(mountains, 'mountains');
    scene.add(mountains);

    // 打磨：地平线光晕 —— 山脚与地面之间加一条环形渐变光带，把远景和地面分开，画面才有纵深
    const hcv = document.createElement('canvas'); hcv.width = 4; hcv.height = 128;
    const hctx = hcv.getContext('2d');
    const grd = hctx.createLinearGradient(0, 128, 0, 0);
    grd.addColorStop(0, 'rgba(150,185,235,0.40)');
    grd.addColorStop(0.45, 'rgba(120,155,215,0.13)');
    grd.addColorStop(1, 'rgba(100,130,200,0)');
    hctx.fillStyle = grd; hctx.fillRect(0, 0, 4, 128);
    const htex = new T.CanvasTexture(hcv);
    htex.wrapS = htex.wrapT = T.ClampToEdgeWrapping;
    horizon = new T.Mesh(
      new T.CylinderGeometry(R * 1.02, R * 1.02, 18, 48, 1, true),
      new T.MeshBasicMaterial({
        map: htex, transparent: true, blending: T.AdditiveBlending,
        depthWrite: false, side: T.DoubleSide, fog: false
      })
    );
    horizon.position.y = 8.5;
    tag(horizon, 'horizon');
    scene.add(horizon);
  }

  // ---------- L3 接地阴影（InstancedMesh，一次 draw call） ----------
  function buildShadow() {
    const geo = new T.PlaneGeometry(1, 1);
    geo.rotateX(-Math.PI / 2);
    const mat = new T.MeshBasicMaterial({
      map: radialTexture('rgba(0,0,0,0.5)', 'rgba(0,0,0,0)'),
      transparent: true, opacity: 0.8, depthWrite: false, fog: false
    });
    shadow = new T.InstancedMesh(geo, mat, SHADOW_MAX);
    shadow.instanceMatrix.setUsage(T.DynamicDrawUsage);
    shadow.frustumCulled = false;
    shadow.count = 0;
    tag(shadow, 'shadow');
    scene.add(shadow);
    shadowDummy = new T.Object3D();
  }

  function updateShadow(state) {
    let n = 0;
    const put = (p, k, y) => {
      if (n >= SHADOW_MAX) return;
      shadowDummy.position.set(p.x, y, p.z);
      shadowDummy.rotation.set(0, 0, 0);
      shadowDummy.scale.set(k, 1, k);
      shadowDummy.updateMatrix();
      shadow.setMatrixAt(n++, shadowDummy.matrix);
    };
    const es = state.enemies || [];
    for (let i = 0; i < es.length; i++) {
      const e = es[i];
      if (e.dead) continue;
      const k = (e.cfg && e.cfg.scale ? e.cfg.scale : 1) * 1.7;
      put(e.pos, e.cfg && e.cfg.flying ? k * 0.65 : k, 0.075);
    }
    const ts = state.towers || [];
    for (let i = 0; i < ts.length; i++) {
      const t = ts[i];
      if (t.dead) continue;
      put(t.pos, 1.7, 0.075);
    }
    shadow.count = n;
    if (n > 0) shadow.instanceMatrix.needsUpdate = true;
  }

  // ---------- L3 核心地面光环 / L5 边界警戒带 ----------
  function buildRings(R) {
    const ringMat = (color, opacity) => new T.MeshBasicMaterial({
      color: color, transparent: true, opacity: opacity,
      side: T.DoubleSide, blending: T.AdditiveBlending, depthWrite: false, fog: false
    });
    const rg = new T.RingGeometry(4.7, 5.5, 64);
    rg.rotateX(-Math.PI / 2);
    coreRing = new T.Mesh(rg, ringMat(0x6ff0d0, 0.35));
    coreRing.position.y = 0.08;
    tag(coreRing, 'coreRing');
    scene.add(coreRing);

    const wg = new T.RingGeometry(R - 3.7, R - 3.25, 96);
    wg.rotateX(-Math.PI / 2);
    warnRing = new T.Mesh(wg, ringMat(0x4aa8d8, 0.2));
    warnRing.position.y = 0.06;
    tag(warnRing, 'warnRing');
    scene.add(warnRing);
  }

  // ---------- L4 路灯光池 ----------
  function buildPools() {
    const geos = [];
    const base = new T.PlaneGeometry(5.0, 5.0);   // 打磨：光池 3.8→5.0，暖光溢出更满
    base.rotateX(-Math.PI / 2);
    for (let i = 0; i < 4; i++) {
      const a = i / 4 * Math.PI * 2;
      for (let k = 0; k < 5; k++) {
        const d = 8 + k * 8;
        const px = Math.cos(a) * d + Math.cos(a + Math.PI / 2) * 3.2;
        const pz = Math.sin(a) * d + Math.sin(a + Math.PI / 2) * 3.2;
        const g = base.clone();
        g.applyMatrix4(new T.Matrix4().makeTranslation(px, 0.045, pz));
        geos.push(g);
      }
    }
    pools = new T.Mesh(T.mergeGeometries(geos, false), new T.MeshBasicMaterial({
      map: radialTexture('rgba(255,205,120,0.70)', 'rgba(255,180,80,0)'),
      transparent: true, blending: T.AdditiveBlending, depthWrite: false,
      side: T.DoubleSide, fog: false
    }));
    tag(pools, 'pools');
    scene.add(pools);
  }

  // ---------- L7-V2 城墙装饰：旗帜 + 火把（静态件 1 draw call，火苗各自闪烁） ----------
  function buildWallDeco(R) {
    const wallR = R - 2.5;
    const items = [];
    const flamePos = [];
    for (let i = 0; i < 8; i++) {
      const a = i / 8 * Math.PI * 2;
      const cx = Math.cos(a) * wallR, cz = Math.sin(a) * wallR;
      const tx = -Math.sin(a), tz = Math.cos(a);
      if (i % 2 === 0) {
        // 旗帜：路门口立旗（杆 + 双色旗面）
        items.push({ geo: new T.CylinderGeometry(0.06, 0.08, 3.2, 6),
          color: 0x4a3a28, matrix: mat4(cx + tx * 1.6, 1.6, cz + tz * 1.6) });
        items.push({ geo: new T.BoxGeometry(0.06, 0.5, 0.9),
          color: 0x3fae9c, matrix: mat4(cx + tx * 1.6 + tx * 0.48, 2.7, cz + tz * 1.6 + tz * 0.48, a) });
        items.push({ geo: new T.BoxGeometry(0.06, 0.22, 0.9),
          color: 0xd8c890, matrix: mat4(cx + tx * 1.6 + tx * 0.48, 2.34, cz + tz * 1.6 + tz * 0.48, a) });
      } else {
        // 火把：斜托架 + 火盆沿；火苗与点光源运行时挂
        items.push({ geo: new T.BoxGeometry(0.12, 0.12, 0.7),
          color: 0x3a2c1e, matrix: mat4(cx + tx * 1.5, 2.1, cz + tz * 1.5, a) });
        items.push({ geo: new T.CylinderGeometry(0.16, 0.11, 0.3, 6),
          color: 0x5a4028, matrix: mat4(cx + tx * 1.8, 2.3, cz + tz * 1.8) });
        flamePos.push({ x: cx + tx * 1.8, y: 2.55, z: cz + tz * 1.8 });
      }
    }
    wallDeco = mergeColored(items);
    tag(wallDeco, 'wallDeco');
    scene.add(wallDeco);

    const flameTex = radialTexture('rgba(255,190,90,0.95)', 'rgba(255,110,40,0)');
    for (const p of flamePos) {
      const m = new T.Mesh(new T.PlaneGeometry(0.85, 1.0), new T.MeshBasicMaterial({
        map: flameTex.clone(), transparent: true, opacity: 0.85,
        blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide, fog: false
      }));
      m.position.set(p.x, p.y, p.z);
      m.userData.seed = Math.random() * 10;
      scene.add(m); torchFlames.push(m);
      const li = new T.PointLight(0xffa050, 16, 20, 2);
      li.position.set(p.x, p.y + 0.2, p.z);
      scene.add(li); torchLights.push(li);
    }
    // 场景美化 P0：墙根 8 座火盆只补 4 盏暖点光（棋盘格取位），与冷月光拉出冷暖对比
    // （不投影、衰减 2、距离 22；点光总数 4 火把 + 4 火盆 = 8）
    for (let i = 0; i < 8; i += 2) {
      const a = i * Math.PI / 4 + Math.PI / 8;
      const li = new T.PointLight(0xff8a3c, 14, 22, 2);
      li.position.set(Math.cos(a) * 46.4, 2.0, -Math.sin(a) * 46.4);   // z 取负：与 castle.js 火盆同一极角约定
      scene.add(li); torchLights.push(li);
    }
    syncLights();
  }

  // 点光总开关：低画质全关；第 2/3 关（decorVisible=false，古堡隐藏）时只留路口 4 支火把
  let decorVisible = true;
  function syncLights() {
    const on = quality !== 'low';
    for (let i = 0; i < torchLights.length; i++) {
      torchLights[i].visible = on && (i < 4 || decorVisible);
    }
  }

  // ---------- L8-V2 核心光柱 + 六棱符文环 ----------
  function buildCoreFx() {
    // 光柱从晶体顶部向上射出：底部半径必须小于晶体与塔身，否则会把整座核心罩住
    // 打磨：光柱从「全屏贯穿」收到「核心顶端一束」，避免抢走画面中心与 Boss 视线
    beam = new T.Mesh(new T.CylinderGeometry(0.42, 0.28, 44, 12, 1, true),
      new T.MeshBasicMaterial({
        color: 0x6ff0d0, transparent: true, opacity: 0.055,
        blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide, fog: false
      }));
    beam.position.y = 4.5 + 22;
    tag(beam, 'beam');
    scene.add(beam);
    const rg = new T.TorusGeometry(5.2, 0.07, 6, 6);
    rg.rotateX(-Math.PI / 2);
    runeRing = new T.Mesh(rg, new T.MeshBasicMaterial({
      color: 0x8af0dc, transparent: true, opacity: 0.4,
      blending: T.AdditiveBlending, depthWrite: false, fog: false
    }));
    runeRing.position.y = 0.14;
    tag(runeRing, 'runeRing');
    scene.add(runeRing);
  }

  // ---------- L6 浮尘 / 火星 ----------
  function buildDust(R) {
    dustData = new Float32Array(DUST_COUNT * 3);
    dustSpeed = new Float32Array(DUST_COUNT);
    for (let i = 0; i < DUST_COUNT; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = Math.sqrt(Math.random()) * R;
      dustData[i * 3] = Math.cos(a) * r;
      dustData[i * 3 + 1] = 0.4 + Math.random() * 9;
      dustData[i * 3 + 2] = Math.sin(a) * r;
      dustSpeed[i] = 0.12 + Math.random() * 0.3;
    }
    const geo = new T.BufferGeometry();
    geo.setAttribute('position', new T.BufferAttribute(dustData, 3));
    dust = new T.Points(geo, new T.PointsMaterial({
      color: 0xa8d8ff, size: 0.075, transparent: true, opacity: 0.55,
      depthWrite: false, blending: T.AdditiveBlending, sizeAttenuation: true, fog: false
    }));
    dust.frustumCulled = false;
    tag(dust, 'dust');
    scene.add(dust);
  }

  // ---------- 对外接口 ----------
  function init(sc, cam, cfg) {
    if (!T || !sc || !cam || !cfg) return;
    scene = sc; camera = cam; CFG = cfg;
    const R = cfg.mapRadius || 30;
    buildSky();
    buildGround(R);
    buildProps(R);
    buildMountains(R);
    buildGuideBridge(R);
    buildShadow();
    buildRings(R);
    buildPools();
    buildWallDeco(R);
    buildCoreFx();
    buildDust(R);
    setQuality(quality);
  }

  // 引导线（V1 逻辑保留）
  function buildGuideBridge(R) {
    const geos = [];
    const seg = new T.PlaneGeometry(0.16, 0.72);
    seg.rotateX(-Math.PI / 2);
    for (let i = 0; i < 4; i++) {
      const a = i / 4 * Math.PI * 2;
      for (let d = 6; d < R - 1; d += 1.7) {
        const g = seg.clone();
        const m = new T.Matrix4().makeRotationY(Math.PI / 2 - a);
        m.setPosition(Math.cos(a) * d, 0.055, Math.sin(a) * d);
        g.applyMatrix4(m);
        geos.push(g);
      }
    }
    guide = new T.Mesh(mergeGeos(geos), new T.MeshBasicMaterial({
      color: 0x5fd8e8, transparent: true, opacity: 0.3,
      blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide, fog: false
    }));
    tag(guide, 'guide');
    scene.add(guide);
  }
  function mergeGeos(geos) { return T.mergeGeometries(geos, false); }

  function setQuality(q) {
    quality = q;
    if (!scene) return;
    const low = q === 'low';
    if (dust) dust.visible = !low;
    if (shadow) shadow.visible = !low;
    if (milky) milky.visible = !low;
    for (const n of nebulas) n.visible = !low;
    syncLights();
    if (guide) guide.visible = true;
    if (pools) pools.visible = true;
    if (coreRing) coreRing.visible = true;
    if (warnRing) warnRing.visible = true;
    if (beam) beam.visible = true;
    if (mountains) mountains.visible = true;
    if (props) props.visible = true;
    if (glowProps) glowProps.visible = true;
    if (wallDeco) wallDeco.visible = true;
  }

  function setMood(name) {
    if (moodName === name) return;
    moodName = name;
  }

  function updateMood(dt, state) {
    let target = 'night';
    if (state && state.mode === 'playing' && (state.enemies || []).some(e => !e.dead && e.type === 'boss')) {
      target = 'danger';
    }
    setMood(target);
    const m = MOODS[moodName];
    const k = 1 - Math.exp(-dt * 1.6);
    // P15：有关卡主题时，雾色向主题色过渡（Boss 波还是会临时压暗成 danger）
    const fogTarget = (theme && theme.fog != null) ? theme.fog : m.fog;
    fogCur.lerp(new T.Color(fogTarget), k);
    warnCur.lerp(new T.Color(m.warn), k);
    densCur += (m.density - densCur) * k;
    warnOpCur += (m.warnOp - warnOpCur) * k;
    if (scene.fog) { scene.fog.color.copy(fogCur); scene.fog.density = densCur; }
    if (scene.background && scene.background.isColor) scene.background.copy(fogCur);
    if (warnRing) { warnRing.material.color.copy(warnCur); warnRing.material.opacity = warnOpCur + Math.sin(0) * 0; }
  }

  function update(dt, now, state) {
    if (!scene) return;
    if (skyGroup && camera) skyGroup.position.copy(camera.position);
    updateMood(dt, state);
    if (coreRing) {
      const p = 1 + Math.sin(now * 1.6) * 0.045;
      coreRing.scale.set(p, 1, p);
      coreRing.material.opacity = 0.3 + Math.sin(now * 1.6) * 0.12;
      coreRing.rotation.y += dt * 0.18;
    }
    if (runeRing) runeRing.rotation.y -= dt * 0.35;
    if (beam) {
      beam.material.opacity = 0.08 + Math.sin(now * 1.1) * 0.03;
      beam.rotation.y += dt * 0.1;
    }
    if (warnRing) warnRing.material.opacity = warnOpCur * (0.85 + Math.sin(now * 0.8) * 0.35);
    if (shadow && shadow.visible && state) updateShadow(state);
    for (let i = 0; i < torchFlames.length; i++) {
      const f = torchFlames[i];
      const s = f.userData.seed;
      const fl = 0.7 + 0.3 * (0.6 * Math.sin(now * 11 + s * 7) + 0.4 * Math.sin(now * 17 + s * 13));
      f.material.opacity = 0.55 + fl * 0.35;
      f.scale.set(0.85 + fl * 0.25, 0.95 + fl * 0.3, 1);
      f.quaternion.copy(camera.quaternion);          // 火苗始终面向相机
      if (torchLights[i]) torchLights[i].intensity = 14 + fl * 8;   // P0：1.3→约 16~22 cd，3~6 m 内能照亮墙根与地面
    }
    if (glowProps && glowProps.visible) {
      glowProps.material.opacity = 0.55 + Math.sin(now * 2.2) * 0.25;
    }
    if (starsB && starsB.visible) starsB.material.opacity = 0.5 + Math.sin(now * 2.1) * 0.12;
    if (dust && dust.visible) {
      for (let i = 0; i < DUST_COUNT; i++) {
        const j = i * 3 + 1;
        dustData[j] += dustSpeed[i] * dt;
        if (dustData[j] > 9.5) dustData[j] = 0.4;
        dustData[i * 3] += Math.sin(now * 0.4 + i) * 0.0015;
      }
      dust.geometry.attributes.position.needsUpdate = true;
    }
  }

  window.Scenery = { init: init, update: update, setQuality: setQuality, setTheme: setTheme, setDecorVisible: setDecorVisible, setHdriSky: setHdriSky, mood: () => moodName };
})();
