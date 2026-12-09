/* ============================================================
   castle.js —— 中世纪古堡场景（程序化几何，单 draw call）
   适配：E:\workbuddy工作区\02_塔防原型_浏览器版
   尺度：mapRadius 45，核心在原点，塔位环 9–15 m，城墙 R 21–24
   接口：window.Castle = { init(scene,camera,CFG), update(dt), build(opts) }
   ============================================================ */
(function () {
  const T = window.THREE;
  let scene = null, camera = null, CFG = null;
  let root = null, glowRoot = null;

  /* ---------- 尺度常量（改这里就能调布局） ---------- */
  const R_IN = 48.0;        // 城墙内半径（> mapRadius 45，敌人从城门方向涌入）
  const R_OUT = 52.0;       // 城墙外半径
  const WALL_H = 13.5;      // 墙高
  const WALL_MID = (R_IN + R_OUT) / 2;
  const SEG = 8;            // 城墙分 8 段
  const GAP = 6;            // 每段之间留 6° 缺口（约 5 m，视觉上是墙缝）
  const TOWER_R = 3.40;     // 角塔半径
  const TOWER_H = 15.5;     // 角塔高

  const C = {
    stone: 0xc6bda6, stoneDark: 0xa39b88, stoneWarm: 0xd6cab0,
    mortar: 0x59554c, wood: 0x59422f, woodDark: 0x4a3626,
    iron: 0x49505a, cloth: 0x7a2430, clothBlue: 0x2f3f63,
    dirt: 0x4a4234, grass: 0x2f3a28, ember: 0xff8a3c, moss: 0x3b4a33
  };

  /* ---------- 确定性随机 ---------- */
  let _s = 20261212;
  function rnd() { _s = (_s * 1664525 + 1013904223) % 4294967296; return _s / 4294967296; }
  function rr(a, b) { return a + (b - a) * rnd(); }

  const items = [];        // B 路线：墙体/塔楼/门楼（砌块石材质）
  const floorItems = [];   // 院内广场 + 台座 + 城外地面（铺地石材质）
  // 第二轮：小道具不再一锅纯顶点色，按材质拆 4 桶（贴图归 js/texup.js 负责）
  const propStoneItems = [];   // 石件：火盆座 / 石灯 / 碎石 / 投石机配重
  const propWoodItems = [];    // 木件：木桶 / 木箱 / 投石机木架与轮 / 枯树 / 吊闸木栅 / 旗杆
  const propIronItems = [];    // 铁件：火盆铁盆 / 吊闸铁横梁 / 门侧火盆
  const clothItems = [];       // 旗面（织物）
  const glows = [];

  /* ---------- 程序化石材贴图（canvas，与 scenery.js 同一路子） ---------- */
  let _stoneTex = null;
  function stoneTex() {
    if (_stoneTex) return _stoneTex;
    const S = 512, cv = document.createElement('canvas');
    cv.width = cv.height = S;
    const g = cv.getContext('2d');
    g.fillStyle = '#b8b3a6';
    g.fillRect(0, 0, S, S);

    /* 基层颗粒 */
    const img = g.getImageData(0, 0, S, S), d = img.data;
    for (let i = 0; i < d.length; i += 4) {
      const n = (Math.random() - 0.5) * 30;
      d[i] += n; d[i + 1] += n; d[i + 2] += n * 0.9;
    }
    g.putImageData(img, 0, 0);

    /* 砌块：3 行 3 列，错缝，缝宽 3 px */
    const rows = 3, cols = 3, bh = S / rows, bw = S / cols;
    for (let r = 0; r < rows; r++) {
      const off = (r % 2) ? bw * 0.5 : 0;
      for (let c = -1; c <= cols; c++) {
        const x = c * bw + off, y = r * bh;
        const v = 0.78 + Math.random() * 0.38;
        g.fillStyle = 'rgba(' + Math.round(196 * v) + ',' + Math.round(190 * v) + ',' + Math.round(176 * v) + ',1)';
        g.fillRect(x + 2, y + 2, bw - 4, bh - 4);
        /* 砌块内的斑驳 */
        for (let k = 0; k < 7; k++) {
          const rx = x + 4 + Math.random() * (bw - 8), ry = y + 4 + Math.random() * (bh - 8);
          g.fillStyle = 'rgba(' + (Math.random() > 0.5 ? '150,144,130' : '96,92,84') + ',' + (0.05 + Math.random() * 0.10) + ')';
          g.beginPath(); g.arc(rx, ry, 2 + Math.random() * 12, 0, 6.283); g.fill();
        }
      }
    }
    /* 缝隙 */
    g.strokeStyle = 'rgba(38,34,28,0.82)';
    g.lineWidth = 3;
    for (let r = 0; r <= rows; r++) {
      g.beginPath(); g.moveTo(0, r * bh); g.lineTo(S, r * bh); g.stroke();
    }
    for (let r = 0; r < rows; r++) {
      const off = (r % 2) ? bw * 0.5 : 0;
      for (let c = -1; c <= cols; c++) {
        const x = c * bw + off;
        g.beginPath(); g.moveTo(x, r * bh); g.lineTo(x, (r + 1) * bh); g.stroke();
      }
    }
    /* 青苔/水渍：低频暗斑 */
    for (let i = 0; i < 40; i++) {
      const x = Math.random() * S, y = Math.random() * S, rad = 12 + Math.random() * 46;
      g.fillStyle = 'rgba(70,78,58,' + (0.04 + Math.random() * 0.06) + ')';
      g.beginPath(); g.arc(x, y, rad, 0, 6.283); g.fill();
    }
    const t = new T.CanvasTexture(cv);
    t.wrapS = t.wrapT = T.RepeatWrapping;
    t.anisotropy = 4;
    _stoneTex = t;
    return t;
  }

  /* 三平面 UV：按顶点法线主轴投影世界坐标，石块不会被拉伸 */
  function bakeUV(geo, tile) {
    if (geo.userData && geo.userData.cy) return;   // 圆柱/圆锥已用柱面 UV
    const pos = geo.attributes.position, nrm = geo.attributes.normal;
    const n = pos.count, uv = new Float32Array(n * 2);
    for (let i = 0; i < n; i++) {
      const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
      const ax = Math.abs(nrm.getX(i)), ay = Math.abs(nrm.getY(i)), az = Math.abs(nrm.getZ(i));
      let u, v;
      if (ay >= ax && ay >= az) { u = x / tile; v = z / tile; }
      else if (ax >= az) { u = z / tile; v = y / tile; }
      else { u = x / tile; v = y / tile; }
      uv[i * 2] = u; uv[i * 2 + 1] = v;
    }
    geo.setAttribute('uv', new T.BufferAttribute(uv, 2));
  }

  /* 柱面 UV：u 沿圆周（按半径展开），v 沿高度；圆柱/圆锥专用，避免三平面竖条拉伸 */
  function bakeCyUV(geo, radius, tile, yOff) {
    const g = geo.index ? geo.toNonIndexed() : geo;
    const pos = g.attributes.position, n = pos.count;
    const per = 2 * Math.PI * radius / tile;      // 一周对应的 u 长度
    const uA = new Float32Array(n);
    const uv = new Float32Array(n * 2);
    for (let i = 0; i < n; i++) {
      uA[i] = (Math.atan2(pos.getZ(i), pos.getX(i)) + Math.PI) * radius / tile;
    }
    /* 逐三角面把 u 拉进同一周期，接缝处不再被整面插值拉伸 */
    for (let f = 0; f < n; f += 3) {
      const base = uA[f];
      for (let k = 1; k < 3; k++) {
        let u = uA[f + k];
        while (u - base > per * 0.5) u -= per;
        while (u - base < -per * 0.5) u += per;
        uA[f + k] = u;
      }
    }
    for (let i = 0; i < n; i++) {
      uv[i * 2] = uA[i];
      uv[i * 2 + 1] = (pos.getY(i) + (yOff || 0)) / tile;
    }
    g.setAttribute('uv', new T.BufferAttribute(uv, 2));
    g.userData.cy = 1;
    return g;
  }

  function tint(geo, color, jitter) {
    const g = geo.index ? geo.toNonIndexed() : geo;
    const n = g.attributes.position.count;
    const col = new Float32Array(n * 3);
    const c = new T.Color(color);
    const ps = g.attributes.position;
    for (let i = 0; i < n; i += 3) {
      const base = jitter ? 1 + (rnd() - 0.5) * jitter : 1;
      // 场景美化 P0：大尺度斑驳（周期 25~45 m，取世界坐标），把 2.4 m 石纹平铺的"同一块砖重复"打散；
      // 同时让墙根更脏、上半段偏干——水面/苔痕的观感来源
      const wx = ps.getX(i), wz = ps.getZ(i);
      const patch = 1 + 0.085 * Math.sin(wx * 0.19 + wz * 0.11 + 0.7) * Math.sin(wz * 0.23 - wx * 0.07 + 0.5)
                      - 0.06 * Math.max(0, Math.sin(wx * 0.31 + wz * 0.27 + 1.3));
      for (let v = 0; v < 3 && i + v < n; v++) {
        const yy = ps.getY(i + v);
        /* 0 m 处 0.80、6 m 处 1.0、12 m 以上 1.10：墙根脏、墙顶亮 */
        const grad = 0.80 + 0.30 * Math.min(1, Math.max(0, yy / 9.0));
        const k = base * grad * patch;
        col[(i + v) * 3] = c.r * k;
        col[(i + v) * 3 + 1] = c.g * k;
        col[(i + v) * 3 + 2] = c.b * k;
      }
    }
    g.setAttribute('color', new T.BufferAttribute(col, 3));
    if (!g.attributes.uv) g.setAttribute('uv', new T.BufferAttribute(new Float32Array(n * 2), 2));
    return g;
  }

  function put(list, geo, color, x, y, z, ry, jitter) {
    let g = geo.index ? geo.toNonIndexed() : geo;
    if (geo.userData && geo.userData.cy) g.userData.cy = 1;
    const m = new T.Matrix4();
    m.makeRotationY(ry || 0);
    m.setPosition(x || 0, y || 0, z || 0);
    g.applyMatrix4(m);
    g = tint(g.index ? g.toNonIndexed() : g, color, jitter || 0.10);
    list.push(g);
    return g;
  }

  /* ===== 第二轮：城墙细节 —— 倒角 / 风化位移 / 裂纹贴花 ===== */
  /* 倒角方块：ExtrudeGeometry 的 45° 斜切（bevelSegments=1）≈ Blender Bevel modifier 单段倒角。
     斜切面在月光/火光下会扫出一条细高光，纯 BoxGeometry 的"积木直角"观感会弱很多；薄片（<5 cm）不倒角。 */
  const _chamferCache = {};
  function chamferBoxGeo(w, h, d, bevel) {
    const minDim = Math.min(w, h, d);
    const b = Math.min(bevel, minDim * 0.24);
    if (b < 0.008) return new T.BoxGeometry(w, h, d);
    const key = w.toFixed(2) + '_' + h.toFixed(2) + '_' + d.toFixed(2) + '_' + b.toFixed(3);
    if (!_chamferCache[key]) {
      const hw = w / 2 - b, hh = h / 2 - b;
      const sh = new T.Shape();
      sh.moveTo(-hw, -hh); sh.lineTo(hw, -hh); sh.lineTo(hw, hh); sh.lineTo(-hw, hh); sh.closePath();
      const depth = Math.max(b, d - 2 * b);
      const g = new T.ExtrudeGeometry(sh, { depth: depth, bevelEnabled: true, bevelThickness: b, bevelSize: b, bevelSegments: 1, steps: 1, curveSegments: 1 });
      g.translate(0, 0, -depth / 2);      // 以 z 为中心（与 BoxGeometry 同原点）
      g.computeVertexNormals();
      _chamferCache[key] = g;
    }
    return _chamferCache[key].clone();
  }
  function box(list, w, h, d, color, x, y, z, ry, jitter) {
    return put(list, chamferBoxGeo(w, h, d, 0.06), color, x, y, z, ry, jitter);
  }

  /* 风化位移：低频 3D 噪声沿法线推 ±amp 米，让墙身轮廓不再是刀切直线（等价 Blender Displace + Clouds） */
  function noise3(x, y, z) {
    return Math.sin(x * 1.73 + y * 2.31 + z * 1.13) * 0.5
         + Math.sin(x * 0.61 - y * 1.87 + z * 2.21) * 0.3
         + Math.sin(x * 3.17 + y * 0.83 - z * 2.67) * 0.2;
  }
  function displaceGeo(g, amp) {
    const p = g.attributes.position, n = g.attributes.normal;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      const k = amp * noise3(x, y, z);
      p.setXYZ(i, x + n.getX(i) * k, y + n.getY(i) * k, z + n.getZ(i) * k);
    }
    p.needsUpdate = true;
    g.computeVertexNormals();     // BoxGeometry 各面顶点独立 → 面内平滑、棱边仍硬
    return g;
  }
  /* 细分墙身块：每 ~1.8 m 一段，位移才有几何密度（只用于 8 段×2 皮墙身，不要给所有 box 用） */
  function wallBody(list, w, h, d, color, x, y, z, ry, jitter, amp) {
    const sx = Math.max(2, Math.round(w / 1.8)), sy = Math.max(2, Math.round(h / 1.6)), sz = Math.max(1, Math.round(d / 1.6));
    const g = new T.BoxGeometry(w, h, d, sx, sy, sz);
    displaceGeo(g, amp || 0.05);
    return put(list, g, color, x, y, z, ry, jitter);
  }

  /* 裂纹贴花贴图（canvas，2 个独立裂纹图案拼在 512×512 的左右两半；白=可见，给 alphaMap 用） */
  let _crackTex = null;
  function crackTex() {
    if (_crackTex) return _crackTex;
    const S = 512, cv = document.createElement('canvas');
    cv.width = cv.height = S;
    const g = cv.getContext('2d');
    g.fillStyle = '#000'; g.fillRect(0, 0, S, S);
    let cs = 977;
    function crnd() { cs = (cs * 1664525 + 1013904223) % 4294967296; return cs / 4294967296; }
    function crack(x, y, ang, len, w0, depth) {
      const steps = Math.max(7, Math.round(len / 13));
      let a = ang;
      for (let i = 0; i < steps; i++) {
        a += (crnd() - 0.5) * 0.85;
        const nx = x + Math.cos(a) * 13, ny = y + Math.sin(a) * 13;
        const k = 1 - i / steps;
        g.strokeStyle = 'rgba(255,255,255,' + (0.50 + 0.50 * k).toFixed(2) + ')';
        g.lineWidth = Math.max(0.7, w0 * k); g.lineCap = 'round';
        g.beginPath(); g.moveTo(x, y); g.lineTo(nx, ny); g.stroke();
        x = nx; y = ny;
        if (depth > 0 && crnd() < 0.24) crack(x, y, a + (crnd() > 0.5 ? 1 : -1) * (0.55 + crnd() * 0.55), len * 0.42, w0 * k * 0.68, depth - 1);
      }
    }
    // 图案 A（左半 0..256）：自左上斜劈到右下 + 分支；图案 B（右半 256..512）：反向
    [[0, 40, 34, 1.02, 430, 9.5, 3], [1, 296, 30, 1.95, 440, 8.5, 3]].forEach(function (p) {
      g.save(); g.beginPath(); g.rect(p[0] * 256, 0, 256, 512); g.clip();
      crack(p[1], p[2], p[3], p[4], p[5], p[6]);
      g.restore();
    });
    const t = new T.CanvasTexture(cv);
    t.wrapS = t.wrapT = T.ClampToEdgeWrapping;
    _crackTex = t;
    return t;
  }

  /* 裂纹贴花：墙体内侧每段 2 片 + 6 座角塔各 1 片，合并成 1 个透明网格（1 draw call）。
     位置全部在墙体内表面 R≈48.35 之前 0.13 m（r=48.22）/ 塔身内表面之前 ~0.1 m（r=46.30），不会 z-fighting 也不挡路 */
  function buildCracks() {
    const quads = [];
    function addQuad(w, h, r, ang, y, half, flipU, flipV) {
      const g = new T.PlaneGeometry(w, h).toNonIndexed();
      // 平面默认法线 +Z；绕 Y 转 (ang - PI/2) 后法线 = (-cos ang, 0, sin ang) → 指向圆心
      g.rotateY(ang - Math.PI / 2);
      g.translate(Math.cos(ang) * r, y, -Math.sin(ang) * r);
      const uv = g.attributes.uv;
      for (let i = 0; i < uv.count; i++) {
        let u = uv.getX(i), v = uv.getY(i);
        if (flipU) u = 1 - u;
        if (flipV) v = 1 - v;
        uv.setXY(i, (u + (half ? 0.5 : 0)) * 0.5, v);
      }
      quads.push(g);
    }
    const step = 360 / SEG, GAP_HALF = GAP / 2;
    for (let i = 0; i < SEG; i++) {
      const a0 = i * step + GAP_HALF, a1 = (i + 1) * step - GAP_HALF;
      const midA = ((a0 + a1) / 2) * Math.PI / 180;
      const span = (a1 - a0) * Math.PI / 180;
      const chord = 2 * WALL_MID * Math.sin(span / 2) + 0.5;
      const tx = -Math.sin(midA), tz = -Math.cos(midA);
      const cx = Math.cos(midA) * 48.22, cz = -Math.sin(midA) * 48.22;
      // 两片：一片偏下/一片偏上，切向错开（|t|<=0.2 避开两端的角塔与城门楼）
      const spots = [[-0.15, 4.5, 3.3, 3.6], [0.14, 8.4, 3.6, 3.9]];
      for (let k = 0; k < 2; k++) {
        const t = spots[k][0] + (rnd() - 0.5) * 0.04;
        addQuad(spots[k][2], spots[k][3], 48.22, midA, spots[k][1] + (rnd() - 0.5) * 0.5,
          (i + k) % 2, rnd() > 0.5, rnd() > 0.5);
      }
    }
    // 角塔：buildTowers 的塔位在 i*45°（跳过 0 与 180°，那里是城门楼）
    for (let i = 0; i < SEG; i++) {
      if (i === 0 || i === SEG / 2) continue;
      const ang = (i * step) * Math.PI / 180;
      addQuad(1.9, 3.1, 46.30, ang, 5.2 + (i % 2) * 2.2, i % 2, i % 3 === 0, i % 2 === 1);
    }
    const merged = T.mergeGeometries(quads, false);
    merged.computeBoundingSphere();
    const mat = new T.MeshStandardMaterial({
      name: 'castleCracks', color: 0x0b0a09, alphaMap: crackTex(), transparent: true, opacity: 0.88,
      roughness: 1.0, metalness: 0.0, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8,
      side: T.DoubleSide
    });
    const mesh = new T.Mesh(merged, mat);
    mesh.name = 'castle_cracks';
    mesh.castShadow = false; mesh.receiveShadow = false;
    mesh.userData.scenery = 'castle';
    mesh.userData.crackCount = quads.length;
    return mesh;
  }
  function cyl(list, rt, rb, h, seg, color, x, y, z, ry, jitter) {
    const g = bakeCyUV(new T.CylinderGeometry(rt, rb, h, seg, 1), Math.max(rt, rb), 2.4, h / 2);
    return put(list, g, color, x, y, z, ry, jitter);
  }
  function cone(list, r, h, seg, color, x, y, z, ry, jitter) {
    const g = bakeCyUV(new T.ConeGeometry(r, h, seg, 1), r, 2.4, h / 2);
    return put(list, g, color, x, y, z, ry, jitter);
  }
  /* B 路线：不带柱面 UV 的圆柱 —— 留给 bakeUV 做世界三平面投影。
     柱面 UV 的顶盖 v 恒定，套贴图后顶面会被拉成一条线；台座/台阶的顶面是玩家正对着看的，必须走平面投影 */
  function cylPlanar(list, rt, rb, h, seg, color, x, y, z, ry, jitter) {
    return put(list, new T.CylinderGeometry(rt, rb, h, seg, 1), color, x, y, z, ry, jitter);
  }

  /* ---------- 院内石板广场（始终建，盖住地形色） ---------- */
  function buildYard(list) {
    const R = 47.6, SEGS = 96;
    const g = new T.CircleGeometry(R, SEGS, 0, Math.PI * 2).toNonIndexed();
    g.rotateX(-Math.PI / 2);
    const pos = g.attributes.position, n = pos.count;
    const col = new Float32Array(n * 3);
    const cA = new T.Color(0x9c9484), cB = new T.Color(0x6a6456), cM = new T.Color(C.moss);
    const tmp = new T.Color();
    for (let i = 0; i < n; i++) {
      const x = pos.getX(i), z = pos.getZ(i), r = Math.hypot(x, z);
      /* 石板 1.7 m 模数，缝线压暗 */
      const gx = Math.abs(((x / 1.7) % 1) - 0.5), gz = Math.abs(((z / 1.7) % 1) - 0.5);
      const joint = Math.max(gx, gz) > 0.442 ? 0.58 : 1.0;
      const nn = 0.88 + 0.24 * Math.sin(x * 0.63 + z * 0.51) * Math.sin(z * 1.07 - x * 0.79);
      tmp.copy(cA).lerp(cB, Math.min(1, r / 44)).multiplyScalar(nn * joint);
      /* 靠墙一圈长苔 */
      if (r > 40) { tmp.lerp(cM, Math.min(1, (r - 40) / 7) * 0.42); tmp.multiplyScalar(0.9); }
      /* 核心台座周围一圈压深 */
      if (r < 9) tmp.multiplyScalar(0.86 + r / 60);
      col[i * 3] = tmp.r; col[i * 3 + 1] = tmp.g; col[i * 3 + 2] = tmp.b;
    }
    g.setAttribute('color', new T.BufferAttribute(col, 3));
    g.translate(0, 0.06, 0);
    list.push(g);
    return g;
  }

  /* ---------- 石板地面 ---------- */
  function buildGround(list) {
    const R = 110, SEGS = 180;
    const geo = new T.CircleGeometry(R, SEGS, 0, Math.PI * 2);
    const g = geo.toNonIndexed();
    g.rotateX(-Math.PI / 2);
    const pos = g.attributes.position;
    const col = new Float32Array(pos.count * 3);
    const cStone = new T.Color(0x8a8375), cDirt = new T.Color(0x4f4636), cMoss = new T.Color(C.moss);
    const tmp = new T.Color();
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), z = pos.getZ(i);
      const r = Math.hypot(x, z);
      const ang = Math.atan2(z, x);
      /* 石板：以 1.6 m 为模数做砖缝暗线 */
      const gx = Math.abs(((x / 1.6) % 1) - 0.5), gz = Math.abs(((z / 1.6) % 1) - 0.5);
      const joint = Math.max(gx, gz) > 0.448 ? 0.52 : 1.0;
      const n = 0.86 + 0.28 * Math.sin(x * 2.1 + z * 1.7) * Math.sin(z * 3.3 - x * 0.9);
      tmp.copy(cStone).multiplyScalar(n * joint);
      if (r > R_IN - 1.5) {
        const t = Math.min(1, (r - (R_IN - 1.5)) / 9);
        tmp.lerp(cDirt, t * 0.85);
        if (Math.sin(ang * 9 + r * 0.7) > 0.55) tmp.lerp(cMoss, 0.22 * t);
      }
      col[i * 3] = tmp.r; col[i * 3 + 1] = tmp.g; col[i * 3 + 2] = tmp.b;
    }
    g.setAttribute('color', new T.BufferAttribute(col, 3));
    g.setAttribute('uv', new T.BufferAttribute(new Float32Array(pos.count * 2), 2));
    g.computeVertexNormals();
    list.push(g);
    return g;
  }

  /* ---------- 城墙（分段 + 垛口 + 马道） ---------- */
  function buildWalls(list) {
    const step = 360 / SEG;
    for (let i = 0; i < SEG; i++) {
      const a0 = i * step + GAP / 2, a1 = (i + 1) * step - GAP / 2;
      const midA = ((a0 + a1) / 2) * Math.PI / 180;
      const span = (a1 - a0) * Math.PI / 180;
      const chord = 2 * WALL_MID * Math.sin(span / 2) + 0.5;
      const cx = Math.cos(midA) * WALL_MID, cz = -Math.sin(midA) * WALL_MID;
      const rx = Math.cos(midA), rz = -Math.sin(midA);          /* 径向 */
      const tx = -Math.sin(midA), tz = -Math.cos(midA);          /* 切向 */
      const rot = midA + Math.PI / 2;                            /* 盒长边对齐切向 */

      /* 墙身两皮（下厚上薄）：第二轮加细分+风化位移（±5 cm 起伏），轮廓不再刀切 */
      wallBody(list, chord, WALL_H * 0.55, 3.3, C.stoneDark, cx, WALL_H * 0.275, cz, rot, 0.13, 0.055);
      wallBody(list, chord, WALL_H * 0.45, 2.8, C.stone, cx, WALL_H * 0.775, cz, rot, 0.13, 0.045);
      /* 马道面 */
      box(list, chord, 0.24, 2.4, C.stoneWarm, cx, WALL_H + 0.12, cz, rot, 0.08);

      /* 外沿垛口 */
      const n = Math.max(4, Math.round(chord / 1.55));
      for (let k = 0; k < n; k++) {
        const t = (k + 0.5) / n - 0.5;
        const ox = cx + tx * t * chord + rx * 0.85;
        const oz = cz + tz * t * chord + rz * 0.85;
        box(list, 0.92, 0.85, 0.62, C.stone, ox, WALL_H + 0.42, oz, rot, 0.14);
      }
      /* 墙顶压顶条 */
      box(list, chord, 0.30, 3.5, C.stoneDark, cx, WALL_H - 0.15, cz, rot, 0.08);
      /* 内侧矮护墙 */
      box(list, chord, 0.55, 0.35, C.stoneDark, cx - rx * 0.95, WALL_H + 0.28, cz - rz * 0.95, rot, 0.10);

      /* 水平砖缝：三道 */
      for (let b = 1; b <= 3; b++) {
        box(list, chord - 0.5, 0.045, 3.30, C.stoneWarm, cx, WALL_H * (b / 4), cz, rot, 0.05);
      }

      /* 外侧扶壁：两级收分 */
      for (let k = 0; k < 2; k++) {
        const t = k ? 0.26 : -0.26;
        const bx = cx + tx * t * chord + rx * 1.85, bz = cz + tz * t * chord + rz * 1.85;
        box(list, 1.5, WALL_H * 0.45, 1.1, C.stoneDark, bx, WALL_H * 0.225, bz, rot, 0.12);
        box(list, 1.0, WALL_H * 0.28, 0.8, C.stone, bx + rx * 0.22, WALL_H * 0.46, bz + rz * 0.22, rot, 0.12);
      }

      /* 墙面壁柱 + 箭孔 */
      const m2 = Math.max(2, Math.round(chord / 6));
      for (let k = 0; k < m2; k++) {
        const t = (k + 0.5) / m2 - 0.5;
        const px = cx + tx * t * chord + rx * 1.45;
        const pz = cz + tz * t * chord + rz * 1.45;
        box(list, 0.7, WALL_H * 0.75, 0.3, C.stoneDark, px, WALL_H * 0.38, pz, rot, 0.12);
        box(list, 0.15, 0.95, 0.34, 0x1e1a15, px - rx * 0.16, WALL_H * 0.64, pz - rz * 0.16, rot, 0.0);
        box(list, 0.42, 0.15, 0.34, 0x1e1a15, px - rx * 0.16, WALL_H * 0.64 + 0.30, pz - rz * 0.16, rot, 0.0);
      }
    }
  }

  /* ---------- 角塔 ---------- */
  function buildTowers(list, glowList, skip, extra) {
    skip = skip || [];
    const step = 360 / SEG;
    for (let i = 0; i < SEG; i++) {
      if (skip.indexOf(i) >= 0) continue;                        // 门楼占位处不放角塔
      const a = (i * step + (i + 1) * step) / 2 * Math.PI / 180;  // 段中心
      const ca = Math.cos(a - (step * Math.PI / 360));
      const sa = -Math.sin(a - (step * Math.PI / 360));
      /* 塔放在两段接缝（缺口中心），共 SEG 座 */
      const ang = (i * step) * Math.PI / 180;
      const x = Math.cos(ang) * WALL_MID, z = -Math.sin(ang) * WALL_MID;

      cyl(list, TOWER_R, TOWER_R * 1.10, TOWER_H, 16, C.stone, x, TOWER_H / 2, z, ang, 0.12);
      /* 塔基放大脚 */
      cyl(list, TOWER_R * 1.22, TOWER_R * 1.34, 1.1, 16, C.stoneDark, x, 0.55, z, ang, 0.10);
      /* 腰线 */
      cyl(list, TOWER_R * 1.06, TOWER_R * 1.06, 0.28, 16, C.stoneWarm, x, TOWER_H * 0.52, z, ang, 0.08);
      /* 顶部挑檐 */
      cyl(list, TOWER_R * 1.12, TOWER_R * 1.04, 0.55, 16, C.stoneDark, x, TOWER_H - 0.28, z, ang, 0.08);
      /* 锥顶 */
      cyl(list, TOWER_R * 1.10, TOWER_R * 1.10, 0.22, 16, C.stoneWarm, x, TOWER_H + 0.05, z, ang, 0.06);
      cone(list, TOWER_R * 1.06, 6.4, 16, 0x3f3128, x, TOWER_H + 3.25, z, ang, 0.10);
      /* 锥顶尖 */
      cone(list, 0.11, 1.7, 6, C.iron, x, TOWER_H + 7.2, z, ang, 0.0);

      /* 塔身拱窗（暖光，落在 glow 层） */
      for (let k = 0; k < 3; k++) {
        const hy = TOWER_H * (0.28 + k * 0.20);
        for (let f = 0; f < 4; f++) {
          const fa = ang + f * Math.PI / 2 + 0.4;
          const wx = x + Math.cos(fa) * (TOWER_R * 0.97);
          const wz = z - Math.sin(fa) * (TOWER_R * 0.97);
          put(glowList, new T.PlaneGeometry(0.55, 1.15), C.ember, wx, hy, wz, -fa, 0.0);
        }
      }
      /* 塔顶垛口环 */
      for (let k = 0; k < 8; k++) {
        const fa = ang + k * Math.PI / 4;
        box(list, 0.62, 0.72, 0.5, C.stone, x + Math.cos(fa) * TOWER_R * 1.05, TOWER_H + 0.2, z - Math.sin(fa) * TOWER_R * 1.05, -fa, 0.12);
      }
      /* 旗杆与旗（奇数塔）：旗杆归木件、旗面归织物（第二轮拆桶） */
      if (i % 2 === 0) {
        cyl(extra.wood, 0.055, 0.055, 4.2, 6, C.woodDark, x, TOWER_H + 4.6, z, ang, 0.0);
        const cloth = (i % 4 === 0) ? C.cloth : C.clothBlue;
        box(extra.cloth, 1.35, 0.85, 0.05, cloth, x + 0.72, TOWER_H + 6.1, z, -ang, 0.05);
        box(extra.cloth, 0.75, 0.5, 0.05, cloth, x + 0.42, TOWER_H + 5.35, z, -ang, 0.05);
      }
    }
  }

  /* ---------- 城门楼（两座，对称） ---------- */
  function buildGates(list, glowList, extra) {
    const spots = [0, Math.PI];
    spots.forEach(function (a) {
      const cx = Math.cos(a) * WALL_MID, cz = -Math.sin(a) * WALL_MID;
      const rx = Math.cos(a), rz = -Math.sin(a);
      const tx = -Math.sin(a), tz = -Math.cos(a);
      const rot = a + Math.PI / 2;

      /* 门楼主体 + 压顶 */
      box(list, 5.8, 12.2, 4.8, C.stoneDark, cx, 6.1, cz, rot, 0.12);
      box(list, 6.4, 0.45, 5.4, C.stone, cx, 12.4, cz, rot, 0.08);

      /* 两侧圆塔 */
      [1, -1].forEach(function (sg) {
        const px = cx + tx * sg * 3.05, pz = cz + tz * sg * 3.05;
        cyl(list, 1.45, 1.58, 13.2, 14, C.stone, px, 6.6, pz, rot, 0.12);
        cyl(list, 1.74, 1.74, 0.42, 14, C.stoneWarm, px, 13.35, pz, rot, 0.08);
        cone(list, 1.86, 2.7, 14, 0x5a4536, px, 14.85, pz, rot, 0.08);
        cyl(list, 0.09, 0.09, 1.0, 6, C.iron, px, 16.6, pz, 0, 0.0);
      });

      /* 门洞：两侧墙垛 + 过梁 */
      box(list, 1.9, 7.4, 4.9, C.stone, cx + tx * 1.9, 3.7, cz + tz * 1.9, rot, 0.10);
      box(list, 1.9, 7.4, 4.9, C.stone, cx - tx * 1.9, 3.7, cz - tz * 1.9, rot, 0.10);
      box(list, 2.0, 3.6, 4.9, C.stone, cx, 9.1, cz, rot, 0.10);

      /* 拱券 */
      for (let k = 0; k < 9; k++) {
        const t = (k / 8 - 0.5) * Math.PI;
        const ax = cx + tx * (Math.cos(t) * 1.72);
        const az = cz + tz * (Math.cos(t) * 1.72);
        box(list, 0.44, 0.46, 0.5, C.stoneWarm, ax, 7.3 + Math.sin(t) * 1.55, az, rot, 0.10);
      }

      /* 吊闸木栅 + 铁横梁（第二轮：木栅归木件、横梁归铁件） */
      for (let k = 0; k < 7; k++) {
        const t = (k / 6 - 0.5) * 3.0;
        box(extra.wood, 0.16, 5.8, 0.16, C.woodDark, cx + tx * t, 3.0, cz + tz * t, rot, 0.06);
      }
      box(extra.iron, 3.2, 0.14, 0.22, C.iron, cx, 5.8, cz, rot, 0.0);

      /* 顶部垛口 */
      for (let k = 0; k < 6; k++) {
        const t = (k / 5 - 0.5) * 6.4;
        box(list, 0.8, 0.95, 0.7, C.stone, cx + tx * t, 13.1, cz + tz * t, rot, 0.12);
      }

      /* 门楼窗（暖光）+ 门楣纹章 */
      put(glowList, new T.PlaneGeometry(0.9, 1.4), C.ember, cx + tx * 0.0 - rx * 0.02, 10.6, cz + tz * 0.0 - rz * 0.02, rot, 0.0);
      box(list, 1.05, 1.05, 0.14, C.stoneWarm, cx - rx * 2.5, 11.6, cz - rz * 2.5, rot, 0.06);

      /* 门前火盆（铁盆归铁件） */
      [1, -1].forEach(function (sg) {
        const px = cx + tx * sg * 3.02 + rx * 2.6;
        const pz = cz + tz * sg * 3.02 + rz * 2.6;
        cyl(extra.iron, 0.34, 0.44, 1.0, 8, C.iron, px, 0.5, pz, 0, 0.05);
        put(glowList, new T.SphereGeometry(0.34, 8, 6), C.ember, px, 1.12, pz, 0, 0.0);
      });
    });
  }

  /* ---------- 中央祭坛：可踩踏的三级实体台座（配套 Castle.groundY） ---------- */
  const COURT_RINGS = [8.6, 7.7, 6.9];   // 三级外沿
  const COURT_HG = [0.30, 0.62, 0.94];   // 三级台面高度
  const COURT_STEP_R0 = 8.72;            // 石阶起点
  const COURT_STEP_D = 0.44;             // 每级进深
  const COURT_TOP = 1.06;                // 最高台面（含台面石纹）

  function buildCourt(list, glowList) {
    for (let i = 0; i < 3; i++) {
      const r = COURT_RINGS[i], top = COURT_HG[i];
      cylPlanar(list, r, r + 0.12, 0.34, 56, i % 2 ? C.stoneWarm : C.stone, 0, top - 0.17, 0, 0, 0.06);
    }
    /* 顶层台面石纹 */
    cylPlanar(list, 6.6, 6.6, 0.12, 56, C.stoneDark, 0, 1.0, 0, 0, 0.04);
    /* 四向石阶：0.30 / 0.20 / 0.10 三级，向外落 */
    for (let i = 0; i < 4; i++) {
      const a = i * Math.PI / 2;
      for (let k = 0; k < 3; k++) {
        const r = 8.78 + k * COURT_STEP_D;
        const top = 0.30 * (1 - k / 3);
        box(list, 2.0, top, 0.44, k % 2 ? C.stoneWarm : C.stone,
          Math.cos(a) * r, top / 2, -Math.sin(a) * r, a + Math.PI / 2, 0.05);
      }
    }
    /* 台面四角矮石灯（约 1 m，穿模风险低） */
    for (let i = 0; i < 4; i++) {
      const a = i * Math.PI / 2 + Math.PI / 4;
      const x = Math.cos(a) * 4.9, z = -Math.sin(a) * 4.9;
      cyl(list, 0.20, 0.26, 0.75, 6, C.stoneDark, x, COURT_TOP + 0.38, z, 0, 0.05);
      put(glowList, new T.SphereGeometry(0.24, 8, 6), C.ember, x, COURT_TOP + 0.92, z, 0, 0.0);
    }
  }

  /* 站立面高度查询：返回该点的台面高度（0 = 平地）。玩家/敌人踩在台座、石阶上时用 */
  function groundY(x, z) {
    const r = Math.hypot(x, z);
    if (r <= 6.6) return 1.06;
    if (r <= 6.9) return 0.94;
    if (r <= 7.7) return 0.62;
    if (r <= COURT_STEP_R0) return 0.30;
    if (r <= 10.2) {
      const a = Math.atan2(-z, x);                 // 与 polar(a,R)=(Rcos a,-Rsin a) 一致
      for (let i = 0; i < 4; i++) {
        let d = (a - i * Math.PI / 2 + Math.PI) % (Math.PI * 2);
        if (d < 0) d += Math.PI * 2;
        d = Math.abs(d - Math.PI);
        if (d < 0.34) {                            // 台阶宽约 2 m
          const k = Math.floor((r - COURT_STEP_R0) / COURT_STEP_D);
          return Math.max(0, 0.30 * (1 - k / 3));
        }
      }
    }
    return 0;
  }


  /* ---------- 墙根与城外装饰：全部在玩家活动半径 45 m 之外，或贴地薄片 ---------- */
  // 第二轮：按材质分桶填入 lists = { stone, wood, iron }
  function buildProps(lists, glowList) {
    /* 墙根火盆 8 个（R 47.2，贴内墙）：石座 + 铁盆 */
    for (let i = 0; i < 8; i++) {
      const a = i * Math.PI / 4 + Math.PI / 8;
      const x = Math.cos(a) * 47.2, z = -Math.sin(a) * 47.2;
      cyl(lists.stone, 0.30, 0.52, 0.9, 8, C.stoneDark, x, 0.45, z, 0, 0.06);
      cyl(lists.iron, 0.62, 0.40, 0.55, 10, C.iron, x, 1.15, z, 0, 0.05);
      put(glowList, new T.SphereGeometry(0.56, 10, 6), C.ember, x, 1.32, z, 0, 0.0);
    }
    /* 墙根石灯 4 座（R 46.6，暖光） */
    for (let i = 0; i < 4; i++) {
      const a = i * Math.PI / 2;
      const x = Math.cos(a) * 46.6, z = -Math.sin(a) * 46.6;
      box(lists.stone, 0.9, 0.35, 0.9, C.stoneDark, x, 0.17, z, -a, 0.06);
      cyl(lists.stone, 0.22, 0.30, 1.5, 6, C.stone, x, 1.05, z, 0, 0.06);
      box(lists.stone, 0.62, 0.55, 0.62, C.stoneDark, x, 2.0, z, -a, 0.06);
      put(glowList, new T.BoxGeometry(0.44, 0.42, 0.44), C.ember, x, 2.02, z, -a, 0.0);
      cone(lists.stone, 0.5, 0.42, 4, C.stoneWarm, x, 2.48, z, -a + Math.PI / 4, 0.06);
    }
    /* 墙根木桶 / 木箱 14 个（R 45.9–47.0） */
    for (let i = 0; i < 14; i++) {
      const a = i * Math.PI / 7 + 0.21, R = 45.9 + (i % 3) * 0.55;
      const x = Math.cos(a) * R, z = -Math.sin(a) * R;
      if (i % 2) cyl(lists.wood, 0.42, 0.36, 0.85, 10, C.wood, x, 0.43, z, 0, 0.12);
      else box(lists.wood, 0.75, 0.7, 0.75, C.woodDark, x, 0.35, z, rr(0, 3), 0.10);
    }
    /* 贴地碎石 34 处：薄片，最高 0.09 m，随便踩 */
    for (let i = 0; i < 34; i++) {
      const a = rr(0, Math.PI * 2), R = rr(10, 44);
      const x = Math.cos(a) * R, z = -Math.sin(a) * R;
      const w = rr(0.5, 1.4);
      box(lists.stone, w, 0.05, w * rr(0.5, 1.2), rnd() > 0.5 ? C.stoneDark : C.stone, x, 0.085, z, rr(0, 3), 0.16);
    }
    /* 城外投石机 2 台（R 58，墙外，玩家看不到脚下）：木架 + 石配重 */
    [0.9, 4.0].forEach(function (a) {
      const R = 58;
      const x = Math.cos(a) * R, z = -Math.sin(a) * R, ry = -a;
      box(lists.wood, 4.6, 0.35, 1.9, C.woodDark, x, 0.9, z, ry, 0.08);
      [1, -1].forEach(function (s) {
        box(lists.wood, 0.32, 2.2, 0.32, C.wood, x + Math.cos(ry) * s * 1.9, 1.9, z - Math.sin(ry) * s * 1.9, ry, 0.08);
      });
      box(lists.wood, 5.2, 0.28, 0.28, C.wood, x, 2.9, z, ry, 0.08);
      box(lists.wood, 0.34, 4.4, 0.34, C.wood, x + Math.cos(ry) * 1.1, 4.4, z - Math.sin(ry) * 1.1, ry, 0.06);
      box(lists.stone, 1.1, 1.1, 1.1, C.stoneDark, x - Math.cos(ry) * 2.2, 3.4, z + Math.sin(ry) * 2.2, ry, 0.10);
      [1, -1].forEach(function (s) {
        cyl(lists.wood, 0.62, 0.62, 0.26, 12, C.woodDark, x + Math.cos(ry) * s * 1.3, 0.62, z - Math.sin(ry) * s * 1.3, ry, 0.05);
      });
    });
    /* 枯树 11 棵（城外 R 56–96）：枯木归木件 */
    for (let i = 0; i < 11; i++) {
      const a = rr(0, Math.PI * 2), R = rr(56, 96);
      const x = Math.cos(a) * R, z = -Math.sin(a) * R;
      const h = rr(4.2, 7.0);
      cyl(lists.wood, h * 0.070, h * 0.125, h, 7, 0x5a4634, x, h / 2, z, 0, 0.14);
      const nb = 3 + Math.floor(rnd() * 3);
      for (let k = 0; k < nb; k++) {
        const ba = rr(0, Math.PI * 2), bl = h * rr(0.3, 0.55);
        const by = h * rr(0.45, 0.9);
        put(lists.wood, new T.CylinderGeometry(0.035, h * 0.055, bl, 5, 1),
          0x5a4634, x + Math.cos(ba) * bl * 0.32, by + bl * 0.32, z - Math.sin(ba) * bl * 0.32,
          0, 0.12);
      }
    }
  }

  /* 第二轮：把顶点色从"绝对颜色"归一化成"相对色调"（均值≈1），材质 color=gain 再定绝对亮度。
     好处：木桶/木箱、石灯/碎石的明暗差异保留，又不会和贴图 albedo 再乘一次导致死黑。
     scalar=true 时按最大通道标量归一（旗面红/蓝两色用，保留色相） */
  function normTint(list, ref, scalar) {
    let k;
    if (scalar) { const L = Math.max(ref.r, ref.g, ref.b, 1e-4); k = [1 / L, 1 / L, 1 / L]; }
    else k = [1 / Math.max(ref.r, 1e-4), 1 / Math.max(ref.g, 1e-4), 1 / Math.max(ref.b, 1e-4)];
    for (let j = 0; j < list.length; j++) {
      const c = list[j].attributes.color;
      if (!c) continue;
      for (let i = 0; i < c.count; i++) {
        c.setXYZ(i, Math.min(2.2, c.getX(i) * k[0]), Math.min(2.2, c.getY(i) * k[1]), Math.min(2.2, c.getZ(i) * k[2]));
      }
      c.needsUpdate = true;
    }
  }


  /* ---------- 组装 ---------- */
  function build(opts) {
    items.length = 0; floorItems.length = 0;
    propStoneItems.length = 0; propWoodItems.length = 0; propIronItems.length = 0; clothItems.length = 0;
    glows.length = 0;
    _s = (opts && opts.seed) || 20261212;

    const gGround = (opts && opts.ground === false) ? null : buildGround(floorItems);
    const gYard = buildYard(floorItems);
    buildWalls(items);
    buildTowers(items, glows, [0, SEG / 2], { wood: propWoodItems, cloth: clothItems });
    buildGates(items, glows, { wood: propWoodItems, iron: propIronItems });
    buildCourt(floorItems, glows);
    buildProps({ stone: propStoneItems, wood: propWoodItems, iron: propIronItems }, glows);

    /* UV：地面/台座 1.7 m（石板），墙体 2.4 m（砌块）；第二轮道具按材质桶各给米制平铺 */
    if (gGround) bakeUV(gGround, 1.7);
    bakeUV(gYard, 1.7);
    for (let i = 0; i < floorItems.length; i++) {
      if (floorItems[i] !== gGround && floorItems[i] !== gYard) bakeUV(floorItems[i], 1.7);
    }
    for (let i = 0; i < items.length; i++) bakeUV(items[i], 2.4);
    for (let i = 0; i < propStoneItems.length; i++) bakeUV(propStoneItems[i], 1.6);
    for (let i = 0; i < propWoodItems.length; i++) bakeUV(propWoodItems[i], 1.05);
    for (let i = 0; i < propIronItems.length; i++) bakeUV(propIronItems[i], 0.8);
    for (let i = 0; i < clothItems.length; i++) bakeUV(clothItems[i], 0.7);
    // 第二轮：道具顶点色归一化为"相对色调"（贴图材质 = 贴图 albedo × 相对色 × gain，见 js/texup.js）
    normTint(propStoneItems, new T.Color(C.stone));
    normTint(propWoodItems, new T.Color(C.wood));
    normTint(propIronItems, new T.Color(C.iron));
    normTint(clothItems, new T.Color(C.cloth), true);

    // B 路线：一台材质拆成三台 —— 墙体（砌块石）/ 地面台座（铺地石）/ 小道具（顶点色）。
    // 程序化 canvas 贴图仍作为贴图加载失败前的兜底 map（js/pbr.js 到货后替换成 PBR 三张图）。
    // 第二轮：小道具再按 石/木/铁/布 拆 4 台，贴图由 js/texup.js 到货后铺（到货前用兜底增益色仍是原色系）。
    const PO = { polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -6 };   // 压住 scenery 的地面，避免深度打架
    const mat = new T.MeshStandardMaterial(Object.assign({
      name: 'castleWall', map: stoneTex(), vertexColors: true, roughness: 0.93, metalness: 0.03, flatShading: false
    }, PO));
    const matFloor = new T.MeshStandardMaterial(Object.assign({
      name: 'castleFloor', map: stoneTex(), vertexColors: true, roughness: 0.90, metalness: 0.02, flatShading: false
    }, PO));
    const matPropStone = new T.MeshStandardMaterial(Object.assign({
      name: 'castlePropStone', map: stoneTex(), vertexColors: true, roughness: 0.90, metalness: 0.03, flatShading: false
    }, PO));
    matPropStone.color.setRGB(0.62, 0.68, 0.82);
    const matPropWood = new T.MeshStandardMaterial(Object.assign({
      name: 'castlePropWood', vertexColors: true, roughness: 0.86, metalness: 0.02, flatShading: false
    }, PO));
    matPropWood.color.setRGB(1.85, 1.52, 1.24);
    const matPropIron = new T.MeshStandardMaterial(Object.assign({
      name: 'castlePropIron', vertexColors: true, roughness: 0.66, metalness: 0.38, flatShading: false
    }, PO));
    matPropIron.color.setRGB(1.50, 1.62, 1.90);
    const matCloth = new T.MeshStandardMaterial({
      name: 'castleCloth', vertexColors: true, roughness: 0.85, metalness: 0.0, side: T.DoubleSide
    });
    matCloth.color.setRGB(2.40, 2.30, 2.50);

    const group = new T.Group();
    group.name = 'CastleRoot';
    let tris = 0;
    function mkMesh(list, m, nm) {
      if (!list.length) return null;
      const merged = T.mergeGeometries(list, false);
      merged.computeBoundingSphere();
      const mesh = new T.Mesh(merged, m);
      mesh.name = nm;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.userData.scenery = 'castle';
      group.add(mesh);
      tris += (merged.index ? merged.index.count / 3 : merged.attributes.position.count / 3);
      return mesh;
    }
    mkMesh(floorItems, matFloor, 'castle_floor');
    mkMesh(items, mat, 'castle');
    mkMesh(propStoneItems, matPropStone, 'castle_prop_stone');
    mkMesh(propWoodItems, matPropWood, 'castle_prop_wood');
    mkMesh(propIronItems, matPropIron, 'castle_prop_iron');
    mkMesh(clothItems, matCloth, 'castle_cloth');
    tris = Math.round(tris);

    const gmat = new T.MeshBasicMaterial({ vertexColors: true, side: T.DoubleSide });
    const gmesh = new T.Mesh(T.mergeGeometries(glows, false), gmat);
    gmesh.name = 'castle_glow';
    gmesh.userData.scenery = 'castle';
    group.add(gmesh);

    // 第二轮：裂纹贴花（墙体内侧 16 片 + 角塔 6 片 → 1 个透明网格）
    let crackInfo = null;
    try {
      const cracks = buildCracks();
      if (cracks) { group.add(cracks); crackInfo = { n: cracks.userData.crackCount || 0, tris: Math.round(cracks.geometry.attributes.position.count / 3) }; }
    } catch (e) { console.warn('[Castle] 裂纹贴花构建失败（忽略）:', e && e.message || e); }

    group.userData.tris = tris;
    group.userData.detail = { chamfer: 0.06, displaced: true, cracks: crackInfo };
    console.log('[Castle] tris=' + tris + ' drawcall=' + group.children.length + ' sleeplen=' + (items.length + floorItems.length + propStoneItems.length + propWoodItems.length + propIronItems.length + clothItems.length) + ' detail=' + JSON.stringify(group.userData.detail));
    return group;
  }

  function init(sc, cam, cfg, opts) {
    scene = sc; camera = cam; CFG = cfg;
    if (root) return root;
    root = build({ seed: 20261212, ground: !(opts && opts.ground === false) });
    scene.add(root);
    return root;
  }

  function update() { /* 静态场景，无逐帧逻辑 */ }

  // P15：关卡切换时整座古堡显隐（第 2 关「焦土空港」换成废土场景，古堡要藏起来）
  function setVisible(v) { if (root) root.visible = !!v; return !!root; }
  function isVisible() { return !!(root && root.visible); }

  function dispose() {
    if (!root) return;
    root.traverse(function (o) {
      if (o.geometry) o.geometry.dispose();
      if (o.material) o.material.dispose();
    });
    if (root.parent) root.parent.remove(root);
    root = null;
  }

  window.Castle = { init: init, update: update, build: build, dispose: dispose, groundY: groundY, setVisible: setVisible, isVisible: isVisible };
})();



