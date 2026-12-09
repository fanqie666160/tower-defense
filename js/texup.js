/* js/texup.js —— 第二轮（2026-12-18）：道具 / 塔 / 石灯柱 贴图升级
 * 把纯色 / 纯顶点色（"低模平涂"）材质升级成 ambientCG CC0 PBR 三张图（albedo + normal + rough）+ 三平面 UV。
 * 贴图源：assets/tex/props/{metalDark,metalBright,wood,leather,fabric}（tools/prep_props.py 由 1K 压到 512）
 *         石材复用 assets/tex/wall（Bricks066，B 路线已落地）
 * 覆盖：① 6 座塔 GLB 的 Stone / StoneD / Iron / GunSteel / Brass 材质（发光件不动）
 *       ② 古堡道具 castle_prop_stone / castle_prop_wood / castle_prop_iron / castle_cloth（castle.js 已按材料拆分并烘焙 UV）
 *       ③ 20 根石灯柱 InstancedMesh 的 lantern_stone / lantern_iron（GLB 无 UV → 这里补三平面 UV）
 *       ④ 可破坏木箱（models.makeCover 用 coverAssets()：木料箱体 + 铁包角，两份共享几何/材质）
 * 任何一步失败（file:// 打开 / 文件缺失）静默保持原材质，不影响玩法。
 * 对外：window.MatUp = { init, patchTower, patchScene, patchDecor, coverAssets, info, TUNE }
 */
(function () {
  'use strict';
  const T = window.THREE;
  if (!T) return;

  const SET_FILES = {
    wall: 'assets/tex/wall',
    metalDark: 'assets/tex/props/metalDark',
    metalBright: 'assets/tex/props/metalBright',
    wood: 'assets/tex/props/wood',
    leather: 'assets/tex/props/leather',
    fabric: 'assets/tex/props/fabric'
  };

  /* 调参集中区：gain 是线性空间颜色乘子（材质 color × 贴图 albedo），与 B 路线 wallGain 同一口径；
     perH = 贴图沿几何包围盒高度方向循环次数（不依赖 GLB 导出单位，塔/灯被缩放也按比例贴） */
  const TUNE = {
    tower: [
      { re: /Brass/i,    set: 'metalBright', perH: 14, gain: [0.80, 0.52, 0.20], nrm: 0.9, rough: 0.34, noRough: true, metal: 0.78 },
      { re: /Gun/i,      set: 'metalDark',   perH: 11, gain: [2.7, 2.9, 3.3],    nrm: 1.0, rough: 0.80, metal: 0.45 },
      { re: /Iron/i,     set: 'metalDark',   perH: 9,  gain: [1.55, 1.68, 1.95], nrm: 1.0, rough: 0.92, metal: 0.42 },
      { re: /StoneD/i,   set: 'wall',        perH: 3.4, gain: [0.60, 0.66, 0.80], nrm: 1.10, rough: 1.0, metal: 0.02 },
      { re: /Stone/i,    set: 'wall',        perH: 3.2, gain: [0.92, 1.00, 1.20], nrm: 1.10, rough: 1.0, metal: 0.02 }
    ],
    // 古堡道具：castle.js 已把顶点色归一化为"相对色调"（均值≈1），这里 gain 决定绝对亮度
    prop: {
      castle_prop_stone: { set: 'wall',      gain: [1.26, 1.32, 1.46], nrm: 1.10, rough: 1.0, metal: 0.02 },
      castle_prop_wood:  { set: 'wood',      gain: [1.85, 1.52, 1.24], nrm: 1.25, rough: 1.05, metal: 0.02 },
      castle_prop_iron:  { set: 'metalDark', gain: [1.50, 1.62, 1.90], nrm: 1.00, rough: 0.95, metal: 0.40 },
      castle_cloth:      { set: 'fabric',    gain: [2.40, 2.30, 2.50], nrm: 1.00, rough: 1.05, metal: 0.0 }
    },
    decor: [
      { re: /iron/i,  set: 'metalDark', perH: 8, gain: [1.50, 1.62, 1.90], nrm: 1.0, rough: 0.95, metal: 0.42 },
      { re: /stone/i, set: 'wall',      perH: 3, gain: [0.82, 0.90, 1.06], nrm: 1.1, rough: 1.0, metal: 0.02 }
    ],
    cover: {
      wood: { set: 'wood',      gain: [1.85, 1.50, 1.20], nrm: 1.2, rough: 1.05, metal: 0.02 },
      iron: { set: 'metalDark', gain: [1.50, 1.62, 1.90], nrm: 1.0, rough: 0.95, metal: 0.42 }
    }
  };

  let scene = null, renderer = null, maxAniso = 4;
  const sets = {};                 // name -> { albedo, normal, rough }
  const pendingMats = [];          // 贴图未到就登记，到货后统一 dress
  const pendingTowers = [];        // GLB 比贴图先到的情况
  const state = { err: null, loaded: [], patched: { towerMeshes: 0, prop: 0, decor: 0, cover: 0 } };

  const texLoader = new T.TextureLoader();
  function cfgTex(t, srgb) {
    t.wrapS = t.wrapT = T.RepeatWrapping;
    if ('colorSpace' in t) t.colorSpace = srgb ? T.SRGBColorSpace : T.NoColorSpace;
    t.anisotropy = maxAniso;
    t.needsUpdate = true;
    return t;
  }
  function loadTex(url, srgb) {
    const packed = window.__TEX && window.__TEX[url];     // T49：file:// 下走 data URL，http 下走原 url
    return new Promise(function (res, rej) {
      texLoader.load(packed || url, function (t) { res(cfgTex(t, srgb)); }, undefined, function () { rej(new Error('load fail ' + url)); });
    });
  }

  /* 三平面 UV：按顶点法线主轴投影（米制 tile），与 Pbr.bakeTriUV / castle.bakeUV 同一套 */
  function triUV(geo, tile) {
    const pos = geo.attributes.position, nrm = geo.attributes.normal;
    if (!pos || !nrm) return false;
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
    return true;
  }
  function bboxH(geo) {
    try {
      geo.computeBoundingBox();
      const b = geo.boundingBox;
      return Math.max(0.05, b.max.y - b.min.y);
    } catch (e) { return 1; }
  }

  function dress(mat, setNames, o) {
    const s = sets[setNames];
    if (!mat || !s) return false;
    o = o || {};
    mat.map = s.albedo;
    mat.normalMap = s.normal;
    if (mat.normalScale && mat.normalScale.set) mat.normalScale.set(o.nrm != null ? o.nrm : 1, o.nrm != null ? o.nrm : 1);
    if (o.noRough) { mat.roughnessMap = null; mat.roughness = o.rough != null ? o.rough : 0.4; }
    else { mat.roughnessMap = s.rough; mat.roughness = o.rough != null ? o.rough : 1.0; }
    mat.metalness = o.metal != null ? o.metal : 0.02;
    if (o.gain) mat.color.setRGB(o.gain[0], o.gain[1], o.gain[2]); else mat.color.setRGB(1, 1, 1);
    mat.needsUpdate = true;
    mat.userData.texUp = setNames;
    return true;
  }
  /* 贴图没到 → 登记等 flush；到货 → 立即 dress */
  function applyMat(mat, setName, opt, key) {
    if (!mat) return false;
    if (sets[setName]) {
      dress(mat, setName, opt);
      if (key === 'coverWood' || key === 'coverIron') state.patched.cover = 1;
      return true;                     // 计数由调用方（patchCastleProps / patchDecor）负责，避免重复累加
    }
    if (!mat.userData._texPend) {
      mat.userData._texPend = true;
      pendingMats.push({ mat: mat, set: setName, opt: opt, key: key });
    }
    return false;
  }

  /* ---------------- ① 塔 GLB ---------------- */
  function ruleFor(list, name) {
    for (let i = 0; i < list.length; i++) if (list[i].re.test(name)) return list[i];
    return null;
  }
  function patchTower(obj) {
    if (!obj) return 0;
    let n = 0;
    obj.traverse(function (o) {
      if (!o.isMesh || !o.material || !o.geometry) return;
      const m = o.material;
      const nm = (m.name || '') + '|' + (o.name || '');
      if (/Fire|Flame|Glow|Ice|Rune|Core/i.test(nm)) return;        // 发光/火焰件保持原材质
      const rule = ruleFor(TUNE.tower, m.name || o.name || nm);
      if (!rule) return;
      if (m.userData.texUp === rule.set) return;                      // 已贴过
      if (sets[rule.set]) {
        const tile = bboxH(o.geometry) / rule.perH;
        if (o.geometry.userData.texTile !== tile) { triUV(o.geometry, tile); o.geometry.userData.texTile = tile; }
        if (dress(m, rule.set, rule)) { n++; state.patched.towerMeshes++; }
      } else if (pendingTowers.indexOf(obj) < 0) {
        pendingTowers.push(obj);
      }
    });
    return n;
  }

  /* ---------------- ② 古堡道具（castle.js 拆好的 4 个网格） ---------------- */
  function patchCastleProps(root) {
    if (!root) return 0;
    let n = 0;
    for (const key in TUNE.prop) {
      const mesh = root.getObjectByName(key);
      if (!mesh || !mesh.material || mesh.material.userData.texUp === TUNE.prop[key].set) continue;
      if (applyMat(mesh.material, TUNE.prop[key].set, TUNE.prop[key], key)) { n++; state.patched.prop++; }
    }
    return n;
  }

  /* ---------------- ③ 石灯柱 InstancedMesh（GLB 无 UV → 补三平面 UV） ---------------- */
  function patchDecor(g) {
    if (!g || !g.children) return 0;
    let n = 0;
    g.children.forEach(function (im) {
      if (!im.isMesh || !im.material || !im.geometry) return;
      const m = im.material;
      if (m.userData && m.userData.texUp) return;
      if ((m.emissive && (m.emissive.r + m.emissive.g + m.emissive.b) > 0.05) || /glass/i.test((m.name || '') + (im.name || ''))) return;
      const rule = ruleFor(TUNE.decor, (m.name || '') + '|' + (im.name || ''));
      if (!rule) return;
      // 补 UV 与贴图到货解耦：先烘 UV（几何只有 POSITION/NORMAL），贴图到货后 flushPending 只补材质
      if (im.geometry.userData.texTile !== -rule.perH) {
        triUV(im.geometry, bboxH(im.geometry) / rule.perH);
        im.geometry.userData.texTile = -rule.perH;      // 负数标记：走 perH 规则
      }
      if (applyMat(m, rule.set, rule, im.name)) { n++; state.patched.decor++; }
    });
    return n;
  }

  /* ---------------- ④ 可破坏木箱（models.makeCover 调用） ---------------- */
  let _cover = null;
  function tintGray(g, k) {
    const n = g.attributes.position.count, col = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { col[i * 3] = k; col[i * 3 + 1] = k; col[i * 3 + 2] = k; }
    g.setAttribute('color', new T.BufferAttribute(col, 3));
    return g;
  }
  function coverAssets() {
    if (_cover) return _cover;
    const woodParts = [], ironParts = [];
    function bx(arr, w, h, d, x, y, z, k) {
      const g = new T.BoxGeometry(w, h, d);
      g.translate(x, y, z);
      if (k != null) tintGray(g, k);
      arr.push(g);
    }
    // 与旧版 makeCover 同尺寸：箱体 1.5×1.3×1.5 + 上下两道木箍 + 四角铁包角
    bx(woodParts, 1.5, 1.3, 1.5, 0, 0.65, 0, 1.0);
    bx(woodParts, 1.56, 0.16, 1.56, 0, 0.2, 0, 0.52);
    bx(woodParts, 1.56, 0.16, 1.56, 0, 1.12, 0, 0.52);
    [[-0.7, 0.7], [0.7, 0.7], [-0.7, -0.7], [0.7, -0.7]].forEach(function (p) { bx(ironParts, 0.18, 1.36, 0.18, p[0], 0.66, p[1], null); });

    const woodGeo = T.mergeGeometries(woodParts, false);
    const ironGeo = T.mergeGeometries(ironParts, false);
    triUV(woodGeo, 0.95);
    triUV(ironGeo, 0.45);
    const matWood = new T.MeshStandardMaterial({ name: 'coverWood', vertexColors: true, roughness: 0.88, metalness: 0.02 });
    const matIron = new T.MeshStandardMaterial({ name: 'coverIron', roughness: 0.7, metalness: 0.42 });
    matWood.color.setRGB(TUNE.cover.wood.gain[0], TUNE.cover.wood.gain[1], TUNE.cover.wood.gain[2]);
    matIron.color.setRGB(TUNE.cover.iron.gain[0], TUNE.cover.iron.gain[1], TUNE.cover.iron.gain[2]);
    _cover = { wood: woodGeo, iron: ironGeo, matWood: matWood, matIron: matIron };
    applyMat(matWood, 'wood', TUNE.cover.wood, 'coverWood');
    applyMat(matIron, 'metalDark', TUNE.cover.iron, 'coverIron');
    return _cover;
  }

  /* ---------------- 加载 & 调度 ---------------- */
  function flushPending() {
    for (let i = pendingMats.length - 1; i >= 0; i--) {
      const it = pendingMats[i];
      if (!sets[it.set]) continue;
      dress(it.mat, it.set, it.opt);
      it.mat.userData._texPend = false;
      pendingMats.splice(i, 1);
      if (it.key === 'coverWood' || it.key === 'coverIron') state.patched.cover++;
      else if (TUNE.prop[it.key]) state.patched.prop++;
      else if (/^DecorLamp_/.test(it.key || '')) state.patched.decor++;
    }
    // 塔 GLB 先到、贴图后到的补丁
    for (let i = pendingTowers.length - 1; i >= 0; i--) {
      const before = state.patched.towerMeshes;
      patchTower(pendingTowers[i]);
      if (state.patched.towerMeshes > before) pendingTowers.splice(i, 1);
    }
    state.patched.cover = _cover && _cover.matWood.userData.texUp ? 1 : 0;
  }

  function loadSet(name, base) {
    return Promise.all([
      loadTex(base + '/albedo.jpg', true), loadTex(base + '/normal.jpg', false), loadTex(base + '/rough.jpg', false)
    ]).then(function (ts) {
      sets[name] = { albedo: ts[0], normal: ts[1], rough: ts[2] };
      state.loaded.push(name);
    });
  }

  function patchScene(sc) {
    sc = sc || scene; if (!sc) return 0;
    let n = 0;
    const cr = sc.getObjectByName('CastleRoot');
    if (cr) n += patchCastleProps(cr);
    const dl = sc.getObjectByName('DecorLamps');
    if (dl) n += patchDecor(dl);
    return n;
  }

  function loadAll() {
    const go = function () {
      const names = Object.keys(SET_FILES);
      Promise.all(names.map(function (n) {
        return loadSet(n, SET_FILES[n]).catch(function (e) {
          // 单套失败不拖累其它套（例如 file:// 下全部失败 → loaded=[]，材质原样）
          console.warn('[MatUp] 贴图套装加载失败 ' + n + ': ' + (e && e.message || e));
        });
      })).then(function () {
        flushPending();
        state.err = state.loaded.length ? null : 'no texture set loaded';
        const tries = [0, 600, 1800, 4000];
        tries.forEach(function (ms) { setTimeout(function () { try { patchScene(); } catch (e) {} }, ms); });
        console.log('[MatUp] 贴图套装 ' + state.loaded.join(',') + ' | patched ' + JSON.stringify(state.patched));
      });
    };
    // T49：file:// 下先等 assets/tex/texpack.js（pbr.js 里定义的注入器）到货，再按 data URL 读贴图
    if (window.ensureTexPack) window.ensureTexPack(go); else go();
  }

  function init(sc, rd) {
    scene = sc; renderer = rd;
    try { maxAniso = Math.min(8, rd.capabilities.getMaxAnisotropy() || 4); } catch (e) { maxAniso = 4; }
    loadAll();
  }

  function info() {
    return {
      loaded: state.loaded.slice(), texPack: !!window.__TEX, patched: {
        towerMeshes: state.patched.towerMeshes, prop: state.patched.prop, decor: state.patched.decor, cover: state.patched.cover
      }, err: state.err
    };
  }

  window.MatUp = {
    init: init, patchTower: patchTower, patchScene: patchScene, patchDecor: patchDecor,
    coverAssets: coverAssets, info: info, tune: TUNE
  };
})();