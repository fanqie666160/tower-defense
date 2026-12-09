/* 场景装饰层（场景美化 P1）—— Sculta 建模的硬表面道具走 GLB 实例化进 three.js
   真源：art/sculta/*.sculta → art/sculta/*.glb → assets/decor/*.glb
   目前接管：四路路灯（20 根石灯柱，替换 models.makeArena 里旧版「球头棒灯」）
   任何一步失败（file:// 打开 / 文件缺失 / 解析异常）→ 自动退回程序化简版（老造型），不会没灯
   对外：window.Decor = { init(scene), takeLamps, info() } */
(function () {
  'use strict';
  const T = window.THREE;
  let scene = null;
  let lampRoot = null;
  let mode = 'none';            // 'glb' | 'fallback'
  let tris = 0;

  // 与 models.makeArena 旧路灯完全同一套坐标：四条路 × 5 根，距核心 8..40 m、横向偏 3.2 m
  function lampSlots() {
    const out = [];
    for (let i = 0; i < 4; i++) {
      const a = i / 4 * Math.PI * 2;
      for (let k = 0; k < 5; k++) {
        const d = 8 + k * 8;
        out.push({
          x: Math.cos(a) * d + Math.cos(a + Math.PI / 2) * 3.2,
          z: Math.sin(a) * d + Math.sin(a + Math.PI / 2) * 3.2
        });
      }
    }
    return out;
  }

  const _m = new T.Matrix4(), _q = new T.Quaternion(), _s = new T.Vector3(1, 1, 1), _p = new T.Vector3();

  function isEmissive(mat) {
    return !!(mat && mat.emissive && (mat.emissive.r + mat.emissive.g + mat.emissive.b) > 0.05);
  }

  // Sculta GLB → 每个材质件一条 InstancedMesh（20 个实例）：GLB 是 3 个网格（stone / iron / glass）
  function buildFromGLTF(gltf) {
    const src = gltf.scene || gltf.scenes[0];
    src.updateMatrixWorld(true);
    const slots = lampSlots();
    const group = new T.Group();
    group.name = 'DecorLamps';
    let tri = 0;
    src.traverse(function (o) {
      if (!o.isMesh) return;
      const geo = o.geometry;
      const mat = o.material && o.material.clone ? o.material.clone() : o.material;
      if (mat) {
        // 夜景没有环境贴图：金属度过高会发黑，压到 0.35 以下；粗糙度留一点高光
        if (mat.metalness != null) mat.metalness = Math.min(mat.metalness, 0.35);
        if (mat.roughness != null) mat.roughness = Math.max(mat.roughness, 0.42);
        // 灯窗：保住自发光强度（过 bloom 阈值 0.80 才会真的"亮起来"）
        if (isEmissive(mat)) mat.emissiveIntensity = Math.max(mat.emissiveIntensity || 1, 2.4);
      }
      const im = new T.InstancedMesh(geo, mat, slots.length);
      im.name = 'DecorLamp_' + (o.name || 'part');
      const world = o.matrixWorld.clone();
      for (let i = 0; i < slots.length; i++) {
        _p.set(slots[i].x, 0, slots[i].z);
        _q.identity();
        _m.compose(_p, _q, _s);
        _m.multiply(world);
        im.setMatrixAt(i, _m);
      }
      im.instanceMatrix.needsUpdate = true;
      const em = isEmissive(mat);
      im.castShadow = !em;
      im.receiveShadow = !em;
      im.frustumCulled = false;
      group.add(im);
      tri += ((geo.index ? geo.index.count : geo.attributes.position.count) / 3) * slots.length;
    });
    tris = Math.round(tri);
    return group;
  }

  // 兜底：老版球头棒灯（程序化）——GLB 加载不到时用它，保证画面和以前一致
  function buildFallback() {
    const slots = lampSlots();
    const group = new T.Group();
    group.name = 'DecorLampsFallback';
    const postMat = new T.MeshStandardMaterial({ color: 0x39465c, roughness: 0.8, metalness: 0.1 });
    const ballMat = new T.MeshStandardMaterial({ color: 0xffe6a0, emissive: 0xffb050, emissiveIntensity: 1.4, roughness: 0.5 });
    const ip = new T.InstancedMesh(new T.CylinderGeometry(0.1, 0.14, 2.4, 6), postMat, slots.length);
    const ib = new T.InstancedMesh(new T.SphereGeometry(0.22, 8, 6), ballMat, slots.length);
    for (let i = 0; i < slots.length; i++) {
      _m.makeTranslation(slots[i].x, 1.2, slots[i].z); ip.setMatrixAt(i, _m);
      _m.makeTranslation(slots[i].x, 2.5, slots[i].z); ib.setMatrixAt(i, _m);
    }
    ip.instanceMatrix.needsUpdate = true;
    ib.instanceMatrix.needsUpdate = true;
    ip.castShadow = true; ip.receiveShadow = true;
    group.add(ip); group.add(ib);
    tris = 40 * slots.length;
    return group;
  }

  function mountFallback(why) {
    if (lampRoot || !scene) return;
    lampRoot = buildFallback();
    scene.add(lampRoot);
    mode = 'fallback';
    console.warn('[Decor] lamps=fallback (' + why + ')');
  }

  // T49：file:// 双击打开时浏览器禁 fetch，灯柱 GLB 改走 js/glbpack.js 的内置 base64（key: decor_lantern）
  function loadLampGLTF(onLoad, onErr) {
    if (location.protocol === 'file:' && window.Models && window.Models.ensureGLBPack) {
      window.Models.ensureGLBPack(function (ok) {
        const buf = ok && window.Models.glbKeyBuf ? window.Models.glbKeyBuf('decor_lantern') : null;
        if (!buf) { onErr(new Error('glbpack 缺 decor_lantern')); return; }
        try { new T.GLTFLoader().parse(buf, '', onLoad, onErr); } catch (e) { onErr(e); }
      });
      return;
    }
    new T.GLTFLoader().load('assets/decor/lantern_post.glb', onLoad, undefined, onErr);
  }

  function load() {
    if (!T.GLTFLoader) { mountFallback('no GLTFLoader'); return; }
    let done = false;
    // B 路线：HDRI 解析/PMREM 已在 js/pbr.js 里排到 Decor 落定之后，这里 3 s→8 s 只是低端机余量
    // T49：file:// 下要等 46MB 的 glbpack.js 注入 + 解析，余量放宽到 25 s
    const waitMs = location.protocol === 'file:' ? 25000 : 8000;
    const timer = setTimeout(function () { if (!done) { done = true; mountFallback('timeout'); } }, waitMs);
    try {
      loadLampGLTF(function (gltf) {
        if (done) return; done = true; clearTimeout(timer);
        try {
          lampRoot = buildFromGLTF(gltf);
          scene.add(lampRoot);
          // 第二轮：石灯柱 GLB 无 UV、纯色材质 → js/texup.js 补三平面 UV + 石材/铁件贴图（失败不影响灯）
          if (window.MatUp && window.MatUp.patchDecor) { try { window.MatUp.patchDecor(lampRoot); } catch (e) {} }
          mode = 'glb';
          console.log('[Decor] lamps=GLB x20 tris=' + tris);
        } catch (e) { mountFallback('build:' + e.message); }
      }, undefined, function () {
        if (done) return; done = true; clearTimeout(timer);
        mountFallback('load fail');
      });
    } catch (e) {
      if (!done) { done = true; clearTimeout(timer); mountFallback(e.message); }
    }
  }

  function init(sc) {
    scene = sc;
    if (!scene || lampRoot) return;
    load();
  }

  window.Decor = { init: init, takeLamps: true, info: function () { return { mode: mode, tris: tris }; } };
})();