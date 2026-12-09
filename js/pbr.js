/* js/pbr.js —— 场景写实化 B 路线（2026-12-18）
 * 1) Radiance .hdr 解析（lib/three.global.js 里没有 RGBELoader / EXRLoader，自带一个精简解析器）
 *    → HalfFloat DataTexture → PMREMGenerator 生成 IBL 环境贴图 → scene.environment
 *    → 同一张全景图做 scene.background（第 1 关古堡夜景；第 2/3 关交出背景，让关卡自己的天穹接管）
 * 2) 给 Castle 的墙体 / 地面台座材质换上 ambientCG CC0 的 PBR 三张图（albedo 已烘 AO + normal + roughness）
 * 3) 任何一步失败都静默退回 P0/P1 状态（canvas 贴图 + 程序化夜空），不阻塞游戏启动
 * 提供 window.Pbr：init(scene, renderer) / setStage(decor) / reapply() / info()
 */
(function () {
  const T = window.THREE;
  if (!T) return;

  /* 调参集中在这里：gain 是线性空间补偿（原 canvas 贴图按线性读、偏亮；新 albedo 是真实线性亮度，需乘回去）
     v2（探针 p1~p4 实测：墙 0.506→目标≈0.32、地 0.217→目标≈0.15 后整体 ×0.40~0.55，并压红提蓝找回月光冷调） */
  const TUNE = {
    wallGain: [0.80, 0.92, 1.16], wallNormal: 1.15, wallRough: 1.0,
    floorGain: [0.95, 1.04, 1.24], floorNormal: 1.25, floorRough: 1.15,
    arenaGain: [1.75, 1.95, 2.45], arenaNormal: 1.0,
    envInt: 0.50, bgInt: 0.90, bgRotY: 0.0
  };

  let scene = null, renderer = null, maxAniso = 4;
  let stageDecor = false;                 // true = 第 2/3 关（古堡隐藏），HDRI 天空让位
  const hdri = { ready: false, tex: null, env: null };
  const sets = { wall: null, floor: null };
  const state = { mat: { wall: false, floor: false, arena: false }, err: null };

  /* ---------------- Radiance RGBE (.hdr) 解析 ---------------- */
  function parseHDR(ab) {
    const bytes = new Uint8Array(ab);
    let p = 0;
    function readLine() {
      let s = '';
      while (p < bytes.length) {
        const c = bytes[p++];
        if (c === 10) break;
        if (c !== 13) s += String.fromCharCode(c);
      }
      return s;
    }
    readLine();                                    // "#?RADIANCE" / "#?RGBE"
    let line = '';
    while (p < bytes.length) {
      line = readLine();
      if (line === '') break;                      // 头结束空行
    }
    const res = readLine().trim();
    const m = /^-Y\s+(\d+)\s+\+X\s+(\d+)$/.exec(res);
    if (!m) throw new Error('HDR 分辨率行无法识别: "' + res + '"');
    const h = parseInt(m[1], 10), w = parseInt(m[2], 10);
    const rgbe = new Uint8Array(w * h * 4);
    const scan = new Uint8Array(w * 4);
    for (let y = 0; y < h; y++) {
      if (w < 8 || w > 32767 || bytes[p] !== 2 || bytes[p + 1] !== 2 || (bytes[p + 2] & 0x80)) {
        rgbe.set(bytes.subarray(p, p + w * 4), y * w * 4);
        p += w * 4;
        continue;
      }
      p += 4;
      for (let c = 0; c < 4; c++) {
        let x = 0;
        while (x < w) {
          let cnt = bytes[p++];
          if (cnt > 128) {
            cnt -= 128;
            const v = bytes[p++];
            for (let k = 0; k < cnt; k++) scan[(x + k) * 4 + c] = v;
          } else {
            for (let k = 0; k < cnt; k++) scan[(x + k) * 4 + c] = bytes[p++];
          }
          x += cnt;
        }
      }
      rgbe.set(scan, y * w * 4);
    }
    const out = new Uint16Array(w * h * 4);
    const toH = T.DataUtils.toHalfFloat;
    for (let i = 0, n = w * h; i < n; i++) {
      const e = rgbe[i * 4 + 3];
      if (e === 0) continue;
      const f = Math.pow(2, e - 136);
      out[i * 4] = toH(rgbe[i * 4] * f);
      out[i * 4 + 1] = toH(rgbe[i * 4 + 1] * f);
      out[i * 4 + 2] = toH(rgbe[i * 4 + 2] * f);
      out[i * 4 + 3] = toH(1.0);
    }
    const tex = new T.DataTexture(out, w, h, T.RGBAFormat, T.HalfFloatType);
    tex.mapping = T.EquirectangularReflectionMapping;
    tex.minFilter = T.LinearFilter;
    tex.magFilter = T.LinearFilter;
    tex.generateMipmaps = false;
    tex.wrapS = T.RepeatWrapping;
    tex.wrapT = T.ClampToEdgeWrapping;
    tex.needsUpdate = true;
    return tex;
  }

  function b64ToBuf(s) {
    const bin = atob(s);
    const u8 = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
    return u8.buffer;
  }

  /* 优先用打包好的 base64（file:// 直开也能用，和 glbpack.js 同一思路），没有就走 XHR */
  function fetchHDR(url) {
    return new Promise(function (res, rej) {
      try {
        if (window.TD_HDRI_B64) { res(parseHDR(b64ToBuf(window.TD_HDRI_B64))); return; }
      } catch (e) { rej(e); return; }
      const xhr = new XMLHttpRequest();
      xhr.open('GET', url, true);
      xhr.responseType = 'arraybuffer';
      xhr.onload = function () {
        try {
          if ((xhr.status === 200 || xhr.status === 0) && xhr.response && xhr.response.byteLength > 1024) res(parseHDR(xhr.response));
          else rej(new Error('HTTP ' + xhr.status));
        } catch (e) { rej(e); }
      };
      xhr.onerror = function () { rej(new Error('network / file:// 受限')); };
      xhr.send();
    });
  }

  /* ---------------- PBR 贴图 ---------------- */
  /* T49：file:// 双击打开时 <img>/XHR 读同目录图片会被浏览器拦下 → 改走 assets/tex/texpack.js 的 data URL。
     只有 file:// 才注入这个 4.5MB 的脚本；http 下照旧直接按 url 读。 */
  let _texPackWaiters = null;
  function ensureTexPack(cb) {
    if (window.__TEX || location.protocol !== 'file:') { cb(); return; }
    if (_texPackWaiters) { _texPackWaiters.push(cb); return; }
    _texPackWaiters = [cb];
    const s = document.createElement('script');
    s.src = 'assets/tex/texpack.js?v=20261220t49';
    const done = function (ok) {
      const ws = _texPackWaiters || []; _texPackWaiters = null;
      console.log('[TexPack] ' + (ok ? 'ready keys=' + Object.keys(window.__TEX || {}).length : '加载失败，贴图维持原材质'));
      for (let i = 0; i < ws.length; i++) { try { ws[i](); } catch (e) {} }
    };
    s.onload = function () { done(true); };
    s.onerror = function () { done(false); };
    document.head.appendChild(s);
  }
  window.ensureTexPack = ensureTexPack;

  const texLoader = new T.TextureLoader();
  function cfgTex(t, srgb) {
    t.wrapS = t.wrapT = T.RepeatWrapping;
    if ('colorSpace' in t) t.colorSpace = srgb ? T.SRGBColorSpace : T.NoColorSpace;
    t.anisotropy = maxAniso;
    t.needsUpdate = true;
    return t;
  }
  function loadTex(url, srgb) {
    const packed = window.__TEX && window.__TEX[url];     // data URL（file:// 模式）；没有就用原 url
    return new Promise(function (res, rej) {
      texLoader.load(packed || url, function (t) { res(cfgTex(t, srgb)); }, undefined, function () { rej(new Error('load fail ' + url)); });
    });
  }

  function applySet(mat, set, gain, nrm, rough) {
    if (!mat || !set) return;
    mat.map = set.albedo;
    mat.normalMap = set.normal;
    if (mat.normalScale && mat.normalScale.set) mat.normalScale.set(nrm, nrm);
    mat.roughnessMap = set.rough;
    mat.roughness = rough;
    mat.metalness = 0.03;
    mat.color.setRGB(gain[0], gain[1], gain[2]);
    mat.needsUpdate = true;
  }

  function patchCastle() {
    if (!scene) return false;
    const root = scene.getObjectByName('CastleRoot');
    if (!root) return false;
    const wall = root.getObjectByName('castle');
    const floor = root.getObjectByName('castle_floor');
    if (wall && sets.wall) applySet(wall.material, sets.wall, TUNE.wallGain, TUNE.wallNormal, TUNE.wallRough);
    if (floor && sets.floor) applySet(floor.material, sets.floor, TUNE.floorGain, TUNE.floorNormal, TUNE.floorRough);
    state.mat.wall = !!(wall && sets.wall);
    state.mat.floor = !!(floor && sets.floor);
    console.log('[Pbr] 材质已替换: wall=' + state.mat.wall + ' floor=' + state.mat.floor);
    return true;
  }

  /* 世界三平面 UV（与 castle.js bakeUV 同一套算法）：arena 的盒子 UV 是逐面 0..1，直接套贴图会把一整张图压到一面墙上 */
  function bakeTriUV(geo, tile) {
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

  /* 竞技场矮墙（models.makeArena 的 staticMesh，共用 vmat）：克隆材质 → 三平面 UV → 换砌块石贴图 */
  function patchArena() {
    if (!scene) return false;
    const root = scene.getObjectByName('ArenaRoot');
    const mesh = root && root.userData && root.userData.staticMesh;
    if (!mesh || !sets.wall) return false;
    if (!mesh.userData.pbrUv) {
      bakeTriUV(mesh.geometry, 2.4);
      mesh.material = mesh.material.clone();     // vmat 是全模型共享的，绝不能就地改
      mesh.material.name = 'arenaStone';
      mesh.material.needsUpdate = true;
      mesh.userData.pbrUv = true;
    }
    applySet(mesh.material, sets.wall, TUNE.arenaGain, TUNE.arenaNormal, 1.0);
    mesh.material.metalness = 0.02;
    state.mat.arena = true;
    return true;
  }

  function patchAll() {
    const a = patchCastle();
    const b = patchArena();
    return a || b;
  }

  /* 运行期调参后重新套一遍（不重新加载贴图） */
  function reapply() {
    patchAll();
    if (scene && hdri.env) scene.environmentIntensity = TUNE.envInt;
    if (scene && hdri.ready) {
      scene.backgroundIntensity = TUNE.bgInt;
      if (scene.backgroundRotation && scene.backgroundRotation.isEuler) scene.backgroundRotation.y = TUNE.bgRotY;
    }
    return state;
  }

  function applySky() {
    if (!scene) return;
    const use = hdri.ready && !stageDecor;
    if (window.Scenery && Scenery.setHdriSky) Scenery.setHdriSky(use);
    if (use) {
      scene.background = hdri.tex;
      scene.backgroundIntensity = TUNE.bgInt;
      if (scene.backgroundRotation && scene.backgroundRotation.isEuler) scene.backgroundRotation.y = TUNE.bgRotY;
    } else if (scene.background && !scene.background.isColor) {
      scene.background = new T.Color(0x1a2c4a);
    }
  }

  function initHdri() {
    fetchHDR('assets/hdri/night_sky_1k.hdr').then(function (tex) {
      let env = null;
      try {
        const pm = new T.PMREMGenerator(renderer);
        env = pm.fromEquirectangular(tex);
        pm.dispose();
      } catch (e) { console.warn('[Pbr] PMREM 失败:', e && e.message || e); }
      hdri.tex = tex; hdri.env = env && env.texture; hdri.ready = true;
      if (scene && hdri.env) {
        scene.environment = hdri.env;
        scene.environmentIntensity = TUNE.envInt;
      }
      applySky();
      console.log('[Pbr] HDRI ok ' + tex.image.width + 'x' + tex.image.height + ' env=' + !!hdri.env);
    }).catch(function (e) {
      state.err = String(e && e.message || e);
      console.warn('[Pbr] HDRI 不可用，维持程序化夜空:', state.err);
    });
  }

  function initMaterials() {
    ensureTexPack(function () {      // file:// 下先等 texpack.js 到货；http 下直接放行
      Promise.all([
        loadTex('assets/tex/wall/albedo.jpg', true), loadTex('assets/tex/wall/normal.jpg', false), loadTex('assets/tex/wall/rough.jpg', false),
        loadTex('assets/tex/floor/albedo.jpg', true), loadTex('assets/tex/floor/normal.jpg', false), loadTex('assets/tex/floor/rough.jpg', false)
      ]).then(function (ts) {
        sets.wall = { albedo: ts[0], normal: ts[1], rough: ts[2] };
        sets.floor = { albedo: ts[3], normal: ts[4], rough: ts[5] };
        if (!patchAll()) setTimeout(patchAll, 800);   // 古堡/竞技场还没建好（极端时序）→ 稍后补一次
      }).catch(function (e) {
        state.err = String(e && e.message || e);
        console.warn('[Pbr] PBR 贴图加载失败，维持 canvas 贴图:', state.err);
      });
    });
  }

  function init(sc, rd) {
    scene = sc; renderer = rd;
    try { maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy() || 4); } catch (e) { maxAniso = 4; }
    // 错峰：等 Decor 的 GLB 路灯落定（glb 或 fallback，最多等 9 s）再解析 HDRI / 生成 PMREM / 拉贴图，
    // 否则低端机/软渲染上 HDRI 解析 + PMREM 会把主线程占住，把 Decor 的 3 s 超时顶穿
    (function waitDecor() {
      const t0 = Date.now();
      (function poll() {
        const st = window.Decor && window.Decor.info ? window.Decor.info() : null;
        if ((st && st.mode !== 'none') || Date.now() - t0 > 9000) {
          setTimeout(function () { try { initHdri(); } catch (e) { console.warn('[Pbr]', e); } }, 30);
          setTimeout(function () { try { initMaterials(); } catch (e) { console.warn('[Pbr]', e); } }, 350);
          return;
        }
        setTimeout(poll, 120);
      })();
    })();
  }

  /* 第 1 关（decor=null）用 HDRI 夜空；第 2/3 关（decor 有值）背景交还给关卡天穹 */
  function setStage(decor) {
    stageDecor = !!decor;
    applySky();
    if (sets.wall) patchArena();     // 切关时 arena 会重建，新 staticMesh 要重新贴
  }

  function info() {
    return {
      hdri: hdri.ready, env: !!hdri.env, mat: state.mat,
      envInt: scene ? scene.environmentIntensity : null,
      bgIsTex: !!(scene && scene.background && scene.background.isTexture),
      stageDecor: stageDecor, err: state.err,
      texPack: !!window.__TEX, w: state.mat.wall, f: state.mat.floor
    };
  }

  window.Pbr = { init: init, setStage: setStage, reapply: reapply, patchCastle: patchCastle, patchArena: patchArena, tune: TUNE, info: info, _parseHDR: parseHDR };
})();