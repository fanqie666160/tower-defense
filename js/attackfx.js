// attackfx.js — T16 本体差异化攻击表现（纯表现层，不碰伤害判定）
// 两个缺口：① 法杖蓄力：粒子从四周螺旋收拢进杖头能量球；② 长剑挥砍：刀尖逐帧残留光点拖影。
// 对象池一次性分配，运行期零 new.Mesh / 零 GC 尖峰；与 fx.js / impactfx.js 同工厂模式。
// 数值全在 CFG.juice.t16，__audit.t16Tune 可热调。
window.createAttackFx = function (ctx) {
  const { T, V3, rand, CFG, getFxGroup, getCamera, getWeaponModel, muzzleWorld } = ctx;
  const CP = () => CFG.juice.t16.charge;
  const TP = () => CFG.juice.t16.trail;
  const GROUP = () => getFxGroup();

  // ---- 对象池 ----
  let motes = [], dots = [], built = false;
  let frozen = false;                            // 取证冻结：force 钩子开启后 update 不推进
  const center = new T.Vector3();

  function build() {
    if (built) return;
    built = true;
    const C = CP(), P = TP();
    const geoM = new T.OctahedronGeometry(C.size, 0);
    const geoD = new T.SphereGeometry(P.size, 6, 5);
    for (let i = 0; i < C.count; i++) {
      const m = new T.Mesh(geoM, new T.MeshBasicMaterial({
        color: C.color, transparent: true, opacity: 0, blending: T.AdditiveBlending,
        depthWrite: false, toneMapped: false
      }));
      m.visible = false; m.userData.kind = 'mote'; m.userData.live = false;
      GROUP().add(m); motes.push(m);
    }
    for (let i = 0; i < P.count; i++) {
      const m = new T.Mesh(geoD, new T.MeshBasicMaterial({
        color: P.color, transparent: true, opacity: 0, blending: T.AdditiveBlending,
        depthWrite: false, toneMapped: false
      }));
      m.visible = false; m.userData.kind = 'dot'; m.userData.live = false;
      GROUP().add(m); dots.push(m);
    }
  }

  // 聚拢中心 = 法杖杖顶能量球的世界坐标（挂相机子节点，getWorldPosition 会自动刷新矩阵）
  function orbCenter() {
    const wm = getWeaponModel();
    const orb = wm && wm.userData.staff && wm.userData.staff.orb;
    if (!orb) return null;
    orb.getWorldPosition(center);
    return center;
  }

  // ---- 法杖蓄力：粒子从四周螺旋收拢 ----
  let emitT = 0;
  function spawnMote(k) {
    const C = CP();
    const m = motes.find(o => !o.userData.live);
    if (!m) return;
    const a = rand(0, Math.PI * 2);
    m.userData.live = true;
    m.userData.ang = a;
    m.userData.spin = C.spin * rand(0.7, 1.3) * (Math.random() < 0.5 ? -1 : 1);
    m.userData.r = C.radius * rand(0.85, 1.0);
    m.userData.y0 = rand(-0.55, 0.55);
    m.userData.k = k;
    m.visible = true;
    S.spawnedCharge++;
  }

  // 蓄力中每帧调用；k=0..1 蓄力进度。内部按 emitEvery 节流，蓄得越满发射越快、粒子越亮。
  function chargeEmit(dt, k) {
    build();
    const C = CP();
    emitT += dt;
    const interval = C.emitEvery / (0.45 + 0.55 * k);
    let guard = 0;
    while (emitT >= interval && guard++ < 4) {
      emitT -= interval;
      spawnMote(k);
    }
  }

  function clearCharge() {
    emitT = 0;
    for (const m of motes) {
      if (!m.userData.live) continue;
      m.userData.live = false; m.visible = false;
      m.material.opacity = 0;
    }
  }

  // ---- 长剑挥砍：刀尖逐帧光点拖影 ----
  let dotT = 0;
  function trailEmit(dt) {
    build();
    const P = TP();
    dotT += dt;
    if (dotT < P.emitEvery) return;
    dotT = 0;
    const m = dots.find(o => !o.userData.live);
    if (!m) return;
    const p = muzzleWorld();
    m.position.copy(p);
    m.userData.live = true;
    m.userData.life = P.life;
    m.userData.max = P.life;
    m.visible = true;
    S.spawnedTrail++;
  }

  // ---- 每帧推进 ----
  function update(dt) {
    if (!built || frozen) return;
    const C = CP(), P = TP();
    // 蓄力粒子：向中心螺旋收拢，越近越淡越小，抵达 near 即回收
    for (const m of motes) {
      if (!m.userData.live) continue;
      const u = m.userData;
      const speed = 0.65 + 0.9 * u.k;                       // 蓄力越满收得越快
      u.r -= (C.radius - C.near) * speed * dt / C.life;
      u.ang += u.spin * dt;
      if (u.r <= C.near) {
        u.live = false; m.visible = false; m.material.opacity = 0;
        S.converged++;
        continue;
      }
      // 聚拢中心取当前杖头（相机/武器每帧在动），粒子相对中心布置
      const c = orbCenter();
      const cx = c ? c.x : 0, cy = c ? c.y : 0, cz = c ? c.z : -1;
      m.position.set(
        cx + Math.cos(u.ang) * u.r,
        cy + u.y0 * u.r + 0.02 * Math.sin(u.ang * 2),
        cz + Math.sin(u.ang) * u.r * 0.7
      );
      const t = (u.r - C.near) / (C.radius - C.near);       // 1→0
      m.material.opacity = 0.15 + 0.7 * t * (0.5 + 0.5 * u.k);
      m.scale.setScalar(0.5 + 0.9 * t);
      m.rotation.y += dt * 4;
      m.rotation.x += dt * 2.4;
    }
    // 拖影点：静止在采样位置，随时间变暗变小
    for (const m of dots) {
      if (!m.userData.live) continue;
      const u = m.userData;
      u.life -= dt;
      if (u.life <= 0) {
        u.live = false; m.visible = false; m.material.opacity = 0;
        continue;
      }
      const k = u.life / u.max;                             // 1→0
      m.material.opacity = 0.55 * k;
      m.scale.setScalar(0.35 + 0.65 * k);
    }
  }

  // ---- 验收探针（供 __audit 取证）----
  function stats() {
    const mv = motes.filter(m => m.userData.live);
    const dv = dots.filter(m => m.userData.live);
    return {
      charge: {
        active: mv.length, spawned: S.spawnedCharge, converged: S.converged,
        radii: mv.slice(0, 6).map(m => +m.userData.r.toFixed(3)),
        center: (orbCenter() ? [center.x, center.y, center.z].map(v => +v.toFixed(3)) : null)
      },
      trail: {
        active: dv.length, spawned: S.spawnedTrail,
        pts: dv.slice(0, 6).map(m => [m.position.x, m.position.y, m.position.z].map(v => +v.toFixed(2)))
      }
    };
  }

  // 状态计数挂在 S 上（init 时补默认值）
  const S = ctx.S;
  if (S.spawnedCharge == null) S.spawnedCharge = 0;
  if (S.converged == null) S.converged = 0;
  if (S.spawnedTrail == null) S.spawnedTrail = 0;

  // ---- 取证钩子：冻结出清晰的粒子/拖影分布（仅供截图，不改游戏默认值）----
  function forceMotes(n) {
    build(); frozen = true; clearCharge();
    const C = CP();
    const c = orbCenter();
    const cx = c ? c.x : 0, cy = c ? c.y : 0, cz = c ? c.z : -1;
    let placed = 0;
    for (const m of motes) {
      if (placed >= (n || C.count)) break;
      const u = m.userData;
      // 均匀铺在收拢路径上：角度错开、半径从 near 到 radius 分布
      u.ang = (placed / C.count) * Math.PI * 2;
      u.r = C.near + (C.radius - C.near) * (0.15 + 0.8 * (placed / C.count));
      u.y0 = Math.sin(u.ang * 1.7) * 0.5;
      u.k = 0.9; u.live = true; u.spin = 0;    // spin=0 冻结旋转，便于截图
      m.visible = true;
      m.position.set(cx + Math.cos(u.ang) * u.r, cy + u.y0 * u.r, cz + Math.sin(u.ang) * u.r * 0.7);
      const t = (u.r - C.near) / (C.radius - C.near);
      m.material.opacity = 0.25 + 0.6 * t;
      m.scale.setScalar(0.5 + 0.9 * t);
      placed++;
    }
    return placed;
  }
  function forceTrail(n) {
    build(); frozen = true;
    for (const d of dots) { d.userData.live = false; d.visible = false; d.material.opacity = 0; }
    const P = TP();
    const tip = muzzleWorld();
    let placed = 0;
    for (const m of dots) {
      if (placed >= (n || P.count)) break;
      const u = m.userData;
      const a = placed / (n || P.count);
      // 沿刀锋扫过的弧线铺开：从剑柄侧到刃尖，带一点竖直弧度
      const px = tip.x - 0.30 * (1 - a) * Math.cos(a * 1.4);
      const py = tip.y + 0.24 * Math.sin(a * Math.PI);
      const pz = tip.z - 0.12 * a;
      m.position.set(px, py, pz);
      u.live = true; u.life = u.max = P.life * (0.5 + 0.5 * (1 - a));
      m.visible = true;
      m.material.opacity = 0.65 * (1 - a * 0.7);
      m.scale.setScalar(0.6 + 0.5 * (1 - a));
      placed++;
    }
    return placed;
  }

  function unfreeze() {
    frozen = false;
    clearCharge();
    for (const d of dots) { d.userData.live = false; d.visible = false; d.material.opacity = 0; }
    return true;
  }

  return { build, chargeEmit, clearCharge, trailEmit, update, stats, forceMotes, forceTrail, unfreeze };
};
