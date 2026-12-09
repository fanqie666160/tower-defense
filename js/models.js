/* 程序化精细模型 + 顶点色烘焙合批
   每个敌人/塔压到 1~2 个 draw call，保留造型细节 */
(function () {
  const T = window.THREE;

  // 共享材质：顶点色，静态模型用
  // P16：原 0.62/0.18 在"怪走到玩家手电近距离"时会整块镜面过曝，再叠 bloom 直接糊成白方块，
  // 完全看不出造型。压高 roughness、几乎去掉金属度后，近看仍是本体颜色。
  const vmat = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.86, metalness: 0.03 });
  const vmatGlow = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.35, metalness: 0.35, emissive: 0x000000 });
  // 第一人称武器专用材质：夜景环境光很弱，纯顶点色会糊进背景。
  // 配合 main.js 里挂在相机上的武器补光，保证轮廓可辨且颜色不被洗掉
  const vmatWeapon = new T.MeshStandardMaterial({
    vertexColors: true, roughness: 0.34, metalness: 0.42,
    emissive: 0x161e2a, emissiveIntensity: 0.6
  });
  // T27：写实向武器材质分组。一块材质打天下会把木托和钢机匣打成同一种"塑料"，
  // 拆成钢（高光锐）/ 木（哑光暖）/ 胶木（粗糙暗）三套后，同一把枪才有材质层次。
  // T27：程序化材质贴图（不引入外部资源）。木纹 / 金属微噪走 map 通道，与顶点色相乘。
  // ExtrudeGeometry 的 UV 就是侧廓坐标，所以木纹天然顺枪身走，不用手摆 UV。
  function makeWoodTex() {
    const cv = document.createElement('canvas'); cv.width = cv.height = 256;
    const g = cv.getContext('2d');
    g.fillStyle = '#ffffff'; g.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 88; i++) {
      g.strokeStyle = 'rgba(58,28,10,' + (0.03 + Math.random() * 0.10).toFixed(3) + ')';
      g.lineWidth = 0.6 + Math.random() * 2.4;
      let y = Math.random() * 256;
      g.beginPath(); g.moveTo(0, y);
      for (let x = 0; x <= 256; x += 16) { y += (Math.random() - 0.5) * 2.4; g.lineTo(x, y); }
      g.stroke();
    }
    for (let k = 0; k < 3; k++) {                       // 木节
      const cx = Math.random() * 256, cy = Math.random() * 256;
      for (let r = 2; r < 15; r += 2) {
        g.strokeStyle = 'rgba(48,22,8,0.06)'; g.lineWidth = 1.3;
        g.beginPath(); g.ellipse(cx, cy, r * 2.6, r * 0.8, 0, 0, Math.PI * 2); g.stroke();
      }
    }
    const t = new T.CanvasTexture(cv);
    t.wrapS = t.wrapT = T.RepeatWrapping;
    t.repeat.set(2.6, 2.6);
    t.colorSpace = T.SRGBColorSpace;
    t.anisotropy = 4;
    return t;
  }
  function makeMetalTex() {
    const cv = document.createElement('canvas'); cv.width = cv.height = 128;
    const g = cv.getContext('2d');
    g.fillStyle = '#ffffff'; g.fillRect(0, 0, 128, 128);
    for (let i = 0; i < 900; i++) {                     // 细砂粒
      g.fillStyle = 'rgba(0,0,0,' + (0.02 + Math.random() * 0.05).toFixed(3) + ')';
      g.fillRect(Math.random() * 128, Math.random() * 128, 1, 1);
    }
    for (let i = 0; i < 26; i++) {                      // 拉丝
      g.strokeStyle = 'rgba(0,0,0,' + (0.015 + Math.random() * 0.04).toFixed(3) + ')';
      g.lineWidth = 0.7;
      const y = Math.random() * 128;
      g.beginPath(); g.moveTo(0, y); g.lineTo(128, y + (Math.random() - 0.5) * 3); g.stroke();
    }
    const t = new T.CanvasTexture(cv);
    t.wrapS = t.wrapT = T.RepeatWrapping;
    t.repeat.set(7, 7);
    t.colorSpace = T.SRGBColorSpace;
    return t;
  }

  const vmatWeaponMetal = new T.MeshStandardMaterial({
    vertexColors: true, roughness: 0.34, metalness: 0.38,
    map: makeMetalTex(), emissive: 0x121821, emissiveIntensity: 0.5
  });
  const vmatWeaponWood = new T.MeshStandardMaterial({
    vertexColors: true, roughness: 0.62, metalness: 0.05,
    map: makeWoodTex(), emissive: 0x1a140e, emissiveIntensity: 0.5
  });
  const vmatWeaponRubber = new T.MeshStandardMaterial({
    vertexColors: true, roughness: 0.84, metalness: 0.02,
    emissive: 0x10141a, emissiveIntensity: 0.45
  });
  // T28：手套面料（斜纹布 + 磨白点），同样走 canvas 现画，不引外部资源
  function makeGloveTex() {
    const cv = document.createElement('canvas'); cv.width = cv.height = 128;
    const g = cv.getContext('2d');
    g.fillStyle = '#ffffff'; g.fillRect(0, 0, 128, 128);
    for (let y = -2; y < 128; y += 3) {
      g.strokeStyle = 'rgba(0,0,0,' + (0.05 + Math.random() * 0.05).toFixed(3) + ')';
      g.lineWidth = 1.2;
      g.beginPath(); g.moveTo(0, y); g.lineTo(128, y + 2); g.stroke();
    }
    for (let i = 0; i < 800; i++) {
      g.fillStyle = 'rgba(255,255,255,' + (0.04 + Math.random() * 0.07).toFixed(3) + ')';
      g.fillRect(Math.random() * 128, Math.random() * 128, 1, 1);
    }
    const t = new T.CanvasTexture(cv);
    t.wrapS = t.wrapT = T.RepeatWrapping;
    t.repeat.set(9, 9);
    t.colorSpace = T.SRGBColorSpace;
    return t;
  }
  // T40：夜景里手套是一坨黑影 —— 提亮靠 emissive 而不是提 roughness，
  // 降 roughness 会让布料出塑料高光。0.78 + 弱高光刚好有"织物被侧光照到"的层次。
  // emissive 别推太高：推满整只手亮度均匀，四指会糊成一团白，分不出指缝。
  // T45：手套本体改成战术手套的织物（沙褐 + 细密编织）。emissive 从冷灰蓝
  // 0x39424e 换成中性偏暖 0x33302a —— 冷蓝 emissive 会把沙色织物染成灰紫，
  // 看着像医用手套。
  const vmatWeaponGlove = new T.MeshStandardMaterial({
    vertexColors: true, roughness: 0.72, metalness: 0.03,
    map: makeGloveTex(), emissive: 0x33302a, emissiveIntensity: 0.8
  });
  // P12：玩家第一视角的手要和"另一个玩家"（重甲兵）同一套形体语言 ——
  // 参数直接照搬队友的 allyArmor / allySuit：深灰复合甲、微金属、青绿冷光。
  // glove 那套是沙褐皮革战术手套，和重甲兵的冷灰完全不搭，第一视角一抬枪就露馅。
  const vmatWeaponArmor = new T.MeshStandardMaterial({
    vertexColors: true, roughness: 0.76, metalness: 0.12,
    map: makeGloveTex(), emissive: 0x07171b, emissiveIntensity: 0.22
  });
  // 指节 / 前臂的青色光带（重甲兵的识别色，夜景里唯一能看清的结构线）
  const vmatWeaponGlow = new T.MeshStandardMaterial({
    vertexColors: true, roughness: 0.36, metalness: 0.0,
    emissive: 0x4fd8c0, emissiveIntensity: 1.15
  });
  // T45：真人皮肤材质。手和手臂不再是手套 —— 布料贴图换成"毛孔 + 极淡色斑"的皮肤贴图，
  // 三个关键点：
  //   ① roughness 0.62（不是布料的 0.78）：皮肤有一点油脂反光，太高就成了石膏。
  //   ② 皮肤是**半透**的（次表面散射），标准材质做不出来，用暖色 emissive 模拟 ——
  //      冷月光下的手如果只靠漫反射，暗面会发灰发紫，像塑料手。
  //   ③ emissive 不能照搬手套那个冷灰蓝 0x39424e，必须偏红棕（血色的透光）。
  function makeSkinTex() {
    const cv = document.createElement('canvas'); cv.width = cv.height = 256;
    const g = cv.getContext('2d');
    g.fillStyle = '#ffffff'; g.fillRect(0, 0, 256, 256);
    // 大块极淡色斑：真人皮肤从来不是一片均匀色
    for (let i = 0; i < 46; i++) {
      const x = Math.random() * 256, y = Math.random() * 256, r = 10 + Math.random() * 40;
      const grd = g.createRadialGradient(x, y, 0, x, y, r);
      grd.addColorStop(0, Math.random() < 0.5 ? 'rgba(255,238,230,0.10)' : 'rgba(224,202,192,0.10)');
      grd.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = grd; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill();
    }
    // 毛孔：暖色细点 + 少量提亮点，1px 就够，密度控制在"脏"和"均匀"之间
    for (let i = 0; i < 4200; i++) {
      const a = 0.03 + Math.random() * 0.05;
      g.fillStyle = Math.random() < 0.55
        ? 'rgba(124,84,62,' + a.toFixed(3) + ')'
        : 'rgba(255,255,255,' + a.toFixed(3) + ')';
      g.fillRect(Math.random() * 256, Math.random() * 256, 1, 1);
    }
    const t = new T.CanvasTexture(cv);
    t.wrapS = t.wrapT = T.RepeatWrapping;
    t.repeat.set(4.5, 4.5);
    t.colorSpace = T.SRGBColorSpace;
    t.anisotropy = 4;
    return t;
  }
  const vmatWeaponSkin = new T.MeshStandardMaterial({
    vertexColors: true, roughness: 0.62, metalness: 0.0,
    map: makeSkinTex(), emissive: 0x2a1e16, emissiveIntensity: 0.22
  });
  // T45：硬指节护片（TPr / 橡胶）。低 roughness 才有橡胶那种"闷光"，
  // 不能给金属度 —— 一给就成塑料片。无贴图，纯色 + 顶点色。
  const vmatWeaponPad = new T.MeshStandardMaterial({
    vertexColors: true, roughness: 0.44, metalness: 0.04,
    emissive: 0x141518, emissiveIntensity: 0.5
  });
  // T45：作战服袖。迷彩布贴图（沙/军绿斑块），粗糙度拉满 ——
  // 袖子一反光就成雨衣。
  function makeCamoTex() {
    const cv = document.createElement('canvas'); cv.width = cv.height = 128;
    const g = cv.getContext('2d');
    g.fillStyle = '#ffffff'; g.fillRect(0, 0, 128, 128);
    const tints = ['rgba(0,0,0,0.07)', 'rgba(0,0,0,0.04)', 'rgba(255,255,255,0.04)', 'rgba(0,0,0,0.10)'];
    for (let i = 0; i < 46; i++) {                  // 迷彩斑块：不规则的团
      g.fillStyle = tints[i % tints.length];
      const x = Math.random() * 128, y = Math.random() * 128, r = 5 + Math.random() * 16;
      g.beginPath();
      for (let a = 0; a < 7; a++) {
        const th = a / 7 * Math.PI * 2, rr = r * (0.62 + Math.random() * 0.55);
        const px = x + Math.cos(th) * rr, py = y + Math.sin(th) * rr;
        if (a === 0) g.moveTo(px, py); else g.lineTo(px, py);
      }
      g.closePath(); g.fill();
    }
    for (let i = 0; i < 1600; i++) {                // 织物噪点
      g.fillStyle = 'rgba(0,0,0,' + (0.02 + Math.random() * 0.04).toFixed(3) + ')';
      g.fillRect(Math.random() * 128, Math.random() * 128, 1, 1);
    }
    const t = new T.CanvasTexture(cv);
    t.wrapS = t.wrapT = T.RepeatWrapping;
    t.repeat.set(6, 6);
    t.colorSpace = T.SRGBColorSpace;
    return t;
  }
  // P11：队友作战服贴图。枪械那张迷彩只有 7% 的暗斑，扑在 0.5m 的躯干上等于纯色；
  // 这张把对比拉到 34%，再叠三道织带压线 —— 侧面走过时能看出是“穿着装备的人”。
  function makeSuitTex() {
    const cv = document.createElement('canvas'); cv.width = cv.height = 128;
    const g = cv.getContext('2d');
    g.fillStyle = '#ffffff'; g.fillRect(0, 0, 128, 128);
    const tints = ['rgba(0,0,0,0.34)', 'rgba(0,0,0,0.18)', 'rgba(255,255,255,0.10)', 'rgba(0,0,0,0.28)'];
    for (let i = 0; i < 26; i++) {                 // 大块迷彩
      g.fillStyle = tints[i % tints.length];
      const x = Math.random() * 128, y = Math.random() * 128, r = 12 + Math.random() * 26;
      g.beginPath();
      for (let a = 0; a < 6; a++) {
        const th = a / 6 * Math.PI * 2, rr = r * (0.55 + Math.random() * 0.5);
        const px = x + Math.cos(th) * rr, py = y + Math.sin(th) * rr;
        if (a === 0) g.moveTo(px, py); else g.lineTo(px, py);
      }
      g.closePath(); g.fill();
    }
    g.strokeStyle = 'rgba(0,0,0,0.26)'; g.lineWidth = 2;   // 织带压线
    for (const y of [34, 64, 94]) { g.beginPath(); g.moveTo(6, y); g.lineTo(122, y); g.stroke(); }
    g.strokeStyle = 'rgba(255,255,255,0.10)'; g.lineWidth = 1;
    for (const y of [37, 67, 97]) { g.beginPath(); g.moveTo(6, y); g.lineTo(122, y); g.stroke(); }
    for (let i = 0; i < 2200; i++) {              // 织物噪点
      g.fillStyle = 'rgba(0,0,0,' + (0.03 + Math.random() * 0.05).toFixed(3) + ')';
      g.fillRect(Math.random() * 128, Math.random() * 128, 1, 1);
    }
    const t = new T.CanvasTexture(cv);
    t.wrapS = t.wrapT = T.RepeatWrapping;
    t.repeat.set(2, 2);
    t.colorSpace = T.SRGBColorSpace;
    return t;
  }

  const vmatWeaponUniform = new T.MeshStandardMaterial({
    vertexColors: true, roughness: 0.9, metalness: 0.0,
    map: makeCamoTex(), emissive: 0x14160f, emissiveIntensity: 0.30
  });
  // T29：晶石材质。不透明紫会把水晶看成塑料棒 —— 半透明 + 自发光 + 平面着色
  // 才有"内部有光、棱面各自反光"的晶体感。
  const vmatWeaponCrystal = new T.MeshStandardMaterial({
    vertexColors: true, roughness: 0.14, metalness: 0.10,
    emissive: 0x2e1d78, emissiveIntensity: 1.0,
    transparent: true, opacity: 0.88, flatShading: true
  });
  const WEAPON_MATS = {
    metal: vmatWeaponMetal, wood: vmatWeaponWood,
    rubber: vmatWeaponRubber, glove: vmatWeaponGlove,
    handArmor: vmatWeaponArmor, handGlow: vmatWeaponGlow,
    skin: vmatWeaponSkin, glovePad: vmatWeaponPad, uniform: vmatWeaponUniform,
    crystal: vmatWeaponCrystal,
    // P11：队友专用两桶 —— 作战服（强对比迷彩）与复合材料护甲（哑光，不是不锈钢）
    allySuit: new T.MeshStandardMaterial({
      vertexColors: true, roughness: 0.94, metalness: 0.0,
      map: makeSuitTex(), emissive: 0x0b2a2e, emissiveIntensity: 0.30
    }),
    allyArmor: new T.MeshStandardMaterial({
      vertexColors: true, roughness: 0.72, metalness: 0.16,
      map: makeMetalTex(), emissive: 0x111820, emissiveIntensity: 0.34
    })
  };

  function box(w, h, d, color, x, y, z, rx, ry, rz) {
    const m = new T.Mesh(new T.BoxGeometry(w, h, d), vmat);
    m.position.set(x || 0, y || 0, z || 0);
    if (rx || ry || rz) m.rotation.set(rx || 0, ry || 0, rz || 0);
    m.userData.color = color;
    return m;
  }
  function sph(r, color, x, y, z, seg) {
    const m = new T.Mesh(new T.SphereGeometry(r, seg || 8, (seg || 8) - 2), vmat);
    m.position.set(x || 0, y || 0, z || 0);
    m.userData.color = color;
    return m;
  }
  function cyl(rt, rb, h, color, x, y, z, seg) {
    const m = new T.Mesh(new T.CylinderGeometry(rt, rb, h, seg || 8), vmat);
    m.position.set(x || 0, y || 0, z || 0);
    m.userData.color = color;
    return m;
  }

  // 把 group 内所有网格烘焙成单个顶点色网格
  // bright：顶点色亮度倍数（第一人称武器用 >1，把它从暗背景里提出来）
  function collapseInto(group, bright) {
    const k = bright || 1;
    group.updateMatrixWorld(true);
    const inv = new T.Matrix4().copy(group.matrixWorld).invert();
    const buckets = new Map();          // matKey → 几何数组（T27：一个模型可拆多套材质）
    const list = [];
    group.traverse(o => { if (o.isMesh) list.push(o); });
    for (const o of list) {
      let key = 'default';
      for (let q = o; q && q !== group; q = q.parent) {
        if (q.userData && q.userData.matKey) { key = q.userData.matKey; break; }
      }
      const g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
      const hex = o.userData.color != null ? o.userData.color : (o.material && o.material.color ? o.material.color.getHex() : 0xffffff);
      const c = new T.Color(hex);
      const n = g.attributes.position.count;
      const arr = new Float32Array(n * 3);
      // T27：木件叠一层沿枪身走向的"木纹"，钢件叠极轻微色噪。
      // 大块平面只靠光照会死平，一点点顶点色起伏就能把它从"塑料块"里救出来。
      const isWood = key === 'wood', amp = isWood ? 0.11 : 0.035;
      for (let i = 0; i < n; i++) {
        const px = g.attributes.position.getX(i), py = g.attributes.position.getY(i), pz = g.attributes.position.getZ(i);
        const w = isWood
          ? 1 + amp * Math.sin(pz * 52 + py * 11) + 0.05 * Math.sin(pz * 15 - py * 5)
          : 1 + amp * Math.sin(pz * 96 + py * 34) * Math.cos(px * 60);
        arr[i * 3] = Math.min(1, c.r * k * w);
        arr[i * 3 + 1] = Math.min(1, c.g * k * w);
        arr[i * 3 + 2] = Math.min(1, c.b * k * w);
      }
      g.setAttribute('color', new T.BufferAttribute(arr, 3));
      const mat4 = new T.Matrix4().multiplyMatrices(inv, o.matrixWorld);
      g.applyMatrix4(mat4);
      // 清理非通用属性，保证 merge 成功
      for (const k of Object.keys(g.attributes)) {
        if (k !== 'position' && k !== 'normal' && k !== 'uv' && k !== 'color') g.deleteAttribute(k);
      }
      if (!buckets.has(key)) buckets.set(key, []);
      buckets.get(key).push(g);
    }
    while (group.children.length) group.remove(group.children[0]);
    for (const [key, geos] of buckets) {
      if (!geos.length) continue;
      const merged = T.mergeGeometries(geos, false);
      merged.computeBoundingSphere();
      const mat = key === 'default'
        ? (k > 1 ? vmatWeapon : vmat)
        : (WEAPON_MATS[key] || (k > 1 ? vmatWeapon : vmat));
      const mesh = new T.Mesh(merged, mat);
      mesh.userData.baked = true;
      mesh.userData.matKey = key;          // T45：验收脚本按材质桶筛（只看手 / 只看枪）
      group.add(mesh);
    }
    return group;
  }

  // ===== 核心（25 部件 → 1 draw call）=====
  // ===== 核心 glb（能量核心；程序化版本作为回退）=====
  const coreGLB = { scene: null, ready: false, failed: false, loading: false };

  function makeCore() {
    const g = new T.Group();
    const s = new T.Group(); g.add(s);
    s.add(cyl(2.3, 2.7, 0.5, 0x2b3b55, 0, 0.25, 0, 10));
    s.add(cyl(1.9, 2.1, 0.4, 0x3d5573, 0, 0.65, 0, 10));
    s.add(cyl(1.15, 1.5, 2.2, 0x22334c, 0, 1.9, 0, 8));
    s.add(cyl(0.7, 0.9, 0.8, 0x4a6b8f, 0, 3.2, 0, 8));
    s.add(sph(0.55, 0x6ff0d0, 0, 3.85, 0, 12));
    s.add(cyl(0.16, 0.16, 1.4, 0x8ad8ff, 0, 4.7, 0, 6));
    s.add(sph(0.22, 0xffffff, 0, 5.4, 0, 8));
    for (let i = 0; i < 6; i++) {
      const a = i / 6 * Math.PI * 2;
      const x = Math.cos(a) * 2.35, z = Math.sin(a) * 2.35;
      s.add(box(0.42, 1.5, 0.42, 0x38506d, x, 1.0, z));
      s.add(box(0.55, 0.22, 0.55, 0x6ff0d0, x, 1.82, z));
      s.add(box(0.3, 0.3, 0.3, 0x22334c, x, 0.55, z));
      s.add(cyl(0.06, 0.06, 1.2, 0x4a6b8f, x * 1.12, 2.6, z * 1.12, 6));
    }
    collapseInto(s);
    g.userData.proc = s;            // 程序化主体，glb 挂上来后移除
    g.userData.coreLight = new T.PointLight(0x6ff0d0, 3.4, 30);
    g.userData.coreLight.position.set(0, 3.9, 0);
    g.add(g.userData.coreLight);
    // glb 已就绪就直接挂；否则加载完再挂（核心只建一次，不需要每帧守卫）
    if (coreGLB.ready) mountCoreGLB(g);
    else if (!coreGLB.failed && !coreGLB.loading && !/coreglb=0/.test(location.search) && T.GLTFLoader)
      loadCoreGLB('assets/core/core_energy.glb', function (ok) { if (ok) mountCoreGLB(g); });
    return g;
  }

  // ===== 法杖 glb（第一人称武器；glb 里杖头沿 +Z，转到 -Z 与原握持位姿对齐）=====
  const staffGLB = { scene: null, ready: false, failed: false, loading: false };
  // ===== 晶核长剑 glb（概念图 03；Blender 硬表面建模 tools/blender/build_longsword.py）=====
  // glb 里剑尖沿 +Z、握柄在 -Z；three 局部系 = (x, -y, -z)，rotation.x=-PI/2 后剑尖朝 -Z。
  const longswordGLB = { scene: null, ready: false, failed: false, loading: false };

  // 木杖从 Blender 导出来没有 UV，直接贴图无效。杖身近似圆柱，按局部坐标做一次
  // 圆柱展开（u=绕轴角度，v=轴向高度），木纹就天然顺着杖身走
  function cylUV(geo) {
    if (!geo || !geo.attributes || !geo.attributes.position) return;
    if (geo.userData.cylUV) return;
    const pos = geo.attributes.position;
    geo.computeBoundingBox();
    const bb = geo.boundingBox;
    const h = Math.max(0.0001, bb.max.y - bb.min.y);
    const uv = new Float32Array(pos.count * 2);
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
      uv[i * 2] = Math.atan2(x, z) / (Math.PI * 2) + 0.5;
      uv[i * 2 + 1] = (y - bb.min.y) / h;
    }
    geo.setAttribute('uv', new T.BufferAttribute(uv, 2));
    geo.userData.cylUV = true;
  }
  let _staffWoodTex = null;
  // 法杖专用木纹：比枪托那张对比更强（第一人称 0.5m 处，太淡的纹路等于没有），
  // 纹路沿 v 方向拉长，正好贴住杖身的生长方向
  function makeStaffWoodTex() {
    const cv = document.createElement('canvas'); cv.width = 256; cv.height = 512;
    const g = cv.getContext('2d');
    g.fillStyle = '#ffffff'; g.fillRect(0, 0, 256, 512);
    for (let i = 0; i < 130; i++) {
      const x0 = Math.random() * 256;
      g.strokeStyle = 'rgba(52,24,8,' + (0.07 + Math.random() * 0.24).toFixed(3) + ')';
      g.lineWidth = 0.8 + Math.random() * 3.4;
      g.beginPath(); g.moveTo(x0, 0);
      let x = x0;
      for (let y = 0; y <= 512; y += 24) { x += (Math.random() - 0.5) * 3.2; g.lineTo(x, y); }
      g.stroke();
    }
    for (let i = 0; i < 8; i++) {                       // 深色开裂 / 年轮暗带
      const x0 = Math.random() * 256;
      g.strokeStyle = 'rgba(28,11,3,0.50)'; g.lineWidth = 1.2 + Math.random() * 2.0;
      g.beginPath(); g.moveTo(x0, Math.random() * 140);
      let x = x0;
      for (let y = 0; y <= 300; y += 26) { x += (Math.random() - 0.5) * 2.4; g.lineTo(x, y + Math.random() * 70); }
      g.stroke();
    }
    for (let i = 0; i < 5; i++) {                       // 木节
      const cx = Math.random() * 256, cy = Math.random() * 512;
      for (let r = 3; r < 18; r += 3) {
        g.strokeStyle = 'rgba(38,16,5,0.13)'; g.lineWidth = 1.6;
        g.beginPath(); g.ellipse(cx, cy, r * 1.5, r * 3.2, 0, 0, Math.PI * 2); g.stroke();
      }
    }
    const t = new T.CanvasTexture(cv);
    t.wrapS = t.wrapT = T.RepeatWrapping;
    t.colorSpace = T.SRGBColorSpace;
    t.anisotropy = 4;
    t.repeat.set(1, 4);
    return t;
  }

  // ===== glb 读取：file:// 双击打开时浏览器禁 fetch，模型改走 js/glbpack.js 的 base64 =====
  // T49：glbpack.js 是异步 <script> 注入的。旧写法在脚本到货前就 loader.load(url) 抢跑，file:// 下被 CORS 拦下
  // 并留下 failed=true 的永久标记 → 几乎全部模型回退程序化。现在 file:// 下不再抢跑：请求先排队，pack 到货
  // 后统一解析；pack 里没有的 key（或 pack 本身加载失败）才回退 url 走一次（失败→程序化）。
  const GLBPACK = { ready: false, loading: false, tried: false, settled: false };
  const GLB_WAIT = [];          // 等 pack 到货的排队请求
  const GLBPACK_CBS = [];       // ensureGLBPack 回调队列（脚本在下载时其它调用方挂进来）
  function b64ToBuf(s) {
    const bin = atob(s), n = bin.length, u = new Uint8Array(n);
    for (let i = 0; i < n; i++) u[i] = bin.charCodeAt(i);
    return u.buffer;
  }
  // 注意签名要和 GLTFLoader.load(url, onLoad, onProgress, onError) 对齐：
  // 少接一位 onError 会让失败静默、loading 永远卡住
  // noQueue（内部用）：pack 已落定后再进来，缺 key 就直接走 url，不再排队
  function loadGLBFile(key, url, onLoad, onProgress, onErr, noQueue) {
    const loader = new T.GLTFLoader();
    const packed = window.__GLB && window.__GLB[key];
    if (packed) {
      try { loader.parse(b64ToBuf(packed), '', onLoad, onErr); }
      catch (e) { if (onErr) onErr(e); }
      return;
    }
    if (location.protocol === 'file:' && !noQueue && !GLBPACK.settled) {
      GLB_WAIT.push({ key: key, url: url, onLoad: onLoad, onProgress: onProgress, onErr: onErr });
      ensureGLBPack();
      return;
    }
    loader.load(url, onLoad, onProgress, onErr);
  }
  function flushGLBWait() {
    const q = GLB_WAIT.splice(0, GLB_WAIT.length);
    for (let i = 0; i < q.length; i++) {
      const it = q[i];
      loadGLBFile(it.key, it.url, it.onLoad, it.onProgress, it.onErr, true);
    }
  }
  function ensureGLBPack(cb) {
    if (window.__GLB) { GLBPACK.ready = true; GLBPACK.settled = true; if (cb) cb(true); return; }
    if (location.protocol !== 'file:') { if (cb) cb(false); return; }   // http 直接读 glb，不用打包
    if (cb) GLBPACK_CBS.push(cb);
    if (GLBPACK.loading || GLBPACK.settled) return;
    GLBPACK.tried = true; GLBPACK.loading = true;
    const s = document.createElement('script');
    s.src = 'js/glbpack.js?v=20261220t49';
    s.onload = function () {
      GLBPACK.loading = false; GLBPACK.ready = true; GLBPACK.settled = true;
      console.log('[GLBPack] ready（file:// 模式，模型走内置数据）keys=' + (window.__GLB ? Object.keys(window.__GLB).length : 0));
      const cbs = GLBPACK_CBS.splice(0, GLBPACK_CBS.length);
      for (let i = 0; i < cbs.length; i++) { try { cbs[i](true); } catch (e) {} }
      flushGLBWait();
    };
    s.onerror = function () {
      GLBPACK.loading = false; GLBPACK.settled = true;
      console.warn('[GLBPack] 加载失败，将回退程序化模型');
      const cbs = GLBPACK_CBS.splice(0, GLBPACK_CBS.length);
      for (let i = 0; i < cbs.length; i++) { try { cbs[i](false); } catch (e) {} }
      flushGLBWait();
    };
    document.head.appendChild(s);
  }
  // 打包数据晚于首次尝试到货时，把曾经的失败标记清掉，让循环重试（T49 排队后一般用不上，留着兜底）
  function resetGLBLoads() {
    [staffGLB, longswordGLB, bossGLB, coreGLB, rifleGLB, scrapGLB, airTowerGLB, dropGLB].forEach(function (st) {
      if (st && !st.ready) st.failed = false;
    });
    for (const k in towerGLBS) { const st = towerGLBS[k]; if (st && !st.ready) st.failed = false; }
  }

  function loadStaffGLB(url, cb) {
    // 注意：这个函数在 render loop 里被每帧调用，ready 之后必须直接返回、不再触发 cb，
    // 否则回调里的 setWeaponModel 会把武器每帧重建一次
    if (staffGLB.ready || staffGLB.loading || staffGLB.failed) return;
    if (!T.GLTFLoader) { staffGLB.failed = true; if (cb) cb(null); return; }
    staffGLB.loading = true;
    loadGLBFile('staff', url, function (g) {
      const obj = g.scene;
      obj.traverse(function (o) {
        if (!o.isMesh) return;
        o.castShadow = false; o.receiveShadow = false;
        // clone 出来的实例共享这批 geometry：不标 shared 会在切武器时被 dispose 掉
        if (o.geometry) o.geometry.userData.shared = true;
        o.material = o.material.clone();
        const m = o.material;
        const n = (m.name || '') + '|' + (o.name || '');
        // Blender 里给的是线性色，直接搬进夜景会黑成剪影：按材质分流抬亮
        if (/Brass/i.test(n)) {
          m.color.multiplyScalar(1.55); m.metalness = 0.92; m.roughness = 0.26;
          m.emissive.setHex(0x120c04); m.emissiveIntensity = 0.36;
        } else if (/Crystal/i.test(n)) {
          m.color.multiplyScalar(1.75); m.roughness = 0.30; m.metalness = 0.16;
          m.emissive.setHex(0x3d1c72); m.emissiveIntensity = 0.92;
        } else if (/Glow/i.test(n)) {
          m.emissive.setHex(0x6a35c8); m.emissiveIntensity = 1.7;
        } else if (/Ebony|Iron/i.test(n)) {
          // 黑铁花萼：金属感靠反射给，不能贴木纹
          m.color.multiplyScalar(1.30); m.metalness = 0.58; m.roughness = 0.42;
          m.emissive.setHex(0x070708); m.emissiveIntensity = 0.30;
        } else if (/Leather|Vine/i.test(n)) {
          m.color.multiplyScalar(1.22); m.roughness = 0.84; m.metalness = 0.00;
          m.emissive.setHex(0x070b05); m.emissiveIntensity = 0.24;
        } else {
          m.color.multiplyScalar(0.72); m.roughness = 0.56; m.metalness = 0.16;
          m.emissive.setHex(0x0a0603); m.emissiveIntensity = 0.22;
          // 木纹：沿杖身展开 UV + 专用强对比木纹图，压暗的同时给出材质层次
          if (!_staffWoodTex) _staffWoodTex = makeStaffWoodTex();
          cylUV(o.geometry);
          m.map = _staffWoodTex;
          m.needsUpdate = true;
        }
        o.frustumCulled = false;
      });
      staffGLB.scene = obj;
      staffGLB.ready = true;
      staffGLB.loading = false;
      console.log('[StaffGLB] ready');
      if (cb) cb(obj);
    }, undefined, function (e) {
      staffGLB.loading = false;
      staffGLB.failed = true;
      console.warn('[StaffGLB] 加载失败，回退程序化法杖', e);
      if (cb) cb(null);
    });
  }

  // 晶核长剑：材质按名字分流（顺序要紧：CrystalLight→Crystal→Glow→BladeEdge→Blade→SilverDark→Silver→Leather）
  // Blender 给的是线性色，夜景下直接搬会发暗发灰：金属靠抬亮 + 低粗糙度吃环境反射，晶体/光带靠自发光。
  function loadLongswordGLB(url, cb) {
    if (longswordGLB.ready || longswordGLB.loading || longswordGLB.failed) return;
    if (!T.GLTFLoader) { longswordGLB.failed = true; if (cb) cb(null); return; }
    longswordGLB.loading = true;
    loadGLBFile('longsword', url, function (g) {
      const obj = g.scene;
      obj.traverse(function (o) {
        if (!o.isMesh) return;
        o.castShadow = false; o.receiveShadow = false;
        if (o.geometry) o.geometry.userData.shared = true;   // 实例共享 geometry，切武器不 dispose
        o.material = o.material.clone();
        const m = o.material;
        const n = m.name || '';
        // 夜景阈值：UnrealBloom 阈值 0.80、曝光 1.16 —— 发光色亮度压在阈值以下才只见高光不见糊团
        if (/CrystalLight/i.test(n)) {
          m.color.setHex(0x49aede); m.metalness = 0.0; m.roughness = 0.34;
          m.emissive.setHex(0x1a6fc0); m.emissiveIntensity = 0.22;
        } else if (/Crystal/i.test(n)) {
          m.color.setHex(0x1f6ea0); m.metalness = 0.0; m.roughness = 0.36;
          m.emissive.setHex(0x0a3c78); m.emissiveIntensity = 0.22;
        } else if (/Glow/i.test(n)) {
          m.color.setHex(0x9fe6ff);
          m.emissive.setHex(0x2ab4ff); m.emissiveIntensity = 1.5;
        } else if (/BladeEdge/i.test(n)) {
          m.color.setHex(0xb9c7d8); m.metalness = 0.85; m.roughness = 0.22;
          m.emissive.setHex(0x1a2636); m.emissiveIntensity = 0.35;
        } else if (/Blade/i.test(n)) {
          m.color.setHex(0x4a5568); m.metalness = 0.85; m.roughness = 0.32;
          m.emissive.setHex(0x070d18); m.emissiveIntensity = 0.30;
        } else if (/SilverDark/i.test(n)) {
          m.color.setHex(0x7a8698); m.metalness = 0.72; m.roughness = 0.38;
          m.emissive.setHex(0x18202e); m.emissiveIntensity = 0.30;
        } else if (/Silver/i.test(n)) {
          m.color.setHex(0xa6b6cb); m.metalness = 0.72; m.roughness = 0.32;
          m.emissive.setHex(0x1f2a3a); m.emissiveIntensity = 0.34;
        } else if (/LeatherWrap/i.test(n)) {
          m.color.setHex(0x2a3f6e); m.metalness = 0.0; m.roughness = 0.68;
        } else if (/Leather/i.test(n)) {
          m.color.setHex(0x1c2c52); m.metalness = 0.0; m.roughness = 0.80;
          m.emissive.setHex(0x02040c); m.emissiveIntensity = 0.12;
        }
        m.envMapIntensity = 1.0;
        m.needsUpdate = true;
        o.frustumCulled = false;
      });
      longswordGLB.scene = obj;
      longswordGLB.ready = true;
      longswordGLB.loading = false;
      console.log('[LongswordGLB] ready');
      if (cb) cb(obj);
    }, undefined, function (e) {
      longswordGLB.loading = false;
      longswordGLB.failed = true;
      console.warn('[LongswordGLB] 加载失败，回退程序化长剑', e);
      if (cb) cb(null);
    });
  }

  // ===== 第一人称右手 glb（Sculta 出结构 + Blender 精修 + 烘焙 PBR）=====
  // 造型来源 art/hand/hand_r.sculta → hand_prep / hand_bake / hand_finalize 三段管线，
  // 产物 12,132 tris 单材质 HandR_PBR（baseColor / ORM / normal 各 2048²）。
  // 为什么挂 root 不挂 gg：gg 在 s 里，会被 collapseInto 烘成顶点色单网格 ——
  // 布纹/皮革粒/护甲金属度全丢，等于白做。
  // 姿态：glb 内 +X 沿握把轴（小指侧）、-Z 手指方向、+Y 手背朝外、+Z 前臂朝肘。
  // 步枪右手要的是：+X → 枪 -Y（顺握把向下）、+Y → 枪 +X（手背朝镜头）、+Z → 枪 +Z（前臂往身后出画），
  // 也就是绕 Z 转 -90°。位置/缩放按程序化手（腕 0.043,-0.196,0.034、全长 0.25 单位）对齐。
  const handGLB = { scene: null, ready: false, failed: false, loading: false };
  const HAND_FIT = (function () {
    const f = { rot: [0, 0, -Math.PI / 2], pos: [0.043, -0.196, 0.034], scale: 1.0, spin: 0, flip: 1, socket: true, mode: 'palm', off: [-0.02, 0.06, 0.19], hy: -0.050, hz: -0.035, palm: [-1, 0.3, 0.2], left: false, lscale: 0.85, ly: -0.006, lz: -0.500, loff: null, lspin: 160 };
    try {
      const q = new URLSearchParams(location.search);
      const num = (k) => q.get(k) ? q.get(k).split(',').map(Number) : null;
      const r = num('hr'); if (r && r.length === 3) f.rot = r;
      const p = num('hp'); if (p && p.length === 3) f.pos = p;
      if (q.get('hs')) f.scale = parseFloat(q.get('hs')) || f.scale;
      if (q.get('hspin')) f.spin = parseFloat(q.get('hspin')) || 0;
      if (q.get('hflip')) f.flip = parseFloat(q.get('hflip')) || 1;
      if (q.get('hsocket')) f.socket = q.get('hsocket') !== '0';
      const off = num('hoff'); if (off && off.length === 3) f.off = off;
      if (q.get('hmode')) f.mode = q.get('hmode');
      if (q.get('hz')) f.hz = parseFloat(q.get('hz'));
      if (q.get('hy')) f.hy = parseFloat(q.get('hy'));
      const pn = num('hpn'); if (pn && pn.length === 3) f.palm = pn;
      if (q.get('hleft')) f.left = q.get('hleft') !== '0';
      if (q.get('hls')) f.lscale = parseFloat(q.get('hls')) || f.lscale;
      if (q.get('hly')) f.ly = parseFloat(q.get('hly'));
      if (q.get('hlz')) f.lz = parseFloat(q.get('hlz'));
      const lo = num('hloff'); if (lo && lo.length === 3) f.loff = lo;
      if (q.get('lspin')) f.lspin = parseFloat(q.get('lspin')) || 0;
    } catch (e) { /* 老浏览器没有 URLSearchParams 就用默认值 */ }
    return f;
  })();

  // 握把套接：把手掌里那个"洞"直接套到枪的手枪握把上（几何反解，不靠肉眼对位）
  // 骨架参照物全部来自 buildGripHand 自己那套数（MX=-1 镜像 + 绕 Y 转 42°）：
  //   腕点 = yaw(-0.043,-0.196,0.034)、肘点 = yaw(-0.092,-0.452,0.140)、
  //   手背法线 = yaw 之后的 -X 方向。
  // 手模里拳头（虚拟握把）中心在局部 (0,-0.020,-0.115)，腕点不是模型原点 ——
  // 必须把"拳头"摆到腕点，否则整只手会悬在机匣上方一格。
  const HAND_YAW = { PZ: 0.028, YAW: 0.735, MX: -1 };
  function handYaw(p) {
    const ca = Math.cos(HAND_YAW.YAW), sa = Math.sin(HAND_YAW.YAW);
    const x = p[0], z = p[2] - HAND_YAW.PZ;
    return new T.Vector3(x * ca + z * sa, p[1], -x * sa + z * ca + HAND_YAW.PZ);
  }
  function handFitTransform() {
    if (HAND_FIT.mode === 'socket' || HAND_FIT.mode === 'palm') {
      // 直套：glb 拳头洞轴（局部 X）→ 握把轴；palm 模式再把"手掌朝向"钉死，
      // 这样手掌不会再朝天（socket 模式用最小旋转，掌面朝向是随机的）。
      const GA = new T.Vector3(0, -0.020, -0.026), GB = new T.Vector3(0, -0.205, 0.070);
      const axis = new T.Vector3().subVectors(GB, GA).normalize().multiplyScalar(HAND_FIT.flip || 1);
      const cen = new T.Vector3().addVectors(GA, GB).multiplyScalar(0.5);
      const holeL = new T.Vector3(0, HAND_FIT.hy, HAND_FIT.hz);
      const sc = HAND_FIT.scale || 0.85;
      if (HAND_FIT.mode === 'palm') {
        // 模型本体：掌面法线 = 局部 -Y，前臂轴向 = 局部 +Z，握持轴 = 局部 +X
        const P = new T.Vector3(HAND_FIT.palm[0], HAND_FIT.palm[1], HAND_FIT.palm[2]).normalize();
        const v = P.clone().sub(axis.clone().multiplyScalar(P.dot(axis))).normalize();   // 掌面目标
        if (!isFinite(v.x) || v.lengthSq() < 1e-6) v.set(0, 0, 1);
        const m2 = v.clone().negate();
        const m3 = new T.Vector3().crossVectors(axis, m2);
        const R = new T.Matrix4().makeBasis(axis, m2, m3);
        const q = new T.Quaternion().setFromRotationMatrix(R);
        const hole = holeL.clone().applyQuaternion(q).multiplyScalar(sc);
        const pos = cen.clone().sub(hole);
        if (HAND_FIT.off) pos.add(new T.Vector3(HAND_FIT.off[0], HAND_FIT.off[1], HAND_FIT.off[2]));
        return { q, pos, sc };
      }
      const qA = new T.Quaternion().setFromUnitVectors(new T.Vector3(1, 0, 0), axis);
      const qS = new T.Quaternion().setFromAxisAngle(axis, (HAND_FIT.spin || 0) * Math.PI / 180);
      const q = qS.multiply(qA);
      const hole = holeL.clone().applyQuaternion(q).multiplyScalar(sc);
      const pos = cen.clone().sub(hole);
      if (HAND_FIT.off) pos.add(new T.Vector3(HAND_FIT.off[0], HAND_FIT.off[1], HAND_FIT.off[2]));
      return { q, pos, sc };
    }
    const Pw = handYaw([0.043 * HAND_YAW.MX, -0.196, 0.034]);
    const Pe = handYaw([0.092 * HAND_YAW.MX, -0.452, 0.140]);
    const e = new T.Vector3().subVectors(Pe, Pw);
    const armLen = e.length(); e.normalize();
    const n0 = new T.Vector3(0.741, 0, -0.671).multiplyScalar(-(HAND_FIT.flip || 1));
    const n = n0.clone().sub(e.clone().multiplyScalar(n0.dot(e))).normalize();
    const bi = new T.Vector3().crossVectors(n, e).normalize();      // glb +X 的像
    const R = new T.Matrix4().makeBasis(bi, n, e);
    const q = new T.Quaternion().setFromRotationMatrix(R);
    const sc = HAND_FIT.scale || armLen / 0.302;
    const hole = new T.Vector3(0, -0.020, -0.115).applyQuaternion(q).multiplyScalar(sc);
    const pos = Pw.clone().sub(hole);
    if (HAND_FIT.off) pos.add(new T.Vector3(HAND_FIT.off[0], HAND_FIT.off[1], HAND_FIT.off[2]));
    return { q, pos, sc };
  }

  function loadHandGLB(url, cb) {
    if (handGLB.ready || handGLB.loading || handGLB.failed) return;
    if (!T.GLTFLoader) { handGLB.failed = true; if (cb) cb(null); return; }
    handGLB.loading = true;
    loadGLBFile('hand', url, function (g) {
      const obj = g.scene;
      obj.traverse(function (o) {
        if (!o.isMesh) return;
        o.castShadow = false; o.receiveShadow = false;
        o.frustumCulled = false;
        if (o.geometry) o.geometry.userData.shared = true;   // 切武器时别被 dispose
        const m = o.material;
        if (!m) return;
        // 夜景里纯 PBR 会沉进背景：只抬一点点自发光保轮廓，颜色/粗糙度/法线全部保留
        if (m.emissive) { m.emissive.setHex(0x0a0d10); m.emissiveIntensity = 0.55; }
        m.envMapIntensity = 1.0;
        m.needsUpdate = true;
      });
      handGLB.scene = obj;
      handGLB.ready = true;
      handGLB.loading = false;
      console.log('[HandGLB] ready');
      if (cb) cb(obj);
    }, undefined, function (e) {
      handGLB.loading = false;
      handGLB.failed = true;
      console.warn('[HandGLB] 加载失败，回退程序化手', e);
      if (cb) cb(null);
    });
  }

  function mountHandGLB(root) {
    if (!handGLB.ready || !handGLB.scene) return false;
    if (/[?&]handglb=0/.test(location.search)) return false;
    const inst = handGLB.scene.clone(true);
    inst.name = 'handGLB';
    if (HAND_FIT.socket) {
      const ft = handFitTransform();
      inst.quaternion.copy(ft.q);
      inst.position.copy(ft.pos);
      inst.scale.setScalar(ft.sc);
    } else {
      inst.scale.setScalar(HAND_FIT.scale);
      inst.rotation.set(HAND_FIT.rot[0], HAND_FIT.rot[1], HAND_FIT.rot[2]);
      inst.position.set(HAND_FIT.pos[0], HAND_FIT.pos[1], HAND_FIT.pos[2]);
    }
    root.add(inst);
    root.userData.handGLB = inst;
    // 左手（托护木）：同一只右手 glb 沿 X 镜像，握持轴改成护木的 Z 向
    if (HAND_FIT.left) {
      const L = handGLB.scene.clone(true);
      L.name = 'handGLB_L';
      const a = new T.Vector3(0, 0, -1);                       // 护木轴向（枪管方向）
      const v = new T.Vector3(0, -1, 0);                       // 掌心朝下（从下面托）
      const m2 = v.clone().negate();
      const m3 = new T.Vector3().crossVectors(a, m2);
      const R0 = new T.Matrix4().makeBasis(a, m2, m3);
      const qSpin = new T.Quaternion().setFromAxisAngle(a, (HAND_FIT.lspin || 0) * Math.PI / 180);
      const q = qSpin.multiply(new T.Quaternion().setFromRotationMatrix(R0));
      const sc = HAND_FIT.lscale;
      const cen = new T.Vector3(0, HAND_FIT.ly, HAND_FIT.lz);   // 护木中段表面
      const hole = new T.Vector3(0, HAND_FIT.hy, HAND_FIT.hz).applyQuaternion(q).multiplyScalar(sc);
      L.quaternion.copy(q);
      L.position.copy(cen).sub(hole);
      if (HAND_FIT.loff) L.position.add(new T.Vector3(HAND_FIT.loff[0], HAND_FIT.loff[1], HAND_FIT.loff[2]));
      L.scale.set(-sc, sc, sc);                                 // X 镜像 → 右手变左手
      root.add(L);
      root.userData.handGLBL = L;
    }
    if (/[?&]hdbg=1/.test(location.search)) {
      // 调试：把"握把轴"画出来（品红细杆 + 中点球），验证拳头是不是真的套在轴上
      const GA2 = new T.Vector3(0, -0.020, -0.026), GB2 = new T.Vector3(0, -0.205, 0.070);
      const ax = new T.Vector3().subVectors(GB2, GA2);
      const geo = new T.CylinderGeometry(0.006, 0.006, ax.length(), 12);
      const mkDbg = (geo2, hex) => new T.Mesh(geo2, new T.MeshBasicMaterial({ color: hex }));
      const rod = mkDbg(geo, 0xff00ff);
      rod.position.copy(GA2).add(GB2).multiplyScalar(0.5);
      rod.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), ax.clone().normalize());
      root.add(rod);
      const ball = mkDbg(new T.SphereGeometry(0.012, 12, 12), 0x00ffcc);
      ball.position.copy(GA2).add(GB2).multiplyScalar(0.5);
      root.add(ball);
    }
    return true;
  }

  // ===== 第一人称整枪+双臂 GLB（方案一：换一整套 FPS 手臂素材）=====
  // 素材："FPS AK-74m animations" by Cransh（Sketchfab，CC-BY-4.0；镜像仓库 Ayush-Mohanty/FPS-Arms-3D）
  // 原始 gltf+4K PNG 约 100MB → art/arms/tools/pack_ak74.py 降采样 + 打包 → assets/arms/ak74m/ak74_arms.glb（14MB）
  // 内容：AK-74M + 弹匣 + 双手（战术手套 + 迷彩袖），85 节骨架，8 段动作
  //   （Idle / Draw / Walk / Run / Shot / Reload / Reload_var2 / Reload_full）。
  // 为什么整套换：程序化步枪 + 单只右手 glb 没法同时解决"左手是粗筒"和"枪托挡右手"两件事；
  // 这套素材的双手本来就是按持 AK 姿势绑定的，持枪位姿直接成立。
  // 回退：?rifleglb=0 或加载失败 → 走原来的程序化步枪 + 手部 glb。
  const rifleGLB = { scene: null, clips: [], ready: false, failed: false, loading: false, mixer: null, idle: null, shot: null, shotT: 0, reload: null, reloadT: 0 };
  // 拟合参数（glb 实例在 weaponModel 局部空间的位姿）：?rp=x,y,z&rr=x,y,z&rs=k 可现场调
  // 2026-12-18 修正：这套素材的枪口在模型局部 +Z 端（枪口 (-0.063, 0.212, 1.978)，枪托 z≈-0.82），
  // 早先误把 -Z 当枪口 → 整枪装反了（枪口对着玩家、枪托朝前）。现在整枪翻正 180°，
  // 眼位按"头盔后方、贴腮位置"重新拟合（等价于 viewer 的 eye=(0.20,0.40,0.05) → at=(0,0,1.2)、fov75），
  // 构图与素材仓库预览图一致：枪身右下→枪口指向准星，左手护木、右手握把都在画面里，肘部袖口不在取景内。
  // 2026-12-18 二次调位（用户：枪占屏幕太多，参考无畏契约占位）：虚拟眼位往后/左上平移
  // （eye=(0.765,1.029,-0.383) → at=(0.415,0.479,1.417)，与上一版同朝向只做屏移+拉远）：
  // 枪收进右下象限，枪口停在准星右下（1600×1000 下 NDC≈(0.11,-0.03)），画面中心与左半完全让出；
  // 换弹 25% 的"侧倾露机匣"构图也更完整（不再贴脸）。比上一版靠后 0.865、向右 0.55、向下 0.39（wm 局部量纲）。
  // 2026-12-19 三次调位（用户：枪身太小、左手露出太多）：
  // 朝向 rot 不变（外观/模型/贴图/动画一律没动），只改 scale 与 pos：
  //   ① 绕枪口放大 1.45×（scale 1.515→2.197；pos 按 pos'=m−k·(m−pos) 同步补偿，枪口先钉在原屏幕点）；
  //   ② 再整体屏移（pos.x +0.476 / pos.y −0.424，数值解自离线投影雅可比 J≈[[0.195,0.037],[-0.055,0.325]]），
  //      枪口落点 NDC (0.113,−0.026)→(0.19,−0.19)（1600×1000 下 = 屏宽 59.5%、屏高 59.5%，
  //      与无畏契约实测枪口 58~60%W / 59~61%H 对齐），整枪最高点由 48.4% 压到 58%（完全不过屏幕中线）。
  //   效果（1600×1000 剪影）：左手袖口只剩底边一小角（原 V2_1 是 13%W×42%H 的整条前臂），
  //   机匣/机匣盖/导气管/护木轮廓完整可辨。pos=[1.398,-1.674,1.206] scale=2.197。
  //   ——但 scale 2.197 时整枪贴脸（机匣处相机深度只有 0.20，V2_1 是 0.91），机匣被近裁面推出画外，
  //   画面里只剩"枪管+护木"，用户反馈"比上一版还奇怪，看不到枪身"→ 放弃"绕枪口放大"路线。
  // 2026-12-19 四次调位（主方案：拉远 + 侧看，重解一组 RIFLE_FIT；用户已批准）：
  //   不再放大，scale 回到 1.515；把虚拟眼位挪到枪的"左后上方"（偏航 θ≈152°、俯角 φ≈18°、距离 d≈0.99），
  //   视线再下压 β≈−37°、右偏 γ≈+28.5°，用离线相机投影模型反解出 inst 位姿：
  //     pos=[0.363,-0.259,0.426]  rot=[2.985,0.303,2.992] (XYZ)  scale=1.515（=素材原始尺寸，无缩放贴脸）
  //   效果（1600×1000，verify_cand T2C_* / D4_*）：
  //     · 机匣左侧面完整入画（机匣盖、拉机柄、扳机护圈、弹匣、导气管、准星/制退器都在），沿枪轴可见枪长回到 64%；
  //     · 枪口屏幕落点 63.0%W / 64.4%H（NDC 0.26,−0.287）；剪影 bbox 46.4%W × 39.7%H，覆盖 13.9%（V2_1 8.9%，D3 4.2%）；
  //     · 左袖只露手套+前臂上段（约 20%W×24%H），肘部/袖筒下段被下沿裁掉；
  //     · 换弹、开火、切枪沿用素材原动画，机匣侧倾露出的构图比 V2_1更完整；模型/贴图/材质/动画零改动，只改这 7 个数。
  // 2026-12-19 五次调位（用户：枪身太左倾、枪管没和准星"三点一线"）：
  //   体检：D4 的枪管（模型 +Z）屏幕消失点在 NDC (+0.086,−0.200) → 屏幕 (54.3%W, 60.0%H)，比准星 (50%,50%) 偏右 4.3%W、偏下 10%H；
  //   且相机在枪左后上方侧看（θ=152°），枪身天然"倒向左"。
  //   改法：不再"摆相机"，改成**相机空间正解**（tools/_aim_pose.py）——直接令枪管轴线（模型 +Z）平行于相机前向，
  //   这样消失点严格落在屏幕正中 = 准星（眼睛→照门→准星→屏幕准星 三点一线）；滚转=0（枪身正立，不左倾）。
  //   只留三个自由量：世界缩放 s_w（0.74 → inst scale 1.121）、枪口 NDC (0.19,−0.175) → 屏 (59.5%W, 58.7%H)（无畏契约 58~60/59~61）。
  //   pos=[0.534,-0.305,-0.340]  rot=[3.122,0.176,2.968] (XYZ)  scale=1.121
  //   实测（sil_c1 / C1C_* / D5_*）：剪影 cov 11.41%、bbox 44.5W×44.5H（契约 40~47×45~47）、最高点 55.4%H（契约 53~55%H）、
  //   右/下贴边（x 55.4~99.9 / y 55.4~99.9）；165 fps 满帧；换弹 20% 帧整枪侧倾露机匣+弹匣更完整。
  const RIFLE_FIT = (function () {
    const f = { pos: [0.534, -0.305, -0.340], rot: [3.122, 0.176, 2.968], scale: 1.121, muzzle: [-0.063, 0.212, 1.978], align: 0 };
    try {
      const q = new URLSearchParams(location.search);
      const n = function (k) { const v = q.get(k); return v ? v.split(',').map(Number) : null; };
      const p = n('rp'); if (p && p.length === 3) f.pos = p;
      const r = n('rr'); if (r && r.length === 3) f.rot = r;
      if (q.get('rs')) f.scale = parseFloat(q.get('rs')) || f.scale;
      const mz = n('rmz'); if (mz && mz.length === 3) f.muzzle = mz;
    } catch (e) { /* 老浏览器没有 URLSearchParams 就用默认值 */ }
    return f;
  })();

// 袖筒末端接缝（2026-12-19 重写；用户：“手都是断掉的”）：
  //   D5 位姿下左臂袖筒（上臂段）在画面 56~64%W / 87~92.5%H 处被网格封口、悬在半空，下方 ~7% 屏高是空的 → 像胳膊被砍断。
  //   旧版找“开口环”，但左袖末端是封口（没有边界环）；旧 TGT 命中的其实是右肘 UV 缝，接出的管子跑到右下角（S1 验证坏）。
  //   新版：① 左臂骨骼权重>0.5 的顶点中取 inst 局部 y 最低 20% = 袖筒末端截面 → 质心 E；
  //         ② 左臂顶点 PCA 主轴 = 袖筒轴向（符号取指向 E）——D5 下≈相机系(−0.48,−0.27,+0.83)，朝画面左下、略朝镜头；
  //         ③ 从 E 沿轴向接直袖管：起点埋在袖内 0.22，约 0.23 局部单位（≈0.17 世界）后穿出屏底；
  //            半径=末端截面顶点到轴线的最大垂距×1.03，UV 取末端截面按方位角就近的顶点 UV，材质克隆自 arms；
  //         ④ 挂到末端截面权重最大的骨骼，随 Idle/Shot/Reload 一起动。?rstitch=0 关闭。
  function stitchRifleSleeve(inst) {
    if (/[?&]rstitch=0/.test(location.search)) return;
    if (inst.getObjectByName('rifleSleeveStitch')) return;
    let arms = null;
    inst.traverse(function (o) {
      if (o.isSkinnedMesh && o.geometry && o.geometry.attributes.position && o.geometry.attributes.position.count === 8193) arms = o;
    });
    if (!arms || !arms.skeleton) { console.warn('[RifleGLB] stitch: 未找到 arms 蒙皮网格'); return; }
    inst.updateMatrixWorld(true);
    const g = arms.geometry, pos = g.attributes.position, uvA = g.attributes.uv, sw = g.attributes.skinWeight, si = g.attributes.skinIndex;
    const bones = arms.skeleton.bones;
    const invInst = new T.Matrix4().copy(inst.matrixWorld).invert();
    const skLoc = function (i) {
      const v = new T.Vector3().fromBufferAttribute(pos, i);
      arms.applyBoneTransform(i, v);
      v.applyMatrix4(arms.matrixWorld).applyMatrix4(invInst);
      return v;
    };
    // 1) 左臂（袖筒）顶点
    const isL = function (nm) { return /UpArm_L|Forearm_L|BoneTwist_0[12]L/.test(nm); };
    const left = [];
    for (let i = 0; i < pos.count; i++) {
      let w = 0;
      for (let k = 0; k < 4; k++) { const ww = sw.getComponent(i, k); if (ww > 0) { if (isL(bones[si.getComponent(i, k)].name)) w += ww; } }
      if (w > 0.5) left.push(i);
    }
    if (left.length < 60) { console.warn('[RifleGLB] stitch: 左臂顶点不足 ' + left.length); return; }
    const Lp = left.map(skLoc);
    // 2) 末端截面 = 局部 y 最低 20%（D5 下 inst 局部≈相机轴：−y 朝屏底）
    let yMin = 1e9, yMax = -1e9;
    Lp.forEach(function (v) { if (v.y < yMin) yMin = v.y; if (v.y > yMax) yMax = v.y; });
    const yCut = yMin + (yMax - yMin) * 0.20;
    const endIdx = [], endP = [];
    Lp.forEach(function (v, k) { if (v.y <= yCut) { endP.push(v); endIdx.push(left[k]); } });
    if (endP.length < 12) { console.warn('[RifleGLB] stitch: 末端截面顶点不足 ' + endP.length); return; }
    const E = new T.Vector3(); endP.forEach(function (v) { E.add(v); }); E.multiplyScalar(1 / endP.length);
    // 3) 袖筒轴向 = 左臂顶点 PCA 主成分，符号指向末端
    const C = new T.Vector3(); Lp.forEach(function (v) { C.add(v); }); C.multiplyScalar(1 / Lp.length);
    const cov = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
    Lp.forEach(function (v) { const d = v.clone().sub(C); const a = [d.x, d.y, d.z]; for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) cov[r][c] += a[r] * a[c]; });
    let ax = [0.577, 0.577, 0.577];
    for (let it = 0; it < 60; it++) {
      const nx = [cov[0][0] * ax[0] + cov[0][1] * ax[1] + cov[0][2] * ax[2], cov[1][0] * ax[0] + cov[1][1] * ax[1] + cov[1][2] * ax[2], cov[2][0] * ax[0] + cov[2][1] * ax[1] + cov[2][2] * ax[2]];
      const L = Math.sqrt(nx[0] * nx[0] + nx[1] * nx[1] + nx[2] * nx[2]) || 1;
      ax = [nx[0] / L, nx[1] / L, nx[2] / L];
    }
    const axis = new T.Vector3(ax[0], ax[1], ax[2]);
    if (axis.dot(E.clone().sub(C)) < 0) axis.negate();
    // 4) 周向基、末端半径、末端 UV（按方位角采样）
    const u = new T.Vector3(1, 0, 0).addScaledVector(axis, -axis.x);
    if (u.lengthSq() < 1e-4) u.set(0, 1, 0).addScaledVector(axis, -axis.y);
    u.normalize();
    const v = new T.Vector3().crossVectors(axis, u).normalize();
    let rSum = 0, rMax = 0;
    const endAng = [], endUV = [];
    endP.forEach(function (p, k) {
      const w = p.clone().sub(E); w.addScaledVector(axis, -w.dot(axis));
      const L = w.length(); rSum += L; if (L > rMax) rMax = L;
      endAng.push(Math.atan2(w.dot(v), w.dot(u)));
      const vi = endIdx[k]; endUV.push([uvA.getX(vi), uvA.getY(vi)]);
    });
    const r0 = rMax * 1.03;
    // 5) 直袖管：起点埋在袖内 0.22，末端 1.10（约 0.23 处即穿出屏底，后面都在画外）
    const B0 = E.clone().addScaledVector(axis, -0.22), B1 = E.clone().addScaledVector(axis, 1.10);
    const SEG = 22, RAD = 20;
    const V = [], UV = [], IDX = [];
    for (let i = 0; i <= SEG; i++) {
      const t = i / SEG;
      const c = B0.clone().lerp(B1, t);
      const wr = 1 + (0.045 * Math.sin(t * 23 + 0.6) + 0.03 * Math.sin(t * 53 + 1.7)) * Math.min(1, Math.max(0, (t - 0.12) * 4));   // 出袖后起布褶
      const r = r0 * (1 + 0.06 * t) * wr;
      for (let j = 0; j < RAD; j++) {
        const ang = j / RAD * Math.PI * 2;
        V.push(c.clone().addScaledVector(u, Math.cos(ang) * r).addScaledVector(v, Math.sin(ang) * r));
        let bi = 0, bd = 9;
        for (let q = 0; q < endAng.length; q++) { let dd = Math.abs(endAng[q] - ang); if (dd > Math.PI) dd = Math.PI * 2 - dd; if (dd < bd) { bd = dd; bi = q; } }
        UV.push(endUV[bi][0], endUV[bi][1]);
      }
    }
    for (let i = 0; i < SEG; i++) for (let j = 0; j < RAD; j++) {
      const a = i * RAD + j, b2 = i * RAD + (j + 1) % RAD, c2 = (i + 1) * RAD + j, d = (i + 1) * RAD + (j + 1) % RAD;
      IDX.push(a, c2, b2, b2, c2, d);
    }
    const g3 = new T.BufferGeometry().setFromPoints(V);
    g3.setAttribute('uv', new T.Float32BufferAttribute(UV, 2));
    g3.setIndex(IDX); g3.computeVertexNormals();
    g3.userData.shared = true;
    const tubeMat = arms.material.clone();
    tubeMat.side = T.DoubleSide;
    const mesh = new T.Mesh(g3, tubeMat);
    mesh.name = 'rifleSleeveStitch';
    mesh.frustumCulled = false; mesh.castShadow = false; mesh.receiveShadow = false;
    // 6) 挂到末端截面权重最大的骨骼
    const cnt = {};
    endIdx.forEach(function (i) { for (let k = 0; k < 4; k++) { const ww = sw.getComponent(i, k); if (ww > 0.01) { const nm = bones[si.getComponent(i, k)].name; cnt[nm] = (cnt[nm] || 0) + ww; } } });
    let top = null, tv = -1; Object.keys(cnt).forEach(function (nm) { if (cnt[nm] > tv) { tv = cnt[nm]; top = nm; } });
    let bone = null; bones.forEach(function (b) { if (b.name === top) bone = b; });
    if (!bone) { console.warn('[RifleGLB] stitch: 未找到末端骨骼 top=' + top); return; }
    inst.add(mesh);
    inst.updateMatrixWorld(true);
    bone.attach(mesh);
    console.log('[RifleGLB] 袖筒末端已接上臂 E=' + E.toArray().map(function (x) { return x.toFixed(2); }).join(',') +
      ' axis=' + axis.toArray().map(function (x) { return x.toFixed(2); }).join(',') +
      ' rMean=' + (rSum / endP.length).toFixed(3) + ' rMax=' + rMax.toFixed(3) + ' endN=' + endP.length + ' bone=' + bone.name);
  }

  function loadRifleGLB(url, cb) {
    if (rifleGLB.ready || rifleGLB.loading || rifleGLB.failed) return;
    if (!T.GLTFLoader) { rifleGLB.failed = true; if (cb) cb(null); return; }
    rifleGLB.loading = true;
    loadGLBFile('rifle', url, function (g) {
      const obj = g.scene;
      obj.traverse(function (o) {
        if (!o.isMesh) return;
        o.castShadow = false; o.receiveShadow = false;
        o.frustumCulled = false;                 // 蒙皮网格的包围球按绑定姿势算，不关会被镜头裁掉
        if (o.geometry) o.geometry.userData.shared = true;   // 切武器时别被 dispose（全程同一份实例）
        const m = o.material;
        if (!m) return;
        // 夜景里纯 PBR 会沉进背景：给一点点自发光托底，贴图/法线照旧
        if (m.emissive) { m.emissive.setHex(0x0a0d10); m.emissiveIntensity = 0.55; }
        m.envMapIntensity = 1.0;
        m.needsUpdate = true;
      });
      rifleGLB.scene = obj;
      rifleGLB.clips = g.animations || [];
      rifleGLB.mixer = new T.AnimationMixer(obj);
      const find = function (re) { return rifleGLB.clips.find(function (c) { return re.test(c.name); }); };
      const idleClip = find(/Idle/i) || rifleGLB.clips[0];
      if (idleClip) { rifleGLB.idle = rifleGLB.mixer.clipAction(idleClip); rifleGLB.idle.play(); }
      const shotClip = find(/Shot/i);
      if (shotClip) {
        rifleGLB.shot = rifleGLB.mixer.clipAction(shotClip);
        rifleGLB.shot.setLoop(T.LoopOnce, 1);
        rifleGLB.shot.clampWhenFinished = true;
      }
      const reloadClip = rifleGLB.clips.find(function (c) { return /Reload/i.test(c.name) && !/full|var/i.test(c.name); }) || find(/Reload/i);
      if (reloadClip) {
        rifleGLB.reload = rifleGLB.mixer.clipAction(reloadClip);
        rifleGLB.reload.setLoop(T.LoopOnce, 1);
        rifleGLB.reload.clampWhenFinished = true;
      }
      try { rifleGLB.mixer.update(0); } catch (e) { console.warn('[RifleGLB] mixer.update(0) 失败', e); }   // 袖筒接缝改到首次 animTick（已挂相机）再做，见 mountRifleGLB
      rifleGLB.ready = true;
      rifleGLB.loading = false;
      console.log('[RifleGLB] ready clips=' + rifleGLB.clips.length + ' tris? meshes=' + (function () { let n = 0; obj.traverse(function (o) { if (o.isMesh) n++; }); return n; })());
      if (cb) cb(obj);
    }, undefined, function (e) {
      rifleGLB.loading = false;
      rifleGLB.failed = true;
      console.warn('[RifleGLB] 加载失败，回退程序化步枪', e);
      if (cb) cb(null);
    });
  }

  // 把整枪 glb 挂到武器 root 上，并把枪口换算到 root 局部坐标（root 会被 setWeaponModel 再缩放/摆位）
  function mountRifleGLB(root, muzzle) {
    if (!rifleGLB.ready || !rifleGLB.scene) return false;
    if (/[?&]rifleglb=0/.test(location.search)) return false;
    const inst = rifleGLB.scene;
    inst.name = 'rifleGLB';
    inst.position.set(RIFLE_FIT.pos[0], RIFLE_FIT.pos[1], RIFLE_FIT.pos[2]);
    inst.rotation.set(RIFLE_FIT.rot[0], RIFLE_FIT.rot[1], RIFLE_FIT.rot[2]);
    inst.scale.setScalar(RIFLE_FIT.scale);
    root.add(inst);                              // 同一个实例换 parent（旧 root 已从相机摘掉）
    root.userData.rifleGLB = inst;
    const mv = new T.Vector3(RIFLE_FIT.muzzle[0], RIFLE_FIT.muzzle[1], RIFLE_FIT.muzzle[2])
      .multiplyScalar(RIFLE_FIT.scale)
      .applyEuler(new T.Euler(RIFLE_FIT.rot[0], RIFLE_FIT.rot[1], RIFLE_FIT.rot[2]))
      .add(new T.Vector3(RIFLE_FIT.pos[0], RIFLE_FIT.pos[1], RIFLE_FIT.pos[2]));
    muzzle.set(mv.x, mv.y, mv.z);
    // 动作驱动：待机呼吸常驻；开火时叠一轮 AK_Shot（打完自动回 Idle）；换弹时按换弹时长缩放播 AK_Reload
    root.userData.animTick = function (dt) {
      if (!root.userData.sleeveStitched) {          // 首次 tick 时 root 已挂到相机上（setWeaponModel 完成）：此时量袖筒末端、接上臂袖管
        root.userData.sleeveStitched = true;
        try { stitchRifleSleeve(inst); } catch (e) { console.warn('[RifleGLB] 袖筒接缝失败', e); }
      }
      if (!rifleGLB.mixer) return;
      if (rifleGLB.shot && rifleGLB.shotT > 0) {
        rifleGLB.shotT -= dt;
        if (rifleGLB.shotT <= 0) {
          rifleGLB.shot.stop();
          if (rifleGLB.reloadT <= 0 && rifleGLB.idle) rifleGLB.idle.reset().fadeIn(0.08).play();
        }
      }
      if (rifleGLB.reload && rifleGLB.reloadT > 0) {
        rifleGLB.reloadT -= dt;
        if (rifleGLB.reloadT <= 0) {
          rifleGLB.reload.stop();
          if (rifleGLB.idle) rifleGLB.idle.reset().fadeIn(0.10).play();
        }
      }
      rifleGLB.mixer.update(dt);
    };
    root.userData.animShot = function () {
      if (!rifleGLB.shot) return;
      if (rifleGLB.reloadT > 0 && rifleGLB.reload) { rifleGLB.reload.stop(); rifleGLB.reloadT = 0; }
      if (rifleGLB.idle) rifleGLB.idle.stop();
      rifleGLB.shot.reset();
      rifleGLB.shot.setEffectiveWeight(1);
      rifleGLB.shot.play();
      rifleGLB.shotT = rifleGLB.shot.getClip().duration;
    };
    // 换弹：dur = 游戏内换弹秒数；把 AK_Reload 的播放速度对齐到 dur
    root.userData.animReload = function (dur) {
      if (!rifleGLB.reload) return;
      if (rifleGLB.shot && rifleGLB.shotT > 0) { rifleGLB.shot.stop(); rifleGLB.shotT = 0; }
      if (rifleGLB.idle) rifleGLB.idle.stop();
      const d = Math.max(0.3, dur || 1.4);
      rifleGLB.reload.reset();
      rifleGLB.reload.setEffectiveWeight(1);
      rifleGLB.reload.timeScale = rifleGLB.reload.getClip().duration / d;
      rifleGLB.reload.play();
      rifleGLB.reloadT = d;
    };
    root.userData.animReloadStop = function () {
      if (rifleGLB.reload && rifleGLB.reloadT > 0) { rifleGLB.reload.stop(); rifleGLB.reloadT = 0; }
      if (rifleGLB.idle) rifleGLB.idle.reset().fadeIn(0.10).play();
    };
    return true;
  }

  // ===== 核心 glb 加载 =====
  function loadCoreGLB(url, cb) {
    if (coreGLB.ready || coreGLB.loading || coreGLB.failed) return;
    if (!T.GLTFLoader) { coreGLB.failed = true; if (cb) cb(false); return; }
    coreGLB.loading = true;
    loadGLBFile('core', url, function (g) {
      coreGLB.scene = g.scene;
      coreGLB.ready = true;
      coreGLB.loading = false;
      console.log('[CoreGLB] ready');
      if (cb) cb(true);
    }, undefined, function (e) {
      coreGLB.loading = false;
      coreGLB.failed = true;
      console.warn('[CoreGLB] 加载失败，回退程序化核心', e);
      if (cb) cb(false);
    });
  }

  function mountCoreGLB(g) {
    if (g.userData.glb || !coreGLB.scene) return;
    const inst = coreGLB.scene.clone(true);
    inst.traverse(function (o) {
      if (!o.isMesh) return;
      o.castShadow = false; o.receiveShadow = true;
      // clone 出来的实例共享 geometry：不标 shared 会在别处 dispose 时被连带销毁
      if (o.geometry) o.geometry.userData.shared = true;
      o.material = o.material.clone();
      const m = o.material;
      const n = (m.name || '') + '|' + (o.name || '');
      // Blender 里那套颜色是给棚拍强光的深值，直接搬进夜景会全黑：
      // 这里按"游戏夜景下应该长什么样"重新指定色值，而不是在原始值上乘系数
      if (/Crystal/i.test(n)) {
        m.color.setHex(0x2fd2b4); m.roughness = 0.24; m.metalness = 0.08;
        m.emissive.setHex(0x0f6a58); m.emissiveIntensity = 1.05;
      } else if (/Glow|Rune|Arc/i.test(n)) {
        m.color.setHex(0x49f0cc);
        m.emissive.setHex(0x3df0c4); m.emissiveIntensity = 2.1;
      } else if (/Brass/i.test(n)) {
        m.color.setHex(0xb0742c); m.metalness = 0.88; m.roughness = 0.30;
        m.emissive.setHex(0x150c04); m.emissiveIntensity = 0.40;
      } else if (/Iron/i.test(n)) {
        m.color.setHex(0x3f4248); m.metalness = 0.55; m.roughness = 0.48;
        m.emissive.setHex(0x080a0c); m.emissiveIntensity = 0.30;
      } else {
        // 石材：靠几何砌块 + 顶点色（glb 自带 COLOR_0）给层次，不铺纹理
        m.color.setHex(0xa9a9a3); m.roughness = 0.86; m.metalness = 0.03;
        m.emissive.setHex(0x101010); m.emissiveIntensity = 0.50;
      }
      o.frustumCulled = false;
    });
    const rig = inst.getObjectByName('Core_CrystalRig');
    if (rig) g.userData.crystal = rig;
    if (g.userData.proc) { g.remove(g.userData.proc); g.userData.proc = null; }
    g.userData.glb = inst;
    g.add(inst);
  }

  // ===== 塔 glb（按类型分别缓存：flame / mg）=====
  const towerGLBS = {};
  const _BASE_RE = /_Base$/, _TURRET_RE = /_Turret$/;

  function _towerSlot(type) {
    if (!towerGLBS[type]) {
      towerGLBS[type] = { scene: null, base: null, turret: null, ready: false, failed: false, loading: false };
    }
    return towerGLBS[type];
  }

  function loadTowerGLB(type, url, cb) {
    const S = _towerSlot(type);
    // 每帧都会被调用：ready 之后直接返回，别再触发 cb（否则控制台每秒刷几十条日志）
    if (S.ready || S.loading || S.failed) return;
    if (!T.GLTFLoader) {
      console.warn('[TowerGLB] 没有 GLTFLoader，保持程序化塔');
      S.failed = true; if (cb) cb(null); return;
    }
    S.loading = true;
    loadGLBFile('tower_' + type, url, function (g) {
      const obj = g.scene;
      obj.traverse(function (o) {
        if (!o.isMesh) return;
        o.castShadow = true;
        o.receiveShadow = true;
        o.material = o.material.clone();
        const m = o.material;
        const tag = (m.name || '') + '|' + (o.name || '');
        if (/Fire|Flame/i.test(tag)) {
          m.emissiveIntensity = Math.min(1.7, (m.emissiveIntensity || 1) * 1.45);
        } else if (/Glow|Ice|Rune|Core/i.test(tag)) {
          m.emissiveIntensity = Math.min(1.6, (m.emissiveIntensity || 1) * 1.35);
        } else if (/Iron|Gun|Brass/i.test(tag)) {
          m.color.setHex(0x4a4b52); m.metalness = 0.62; m.roughness = 0.52;
          m.emissive.setHex(0x14151a); m.emissiveIntensity = 0.7;
        } else {
          // 夜景里纯 PBR 石材会吸成黑块：抬基色 + 冷调自发光兜底
          m.color.setHex(0x8f887b); m.roughness = 0.88; m.metalness = 0.03;
          m.emissive.setHex(0x1d1e24); m.emissiveIntensity = 0.9;
        }
        o.frustumCulled = false;
      });
      obj.traverse(function (o) {
        if (_BASE_RE.test(o.name || '')) S.base = o;
        else if (_TURRET_RE.test(o.name || '')) S.turret = o;
      });
      // 第二轮：塔 GLB 材质贴图升级（石材/铁/枪钢/黄铜 → PBR 三张图 + 三平面 UV；贴图没到先登记，到货补）
      if (window.MatUp && window.MatUp.patchTower) { try { window.MatUp.patchTower(obj); } catch (e) { console.warn('[TowerGLB] texup 失败:', e && e.message || e); } }
      S.scene = obj;
      S.ready = true;
      S.loading = false;
      console.log('[TowerGLB:' + type + '] ready base=' + !!S.base + ' turret=' + !!S.turret);
      if (cb) cb(obj);
    }, undefined, function (e) {
      S.loading = false;
      S.failed = true;
      console.warn('[TowerGLB:' + type + '] 加载失败，回退程序化塔', e);
      if (cb) cb(null);
    });
  }

  function instantiateTowerGLB(type) {
    const S = _towerSlot(type);
    if (!S.ready) return null;
    const inst = S.scene.clone(true);
    let base = null, turret = null;
    inst.traverse(function (o) {
      if (_BASE_RE.test(o.name || '')) base = o;
      else if (_TURRET_RE.test(o.name || '')) turret = o;
    });
    return { obj: inst, base: base, turret: turret };
  }

  // ===== 塔（底座 + 可旋转炮塔 = 2 draw call）=====
// 打磨：塔顶悬浮类型标识的贴图（按塔型缓存，一张 canvas → 一个 sprite）
  const _towerLabelTex = {};
  const TOWER_SHORT = {
    flame: '火焰', frost: '冰霜', wall: '元素墙', mg: '机枪',
    pierce: '穿甲', drone: '无人机', execute: '处决', mark: '标记', hound: '猎犬'
  };
  function towerLabelTexture(type, cfg) {
    if (_towerLabelTex[type]) return _towerLabelTex[type];
    const text = TOWER_SHORT[type] || String((cfg && cfg.name) || type).slice(0, 3);
    const W = 256, H = 88, G = 8, R = 18;
    const cv = document.createElement('canvas');
    cv.width = W; cv.height = H;
    const g = cv.getContext('2d');
    g.clearRect(0, 0, W, H);
    g.beginPath();
    g.moveTo(G + R, G);
    g.lineTo(W - G - R, G);
    g.quadraticCurveTo(W - G, G, W - G, G + R);
    g.lineTo(W - G, H - G - R);
    g.quadraticCurveTo(W - G, H - G, W - G - R, H - G);
    g.lineTo(G + R, H - G);
    g.quadraticCurveTo(G, H - G, G, H - G - R);
    g.lineTo(G, G + R);
    g.quadraticCurveTo(G, G, G + R, G);
    g.closePath();
    g.fillStyle = 'rgba(8,16,28,0.78)';
    g.fill();
    g.lineWidth = 5;
    g.strokeStyle = '#' + ('000000' + ((cfg && cfg.color ? cfg.color : 0x9fb4d0) & 0xffffff).toString(16)).slice(-6);
    g.stroke();
    g.font = 'bold 46px "Microsoft YaHei", "Noto Sans SC", sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = '#ffffff';
    g.fillText(text, W / 2, H / 2 + 2);
    const tex = new T.CanvasTexture(cv);
    if (T.SRGBColorSpace) tex.colorSpace = T.SRGBColorSpace;
    tex.anisotropy = 4;
    _towerLabelTex[type] = tex;
    return tex;
  }

  // 塔顶标识精灵：GLB 塔与程序化塔共用（原来只加在程序化分支，GLB 塔在远处依旧认不出）
  function makeTowerLabel(type) {
    const cfg = (window.CFG && window.CFG.towers && window.CFG.towers[type]) || {};
    const label = new T.Sprite(new T.SpriteMaterial({
      map: towerLabelTexture(type, cfg), transparent: true, depthWrite: false, fog: false
    }));
    label.scale.set(1.45, 0.50, 1);
    label.position.set(0, 2.95, 0);
    label.renderOrder = 2;
    return label;
  }

  function makeTower(type) {
    if (_towerSlot(type).ready) {
      const inst = instantiateTowerGLB(type);
      if (inst) {
        const grp = new T.Group();
        grp.add(inst.obj);
        grp.userData.turret = inst.turret;
        grp.userData.base = inst.base;
grp.userData.glTF = true;
        grp.add(makeTowerLabel(type));
        return grp;
      }
    }
    const cfg = window.CFG.towers[type];
    const root = new T.Group();
    const base = new T.Group(); root.add(base);
    base.add(cyl(1.0, 1.15, 0.28, 0x2b3b55, 0, 0.14, 0, 8));
    base.add(cyl(0.82, 0.92, 0.18, cfg.color, 0, 0.36, 0, 8));
    base.add(cyl(0.5, 0.62, 0.5, 0x33455f, 0, 0.65, 0, 8));
    for (let i = 0; i < 4; i++) {
      const a = i / 4 * Math.PI * 2;
      base.add(box(0.18, 0.42, 0.18, 0x22334c, Math.cos(a) * 0.85, 0.3, Math.sin(a) * 0.85));
    }
collapseInto(base);

    // 打磨：塔底地标环已按用户意见剔除（改由塔顶悬浮标识承担辨识，省下每座 1 个 draw call）

    // 打磨：塔顶悬浮类型标识（GLB 与程序化两条路径共用）
    root.add(makeTowerLabel(type));

    const t = new T.Group(); t.position.y = 0.9; root.add(t);
    if (type === 'flame') {
      t.add(cyl(0.48, 0.55, 0.55, 0x4a3540, 0, 0.25, 0, 8));
      t.add(cyl(0.34, 0.42, 0.4, cfg.color, 0, 0.68, 0, 8));
      t.add(cyl(0.2, 0.3, 0.7, 0xffb066, 0, 1.15, 0, 8));
      t.add(sph(0.18, 0xfff0c0, 0, 1.5, 0, 8));
      t.add(box(0.62, 0.14, 0.2, 0x22334c, 0, 0.85, 0.35));
    } else if (type === 'mg') {
      t.add(box(0.85, 0.4, 0.7, 0x35475f, 0, 0.2, 0));
      t.add(box(0.28, 0.26, 1.15, 0x5a718f, 0, 0.42, 0.35));
      t.add(cyl(0.09, 0.09, 0.9, cfg.color, -0.15, 0.42, 1.15, 6));
      t.add(cyl(0.09, 0.09, 0.9, cfg.color, 0.15, 0.42, 1.15, 6));
      t.add(box(0.5, 0.18, 0.35, 0x22334c, 0, 0.68, -0.1));
    } else if (type === 'frost') {
      // 冰霜塔：三根冰棱
      t.add(cyl(0.5, 0.58, 0.35, 0x2a3f55, 0, 0.16, 0, 8));
      for (let i = 0; i < 3; i++) {
        const a = i / 3 * Math.PI * 2;
        t.add(cyl(0.02, 0.16, 0.85, 0xbfeaff, Math.cos(a) * 0.24, 0.72, Math.sin(a) * 0.24, 5));
      }
      t.add(cyl(0.03, 0.22, 1.15, cfg.color, 0, 0.85, 0, 5));
      t.add(sph(0.12, 0xeaffff, 0, 1.45, 0, 6));
    } else if (type === 'wall') {
      // 元素墙：一面立起来的符文墙
      t.add(box(2.6, 1.1, 0.24, 0x3a2f55, 0, 0.55, 0));
      t.add(box(2.3, 0.12, 0.3, cfg.color, 0, 1.12, 0));
      t.add(box(0.1, 0.9, 0.32, cfg.color, -0.95, 0.55, 0));
      t.add(box(0.1, 0.9, 0.32, cfg.color, 0.95, 0.55, 0));
      t.add(sph(0.16, 0xd9c6ff, 0, 0.6, 0.2, 6));
    } else if (type === 'pierce') {
      // 穿甲炮台：长身管
      t.add(box(0.95, 0.45, 0.85, 0x4a3a22, 0, 0.22, 0));
      t.add(box(0.34, 0.32, 1.7, 0x7a5e33, 0, 0.5, 0.45));
      t.add(cyl(0.11, 0.13, 1.5, cfg.color, 0, 0.52, 1.5, 6));
      t.add(box(0.62, 0.16, 0.4, 0x2b2118, 0, 0.78, -0.15));
    } else if (type === 'drone') {
      // 无人机巢：圆顶 + 天线
      t.add(cyl(0.62, 0.72, 0.32, 0x24435a, 0, 0.16, 0, 8));
      t.add(sph(0.52, 0x2f5f7d, 0, 0.62, 0, 8));
      t.add(cyl(0.06, 0.06, 0.7, cfg.color, 0, 1.05, 0, 4));
      t.add(sph(0.1, 0xcffbff, 0, 1.42, 0, 6));
      for (let i = 0; i < 3; i++) {
        const a = i / 3 * Math.PI * 2;
        t.add(box(0.3, 0.06, 0.14, cfg.color, Math.cos(a) * 0.55, 0.86, Math.sin(a) * 0.55));
      }
    } else if (type === 'mark') {
      // 标记塔：旗杆 + 菱形标记
      t.add(cyl(0.34, 0.42, 0.3, 0x4a4227, 0, 0.15, 0, 6));
      t.add(cyl(0.07, 0.07, 1.5, 0x8a7a44, 0, 1.0, 0, 6));
      t.add(box(0.34, 0.34, 0.34, cfg.color, 0, 1.85, 0));
      t.add(box(0.5, 0.1, 0.1, 0x6a5f33, 0.3, 1.55, 0));
    } else if (type === 'hound') {
      // 傀儡猎犬：笼式底座
      t.add(box(0.95, 0.3, 0.95, 0x3d3050, 0, 0.15, 0));
      for (let i = 0; i < 4; i++) {
        const a = i / 4 * Math.PI * 2 + Math.PI / 4;
        t.add(box(0.1, 0.95, 0.1, 0x6a5a8f, Math.cos(a) * 0.42, 0.72, Math.sin(a) * 0.42));
      }
      t.add(box(0.8, 0.12, 0.8, cfg.color, 0, 1.22, 0));
      t.add(sph(0.16, 0xe6d4ff, 0, 0.5, 0, 6));
    } else {
      t.add(box(0.8, 0.35, 0.8, 0x3b3450, 0, 0.18, 0));
      t.add(cyl(0.3, 0.38, 0.4, cfg.color, 0, 0.5, 0, 6));
      t.add(box(0.18, 0.18, 1.3, 0x6a5a8f, 0, 0.72, 0.4));
      t.add(box(1.2, 0.12, 0.14, 0xb9a2ff, 0, 0.82, 0.95));
      t.add(box(0.12, 0.12, 0.5, 0xffffff, 0, 0.9, 1.0));
    }
    collapseInto(t);
    root.userData.turret = t;
    root.userData.type = type;
    return root;
  }

  // ===== Boss：石甲巨兽（程序化甲壳贴图 + 三平面 UV + 伪 AO） =====
  let _shellTex = null;
  function shellTex() {
    if (_shellTex) return _shellTex;
    const S = 1024, cv = document.createElement('canvas');
    cv.width = cv.height = S;
    const g = cv.getContext('2d');
    g.fillStyle = '#cfc6b6'; g.fillRect(0, 0, S, S);
    /* 大块斑驳（石质不均） */
    for (let i = 0; i < 240; i++) {
      const x = Math.random() * S, y = Math.random() * S, r = 18 + Math.random() * 130;
      const v = Math.random() > 0.5 ? '228,220,206' : '150,138,122';
      g.fillStyle = 'rgba(' + v + ',' + (0.05 + Math.random() * 0.10).toFixed(3) + ')';
      g.beginPath(); g.arc(x, y, r, 0, 6.2832); g.fill();
    }
    /* 细颗粒 */
    for (let i = 0; i < 24000; i++) {
      const x = Math.random() * S, y = Math.random() * S, b = Math.random() * 80 - 40;
      g.fillStyle = 'rgba(' + Math.round(196 + b) + ',' + Math.round(188 + b) + ',' + Math.round(172 + b) + ',0.34)';
      g.fillRect(x, y, 1.7, 1.7);
    }
    /* 裂纹 */
    g.strokeStyle = 'rgba(58,50,42,0.42)';
    for (let i = 0; i < 30; i++) {
      g.lineWidth = 0.7 + Math.random() * 2.2;
      g.beginPath();
      let x = Math.random() * S, y = Math.random() * S;
      g.moveTo(x, y);
      for (let k = 0; k < 5; k++) {
        x += (Math.random() - 0.5) * 130; y += (Math.random() - 0.5) * 130;
        g.lineTo(x, y);
      }
      g.stroke();
    }
    /* 锈痕：沿垂直方向的暗红渗流 */
    for (let i = 0; i < 46; i++) {
      const x = Math.random() * S, y = Math.random() * S, h = 40 + Math.random() * 190;
      const lg = g.createLinearGradient(x, y, x, y + h);
      lg.addColorStop(0, 'rgba(96,48,32,0.16)');
      lg.addColorStop(1, 'rgba(96,48,32,0)');
      g.fillStyle = lg;
      g.fillRect(x, y, 2 + Math.random() * 7, h);
    }
    const t = new T.CanvasTexture(cv);
    t.wrapS = t.wrapT = T.RepeatWrapping;
    t.anisotropy = 4;
    _shellTex = t;
    return t;
  }

const vmatEnemyShell = new T.MeshStandardMaterial({
    map: shellTex(), vertexColors: true, roughness: 0.90, metalness: 0.04,
    /* 夜景下纯反射会黑成一团：给一点极弱的自发光把暗部垫起来，但不至于变成"发光塑料"
       打磨：0x2a201b/0.55 → 0x33261f/0.72，黑甲敌人的轮廓在远处也能从地面里分出来 */
    emissive: 0x33261f, emissiveIntensity: 0.72
  });
  const vmatEnemyGlow = new T.MeshBasicMaterial({ vertexColors: true });

  /* 三平面 UV：按顶点法线主轴投影，球/柱/棱柱都不会被拉伸 */
  function bakeTriplanar(geo, tile) {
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

  /* 伪 AO：越靠下越暗，模拟长期积灰与自遮蔽 */
  function shadeByHeight(mesh, y0, y1, lo, hi) {
    const g = mesh.geometry, pos = g.attributes.position, col = g.attributes.color;
    if (!col) return;
    for (let i = 0; i < pos.count; i++) {
      const t = Math.min(1, Math.max(0, (pos.getY(i) - y0) / (y1 - y0)));
      const k = lo + (hi - lo) * t;
      col.setXYZ(i, Math.min(1, col.getX(i) * k), Math.min(1, col.getY(i) * k), Math.min(1, col.getZ(i) * k));
    }
    col.needsUpdate = true;
  }

  /* 沿 Y 的尖锥（顶半径收到 0.01，避免退化） */
  function coneY(r, h, color, x, y, z, rx, ry, rz, seg) {
    const m = cyl(0.012, r, h, color, x, y, z, seg || 6);
    if (rx || ry || rz) m.rotation.set(rx || 0, ry || 0, rz || 0);
    return m;
  }

  /* ===== Boss 形体：约 5.1 m 高（root.scale 2.3 → 11.7 m）===== */
  /* ================= Boss glb（混元3D 白模 → Blender 切分实体化） ================= */
  // 加载一次，所有 Boss 实例 clone 它。失败则 bossGLB 保持 null，makeEnemy 回退程序化形体。
  const bossGLB = { scene: null, ready: false, failed: false, loading: false };
  const allyGLB = { scene: null, mixer: null, clips: null, ready: false, failed: false, loading: false };
  const AXIS_X = new T.Vector3(1, 0, 0);
  const AXIS_Y = new T.Vector3(0, 1, 0);
  const AXIS_Z = new T.Vector3(0, 0, 1);
  const _q = new T.Quaternion();
  const _qid = new T.Quaternion();
  const _q2 = new T.Quaternion();

  function loadBossGLB(url, onDone) {
    // 注意：这个函数在 render loop 里被每帧调用。ready / loading / failed 之后必须直接返回、
    // 不再触发 onDone，否则就绪后每帧都会重复回调（之前控制台每帧刷"已接入 glb Boss"就是这个）
    if (bossGLB.ready || bossGLB.loading || bossGLB.failed) return;
    if (!T.GLTFLoader) { console.warn('[BossGLB] 没有 GLTFLoader，保持程序化 Boss'); bossGLB.failed = true; if (onDone) onDone(null); return; }
    bossGLB.loading = true;
    loadGLBFile('boss', url, function (g) {
      const obj = g.scene;
      // 5 个 mesh 共用一份材质：每个 mesh 各建一份就是 5 次着色器编译 + 5 份状态切换。
      // 但必须复用 glb 自带的那份材质，不能凭空新建 —— 新建会把 glb 里的石材贴图丢掉，
      // BOSS 之前一直是白模就是这个原因。
      let bossMat = null;
      obj.traverse(function (o) {
        if (bossMat || !o.isMesh || !o.material) return;
        bossMat = o.material;
      });
      if (bossMat) {
        bossMat.color.setHex(0xffffff);   // 贴图自带明暗，别再压色
        bossMat.roughness = 0.88;
        bossMat.metalness = 0.04;
        // 火山玄武岩：自发光走暗红，缝隙在夜里透出一点余温
        bossMat.emissive.setHex(0x220806);
        bossMat.emissiveIntensity = 0.62;
        // 混元3D 的模型带 COLOR_0 顶点色，会和 baseColor 贴图相乘、把石头冲成白斑，必须关掉
        bossMat.vertexColors = false;
        if (bossMat.normalMap) bossMat.normalScale.set(0.75, 0.75);
      } else {
        bossMat = new T.MeshStandardMaterial({
          color: 0x9b8f7e, roughness: 0.86, metalness: 0.04,
          emissive: 0x2b2b30, emissiveIntensity: 0.85
        });
      }
      obj.traverse(function (o) {
        if (!o.isMesh) return;
        o.castShadow = true;
        o.receiveShadow = true;
        o.material = bossMat;
        o.frustumCulled = false;
        if (o.name.indexOf('Joint') === 0) o.scale.setScalar(0.92);
      });
      // 归一化到旧 Boss 的原始高度 5.1（外层还会乘 CFG.enemies.boss.scale）
      obj.updateMatrixWorld(true);
      const b0 = new T.Box3().setFromObject(obj);
      const h0 = Math.max(0.001, b0.max.y - b0.min.y);
      obj.scale.setScalar(5.1 / h0);
      obj.updateMatrixWorld(true);
      const b1 = new T.Box3().setFromObject(obj);
      obj.position.y -= b1.min.y;
      obj.position.x -= (b1.min.x + b1.max.x) / 2;
      obj.position.z -= (b1.min.z + b1.max.z) / 2;
      bossGLB.scene = obj;
      bossGLB.ready = true;
      bossGLB.loading = false;
      console.log('[BossGLB] ready, h=' + h0.toFixed(2) + ' -> 5.10');
      if (onDone) onDone(obj);
    }, undefined, function (e) {
      bossGLB.loading = false;
      bossGLB.failed = true;
      console.warn('[BossGLB] 加载失败，回退程序化 Boss', e);
      if (onDone) onDone(null);
    });
  }

  // ===== 写实重甲队友 glb =====
  // 链路：混元3D 本地生成白模 → 平面投影贴图（11.8 万面）→ Blender 脚本绑骨 17 根 →
  //       idle / walk / run 三个循环动画 → glb。模型带 COLOR_0 顶点色，必须关掉 vertexColors，
  //       否则会和 baseColor 贴图相乘、把重甲冲成白斑（BOSS 踩过这个坑）。
  function loadAllyGLB(url, onDone) {
    if (allyGLB.ready || allyGLB.loading || allyGLB.failed) return;
    if (!T.GLTFLoader) { allyGLB.failed = true; if (onDone) onDone(null); return; }
    allyGLB.loading = true;
    loadGLBFile('ally', url, function (g) {
      const obj = g.scene;
      const mats = [];
      obj.traverse(function (o) {
        if (!o.isMesh) return;
        o.castShadow = true; o.receiveShadow = true;
        o.frustumCulled = false;                 // 蒙皮后包围盒不准，别让它被裁掉
        const src = Array.isArray(o.material) ? o.material : [o.material];
        const dup = src.map(function (m) {
          const c = m.clone();
          c.vertexColors = false;
          // 夜景没有环境贴图：metalness 高 = 不反射任何东西 = 纯黑。BOSS 那边同样压到 0.04。
          c.metalness = 0.08;
          c.roughness = 0.74;
          // 用贴图本身当自发光贴图，暗场里保住甲片细节（强度很低，不会灰掉）
          if (c.map) { c.emissiveMap = c.map; c.emissive.setHex(0xffffff); c.emissiveIntensity = 0.20; }
          c.envMapIntensity = 0.85;
          mats.push(c);
          return c;
        });
        o.material = Array.isArray(o.material) ? dup : dup[0];
      });

      // 归一化到 1.95m（重甲兵设定身高）：脚底落 0、水平居中
      obj.updateMatrixWorld(true);
      const b0 = new T.Box3().setFromObject(obj);
      const h0 = Math.max(0.001, b0.max.y - b0.min.y);
      obj.scale.multiplyScalar(1.95 / h0);
      obj.updateMatrixWorld(true);
      const b1 = new T.Box3().setFromObject(obj);
      obj.position.y -= b1.min.y;
      obj.position.x -= (b1.min.x + b1.max.x) / 2;
      obj.position.z -= (b1.min.z + b1.max.z) / 2;

      const clips = g.animations || [];
      let mixer = null;
      const actions = {};
      if (clips.length && T.AnimationMixer) {
        mixer = new T.AnimationMixer(obj);
        for (const c of clips) {
          const nm = (c.name || '').toLowerCase();
          const act = mixer.clipAction(c);
          act.setLoop(T.LoopRepeat, Infinity);
          act.clampWhenFinished = false;
          actions[nm] = act;
        }
        if (actions.idle) { actions.idle.play(); actions.idle.setEffectiveWeight(1); }
      }

      const root = new T.Group();
      root.add(obj);
      root.userData.rigged = true;
      root.userData.glb = obj;
      root.userData.mixer = mixer;
      root.userData.actions = actions;
      root.userData.clipNames = clips.map(function (c) { return c.name; });
      root.userData.fxMats = mats;          // 灵魂态半透明直接复用这批克隆材质
      root.userData.body = obj;
      root.userData.arms = [];              // 兼容旧分支的空数组
      root.userData.legs = [];
      root.userData.gun = null;
      root.userData.muzzle = null;

      allyGLB.scene = root; allyGLB.mixer = mixer; allyGLB.clips = clips;
      allyGLB.ready = true; allyGLB.loading = false;
      console.log('[AllyGLB] ready h=' + h0.toFixed(2) + ' clips=' + root.userData.clipNames.join('/') + ' mats=' + mats.length);
      if (onDone) onDone(root);
    }, undefined, function (e) {
      allyGLB.loading = false; allyGLB.failed = true;
      console.warn('[AllyGLB] 加载失败，回退程序化队友', e);
      if (onDone) onDone(null);
    });
  }

  // 从一个 glb 场景 clone 出可独立动的 Boss（记录各关节的初始四元数）
  function instantiateBossGLB() {
    const inst = bossGLB.scene.clone(true);
    const arms = { L: null, R: null, body: null, proc: false, baseQ: {}, legL: null, legR: null };
    inst.traverse(function (o) {
      if (!o.isMesh && !o.isObject3D) return;
      if (o.name === 'ArmL') { arms.L = o; arms.baseQ.L = o.quaternion.clone(); }
      else if (o.name === 'ArmR') { arms.R = o; arms.baseQ.R = o.quaternion.clone(); }
      else if (o.name === 'LegL') { arms.legL = o; arms.baseQ.legL = o.quaternion.clone(); }
      else if (o.name === 'LegR') { arms.legR = o; arms.baseQ.legR = o.quaternion.clone(); }
      else if (o.name === 'BossBody') arms.body = o;
    });
    return { obj: inst, arms: arms };
  }

  /* ===== P17 拾荒巨兽 glb（第 2 关第 5 波 BOSS）
     链路：混元3D 图生3D 出白模 → Blender 切掉地面底座 + 折叠减面到 6 万面 + 顶点色 → glb。
     单网格无骨骼，origin 已放在髋部，所以 Three.js 里绕 X 轴旋转 = 整只前倾（投掷 / 冲撞都用它）。
     加载失败时 makeEnemy 回退到程序化 buildScrapBehemoth。 */
  const scrapGLB = { scene: null, ready: false, failed: false, loading: false };

  function loadScrapGLB(url, onDone) {
    if (scrapGLB.ready || scrapGLB.loading || scrapGLB.failed) return;
    if (!T.GLTFLoader) { scrapGLB.failed = true; if (onDone) onDone(null); return; }
    scrapGLB.loading = true;
    loadGLBFile('scrapper', url, function (g) {
      const obj = g.scene;
      let mat = null;
      obj.traverse(function (o) {
        if (mat || !o.isMesh || !o.material) return;
        mat = o.material;
      });
      if (mat) {
        // 有贴图的版本（Blender 烘的锈铁 baseColor）就不要顶点色相乘，否则二次压暗
        const hasMap = !!mat.map;
        // GLTFLoader 见到 COLOR_0 会自己把 vertexColors 置 true，用这个判断有没有顶点色，
        // 否则无贴图又无顶点色时会被当成 vertexColors 渲染 → 属性缺失 → 全黑。
        const hasVCol = !!mat.vertexColors;
        mat.vertexColors = hasVCol && !hasMap;
        if (hasMap) {
          // Blender 烘的 baseColor + roughnessMap + metalnessMap，全部按原值走
          mat.color.setHex(0xffffff);
          mat.roughness = 1.0;
          // 金属度不能给 1.0 当纯乘数：这场景没有 environment map，metalness=1 的面
          // 反射不到任何东西，直接变黑洞。
          mat.metalness = 0.34;
        } else if (hasVCol) {
          // 顶点色版（p17_vcol.py）：分区颜色已经算进顶点，颜色就是最终值
          mat.color.setHex(0xffffff);
          mat.roughness = 0.78;
          mat.metalness = 0.22;
        } else {
          // 纯色兜底
          mat.color.setRGB(0.34, 0.27, 0.22);
          mat.roughness = 0.82;
          mat.metalness = 0.06;
        }
        mat.side = T.DoubleSide;
        // 减面后如果走 smooth，所有棱角都会被磨圆，5 米的大模型会看起来像泥塑。
        // 废铁机甲要的是硬边块面，直接 flat shading。
        mat.flatShading = true;
        mat.emissive.setHex(0x140600);      // 夜景里留一点余温，避免整只糊成黑块
        mat.emissiveIntensity = 0.25;
        mat.needsUpdate = true;
      } else {
        mat = new T.MeshStandardMaterial({ color: 0x8a5545, roughness: 0.8, metalness: 0.12 });
      }
      let tri = 0;
      obj.traverse(function (o) {
        if (!o.isMesh) return;
        o.castShadow = true;
        o.receiveShadow = true;
        o.frustumCulled = false;
        o.material = mat;
        const g2 = o.geometry;
        if (g2) tri += (g2.index ? g2.index.count : g2.attributes.position.count) / 3;
      });
      obj.updateMatrixWorld(true);
      const b0 = new T.Box3().setFromObject(obj);
      const h0 = Math.max(0.001, b0.max.y - b0.min.y);
      obj.scale.setScalar(5.0 / h0);          // 统一到 5.0 m（背堆顶），肩高约 3.8
      obj.updateMatrixWorld(true);
      const b1 = new T.Box3().setFromObject(obj);
      obj.position.y -= b1.min.y;             // 脚底贴地
      obj.position.x -= (b1.min.x + b1.max.x) / 2;
      obj.position.z -= (b1.min.z + b1.max.z) / 2;
      scrapGLB.scene = obj;
      scrapGLB.ready = true;
      scrapGLB.loading = false;
      console.log('[ScrapGLB] ready h=' + h0.toFixed(2) + ' -> 5.00  tris=' + Math.round(tri));
      if (onDone) onDone(obj);
    }, undefined, function (e) {
      scrapGLB.loading = false;
      scrapGLB.failed = true;
      console.warn('[ScrapGLB] 加载失败，回退程序化拾荒巨兽', e);
      if (onDone) onDone(null);
    });
  }

  function instantiateScrapGLB() {
    const inst = scrapGLB.scene.clone(true);
    const arms = { L: null, R: null, body: null, proc: false, baseQ: {}, single: false, legs: {} };
    inst.traverse(function (o) {
      if (o.name === 'BossBody') arms.body = o;
      else if (o.name === 'LegFL' || o.name === 'LegFR' || o.name === 'LegBL' || o.name === 'LegBR') {
        arms.legs[o.name] = o;
        arms.baseQ[o.name] = o.quaternion.clone();
      }
    });
    // 没切手臂：BossBody 同时充当左右臂，proc 分支让 poseBossArms 直接改 rotation.x
    if (arms.body) {
      arms.body.rotation.order = 'YXZ';
      arms.L = arms.body;
      arms.R = arms.body;
      arms.baseQ.L = arms.body.quaternion.clone();
      arms.baseQ.R = arms.body.quaternion.clone();
      arms.single = true;
    }
    return { obj: inst, arms: arms };
  }

  /* 四足步态：对角腿同相（FL+BR / FR+BL），绕髋前后摆。
     ph = 相位（弧度，外部按步频累加），amp = 摆动幅度（弧度） */
  function poseScrapLegs(root, ph, amp, frontLift) {
    const it = root && root.userData && root.userData.arms;
    if (!it || !it.legs) return;
    const L = it.legs, bq = it.baseQ;
    const fl = frontLift || 0;              // 前腿额外抬起（投掷预警时用）
    const s1 = Math.sin(ph) * amp + fl;
    const s2 = Math.sin(ph + Math.PI) * amp + fl;
    _q.setFromAxisAngle(AXIS_X, s1);
    if (L.LegFL) L.LegFL.quaternion.copy(bq.LegFL).multiply(_q);
    if (L.LegBR) L.LegBR.quaternion.copy(bq.LegBR).multiply(_q);
    _q.setFromAxisAngle(AXIS_X, s2);
    if (L.LegFR) L.LegFR.quaternion.copy(bq.LegFR).multiply(_q);
    if (L.LegBL) L.LegBL.quaternion.copy(bq.LegBL).multiply(_q);
  }

  /* ===== P17 第 2 关关底 BOSS「空港塔台」=====
     纯 Blender 程序化硬表面（p17_tower.py）：四条液压支腿 + 塔柱 + 六边形玻璃舱
     + 顶盖 + 雷达碟 + 双探照灯。19 个独立节点，高度统一到 9.0 m。 */
  const airTowerGLB = { scene: null, ready: false, failed: false, loading: false };

  function loadAirTowerGLB(url, onDone) {
    if (airTowerGLB.ready || airTowerGLB.loading || airTowerGLB.failed) return;
    if (!T.GLTFLoader) { airTowerGLB.failed = true; if (onDone) onDone(null); return; }
    airTowerGLB.loading = true;
    loadGLBFile('tower', url, function (g) {
      const obj = g.scene;
      let mat = null;
      obj.traverse(function (o) {
        if (mat || !o.isMesh || !o.material) return;
        mat = o.material;
      });
      if (mat) {
        mat.vertexColors = true;
        mat.color.setHex(0xffffff);
        mat.roughness = 0.76;
        mat.metalness = 0.26;
        mat.side = T.DoubleSide;
        mat.flatShading = true;
        mat.emissive.setHex(0x0a0604);
        mat.emissiveIntensity = 0.2;
        mat.needsUpdate = true;
      }
      let tri = 0;
      obj.traverse(function (o) {
        if (!o.isMesh) return;
        o.castShadow = true;
        o.receiveShadow = true;
        o.frustumCulled = false;
        if (mat) o.material = mat;
        const g2 = o.geometry;
        if (g2) tri += (g2.index ? g2.index.count : g2.attributes.position.count) / 3;
      });
      obj.updateMatrixWorld(true);
      const b0 = new T.Box3().setFromObject(obj);
      const h0 = Math.max(0.001, b0.max.y - b0.min.y);
      obj.scale.setScalar(9.0 / h0);
      obj.updateMatrixWorld(true);
      const b1 = new T.Box3().setFromObject(obj);
      obj.position.y -= b1.min.y;
      obj.position.x -= (b1.min.x + b1.max.x) / 2;
      obj.position.z -= (b1.min.z + b1.max.z) / 2;
      airTowerGLB.scene = obj;
      airTowerGLB.ready = true;
      airTowerGLB.loading = false;
      console.log('[TowerGLB] ready h=' + h0.toFixed(2) + ' -> 9.00  tris=' + Math.round(tri));
      if (onDone) onDone(obj);
    }, undefined, function (e) {
      airTowerGLB.loading = false;
      airTowerGLB.failed = true;
      console.warn('[TowerGLB] 加载失败，回退程序化塔台', e);
      if (onDone) onDone(null);
    });
  }

  function instantiateAirTowerGLB() {
    const inst = airTowerGLB.scene.clone(true);
    const p = { isTower: true, isGLB: true, legs: {}, radar: null, spots: [],
      glass: null, core: null, lenses: [], baseQ: {}, baseP: {}, upper: [] };
    // 舱体及以上的部件：攻击/受击时整体抖动、下沉都作用在它们身上
    const UPPER = { CabFloor: 1, CabWarn: 1, CabFrame: 1, CabGlass: 1, Roof: 1,
      RadarPost: 1, Radar: 1, SpotL: 1, SpotR: 1, SpotLLens: 1, SpotRLens: 1,
      RoofGear: 1, CabCore: 1 };
    inst.traverse(function (o) {
      if (/^Leg[ABCD]$/.test(o.name)) {
        p.legs[o.name] = o;
        p.baseP[o.name] = o.position.clone();
      } else if (o.name === 'Radar') {
        p.radar = o;
        p.baseQ.radar = o.quaternion.clone();
      } else if (o.name === 'SpotL' || o.name === 'SpotR') {
        p.spots.push(o);
        p.baseQ[o.name] = o.quaternion.clone();
      } else if (o.name === 'SpotLLens' || o.name === 'SpotRLens') {
        p.lenses.push(o);
      } else if (o.name === 'CabGlass') {
        p.glass = o;
      } else if (o.name === 'CabCore') {
        p.core = o;
      }
      if (UPPER[o.name]) {
        p.baseP[o.name] = o.position.clone();
        // 只推"父级不在 UPPER 里"的顶层件，避免父子同时偏移叠成两倍下沉
        if (!(o.parent && UPPER[o.parent.name])) p.upper.push(o);
      }
    });
    return { obj: inst, parts: p };
  }

  /* 塔台姿态：radarYaw 雷达方位、sag 液压泄压下沉（米）、spotYaw 未锁定时灯左右扫、
     aim = { yaw: 目标水平方位(弧度), up: 灯头抬起 0..1, recoil: 开火后坐 0..1 }。
     aim 有值时两盏灯不再扫射，而是直接咬住目标方向——这是"探照锁定"的攻击姿势。 */
  function poseAirTowerGLB(root, radarYaw, sag, spotYaw, aim) {
    const p = root && root.userData && root.userData.arms;
    if (!p || !p.isTower) return;
    if (p.radar) {
      _q.setFromAxisAngle(AXIS_Y, radarYaw);
      p.radar.quaternion.copy(p.baseQ.radar).multiply(_q);
    }
    const sg = sag || 0;
    for (const k in p.legs) {
      const b = p.baseP[k];
      if (!b) continue;
      p.legs[k].position.set(b.x, b.y - sg * 0.55, b.z);
    }

    const rc = aim && aim.recoil ? aim.recoil : 0;
    const shake = rc > 0 ? Math.sin(performance.now() * 0.045) * 0.055 * rc : 0;

    // 上层舱体整体下沉（瞄准时压重心）+ 开火后坐抖动
    if (p.upper) {
      for (let i = 0; i < p.upper.length; i++) {
        const o = p.upper[i], b = p.baseP[o.name];
        if (!b) continue;
        o.position.set(b.x, b.y - sg * 0.30 + shake, b.z);
      }
    }

    if (p.spots.length) {
      for (let i = 0; i < p.spots.length; i++) {
        const o = p.spots[i], nm = o.name;
        if (!p.baseQ[nm]) continue;
        let q;
        if (aim && aim.yaw !== undefined) {
          // 灯筒原始朝向：SpotL → -Z，SpotR → +Z，绕世界 Y 转到目标方位
          const th = (nm === 'SpotL')
            ? Math.atan2(-Math.cos(aim.yaw), Math.sin(aim.yaw))
            : Math.atan2(Math.cos(aim.yaw), -Math.sin(aim.yaw));
          _q.setFromAxisAngle(AXIS_Y, th);
          q = p.baseQ[nm].clone().multiply(_q);
          // 灯头俯仰（往上抬一点打远处的塔）
          _q2.setFromAxisAngle(AXIS_X, -(aim.up || 0) * 0.34);
          q.multiply(_q2);
          o.quaternion.copy(q);
        } else {
          _q.setFromAxisAngle(AXIS_Z, (spotYaw || 0) * (i === 0 ? 1 : -1));
          o.quaternion.copy(p.baseQ[nm]).multiply(_q);
        }
      }
    }
  }

  /* 灯口世界坐标（main.js 用来画光柱） */
  function airTowerLampWorld(root) {
    const p = root && root.userData && root.userData.arms;
    if (!p || !p.isTower || !p.lenses) return [];
    const out = [];
    root.updateMatrixWorld(true);
    for (let i = 0; i < p.lenses.length; i++) {
      out.push(p.lenses[i].getWorldPosition(new T.Vector3()));
    }
    return out;
  }

  /* 破舱：管制失效阶段把玻璃面隐藏，露出里面的核心 */
  function airTowerGlassBreak(root, broken) {
    const p = root && root.userData && root.userData.arms;
    if (!p || !p.isTower || !p.glass) return;
    p.glass.visible = !broken;
    if (p.core && p.core.material && p.core.material.emissive) {
      p.core.material.emissiveIntensity = broken ? 1.6 : 0.0;
    }
  }

  /* ===== P17 第 2 关第 10 波 BOSS「断翼运载机」=====
     半截运输机 + 腹部四台钢索吊挂旋翼 + 吊篮。悬停高度由 main.js 控制，
     四台旋翼各自独立旋转，可被打掉（掉一台转速降、掉两台降高）。 */
  const dropGLB = { scene: null, ready: false, failed: false, loading: false };

  function loadDropshipGLB(url, onDone) {
    if (dropGLB.ready || dropGLB.loading || dropGLB.failed) return;
    if (!T.GLTFLoader) { dropGLB.failed = true; if (onDone) onDone(null); return; }
    dropGLB.loading = true;
    loadGLBFile('dropship', url, function (g) {
      const obj = g.scene;
      let mat = null;
      obj.traverse(function (o) {
        if (mat || !o.isMesh || !o.material) return;
        mat = o.material;
      });
      if (mat) {
        mat.vertexColors = true;
        mat.color.setHex(0xffffff);
        mat.roughness = 0.80;
        mat.metalness = 0.20;
        mat.side = T.DoubleSide;
        mat.flatShading = true;
        mat.emissive.setHex(0x0a0604);
        mat.emissiveIntensity = 0.22;
        mat.needsUpdate = true;
      }
      let tri = 0;
      obj.traverse(function (o) {
        if (!o.isMesh) return;
        o.castShadow = true;
        o.receiveShadow = true;
        o.frustumCulled = false;
        if (mat) o.material = mat;
        const g2 = o.geometry;
        if (g2) tri += (g2.index ? g2.index.count : g2.attributes.position.count) / 3;
      });
      obj.updateMatrixWorld(true);
      const b0 = new T.Box3().setFromObject(obj);
      const lenX = Math.max(0.001, Math.max(b0.max.x - b0.min.x, b0.max.z - b0.min.z));
      obj.scale.setScalar(13.0 / lenX);       // 机长（含旋翼跨度）统一到 13 m
      obj.updateMatrixWorld(true);
      const b1 = new T.Box3().setFromObject(obj);
      obj.position.x -= (b1.min.x + b1.max.x) / 2;
      obj.position.z -= (b1.min.z + b1.max.z) / 2;
      // 机身顶面贴到 y=0，main.js 再用悬停高度整体抬起来
      obj.position.y -= b1.max.y;
      dropGLB.scene = obj;
      dropGLB.ready = true;
      dropGLB.loading = false;
      console.log('[DropGLB] ready span=' + lenX.toFixed(2) + ' -> 13.0  tris=' + Math.round(tri));
      if (onDone) onDone(obj);
    }, undefined, function (e) {
      dropGLB.loading = false;
      dropGLB.failed = true;
      console.warn('[DropGLB] 加载失败，回退程序化运载机', e);
      if (onDone) onDone(null);
    });
  }

  function instantiateDropshipGLB() {
    const inst = dropGLB.scene.clone(true);
    const p = { isDrop: true, isGLB: true, rotors: [], blades: [], basket: null, baseQ: {} };
    inst.traverse(function (o) {
      if (/^Rotor[ABCD]$/.test(o.name)) {
        p.rotors.push(o);
        p.baseQ[o.name] = o.quaternion.clone();
      } else if (/^Rotor[ABCD]Blades$/.test(o.name)) {
        p.blades.push(o);
        p.baseQ[o.name] = o.quaternion.clone();
      } else if (o.name === 'Basket') {
        p.basket = o;
      }
    });
    return { obj: inst, parts: p };
  }

  /* 旋翼姿态：alive 是 0..1 的存活比（1 = 四台全转）。
     掉旋翼时对应的桨叶停转并缩小，视觉上"被打掉了"。
     st 可选：{ open: 0..1 开舱投兵幅度, swing: 吊篮摆动, boost: 转速倍率 } */
  function poseDropshipRotors(root, t, alive, st) {
    const p = root && root.userData && root.userData.arms;
    if (!p || !p.isDrop) return;
    const s = st || {};
    const boost = s.boost === undefined ? 1 : s.boost;
    const n = p.blades.length;
    for (let i = 0; i < n; i++) {
      const b = p.blades[i];
      const on = (i / Math.max(1, n)) < (alive === undefined ? 1 : alive);
      const spd = on ? (18 + i * 1.5) * boost : 0;
      _q.setFromAxisAngle(AXIS_Y, t * spd + i * 0.7);
      b.quaternion.copy(p.baseQ[b.name] || _qid).multiply(_q);
      b.scale.setScalar(on ? 1 : 0.001);     // 打掉的旋翼直接消失
    }
    for (let i = 0; i < p.rotors.length; i++) {
      const r = p.rotors[i];
      const on = (i / Math.max(1, n)) < (alive === undefined ? 1 : alive);
      _q.setFromAxisAngle(AXIS_Z, on ? 0 : 0.22);
      r.quaternion.copy(p.baseQ[r.name] || _qid).multiply(_q);
    }
    // 吊篮：投兵时整篮向前下方摆开（开舱），平时轻微随风晃
    if (p.basket) {
      const open = s.open || 0;
      const sw = (s.swing || 0) + Math.sin(t * 1.7) * 0.05;
      p.basket.rotation.x = -open * 0.75 + sw * 0.25;
      p.basket.rotation.z = sw * 0.4;
    }
  }

  // 统一姿势接口：程序化版走欧拉，glb 版走四元数增量（不能覆盖节点自带朝向）
  function poseBossArms(root, a) {
    const arms = root && root.userData && root.userData.arms;
    if (!arms || !arms.L || !arms.R) return;
    if (arms.proc) {
      arms.L.rotation.x = a;
      arms.R.rotation.x = a;
      return;
    }
    _q.setFromAxisAngle(AXIS_X, a);
    arms.L.quaternion.copy(arms.baseQ.L).multiply(_q);
    arms.R.quaternion.copy(arms.baseQ.R).multiply(_q);
  }

  // BOSS 步态：两条腿反相绕髋前后摆（局部 X 轴）。aL / aR 弧度
  function poseBossLegs(root, aL, aR) {
    const it = root && root.userData && root.userData.arms;
    if (!it || !it.legL || !it.legR) return;
    _q.setFromAxisAngle(AXIS_X, aL);
    it.legL.quaternion.copy(it.baseQ.legL).multiply(_q);
    _q.setFromAxisAngle(AXIS_X, aR);
    it.legR.quaternion.copy(it.baseQ.legR).multiply(_q);
  }

  function buildBossBody(body, armL, armR) {
    const shell = 0xbbaa9c, shellD = 0x745e52, shellL = 0xd8c2b0,
      iron = 0x757b83, ember = 0xff7a3c, eyeC = 0xff3a2a;

    /* ---- 腿：脚 0.18 / 小腿 1.29 / 膝 1.45 / 大腿 0.85 —— 腿占总高约 45% ---- */
    for (const s of [-1, 1]) {
      body.add(box(0.50, 0.18, 0.62, shellD, s * 0.52, 0.09, 0.09));
      for (let k = 0; k < 3; k++) {
        body.add(coneY(0.055, 0.26, shellL, s * 0.52 + (k - 1) * 0.15, 0.08, 0.42, 1.42, 0, 0, 4));
      }
      body.add(cyl(0.24, 0.30, 1.29, shell, s * 0.52, 0.80, 0, 8));
      body.add(cyl(0.31, 0.28, 0.16, shellL, s * 0.52, 0.20, 0, 8));
      body.add(sph(0.30, shellD, s * 0.52, 0.34, 0.02, 6));
      body.add(sph(0.34, shellD, s * 0.52, 1.45, 0.02, 8));
      body.add(cyl(0.32, 0.40, 0.85, shell, s * 0.54, 1.88, 0, 8));
      body.add(box(0.46, 0.30, 0.50, shellL, s * 0.54, 2.18, 0.02));
    }

    /* ---- 髋 / 腰 / 胸 ---- */
    body.add(cyl(0.66, 0.80, 0.28, shellD, 0, 2.42, 0, 8));
    body.add(taperBox(1.32, 0.94, 1.10, 0.86, 0.46, shellD, 0, 2.72, 0, -Math.PI / 2, 0, 0));
    body.add(taperBox(1.98, 1.16, 1.30, 0.92, 1.02, shell, 0, 3.46, 0, -Math.PI / 2, 0, 0));

    /* ---- 胸甲三层（中段前凸，假装弧面）+ 下沿压边 ---- */
    const plates = [
      [3.90, 1.94, 0.26, 1.20, shellL, 0.06],
      [3.58, 1.80, 0.30, 1.14, shell, 0.09],
      [3.24, 1.52, 0.30, 1.02, shellD, 0.05]
    ];
    for (const pl of plates) {
      body.add(box(pl[1], pl[2], pl[3], pl[4], 0, pl[0], pl[5]));
      body.add(box(pl[1] * 0.96, 0.05, pl[3] * 0.96, shellD, 0, pl[0] - pl[2] / 2 - 0.01, pl[5] + 0.01));
    }
    /* 两侧胸甲折角，破掉正面平板感 */
    for (const s of [-1, 1]) {
      body.add(box(0.26, 0.58, 0.74, shellD, s * 0.94, 3.58, 0.14, 0, s * 0.34, 0));
    }
    /* 胸口 V 形胸线：两条斜板，从肩窝收到核心上方 */
    for (const s of [-1, 1]) {
      body.add(box(0.16, 0.62, 0.10, shellL, s * 0.30, 3.72, 0.66, 0, 0, s * 0.42));
    }
    /* 腹甲四片 */
    for (let i = 0; i < 4; i++) {
      body.add(box(0.54, 0.16, 0.14, i % 2 ? shellD : shellL, 0, 3.06 - i * 0.17, 0.52 + (i % 2) * 0.02));
    }

    /* ---- 背甲 + 五根脊刺 ---- */
    body.add(box(1.60, 0.44, 0.20, shellD, 0, 3.76, -0.62));
    body.add(box(1.24, 0.34, 0.18, shellL, 0, 3.36, -0.58));
    const spikes = [[0, 3.92, 1.05], [-0.36, 3.80, 0.90], [0.36, 3.80, 0.90], [-0.64, 3.60, 0.68], [0.64, 3.60, 0.68]];
    for (const sp of spikes) {
      body.add(coneY(0.10, sp[2], shellL, sp[0], sp[1] + sp[2] * 0.34, -0.64, -0.60, 0, 0, 6));
      const tip = coneY(0.045, sp[2] * 0.42, ember, sp[0], sp[1] + sp[2] * 0.72, -0.64 - sp[2] * 0.20, -0.60, 0, 0, 5);
      tip.userData.matKey = 'glow'; body.add(tip);
    }

    /* ---- 肩甲两层 + 肩刺 ---- */
    for (const s of [-1, 1]) {
      /* 外层肩甲：前倾 0.16、外倾，前沿再接一条薄边条，剪影不再是方块 */
      body.add(box(0.98, 0.20, 1.08, shellL, s * 1.24, 4.02, 0.02, 0.16, 0, s * -0.26));
      body.add(box(0.92, 0.09, 0.14, shellD, s * 1.24, 3.92, 0.56, 0.16, 0, s * -0.26));
      body.add(box(0.80, 0.20, 0.94, shellD, s * 1.34, 3.78, 0, 0.20, 0, s * -0.32));
      body.add(box(0.72, 0.08, 0.12, shellL, s * 1.34, 3.68, 0.48, 0.20, 0, s * -0.32));
      body.add(coneY(0.07, 0.44, shellL, s * 1.42, 4.28, -0.08, 0, 0, s * -0.5, 5));
    }

    /* ---- 短颈 + 小头 + 面甲 + 眼缝 + 头冠 + 断柱 ---- */
    body.add(cyl(0.26, 0.32, 0.14, shellD, 0, 4.06, 0.02, 6));
    const head = sph(0.34, shell, 0, 4.31, 0.10, 10);
    head.scale.set(1.16, 0.94, 1.0);
    body.add(head);
    body.add(box(0.62, 0.26, 0.14, shellD, 0, 4.28, 0.36, 0.20, 0, 0));
    body.add(box(0.30, 0.08, 0.10, shellL, 0, 4.46, 0.32, 0.26, 0, 0));
    for (const s of [-1, 1]) {
      const e = box(0.13, 0.045, 0.05, eyeC, s * 0.15, 4.33, 0.42, 0.10, 0, 0);
      e.userData.matKey = 'glow'; body.add(e);
    }
    body.add(box(0.50, 0.13, 0.46, shellD, 0, 4.60, 0));
    for (let i = 0; i < 4; i++) {
      const s = i < 2 ? -1 : 1;
      body.add(coneY(0.05, 0.24, shellL, s * (0.09 + (i % 2) * 0.13), 4.76, -0.02 + (i % 2) * 0.14, 0, 0, 0, 4));
    }
    body.add(cyl(0.07, 0.09, 0.30, iron, 0, 4.80, 0, 6));
    body.add(box(0.15, 0.09, 0.15, iron, 0.04, 4.97, 0.02, 0.2, 0.3, 0));

    /* ---- 双臂：放进独立关节组（原点在肩窝），这样能绕肩抡起来 ---- */
    const armGeo = function (g) {
      g.add(cyl(0.28, 0.34, 0.80, shell, 0, -0.01, 0, 8));      // 上臂
      g.add(sph(0.31, shellD, 0, -0.46, 0.02, 8));              // 肘
      g.add(cyl(0.34, 0.27, 0.86, shell, 0, -0.94, 0.03, 8));   // 前臂
      g.add(cyl(0.35, 0.32, 0.14, shellL, 0, -1.32, 0.03, 8));  // 腕箍
      g.add(box(0.42, 0.44, 0.44, shellD, 0, -1.58, 0.05));     // 手
      for (let k = 0; k < 3; k++) {
        g.add(coneY(0.05, 0.28, shellL, (k - 1) * 0.11, -1.80, 0.12, 0.55, 0, 0, 4));  // 三爪
      }
    };
    armGeo(armL);
    armGeo(armR);

    /* ---- 腰侧断链 ---- */
    for (const s of [-1, 1]) {
      for (let k = 0; k < 6; k++) {
        body.add(box(0.12, 0.06, 0.06, iron, s * 0.72 + (k % 2 ? 0.03 : 0), 2.36 - k * 0.10, 0.12 + k * 0.005,
          0, 0, k % 2 ? 1.57 : 0));
      }
    }

    /* ---- 胸腔核心（围甲在更前面，光从缝里漏） ---- */
    const core = sph(0.18, ember, 0, 3.52, 0.58, 8);
    core.userData.matKey = 'glow'; body.add(core);
    body.add(box(0.46, 0.16, 0.12, shellD, 0, 3.74, 0.62));
    body.add(box(0.46, 0.16, 0.12, shellD, 0, 3.30, 0.62));
    body.add(box(0.16, 0.44, 0.12, shellD, -0.34, 3.52, 0.62));
    body.add(box(0.16, 0.44, 0.12, shellD, 0.34, 3.52, 0.62));
  }

  /* 合并后换材质、补 UV、补 AO */
  function upgradeBoss(body) {
    for (const m of body.children.slice()) {
      if (m.userData.matKey === 'glow') {
        m.material = vmatEnemyGlow;
      } else {
        m.material = vmatEnemyShell;
        bakeTriplanar(m.geometry, 2.4);
        shadeByHeight(m, 0, 5.1, 0.80, 1.06);
      }
      m.castShadow = true;
      m.receiveShadow = false;
    }
  }

  /* ===== P17 第 2 关 BOSS ①：拾荒巨兽 =====
     四足机甲兽，躯干是焊得七扭八歪的废铁装甲，背上驮着一整堆拆下来的飞机零件
     （机翼残片 / 螺旋桨桨叶 / 起落架支柱 / 天线），胸口嵌一个橙色熔炉核心。
     肩高约 3.8 m、含背上废铁堆总高约 5.2 m，root.scale 用 1.0 直接落地。
     右手是投掷臂：拆背上的零件往外砸（main.js 用 root.userData.arms.R 驱动）。 */
  function buildScrapBehemoth(body, armL, armR) {
    const rust = 0x8a5545, rustD = 0x543026, iron = 0x6e675c, ironL = 0x9aa1a8,
      char = 0x2e2620, ember = 0xff8a2a, emberL = 0xffd24a;

    /* ---- 四足：起落架液压柱改的腿（粗壮，撑得住 5 米高的身子）---- */
    const legs = [[-1.5, -1.1], [1.5, -1.1], [-1.5, 1.1], [1.5, 1.1]];
    for (let li = 0; li < legs.length; li++) {
      const x = legs[li][0], z = legs[li][1];
      body.add(box(0.92, 0.58, 0.92, rustD, x, 2.02, z, 0, 0, x > 0 ? -0.05 : 0.05));  // 髋块
      body.add(cyl(0.32, 0.37, 1.0, rustD, x, 1.42, z, 8));                             // 液压外筒（锈褐，别做成白柱）
      body.add(cyl(0.22, 0.22, 0.82, iron, x, 0.7, z, 8));                             // 活塞杆
      body.add(sph(0.3, char, x, 0.34, z, 6));                                          // 踝
      body.add(box(0.92, 0.22, 1.15, char, x, 0.11, z));                                // 爪垫
      for (let t = -1; t <= 1; t += 2) {
        body.add(coneY(0.16, 0.34, iron, x + t * 0.28, 0.17, z + 0.62, 1.5, 0, 0, 4));  // 铁爪（两根）
      }
      body.add(box(0.72, 0.44, 0.18, rust, x, 1.66, z + 0.36, 0.12, 0, 0));             // 膝护板
    }

    /* ---- 躯干：废铁装甲，上下两块拼的，中间一道焊缝 ---- */
    body.add(box(2.55, 1.5, 1.85, rust, 0, 2.85, 0));
    body.add(box(2.62, 0.16, 1.9, char, 0, 2.62, 0));                                   // 腰分缝
    body.add(box(2.7, 0.3, 1.95, rustD, 0, 3.62, 0));                                    // 背板
    body.add(box(2.2, 0.9, 0.28, rustD, 0, 3.0, 0.92, 0.16, 0, 0));                      // 前斜板
    body.add(box(2.1, 0.7, 0.28, iron, 0, 2.2, 0.94, -0.2, 0, 0));                       // 腹斜板
    /* 两侧肩甲：几块焊歪的铁板贴在躯干外壁，不能伸太远（否则像翅膀）*/
    for (let si = 0; si < 3; si++) {
      const sx = si % 2 ? 1.42 : -1.42;
      body.add(box(0.36, 0.3, 1.48 - si * 0.26, si % 2 ? rustD : iron, sx, 3.3 - si * 0.32, (si - 1) * 0.14,
        0, si % 2 ? 0.06 : -0.06, sx > 0 ? -0.06 : 0.06));
    }
    body.add(box(0.55, 0.55, 0.55, rustD, -1.52, 3.05, 0));                              // 左肩座
    body.add(box(0.55, 0.55, 0.55, rustD, 1.52, 3.05, 0));                               // 右肩座
    for (let i = 0; i < 5; i++) body.add(box(0.11, 0.11, 1.9, iron, -1.2 + i * 0.6, 3.5, 0));  // 焊缝铆条
    body.add(cyl(0.2, 0.24, 1.05, char, -0.95, 4.1, -0.6, 8));                           // 左排气管
    body.add(cyl(0.2, 0.24, 1.05, char, 0.95, 4.1, -0.6, 8));                            // 右排气管
    body.add(cyl(0.22, 0.22, 0.14, ember, -0.95, 4.65, -0.6, 8));
    body.add(cyl(0.22, 0.22, 0.14, ember, 0.95, 4.65, -0.6, 8));

    /* ---- 胸核心：熔炉炉口，炉栅在发光芯前面（火光从栅后透出来）---- */
    body.add(box(1.54, 1.2, 0.3, char, 0, 2.5, 0.98));                                   // 炉口外框 0.83–1.13
    body.add(box(1.24, 0.92, 0.22, 0x3a1a0c, 0, 2.5, 1.06));                             // 炉膛
    body.add(box(1.66, 0.13, 0.34, iron, 0, 3.16, 1.0));                                 // 上檐
    body.add(box(1.66, 0.13, 0.34, iron, 0, 1.84, 1.0));                                 // 下檐
    body.add(box(0.16, 1.3, 0.34, rustD, -0.86, 2.5, 1.0));                              // 左立框
    body.add(box(0.16, 1.3, 0.34, rustD, 0.86, 2.5, 1.0));                               // 右立框
    for (let gi = -1; gi <= 1; gi += 2) body.add(box(0.09, 1.0, 0.08, iron, gi * 0.34, 2.5, 1.28));  // 炉栅

    /* ---- 头：从躯干顶上往前探的低垂机头（压在炉口上方，不重叠）---- */
    body.add(box(1.3, 0.8, 1.05, rust, 0, 2.95, 1.55));                                  // 头主体
    body.add(box(0.7, 0.65, 0.7, rustD, 0, 2.9, 0.9));                                   // 颈
    body.add(box(1.16, 0.3, 0.24, char, 0, 3.24, 2.02));                                 // 眉板 3.09–3.39
    body.add(box(0.3, 0.2, 0.12, ember, -0.32, 2.98, 2.06));                             // 左眼
    body.add(box(0.3, 0.2, 0.12, ember, 0.32, 2.98, 2.06));                              // 右眼
    body.add(box(0.9, 0.44, 0.26, 0x1d1713, 0, 2.62, 2.04));                             // 进气口
    for (let vi = -1; vi <= 1; vi++) body.add(box(0.09, 0.38, 0.1, ironL, vi * 0.26, 2.62, 2.1));  // 进气格栅
    body.add(box(1.0, 0.1, 0.78, ironL, 0, 3.36, 1.5, -0.12, 0, 0));                     // 头顶装甲片
    body.add(box(0.18, 0.5, 0.18, iron, -0.66, 2.5, 1.62, 0, 0, 0.2));                   // 左颊护板
    body.add(box(0.18, 0.5, 0.18, iron, 0.66, 2.5, 1.62, 0, 0, -0.2));                   // 右颊护板

    /* ---- 背上废铁堆：拆下来的飞机零件 ---- */
    const scrap = [
      [0.9, 0.5, 0.8, iron, -0.6, 3.95, -0.2, 0.1, 0.3, 0.1],
      [1.1, 0.36, 0.7, rust, 0.5, 3.9, 0.15, -0.1, -0.4, 0.05],
      [0.7, 0.7, 0.7, rustD, -0.2, 4.05, -0.5, 0.2, 0.15, 0.1],
      [1.4, 0.22, 0.5, ironL, 0.2, 4.3, 0.1, 0.1, 0.5, 0.15],        // 机翼残片
      [0.6, 0.5, 0.9, char, -0.75, 4.2, 0.35, 0.15, -0.2, 0.2],
      [0.8, 0.4, 0.6, rust, 0.75, 4.25, -0.35, -0.2, 0.6, 0.1],
      [0.5, 0.5, 0.5, iron, 0.1, 4.6, -0.15, 0.3, 0.2, 0.15]
    ];
    for (let si = 0; si < scrap.length; si++) {
      const s = scrap[si];
      body.add(box(s[0], s[1], s[2], s[3], s[4], s[5], s[6], s[7], s[8], s[9]));
    }
    body.add(box(1.9, 0.07, 0.26, ironL, -0.35, 4.75, 0.2, 0.35, 0.4, 0.2));            // 桨叶 1
    body.add(box(1.9, 0.07, 0.26, ironL, 0.55, 4.62, -0.3, -0.3, -0.35, -0.15));        // 桨叶 2
    body.add(cyl(0.1, 0.1, 1.3, iron, -0.95, 4.4, -0.6, 6));                            // 起落架支柱
    body.add(sph(0.16, char, -0.95, 5.0, -0.6, 6));
    body.add(cyl(0.025, 0.025, 1.0, ironL, 0.95, 4.9, -0.5, 4));                        // 天线
    body.add(sph(0.05, ember, 0.95, 5.42, -0.5, 4));

    /* ---- 双臂：右手是投掷臂 ---- */
    const buildArm = (g, side) => {
      g.add(sph(0.42, rustD, 0, 0, 0, 6));                                    // 肩球
      g.add(box(0.46, 0.9, 0.46, rust, 0, -0.5, 0));                          // 上臂
      g.add(sph(0.28, iron, 0, -0.98, 0, 6));                                 // 肘
      g.add(box(0.4, 0.85, 0.4, iron, 0, -1.4, 0.12, -0.1, 0, 0));            // 前臂
      for (let t = -1; t <= 1; t++) {
        g.add(box(0.13, 0.44, 0.13, char, t * 0.19, -1.92, 0.28, -0.3, 0, side * t * 0.5));  // 三指爪
      }
      g.add(box(0.62, 0.28, 0.62, ironL, 0, 0.16, 0, 0, 0, 0.1));             // 肩护板
    };
    buildArm(armL, -1);
    buildArm(armR, 1);
  }

  // ===== 怪物 =====
  function makeEnemy(type) {
    const cfg = window.CFG.enemies[type];
    const root = new T.Group();
    const body = new T.Group(); root.add(body);
    const bossArms = {};
    const c = type === 'swarm' ? 0x8bd44a : type === 'armored' ? 0x6e7d96 : type === 'flyer' ? 0x63c8ff
      : type === 'hunter' ? 0xb45ad4 : 0xd45a6e;
    const dark = type === 'swarm' ? 0x4a7a2c : type === 'armored' ? 0x3d485c : type === 'flyer' ? 0x2d6a99
      : type === 'hunter' ? 0x5a2168 : 0x6b2338;

    if (type === 'swarm') {
      body.add(sph(0.55, c, 0, 0.5, 0, 8));
      body.add(sph(0.32, dark, 0, 0.52, 0.5, 8));
      body.add(box(0.12, 0.12, 0.4, 0xff5555, -0.16, 0.62, 0.66));
      body.add(box(0.12, 0.12, 0.4, 0xff5555, 0.16, 0.62, 0.66));
      body.add(sph(0.35, dark, 0, 0.52, -0.42, 8));
    } else if (type === 'armored') {
      body.add(box(1.0, 1.1, 0.8, c, 0, 0.85, 0));
      body.add(box(1.25, 0.3, 0.9, dark, 0, 1.5, 0));
      body.add(box(0.55, 0.45, 0.5, 0x9aa8bd, 0, 1.85, 0.12));
      body.add(box(0.14, 0.1, 0.1, 0xff3333, -0.15, 1.9, 0.4));
      body.add(box(0.14, 0.1, 0.1, 0xff3333, 0.15, 1.9, 0.4));
      body.add(box(0.3, 0.7, 0.35, dark, -0.72, 0.85, 0));
      body.add(box(0.3, 0.7, 0.35, dark, 0.72, 0.85, 0));
    } else if (type === 'flyer') {
      body.add(sph(0.42, c, 0, 0, 0, 8));
      body.add(cyl(0.05, 0.3, 0.7, dark, 0, 0, -0.5, 6));
      body.add(sph(0.2, 0xffdd77, 0, 0.08, 0.35, 8));
    } else if (type === 'hunter') {
      // T13 猎手：细长躯干 + 前伸双刃 + 紫色目镜
      body.add(box(0.5, 0.9, 0.4, c, 0, 1.0, 0));
      body.add(box(0.62, 0.22, 0.5, dark, 0, 1.55, 0.02));
      body.add(box(0.3, 0.28, 0.28, 0x2b0f33, 0, 1.72, 0.12));
      body.add(box(0.1, 0.07, 0.06, 0xd86bff, -0.12, 1.74, 0.28));
      body.add(box(0.1, 0.07, 0.06, 0xd86bff, 0.12, 1.74, 0.28));
      body.add(box(0.14, 0.14, 0.9, 0x8a4aa8, -0.42, 1.2, 0.3, 0.5, 0, 0));
      body.add(box(0.14, 0.14, 0.9, 0x8a4aa8, 0.42, 1.2, 0.3, 0.5, 0, 0));
      body.add(box(0.16, 0.62, 0.16, dark, -0.18, 0.32, 0));
      body.add(box(0.16, 0.62, 0.16, dark, 0.18, 0.32, 0));
    } else if (type === 'drone') {
      /* P16 无人机：扁机身 + 交叉旋翼臂 + 四桨盘 + 下挂炸弹（飞行怪，俯冲自爆） */
      body.add(box(0.9, 0.26, 1.1, 0x8a7a5e, 0, 0, 0));
      body.add(box(0.62, 0.2, 0.46, 0x3d3226, 0, 0.12, 0.34));
      body.add(sph(0.24, 0x2a1a12, 0, 0.02, 0.62, 8));
      body.add(box(0.12, 0.1, 0.08, 0xff5a2a, 0, 0.16, 0.72));
      body.add(box(2.1, 0.07, 0.14, 0x6b5a42, 0, 0.16, 0, 0, 0.5, 0));
      body.add(box(2.1, 0.07, 0.14, 0x6b5a42, 0, 0.16, 0, 0, -0.5, 0));
      const rot = [[-0.78, 0.28, -0.55], [0.78, 0.28, -0.55], [-0.78, 0.28, 0.55], [0.78, 0.28, 0.55]];
      for (let ri = 0; ri < rot.length; ri++) {
        const rp = rot[ri];
        // 一片实心圆盘远看像四朵荷叶，改成"桨毂 + 两片交叉桨叶"才读得出是旋翼
        body.add(cyl(0.1, 0.1, 0.07, 0x2e2a26, rp[0], rp[1], rp[2], 8));
        body.add(box(0.84, 0.02, 0.085, 0x93aab2, rp[0], rp[1] + 0.03, rp[2], 0, 0.62, 0));
        body.add(box(0.84, 0.02, 0.085, 0x93aab2, rp[0], rp[1] + 0.03, rp[2], 0, -0.62, 0));
      }
      body.add(sph(0.24, 0x6b2338, 0, -0.32, 0.1, 8));           // 挂载炸弹
      body.add(box(0.06, 0.24, 0.06, 0x3d3226, -0.3, -0.2, -0.32));
      body.add(box(0.06, 0.24, 0.06, 0x3d3226, 0.3, -0.2, -0.32));
    } else if (type === 'dropod') {
      /* P16 空投舱：铁皮箱 + 四角支架 + 顶部伞盖 + 底部投放口（走动投虫群）
         P16 二轮：原尺寸乘 scale 1.3 后有 2 m 宽、3.4 m 高，读起来像移动凉亭；
         箱体收到 1.05 m、伞盖半径 1.05、伞改灰绿，才像一具空投舱 */
      body.add(box(1.05, 1.0, 1.05, 0x8a7a62, 0, 0.55, 0));
      body.add(box(1.15, 0.14, 1.15, 0x3a332a, 0, 0.14, 0));
      body.add(box(1.15, 0.14, 1.15, 0x3a332a, 0, 0.98, 0));
      for (let si = 0; si < 4; si++) {
        const a = si / 4 * Math.PI * 2 + Math.PI / 4;
        body.add(box(0.03, 0.42, 0.03, 0x8a7a5e, Math.cos(a) * 0.52, 1.12, Math.sin(a) * 0.52));
      }
      // 收拢的伞衣直接压在箱顶（原来是四根立柱撑起的"凉亭"，远看像地摊遮阳伞）
      body.add(coneY(1.06, 0.42, 0x5e5c4c, 0, 1.06, 0, 0, 0, 0, 12));
      body.add(cyl(0.05, 0.05, 0.34, 0x8a7a5e, 0, 1.24, 0, 6));
      body.add(box(0.56, 0.09, 0.56, 0xff8a3a, 0, 0.05, 0));             // 底部投放口
      body.add(box(0.3, 0.4, 0.3, 0x2a241c, 0, 0.5, 0.54));
    } else if (type === 'scavenger') {
      /* P16 拾荒者：四足爬行 + 扁平躯干 + 背上一堆捡来的零件 */
      body.add(box(0.9, 0.42, 1.5, 0x7a6a4e, 0, 0.62, 0));
      body.add(box(0.7, 0.3, 0.5, 0x4a3f2e, 0, 0.8, 0.72));
      body.add(box(0.1, 0.08, 0.06, 0xffcc44, -0.16, 0.84, 1.0));
      body.add(box(0.1, 0.08, 0.06, 0xffcc44, 0.16, 0.84, 1.0));
      body.add(box(0.34, 0.34, 0.4, 0x9a8a66, -0.16, 0.96, -0.2, 0.3, 0.4, 0.2));
      body.add(box(0.28, 0.28, 0.34, 0x8a7a56, 0.2, 0.98, 0.1, 0.2, 0.9, 0.1));
      body.add(box(0.22, 0.22, 0.26, 0x9a8a66, -0.05, 1.02, 0.42, 0.1, 0.3, 0.5));
      body.add(box(0.2, 0.2, 0.24, 0x7a6a4e, 0.12, 0.92, -0.5, 0.4, 0.2, 0.1));
      for (let li = 0; li < 4; li++) {
        body.add(box(0.14, 0.62, 0.14, 0x4a3f2e, (li % 2 ? 1 : -1) * 0.44, 0.31, (li < 2 ? 1 : -1) * 0.42, 0, 0, (li % 2 ? 1 : -1) * 0.3));
      }
    } else if (type === 'sapper') {
      /* P16 锈蚀工兵：矮胖机兵 + 背上油桶 + 引信红灯（炸完留燃烧区） */
      body.add(box(0.85, 0.9, 0.6, 0x8a5a3a, 0, 0.75, 0));
      body.add(box(0.72, 0.4, 0.5, 0x5e3a24, 0, 1.32, 0.02));
      body.add(box(0.1, 0.08, 0.06, 0xffd24a, -0.15, 1.36, 0.34));
      body.add(box(0.1, 0.08, 0.06, 0xffd24a, 0.15, 1.36, 0.34));
      body.add(cyl(0.34, 0.34, 0.8, 0x9a4a2a, 0, 0.95, -0.52, 10));     // 油桶
      body.add(cyl(0.36, 0.36, 0.1, 0x3a2418, 0, 1.36, -0.52, 10));
      body.add(box(0.06, 0.22, 0.06, 0xff5a2a, 0.18, 1.5, -0.52));      // 引信
      body.add(box(0.2, 0.5, 0.2, 0x3a2418, -0.24, 0.25, 0));
      body.add(box(0.2, 0.5, 0.2, 0x3a2418, 0.24, 0.25, 0));
      body.add(box(0.16, 0.16, 0.6, 0x6b4a30, -0.5, 0.9, 0.1));
      body.add(box(0.16, 0.16, 0.6, 0x6b4a30, 0.5, 0.9, 0.1));
    } else if (type === 'sentry') {
      /* P16 废铁炮台：三脚架 + 转台 + 断炮管 + 扫描红灯（站桩打曳光弹） */
      for (let ti = 0; ti < 3; ti++) {
        const ta = ti / 3 * Math.PI * 2;
        body.add(box(0.14, 1.5, 0.14, 0x5a5046, Math.cos(ta) * 0.55, 0.7, Math.sin(ta) * 0.55,
          Math.sin(ta) * 0.42, 0, -Math.cos(ta) * 0.42));
      }
      body.add(cyl(0.5, 0.6, 0.3, 0x6e6455, 0, 1.5, 0, 10));
      body.add(box(0.9, 0.7, 0.9, 0x7a6a52, 0, 1.95, 0));
      const barrel = cyl(0.12, 0.17, 1.3, 0x3a332a, 0, 2.05, 0.85, 8);
      barrel.rotation.x = Math.PI / 2;
      body.add(barrel);
      body.add(box(0.5, 0.14, 0.5, 0x2a241c, 0, 1.62, -0.2));
      body.add(box(0.16, 0.16, 0.16, 0xff3a2a, 0, 2.32, 0.5));          // 扫描灯
    } else if (type === 'magma') {
      /* P16 熔岩爬虫：黑壳 + 背上熔岩裂纹 + 八条小腿（死后留熔岩池） */
      const shell = sph(0.62, 0x2a1a16, 0, 0.55, 0, 10);
      shell.scale.set(1.0, 0.72, 1.35);
      body.add(shell);
      body.add(box(0.5, 0.5, 0.4, 0x1a100c, 0, 0.55, 0.78));
      body.add(box(0.1, 0.06, 0.06, 0xffaa33, -0.14, 0.62, 1.0));
      body.add(box(0.1, 0.06, 0.06, 0xffaa33, 0.14, 0.62, 1.0));
      body.add(box(0.09, 0.06, 0.4, 0xff6a1a, -0.2, 0.86, -0.2, 0.2, 0.7, 0));
      body.add(box(0.09, 0.06, 0.36, 0xff7a22, 0.16, 0.88, 0.1, 0.2, -0.5, 0));
      body.add(box(0.08, 0.06, 0.34, 0xff5a10, 0, 0.9, -0.46, 0, 0.2, 0));
      body.add(box(0.08, 0.06, 0.3, 0xff8a2a, -0.1, 0.84, 0.42, 0.2, 0.3, 0));
      for (let li = 0; li < 8; li++) {
        const la = li / 8 * Math.PI * 2;
        body.add(box(0.1, 0.36, 0.1, 0x1a100c, Math.cos(la) * 0.62, 0.2, Math.sin(la) * 0.8, 0, 0, la * 0.1));
      }
    } else if (type === 'cinder') {
      /* P16 火种：三层火球 + 上窜火苗 + 两粒火星（连锁引爆） */
      body.add(sph(0.5, 0xff7a1a, 0, 0.5, 0, 10));
      body.add(sph(0.32, 0xffd24a, 0, 0.52, 0, 8));
      body.add(sph(0.2, 0xfff4c0, 0, 0.54, 0, 6));
      body.add(coneY(0.3, 0.7, 0xff5a10, 0, 0.92, 0, 0, 0, 0, 8));
      body.add(sph(0.12, 0xffaa33, -0.3, 0.34, -0.4, 6));
      body.add(sph(0.1, 0xff8a22, 0.26, 0.3, -0.5, 6));
    } else if (type === 'slag') {
      /* P16 熔渣巨像：方块躯干 + 熔岩缝 + 前伸撞角 + 粗壮双臂（撞塔带范围击退）
         二轮：原配色 0x3a2a24 在夜景里整只黑成剪影，主体提亮到 0x5c463a，
         熔岩缝从贴面 0.56 提到 0.62 才不会被躯干前表面（z=0.55）吃掉 */
      body.add(box(1.5, 1.5, 1.1, 0x5c463a, 0, 0.95, 0));
      body.add(box(1.7, 0.4, 1.25, 0x3e2c24, 0, 1.8, 0));
      body.add(box(0.8, 0.6, 0.7, 0x33241c, 0, 2.2, 0.06));
      body.add(box(0.18, 0.12, 0.1, 0xffa040, -0.2, 2.24, 0.4));
      body.add(box(0.18, 0.12, 0.1, 0xffa040, 0.2, 2.24, 0.4));
      body.add(box(1.16, 0.13, 0.06, 0xffa040, 0, 1.2, 0.62));
      body.add(box(0.62, 0.13, 0.06, 0xffa040, 0.1, 0.72, 0.62));
      body.add(box(0.36, 0.36, 1.0, 0x3e2c24, -0.95, 1.55, 0.35));
      body.add(box(0.36, 0.36, 1.0, 0x3e2c24, 0.95, 1.55, 0.35));
      body.add(box(0.4, 1.3, 0.4, 0x33241c, -1.0, 0.85, 0));
      body.add(box(0.4, 1.3, 0.4, 0x33241c, 1.0, 0.85, 0));
      body.add(box(0.5, 0.9, 0.5, 0x2a1e18, -0.42, 0.45, 0));
      body.add(box(0.5, 0.9, 0.5, 0x2a1e18, 0.42, 0.45, 0));
    } else if (type === 'driller') {
      /* P16 钻地虫：只露地表土脊 + 一排棘刺 + 前端口器（地下潜行，塔打不到）
         二轮：0.9 m 的土脊在 6 m 外只剩一个小鼓包，放大到 1.15 m 并抬高棘刺才看得出"地下有东西" */
      const hideM = sph(1.15, 0x2a1c14, 0, 0.02, 0, 10);
      hideM.scale.set(1.0, 0.42, 1.3);
      body.add(hideM);
      body.add(sph(0.85, 0x3a2a1e, 0, 0.14, 0, 10));
      body.add(coneY(0.11, 0.58, 0x6a4a2e, -0.38, 0.48, -0.26, 0, 0, 0, 6));
      body.add(coneY(0.11, 0.54, 0x6a4a2e, 0.36, 0.5, 0.18, 0, 0, 0, 6));
      body.add(coneY(0.11, 0.5, 0x6a4a2e, 0, 0.56, -0.56, 0, 0, 0, 6));
      body.add(coneY(0.1, 0.44, 0x5a3a22, -0.18, 0.52, 0.62, 0, 0, 0, 6));
      body.add(coneY(0.1, 0.4, 0x5a3a22, 0.26, 0.46, 0.68, 0, 0, 0, 6));
      body.add(box(0.44, 0.32, 0.44, 0x1a100c, 0, 0.26, 0.86));
      body.add(box(0.09, 0.07, 0.06, 0xff8a2a, -0.13, 0.32, 1.06));
      body.add(box(0.09, 0.07, 0.06, 0xff8a2a, 0.13, 0.32, 1.06));
    } else if (type === 'forge') {
      /* P16 熔炉守卫：半身熔炉 + 胸腔炉口 + 双烟囱 + 举着的熔岩球（远程投掷）
         二轮：整只黑块的问题是配色 + 炉口被躯干面吃掉，主体提亮、炉口推到 z=0.68 */
      body.add(box(1.6, 1.4, 1.2, 0x4a362c, 0, 0.9, 0));
      body.add(box(1.8, 0.35, 1.35, 0x2e2020, 0, 1.72, 0));
      body.add(box(0.7, 0.5, 0.6, 0x33241c, 0, 2.05, 0.05));
      body.add(box(0.14, 0.1, 0.08, 0xffb03a, -0.18, 2.1, 0.38));
      body.add(box(0.14, 0.1, 0.08, 0xffb03a, 0.18, 2.1, 0.38));
      body.add(box(0.9, 0.7, 0.1, 0xff8a2a, 0, 0.95, 0.68));           // 炉口
      for (let gi = 0; gi < 3; gi++) body.add(box(0.92, 0.06, 0.14, 0x2a1c18, 0, 0.72 + gi * 0.24, 0.68));
      body.add(cyl(0.16, 0.2, 0.9, 0x2a1c18, -0.5, 2.2, -0.35, 8));
      body.add(cyl(0.16, 0.2, 0.9, 0x2a1c18, 0.5, 2.2, -0.35, 8));
      body.add(box(0.4, 0.4, 0.4, 0x33241c, -1.0, 1.35, 0.1));
      body.add(box(0.34, 1.1, 0.34, 0x2a1c18, -1.0, 0.68, 0.1));
      body.add(box(0.34, 1.1, 0.34, 0x33241c, 1.0, 0.68, 0.1));
      body.add(box(0.44, 0.44, 0.44, 0xff8a2a, 0.98, 1.72, 0.12));    // 手里熔岩球
      body.add(box(0.55, 0.8, 0.55, 0x2a1c18, -0.45, 0.4, 0));
      body.add(box(0.55, 0.8, 0.55, 0x2a1c18, 0.45, 0.4, 0));
    } else if (type === 'boss_dropship' && dropGLB.ready) {
      /* P17 第 2 关第 10 波 BOSS：断翼运载机（图生3D/程序化机身 + 程序化四旋翼吊挂） */
      const inst = instantiateDropshipGLB();
      body.add(inst.obj);
      bossArms.isGLB = true;
      bossArms.glb = inst.parts;
    } else if (type === 'boss_dropship') {
      /* 程序化回退：半截机身 + 四旋翼 + 吊篮 */
      bossArms.proc = true;
      body.add(box(8.0, 3.2, 3.2, 0x3a4040, 0, 0, 0));
      body.add(box(2.2, 3.0, 3.0, 0x2c3232, -4.4, 0, 0.2));
      body.add(box(2.4, 4.6, 0.22, 0x2e3434, -0.6, 3.5, 0.4));
      body.add(box(2.2, 1.5, 0.22, 0x2e3434, -0.6, -1.05, 0.4));
      body.add(box(1.1, 0.2, 1.5, 0x2e3434, 2.9, 0, 1.55));
      for (let i = 0; i < 4; i++) {
        const a = i / 4 * Math.PI * 2;
        const mx = Math.cos(a) > 0 ? 1.5 : -2.2, mz = Math.sin(a) > 0 ? 1.25 : -1.25;
        body.add(cyl(0.34, 0.34, 0.4, 0x22282a, mx, -2.55, mz, 10));
        body.add(cyl(1.5, 1.5, 0.12, 0x2a3032, mx, -2.62, mz, 16));
      }
      body.add(box(1.6, 0.1, 1.2, 0x262c2e, 0, -3.1, 0));
    } else if (type === 'boss_airtower' && airTowerGLB.ready) {
      /* P17 第 2 关关底 BOSS：空港塔台（纯 Blender 程序化硬表面，9 m） */
      const inst = instantiateAirTowerGLB();
      body.add(inst.obj);
      bossArms.isGLB = true;
      bossArms.glb = inst.parts;
    } else if (type === 'boss_airtower') {
      /* 程序化回退：塔柱 + 托盘 + 玻璃舱 + 四腿 + 雷达 */
      bossArms.proc = true;
      body.add(cyl(1.0, 1.05, 3.4, 0x2b2f33, 0, 1.7, 0, 12));
      body.add(cyl(2.15, 2.15, 0.24, 0x6f757a, 0, 3.55, 0, 16));
      body.add(cyl(2.0, 2.0, 0.26, 0x3a3f44, 0, 3.82, 0, 6));
      body.add(cyl(1.85, 1.85, 1.5, 0x123038, 0, 4.72, 0, 6));
      body.add(cyl(2.05, 1.75, 0.3, 0x585e63, 0, 5.62, 0, 6));
      body.add(sph(0.9, 0x8b9096, 0, 6.2, 0, 8));
      for (let i = 0; i < 4; i++) {
        const a = i / 4 * Math.PI * 2 + Math.PI / 4;
        const px = Math.cos(a) * 1.95, pz = Math.sin(a) * 1.95;
        body.add(box(0.34, 3.2, 0.34, 0x33383c, px, 1.6, pz));
        body.add(box(0.62, 0.12, 0.62, 0x22262a, Math.cos(a) * 2.5, 0.06, Math.sin(a) * 2.5));
      }
    } else if (type === 'boss_scrapper' && scrapGLB.ready) {
      /* P17 GLB 版：混元3D 白模 → Blender 切底座/减面/顶点色，单网格 BossBody，绕髋前倾 */
      const inst = instantiateScrapGLB();
      body.add(inst.obj);
      bossArms.isGLB = true;
      bossArms.glb = inst.arms;
    } else if (type === 'boss_scrapper') {
      /* P17 拾荒巨兽（程序化回退版）：第 2 关第 5 波 BOSS */
      bossArms.proc = true;       // poseBossArms 走「直接改 rotation.x」分支，没有 baseQ
      bossArms.L = new T.Group(); bossArms.L.position.set(-1.78, 3.05, 0); root.add(bossArms.L);
      bossArms.R = new T.Group(); bossArms.R.position.set(1.78, 3.05, 0); root.add(bossArms.R);
      buildScrapBehemoth(body, bossArms.L, bossArms.R);
      /* 炉膛发光芯：单独 mesh 走 MeshBasicMaterial，不受光衰减，
         在 toneMapping + bloom 下才出得来"炉火"的亮度（烘进 vmat 的橙色会被压暗） */
      const coreWarm = new T.Mesh(new T.BoxGeometry(0.88, 0.64, 0.06),
        new T.MeshBasicMaterial({ color: 0xff8a30 }));
      coreWarm.position.set(0, 2.5, 1.2);
      root.add(coreWarm);
      const coreHot = new T.Mesh(new T.BoxGeometry(0.36, 0.28, 0.05),
        new T.MeshBasicMaterial({ color: 0xffcc70 }));
      coreHot.position.set(0, 2.5, 1.26);
      root.add(coreHot);
      root.userData.coreMesh = coreHot;
    } else if (type === 'boss' && bossGLB.ready) {
      const inst = instantiateBossGLB();
      body.add(inst.obj);
      bossArms.isGLB = true;
      bossArms.glb = inst.arms;
    } else if (type === 'boss') {
      bossArms.L = new T.Group(); bossArms.L.position.set(-1.22, 3.62, 0); root.add(bossArms.L);
      bossArms.R = new T.Group(); bossArms.R.position.set(1.22, 3.62, 0); root.add(bossArms.R);
      buildBossBody(body, bossArms.L, bossArms.R);
    } else {
      /* 兜底：未登记的体型仍用旧方块巨人，避免误生成 Boss */
      body.add(box(2.0, 2.2, 1.3, c, 0, 1.6, 0));
      body.add(box(2.5, 0.4, 1.5, dark, 0, 2.8, 0));
      body.add(box(0.9, 0.7, 0.8, 0x2a1520, 0, 3.25, 0.4));
      body.add(box(0.22, 0.16, 0.1, 0xff2244, -0.24, 3.3, 0.85));
      body.add(box(0.22, 0.16, 0.1, 0xff2244, 0.24, 3.3, 0.85));
      body.add(box(0.7, 1.4, 0.7, dark, -1.35, 1.6, 0));
      body.add(box(0.7, 1.4, 0.7, dark, 1.35, 1.6, 0));
      body.add(cyl(0.12, 0.12, 1.6, 0xff7755, 0, 3.9, 0, 6));
      body.add(sph(0.28, 0xffcc66, 0, 4.8, 0, 8));
    }
    if (!bossArms.isGLB) collapseInto(body);
    if (type === 'boss' && bossArms.isGLB) {
      root.userData.arms = bossArms.glb;      // main.js 用 Models.poseBossArms 驱动
      root.userData.bossGLB = true;
    } else if (type === 'boss_scrapper' && bossArms.isGLB) {
      root.userData.arms = bossArms.glb;      // 单节点，绕髋前倾
      root.userData.bossGLB = true;
    } else if (type === 'boss_airtower' && bossArms.isGLB) {
      root.userData.arms = bossArms.glb;      // 塔台部件表（雷达/支腿/玻璃/核心）
      root.userData.bossGLB = true;
      root.userData.airTowerGLB = true;
    } else if (type === 'boss_dropship' && bossArms.isGLB) {
      root.userData.arms = bossArms.glb;      // 旋翼表（四组桨叶 + 电机 + 吊篮）
      root.userData.bossGLB = true;
      root.userData.dropGLB = true;
    } else if (type === 'boss_dropship') {
      upgradeBoss(body);
      root.userData.arms = bossArms;
    } else if (type === 'boss_airtower') {
      // 程序化回退：没有独立的臂/腿节点，body 已经在上面 collapse 过了
      upgradeBoss(body);
      root.userData.arms = bossArms;
    } else if (type === 'boss') {
      collapseInto(bossArms.L);
      collapseInto(bossArms.R);
      upgradeBoss(body);
      upgradeBoss(bossArms.L);
      upgradeBoss(bossArms.R);
      root.userData.arms = bossArms;      // main.js 用它做抡臂
    }

    // 动画部件独立一组（腿/翅膀），整体摆动 = 1 draw call
    const anim = new T.Group(); root.add(anim);
    if (type === 'swarm' || type === 'armored') {
      const legs = type === 'boss' ? 4 : 6;
      const span = type === 'boss' ? 1.5 : type === 'armored' ? 0.8 : 0.55;
      for (let i = 0; i < legs; i++) {
        const a = i / legs * Math.PI * 2;
        const lx = Math.cos(a) * span, lz = Math.sin(a) * span;
        anim.add(box(0.12, 0.5, 0.12, dark, lx, 0.25, lz, 0, 0, a * 0.2));
      }
    } else if (type === 'flyer') {
      anim.add(box(1.5, 0.06, 0.5, 0x9fe4ff, -0.95, 0.05, 0, 0, 0, 0.3));
      anim.add(box(1.5, 0.06, 0.5, 0x9fe4ff, 0.95, 0.05, 0, 0, 0, -0.3));
    }
    collapseInto(anim);
    root.userData.anim = anim;
    root.userData.body = body;
    root.scale.setScalar(cfg.scale);
    return root;
  }

  // ===== T13：可破坏掩体（木箱 + 铁包角）=====
  // 第二轮：贴图化（js/texup.js coverAssets）—— 木料 Planks037A 箱体+木箍 / Metal046B 四角铁包角，几何与材质全木箱共享（2 draw call）
  // texup.js 缺席或异常时退回旧版单网格纯顶点色木箱（1 draw call）
  function makeCover() {
    const root = new T.Group();
    if (window.MatUp && window.MatUp.coverAssets) {
      try {
        const A = window.MatUp.coverAssets();
        const mw = new T.Mesh(A.wood, A.matWood); mw.name = 'cover_wood'; mw.castShadow = mw.receiveShadow = true;
        const mi = new T.Mesh(A.iron, A.matIron); mi.name = 'cover_iron'; mi.castShadow = mi.receiveShadow = true;
        root.add(mw); root.add(mi);
        root.userData.coverBody = mw;
        return root;
      } catch (e) { console.warn('[Cover] 贴图木箱构建失败，退回纯顶点色:', e && e.message || e); }
    }
    const s = new T.Group(); root.add(s);
    s.add(box(1.5, 1.3, 1.5, 0x6b5334, 0, 0.65, 0));
    s.add(box(1.56, 0.16, 1.56, 0x3b2d1b, 0, 0.2, 0));
    s.add(box(1.56, 0.16, 1.56, 0x3b2d1b, 0, 1.12, 0));
    s.add(box(0.18, 1.36, 0.18, 0x8a6a42, -0.7, 0.66, 0.7));
    s.add(box(0.18, 1.36, 0.18, 0x8a6a42, 0.7, 0.66, 0.7));
    s.add(box(0.18, 1.36, 0.18, 0x8a6a42, -0.7, 0.66, -0.7));
    s.add(box(0.18, 1.36, 0.18, 0x8a6a42, 0.7, 0.66, -0.7));
    collapseInto(s);
    root.userData.coverBody = s.children[0];
    return root;
  }

  // ===== 第一人称武器：6 把各自独立建模（T14）=====
  // 约定：统一以「枪口/刃尖朝 -Z、握把靠近原点」建模；builder 往 s 里加几何，并把枪口局部坐标写进 muzzle
  // cyl 默认沿 Y，沿 Z 的圆柱统一用 cylZ
  function cylZ(rt, rb, h, color, x, y, z, seg) {
    const m = cyl(rt, rb, h, color, x, y, z, seg);
    m.rotation.x = Math.PI / 2;
    return m;
  }

  // 沿 Z 轴收分的方棱柱几何：-Z 端 wf×hf，+Z 端 wb×hb，长 len，中心在原点
  // 纯 BoxGeometry 的四棱柱没有收分，枪托/护木/弹匣都会变成"木板"，靠它换成有锥度的块
  function taperGeo(wf, hf, wb, hb, len) {
    const g = new T.BoxGeometry(1, 1, len, 1, 1, 1);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const t = (p.getZ(i) + len / 2) / len;            // 0 = 前端(-Z)，1 = 后端(+Z)
      p.setX(i, p.getX(i) * (wf + (wb - wf) * t));
      p.setY(i, p.getY(i) * (hf + (hb - hf) * t));
    }
    p.needsUpdate = true;
    g.computeVertexNormals();
    return g;
  }
  function taperBox(wf, hf, wb, hb, len, color, x, y, z, rx, ry, rz) {
    const m = new T.Mesh(taperGeo(wf, hf, wb, hb, len), vmat);
    m.position.set(x || 0, y || 0, z || 0);
    if (rx || ry || rz) m.rotation.set(rx || 0, ry || 0, rz || 0);
    m.userData.color = color;
    return m;
  }

  // 6 把武器独立握持位姿：位置与旋转都刻意拉开，避免切武器像同一把
  // T29：其余四把补了握持的手之后重排 —— 手必须在画面内、刃/杖头必须在画面上方露头，
  // 模型整体往回收（z 更近）并加大俯仰，否则长兵器只剩一根斜杆、短兵器缩成一团。
  const WEAPON_HOLD = {
    // T42：rot.z 是绕枪管轴线的**屏幕内滚转**。原来 0.55 让枪身顶面在屏幕上偏左 31°，
    // 看起来是「枪身向左倒」。用户要求向右倾斜 → 取负值，顶面偏右。
    rifle:     { pos: [0.245, -0.232, -0.650], rot: [0.05, 0.17, -0.18], scale: 0.66 },
    staff:     { pos: [0.245, -0.246, -0.475], rot: [0.78, -0.083, -0.17], scale: 0.70 },
    dagger:    { pos: [0.225, -0.185, -0.435], rot: [0.76, 0.40, -0.31], scale: 0.78 },
    chainsaw:  { pos: [0.225, -0.215, -0.50], rot: [0.42, 0.24, -0.31], scale: 0.62 },
    // T43：长剑剑尖由 ~18%H 降到 ~22%H（rot.x 1.02→0.92，刃略斜）
    longsword: { pos: [.201,-.135,-.472], rot: [.92,.198,-.41], scale: 0.62 },
    // T50：短弓改成正常射姿 —— 弓移到画面左侧（左手伸直持弓），箭朝前略偏左，
    // 弦扣被拉到画面右下近脸处（右手拉弦），不再是「两手都挤在弓把上」。
    shortbow:  { pos: [-0.09, -0.09, -0.58], rot: [0.16, 0.50, -0.32], scale: 0.68 }
  };

  // ===== T27：写实向几何工具 =====
  // 「积木感」的根源是 BoxGeometry 的锐边 + 所有件共用一套材质。
  // 这里补三样东西：侧廓挤出（真实侧面形状 + 均匀倒角）、倒角方块、圆弧弯曲（弹匣）。
  function ccw(pts) {
    let a = 0;
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i], q = pts[(i + 1) % pts.length];
      a += p[0] * q[1] - q[0] * p[1];
    }
    return a < 0 ? pts.slice().reverse() : pts;
  }
  // 侧廓挤出：profile = [[z,y],...] 绕一圈，沿 X 挤出 width，四周带倒角
  function slabGeo(profile, width, bevel, taper, holes) {
    const P = ccw(profile);
    const sh = new T.Shape();
    for (let i = 0; i < P.length; i++) {
      if (i) sh.lineTo(P[i][0], P[i][1]); else sh.moveTo(P[i][0], P[i][1]);
    }
    sh.closePath();
    if (holes) {
      for (const h of holes) {
        const hp = new T.Path();
        const H = ccw(h).reverse();                 // 洞与外形反向
        for (let i = 0; i < H.length; i++) {
          if (i) hp.lineTo(H[i][0], H[i][1]); else hp.moveTo(H[i][0], H[i][1]);
        }
        hp.closePath();
        sh.holes.push(hp);
      }
    }
    const b = bevel || 0;
    const g = new T.ExtrudeGeometry(sh, {
      depth: width, bevelEnabled: b > 0, bevelSize: b, bevelThickness: b,
      bevelSegments: b > 0.010 ? 3 : (b > 0.006 ? 2 : 1), curveSegments: 5, steps: 1
    });
    g.rotateY(-Math.PI / 2);                        // 侧廓平面 → ZY，挤出方向 → X
    g.translate(width / 2, 0, 0);
    if (taper) {                                    // 沿 Z 收分（前后宽窄不同）
      const p = g.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const t = Math.max(0, Math.min(1, (p.getZ(i) - taper.z0) / (taper.z1 - taper.z0)));
        p.setX(i, p.getX(i) * (taper.k0 + (taper.k1 - taper.k0) * t));
      }
      p.needsUpdate = true;
    }
    g.computeVertexNormals();
    return g;
  }
  function slab(profile, width, color, bevel, taper, holes) {
    const m = new T.Mesh(slabGeo(profile, width, bevel, taper, holes), vmat);
    m.userData.color = color;
    return m;
  }
  // 倒角方块：等价于「矩形侧廓 + 挤出」，几十个面就拿到均匀倒角
  function cbox(w, h, d, bv, color, x, y, z, rx, ry, rz) {
    const hd = d / 2, hh = h / 2;
    const m = slab([[-hd, -hh], [hd, -hh], [hd, hh], [-hd, hh]], w, color, bv);
    m.position.set(x || 0, y || 0, z || 0);
    if (rx || ry || rz) m.rotation.set(rx || 0, ry || 0, rz || 0);
    return m;
  }
  // 沿 Y 向下弯成圆弧（弹匣香蕉弧度）：绕半径 R 弯，弯向 -Z
  function bendGeo(geo, R) {
    const p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      const th = -y / R;
      p.setXYZ(i, x, -(R + z) * Math.sin(th), -R * (1 - Math.cos(th)) + z * Math.cos(th));
    }
    p.needsUpdate = true;
    geo.computeVertexNormals();
    return geo;
  }

  // ===== T28：手套手用的小件工具 =====
  // 手指 = 锥形圆柱段 + 关节球。段与段之间靠球补圆角，弯折处不会出现折线硬角。
  function segGeo(a, b, r1, r2, radial) {
    const A = new T.Vector3(a[0], a[1], a[2]), B = new T.Vector3(b[0], b[1], b[2]);
    const d = new T.Vector3().subVectors(B, A);
    const len = d.length() || 1e-4;
    const g = new T.CylinderGeometry(r2, r1, len, radial || 10, 1, false);
    g.applyQuaternion(new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), d.clone().normalize()));
    g.translate((A.x + B.x) / 2, (A.y + B.y) / 2, (A.z + B.z) / 2);
    return g;
  }
  function ballGeo(r, x, y, z, seg) {
    const g = new T.SphereGeometry(r, seg || 10, Math.max(6, (seg || 10) - 2));
    g.translate(x || 0, y || 0, z || 0);
    return g;
  }
  // T30：椭球块。关节护片、手背加强片都是压扁的球 —— 用方块会露出硬边。
  function blobGeo(r, x, y, z, sx, sy, sz) {
    const g = new T.SphereGeometry(r, 12, 9);
    g.scale(sx || 1, sy || 1, sz || 1);
    g.translate(x || 0, y || 0, z || 0);
    return g;
  }
  // T30：细环。轴向由 dir 指定（把 +Z 转到 dir），用在手指关节褶皱、腕带、袖口折痕。
  function ringGeo(c, dir, r, tube, seg) {
    const g = new T.TorusGeometry(r, tube, 5, seg || 12);
    if (dir) {
      const d = new T.Vector3(dir[0], dir[1], dir[2]);
      if (d.lengthSq() > 1e-12) {
        g.applyQuaternion(new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 0, 1), d.normalize()));
      }
    }
    g.translate(c[0], c[1], c[2]);
    return g;
  }
  // T32：左右手镜像。手的建模坐标里握持轴是 +Z、掌心在 -X、手背朝镜头（-X）、
  // 拇指在 -Z（食指侧）。右手就是这个朝向。
  // 左手必须是**绕掌体平面翻转**（x → 2cx - x，cx = 掌体中心的 x）：
  //   掌心从贴握把翻到朝镜头、手背翻到贴握把、四指绕向整个反过来。
  // 试过只绕 Z 轴翻（z → -z），那是"沿握持轴"翻：拇指只是沿轴换了个端，
  // "手背朝镜头、四指从左边绕、拇指在右边"的整体印象一点没变，看起来还是两只右手。
  // 直接给 group 设 scale.x = -1 会把面绕序翻反（单面材质直接消失），所以必须在几何层做，
  // 并且把每个三角形的顶点顺序一起反转，再重算法线。
  function mirrorHandZ(g) {
    const at = g.attributes;
    for (const k in at) {
      if (k === 'normal') continue;            // 法线最后统一重算
      const a = at[k], n = a.itemSize, arr = a.array;
      for (let i = 0; i < arr.length; i += n * 3) {
        for (let j = 0; j < n; j++) {
          const t = arr[i + n + j]; arr[i + n + j] = arr[i + n * 2 + j]; arr[i + n * 2 + j] = t;
        }
      }
      a.needsUpdate = true;
    }
    const pos = at.position;
    for (let i = 0; i < pos.count; i++) pos.setZ(i, -pos.getZ(i));
    pos.needsUpdate = true;
    g.computeVertexNormals();
    return g;
  }
  // 指管：沿 Catmull-Rom 曲线扫掠的锥形管。手指是连续弯曲的，用"段+球"拼会变成一串珠子。
  // TubeGeometry 建的是等半径管，再逐环按半径缩放 + 末端收圆，就得到会收分的指头。
  // T30：radii 传数组时按控制点给半径（关节收腰、指节鼓起），不传则走原来的单调锥度。
  // T31：shaper 是截面整形回调 (px,py,pz, center,t) -> [x,y,z]。
  // 扫掠出来的是圆管，手掌要的是"宽而扁"的截面，光靠半径缩放做不出来（那只会整体缩小）。
  function fingerGeo(pts, rRoot, rTip, tubular, radial, radii, shaper) {
    const curve = new T.CatmullRomCurve3(pts.map(p => new T.Vector3(p[0], p[1], p[2])));
    const tn = tubular || 18, rn = radial || 8;
    const g = new T.TubeGeometry(curve, tn, 1, rn, false);
    const pos = g.attributes.position, c = new T.Vector3();
    const nr = radii ? radii.length : 0;
    for (let i = 0; i <= tn; i++) {
      const t = i / tn;
      curve.getPointAt(t, c);
      let rad;
      if (nr) {                                    // 分段线性插值
        const f = t * (nr - 1), k = Math.min(nr - 2, Math.floor(f));
        rad = radii[k] + (radii[k + 1] - radii[k]) * (f - k);
      } else {
        rad = rRoot + (rTip - rRoot) * Math.pow(t, 0.7);
      }
      for (let j = 0; j <= rn; j++) {
        const idx = i * (rn + 1) + j;
        let px = c.x + (pos.getX(idx) - c.x) * rad;
        let py = c.y + (pos.getY(idx) - c.y) * rad;
        let pz = c.z + (pos.getZ(idx) - c.z) * rad;
        if (shaper) { const q = shaper(px, py, pz, c, t); px = q[0]; py = q[1]; pz = q[2]; }
        pos.setXYZ(idx, px, py, pz);
      }
    }
    pos.needsUpdate = true;
    g.computeVertexNormals();
    return g;
  }
  const ni = g => (g.index ? g.toNonIndexed() : g);
  // 沿 X 轴镜像一个几何体（把手/拇指换到另一侧）。
  // 只把 x 取反会把所有三角形变成反向绕序、面朝里，渲染出来是一团黑洞；
  // 所以位置和法线的 x 取反之后，还要把每个三角形的第 1、3 个顶点对调。
  // ni() 已把所有几何体转成非索引，这里只需处理非索引情况。
  function mirX(g) {
    for (const name of ['position', 'normal']) {
      const at = g.attributes[name];
      if (!at) continue;
      for (let i = 0; i < at.count; i++) at.setX(i, -at.getX(i));
      at.needsUpdate = true;
    }
    for (const name in g.attributes) {
      const at = g.attributes[name], n = at.itemSize, a = at.array;
      for (let i = 0; i + 2 < at.count; i += 3) {
        for (let k = 0; k < n; k++) {
          const p = i * n + k, q = (i + 2) * n + k;
          const t = a[p]; a[p] = a[q]; a[q] = t;
        }
      }
      at.needsUpdate = true;
    }
    return g;
  }
  // 螺旋管：绕 Z 轴从 z0 缠到 z1。缠柄、法杖藤、弓把缠带都用它 ——
  // 离散圆环会看成"一串弹簧"，连续螺旋才是真缠绕的样子。
  function helixGeo(z0, z1, r, turns, tubeR, seg, r1) {
    const N = seg || 48, pts = [], re = (r1 == null ? r : r1);
    for (let i = 0; i <= N; i++) {
      const t = i / N, a = t * turns * Math.PI * 2, rr = r + (re - r) * t;
      pts.push(new T.Vector3(Math.cos(a) * rr, Math.sin(a) * rr, z0 + (z1 - z0) * t));
    }
    return new T.TubeGeometry(new T.CatmullRomCurve3(pts), N, tubeR, 6, false);
  }
  function helix(z0, z1, r, turns, tubeR, col, grp, seg) {
    const m = new T.Mesh(helixGeo(z0, z1, r, turns, tubeR, seg), vmat);
    m.userData.color = col; grp.add(m); return m;
  }
  function squashX(g, cx, k) {
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) p.setX(i, cx + (p.getX(i) - cx) * k);
    p.needsUpdate = true; g.computeVertexNormals();
    return g;
  }

  // AK-47（T27 写实版）：原点在握把顶，枪口朝 -Z。
  // 部件次序：枪托(+Z) → 机匣/防尘盖 → 握把/护圈 → 弹匣 → 护木 → 导气箍 → 枪管 → 准星 → 制退器(-Z)
  // 与上一版的差别：方块全部换成「侧廓挤出 + 倒角」，钢/木/胶木分三套材质烘焙，弹匣按真圆弧弯曲
  // 握把手（T28）。
  // 掌体不用"挤出平板"—— 那从侧面看就是一块盾牌。改成沿腕→掌指扫掠的椭圆截面管：
  // 厚度沿 X 压扁、宽度沿 Z 拉开，自然得到手背那种圆润而有收分的形体。
  //
  // MX 是镜像系数。第一人称镜头在枪身的**左侧**（枪在视线右下方），
  // 所以手要建在 -X 一侧，玩家看到的才是手背 + 指节；建在 +X 只会露出几个指尖。
  function buildGripHand(gg) {
    const MX = -1;
    const Q = p => [p[0] * MX, p[1], p[2]];        // 点镜像
    // T45：和左手同一套特种兵配色 —— 沙褐织物手套 / 近黑硬护片 / 深灰绿作战服袖
    // P12：和"另一个玩家"（重甲兵）同一套形体语言 —— 冷灰复合甲 / 近黑护片 / 深灰绿护臂。
    // 原来是沙褐皮革战术手套，第一视角抬枪时和队友的冷灰甲完全不搭，一眼看出不是同一套装备。
    const fab = 0x2b353e, pad = 0x161d22, strap = 0x0f1418, sleeve = 0x25323a;
    const F = [], P = [], S = [];
    const CX = 0.040 * MX, CZ = 0.030;             // 掌体中心，缩放基准

    // ---------- 掌体：腕 → 掌根 → 掌指（顶端前倾，圆头埋到食指后面）----------
    const palm = fingerGeo([
      [0.043, -0.200, 0.034],
      [0.042, -0.164, 0.034],
      [0.040, -0.126, 0.030],
      [0.038, -0.090, 0.020],
      [0.036, -0.062, -0.002]
    ].map(Q), 0.028, 0.040, 20, 14);
    {   // 压扁（手背厚度） + 拉开（手宽）
      const p = palm.attributes.position;
      for (let i = 0; i < p.count; i++) {
        p.setX(i, CX + (p.getX(i) - CX) * 0.47);
        p.setZ(i, CZ + (p.getZ(i) - CZ) * 1.18);
      }
      p.needsUpdate = true;
      palm.computeVertexNormals();
    }
    F.push(ni(palm));

    // ---------- 四指：指根埋在掌里，绕握把前缘卷到另一侧 ----------
    // 食指扣扳机（伸进护圈），其余三指绕握把 —— 真手就是这样的。
    // 护圈底边 y=-0.102：不扣扳机的手指必须整体压在这条线以下，否则会直接穿过护圈环孔。
    const FINGERS = [
      { y: -0.052, r: 0.0124, k: 1.00, trig: true },   // 食指（扣扳机）
      { y: -0.116, r: 0.0129, k: 1.05 },               // 中指
      { y: -0.146, r: 0.0122, k: 0.99 },               // 无名指
      { y: -0.174, r: 0.0104, k: 0.86 }                // 小指
    ];
    for (const f of FINGERS) {
      const y = f.y, r = f.r, k = f.k;
      const pts = (f.trig ? [
        [0.042, -0.050, 0.004],                     // 指根（埋进掌体）
        [0.040, -0.057, -0.020],                    // 掌指关节
        [0.028, -0.062, -0.042],                    // 伸进护圈
        [0.012, -0.062, -0.048]                     // 指腹搭在扳机上
      ] : [
        [0.042, y + 0.004, 0.002],                            // 指根（埋进掌体）
        [0.040, y, -0.018],                                   // 掌指关节
        [0.026, y - 0.008, -0.031 - 0.002 * k],               // 绕过前缘
        [-0.002, y - 0.010, -0.033 - 0.003 * k],              // 中节
        [-0.023 - 0.010 * k, y - 0.005, -0.021 - 0.006 * k]   // 指尖卷到另一侧
      ]).map(Q);
      // T30：按控制点给半径 —— 关节收腰、指节鼓起，和 buildHand 同一套手法
      const rr = f.trig ? r * 0.80 : r * 0.78;
      // T31：和 buildHand 统一 —— 关节起伏压平（原来 0.90/1.10 是"珠子串"），分段加密
      F.push(ni(fingerGeo(pts, r, rr, 22, 12, f.trig
        ? [r * 1.00, r * 1.00, r * 0.95, r * 0.84]
        : [r * 1.00, r * 0.99, r * 0.95, r * 0.97, rr])));
      F.push(ni(ballGeo(rr, pts[pts.length - 1][0], pts[pts.length - 1][1], pts[pts.length - 1][2], 12)));
      // 指缝肉：相邻两指之间填一道，四指才连成一片而不是四根并排的管子
      if (f.zs !== false && !f.trig) {
        F.push(ni(fingerGeo([
          [0.038, y + 0.017, 0.000],
          [0.036, y + 0.017, -0.019],
          [0.022, y + 0.015, -0.030]
        ].map(Q), r * 0.62, r * 0.50, 8, 6)));
      }
    }

    // ---------- 拇指：从掌体后上起，越过握把背脊，压到另一侧 ----------
    F.push(ni(fingerGeo([
      [0.030, -0.076, 0.062],
      [0.008, -0.058, 0.072],
      [-0.024, -0.050, 0.046],
      [-0.043, -0.064, 0.006],
      [-0.049, -0.084, -0.020]
    ].map(Q), 0.0134, 0.0088, 22, 12, [0.0134, 0.0140, 0.0121, 0.0126, 0.0088])));
    F.push(ni(ballGeo(0.0088, -0.049 * MX, -0.084, -0.020, 12)));
    // 虎口肉：拇指根与掌体的过渡，不然拇指像插上去的
    F.push(ni(ballGeo(0.021, 0.028 * MX, -0.062, 0.052, 10)));
    // 指缝肉：食指（扣扳机）与中指之间那块掌肉，不加的话握把正面会露出一条红缝
    F.push(ni(ballGeo(0.024, 0.030 * MX, -0.082, -0.026, 10)));

    // ---------- 腕口（压扁）+ 束带 + 一截袖子，朝画面右下出画 ----------
    F.push(ni(squashX(segGeo(Q([0.043, -0.196, 0.034]), Q([0.060, -0.252, 0.058]), 0.0250, 0.0285, 14), 0.041 * MX, 0.70)));
    P.push(ni(squashX(segGeo(Q([0.047, -0.212, 0.040]), Q([0.053, -0.230, 0.048]), 0.0288, 0.0298, 14), 0.043 * MX, 0.72)));
    // T31：前臂从 -0.332 拉到 -0.430。真人第一视角里胳膊要斜插进画面一角，
    // 只露一只手悬着怎么都不像人。
    S.push(ni(squashX(segGeo(Q([0.058, -0.248, 0.056]), Q([0.074, -0.360, 0.096]), 0.0325, 0.0378, 16), 0.056 * MX, 0.78)));
    S.push(ni(squashX(segGeo(Q([0.074, -0.360, 0.096]), Q([0.092, -0.452, 0.140]), 0.0368, 0.0430, 16), 0.069 * MX, 0.82)));
    // 袖口翻边：前臂与袖子之间那一圈外扩，是第一视角里最好认的轮廓
    S.push(ni(squashX(segGeo(Q([0.070, -0.344, 0.090]), Q([0.078, -0.374, 0.104]), 0.0364, 0.0420, 16), 0.062 * MX, 0.80)));

    // ---------- 手背缝线：一条细暗槽，破掉大片纯色 ----------
    // T45：手背缝线原来在 P 桶（现在是近黑硬护片材质），渲染出来是**手背上划了个 X**。
    // 挪回布料桶，让它靠几何阴影自然变暗，只当一条织纹。
    const seam = new T.BoxGeometry(0.0016, 0.0035, 0.062);
    seam.translate(0.0562 * MX, -0.108, 0.030);
    F.push(ni(seam));

    // 绕握把竖轴把手转过来：不转的话手背朝 -X，镜头在枪的右后上方，只能看到一条窄边。
    // 转 42° 后手背正对镜头，玩家看到的是"手背 + 指节 + 绕到前面的手指"。
    const YAW = 0.735, PZ = 0.028;
    const yaw = g => { g.translate(0, 0, -PZ); g.rotateY(YAW); g.translate(0, 0, PZ); return g; };
    const mk = (arr, col) => {
      const m = new T.Mesh(yaw(T.mergeGeometries(arr, false)), vmat);
      m.userData.color = col;
      return m;
    };
    const gFab = new T.Group(); gFab.userData.matKey = 'handArmor'; gFab.add(mk(F, fab));
    const gPad = new T.Group(); gPad.userData.matKey = 'glovePad'; gPad.add(mk(P, pad));
    const gUni = new T.Group(); gUni.userData.matKey = 'handArmor'; gUni.add(mk(S, sleeve));
    gg.add(gFab); gg.add(gPad); gg.add(gUni);
  }

  // ===== T31：人类第一视角的手 =====
  // 上一版的毛病不在"细节不够"，在**结构不对**：
  //   ① 掌体是个压扁椭球 —— 从镜头看是一块光面蛋，读不出手背、掌骨、掌指关节；
  //   ② 手指是等半径锥管绕圆弧 —— 没有三节，放大看像香肠；
  //   ③ 前臂只有 7cm —— 画面里只有一只手悬着，没有胳膊。这是最不像真人第一视角的地方，
  //      真人抬眼看枪时，前臂是斜插进画面右下角的，占掉一大块。
  //
  // 这一版按解剖重建：
  //   手背 = 侧廓挤出的硬板，向掌指方向倾斜（腕离握把远、掌指贴到握把），两侧拱起；
  //   手指 = 近节/中节/远节三段，关节收腰、指节鼓起、指尖收圆；
  //   手套 = 手背护片 + 四片指节护片 + 指尖耐磨片 + 腕带卡扣 + 袖口翻边。
  //
  // opt = { pos, rot, r:握把半径, scale, curl:0~1 蜷曲度(1=满握 / 0.36=放松护手),
  //         thumbOut, wrist:[rx,ry,rz] 只转腕不转手指, armLen:前臂长度系数 }
  function buildHand(gg, opt) {
    if (gg.parent && gg.parent.userData.akGrip) return;
    const o = opt || {};
    const R = o.r == null ? 0.020 : o.r;
    const curl = o.curl == null ? 1 : o.curl;
    // T45：和步枪手统一的特种兵配色 —— 沙褐织物 / 近黑护片 / 深灰绿作战服袖。
    // 原来是三档冷灰（0x4a4e53 系），夜景里渲染出来是惨白，和"战术装备"完全不搭。
    // P12：冷灰复合甲手套（与重甲兵同色系）。原来是沙褐织物，在夜景里偏暖褐，和队友青灰甲反差太大。
    // P13：整体压暗两档。原来 cloth 0x2b353e 经烘焙 ×2.6 后是 (112,138,161) 的
    // 浅灰蓝，比场景里任何东西都亮 —— 第一视角的手永远像一支塑料管子，而且和
    // 队友那身深灰复合甲完全脱节。压到 0x1d252c / 近黑护片后才是"深色战术甲"。
    const cloth = 0x1d252c, armor = 0x0c1216, dark = 0x10161a, cuff = 0x1a242b;
    const F = [], P = [], S = [], G = [];
    const Rv = (o.rv == null ? R : o.rv);        // 垂直握持半径（扁料时 != R）
    // P12：手套层厚度从 +13.2mm 提到 +15.5mm，指节环加厚、指尖仍收窄，戴上手套才不是"裸指套壳"
    const Rr = R + 0.0190;                       // 指中心线水平半径
    const Ry = Rv + 0.0190;                      // 指中心线垂直半径
    // P13：戴复合甲手套的手比裸指粗一圈 —— 裸指的 22.4mm 换成手套后约 25mm，
    // 指距同步让开（ZS 未变，环半径 Rr/Ry 各自加厚），四指才不会挤成一团。
    // P13 修正：FR 1.58cm、ZS 间距 2.2cm —— 指径比指距还大，四指在画面上直接并成
    // 一根"螺纹管"。改成 1.36cm 指径 + 2.6cm 指距，指缝才露得出来。
    const FR = 0.0136;                           // 指根粗（手套厚度）

    // ---------- 四指：近节 / 中节 / 远节 ----------
    // 角度按握把圆弧参数化：182° 在掌心侧，卷到 -6° 指尖就贴到握把另一侧。
    // 7 个采样点 = 指根 / 近节中 / 近端指间关节 / 中节中 / 远端指间关节 / 远节中 / 指尖。
    // RR 交替「鼓起—收腰」，手指才有一节一节的感觉；全程等半径就是一根香肠。
    // P13：指距从 2.2/2.4cm 拉开到 2.6cm，四指之间才有真实的缝
    const ZS = [-0.045, -0.019, 0.007, 0.033];   // 食指→小指
    const YO = [0.007, 0.002, -0.003, -0.008];   // 掌指关节斜线：食指高、小指低
    const RK = [1.00, 1.06, 0.98, 0.86];         // 粗细：中指最粗、小指最细
    const RC = [1.00, 1.07, 0.95, 0.84];         // 蜷曲：中指卷最深、小指最浅
    const A = [182, 168, 138, 118, 82, 58, 40];
    const RR = [1.00, 0.99, 0.96, 0.97, 0.93, 0.95, 0.64];
    // T35：手指截面压扁。圆管绕在方料外面时，管子的外壁比杆面高出一整个指径，
    // 从任何角度看都像"悬在杆上的管子"，而不是"捏住杆的手指"。真手指的截面是
    // 扁的（指腹那侧平、指背那侧圆），所以这里按径向压、切向保持。
    const flat = o.flat == null ? 0 : o.flat;
    const fshaper = flat > 0 ? (px, py, pz, c) => {
      const dx = px - c.x, dy = py - c.y, L = Math.hypot(dx, dy) || 1;
      const ux = dx / L, uy = dy / L;              // 径向单位向量
      const rd = dx * ux + dy * uy;                // 径向分量
      const tg = dx * -uy + dy * ux;               // 切向分量
      const k = 1 - flat;
      return [c.x + ux * rd * k - uy * tg, c.y + uy * rd * k + ux * tg, pz];
    } : null;
    for (let i = 0; i < 4; i++) {
      const z = ZS[i], yo = YO[i], r = FR * RK[i], cu = curl * RC[i];
      const pts = [[-Rr - 0.020, -0.008 + yo, z]];    // 指根埋进掌体
      for (let k = 0; k < A.length; k++) {
        const a = (182 - (182 - A[k]) * cu) * Math.PI / 180;
        const b = k === 1 ? 0.0024 : 0;          // 掌指关节略凸
        pts.push([Math.cos(a) * (Rr + b), Math.sin(a) * (Ry + b) + yo, z]);
      }
      F.push(ni(fingerGeo(pts, r, r, 22, 12, RR.map(v => r * v), fshaper)));
      const tp = pts[pts.length - 1];
      F.push(ni(ballGeo(r * 0.64, tp[0], tp[1], tp[2], 12)));

      // P13：近节指骨背面一颗硬护片（护片桶＝近黑橡胶）。四指并排时全靠这四个
      // 亮块和它们之间的暗缝，才读得出"这是一只戴着战术手套的手"，而不是四根管。
      const ap = (182 - (182 - A[1]) * cu) * Math.PI / 180;
      const kx = Math.cos(ap) * (Rr + 0.0020), ky = Math.sin(ap) * (Ry + 0.0020) + yo;
      P.push(ni(blobGeo(1, kx, ky, z, 0.0062, 0.0078, r * 0.78)));


    }

    // 指缝：只在指根处填一小段，指腹之间留出真实的缝 —— 全填平就成了一块肉
    // P13：这段改走护片桶（近黑）。原来和手指同色同材质，等于把指缝又糊平了；
    // 染成暗色后，四指之间天然多出一条影线，这才是"数得清四根手指"的关键。
    for (let i = 0; i < 3; i++) {
      const z = (ZS[i] + ZS[i + 1]) * 0.5, r = FR * 0.46;
      const ym = (YO[i] + YO[i + 1]) * 0.5;
      P.push(ni(fingerGeo([
        [-Rr - 0.012, ym, z],
        [Math.cos(2.55) * Rr * 0.97, Math.sin(2.55) * Ry * 0.97 + ym, z]
      ], r, r * 0.62, 6, 6)));
    }

    // ---------- 手背：侧廓挤出 + 倾斜 + 拱起 ----------
    // 真手背不是平的：腕部离握把远、掌指贴到握把，整块是斜的；两侧往掌心收，中间微微拱起。
    // 这三样都靠顶点变形一次做完 —— 椭球永远做不出"有棱的手背"。
    // 手背不做挤出板 —— 挤出 + 倒角在近距离看就是一块多边形金属板，硬棱一眼就露。
    // 换成压扁椭球：长轴沿 Y（腕→掌指）、宽沿 Z、薄沿 X，再做一次倾斜，
    // 腕部离握把远、掌指贴到握把 —— 这才是手掌那种"扁而有肉"的形体。
    const back = new T.SphereGeometry(1, 22, 16);
    back.scale(0.0135, 0.0385, 0.0440);
    {
      const p = back.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const y = p.getY(i), z = p.getZ(i);
        let x = p.getX(i) + (y + 0.038) * 0.32;   // 向掌指倾斜
        const dz = z / 0.044;
        x += dz * dz * 0.0050;                    // 两侧往掌心收 → 手背拱起
        // 梯形：掌指端宽、腕端窄。真手掌不是正圆，腕子比掌指细一圈
        p.setZ(i, z * (0.82 + 0.18 * (y / 0.036 * 0.5 + 0.5)));
      }
      p.needsUpdate = true; back.computeVertexNormals();
    }
    back.translate(-(R + 0.024), -0.034, -0.004);
    F.push(ni(back));

    // 掌指横垫：包住四指根部的一条肉棱。原来用一个大椭球，渲染出来是"手背上长了个瘤"，
    // 换成沿 Z 扫的扁管，四指根部才连成一道弧。
    F.push(ni(blobGeo(1, -(R + 0.019), -0.002, -0.004, 0.0122, 0.0250, 0.0455)));
    // 掌指关节：四指根部各一个浅凸。手背光有曲面是不够的 —— 真人手背在指根处
    // 一定鼓出四个骨节，少了这一层就是一块光滑的蛋。
    for (let i = 0; i < 4; i++) {
      F.push(ni(blobGeo(1, -(R + 0.029), 0.000 + YO[i], ZS[i], 0.0070, 0.0105, 0.0100)));
    }
    // 掌侧肉：大鱼际（拇指侧）+ 小鱼际（小指侧），掌心不是一块平板
    F.push(ni(blobGeo(1, -(R + 0.006), -0.026, -0.030, 0.012, 0.024, 0.018)));
    F.push(ni(blobGeo(1, -(R + 0.008), -0.042, 0.032, 0.011, 0.022, 0.014)));

    // 手背护片：一整块薄板压在手背上，从腕到掌指 —— 战术手套最显眼的一块

    // ---------- 拇指 ----------
    if (o.thumbOut) {
      // 放松手：拇指顺着掌侧竖起，不跨到指节上
      F.push(ni(fingerGeo([
        [-(R + 0.016), -0.012, 0.024],
        [-(R + 0.026), 0.010, 0.042],
        [-(R + 0.030), 0.032, 0.056],
        [-(R + 0.028), 0.050, 0.064]
      ], 0.0140, 0.0098, 14, 8, [0.0140, 0.0148, 0.0122, 0.0130, 0.0094])));
      F.push(ni(ballGeo(0.0094, -(R + 0.028), 0.050, 0.064, 8)));
      // T35：thumbOut 分支原来没有护片，P 桶为空 → mergeGeometries([]) 直接抛
      // "Cannot read properties of undefined"。握粗杆（护木）才走到这条分支，之前没暴露。
      P.push(ni(blobGeo(0.0088, -(R + 0.022), 0.022, 0.040, 1.2, 1.5, 0.9)));
    } else {
      // 握持：拇指从掌根绕过四指上方，指尖压到食指/中指近节上 —— 真手握东西就是这样，
      // 而且拇指是画面上唯一能把"手"和"机械爪"区分开的部件，必须露出来。
      F.push(ni(fingerGeo([
        [-(R + 0.030), -0.022, -0.042],
        [-(R + 0.004), 0.012, -0.038],
        [ R * 0.30,    0.026, -0.024],
        [ R * 0.62,    0.020, -0.010]
      ], 0.0152, 0.0106, 16, 9, [0.0152, 0.0162, 0.0134, 0.0144, 0.0100])));
      F.push(ni(ballGeo(0.0100, R * 0.64, 0.018, 0.044, 9)));
      // 拇指护片：压在拇指近节背面（朝镜头那一面）
      P.push(ni(blobGeo(0.0092, -(R + 0.006), 0.010, -0.038, 1.3, 0.8, 1)));
    }
    // 虎口肉：拇指根与掌体的过渡，不加就是"拇指插在手上"
    F.push(ni(ballGeo(0.021, -(R + 0.016), -0.020, -0.036, 10)));

    // ---------- 腕 + 前臂 + 袖口 ----------
    // 前臂是这个版本改得最狠的地方：从 7cm 拉到 30cm。真人第一视角里，
    // 前臂要斜插进画面一角、占掉一大块，只露一只手悬着怎么都不像人。
    const W = [];
    const w0 = [-(R + 0.036), -0.068, 0.024];    // 腕根（掌体后缘）
    const w1 = [-(R + 0.060), -0.104, 0.082];    // 腕末
    const arm = o.armLen == null ? 1 : o.armLen;
    // T35：armLen 原来只缩前臂末端半径、长度不动。真人第一视角里前臂是被画面底边
    // 裁掉的，留 30cm 会让两条胳膊横穿画面左下角 —— 这是"不像第一视角"的根源之一。
    const sh = (p, t) => [w1[0] + (p[0] - w1[0]) * t, w1[1] + (p[1] - w1[1]) * t, w1[2] + (p[2] - w1[2]) * t];
    const e1 = sh([-(R + 0.098), -0.170, 0.186], arm);    // 袖口
    const e2 = sh([-(R + 0.128), -0.232, 0.270], arm);    // 袖子末端（出画）

    // 腕根球：手背椭球在底部收得很窄，而腕管有 2.8cm 粗，两者之间会露出一道黑缝。
    // 一颗球垫在腕根，把这条缝填死。
    W.push(ni(ballGeo(0.0300, w0[0], w0[1], w0[2], 16)));
    // 腕（细）
    W.push(ni(segGeo(w0, w1, 0.0280, 0.0312, 16)));
    // 腕带（扁带，不是管箍）+ 卡扣 + 魔术贴尾
    const wd = [w1[0] - w0[0], w1[1] - w0[1], w1[2] - w0[2]];
    const wc = [w0[0] + wd[0] * 0.58, w0[1] + wd[1] * 0.58, w0[2] + wd[2] * 0.58];
    {
      const wl = Math.hypot(wd[0], wd[1], wd[2]) || 1;
      const wn = [wd[0] / wl * 0.009, wd[1] / wl * 0.009, wd[2] / wl * 0.009];
      W.push(ni(fingerGeo([
        [wc[0] - wn[0], wc[1] - wn[1], wc[2] - wn[2]],
        [wc[0] + wn[0], wc[1] + wn[1], wc[2] + wn[2]]
      ], 0.0300, 0.0300, 4, 16, null, (px, py, pz, c) => [c.x + (px - c.x) * 0.30, py, pz])));
    }
    G.push(ni(blobGeo(0.0052, wc[0] - 0.024, wc[1] - 0.006, wc[2] + 0.008, 1.5, 0.9, 1)));   // 腕扣指示灯

    // 前臂：腕末 → 袖口，微弯、略粗
    const a1 = [w1[0] + (e1[0] - w1[0]) * 0.5, w1[1] + (e1[1] - w1[1]) * 0.5, w1[2] + (e1[2] - w1[2]) * 0.5];
    W.push(ni(fingerGeo([w1, a1, e1], 0.0312, 0.0345, 12, 16)));
    // 袖口翻边：一圈明显比前臂粗的环 —— 真人第一视角里袖口是最好认的一道轮廓
    const cd = [e1[0] - w1[0], e1[1] - w1[1], e1[2] - w1[2]];
    // 袖口翻边：前臂突然外扩一圈，这是真人第一视角里最好认的一道轮廓
    W.push(ni(fingerGeo([
      [e1[0] - cd[0] * 0.16, e1[1] - cd[1] * 0.16, e1[2] - cd[2] * 0.16],
      [e1[0] - cd[0] * 0.10, e1[1] - cd[1] * 0.10, e1[2] - cd[2] * 0.10],
      [e1[0] + cd[0] * 0.05, e1[1] + cd[1] * 0.05, e1[2] + cd[2] * 0.05]
    ], 0.0348, 0.0388, 8, 16)));
    // 袖子：比前臂更粗，朝画面外继续
    W.push(ni(fingerGeo([e1, e2], 0.0382, 0.0438, 12, 16)));
    // T35：armLen 缩短后袖口会落在画面里，开口的管子看起来像被切断的水管。
    // 补一颗同半径的球把末端封住，切口就变成"袖子消失在画面边缘"。
    W.push(ni(ballGeo(0.0438, e2[0], e2[1], e2[2], 14)));
    // P12：护臂上两道青色光带 —— 这是重甲兵身上最好认的结构线，第一视角里也靠它
    // 把"胳膊"从一片深灰里读出来（夜景没有环境光，纯灰会糊成剪影）
    for (const t of [0.30, 0.64]) {
      const c = [e1[0] + (e2[0] - e1[0]) * t, e1[1] + (e2[1] - e1[1]) * t, e1[2] + (e2[2] - e1[2]) * t];
      // P13：环半径原来和袖子几乎相等（0.040 vs 0.0382→0.0438），画面里是两道
      // 贴着袖面闪烁的碎线。改成「该处袖径 + 2.5mm」，环才真的箍在袖子上。
      const rt = 0.0382 + 0.0056 * t + 0.0025;
      G.push(ni(ringGeo(c, cd, rt, 0.0030, 16)));
    }

    if (o.wrist) {
      // 绕腕根（掌体后缘）转，避免腕子飞离手掌
      const pv = new T.Vector3(w0[0], w0[1], w0[2]);
      const m4 = new T.Matrix4()
        .makeTranslation(pv.x, pv.y, pv.z)
        .multiply(new T.Matrix4().makeRotationFromEuler(new T.Euler(o.wrist[0] || 0, o.wrist[1] || 0, o.wrist[2] || 0)))
        .multiply(new T.Matrix4().makeTranslation(-pv.x, -pv.y, -pv.z));
      for (const g of W) g.applyMatrix4(m4);
      // P13：护臂光带也得跟着腕转。原来只转 W（前臂/袖子），G 留在未旋转的位置，
      // 法杖这类带 wrist 旋转的手上，两道光带就飘在胳膊外面成了两条碎线。
      for (const g of G) g.applyMatrix4(m4);
    }
    for (const g of W) S.push(g);


    // T32：镜像只作用于手本身（F/P），不作用于腕、前臂、袖子（S）。
    // 腕管是从掌体后缘伸出来的，它朝哪一侧出画由 pos/rot 决定，不归左右手管；
    // 一起镜像会把前臂甩到武器前端去（长剑左手的前臂会横穿剑身）。
    const mk = (arr, col, mir, mat, key) => {
      const geo = T.mergeGeometries(arr, false);
      if (mir && o.left) mirrorHandZ(geo);   // 只翻手，腕/前臂不动
      // T33：挂 root 的手不进 collapseInto，材质却是 vertexColors —— 没有 color 属性
      // 就会渲染成纯黑（第一次挂 root 时整只手黑掉了）。这里自己按同一套规则写一遍。
      if (o.out) {
        const c = new T.Color(col), n = geo.attributes.position.count;
        const a = new Float32Array(n * 3);
        for (let i = 0; i < n; i++) {
          a[i * 3] = Math.min(1, c.r * 2.6);
          a[i * 3 + 1] = Math.min(1, c.g * 2.6);
          a[i * 3 + 2] = Math.min(1, c.b * 2.6);
        }
        geo.setAttribute('color', new T.BufferAttribute(a, 3));
      }
      const m = new T.Mesh(geo, mat || vmat);
      m.userData.color = col;
      // P13：把材质桶打在**每个 mesh** 上。原来只在手组 gg 上打了一个 handArmor，
      // collapseInto 往上找最近的 matKey，三档材质就被统一成同一块灰 —— 手套/护片/
      // 作战服袖/光带全部同色，这是"一片死蓝、看不出材质"的真正原因。
      m.userData.matKey = key || 'glove';
      return m;
    };
    const g = new T.Group();
    // P12：三档材质全部收敛到重甲兵那套 —— 复合甲手套 / 硬护片 / 护臂，色差靠顶点色拉开
    g.add(mk(F, cloth, true, vmatWeaponArmor, 'glove'));
    g.add(mk(P, armor, true, vmatWeaponPad, 'glovePad'));
    g.add(mk(S, cuff, false, vmatWeaponUniform, 'uniform'));
    if (G.length) g.add(mk(G, 0x4fd8c0, false, vmatWeaponGlow, 'handGlow'));   // 护臂青色光带
    if (o.pos) g.position.set(o.pos[0], o.pos[1], o.pos[2]);
    if (o.rot) g.rotation.set(o.rot[0], o.rot[1], o.rot[2]);
    if (o.scale) g.scale.setScalar(o.scale);
    // T33：o.out 让手挂到别的容器上。握弹匣的那只手必须挂 root —— 挂在 s 里会被
    // collapseInto 烘焙成静态几何，换弹时弹匣掉下去了手还留在原地，穿帮。
    (o.out || gg).add(g);
    return g;
  }

  // T34：左手握弹匣。buildHand 是"绕椭圆"参数化的 —— 那是给圆柱握把写的，
  // 碰上弹匣这种 5.2cm 厚、10.4cm 深的扁方料就崩：椭圆半径取大，四指并排悬在弹匣外面
  // 一根都没贴住；取小，手指直接扎进弹匣。而且 rot 一转，前臂也跟着甩成横的，跟手脱节。
  // ===== T37：左手托护木（掌心朝上）=====
  // 真人握护木是"托"：掌体在护木**下方**、掌心朝上贴住底面，
  // 四指从下方绕到护木**左侧**、指尖翻过顶棱露出来，拇指在**靠玩家那一侧**沿护木前伸。
  // 判断左右手全靠拇指 —— 拇指不在画面里，这手就既不像左也不像右。
  // 所以这一版把拇指做到明显外露，四指也翻过顶棱露出指节，手整体放大约 15%。
  function buildForestockHand(gg) {
    // T45：这只手从"灰手套"改成**特种兵战术手套 + 作战服袖**。之前是全场同一种灰，
    // 读不出材质，看着像一只磨砂塑料假手。现在分四档颜色 + 三档材质：
    //   fab  战术手套织物（沙褐，手背/指背）
    //   lea  皮革（掌垫边缘、腕部尼龙束带的暗面）
    //   pad  硬指节护片（近黑橡胶，roughness 0.42 才有一点点橡胶高光）
    //   uni  作战服袖（军绿沙，粗糙无反光）
    //   skn  手套与袖口之间露出的那一小段腕部皮肤
    // 颜色都按烘焙 ×2.6 的亮度倒推过 —— 这里写的是"没提亮前"的原色。
    // P12：与重甲兵同色系。原来 fab 是沙褐、uni 是橄榄绿，在冷光夜景里和队友的灰蓝甲明显两套东西。
    const fab = 0x2b353e, lea = 0x171e24, padC = 0x131a20, uni = 0x222d35, skn = 0x3a2e28;
    const cuff = uni;
    const F = [], P = [], S = [], L = [], G = [];
    // 护木实际表面：slab 的 bevel 是**外扩**的，width 0.040 + bevel 0.0035 → 半宽 0.0235；
    // 高度轮廓在 z=-0.5 处约 y ∈ [-0.029, 0.017]。T40 之前按 0.030 摆，四指全悬在木料外面。
    const HW = 0.0235, HY0 = -0.029, HY1 = 0.017;
    // T41：原来在 -0.402（护木后段、紧贴后卡箍）。问题是在玩家视角里这个位置
    // 正好被**弹匣**（局部 z −0.124~−0.228，挂在机匣下面）在屏幕上压住 ——
    // 手只剩几根指头从护木顶棱上露出来，小臂的起始段也整个藏在弹匣后面，
    // 看起来就是"一只手孤零零挂在枪上、没有胳膊"。
    // 往前挪 10cm 到护木中段（-0.500），在弹匣前方彻底错开；顺带更接近参考图里
    // Valorant 那种"手尽量往前抓"的姿势。
    const CZ = -0.500;                        // 手落在护木中段（弹匣前方）
    const FR = 0.0118;                        // 指根半径（真人手指直径 1.9cm，戴甲手套 +25%）
    // T44：用户说"握法对了，就是手太小"。用护木全宽 4.7cm 当参照尺：真人腕到指根
    // 约 9~10cm ≈ 2 倍护木宽，T43 那版在画面里只有 1.3 倍，确实小了一号。
    // 提到 1.48；前臂半径按 KS 同比跟上 —— 只放大手不放大胳膊，腕口那儿会台阶断掉。
    const HS = 1.76, KS = HS / 1.22, HC = [-0.010, -0.050, CZ];

    // ---------- 掌体：掌心朝上，托住护木底面 ----------
    // 掌根在 +X（靠玩家）、掌指在 -X（远离玩家）；腕从右下方伸来。
    // 真人手掌 9~10cm 长、8.5cm 宽、3cm 厚 —— 比护木（6cm 宽）大一圈，
    // 两侧必须露出来，否则从任何角度看都是一块贴片。
    const palm = new T.SphereGeometry(1, 32, 22);
    palm.scale(0.0470, 0.0150, 0.0432);       // 长(沿 X) / 厚(沿 Y) / 宽(沿 Z)
    {
      const p = palm.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i), z = p.getZ(i);
        let y = p.getY(i);
        const u = x / 0.0470;
        if (y > 0) y -= (1 - u * u) * 0.0048;  // 掌心内凹，托住圆料（平的托不住）
        y += (x + 0.0470) * 0.052;             // 掌指端抬高（贴护木）、掌根压低
        // T40：原来的 0.76+0.24*(...) 写反了 —— 掌根（x=+0.047）拿到 1.0 最宽、
        // 掌指端（x=-0.047）0.76 最窄，正好跟真人手掌相反，所以整只手是个"球"。
        // 真人手掌是四指根部最宽、到腕部收窄。
        let zz = z * (1.0 - 0.26 * (u * 0.5 + 0.5));
        // T40：超椭圆边缘。压扁的椭球边缘是圆的，看着像面包；把 (x,z) 截面
        // 按 n=3.5 推到超椭圆边界上，掌缘就有了方圆的硬边。
        // 映射只乘方向上的半径系数 R（圆上 R 就是超椭圆半径），内部点等比跟随，不会外翻。
        const r = Math.hypot(x, z);
        if (r > 1e-5) {
          const dx = Math.abs(x / r), dz = Math.abs(z / r);
          const R = Math.pow(Math.pow(dx, 3.5) + Math.pow(dz, 3.5), -1 / 3.5);
          p.setX(i, x * R); p.setZ(i, zz * R); p.setY(i, y);
          continue;
        }
        p.setZ(i, zz);
        p.setY(i, y);
      }
      p.needsUpdate = true; palm.computeVertexNormals();
    }
    palm.translate(0.018, -0.0490, CZ);   // T43：抬高 4mm，掌面贴住护木底面（原差 9mm）
    F.push(ni(palm));

    // ---------- 四指：从掌体前缘（-X）伸出，绕过护木左下角，指尖翻过顶棱 ----------
    // 四指沿护木长度方向（Z）排开 —— 握杆时手指是顺着杆长并排的，这是物理事实。
    // 食指在最前（-Z，靠枪口）、最长；小指在最后（+Z）、最短。
    // T40：间距从 0.029/0.027/0.025 收到 0.024/0.023/0.022、半径 0.0104→0.0094。
    // 原来指间缝有 8mm 宽，四根并排像四条香肠；真人四指是紧挨着的。
    const FZ = [CZ - 0.036, CZ - 0.012, CZ + 0.011, CZ + 0.033];
    const FK = [1.00, 1.08, 1.00, 0.86];
    const FL = [0.90, 1.00, 0.94, 0.81];
    const D = [];                             // 暗色桶：指缝 + 指节缝线
    for (let i = 0; i < 4; i++) {
      const z = FZ[i], r = FR * FK[i], L = FL[i];
      const pts = [
        [-0.012, -0.055, z],                  // 指根（埋进掌体）
        [-0.030, -0.053, z],                  // 掌指关节，伸出掌体前缘
        [-0.0300, -0.032, z],                 // 绕过木料下角（T44 放大后按 1/HS 回收，仍压在木料面上）
        [-0.0300, -0.012, z],                 // 近节贴侧面
        [-0.0300, 0.008 * L, z],               // 中节几乎平贴
        [-0.022, 0.025 * L, z]                // 指尖翻过顶棱露出来（顶面 y=0.017，得高过它）
      ];
      F.push(ni(fingerGeo(pts, r, r * 0.86, 26, 12,
        [r * 0.94, r * 1.04, r * 1.00, r * 0.96, r * 1.00, r * 0.92, r * 0.70])));
      F.push(ni(ballGeo(r * 0.66, pts[5][0], pts[5][1], pts[5][2], 12)));
      // 指节缝线：手套在指节处本来就有两道横向缝线。纯色管子上加两圈暗环，
      // 手指立刻能"读"出来 —— 比挖几何缝便宜，也符合手套的材质逻辑。
      for (const ky of [-0.028]) {
        const tg = new T.TorusGeometry(r * 1.00, 0.0016, 6, 14);
        tg.rotateX(Math.PI / 2);
        tg.translate(-0.0310, ky, z);
        D.push(ni(tg));
      }
    }
    // 指缝肉：只填指根那一段，而且做细（0.50→0.34）。填满的话四指连成一坨，
    // 外面必须留一条缝，指头才数得出来。
    for (let i = 0; i < 3; i++) {
      const z = (FZ[i] + FZ[i + 1]) * 0.5;
      F.push(ni(fingerGeo([
        [-0.012, -0.055, z],
        [-0.030, -0.040, z]
      ], FR * 0.34, FR * 0.28, 8, 6)));
    }
    // 指缝暗线（T40）：夹在相邻两指**之间**的细管。指间距 0.024、指半径 0.0094，
    // 缝宽 5mm —— 管半径 0.0022 填进去，X 必须跟手指中心齐平（-0.034），
    // 之前放在 -0.036 直接埋进手指内部，一点都看不见。
    for (let i = 0; i < 3; i++) {
      const z = (FZ[i] + FZ[i + 1]) * 0.5;
      D.push(ni(fingerGeo([
        [-0.016, -0.055, z],
        [-0.030, -0.046, z],
        [-0.0310, -0.030, z],
        [-0.0310, -0.012, z],
        [-0.032, 0.006, z],
        [-0.024, 0.015, z]
      ], 0.0024, 0.0020, 8, 6)));
    }

    // 掌指横垫 + 四个骨节：T40 起只留一个薄薄的横垫，四个球形骨节删掉 ——
    // 球半径比手指还大，四个排一起就是一串葡萄，从任何角度看都不像手。
    // 指根的鼓起交给 fingerGeo 的 radii[1]=1.06 去做。
    // T40：指根那排 blobGeo 横垫删掉了 —— 从俯视看就是四颗排在一起的珠子，
    // 指根的过渡交给指缝肉 + fingerGeo 的 radii 就够。
    // 大鱼际（拇指侧）/ 小鱼际（小指侧）。
    // T43：拇指挪到前侧之后，这两块垫子也得跟着走 —— 大鱼际跟拇指在前，
    // 小鱼际在掌根后侧。原来写反了（大鱼际在后），是配合旧拇指从掌根长出来。
    // T43：两块垫子原来 2.6×2.4×3.4cm 摆在掌缘，从任何角度都是一颗球贴在掌边上。
    // 收到 2.0×1.7×2.8cm 并往掌体里收 1cm，只留一点隆起。
    F.push(ni(blobGeo(1, 0.021, -0.051, CZ - 0.006, 0.0100, 0.0085, 0.0140)));
    F.push(ni(blobGeo(1, 0.019, -0.052, CZ + 0.034, 0.0092, 0.0080, 0.0128)));

    // ---------- 拇指：紧靠食指那一端（前 / radial 侧）长出来，沿木料朝枪口伸 ----------
    // T43：用户指出「拇指该在左边、四指在右边被遮挡」。这只手整体要镜像到 -X（近侧），
    // 所以这里仍按 +X 侧写坐标系，镜像后拇指正好落在护木**左侧面**——
    // 左边是玩家看得见的那一面，拇指是"这是左手"的唯一可见证据。
    // 关键：拇指根必须靠近食指（-Z 端），从掌根（+Z）长出来就成了"横着的香肠"。
    // x 取 0.0315 = 半宽 0.0235 + 拇指半径 0.009 × 0.85 —— 压进木料 1.5mm，
    // 才看得出"拇指压在这块木头上"，取 0.035 就整根悬在木料外面像贴在旁边。
    F.push(ni(fingerGeo([
      [0.0285, -0.040, CZ - 0.018],         // 拇指根：夹在食指与中指根部之间
      [0.0295, -0.026, CZ - 0.036],         // 翻上木料侧面（压进去 2mm，不留缝）
      [0.0295, -0.013, CZ - 0.056],         // 贴着侧面平着往前
      [0.0285, -0.007, CZ - 0.078]          // 指尖朝枪口，略上翘
    ], 0.0092, 0.0062, 24, 12, [0.0092, 0.0096, 0.0090, 0.0082, 0.0062])));
    F.push(ni(ballGeo(0.0062, 0.0285, -0.007, CZ - 0.078, 10)));
    // 拇指根的褶线：暗环套在"拇指钻出掌面"的位置，把拇指从掌缘那一坨里分出来。
    // 手套在指根本来就有这道缝，加一圈比硬抠几何缝便宜得多。
    D.push(ni(ringGeo([0.0285, -0.038, CZ - 0.020], [0.001, 0.014, -0.018], 0.0098, 0.0016, 14)));
    // 虎口肉：只留一点点填拇指根与掌体的缝，原来 1.4cm 半径的球会在掌缘鼓出一个瘤
    F.push(ni(ballGeo(0.0085, 0.021, -0.047, CZ - 0.010, 12)));

    // ---------- 护片（T45：改成战术手套的硬指节护片）----------
    // 原来只有 1.1×1.0cm 的一点小凸起，还是手套色 —— 在画面上等于没有。
    // 战术手套（Mechanix / Oakley 那类）最有辨识度的就是四片硬指节护片：
    // 比指粗一圈、明显外凸、近黑橡胶色，和沙色织物形成硬反差。
    // 玩家视角里这四片绕在木料远侧，大部分被挡 —— 所以真正的辨识点放在
    // 掌背护垫 + 腕部束带（下面两段），这里仍然要做足，俯视/换弹时能看到。
    for (let i = 0; i < 4; i++) {
      const r = FR * FK[i];
      P.push(ni(blobGeo(1, -0.0332, -0.004, FZ[i], 0.0062, r * 1.02, r * 1.05)));
      // 护片与指节之间的阴影线：一片护片贴在手指上的分界，缺了就是"手指肿了一块"
      L.push(ni(ringGeo([-0.0332, -0.004, FZ[i]], [0, 0, 1], r * 1.02, 0.0013, 12)));
    }
    // 拇指护片：近侧唯一露在外面的护片，所以做得更像"一片"而不是"一颗"
    P.push(ni(blobGeo(1, 0.0300, -0.020, CZ - 0.048, 0.0068, 0.0085, 0.0130)));
    L.push(ni(ringGeo([0.0300, -0.020, CZ - 0.048], [0, 0.55, -0.83], 0.0092, 0.0012, 12)));

    // 掌背软垫：手背（-Y）沿掌骨方向的一条沙色皮革垫，战术手套这里是加厚区。
    // 玩家俯视时看到的就是它 —— 比"一整块纯色掌体"有层次得多。
    {
      const pad = new T.SphereGeometry(1, 18, 12);
      pad.scale(0.0320, 0.0062, 0.0245);
      pad.translate(-0.004, -0.0575, CZ + 0.004);
      P.push(ni(pad));
    }

    // ---------- 腕 / 前臂 / 袖口 ----------
    // T41：用户说"只有手没有手臂"。查了半天才定位到真因 —— 不是没画，是画了但**被右手整个挡住**：
    // 原来前臂几乎竖直往下（局部 x 0.058→0.095），投到屏幕上正好压在右手握把那只手上
    // （右手在屏幕 x 800~880，左手小臂在 770~810），右手离镜头近 12cm，把小臂吃干净了。
    // 现在按"世界竖直向下"反解出局部方向再额外往 -X 偏，让它在屏幕上朝左下走、从画面底边出画，
    // 避开右手；同时把锥度做出来（腕 2.6cm → 肘 4.4cm），别是一根等径水管。
    const W = [];                             // 腕部皮肤
    const LB = [];                            // 手套腕口 / 束带（不镜像、不缩放的收口段）
    const U = [];                             // 作战服袖
    // T46：腕点必须**插进掌体内部**。掌体缩放 1.55 后的实际包围盒是
    // x ∈ [-0.040, 0.090]、y ∈ [-0.072, -0.016]（中心 (0.018,-0.049)，不是 HC）。
    // 原来按 KS 外移到 (-0.069,-0.086)，整根腕口悬在掌体外面 —— 放大图里掌根和
    // 手腕之间能透出背景。取 (-0.020,-0.062)：在掌体左下半，被掌体整个包住。
    const w0 = [-0.020, -0.062, CZ + 0.020];
    const w1 = [-0.086, -0.152, CZ + 0.024];  // 腕下 7cm
    const e1 = [-0.196, -0.340, CZ + 0.032];  // 前臂中段
    // T46：肘必须真的出画。试过收到 (-0.470,-0.700)，结果袖管末端那个封口球停在
    // 画面里 y≈600 处 —— 一条袖子收成圆头，就是"断臂"。所以长度只能维持 84cm，
    // 「细」靠加粗解决（AR），不靠缩短。
    const e2 = [-0.520, -0.780, CZ + 0.052];  // 肘（必须伸到画面底边以下，露出圆头就成了"断臂"）
    const dirW = [w1[0] - w0[0], w1[1] - w0[1], w1[2] - w0[2]];
    const at = t => [w0[0] + dirW[0] * t, w0[1] + dirW[1] * t, w0[2] + dirW[2] * t];
    const wk = at(0.02);                      // 手套腕口末端（束带压在这里）
    const ws = at(0.26);                      // 皮肤段末端 = 作战服袖口起点（只露 1.8cm）
    // T43：腕根垫球原来 2.72cm、还比掌体厚，从掌缘鼓出一个圆头，看着像"手掌边上贴了颗球"。
    // 收到 2.4cm 并往里（-Y）压，只起填缝作用。
    // T44：前臂口径**不跟着放大**。手放大后掌根变粗，腕口那圈本来就有个 2.4cm 的
    // 垫球（也随手掌同比放大）盖住接缝；把胳膊一起加粗只会变成"水管 + 小手"的组合。
    // T45：原来这里有一颗 2.4cm 的"腕根垫球"填缝。手掌放大 1.55 后掌根变粗变高，
    // 这颗不缩放的球就从掌缘下方露出来 —— 远看就是**一颗浮在手腕旁边的白球**。
    // 掌体本身已经够饱满，腕口的接缝交给束带盖住，球直接删掉。
    // 手套腕口：从掌根包到束带下面，这一小段是"手套"的收口
    LB.push(ni(segGeo(w0, wk, 0.0270, 0.0278, 16)));

    // ---------- 腕部尼龙束带（战术手套的标志件）----------
    // 一圈略粗的带子 + 一块魔术贴搭扣。玩家看不全指节护片，但这圈东西
    // 就在掌根、正对镜头，是"这人戴的是战术手套"最直接的证据。
    {
      const c = at(0.06);
      LB.push(ni(ringGeo(c, dirW, 0.0292, 0.0064, 18)));
      // 搭扣：带子上面那一小块方形尼龙贴，压在朝上的 +Y 面
      LB.push(ni(blobGeo(1, c[0] - 0.004, c[1] + 0.0245, c[2] + 0.010, 0.0078, 0.0034, 0.0130)));
    }

    // ---------- 露出的腕部皮肤 ----------
    // 手套腕口到袖口之间留 3cm 皮肤。全包住的话这只手就没有"人"的部分了；
    // 露一小截，冷光下有一点肤色，比整条灰胳膊真实得多。
    W.push(ni(segGeo(wk, ws, 0.0262, 0.0288, 16)));

    // ---------- 作战服袖 ----------
    // T46：手臂太细。手放大到 1.55 后掌根有 9cm 宽，而原口径（腕 3.0 → 肘 4.3 半径）
    // 在屏幕上就是一根 6cm 的细管，跟手掌接不上。
    // 真人前臂：腕 5.4cm、中段 7cm、肘部最粗 9.5cm。这里整体放粗 1.35 倍并**把最粗处推到
    // 画面外的肘部** —— 之前用统一系数乘，最粗处落在画面内，可见段从 6cm 直接张到 11.4cm，
    // 看着像个漏斗。现在可见段只从 6.8 增到 9.6，平缓得多。
    // P12e：前臂跟着掌宽一起加粗约 17%，否则掌根宽了腕口还细，接缝处会断。
    U.push(ni(fingerGeo([ws, w1, e1], 0.0555, 0.0782, 14, 18)));
    U.push(ni(ringGeo(ws, dirW, 0.0575, 0.0062, 18)));
    const a1 = [w1[0] + (e1[0] - w1[0]) * 0.5, w1[1] + (e1[1] - w1[1]) * 0.5, w1[2] + (e1[2] - w1[2]) * 0.5];
    const cd1 = [e1[0] - w1[0], e1[1] - w1[1], e1[2] - w1[2]];
    U.push(ni(fingerGeo([
      [e1[0] - cd1[0] * 0.12, e1[1] - cd1[1] * 0.12, e1[2] - cd1[2] * 0.12],
      [e1[0] + cd1[0] * 0.10, e1[1] + cd1[1] * 0.10, e1[2] + cd1[2] * 0.10]
    ], 0.0782, 0.0818, 10, 18)));
    U.push(ni(fingerGeo([e1, e2], 0.0782, 0.0942, 12, 18)));
    U.push(ni(ballGeo(0.0942, e2[0], e2[1], e2[2], 14)));   // 封口：别让袖子露出空管
    // 小臂护甲：两道外凸的硬边甲环 + 环外沿的青色光带（重甲兵护臂的分块语言）。
    // 原来是一根光溜溜的圆柱，夜景里读不出"这是护甲"；加环之后才有段与段的落差。
    for (const t of [0.20, 0.54]) {
      const c = [e1[0] + (e2[0] - e1[0]) * t, e1[1] + (e2[1] - e1[1]) * t, e1[2] + (e2[2] - e1[2]) * t];
      const rr = 0.0782 + (0.0942 - 0.0782) * t;
      const dv = [e2[0] - e1[0], e2[1] - e1[1], e2[2] - e1[2]];
      U.push(ni(ringGeo(c, dv, rr + 0.0056, 0.0090, 18)));        // 甲环（外凸硬边）
      G.push(ni(ringGeo(c, dv, rr + 0.0098, 0.0028, 18)));        // 甲环外沿青光
    }
    for (const g of W) S.push(g);

    const mk = (arr, col) => {
      const m = new T.Mesh(T.mergeGeometries(arr, false), vmat);
      m.userData.color = col;
      return m;
    };
    // 镜像版：合并之后整体翻 X（比例尺、缩放下都是同一只手，只是换了另一侧）
    const mkM = (arr, col) => {
      const m = mk(arr, col);
      if (m.geometry) mirX(m.geometry);
      return m;
    };
    // T44：HS / HC 已提到函数开头（前臂要按 KS 跟着放大，得先有这两个值）。
    // 缩放中心取掌体中心，group 位置补 C*(1-k)，握点才原地不动、依旧贴着护木。
    // T43：手（掌 / 四指 / 拇指）整体沿 X 镜像 —— 拇指挪到近侧（左）、
    // 四指绕到远侧（右，被木料挡住）。前臂 S 桶**不镜像**，它本来就在左侧往下走。
    // T45：按材质分桶。原来整只手塞进一个 'glove' 桶，只有一种灰 —— 分不出
    // 织物 / 皮革 / 硬护片 / 作战服 / 皮肤，这是"没有装备感"的根本原因。
    // 现在四桶：glove（织物+皮革+指缝，靠顶点色区分）、glovePad（硬护片）、
    //           skin（露出的腕部）、uniform（作战服袖）。
    const hand = new T.Group();
    const gFab = new T.Group(); gFab.userData.matKey = 'handArmor';
    gFab.add(mkM(F, fab));                          // 掌体 / 四指 / 拇指
    gFab.add(mkM(L, lea));                          // 护片阴影线 / 皮革
    gFab.add(mkM(D, 0x10161a));                     // 指缝、指节褶（冷黑，和甲片同一色调）
    const gPad = new T.Group(); gPad.userData.matKey = 'glovePad';
    gPad.add(mkM(P, padC));                         // 硬指节护片 + 掌背软垫
    const gGlow = new T.Group(); gGlow.userData.matKey = 'handGlow';
    if (G.length) gGlow.add(mkM(G, 0x4fd8c0));      // 腕扣指示灯 + 护臂青色光带
    hand.add(gFab); hand.add(gPad); hand.add(gGlow);
    // P12e：等比例放大只会让手"变长"，横向仍然窄，握着枪像一根细签。
    // 改成非等比：X（掌宽）额外 +18%，Y（掌厚）+3%，Z（掌长）+6%，做出"戴厚甲手套的方掌"。
    const SX = HS * 1.20, SY = HS * 1.03, SZ = HS * 1.06;
    hand.scale.set(SX, SY, SZ);
    hand.position.set(HC[0] * (1 - SX), HC[1] * (1 - SY), HC[2] * (1 - SZ));

    // 前臂三层不参与镜像：手套腕口/束带 → 护臂主体 → 护臂上段
    // P12：原来中间那层是"露出的腕部皮肤"，现在统一成复合甲护臂，皮肤只在腕口留一道细缝
    const gCuff = new T.Group(); gCuff.userData.matKey = 'handArmor';
    gCuff.add(mk(LB, lea));
    const gSkin = new T.Group(); gSkin.userData.matKey = 'handArmor';
    gSkin.add(mk(S, 0x2f3b44));
    const gUni = new T.Group(); gUni.userData.matKey = 'handArmor';
    gUni.add(mk(U, 0x25323a));

    const g = new T.Group();
    g.add(hand); g.add(gCuff); g.add(gSkin); g.add(gUni);
    gg.add(g);
    return g;
  }

  // 这只手单独写，用武器绝对坐标，每个关节自己定位：
  //   掌心贴弹匣左侧面 → 四指绕过前缘压到前表面右部 → 拇指绕过后缘压到后面，两手对握。
  //   手背朝 -X（镜头那一侧），前臂从画面下方斜着伸上来。
  function buildMagHand(gg, root) {
    const cloth = 0x32363c, armor = 0x282c31, cuff = 0x232629;
    const F = [], P = [], S = [];
    const CX = -0.042, CZ = -0.176;       // 掌体中心（弹匣左侧面 x=-0.026 外 1.6cm）
    const MZ0 = -0.228, MZ1 = -0.124;     // 弹匣前缘 / 后缘
    const FR = 0.0112;
    const FY = [-0.166, -0.190, -0.214, -0.238];   // 食指→小指（沿竖直轴排）
    const FK = [1.00, 1.06, 0.98, 0.86];

    // ---------- 掌体：压扁椭球 + 顶点整形 ----------
    // 别用扫掠管：TubeGeometry 只有 16 个径向段，压扁后边缘带硬棱，渲染出来是一块"盾牌"。
    // 椭球再做三件事：掌指端往弹匣贴、两侧往掌心收出手背拱面、腕端收窄成梯形。
    const palm = new T.SphereGeometry(1, 24, 18);
    palm.scale(0.0140, 0.0560, 0.0380);            // 厚 / 长 / 宽
    {
      const p = palm.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const y = p.getY(i), z = p.getZ(i);
        let x = p.getX(i) + (y + 0.056) * 0.105;   // 腕端外张、掌指端贴弹匣（0.20 会把整掌推进弹匣）
        const dz = z / 0.038;
        x -= dz * dz * 0.0055;
        p.setX(i, x);
        p.setZ(i, z * (0.80 + 0.20 * (y / 0.050 * 0.5 + 0.5)));
      }
      p.needsUpdate = true; palm.computeVertexNormals();
    }
    palm.translate(CX - 0.004, -0.214, CZ);
    F.push(ni(palm));

    // ---------- 四指：从掌体右缘出发，斜跨弹匣前表面，指尖停在右缘 ----------
    // 别指望绕到弹匣后面：弹匣半宽 2.6cm，绕过去要 11cm 以上的指长，真人绕不过。
    // 真手就是斜着压在前表面上，指尖停在另一侧棱边。四指长度不一样 —— 等长就是一把梳子。
    const FL = [0.94, 1.00, 0.97, 0.86];             // 食指→小指的伸展比例
    for (let i = 0; i < 4; i++) {
      const y = FY[i], r = FR * FK[i], L = FL[i];
      const pts = [
        [CX + 0.006, y,         CZ - 0.010],                     // 指根（埋进掌体）
        [-0.026,     y + 0.007, MZ0 - 0.010],                    // 掌指关节，绕到前缘外（拱起）
        [-0.004,     y + 0.002, MZ0 - 0.014],                    // 前表面
        [0.014 * L,  y - 0.006, MZ0 - 0.010],                    // 中节（下压）
        [0.028 * L,  y - 0.011, MZ0 + 0.004 + (1 - L) * 0.018]   // 指尖压在右缘上
      ];
      F.push(ni(fingerGeo(pts, r, r * 0.78, 24, 12,
        [r * 1.00, r * 1.02, r * 0.95, r * 0.99, r * 0.90, r * 0.62])));
      F.push(ni(ballGeo(r * 0.62, pts[4][0], pts[4][1], pts[4][2], 12)));
    }
    // 指缝肉：只填指根那一段，指腹之间留出真实的缝
    for (let i = 0; i < 3; i++) {
      const y = (FY[i] + FY[i + 1]) * 0.5, r = FR * 0.52;
      F.push(ni(fingerGeo([
        [CX + 0.004, y, CZ - 0.016],
        [-0.024, y, MZ0 - 0.004]
      ], r, r * 0.60, 8, 6)));
    }

    // 掌指横垫 + 四个骨节：手背光有曲面还不够，指根处必须鼓出四个关节
    F.push(ni(blobGeo(1, CX, -0.206, CZ - 0.010, 0.0110, 0.0480, 0.0220)));
    for (let i = 0; i < 4; i++)
      F.push(ni(blobGeo(1, CX + 0.008, FY[i], CZ - 0.014, 0.0062, 0.0105, 0.0092)));
    // 大鱼际（拇指侧）/ 小鱼际（小指侧）—— 必须收进掌体轮廓里，
    // 露在掌体外面就是"手上多长了一根指头"（染色诊断确认过，就是它）
    F.push(ni(blobGeo(1, CX + 0.004, -0.180, CZ + 0.008, 0.008, 0.014, 0.012)));
    F.push(ni(blobGeo(1, CX + 0.004, -0.246, CZ - 0.010, 0.007, 0.013, 0.010)));

    // 手背缝线：一条细暗槽，破掉大片纯色（整块护片会看成贴在手上的圆盘）
    P.push(ni(fingerGeo([
      [CX - 0.014, -0.248, CZ + 0.010],
      [CX - 0.016, -0.214, CZ + 0.002],
      [CX - 0.014, -0.182, CZ - 0.008]
    ], 0.0022, 0.0022, 10, 6)));

    // ---------- 拇指：贴弹匣**左前角**朝前下方压，不绕到后面 ----------
    // 绕到后面就会在掌体上方变成一根横着的钩子。真人握扁盒子，四指在一面、拇指在相邻面，
    // 两者差 90° —— 拇指够不到对面，本来也不该够到。
    // 拇指必须落在掌体轮廓之外（掌体右缘 x=-0.032），否则整根被手掌吞掉，只露出一个绿点。
    F.push(ni(fingerGeo([
      [CX + 0.006, -0.156, CZ - 0.028],      // 拇指根（手掌前缘上部）
      [CX + 0.012, -0.166, CZ - 0.050],      // 伸出前缘
      [CX + 0.014, -0.182, CZ - 0.056],      // 弹匣左前角外
      [CX + 0.012, -0.198, CZ - 0.052]       // 指尖朝下压住
    ], 0.0150, 0.0092, 20, 11, [0.0150, 0.0160, 0.0134, 0.0128, 0.0088])));

    // ---------- 腕 / 前臂 / 袖口：从画面下方斜着伸上来 ----------
    const W = [];
    const w0 = [CX + 0.002, -0.270, CZ + 0.008];
    const w1 = [CX - 0.006, -0.320, CZ + 0.048];
    const e1 = [CX - 0.022, -0.392, CZ + 0.114];
    const e2 = [CX - 0.040, -0.464, CZ + 0.196];
    W.push(ni(ballGeo(0.0290, w0[0], w0[1], w0[2], 16)));     // 腕根垫球填缝
    W.push(ni(segGeo(w0, w1, 0.0272, 0.0304, 16)));
    // 腕带（扁带，不是管箍）
    const wd = [w1[0] - w0[0], w1[1] - w0[1], w1[2] - w0[2]];
    const wc = [w0[0] + wd[0] * 0.58, w0[1] + wd[1] * 0.58, w0[2] + wd[2] * 0.58];
    {
      const wl = Math.hypot(wd[0], wd[1], wd[2]) || 1;
      const wn = [wd[0] / wl * 0.009, wd[1] / wl * 0.009, wd[2] / wl * 0.009];
      W.push(ni(fingerGeo([
        [wc[0] - wn[0], wc[1] - wn[1], wc[2] - wn[2]],
        [wc[0] + wn[0], wc[1] + wn[1], wc[2] + wn[2]]
      ], 0.0292, 0.0292, 4, 16, null, (px, py, pz, c) => [c.x + (px - c.x) * 0.30, py, pz])));
    }
    const a1 = [w1[0] + (e1[0] - w1[0]) * 0.5, w1[1] + (e1[1] - w1[1]) * 0.5, w1[2] + (e1[2] - w1[2]) * 0.5];
    W.push(ni(fingerGeo([w1, a1, e1], 0.0304, 0.0342, 14, 16)));
    // 袖口翻边
    const cd = [e1[0] - w1[0], e1[1] - w1[1], e1[2] - w1[2]];
    W.push(ni(fingerGeo([
      [e1[0] - cd[0] * 0.16, e1[1] - cd[1] * 0.16, e1[2] - cd[2] * 0.16],
      [e1[0] - cd[0] * 0.10, e1[1] - cd[1] * 0.10, e1[2] - cd[2] * 0.10],
      [e1[0] + cd[0] * 0.05, e1[1] + cd[1] * 0.05, e1[2] + cd[2] * 0.05]
    ], 0.0340, 0.0380, 8, 16)));
    // 袖子
    W.push(ni(fingerGeo([e1, e2], 0.0374, 0.0430, 12, 16)));
    for (const t of [0.30, 0.64]) {
      const c = [e1[0] + (e2[0] - e1[0]) * t, e1[1] + (e2[1] - e1[1]) * t, e1[2] + (e2[2] - e1[2]) * t];
      W.push(ni(ringGeo(c, cd, 0.0380 + 0.0046 * t, 0.0013, 16)));
    }
    for (const g of W) S.push(g);

    // 挂 root 的手不进 collapseInto，材质是 vertexColors —— 没有 color 属性会渲染成纯黑
    const mk = (arr, col) => {
      for (let i = 0; i < arr.length; i++) {
        if (!arr[i] || !arr[i].attributes) throw new Error('buildMagHand bad geo at ' + i + ' of ' + arr.length);
      }
      const geo = T.mergeGeometries(arr, false);
      const c = new T.Color(col), n = geo.attributes.position.count;
      const a = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) {
        a[i * 3] = Math.min(1, c.r * 2.6);
        a[i * 3 + 1] = Math.min(1, c.g * 2.6);
        a[i * 3 + 2] = Math.min(1, c.b * 2.6);
      }
      geo.setAttribute('color', new T.BufferAttribute(a, 3));
      const m = new T.Mesh(geo, vmat);
      m.userData.color = col;
      return m;
    };
    const g = new T.Group();
    g.add(mk(F, cloth)); g.add(mk(P, armor)); g.add(mk(S, cuff));
    (root || gg).add(g);
    return g;
  }

  function buildRifle(s, muzzle, root) {
    // P1 方案一：整枪 + 双臂 glb 就位就直接用（枪口也由它换算），程序化步枪整段跳过
    if (mountRifleGLB(root, muzzle)) return;
    const gm = new T.Group(); gm.userData.matKey = 'metal'; s.add(gm);
    const gw = new T.Group(); gw.userData.matKey = 'wood'; s.add(gw);
    const gr = new T.Group(); gr.userData.matKey = 'rubber'; s.add(gr);
    const gg = new T.Group(); gg.userData.matKey = 'handArmor'; s.add(gg);

    const steel = 0x2a323c, steelM = 0x353f4a, steelL = 0x46525f;
    const wood = 0x3a2618, woodD = 0x28170b, dark = 0x0a0d11, bakelite = 0x2a1512;

    // ---------- 机匣（冲压钢壳，侧廓带前后斜肩）----------
    gm.add(slab([
      [0.062, -0.042], [0.062, 0.054], [0.046, 0.072],
      [-0.286, 0.072], [-0.336, 0.046], [-0.336, -0.020], [-0.296, -0.042]
    ], 0.082, steel, 0.005));
    // 防尘盖：整根圆柱埋进机匣，只露出上弧 —— 真圆顶，不是方砖
    gm.add(cylZ(0.036, 0.036, 0.318, steelL, 0, 0.050, -0.126, 16));
    gm.add(cbox(0.058, 0.020, 0.018, 0.003, steelM, 0, 0.058, 0.036));      // 盖尾铰链座
    // 抛壳窗（右侧暗槽）+ 拉机柄
    gm.add(cbox(0.005, 0.028, 0.088, 0.002, dark, 0.0405, 0.020, -0.208));
    gm.add(cbox(0.028, 0.013, 0.019, 0.004, steelL, 0.049, 0.032, -0.222));
    gm.add(cbox(0.009, 0.011, 0.042, 0.003, steelL, 0.057, 0.036, -0.202, 0, -0.45, 0.10));
    // 快慢机（右侧标志性长杆，暗枣红）
    gm.add(cbox(0.006, 0.019, 0.148, 0.002, 0x181c22, 0.0435, -0.004, -0.148));
    gm.add(cbox(0.006, 0.032, 0.026, 0.003, 0x181c22, 0.0435, -0.012, -0.062));
    // 表尺座 + 表尺板
    gm.add(cbox(0.064, 0.034, 0.066, 0.006, steel, 0, 0.086, -0.310));
    gm.add(cbox(0.040, 0.006, 0.052, 0.002, steelL, 0, 0.106, -0.316, 0.20, 0, 0));
    // 弹匣井
    gm.add(cbox(0.084, 0.030, 0.114, 0.007, steel, 0, -0.040, -0.170));
    // 铆钉：AK 机匣的标志性小件，一颗只要 20 面
    for (const rz of [-0.070, -0.130, -0.240]) {
      for (const rx of [-0.0408, 0.0408]) {
        gm.add(cyl(0.0055, 0.0055, 0.004, steelL, rx, -0.022, rz, 8));
      }
    }
    // 冲压凹槽：机匣两侧的矩形压痕，AK 最容易被认出的钣金细节（左右都做，哪面朝镜头都不空）
    for (const sx of [-1, 1]) {
      gm.add(cbox(0.003, 0.024, 0.100, 0.002, steelM, sx * 0.0402, 0.024, -0.176));
      gm.add(cbox(0.004, 0.004, 0.100, 0.001, steelL, sx * 0.0402, 0.037, -0.176));
      gm.add(cbox(0.004, 0.004, 0.100, 0.001, dark, sx * 0.0402, 0.011, -0.176));
    }
    // 左侧分件线：细暗槽，让大片平面有层次
    gm.add(cbox(0.002, 0.004, 0.290, 0.001, dark, -0.0412, 0.010, -0.140));

    // ---------- 枪托（木，收分 + 抵肩板）----------
    gw.add(slab([
      [0.056, 0.070], [0.130, 0.066], [0.250, 0.056], [0.360, 0.040], [0.420, 0.026],
      [0.432, 0.012], [0.432, -0.158], [0.418, -0.168],
      [0.330, -0.150], [0.220, -0.104], [0.120, -0.062], [0.062, -0.044]
    ], 0.072, wood, 0.015, { z0: 0.06, z1: 0.43, k0: 0.70, k1: 1.0 }));
    gw.add(cbox(0.050, 0.042, 0.050, 0.010, wood, 0, 0.026, 0.070));        // 托颈
    gm.add(slab([[0.428, 0.010], [0.448, 0.000], [0.446, -0.164], [0.426, -0.174]], 0.068, dark, 0.006));

    // 接缝：枪托与机匣之间、护木与机匣之间各一道暗缝（真枪照片里最显眼的两条黑线）
    gm.add(cbox(0.076, 0.118, 0.005, 0.001, dark, 0, 0.006, 0.060));
    gm.add(cbox(0.074, 0.092, 0.005, 0.001, dark, 0, -0.004, -0.334));

    // ---------- 手枪握把（胶木，后倾）----------
    gr.add(slab([
      [-0.020, -0.018], [0.050, -0.018], [0.072, -0.078], [0.076, -0.146],
      [0.062, -0.196], [0.026, -0.212], [-0.004, -0.200], [-0.016, -0.132], [-0.020, -0.072]
    ], 0.048, bakelite, 0.007));
    // ---------- 扳机护圈（真环，带孔挤出）+ 扳机 ----------
    gm.add(slab([
      [-0.080, -0.086], [-0.064, -0.102], [0.006, -0.102], [0.020, -0.088],
      [0.020, -0.040], [-0.080, -0.040]
    ], 0.020, steelL, 0.003, null, [[
      [-0.066, -0.050], [-0.066, -0.074], [-0.056, -0.086], [0.006, -0.086],
      [0.006, -0.062], [-0.004, -0.050]
    ]]));
    gm.add(slab([[-0.046, -0.082], [-0.031, -0.080], [-0.040, -0.046], [-0.056, -0.046]],
      0.012, steelL, 0.003));

    // ---------- 护木（木）：下护木收分 + 上护木包导气管 + 两道钢卡箍 ----------
    const _hw = slab([
      [-0.330, 0.017], [-0.626, 0.014], [-0.650, 0.000], [-0.640, -0.015],
      [-0.594, -0.027], [-0.500, -0.031], [-0.406, -0.029], [-0.330, -0.017]
    ], 0.040, wood, 0.0035, { z0: -0.34, z1: -0.65, k0: 1.0, k1: 0.92 });
    gw.add(_hw);
    gw.add(cylZ(0.015, 0.015, 0.250, woodD, 0, 0.026, -0.478, 12));         // 上护木
    gm.add(cbox(0.046, 0.060, 0.018, 0.003, steel, 0, -0.007, -0.388));     // 后卡箍
    gm.add(cbox(0.044, 0.056, 0.018, 0.003, steel, 0, -0.009, -0.596));     // 前卡箍

    // ---------- 导气管 / 导气箍 / 枪管 / 通条 ----------
    gm.add(cylZ(0.017, 0.017, 0.080, steelM, 0, 0.052, -0.640, 10));
    gm.add(slab([[-0.638, 0.070], [-0.638, -0.004], [-0.700, -0.004], [-0.700, 0.048], [-0.688, 0.070]],
      0.050, steel, 0.006));
    gm.add(cbox(0.030, 0.028, 0.040, 0.006, steel, 0, -0.014, -0.672));   // 刺刀座
    gm.add(cylZ(0.024, 0.024, 0.024, steelL, 0, 0.012, -0.662, 12));        // 枪管根部台阶
    gm.add(cylZ(0.019, 0.019, 0.260, steel, 0, 0.012, -0.790, 12));         // 枪管
    gm.add(cylZ(0.005, 0.005, 0.250, steelL, 0, -0.014, -0.780, 6));        // 通条（AK 特征件）

    // ---------- 准星（座 + 双耳护圈 + 柱形准星）----------
    gm.add(slab([[-0.884, 0.062], [-0.884, -0.004], [-0.940, -0.004], [-0.940, 0.044], [-0.928, 0.062]],
      0.050, steel, 0.006));
    for (const sx of [-1, 1]) {
      const ear = slab([[-0.886, 0.058], [-0.886, 0.116], [-0.904, 0.126], [-0.934, 0.108], [-0.938, 0.058]],
        0.009, steelM, 0.003);
      ear.position.x = sx * 0.024;
      gm.add(ear);
    }
    gm.add(cyl(0.0035, 0.0045, 0.040, steelL, 0, 0.082, -0.912, 8));

    // ---------- 枪口制退器 ----------
    gm.add(cylZ(0.021, 0.024, 0.028, steelM, 0, 0.012, -0.948, 12));
    gm.add(slab([[-0.958, 0.040], [-0.958, -0.016], [-1.004, -0.010], [-1.004, 0.030], [-0.996, 0.040]],
      0.046, steelM, 0.005));                                              // 斜切制退器
    muzzle.set(0, 0.012, -1.006);

    // ---------- 香蕉弹匣：矩形侧廓挤出后按圆弧弯曲，仍是单个 Mesh ----------
    // 必须单 Mesh：换弹动画直接读写 mag.position 与 mag.material.opacity
    if (root) {
      const body = slabGeo([[-0.052, -0.300], [0.052, -0.300], [0.052, 0], [-0.052, 0]], 0.052, 0.011);
      const plate = slabGeo([[-0.058, -0.340], [0.058, -0.340], [0.058, -0.298], [-0.058, -0.298]], 0.058, 0.008);
      const merged = T.mergeGeometries([bendGeo(body, 0.45), bendGeo(plate, 0.45)], false);
      merged.computeBoundingSphere();
      const mag = new T.Mesh(merged, new T.MeshStandardMaterial({
        color: 0x4e5866, roughness: 0.48, metalness: 0.40, transparent: true,
        emissive: 0x0e1218, emissiveIntensity: 0.5
      }));
      mag.material.userData.own = true;                 // 切武器时释放
      mag.userData.magazine = true;
      mag.position.set(0, -0.034, -0.176);
      mag.userData.rest = { x: 0, y: -0.034, z: -0.176 };  // 换弹动画按它复位（main.js 读这个）
      root.add(mag);
      root.userData.magazine = mag;
    }

    // T28/T30/T33：最后挂手 —— 它要包住握把，必须在握把成型之后。
    // 步枪是**双手武器**，姿势照 Valorant 那种：右手握把（食指扣扳机），
    // **左手不托护木，而是包住弹匣**。这是 FPS 里最常见的 AK 持枪法，
    // 也比托护木更耐看 —— 护木是根扁方料，手怎么放都像"贴"在上面。
    // P1（2026-12-18）：写实右手 glb 就位就换掉程序化那只，没就位/加载失败照旧回退
    if (!mountHandGLB(root)) buildGripHand(gg);
    // T35：左手握**护木**（照参考图的 Valorant 式持枪），显式关节版本，
    // 不再套 buildHand 的绕椭圆 —— 那套参数化只适合 2cm 细握把。
    if (!root.userData.handGLBL) buildForestockHand(gg);
  }

  // 元素法杖（T29 写实版）：天然弯曲的实木杖身（曲线扫掠、下粗上细、带木节）+
  // 乌木晶座与铜箍 + 六棱晶柱（主晶 / 双卫星晶，真水晶是棱柱不是八面体）+
  // 螺旋藤与符文钉。木 / 金属 / 藤分桶烘焙，材质不再一刀切。
  function buildStaff(s, muzzle, root) {
    // ===== glb 版（Blender 硬表面建模）=====
    // 造型细节（六棱主晶/双卫星晶/三托爪/缠藤铜钉/皮革握把）做不到的精度交给 Blender。
    // glb 挂在 root 上而不是 s 里：s 会被 collapseInto 烘焙成顶点色单网格，
    // 那样铜/水晶的高低光全丢，等于白做。
    // ?staffglb=0 强制走程序化版（A/B 对比与应急回退）
    const useStaffGLB = staffGLB.ready && staffGLB.scene && !/[?&]staffglb=0/.test(location.search);
    if (useStaffGLB) {
      const inst = staffGLB.scene.clone(true);
      inst.rotation.x = -Math.PI / 2;                 // Blender +Z（杖头）→ three -Z
      inst.position.set(0, 0.016, 0.244);             // 杖尾配重球对回原位
      // glb 长 1.592，比原程序化版（1.24）长 28%，按 0.86 缩回同一视觉尺度：
      // 0.5m 持握距离下不缩就会斜跨半个屏幕。缩放后杖头落到 z≈-1.13，与原版对齐
      inst.scale.setScalar(0.765);
      inst.name = 'staffGLB';
      root.add(inst);
      root.userData.staffGLB = inst;
      // 手仍走程序化（和所有武器同一套手感参数），单独一组参与烘焙
      const gg = new T.Group(); gg.userData.matKey = 'handArmor'; s.add(gg);
      buildHand(gg, { pos: [0, 0.008, 0.012], r: 0.0335, scale: 0.91, wrist: [0.12, 0.30, 0] });
      buildHand(gg, { pos: [-0.002, 0.016, -0.330], r: 0.0300, scale: 0.91, wrist: [0, -0.28, 0], left: true });
      muzzle.set(0, 0.018, -1.130);
      // 蓄力球仍挂 root（不烘焙，切武器时按 own 释放）
      const orb = new T.Mesh(new T.SphereGeometry(0.132, 20, 14), new T.MeshStandardMaterial({
        color: 0x7a4fe0, roughness: 0.30, metalness: 0.10, transparent: true, opacity: 0.42,
        emissive: 0x8b5cf6, emissiveIntensity: 1.5
      }));
      orb.material.userData.own = true;
      orb.position.set(0, 0.022, -1.150);
      orb.visible = false;
      root.add(orb);
      root.userData.staff = { orb: orb };
      return;
    }

    const gm = new T.Group(); gm.userData.matKey = 'metal'; s.add(gm);
    const gw = new T.Group(); gw.userData.matKey = 'wood'; s.add(gw);
    const gr = new T.Group(); gr.userData.matKey = 'rubber'; s.add(gr);
    const gc = new T.Group(); gc.userData.matKey = 'crystal'; s.add(gc);
    const gg = new T.Group(); gg.userData.matKey = 'handArmor'; s.add(gg);
    const wood = 0x2a1c0f, woodD = 0x1a1108, woodL = 0x382715,
      brass = 0x3d2c10, brassL = 0x554017, vine = 0x121a0b, vineL = 0x1e2a11,
      cHex = 0x2a1a58, cHexL = 0x3b2578, cCore = 0x4e37a0;
    const add = (geo, col, grp) => {
      const m = new T.Mesh(geo, vmat); m.userData.color = col; grp.add(m); return m;
    };
    // 六棱晶柱：柱身 + 一端锥尖（真水晶的形制，八面体会看成"钻石"）
    function hexCrystal(r1, r2, len, tipLen, col, x, y, z, rx, ry, rz) {
      const g = new T.Group();
      const body = new T.CylinderGeometry(r1, r2, len, 6, 1);
      body.rotateX(Math.PI / 2);                       // +Y → +Z
      body.translate(0, 0, -len / 2);                  // 柱身朝 -Z 长（朝杖头）
      add(body, col, g);
      const tip = new T.ConeGeometry(r1, tipLen, 6);
      tip.rotateX(-Math.PI / 2);                       // 锥尖朝 -Z
      tip.translate(0, 0, -len - tipLen / 2);
      add(tip, col, g);
      g.position.set(x, y, z); g.rotation.set(rx || 0, ry || 0, rz || 0);
      gc.add(g);
      return g;
    }

    // ---------- 杖身：一根天然弯曲的实木杖 ----------
    const shaft = [
      [0.000, 0.000, 0.240], [0.007, -0.003, 0.120], [0.011, 0.004, -0.030],
      [0.004, 0.011, -0.240], [-0.008, 0.014, -0.470], [-0.004, 0.019, -0.720],
      [0.006, 0.018, -0.960], [0.000, 0.020, -1.140]
    ];
    add(fingerGeo(shaft, 0.0325, 0.0205, 40, 12), wood, gw);
    // 木节：三处略粗的深色鼓包，破掉"一根光滑圆柱"的假感
    for (const [z, y, r] of [[-0.145, 0.009, 0.0315], [-0.520, 0.015, 0.0262], [-0.860, 0.019, 0.0224]]) {
      const n = add(new T.SphereGeometry(r, 10, 7), woodD, gw);
      n.position.set(0, y, z); n.scale.set(1, 0.55, 1.5);
    }
    // 杖尾：铜箍 + 配重球（真法杖的尾端都要有配重才配平）
    const capGeo = new T.CylinderGeometry(0.0335, 0.0305, 0.030, 10);
    capGeo.rotateX(Math.PI / 2); capGeo.translate(0, 0, 0.238);
    add(capGeo, brass, gm);
    add(ballGeo(0.030, 0, 0, 0.264, 12), brassL, gm);

    // ---------- 握把：铜箍两道 + 皮革缠带 ----------
    for (const z of [0.058, -0.036]) {
      const r = new T.Mesh(new T.TorusGeometry(0.0318, 0.0052, 6, 16), vmat);
      r.position.set(0, 0.003, z); r.userData.color = brass; gm.add(r);
    }
    add(helixGeo(-0.020, -0.100, 0.0332, 1.6, 0.0048, 40, 0.0330), woodD, gr);

    // ---------- 螺旋藤：从握把前缠到晶座，铜箍固定 ----------
    const vineMesh = new T.Mesh(helixGeo(-0.115, -1.010, 0.0312, 3.1, 0.0074, 72, 0.0256), vmat);
    vineMesh.userData.color = vine; vineMesh.position.set(0, 0.008, 0);
    gr.add(vineMesh);
    // 符文钉：沿藤每 1/5 圈镶一颗铜钉
    for (let i = 0; i < 5; i++) {
      const t = 0.12 + i * 0.19, a = t * 3.1 * Math.PI * 2, z = -0.115 - 0.895 * t;
      const rr = 0.0312 + (0.0256 - 0.0312) * t + 0.0062;
      const n = cbox(0.013, 0.013, 0.017, 0.0025, brassL,
        Math.cos(a) * rr, Math.sin(a) * rr + 0.008, z);
      n.rotation.z = a;
      gm.add(n);
    }

    // ---------- 晶座：乌木托 + 三根铜托爪 ----------
    const cupGeo = new T.CylinderGeometry(0.052, 0.034, 0.090, 8);
    cupGeo.rotateX(Math.PI / 2); cupGeo.translate(0, 0.020, -1.062);
    add(cupGeo, woodD, gw);
    for (let i = 0; i < 3; i++) {
      const a = i / 3 * Math.PI * 2 + 0.4;
      const p0 = [Math.cos(a) * 0.048, Math.sin(a) * 0.048 + 0.020, -1.080];
      const p1 = [Math.cos(a) * 0.058, Math.sin(a) * 0.058 + 0.020, -1.120];
      const p2 = [Math.cos(a) * 0.045, Math.sin(a) * 0.045 + 0.020, -1.156];
      add(fingerGeo([p0, p1, p2], 0.0092, 0.0052, 12, 7), brass, gm);
    }

    // ---------- 主晶：六棱柱 + 锥尖（下端嵌进晶座，上端收尖）----------
    const main = hexCrystal(0.047, 0.036, 0.190, 0.100, cHex, 0, 0.020, -1.100);
    gm.add(main);
    // 主晶棱线：三条竖棱上的亮条（真水晶的棱面反光）
    for (let i = 0; i < 3; i++) {
      const a = i / 3 * Math.PI * 2 + 0.55;
      const rib = cbox(0.0072, 0.0072, 0.170, 0.0018, cHexL,
        Math.cos(a) * 0.0520, Math.sin(a) * 0.0520 + 0.020, -1.190);
      rib.rotation.z = a;
      gm.add(rib);
    }
    // 内核亮晶：略小的亮色柱，从主晶的棱缝里透出来（不透明也能读成"内里有光"）
    const core = add(new T.CylinderGeometry(0.026, 0.020, 0.150, 6, 1), cCore, gc);
    core.geometry.rotateX(Math.PI / 2); core.position.set(0, 0.020, -1.160);

    // ---------- 卫星晶：两支，斜插在晶座两侧 ----------
    hexCrystal(0.019, 0.014, 0.072, 0.044, cHexL, 0.060, 0.066, -1.108, 0.30, 0, -0.34);
    hexCrystal(0.016, 0.012, 0.062, 0.038, cHexL, -0.056, -0.018, -1.112, -0.26, 0, 0.38);

    // ---------- 握持的手（T29/T30）：法杖是双手武器，两手都在杖身上 ----------
    // 前手（主手）握铜箍之间的皮革缠带；后手往前一掌，前臂从侧方来（腕子单独转）
    buildHand(gg, { pos: [0, 0.003, 0.012], r: 0.0335, scale: 0.92, wrist: [0.12, 0.30, 0] });   // 后手＝右手
    buildHand(gg, { pos: [-0.001, 0.012, -0.340], r: 0.0290, scale: 0.92, wrist: [0, -0.28, 0], left: true });   // 前手＝左手

    muzzle.set(0, 0.02, -1.30);
    // T23：蓄力时顶端聚拢的能量球。不能放进 s —— collapseInto 会把它永久烘焙。
    if (root) {
      const mat = new T.MeshBasicMaterial({ color: 0xb99bff, transparent: true, opacity: 0,
        blending: T.AdditiveBlending, depthWrite: false, toneMapped: false });
      mat.userData.own = true;
      const orb = new T.Mesh(sharedGeo(STAFF_GEO, 'orb', () => new T.SphereGeometry(0.13, 12, 10)), mat);
      orb.position.set(0, 0.02, -1.16); orb.visible = false;
      root.add(orb);
      root.userData.staff = { orb };
    }
  }

  // 虚空匕首（T29 写实版）：双刃短刃（中脊 + 渐尖）+ 小十字护手 + 缠绳握柄 + 尾球。
  // 刃色保留虚空紫（设定色），但形制按真实匕首做，不再是两个方块。
  function buildDagger(s, muzzle) {
    const gm = new T.Group(); gm.userData.matKey = 'metal'; s.add(gm);
    const gr = new T.Group(); gr.userData.matKey = 'rubber'; s.add(gr);
    const gg = new T.Group(); gg.userData.matKey = 'handArmor'; s.add(gg);
    const edge = 0x4a3790, edgeL = 0x6a55b4, ridge = 0x2d2059,
      guard = 0x1e192a, guardL = 0x2f2743, grip = 0x141020, gripD = 0x0b0813;
    const tube = (a2, b2, r1, r2, seg, col, grp) => {
      const m = new T.Mesh(segGeo(a2, b2, r1, r2, seg || 10), vmat);
      m.userData.color = col; (grp || gm).add(m); return m;
    };
    const ball = (r, x, y, z, col, grp) => {
      const m = new T.Mesh(ballGeo(r, x, y, z, 12), vmat);
      m.userData.color = col; (grp || gm).add(m); return m;
    };

    // ---------- 刃身：直刃 → 收窄 → 尖（一条轮廓，近菱形截面）----------
    gm.add(slab([
      [0.010, 0.0135], [-0.250, 0.0135], [-0.292, 0.0124], [-0.334, 0.0096],
      [-0.374, 0.0055], [-0.402, 0.000],
      [-0.374, -0.0055], [-0.334, -0.0096], [-0.292, -0.0124], [-0.250, -0.0135], [0.010, -0.0135]
    ], 0.003, edge, 0.0055));
    // 菱形截面自带中脊明暗，不再贴亮片（贴片会浮在斜面上、到刃尖分叉）。
    // 刃根：护手前一小段加厚，真匕首在这里最厚
    gm.add(slab([[0.008, 0.0105], [-0.046, 0.0105], [-0.046, -0.0105], [0.008, -0.0105]], 0.005, ridge, 0.0032));

    // ---------- 护手：短横杆 + 中垫块 ----------
    tube([0, 0, -0.040], [-0.062, 0, -0.040], 0.0115, 0.0075, 9, guard);
    tube([0, 0, -0.040], [0.062, 0, -0.040], 0.0115, 0.0075, 9, guard);
    ball(0.0098, -0.064, 0, -0.040, guardL);
    ball(0.0098, 0.064, 0, -0.040, guardL);
    gm.add(cbox(0.026, 0.030, 0.024, 0.005, guard, 0, 0, -0.038));

    // ---------- 握柄：缠绳（四道）+ 尾球 ----------
    tube([0, 0, 0.002], [0, 0, 0.118], 0.0148, 0.0134, 10, grip, gr);
    helix(0.008, 0.114, 0.0154, 5.4, 0.0042, gripD, gr, 48);
    ball(0.0205, 0, 0, 0.130, guard, gm);
    ball(0.0098, 0, 0, 0.145, edgeL, gm);
    // 握持的手（T29/T30）：匕首是**单手武器** —— 主手反握，另一只手空着护在身前
    buildHand(gg, { pos: [0, 0, 0.058], r: 0.0180, scale: 0.88 });   // 持刀手＝右手
    // 空手：单手武器另一只手必须入画，否则还是"飘着一把刀"。
    // 原来是 curl 0.36 + 拇指竖起，渲染出来是一个"飘着的石头/点赞手"；
    // 改成握拳、压到画面下方，前臂从底边伸入 —— 这才是真 FPS 里副手的常见姿态。
    buildHand(gg, {
      pos: [-0.520, -0.150, 0.015], rot: [0.10, -0.52, 0.16],
      r: 0.020, scale: 0.90, wrist: [0.16, -0.26, 0], left: true      // 副手＝左手
    });
    muzzle.set(0, 0, -0.42);
  }

  // 链锯剑（T29 写实版）：橘红机罩侧廓挤出（真链锯的圆润机身）+ 散热鳍 + 启动器圆盘 +
  // 弯管顶提手 + 镂空 D 形后握把（侧廓带孔）+ 扳机 + 排气管 + 导板（长扁钢 + 圆鼻导轮）+
  // 沿导板周圈的链齿。
  function buildChainsaw(s, muzzle) {
    const gm = new T.Group(); gm.userData.matKey = 'metal'; s.add(gm);
    const gb = new T.Group(); gb.userData.matKey = 'rubber'; s.add(gb);
    const gg = new T.Group(); gg.userData.matKey = 'handArmor'; s.add(gg);
    const body = 0x271007, bodyD = 0x170803, bodyL = 0x3a1a0a,
      steel = 0x2a323c, steelL = 0x3b4653, rubber = 0x121418, tooth = 0x49515b;
    const add = (geo, col, grp) => { const m = new T.Mesh(geo, vmat); m.userData.color = col; grp.add(m); return m; };

    // ---------- 机罩：侧廓挤出，前窄后高 ----------
    gb.add(slab([
      [0.030, 0.056], [-0.140, 0.080], [-0.250, 0.070], [-0.300, 0.032],
      [-0.300, -0.038], [-0.232, -0.080], [-0.060, -0.086], [0.030, -0.060]
    ], 0.112, body, 0.011));
    // 散热鳍：机罩两侧各三道横向薄鳍
    for (const sx of [-1, 1]) {
      for (let i = 0; i < 3; i++) {
        gm.add(cbox(0.010, 0.014, 0.155, 0.002, bodyD, sx * 0.0685, -0.022 + i * 0.027, -0.150));
      }
      // 机罩分件线：一道浅槽，破掉大片橘红
      gm.add(cbox(0.007, 0.007, 0.235, 0.0015, bodyD, sx * 0.0685, 0.032, -0.130));
      // 侧面铭牌：一小块亮橘色，真机罩上都有
      gm.add(cbox(0.006, 0.018, 0.050, 0.0015, bodyL, sx * 0.0682, 0.008, -0.230));
    }
    // 启动器圆盘（左侧）+ 中钮
    const recoil = cyl(0.046, 0.046, 0.014, bodyD, 0, 0, 0, 14);
    recoil.rotation.z = Math.PI / 2; recoil.position.set(-0.0690, 0.006, 0.010);
    gm.add(recoil);
    const rc = cyl(0.013, 0.013, 0.026, steelL, 0, 0, 0, 10);
    rc.rotation.z = Math.PI / 2; rc.position.set(-0.078, 0.006, 0.010);
    gm.add(rc);
    // 油箱盖（右侧）
    const cap = cyl(0.020, 0.020, 0.012, steelL, 0, 0, 0, 10);
    cap.rotation.z = Math.PI / 2; cap.position.set(0.0690, 0.030, 0.000);
    gm.add(cap);

    // ---------- 顶提手：一根弯管（真链锯的护手兼提手）----------
    add(fingerGeo([
      [0, 0.066, 0.026], [0, 0.140, 0.006], [0, 0.156, -0.090],
      [0, 0.128, -0.170], [0, 0.070, -0.196]
    ], 0.0122, 0.0122, 22, 8), rubber, gb);

    // ---------- 后握把：D 形镂空（侧廓 + 内孔），真握把中间是空的 ----------
    gb.add(slab([
      [0.020, 0.002], [0.082, -0.014], [0.112, -0.074], [0.100, -0.150],
      [0.052, -0.182], [0.014, -0.174], [-0.006, -0.120], [0.000, -0.044]
    ], 0.046, rubber, 0.006, null, [[
      [0.046, -0.046], [0.080, -0.064], [0.088, -0.112], [0.068, -0.150],
      [0.034, -0.152], [0.020, -0.112], [0.022, -0.062]
    ]]));
    // 扳机（护圈孔内）+ 扳机轴
    gm.add(cbox(0.010, 0.040, 0.014, 0.002, steel, 0, -0.092, 0.050, 0.18, 0, 0));
    gm.add(cbox(0.014, 0.012, 0.030, 0.003, steelL, 0, -0.116, 0.058));

    // ---------- 排气管：机身左侧一根短筒 + 出口法兰 ----------
    const ex = cylZ(0.017, 0.017, 0.070, steel, -0.062, 0.052, -0.180, 8);
    gm.add(ex);
    gm.add(cbox(0.026, 0.026, 0.010, 0.003, steelL, -0.062, 0.052, -0.216));

    // ---------- 导板：长扁钢 + 前端圆鼻 ----------
    gm.add(slab([
      [-0.288, 0.038], [-0.856, 0.038], [-0.898, 0.030], [-0.924, 0.015], [-0.930, 0.000],
      [-0.924, -0.015], [-0.898, -0.030], [-0.856, -0.038], [-0.288, -0.038]
    ], 0.006, steel, 0.0042));
    // 导板中槽：两面各一条暗槽（真导板中间有链条油槽）
    for (const sx of [-1, 1]) {
      gm.add(cbox(0.0030, 0.009, 0.540, 0.001, 0x14181d, sx * 0.0088, 0, -0.575));
    }
    // 导板根部夹紧块（真链锯在导板与机罩之间有一块厚夹板）
    gm.add(cbox(0.030, 0.088, 0.070, 0.008, steelL, 0, 0.000, -0.306));
    // 圆鼻导轮
    const nose = cylZ(0.029, 0.029, 0.013, steelL, 0, 0, -0.902, 12);
    gm.add(nose);
    // 导板固定螺栓
    for (const z of [-0.320, -0.352]) {
      const bl = cyl(0.011, 0.011, 0.022, steelL, 0, 0, 0, 8);
      bl.rotation.z = Math.PI / 2; bl.position.set(0, 0, z);
      gm.add(bl);
    }

    // ---------- 链齿：沿导板上下缘交错，绕过鼻端 ----------
    for (let i = 0; i < 14; i++) {
      const z = -0.300 - i * 0.0395;
      gm.add(box(0.026, 0.014, 0.026, tooth, 0, 0.050, z));
      gm.add(box(0.026, 0.014, 0.026, tooth, 0, -0.050, z - 0.0198));
      // 齿根导链节：比齿略窄略暗，链齿才有"一节一节"的层次
      gm.add(box(0.018, 0.010, 0.014, 0x2c323a, 0, 0.041, z + 0.008));
      gm.add(box(0.018, 0.010, 0.014, 0x2c323a, 0, -0.041, z - 0.0118));
    }
    // 鼻端三颗：沿圆弧绕过去
    for (const [ay, az, rot] of [[0.034, -0.920, 0.9], [0.000, -0.940, Math.PI / 2], [-0.034, -0.920, 2.2]]) {
      const t = box(0.026, 0.014, 0.026, tooth, 0, ay, az);
      t.rotation.x = rot; gm.add(t);
    }

    // 握持的手（T29/T30）：链锯是**双手武器** —— 右手握后握把竖梁（握持轴由 Z 转成 Y），
    // 左手压在顶提手上（真链锯的前手就抓这根护手管，拇指扣在上方）
    buildHand(gg, { pos: [0, -0.082, 0.100], rot: [Math.PI / 2, 0, 0], r: 0.023, scale: 0.92 });   // 后握把＝右手
    buildHand(gg, { pos: [0, 0.152, -0.058], r: 0.0155, scale: 0.90, wrist: [-0.26, -0.42, 0], left: true });   // 顶提手＝左手
    muzzle.set(0, 0, -0.95);
  }

  // 长剑（T29 写实版）：刃身一次侧廓挤出（直刃 → 收窄 → 渐尖，近菱形截面）、
  // 研磨斜面亮边、双面血槽、收腰十字护手 + 皮革缠柄 + 轮形配重。
  function buildLongsword(s, muzzle, root) {
    // ===== 晶核长剑 glb 版（概念图 03；Blender 硬表面建模 tools/blender/build_longsword.py）=====
    // glb 挂在 root 不挂 s：s 会被 collapseInto 烘成顶点色单网格，金属/晶体高低光全丢。
    // ?longswordglb=0 强制走程序化版（A/B 对比与应急回退）
    const useLongswordGLB = longswordGLB.ready && longswordGLB.scene && root && !/[?&]longswordglb=0/.test(location.search);
    if (useLongswordGLB) {
      const inst = longswordGLB.scene.clone(true);
      inst.rotation.x = -Math.PI / 2;                 // Blender +Z（剑尖）→ three -Z
      inst.position.set(0, 0, 0);                     // 握柄 -0.006..-0.252 / 晶核 +0.056 / 刃尖 +1.050 已与程序化对齐
      inst.scale.setScalar(1);
      inst.name = 'longswordGLB';
      root.add(inst);
      root.userData.longswordGLB = inst;
      // 手仍走程序化握姿（T46 烘焙），单独一组参与烘焙
      const gg = new T.Group(); gg.userData.matKey = 'handArmor'; s.add(gg);
      buildHand(gg, { pos: [0, 0, 0.048], r: 0.0215, scale: 0.92 });   // 护手侧＝右手
      buildHand(gg, { pos: [0, 0, 0.196], r: 0.0215, scale: 0.92, wrist: [0, -0.55, 0], left: true });   // 柄尾＝左手
      muzzle.set(0, 0, -1.06);
      return;
    }

    const gm = new T.Group(); gm.userData.matKey = 'metal'; s.add(gm);
    const gr = new T.Group(); gr.userData.matKey = 'rubber'; s.add(gr);
    const gg = new T.Group(); gg.userData.matKey = 'handArmor'; s.add(gg);
    const blade = 0x2f3945, bladeL = 0x4b5867, bladeD = 0x191f26,
      guard = 0x20242a, guardL = 0x313841, leather = 0x3a2717, leatherD = 0x24170b;
    const tube = (a2, b2, r1, r2, seg, col, grp) => {
      const m = new T.Mesh(segGeo(a2, b2, r1, r2, seg || 10), vmat);
      m.userData.color = col; (grp || gm).add(m); return m;
    };
    const ball = (r, x, y, z, col, grp) => {
      const m = new T.Mesh(ballGeo(r, x, y, z, 12), vmat);
      m.userData.color = col; (grp || gm).add(m); return m;
    };

    // ---------- 刃身：直刃 → 收窄段 → 渐尖（一条轮廓到底，没有拼接缝）----------
    // bevel 是「向外扩」不是向内收：总厚 = width + 2*bevel，总宽 = profile + 2*bevel。
    // 所以菱形截面 = 很薄的挤出 + 很大的倒角（0.004 + 0.0065 → 17mm 厚，半宽 8.5mm）。
    gm.add(slab([
      [0.014, 0.024], [-0.840, 0.024], [-0.900, 0.021], [-0.950, 0.015],
      [-0.995, 0.008], [-1.030, 0.002], [-1.042, 0.000],
      [-1.030, -0.002], [-0.995, -0.008], [-0.950, -0.015], [-0.900, -0.021], [-0.840, -0.024], [0.014, -0.024]
    ], 0.004, blade, 0.0065));
    // 菱形截面自带上下两个斜面，光照下就有"上半亮、下半暗"的层次。
    // 亮边/血槽的贴片贴在斜面上会浮起来、到剑尖还会分叉，所以一律不加。
    // 刃根加强段（ricasso）：真剑在护手前这一段最厚，也最暗
    gm.add(slab([[0.012, 0.018], [-0.058, 0.018], [-0.058, -0.018], [0.012, -0.018]], 0.006, bladeD, 0.004));

    // ---------- 十字护手：中段粗、两端收细并带球头 ----------
    tube([0, 0, -0.052], [-0.118, 0, -0.052], 0.0175, 0.0105, 10, guard);
    tube([0, 0, -0.052], [0.118, 0, -0.052], 0.0175, 0.0105, 10, guard);
    ball(0.0135, -0.120, 0, -0.052, guardL);
    ball(0.0135, 0.120, 0, -0.052, guardL);
    gm.add(cbox(0.030, 0.044, 0.052, 0.007, guard, 0, 0, -0.048));      // 护手中部垫块（ricasso）
    gm.add(cbox(0.016, 0.014, 0.026, 0.003, bladeL, 0, 0.026, -0.048)); // 护手上缘装饰

    // ---------- 剑柄：皮革柄身 + 连续斜向缠带 ----------
    // T30：双手剑的柄要容得下两只手 —— 原来 0.18 长只够一只手（那是手半剑），
    // 拉长到 0.246，两只手各占一掌宽还留指缝。
    tube([0, 0, 0.006], [0, 0, 0.252], 0.0186, 0.0160, 12, leather, gr);
    helix(0.012, 0.248, 0.0194, 9.6, 0.0052, leatherD, gr, 72);       // 连续斜向缠带

    // ---------- 轮形配重：圆盘 + 外缘凸环 + 中钮 ----------
    const pom = cylZ(0.039, 0.039, 0.022, guard, 0, 0, 0.268, 14);
    gm.add(pom);
    const ring = new T.Mesh(new T.TorusGeometry(0.039, 0.0052, 6, 18), vmat);
    ring.position.set(0, 0, 0.268);                                   // 法线沿 Z：轮形配重的正面朝后
    ring.userData.color = guardL; gm.add(ring);
    ball(0.013, 0, 0, 0.281, bladeL);

    // 握持的手（T30）：双手剑，两只手一前一后握柄，前手贴护手
    buildHand(gg, { pos: [0, 0, 0.048], r: 0.0215, scale: 0.92 });   // 护手侧＝右手
    buildHand(gg, { pos: [0, 0, 0.196], r: 0.0215, scale: 0.92, wrist: [0, -0.55, 0], left: true });   // 柄尾＝左手
    muzzle.set(0, 0, -1.06);
  }

  // T23：可动件的几何按武器缓存复用（和枪口火光一个道理）。
  // 若每次切武器都 new，切 60 次会有 1 个几何残留；缓存后计数恒定。
  const BOW_GEO = {};
  const STAFF_GEO = {};
  function sharedGeo(store, key, make) {
    if (!store[key]) { store[key] = make(); store[key].userData.shared = true; }
    return store[key];
  }

  // T29：短弓的可动件材质与几何一律共享（切武器不重建，零泄漏）。
  // 木纹/手套贴图各建一次，repeat 调细一点，弓臂上才看得见木纹走向。
  const BOW_MATS = (() => {
    const woodTex = makeWoodTex(), gloveTex = makeGloveTex();
    woodTex.repeat.set(1.6, 2.4);
    return {
      arm: new T.MeshStandardMaterial({ color: 0x3b2718, roughness: 0.66, metalness: 0.04, map: woodTex }),
      tip: new T.MeshStandardMaterial({ color: 0x4a3a20, roughness: 0.44, metalness: 0.06 }),
      string: new T.MeshBasicMaterial({ color: 0x9fd6e6 }),
      arrow: new T.MeshStandardMaterial({ color: 0x4a3820, roughness: 0.70, metalness: 0.03, map: woodTex }),
      hand: new T.MeshStandardMaterial({ color: 0x2f3129, roughness: 0.88, metalness: 0.02,
        map: gloveTex, emissive: 0x0a0c08, emissiveIntensity: 0.6 })
    };
  })();

  // 短弓（T50 重做）：原来弦在弓的远侧、弓臂在 XY 平面里弯，从射手视角看像「反手拿着」；
  // 现在按真实持弓重建 —— 握把在原点，箭沿 -Z 射出，弓臂沿 ±Y 伸出并向 +Z（射手一侧）回弯，
  // 弦在 z=+brace 的竖直平面里：静止时弦是弓梢到弓梢的一条直线，拉弓时弦扣才朝玩家后移。
  // 箭不穿握把：右手弓的箭台开在握把左侧，箭杆贴着箭台从握把外侧穿过，弦扣随拉弓滑到箭台一侧。
  const BOW = { brace: 0.175, limbY: 0.470, restX: -0.038, restY: 0.030, tail: 0.262, half: 0.260 };
  function buildShortbow(s, muzzle, root) {
    const gw = new T.Group(); gw.userData.matKey = 'wood'; s.add(gw);
    const gr = new T.Group(); gr.userData.matKey = 'rubber'; s.add(gr);
    const gg = new T.Group(); gg.userData.matKey = 'handArmor'; s.add(gg);
    const add = (geo, col, grp) => { const m = new T.Mesh(geo, vmat); m.userData.color = col; grp.add(m); return m; };

    // ---------- 弓把：木芯 + 皮革缠绕 + 箭台 ----------
    // 弓把沿弓身方向（Y）加粗一段，直径与弓臂根部一致
    add(segGeo([0, -0.112, 0], [0, 0.112, 0], 0.0312, 0.0312, 12), 0x3b2718, gw);
    {   // 皮革缠绕：helix 绕 Z 建好后转 90°，改成绕 Y
      const w = new T.Mesh(helixGeo(-0.108, 0.108, 0.0320, 7.5, 0.0019, 72), vmat);
      w.rotation.x = Math.PI / 2;
      w.userData.color = 0x241708;
      gr.add(w);
    }
    // 箭台：右手弓的箭台在握把左侧（射手视角），箭杆贴着它从握把外侧穿过
    gw.add(cbox(0.026, 0.010, 0.044, 0.003, 0x4a3a20, BOW.restX + 0.002, BOW.restY - 0.013, 0));
    muzzle.set(BOW.restX, BOW.restY, -0.20);

    // 持弓手（T30）：短弓是**双手武器** —— 左手常驻握弓把（握持轴沿 Y），
    // 右手拉弦（挂在 bow.hand 上，drawPose 让它跟着弦扣走）。以前只有拉弦手，松弦时弓是飘着的。
    buildHand(gg, { pos: [0, -0.060, 0], rot: [Math.PI / 2, 0, 0], r: 0.0330, scale: 0.92, left: true });   // 持弓手＝左手

    if (!root) return;
    const pivot = 0;
    // 弓臂在 YZ 平面内弯（向 +Z，射手一侧）：握把是离射手最远的点，弓梢朝射手回弯；
    // 受压由 limb group 的 rotation.x 表现（弓梢继续向 +Z 弹），与 weaponanim.js 的 tip() 一致。
    const armGeo = sign => fingerGeo([
      [0, 0.006 * sign, 0],
      [0, 0.128 * sign, 0.030],
      [0, 0.268 * sign, 0.076],
      [0, 0.390 * sign, 0.132],
      [0, 0.470 * sign, BOW.brace]
    ], 0.0255, 0.0105, 22, 8);

    function limb(sign) {
      const g = new T.Group(); g.position.set(0, 0, pivot);
      const arm = new T.Mesh(sharedGeo(BOW_GEO, sign > 0 ? 'armU' : 'armL', () => armGeo(sign)), BOW_MATS.arm);
      g.add(arm);
      // 弓梢角片：牛角/硬木贴片，真弓的梢头都要加固
      const tip = new T.Mesh(sharedGeo(BOW_GEO, 'tip', () => new T.BoxGeometry(0.019, 0.030, 0.017)), BOW_MATS.tip);
      tip.position.set(0, sign * 0.466, BOW.brace - 0.004);
      tip.rotation.x = sign * 0.49;                 // 顺着弓臂末端的切线方向（在 YZ 平面里）
      g.add(tip);
      root.add(g); return g;
    }
    const upper = limb(1), lower = limb(-1);

    // 弦：细杆 + scale.y 拉伸，拉弓时两端跟弓梢、中点被拉向玩家
    // T50：弦离镜头很近，8mm 在第一人称下像一根白板条，收细到 5.5mm
    const stringGeo = sharedGeo(BOW_GEO, 'string', () => new T.BoxGeometry(0.0055, 1, 0.0055));
    const sUp = new T.Mesh(stringGeo, BOW_MATS.string), sDn = new T.Mesh(stringGeo, BOW_MATS.string);
    root.add(sUp); root.add(sDn);

    // 箭：圆杆 + 三片羽 + 尾扣（一个合并几何，main.js 只设 position）
    const arrow = new T.Mesh(sharedGeo(BOW_GEO, 'arrow', () => {
      const shaft = new T.CylinderGeometry(0.0048, 0.0048, 0.520, 8);
      shaft.rotateX(Math.PI / 2);
      const parts = [shaft];
      for (let i = 0; i < 3; i++) {
        const f = new T.BoxGeometry(0.0016, 0.026, 0.064);
        f.translate(0, 0.015, 0.214);
        f.rotateZ(i * Math.PI * 2 / 3);
        parts.push(f);
      }
      const nk = new T.BoxGeometry(0.010, 0.010, 0.013);
      nk.translate(0, 0, 0.262);
      parts.push(nk);
      return T.mergeGeometries(parts.map(g => (g.index ? g.toNonIndexed() : g)), false);
    }), BOW_MATS.arrow);
    arrow.visible = false; root.add(arrow);

    // 箭头：扁平四棱锥（真箭镞是扁的，不是圆锥）
    const head = new T.Mesh(sharedGeo(BOW_GEO, 'head', () => {
      const g = new T.ConeGeometry(0.034, 0.115, 4);
      g.scale(1.50, 1, 0.38);
      return g;
    }), BOW_MATS.tip);
    head.rotation.x = -Math.PI / 2; head.visible = false; root.add(head);

    // 拉弦手：握拳（掌体 + 四指卷曲 + 拇指）—— 只在 AK 手臂 GLB 没加载时当替身，
    // 正常情况下 makeWeapon 会把它换成真手（挂在弦扣点上）
    const hand = new T.Mesh(sharedGeo(BOW_GEO, 'hand', () => {
      const parts = [];
      const palm = new T.SphereGeometry(0.062, 10, 8);
      palm.scale(0.94, 1.16, 0.80);
      parts.push(palm);
      for (let i = 0; i < 4; i++) {
        const y = -0.037 + i * 0.0245;
        parts.push(segGeo([0, y, -0.026], [0, y - 0.006, -0.068], 0.0142, 0.0122, 7));
        parts.push(segGeo([0, y - 0.006, -0.068], [0, y - 0.016, -0.086], 0.0122, 0.0104, 7));
      }
      parts.push(segGeo([0.024, 0.030, -0.018], [0.044, 0.005, -0.056], 0.0156, 0.0124, 7));
      return T.mergeGeometries(parts.map(g => (g.index ? g.toNonIndexed() : g)), false);
    }), BOW_MATS.hand);
    hand.visible = false; root.add(hand);

    // T50：brace/limbY/rest/tail/half 一起交给 weaponanim.js，drawPose 不再写死坐标
    root.userData.bow = { upper, lower, sUp, sDn, arrow, head, hand, pivot,
      brace: BOW.brace, limbY: BOW.limbY, rest: { x: BOW.restX, y: BOW.restY }, tail: BOW.tail, half: BOW.half };
  }

  const WEAPON_BUILDERS = {
    rifle: buildRifle, staff: buildStaff, dagger: buildDagger,
    chainsaw: buildChainsaw, longsword: buildLongsword, shortbow: buildShortbow
  };

  // T16B J4：枪口火光半径（米，模型局部空间；挂到相机后整体再乘 0.58）
  // 屏幕占比目标 ≥6% 屏宽 —— 半径 0.22 在 0.6m 处直径约占屏宽 20%，留足余量
  // T19：核心球收小（原来 0.22 在 1.3m 处占屏 1/4，开枪就把视野糊住），
  // 星芒改长改亮，把"爆闪"摊到四周而中间留出目标
  const FLASH_R = { rifle: 0.10, staff: 0.15, shortbow: 0.10, dagger: 0.08, chainsaw: 0.09, longsword: 0.10 };
  // 火光相对枪口再往前推（米）：短弓的球正好卡在弓臂之间会被切掉，必须推到箭尖
  const FLASH_FWD = { rifle: 0.09, staff: 0.12, shortbow: 0.03, dagger: 0.02, chainsaw: 0.04, longsword: 0.03 };

  // 枪口火光的几何按武器缓存复用：切武器时不能再 new，否则 T14 的「切 50 次零泄漏」会破
  const FLASH_GEO = {};
  function flashGeo(id, fr) {
    if (!FLASH_GEO[id]) {
      const core = new T.SphereGeometry(fr, 10, 8);
      const spike = new T.PlaneGeometry(fr * 2.8, fr * 0.18);   // T26：星芒收短，开火不再糊住准星
      core.userData.shared = true; spike.userData.shared = true;
      FLASH_GEO[id] = { core, spike };
    }
    return FLASH_GEO[id];
  }

  // AK 双手：在原模型握持帧取得左右手及权重，不修改步枪实例或共享骨架。
  let handSource;
  const gripCache = new Map();
  const gripStats = {};   // T44：每手求解方式计数 {wrap, ik, fb}
  const gripWeightStats = { modified: 0, removed: 0, mass: 0 };   // T44：指区跨指权重清洗统计
  const vec = (x=0,y=0,z=0) => new T.Vector3(x,y,z);
  function rifleGripSource() {
    if (handSource) return handSource;
    if (!rifleGLB.ready) return null;
    const tmp = new T.Group();
    if (!mountRifleGLB(tmp,vec())) return null;
    tmp.updateMatrixWorld(true);
    const arm = tmp.getObjectByName('Object_11');
    if (!arm?.isSkinnedMesh || arm.material.name !== 'arms') return null;
    const bones = arm.skeleton.bones, g = arm.geometry, a = g.attributes;
    const joints = bones.map(b=>b.getWorldPosition(vec()));
    const points = [];
    for (let i=0; i<a.position.count; i++) {
      const p = arm.getVertexPosition(i,vec()).applyMatrix4(arm.matrixWorld);
      const weights = [];
      for (let k=0; k<4; k++) {
        const w = a.skinWeight.getComponent(i,k);
        if (w) weights.push([a.skinIndex.getComponent(i,k),w]);
      }
      points.push({p,weights,uv:[a.uv.getX(i),a.uv.getY(i)]});
    }
    const names = bones.map(b=>b.name);
    // T44：指区权重清洗（改绑骨）——原 AK 手绑定的指缝网带权重是跨指的（相邻指各占一半），
    // 握拳 / 各指独立卷曲时相邻指被粘成一坨。这里按「主导骨归属的手指」把跨指权重清零，
    // 只保留本指骨链（掌骨 + 3 节）与手骨，再归一化；手臂/手掌区不动。
    {
      const num = names.map(n => { const m = /^Bone_[LR]\.?(\d{3})_/.exec(n || ''); return m ? +m[1] : -1; });
      const own = num.map(k => k < 4 ? -1 : k <= 19 ? ((k - 4) >> 2) : k <= 22 ? 4 : -1);
      const st = gripWeightStats; st.total = points.length; st.named = num.filter(k => k >= 0).length;
      st.sample = names.filter(n => /^Bone_[LR]/.test(n || '')).slice(0, 2);
      for (const pt of points) {
        const w = pt.weights; if (!w || w.length < 2) continue;
        let dom = w[0]; for (const x of w) if (x[1] > dom[1]) dom = x;
        const f = own[dom[0]]; if (f < 0) continue;
        let sum = 0; const keep = [];
        for (const x of w) {
          const ok = own[x[0]] === f || (names[x[0]] || '').startsWith('Hand_');
          if (ok) { keep.push(x); sum += x[1]; }
          else if (num[x[0]] >= 0) { if (num[x[0]] % 4 === 0) st.toMeta = (st.toMeta||0)+1; else st.toPhal = (st.toPhal||0)+1; }
        }
        if (sum < 0.3 || keep.length === w.length) continue;
        st.modified++; st.removed += w.length - keep.length; st.mass += 1 - sum;
        pt.weights = keep.map(([b, ww]) => [b, ww / sum]);
      }
    }
    return handSource = {points,joints,names,index:g.index,material:arm.material};
  }
  // 每只手：握点、绕柄角、握柄半径、肘外展。Y 是弓/链锯后把的轴，其他沿 -Z。
  const grips = {
    // T52：其余 4 把武器 8 只手按「前臂—手轴夹角(腕弯)」重解 —— yaw 全周 × 肘极点方位网格搜索，
    // 约束肘不高于胸口/不贴脸/在本侧；每只手第 6/7 项显式写 [drop, back]。
    // 腕弯 改前→改后：匕首 L 31.8→4.4 / R 114.4→31.1；长剑 L 139.4→21.8 / R 98.8→49.3；
    // 法杖 L 64.4→48.0 / R 123.0→28.9；链锯 L 51.1→34.2 / R 76.4→2.3。
    dagger: [ [[0,0,.066],-1.6,.019,-.54,null,1,4.47], [[-.52,-.104,-.125],-1.3,0,-.52,'guard',1,10.6] ],
    longsword: [ [[0,0,.064],.1,.022,.45,null,1,4.12], [[0,0,.182],-1.5,.021,5.53,null,1,6.26] ],
    staff: [ [[.005,.014,.026],.4,.034,-5.09,null,1,24.57], [[-.004,.016,-.245],-1.3,.027,2.96,null,1,3.27] ],
    chainsaw: [ [[0,-.091,.097],0,.024,.59,'vertical',1,-.65], [[0,.151,-.078],-1.7,.015,3.97,null,1,4.44] ],
    // T50：左手握把锚点跟着握把回到原点；右手整只手挂在 bow.hand（弦扣点）上，所以锚点是 (0,0,0)。
    // 第 6/7 项（可选）是肘极点参数：[沉肘量, 后摆量]，默认 [1, .16]；拉弦手要「抬肘」所以沉肘量给小。
    // T51：持弓左手 yaw -1.69 → -0.90（手轴从「朝右几乎横折」转回「顺着前臂朝前」），
    // 锚点沿握把下移到 -0.078（避开箭台），肘极点沉肘量 1 → 0.15（前臂不再顶着手腕）。
    // 腕弯：改前 67.5° → 改后 满拉 24.9° / 待机 19.5°（右手拉弦手 ~22°）。
    shortbow: [ [[0,0,0],.94,.008,.94,'string',.35,.30], [[0,-.078,0],-.90,.033,.69,'vertical',.15,.16] ]
  };
// ===== T43：握姿重做 —— 逐指接触求解（3 节链贴柄）+ 拇指对握 CCD =====
  // hand-local 的 (X,Z) 平面：X = -sign*x（掌心法向方向），Z = z。
  // 握柄轴过 C=(.047+r, cz)，半径 r。节方向 d(a)=(sin a,-cos a)：a=0 → -Z（伸直朝指尖），
  // a=π/2 → +X（向掌心侧卷）。φ 是绕柄轴的极角：≈133° 指根；180° 掌心侧下；270° 正下；360° 远侧。
  const GRIP_PAD = .009;
  const GRIP_POSE = {
    // wrap：4 根手指「贴到最远可达」的比例（1=贴满，略小=松握留缝）
    // thumb：[绕轴角°, 目标 y]；fist：空手副手用虚握小圆柱（半径）做握拳
    dagger: {
      R: { wrap: [1, 1, 1, 1], thumb: [74, .046] },
      L: { fist: .022, thumb: [80, .040] }
    },
    longsword: {
      R: { wrap: [.9, 1, 1, 1], thumb: [70, .050] },
      L: { wrap: [1, 1, 1, 1], thumb: [70, .048] }
    },
    staff: {
      R: { wrap: [.95, 1, 1, 1], thumb: [66, .050] },
      L: { wrap: [.9, .95, 1, 1], thumb: [230, .050] }
    },
    chainsaw: {
      R: { wrap: [1, 1, 1, 1], thumb: [74, .046] },
      L: { wrap: [1, 1, 1, 1], thumb: [74, .046] }
    },
    shortbow: {
      R: { wrap: [1, 1, 1, 1], thumb: [74, .044] },
      L: { wrap: [.95, 1, 1, 1], thumb: [66, .050] }
    }
  };
  function gripSolveFinger(B, L, C, r, rho, phiDeg, drift, ds) {
    const phi = phiDeg * Math.PI / 180;
    const TX = C.x + rho * Math.cos(phi), TZ = C.z + rho * Math.sin(phi);
    const l2 = L[1] * ds, l3 = L[2] * ds;
    let best = null;
    for (let a1 = -0.45; a1 <= 2.05; a1 += 0.025) {
      const P1x = B.x + L[0] * ds * Math.sin(a1), P1z = B.z - L[0] * ds * Math.cos(a1);
      const dx = TX - P1x, dz = TZ - P1z, d = Math.hypot(dx, dz);
      if (d > (l2 + l3) * 1.002 || d < Math.abs(l2 - l3) * 0.998 || d < 1e-6) continue;
      const psi = Math.atan2(dx, -dz);
      const ca = (l2 * l2 + d * d - l3 * l3) / (2 * l2 * d);
      if (ca > 1 || ca < -1) continue;
      const al = Math.acos(ca);
      for (const s of [1, -1]) {
        const a2 = psi + s * al;
        const P2x = P1x + l2 * Math.sin(a2), P2z = P1z - l2 * Math.cos(a2);
        const a3 = Math.atan2(TX - P2x, -(TZ - P2z));
        if (a2 < a1 - 0.10 || a3 < a2 - 0.10) continue;
        const pen = (px, pz) => Math.hypot(px - C.x, pz - C.z) - r;
        let penv = Math.min(pen(P1x, P1z), pen(P2x, P2z), pen(TX, TZ));
        const segs = [[B.x, B.z, P1x, P1z], [P1x, P1z, P2x, P2z], [P2x, P2z, TX, TZ]];
        for (const [ax, az, bx, bz] of segs) for (const t of [0.25, 0.5, 0.75]) {
          penv = Math.min(penv, pen(ax + (bx - ax) * t, az + (bz - az) * t));
        }
        if (penv < -0.004) continue;
        const cost = Math.pow((a2 - a1) - (a3 - a2), 2) + 0.05 * Math.pow(a1 - 0.55, 2) + 8 * Math.pow(Math.max(0, penv), 2);
        if (!best || cost < best.cost) best = { cost, a: [a1, a2, a3] };
      }
    }
    return best;
  }
  function gripFingerAngles(B, L, C, r, drift, wrap) {
    const ds = 1 / Math.sqrt(1 + drift * drift), rho = r + GRIP_PAD;
    const base = Math.atan2(B.z - C.z, B.x - C.x) * 180 / Math.PI;
    let reach = base + 12;
    for (let phi = 420; phi >= base + 12; phi -= 2.5) {
      if (gripSolveFinger(B, L, C, r, rho, phi, drift, ds)) { reach = phi; break; }
    }
    const t0 = base + 14 + Math.max(0, reach - base - 14) * T.MathUtils.clamp(wrap, 0, 1);
    for (let phi = t0; phi >= base + 8; phi -= 2.5) {
      const s = gripSolveFinger(B, L, C, r, rho, phi, drift, ds);
      if (s) return s.a;
    }
    return null;
  }
  // T44：缠绕求解（绑骨级）——整条指链贴圆：P1 = 圆(B,l1) ∩ 圆(C,rho) 的缠绕侧交点，
  // 之后 P2 / P3 沿圆按弦长前进 Δ=2asin(l/2rho)。三节指骨都落在 r+PAD 的圆柱面上，
  // 不再出现「只有指尖贴柄、中间两节悬空成直弦」的僵手。
  function gripWrapAngles(B, L, C, r, drift, wrap) {
    const rho = r + GRIP_PAD, ds = 1 / Math.sqrt(1 + drift * drift);
    const l1 = L[0] * ds, l2 = L[1] * ds, l3 = L[2] * ds;
    if (l2 >= 2 * rho - 1e-4 || l3 >= 2 * rho - 1e-4) return null;
    const dx = B.x - C.x, dz = B.z - C.z, d0 = Math.hypot(dx, dz);
    if (d0 < rho * 0.25) return null;
    let ca = (d0 * d0 + rho * rho - l1 * l1) / (2 * d0 * rho);
    if (ca > 1) return null;
    if (ca < -1) ca = -1;
    const base = Math.atan2(dz, dx), al = Math.acos(ca);
    const p1 = base + al;                                  // 缠绕侧交点（φ 递增 = 绕向远侧）
    const d2 = 2 * Math.asin(l2 / (2 * rho)), d3 = 2 * Math.asin(l3 / (2 * rho));
    const pt = ph => ({ x: C.x + rho * Math.cos(ph), z: C.z + rho * Math.sin(ph) });
    const P1 = pt(p1), P2 = pt(p1 + d2), P3 = pt(p1 + d2 + d3);
    const ang = (p, q) => Math.atan2(q.x - p.x, -(q.z - p.z));
    const open = (1 - T.MathUtils.clamp(wrap == null ? 1 : wrap, 0, 1)) * 0.30;   // 松握：整体向展开回退
    const raw = [ang(B, P1), ang(P1, P2), ang(P2, P3)];
    // T46：atan2 值域 (−π, π]，「绕到超过 180°」时后一节的角度会翻到负值（例如 3.5 → −2.78），
    // 原来直接 max(a[k], a[k−1]+0.02) 会把它压成「几乎伸直」——指尖那节没绕到柄上、悬空。
    // 逐节取「离前一节最近的等价角」（|Δ|≤π）：邻节真实弯角不会超过 180°，翻负就补回 2π；小负超伸（−0.03 之类）保持原样交给下面的 clamp。
    for (let k = 1; k < 3; k++) {
      let d = raw[k] - raw[k - 1];
      while (d < -Math.PI) d += 2 * Math.PI;
      while (d > Math.PI) d -= 2 * Math.PI;
      raw[k] = raw[k - 1] + d;
    }
    const a = raw.map(v => v - open);
    a[0] = Math.max(a[0], -0.25);
    a[1] = Math.max(a[1], a[0] + 0.02); a[2] = Math.max(a[2], a[1] + 0.02);
    return a;
  }
  function gripThumbDirs(p0, orig, L, target) {
    // CCD：3 节依次朝目标点转方向（只转方向，不改骨长）
    const D = orig.map(v => v.clone());
    const end = vec(), jp = vec(), v1 = vec(), v2 = vec(), q = new T.Quaternion();
    for (let it = 0; it < 24; it++) {
      for (let i = 2; i >= 0; i--) {
        jp.copy(p0); end.copy(p0);
        for (let k = 0; k < i; k++) jp.addScaledVector(D[k], L[k]);
        for (let k = 0; k < 3; k++) end.addScaledVector(D[k], L[k]);
        v1.copy(end).sub(jp); v2.copy(target).sub(jp);
        if (v1.lengthSq() < 1e-10 || v2.lengthSq() < 1e-10) continue;
        q.setFromUnitVectors(v1.normalize(), v2.normalize());
        for (let k = i; k < 3; k++) D[k].applyQuaternion(q);
      }
    }
    return D;
  }
  function gripGeometry(id,left,src) {
    const key = id+(left?'L':'R');
    if (gripCache.has(key)) return gripCache.get(key);
    const [,yaw,radius,,mode] = grips[id][+left], side = left?'L':'R', sign=left?-1:1;
    const pose = (GRIP_POSE[id]||{})[side] || {};
    const fist = pose.fist || 0;
    const joint = prefix => src.joints[src.names.findIndex(n=>n.startsWith(prefix))];
    const wrist = joint('Hand_'+side+'_'), elbow = joint('Forearm_'+side+'_'), shoulder = joint('UpArm_'+side+'_');
    const finger = n => 'Bone_'+side+String(n).padStart(3,'0')+'_';
    const y = joint(finger(5)).clone().sub(joint(finger(17))).normalize();
    const x = vec().crossVectors(y,wrist.clone().sub(joint(finger(9)))).normalize();
    const z = vec().crossVectors(x,y);
    const frame = new T.Matrix4().makeBasis(x,y,z).setPosition(wrist).invert();
    const local = p => p.clone().applyMatrix4(frame);
    const sword = id === "longsword";
    const size = (sword ? .25 : .263) / WEAPON_HOLD[id].scale;
    const r = fist ? fist : radius/size;
    const cz = fist ? -.300 : -.334;
    const center = vec(-sign*(.047+r),0,cz);
    const tilt = mode==='guard'?-.44:mode?0:-Math.PI/2;
    const q = new T.Quaternion().setFromEuler(new T.Euler(tilt,yaw,mode==='guard'?.32:0));
    const orient = p => p.sub(center).applyQuaternion(q).multiplyScalar(size);
    // T45：Blender 烘焙握姿优先（js/grip_baked.js，tools/blender/blender_grip_bake.py 生成）：
    // 顶点组先按 T44 规则清洗（跨指权重清零，统计已与 JS 侧完全一致：改 2167/删 3266/去重 464.91），
    // 再在 Blender 里摆指骨 + 保体积蒙皮评估，最终位置在这里按同一 orient() 落在武器局部系。
    // ?gripbaked=0 可关掉，回落旧的运行时求解做 A/B。
    const baked = (!/[?&]gripbaked=0/.test(location.search)) && window.GRIP_BAKED && window.GRIP_BAKED[key];
    if (baked) {
      const n = baked.p.length / 3;
      const si = new Uint16Array(n*4), sw = new Float32Array(n*4);
      for (let i=0;i<n;i++) { si[i*4]=0; si[i*4+1]=1; si[i*4+2]=2; sw[i*4]=baked.w[i*3]; sw[i*4+1]=baked.w[i*3+1]; sw[i*4+2]=baked.w[i*3+2]; }
      const geo = new T.BufferGeometry();
      geo.setIndex(baked.idx);
      geo.setAttribute('position', new T.Float32BufferAttribute(baked.p, 3));
      geo.setAttribute('uv', new T.Float32BufferAttribute(baked.uv, 2));
      geo.setAttribute('skinIndex', new T.Uint16BufferAttribute(si, 4));
      geo.setAttribute('skinWeight', new T.Float32BufferAttribute(sw, 4));
      geo.computeVertexNormals(); geo.userData.shared = true;
      gripStats[key] = { wrap: 0, ik: 0, fb: 0, baked: n };
      const data = { geo, w: orient(vec()), e: orient(local(elbow)), s: orient(local(shoulder)) };
      gripCache.set(key, data); return data;
    }
    const transforms = new Map();
    const C2 = { x: .047 + r, z: cz };
    // 四指：逐指解 3 节链，末端落在握柄表面（φ 目标角按 wrap 由可达上限缩放）
    for (let f=0;f<4;f++) {
      const names3 = [0,1,2].map(j=>finger(5+4*f+j));
      const idx3 = names3.map(n=>src.names.findIndex(s=>s.startsWith(n)));
      const P = [local(src.joints[idx3[0]]), local(src.joints[idx3[1]]), local(src.joints[idx3[2]]),
        local(joint(finger(7+4*f)+'end'))];
      const B2 = { x: -sign*P[0].x, z: P[0].z };
      const Ls = [P[1].distanceTo(P[0]), P[2].distanceTo(P[1]), P[3].distanceTo(P[2])];
      const drift = mode==='guard' ? .12-.07*f : .02*f-.042;
      const wrap = (pose.wrap && pose.wrap[f] != null) ? pose.wrap[f] : 1;
      const tight = T.MathUtils.clamp((.085-r)*3,-.17,.19);
      const fbA = [.55+tight+.068*f, 1.53+tight+.073*f, 2.57+tight+.02*f];
      const w0 = gripWrapAngles(B2, Ls, C2, r, drift, wrap);
      const ang = w0 || gripFingerAngles(B2, Ls, C2, r, drift, wrap) || fbA;
      const st = gripStats[key] || (gripStats[key] = { wrap: 0, ik: 0, fb: 0 });
      if (w0) st.wrap++; else if (ang !== fbA) st.ik++; else st.fb++;
      let dest = P[0].clone();
      for (let j=0;j<3;j++) {
        const d = P[j+1].clone().sub(P[j]), length = d.length();
        const aim = vec(-sign*Math.sin(ang[j]), drift, -Math.cos(ang[j])).normalize();
        const rot = new T.Quaternion().setFromUnitVectors(d.normalize(), aim);
        transforms.set(idx3[j], { a: P[j], rot, b: dest.clone() });
        dest.addScaledVector(aim, length);
      }
    }
    // 拇指：020→021→022 三节 CCD 到握柄（或对握点）表面
    const tcfg = pose.thumb;
    if (tcfg) {
      const tn = [20,21,22].map(n=>finger(n));
      const tidx = tn.map(n=>src.names.findIndex(s=>s.startsWith(n)));
      const Tj = [local(src.joints[tidx[0]]), local(src.joints[tidx[1]]), local(src.joints[tidx[2]]), local(joint(tn[2]+'end'))];
      const TL = [Tj[1].distanceTo(Tj[0]), Tj[2].distanceTo(Tj[1]), Tj[3].distanceTo(Tj[2])];
      const orig = [Tj[1].clone().sub(Tj[0]), Tj[2].clone().sub(Tj[1]), Tj[3].clone().sub(Tj[2])].map(v=>v.normalize());
      const rho = r + GRIP_PAD + .003, phi = tcfg[0]*Math.PI/180;
      const target = vec(-sign*(C2.x + rho*Math.cos(phi)), tcfg[1], cz + rho*Math.sin(phi));
      const reach = TL[0]+TL[1]+TL[2], dist = target.distanceTo(Tj[0]);
      if (dist > reach*0.995) target.sub(Tj[0]).multiplyScalar(reach*0.995/dist).add(Tj[0]);
      const D = gripThumbDirs(Tj[0], orig, TL, target);
      let b = Tj[0].clone(); const qq = new T.Quaternion();
      for (let k=0;k<3;k++) {
        qq.setFromUnitVectors(orig[k], D[k]);
        transforms.set(tidx[k], { a: Tj[k], rot: qq.clone(), b: b.clone() });
        b.addScaledVector(D[k], TL[k]);
      }
    }
    const pos=[],uv=[],indices=[],weights=[],ids=[],map=new Map();
    const fore = local(elbow), axis=fore.clone().normalize();
    for(let j=0;j<src.index.count;j+=3) {
      const first=src.points[src.index.getX(j)];
      if (src.names[first.weights[0][0]].includes('R')===left) continue;
      for(let k=j;k<j+3;k++) {
        const index=src.index.getX(k);
        if(!map.has(index)) {
          const pt=src.points[index], p=local(pt.p), result=vec();
          let upper=0;
          for(const [bone,w] of pt.weights) {
            const tr=transforms.get(bone);
            let part = tr?p.clone().sub(tr.a).applyQuaternion(tr.rot).add(tr.b):p;
            if(src.names[bone].startsWith('UpArm')) upper+=w;
            result.addScaledVector(part,w);
          }
          if (!fist && p.z < -.16) {
            // 沿柄径把陷入握柄的顶点推回表面，不改变袖口与手背。
            const dx=result.x-center.x, dz=result.z-center.z;
            const dist=Math.hypot(dx,dz);
            if(dist<r && dist>1e-5) {
              const k2=(r-dist)/dist;
              result.x+=dx*k2;result.z+=dz*k2;
            }
          }
          const lower = T.MathUtils.smoothstep(p.dot(axis),-.065,.165)*(1-upper);
          map.set(index,pos.length/3);pos.push(...orient(result).toArray());uv.push(...pt.uv);
          ids.push(0,1,2,0);weights.push(1-upper-lower,lower,upper,0);
        }
        indices.push(map.get(index));
      }
    }
    const geo=new T.BufferGeometry();
    geo.setIndex(indices);geo.setAttribute('position',new T.Float32BufferAttribute(pos,3));
    geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
    geo.setAttribute('skinIndex',new T.Uint16BufferAttribute(ids,4));
    geo.setAttribute('skinWeight',new T.Float32BufferAttribute(weights,4));
    geo.computeVertexNormals();geo.userData.shared=true;
    const data={geo,w:orient(vec()),e:orient(fore),s:orient(local(shoulder))};
    gripCache.set(key,data);return data;
  }
  function poseGrip(id,left,src) {
    const {geo,w,e,s}=gripGeometry(id,left,src);
    const [anchor,,,spread,,drop=1,back=.16]=grips[id][+left];
    const hand=new T.SkinnedMesh(geo,src.material);
    hand.position.fromArray(anchor); hand.name='AK_grip_'+id+(left?'_L':'_R');
    const bones=[new T.Bone(),new T.Bone(),new T.Bone()];
    hand.add(...bones);hand.bind(new T.Skeleton(bones),new T.Matrix4());hand.frustumCulled=false;
    // 摄像机空间两段 IK：腕锁握点，肩固定在镜头下方，向外下方求肘极点。
    const side=left?-1:1, inv=new T.Matrix4(), dir=vec(), pole=vec(), target=vec(), shoulder=vec();
    const from=vec(),to=vec(),start=vec(),ax=vec(),stretch=new T.Matrix4();
    const rot=new T.Quaternion();
    function segment(bone,a,b,c,d) {
      from.subVectors(b,a);to.subVectors(d,c);
      const ratio=to.length()/from.length();from.normalize();to.normalize();
      rot.setFromUnitVectors(from,to);
      const {x,y,z}=from, k=ratio-1;
      stretch.set(1+k*x*x,k*x*y,k*x*z,0, k*y*x,1+k*y*y,k*y*z,0, k*z*x,k*z*y,1+k*z*z,0, 0,0,0,1);
      bone.matrixAutoUpdate=false;
      bone.matrix.makeRotationFromQuaternion(rot).multiply(stretch);
      bone.matrix.setPosition(start.copy(c).sub(ax.copy(a).applyMatrix4(bone.matrix)));
      bone.matrixWorldNeedsUpdate=true;
    }
    // 长剑握柄不滑动，重心在双肘间缓慢移交。各帧为时间、外展量、沉肘量。
    const guard = id==='longsword' ? [[0,0,0],[1.45,.055,.022],[2.12,.041,.013],[3.92,-.032,-.026],[5.3,0,0]] : null;
    hand.updateMatrixWorld=function(force) {
      let camera=this.parent;
      while(camera&&!camera.isCamera) camera=camera.parent;
      if(camera) {
        this.updateMatrix();inv.multiplyMatrices(this.parent.matrixWorld,this.matrix).invert().multiply(camera.matrixWorld);
        shoulder.set(.205*side,-.245,.075).applyMatrix4(inv);
        dir.subVectors(shoulder,w);
        const unit=inv.getMaxScaleOnAxis(),dist=Math.max(.001,dir.length());dir.normalize();
        const fore=Math.max(.317*unit,dist*.525),upper=Math.max(.31*unit,dist*.49);
        const along=(fore*fore-upper*upper+dist*dist)/(2*dist);
        let open=spread, dropK=drop;
        if(guard) {
          const time=(performance.now()*.001+(left?.32:0))%5.3;
          let i=1;
          while(time>guard[i][0]) i++;
          const a=guard[i-1], b=guard[i], t=T.MathUtils.smoothstep(time,a[0],b[0]);
          open+=side*T.MathUtils.lerp(a[1],b[1],t);
          dropK+=T.MathUtils.lerp(a[2],b[2],t);
        }
        pole.set(side*open,-dropK,back).transformDirection(inv);pole.addScaledVector(dir,-pole.dot(dir)).normalize();
        target.copy(w).addScaledVector(dir,along).addScaledVector(pole,Math.sqrt(Math.max(0,fore*fore-along*along)));
        segment(bones[1],w,e,w,target);segment(bones[2],e,s,target,shoulder);
      }
      T.SkinnedMesh.prototype.updateMatrixWorld.call(this,force);
    };
    return hand;
  }

  // 未知 id 一律回退到步枪；返回 root.userData = { flash, weaponId, muzzle, part }
  function makeWeapon(weaponId) {
    const id = WEAPON_BUILDERS[weaponId] ? weaponId : 'rifle';
    const root = new T.Group();
    const s = new T.Group(); root.add(s);
    const muzzle = new T.Vector3(0, 0, -1);
    const hands = grips[id] && rifleGripSource();
    if (hands) s.userData.akGrip = true;
    WEAPON_BUILDERS[id](s, muzzle, root);
    if (hands) {
      root.add(poseGrip(id,true,hands));
      const right = poseGrip(id,false,hands);
      if (id === 'shortbow') {
        const bow = root.userData.bow;
        root.remove(bow.hand);
        bow.hand = new T.Group(); bow.hand.visible = false;
        // T50：拉弦手整只手挂到弦扣点上（grips.shortbow 右手锚点 = 0,0,0），
        // drawPose 每帧只改 bow.hand.position，右手就不会再和左手挤在弓把上。
        bow.hand.add(right); root.add(bow.hand);
      } else root.add(right);
    }  // T22/T23：第三参让弹匣、弓弦、聚能球挂 root（不参与烘焙）
    collapseInto(s, 2.6);                  // 提亮：夜景背景是深蓝，深蓝枪身不提亮根本看不出轮廓
    // 枪口闪光：加法混合 + 关闭色调映射，保证亮度过 bloom 阈值（用顶点色烘焙会被压暗）
    const w = (window.CFG && window.CFG.weapons && window.CFG.weapons[id]) || null;
    const flashCol = w && w.color ? w.color : 0xffdd88;
    const fr = FLASH_R[id] || 0.20;
    const fwd = FLASH_FWD[id] || 0;
    const flash = new T.Group(); root.add(flash);
    const coreMat = new T.MeshBasicMaterial({
      color: new T.Color(flashCol).multiplyScalar(0.95), transparent: true, opacity: 0.9,
      blending: T.AdditiveBlending, depthWrite: false, toneMapped: false
    });
    const spikeMat = new T.MeshBasicMaterial({
      color: new T.Color(flashCol).multiplyScalar(1.15), transparent: true, opacity: 0.34,
      blending: T.AdditiveBlending, depthWrite: false, toneMapped: false, side: T.DoubleSide
    });
    coreMat.userData.own = true; spikeMat.userData.own = true;   // 切武器时要释放（见 main.js setWeaponModel）
    const geo = flashGeo(id, fr);
    const core = new T.Mesh(geo.core, coreMat);
    core.position.set(muzzle.x, muzzle.y, muzzle.z - fwd);
    flash.add(core);
    // 两片正交星芒：让火光在屏幕上成"十字爆闪"而不是一颗小球
    const s1 = new T.Mesh(geo.spike, spikeMat); s1.position.copy(core.position);
    const s2 = new T.Mesh(geo.spike, spikeMat); s2.position.copy(core.position); s2.rotation.z = Math.PI / 2;
    flash.add(s1); flash.add(s2);
    flash.userData.core = core;
    flash.visible = false;
    root.userData.part = s;                 // 主体（不含枪口火光），模型自查只统计这一组
    root.userData.flash = flash;
    root.userData.weaponId = id;
    root.userData.muzzle = muzzle.clone();
    return root;
  }

  // ===== 静态场景（地面 + 路径 + 掩体 → 1 draw call）=====
  // P15：pal 可选调色板 —— 线性关卡每关一套（地面/道路/城墙/垛口/核心平台），不传就是原配色
  function makeArena(pal) {
    // 场景美化 P0：第 1 关默认调色板原来是一套深蓝（wall 0x28384e），压在浅色古堡墙前面像一圈深蓝方块；
    // 改成与 castle.js 同族的暖灰石色（第 2/3 关仍由各自 theme 覆盖）
    const P = Object.assign({
      ground: 0x1b2434, road: 0x2c3d52, wall: 0x8f8673,
      cap: 0xb3a88f, merlon: 0x9a907b, plat: 0x33445c
    }, pal || {});
    const g = new T.Group();
    const s = new T.Group(); g.add(s);
    s.add(cyl(window.CFG.mapRadius, window.CFG.mapRadius, 0.3, P.ground, 0, -0.15, 0, 48));
    // 四条通向核心的路
    const road = P.road;
    for (let i = 0; i < 4; i++) {
      const a = i / 4 * Math.PI * 2;
      const mid = window.CFG.mapRadius * 0.55;
      const x = Math.cos(a) * mid, z = Math.sin(a) * mid;
      const len = window.CFG.mapRadius * 0.95;
      s.add(box(4.5, 0.06, len, road, x, 0.03, z, 0, -a + Math.PI / 2, 0));
      // 路灯：场景美化 P1 起由装饰层（js/decor.js，Sculta 建模的石灯柱 GLB）接管；
      // 装饰层没加载时才退回旧版「球头棒灯」，坐标公式两边保持同一套
      if (!(window.Decor && window.Decor.takeLamps)) {
        for (let k = 0; k < 5; k++) {
          const d = 8 + k * 8;
          const px = Math.cos(a) * d + Math.cos(a + Math.PI / 2) * 3.2;
          const pz = Math.sin(a) * d + Math.sin(a + Math.PI / 2) * 3.2;
          s.add(cyl(0.1, 0.14, 2.4, 0x3d4f68, px, 1.2, pz, 6));
          s.add(sph(0.22, 0xffe6a0, px, 2.5, pz, 6));
        }
      }
    }
    // 装饰边界：24 段城墙（墙体 + 垛口），collapse 后仍是 1 draw call
    // 可破坏掩体在 main.js 里单独放置，不在这里
    const wallR = window.CFG.mapRadius - 2.5;
    const segLen = 2 * Math.PI * wallR / 24 + 0.25;   // 略微重叠，消除接缝
    for (let i = 0; i < 24; i++) {
      const a = i / 24 * Math.PI * 2;
      const cx = Math.cos(a) * wallR, cz = Math.sin(a) * wallR;
      const tx = -Math.sin(a), tz = Math.cos(a);      // 切线方向
      const ry = a + Math.PI / 2;                     // 长边沿切线
      s.add(box(segLen, 2.2, 0.9, P.wall, cx, 1.1, cz, 0, ry, 0));
      s.add(box(segLen, 0.18, 1.05, P.cap, cx, 2.25, cz, 0, ry, 0));  // 墙顶压条
      for (let k = -1; k <= 1; k++) {                 // 3 个垛口
        const px = cx + tx * k * (segLen * 0.32);
        const pz = cz + tz * k * (segLen * 0.32);
        s.add(box(1.0, 0.55, 1.0, P.merlon, px, 2.58, pz, 0, ry, 0));
      }
    }
    // 核心平台
    s.add(cyl(4.5, 5.0, 0.2, P.plat, 0, 0.1, 0, 12));
    collapseInto(s);
    g.userData.staticMesh = s.children[0];
    return g;
  }

  // ===== 队友可见模型：青色人形机甲 =====
  // T22：躯干烘焙成 1 个 draw call；四肢各自独立成组，才能摆臂/迈腿/开火后坐。
  // ===== 队友 / 联机远端玩家 —— P11 重做：分段式战术兵 =====
  // 旧版是 16 个方块拼的“乐高小人”：整条胳膊、整条腿各是 1 个 mesh，膝盖永远不弯，
  // 全身 0 张贴图。新版按“第二个玩家”做：
  //   1) 四肢拆两段（肘 / 膝各一个 pivot）：走路膝盖真屈、端枪时前臂真抬
  //   2) 肢体全部换 8 面圆柱，硬边退掉一层
  //   3) 三个材质桶：allySuit（专属作战服贴图）/ metal（背心、头盔、战靴）/ default（皮肤、发光件）
  //   4) 补剪影：背包、护目镜灯条、天线 —— 一眼认出是个人，不是箱子
  // 比例（总高 1.95m，腿占 51%）：脚底 0 / 踝 0.12 / 膝 0.56 / 髋 1.00 / 肩 1.46 / 头顶 1.92
  function makeAllyModel() {
    const root = new T.Group();
    const body = new T.Group(); root.add(body);

    const cloth = 0x4fd8c0, clothDark = 0x1c5a58, armor = 0x2a3540, metal = 0x8d99a6;
    const glow = 0x9fffe8, skin = 0xd9a878, glove = 0x2a2f33;

    // ---------- 躯干：作战服（专属贴图桶）----------
    const torso = new T.Group(); torso.userData.matKey = 'allySuit';
    torso.add(box(0.50, 0.40, 0.30, cloth, 0, 1.34, 0));       // 胸
    torso.add(box(0.44, 0.18, 0.28, clothDark, 0, 1.10, 0));   // 腰
    torso.add(cyl(0.16, 0.15, 0.12, clothDark, 0, 1.00, 0, 8)); // 胯
    collapseInto(torso);
    body.add(torso);

    // ---------- 护甲：战术背心 / 肩甲 / 背包 / 头盔 ----------
    const kit = new T.Group(); kit.userData.matKey = 'allyArmor';
    kit.add(box(0.56, 0.34, 0.38, armor, 0, 1.36, 0));         // 胸挂背心
    kit.add(box(0.52, 0.07, 0.36, armor, 0, 1.17, 0));         // 腰带
    kit.add(box(0.18, 0.11, 0.24, armor, -0.31, 1.49, 0));     // 左肩甲
    kit.add(box(0.18, 0.11, 0.24, armor, 0.31, 1.49, 0));      // 右肩甲
    kit.add(box(0.34, 0.34, 0.16, armor, 0, 1.36, -0.23));     // 背包
    kit.add(box(0.10, 0.15, 0.05, metal, 0, 1.39, -0.32));     // 背包扣
    kit.add(box(0.245, 0.27, 0.245, armor, 0, 1.755, 0.005));  // 头盔
    kit.add(box(0.27, 0.045, 0.27, armor, 0, 1.885, 0));       // 盔檐
    kit.add(box(0.075, 0.085, 0.045, metal, -0.085, 1.80, 0.135)); // 头灯座
    collapseInto(kit);
    body.add(kit);

    // ---------- 露出的皮肤 / 自发光件 ----------
    const bit = new T.Group();
    bit.add(sph(0.088, skin, 0, 1.685, 0.10, 8));              // 下半张脸
    bit.add(box(0.20, 0.065, 0.045, glow, 0, 1.755, 0.145));   // 护目镜灯条
    bit.add(sph(0.052, glow, 0, 1.36, 0.20, 8));               // 胸口能量核
    bit.add(cyl(0.010, 0.010, 0.17, metal, 0.085, 1.96, -0.06, 4)); // 天线
    bit.add(sph(0.019, glow, 0.085, 2.05, -0.06, 6));          // 天线尖
    collapseInto(bit);
    body.add(bit);

    // ---------- 手臂：肩 pivot → 上臂 → 肘 pivot → 前臂 → 手 ----------
    const arms = [];
    for (const side of [-1, 1]) {
      const shoulder = new T.Group();
      shoulder.position.set(side * 0.315, 1.46, 0);
      shoulder.userData.base = side > 0 ? -0.58 : -0.80;   // 端枪姿态

      const upper = new T.Group(); upper.userData.matKey = 'allySuit';
      upper.add(cyl(0.082, 0.070, 0.32, cloth, 0, -0.16, 0, 8));
      collapseInto(upper);
      shoulder.add(upper);

      const elbow = new T.Group(); elbow.position.set(0, -0.32, 0);
      const fore = new T.Group(); fore.userData.matKey = 'allySuit';
      fore.add(cyl(0.068, 0.056, 0.28, clothDark, 0, -0.14, 0, 8));
      collapseInto(fore);
      elbow.add(fore);

      const hand = new T.Group();
      hand.add(box(0.105, 0.12, 0.13, glove, 0, -0.31, 0.012));
      collapseInto(hand);
      elbow.add(hand);

      elbow.rotation.x = side > 0 ? -0.60 : -0.38;         // 右臂端枪、左臂托扶
      shoulder.userData.elbow = elbow;
      body.add(shoulder); arms.push(shoulder);
    }

    // ---------- 右手武器：沿手臂方向（局部 -Y）延伸 ----------
    const gun = new T.Group();
    const gm = new T.Group(); gm.userData.matKey = 'metal';
    gm.add(box(0.095, 0.32, 0.105, 0x354a60, 0, -0.16, 0.03));      // 机匣
    gm.add(cyl(0.025, 0.025, 0.26, 0x23303c, 0, -0.44, 0.03, 6));   // 枪管
    gm.add(box(0.055, 0.14, 0.075, 0x23303c, 0, -0.08, 0.095));     // 握把
    gm.add(box(0.065, 0.095, 0.12, 0x23303c, 0, -0.12, -0.055));    // 弹匣
    collapseInto(gm);
    gun.add(gm);
    const muzzle = new T.Group();                                    // 枪口自发光
    muzzle.add(sph(0.032, glow, 0, -0.58, 0.03, 6));
    collapseInto(muzzle);
    gun.add(muzzle);
    gun.position.set(0, -0.31, 0.05);
    arms[1].userData.elbow.add(gun);

    // ---------- 腿：髋 pivot → 大腿 → 膝 pivot → 小腿 → 战靴 ----------
    const legs = [];
    for (const side of [-1, 1]) {
      const hip = new T.Group();
      hip.position.set(side * 0.125, 1.00, 0);

      const thigh = new T.Group(); thigh.userData.matKey = 'allySuit';
      thigh.add(cyl(0.105, 0.088, 0.44, cloth, 0, -0.22, 0, 8));
      collapseInto(thigh);
      hip.add(thigh);

      const knee = new T.Group(); knee.position.set(0, -0.44, 0);
      const shin = new T.Group(); shin.userData.matKey = 'allySuit';
      shin.add(cyl(0.084, 0.068, 0.40, clothDark, 0, -0.20, 0, 8));
      collapseInto(shin);
      knee.add(shin);

      const foot = new T.Group(); foot.userData.matKey = 'allyArmor';
      foot.add(box(0.15, 0.10, 0.27, 0x22303c, 0, -0.46, 0.055));
      collapseInto(foot);
      knee.add(foot);

      knee.rotation.x = 0.10;                              // 站立微屈
      hip.userData.knee = knee;
      body.add(hip); legs.push(hip);
    }

    root.userData.body = body;
    root.userData.arms = arms;
    root.userData.legs = legs;
    root.userData.gun = gun;
    root.userData.muzzle = muzzle;
    return root;
  }

  // ===== P7：流浪商人 —— 低多边形，和队友/怪同一套顶点色风格 =====
  // 要点：斗篷是人形剪影的主辨识（上窄下宽的锥桶）；提灯是唯一自发光件，
  // 夜里在场地上一眼能认出"有个人提着灯在走"。
  function makeMerchantModel() {
    const root = new T.Group();
    const body = new T.Group(); root.add(body);
    const cloth = 0x6b4f8f, clothDark = 0x3a2b52, leather = 0x8a5a33, glow = 0xffc46a;

    // 斗篷：上窄下宽的锥桶 + 下摆 + 两道竖向褶皱（避免看起来像一个塑料桶）
    body.add(cyl(0.30, 0.66, 1.30, cloth, 0, 0.95, 0, 10));
    body.add(cyl(0.66, 0.74, 0.14, clothDark, 0, 0.33, 0, 10));
    body.add(box(0.10, 1.06, 0.10, clothDark, -0.22, 0.92, 0.40, 0, 0, 0.06));
    body.add(box(0.10, 1.02, 0.10, clothDark, 0.24, 0.92, 0.38, 0, 0, -0.05));
    // 肩披 / 兜帽 / 帽檐
    body.add(box(0.94, 0.20, 0.64, clothDark, 0, 1.42, 0));
    body.add(box(0.54, 0.52, 0.54, cloth, 0, 1.72, 0.02));
    body.add(box(0.62, 0.14, 0.60, clothDark, 0, 1.94, 0));
    // 脸（兜帽里的黑）+ 两点暖黄眼睛（做大一点，夜里才看得出「有人在看你」）
    body.add(box(0.36, 0.30, 0.06, 0x1a1220, 0, 1.70, 0.29));
    body.add(box(0.12, 0.07, 0.05, 0xffd98a, -0.11, 1.73, 0.33));
    body.add(box(0.12, 0.07, 0.05, 0xffd98a, 0.11, 1.73, 0.33));
    // 背上的货包（压小、压暗，不然从背后看就是一块亮木板）
    body.add(box(0.50, 0.56, 0.32, 0x5a3b22, 0, 1.20, -0.40));
    body.add(box(0.54, 0.08, 0.36, 0x3f2a17, 0, 1.47, -0.40));
    body.add(box(0.06, 0.62, 0.06, 0x8a5a33, 0.10, 1.20, -0.24));
    // 腰带 + 钱袋
    body.add(box(0.64, 0.10, 0.42, clothDark, 0, 0.86, 0));
    body.add(sph(0.14, leather, 0.30, 0.78, 0.24, 6));
    collapseInto(body);

    // 腿：pivot 在髋，摆动 = 迈步
    const legs = [];
    for (const side of [-1, 1]) {
      const g = new T.Group();
      g.position.set(side * 0.20, 0.60, 0);
      g.add(box(0.24, 0.56, 0.24, clothDark, 0, -0.28, 0));
      g.add(box(0.28, 0.12, 0.36, 0x2a1f18, 0, -0.56, 0.06));
      collapseInto(g);
      body.add(g); legs.push(g);
    }

    // 手杖（挂在身体上，随晃动）
    const staff = new T.Group();
    staff.position.set(0.62, 0, 0.10);
    staff.add(box(0.07, 1.86, 0.07, 0x6b4a2c, 0, 0.95, 0));
    staff.add(box(0.24, 0.06, 0.06, 0x8a5a33, 0, 1.86, 0));
    collapseInto(staff);
    body.add(staff);

    // 提灯：一个小铁框灯笼（不是飘在旁边的光球）+ 一盏暖光
    const lamp = new T.Mesh(new T.SphereGeometry(0.105, 8, 6),
      new T.MeshBasicMaterial({ color: 0xffcf72 }));
    lamp.position.set(0.62, 1.62, 0.10);
    root.add(lamp);
    root.add(box(0.23, 0.04, 0.23, 0x241a12, 0.62, 1.75, 0.10));
    root.add(box(0.23, 0.04, 0.23, 0x241a12, 0.62, 1.49, 0.10));
    root.add(box(0.03, 0.13, 0.03, 0x241a12, 0.53, 1.83, 0.10));
    root.add(box(0.03, 0.13, 0.03, 0x241a12, 0.71, 1.83, 0.10));
    const light = new T.PointLight(0xffb95e, 2.2, 9, 2);
    light.position.set(0.62, 1.66, 0.10);
    root.add(light);

    root.userData.body = body;
    root.userData.legs = legs;
    root.userData.lamp = lamp;
    root.userData.lampLight = light;
    return root;
  }

  // ===== P2：四类新敌人的识别变体 =====
  // 约束（手册 4.4）：只复用既有形体与基础体，不改任何既有函数内部。
  // 关键：颜色是 collapseInto 烘进顶点色的，材质是共享的 vmat —— 所以「先 makeEnemy 再改
  // material.color」完全无效（会把同屏所有敌人一起染色）。这里按 base 形体重建几何、只换色。
  const VARIANT_SKIN = {
    breaker:  { base: 'armored', c: 0xff7a3d, dark: 0x8f3312, eye: 0xffe0a0 },
    shielder: { base: 'armored', c: 0x7f93b0, dark: 0x39455a, eye: 0x9fe0ff },
    bomber:   { base: 'swarm',   c: 0xffd24a, dark: 0x9c6c12, eye: 0xfff3b0 },
    splitter: { base: 'swarm',   c: 0xb07cff, dark: 0x592d99, eye: 0xe6ccff }
  };
  let SHIELD_GEO = null, SHIELD_MAT = null;

  function makeEnemyVariant(type) {
    const cfg = window.CFG.enemies[type];
    const sk = VARIANT_SKIN[type] || VARIANT_SKIN.bomber;
    const root = new T.Group();
    const body = new T.Group(); root.add(body);
    const c = sk.c, dark = sk.dark, eye = sk.eye;

    if (sk.base === 'armored') {
      // 与 makeEnemy('armored') 逐块对齐
      body.add(box(1.0, 1.1, 0.8, c, 0, 0.85, 0));
      body.add(box(1.25, 0.3, 0.9, dark, 0, 1.5, 0));
      body.add(box(0.55, 0.45, 0.5, dark, 0, 1.85, 0.12));
      body.add(box(0.14, 0.1, 0.1, eye, -0.15, 1.9, 0.4));
      body.add(box(0.14, 0.1, 0.1, eye, 0.15, 1.9, 0.4));
      body.add(box(0.3, 0.7, 0.35, dark, -0.72, 0.85, 0));
      body.add(box(0.3, 0.7, 0.35, dark, 0.72, 0.85, 0));
      // 破塔者识别特征：肩甲上两根前伸撞角（远看就是「要撞东西」的剪影）
      if (type === 'breaker') {
        body.add(box(0.16, 0.16, 0.9, eye, -0.34, 1.62, 0.55));
        body.add(box(0.16, 0.16, 0.9, eye, 0.34, 1.62, 0.55));
      }
    } else {
      // 与 makeEnemy('swarm') 逐块对齐
      body.add(sph(0.55, c, 0, 0.5, 0, 8));
      body.add(sph(0.32, dark, 0, 0.52, 0.5, 8));
      body.add(box(0.12, 0.12, 0.4, eye, -0.16, 0.62, 0.66));
      body.add(box(0.12, 0.12, 0.4, eye, 0.16, 0.62, 0.66));
      body.add(sph(0.35, dark, 0, 0.52, -0.42, 8));
    }
    collapseInto(body);

    // 动画部件（腿）独立一组，整体摆动 = 1 draw call
    const anim = new T.Group(); root.add(anim);
    const legs = 6;
    const span = sk.base === 'armored' ? 0.8 : 0.55;
    for (let i = 0; i < legs; i++) {
      const a = i / legs * Math.PI * 2;
      anim.add(box(0.12, 0.5, 0.12, dark, Math.cos(a) * span, 0.25, Math.sin(a) * span, 0, 0, a * 0.2));
    }
    collapseInto(anim);

    // 护盾兵：正面半透明弧形盾，独立 mesh（+1 draw call）。theta=0 指向 +Z，故弧中心取 -arc/2 起
    // 几何与材质模块级共享：每只 new 一份会在几十只护盾兵时堆出几十个几何（killEnemy 不回收几何）
    if (type === 'shielder') {
      if (!SHIELD_GEO) {
        const arc = 60 * Math.PI / 180;
        SHIELD_GEO = new T.CylinderGeometry(1.05, 1.05, 1.9, 10, 1, true, -arc / 2, arc);
        SHIELD_MAT = new T.MeshBasicMaterial({ color: 0x9fe0ff, transparent: true, opacity: 0.3,
          side: T.DoubleSide, depthWrite: false });
      }
      const shield = new T.Mesh(SHIELD_GEO, SHIELD_MAT);
      shield.position.set(0, 1.15, 0.15);
      shield.userData.isShield = true;
      root.add(shield);
      root.userData.shieldMesh = shield;
    }

    root.userData.anim = anim;
    root.userData.body = body;
    root.userData.variant = type;
    root.scale.setScalar(cfg.scale);
    return root;
  }

  window.Models = {
    loadBossGLB: loadBossGLB,
    loadScrapGLB: loadScrapGLB,
    poseScrapLegs: poseScrapLegs,
    scrapGLBState: function () { return { ready: scrapGLB.ready, failed: scrapGLB.failed, loading: scrapGLB.loading }; },
    loadAirTowerGLB: loadAirTowerGLB,
    poseAirTowerGLB: poseAirTowerGLB,
    airTowerLampWorld: airTowerLampWorld,
    airTowerGlassBreak: airTowerGlassBreak,
    airTowerGLBState: function () { return { ready: airTowerGLB.ready, failed: airTowerGLB.failed, loading: airTowerGLB.loading }; },
    loadDropshipGLB: loadDropshipGLB,
    poseDropshipRotors: poseDropshipRotors,
    dropGLBState: function () { return { ready: dropGLB.ready, failed: dropGLB.failed, loading: dropGLB.loading }; },
    loadAllyGLB: loadAllyGLB,
    allyGLBState: function () { return { ready: allyGLB.ready, failed: allyGLB.failed, loading: allyGLB.loading, clips: allyGLB.clips ? allyGLB.clips.map(c => c.name) : [] }; },
    loadStaffGLB: loadStaffGLB,
    loadLongswordGLB: loadLongswordGLB,
    loadHandGLB: loadHandGLB,
    handGLBState: function () { return { ready: handGLB.ready, failed: handGLB.failed, loading: handGLB.loading }; },
    loadRifleGLB: loadRifleGLB,
    rifleGLBState: function () { return { ready: rifleGLB.ready, failed: rifleGLB.failed, loading: rifleGLB.loading, clips: rifleGLB.clips.length }; },
    ensureGLBPack: ensureGLBPack,
    resetGLBLoads: resetGLBLoads,
    glbKeyBuf: function (key) { const p = window.__GLB && window.__GLB[key]; return p ? b64ToBuf(p) : null; },   // T49：decor.js 等非模型模块取 packed glb 用
    glbPackState: function () { return { ready: GLBPACK.ready, tried: GLBPACK.tried, settled: GLBPACK.settled, wait: GLB_WAIT.length, packed: !!window.__GLB, keys: window.__GLB ? Object.keys(window.__GLB) : [] }; },
    staffGLBState: function () { return { ready: staffGLB.ready, failed: staffGLB.failed, loading: staffGLB.loading }; },
    longswordGLBState: function () { return { ready: longswordGLB.ready, failed: longswordGLB.failed, loading: longswordGLB.loading }; },
    coreGLBState: function () { return { ready: coreGLB.ready, failed: coreGLB.failed, loading: coreGLB.loading }; },
    poseBossArms: poseBossArms,
    poseBossLegs: poseBossLegs,
    bossGLBState: function () { return { ready: bossGLB.ready, failed: bossGLB.failed, loading: bossGLB.loading }; },
    loadTowerGLB: loadTowerGLB,
    towerGLBState: function () {
      const o = {};
      for (const k in towerGLBS) {
        const S = towerGLBS[k];
        o[k] = { ready: S.ready, failed: S.failed, loading: S.loading };
      }
      return o;
    },
    makeCore, makeTower, makeEnemy, makeEnemyVariant, makeWeapon, makeCover, makeArena,
    makeAllyModel, makeMerchantModel, collapseInto, box, sph, cyl, vmat, WEAPON_HOLD, buildHand, buildGripHand,
    grips, GRIP_POSE, gripCache, gripStats, gripWeightStats,
    rifleGripSource: rifleGripSource };   // T43：握姿调参用（脚本里改 yaw/anchor 后清 gripCache 重建）；T45 导出供 Blender 对账
})();



















