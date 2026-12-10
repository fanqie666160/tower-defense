// weaponanim.js — 武器动作系统（T22 待机/换弹 · T24 检视 · T23 蓄力 · T20 挥砍/刀光）
// 从 main.js 抽出的纯表现层：只改 S.player.*Off 偏移与模型子件，不碰玩法判定。
// 依赖经工厂注入；weaponModel/camera 在 main 里晚于本工厂创建，走惰性取用。
window.createWeaponAnim = function (ctx) {
  const { S, CFG, T, V3, SFX, D, setText } = ctx;
  const WM = () => ctx.getWeaponModel();     // 当前武器模型（切枪后引用会换）
  const CAM = () => ctx.getCamera();         // 相机（挂刀光用）

  // ===== T22：战斗待机动作 =====
  // 呼吸永远在（静止时幅度很小），走动叠加步伐上下/左右摆；受击和空仓是短促脉冲。
  function updateIdleAnim(dt) {
    const p = S.player, A = CFG.anim, o = p.idleOff;
    const t = performance.now() / 1000;
    const moving = S.moving && !p.down && !p.soul;
    const amp = moving ? (S.keys['shift'] ? 1.4 : 1) : 0.35;
    o.x = moving ? Math.sin(t * A.bob.speed) * A.bob.x * amp : 0;
    o.y = Math.sin(t * A.breath.speed) * A.breath.y +
          (moving ? Math.abs(Math.sin(t * A.bob.speed)) * A.bob.y * amp : 0);
    o.rx = Math.sin(t * A.breath.speed) * A.breath.rx;
    o.ry = 0;
    o.rz = moving ? Math.sin(t * A.bob.speed) * A.bob.rz * amp : 0;
    if (p.flinchT > 0) {
      p.flinchT = Math.max(0, p.flinchT - dt);
      const k = p.flinchT / A.flinch.dur;
      o.rx += A.flinch.rx * k;
      o.ry += Math.sin(p.flinchT * 42) * A.flinch.ry * k;
      o.y -= A.flinch.drop * k;
    }
    if (p.dryT > 0) {
      p.dryT = Math.max(0, p.dryT - dt);
      const k = p.dryT / A.dry.dur;
      o.y -= A.dry.drop * k;
      o.rx += A.dry.rx * k;
    }
  }

  // ===== T22：换弹动作曲线 =====
  // u = 0→1 是整段换弹进度。四段：卸匣（枪倾斜下沉、弹匣滑出）→ 空档 →
  // 插匣（弹匣回位）→ 拉栓（枪猛地后拉一下）→ 归位。
  function reloadPose(u, o) {
    const R = CFG.anim.reload;
    let tilt = 0, drop = 0, magY = 0, magX = 0, magZ = 0, magOp = 1, bolt = 0, stage = 'start';
    if (u >= R.out[0] && u < R.out[1]) {
      stage = 'out';
      const t = (u - R.out[0]) / (R.out[1] - R.out[0]);
      tilt = R.tilt * t; drop = R.drop * t;
      magY = -R.magDrop * t; magX = R.magSide * t; magZ = R.magForward * t;
      magOp = 1 - t * 0.86;
    } else if (u >= R.pause[0] && u < R.pause[1]) {
      stage = 'pause';
      const t = (u - R.pause[0]) / (R.pause[1] - R.pause[0]);
      tilt = R.tilt; drop = R.drop * (1 - 0.12 * t);
      magY = -R.magDrop; magX = R.magSide; magZ = R.magForward; magOp = 0.14;
    } else if (u >= R.inn[0] && u < R.inn[1]) {
      stage = 'in';
      const t = (u - R.inn[0]) / (R.inn[1] - R.inn[0]);
      const e = 1 - Math.pow(1 - t, 2.2);                 // 插匣：快进慢到位
      tilt = R.tilt * (1 - e); drop = R.drop * (1 - e);
      magY = -R.magDrop * (1 - e); magX = R.magSide * (1 - e);
      magZ = R.magForward * (1 - e); magOp = 0.14 + 0.86 * e;
    } else if (u >= R.boltAt[0] && u < R.boltAt[1]) {
      stage = 'bolt';
      const t = (u - R.boltAt[0]) / (R.boltAt[1] - R.boltAt[0]);
      bolt = R.bolt * Math.sin(t * Math.PI);              // 拉一下再推回去
      tilt = R.tilt * 0.22 * (1 - t); drop = R.drop * 0.3 * (1 - t);
      magOp = 1;
    } else if (u >= R.boltAt[1]) {
      stage = 'settle';
    }
    // 侧倾是动作主体；下沉压到 35%，否则 FOV 75 下枪和弹匣会掉出屏幕底边
    o.x = -drop * 0.22; o.y = -drop * 0.35; o.z = bolt;
    o.rx = -drop * 0.34; o.ry = tilt * 0.30; o.rz = tilt;
    return { stage, magY, magX, magZ, magOp };
  }

  // T25：弹匣静止位由模型自己给出（mag.userData.rest），不再在动画里写死 -0.20/-0.12
  function magRest(m) {
    const r = (m && m.userData && m.userData.rest) || null;
    return r || { x: 0, y: -0.20, z: -0.12 };
  }

  function updateReload(dt) {
    const p = S.player, o = p.reloadOff;
    const mag = WM() && WM().userData.magazine;
    const mr = magRest(mag);
    // T33：握弹匣的左手要跟着弹匣走，否则弹匣掉下去了手还悬在原地
    const mh = WM() && WM().userData.magHand;
    const mhr = (mh && mh.userData.rest) || null;
    // 弹匣淡出 = 已经脱手，手要跟着往下垂（不然是"握着空气"）。
    // magOp 从 1 掉到 0.14 时下垂 0.22，正好把手带到画面底边；插匣时随 magOp 回升。
    const putHand = (mx, my, mz, op) => {
      if (mh && mhr) {
        const sag = (1 - (op == null ? 1 : op)) * 0.22;
        mh.position.set(mhr.x + mx, mhr.y + my - sag, mhr.z + mz);
      }
    };
    if (p.reloading <= 0) {
      if (o.x || o.y || o.z || o.rx || o.ry || o.rz) o.x = o.y = o.z = o.rx = o.ry = o.rz = 0;
      if (mag) { mag.position.set(mr.x, mr.y, mr.z); mag.material.opacity = 1; }
      putHand(0, 0, 0, 1);
      if (p.reloadStage) { p.reloadStage = ''; S.reloadStage = ''; S.reloadU = 0; }
      return;
    }
    if (S.animFreeze) return;                    // 截图冻结：保持某一帧姿态
    p.reloading = Math.max(0, p.reloading - dt);
    const dur = p.reloadDur || CFG.weapon.reload || 1.4;
    const u = Math.min(1, 1 - p.reloading / dur);
    const st = reloadPose(u, o);
    S.reloadU = u; S.reloadStage = p.reloadStage = st.stage;
    if (mag) { mag.position.set(mr.x + st.magX, mr.y + st.magY, mr.z + st.magZ); mag.material.opacity = st.magOp; }
    // 手跟 60%：完全跟着走会把手甩到枪右侧（magSide 有 30cm），不跟又像脱手。
    // 侧移压到 25%，这样是"手随弹匣往下沉"，不是"手把弹匣甩出去"。
    putHand(st.magX * 0.25, st.magY * 0.62, st.magZ * 0.55, st.magOp);
    if (st.stage !== p.reloadStageLast) {        // T23：每换一个阶段就响一次，音色按武器族分派
      if (SFX.reloadFor) SFX.reloadFor(CFG.weapon.id, st.stage);
      else {
        if (st.stage === 'in' && SFX.reloadIn) SFX.reloadIn();
        if (st.stage === 'bolt' && SFX.bolt) SFX.bolt();
      }
      p.reloadStageLast = st.stage;
    }
    if (D.reloadHint) setText(D.reloadHint, '换弹中… ' + Math.round(u * 100) + '%');
    if (p.reloading <= 0) {
      p.ammo = (CFG.weapon.mag || 0) + S.mods.magBonus;
      if (SFX.reloadFor) SFX.reloadFor(CFG.weapon.id, 'done');
      else if (SFX.reloadDone) SFX.reloadDone(); else SFX.reload();
      p.reloadStageLast = '';
    }
  }

  // ===== T24：检视动作（T 键）—— CS/TF2 式武器检视 =====
  // 把武器举到画面中央，缓缓转过两侧棱面再翻腕归位（ry 走满 2π 无缝衔接基准朝向）。
  // 任何战斗输入（开火/换弹/蓄力/冲刺/切枪）都会立即打断。
  // P12i：原来 ry 走满 2π（绕竖轴整圈翻转）—— 武器是转过来了，但挂在枪上的手也只能
  // 跟着整只手翻面，观感就是"手拧麻花"。改成侧倾主导（rz 最大 -0.78 rad ≈ 45° 看侧棱面）
  // + 小幅左右摆（ry 在 ±0.4 之间来回），既能看到枪的两侧，又不会让手翻面。
  const INSPECT_KF = [
    { t: 0.00, x: 0,     y: 0,    z: 0,     rx: 0,     ry: 0,     rz: 0 },
    { t: 0.12, x: -0.10, y: 0.07, z: -0.12, rx: -0.09, ry: 0.38,  rz: -0.40 },
    { t: 0.42, x: -0.06, y: 0.10, z: -0.16, rx: -0.24, ry: 0.06,  rz: -0.78 },
    { t: 0.68, x: -0.10, y: 0.08, z: -0.14, rx: 0.15,  ry: -0.40, rz: -0.22 },
    { t: 0.86, x: -0.04, y: 0.03, z: -0.06, rx: 0.05,  ry: -0.14, rz: -0.06 },
    { t: 1.00, x: 0,     y: 0,    z: 0,     rx: 0,     ry: 0,     rz: 0 }
  ];
  const smooth = u => u * u * (3 - 2 * u);
  function inspectPose(u, out) {
    const k = Math.max(0, Math.min(1, u));
    let a = INSPECT_KF[0], b = INSPECT_KF[INSPECT_KF.length - 1];
    for (let i = 0; i < INSPECT_KF.length - 1; i++) {
      if (k >= INSPECT_KF[i].t && k <= INSPECT_KF[i + 1].t) { a = INSPECT_KF[i]; b = INSPECT_KF[i + 1]; break; }
    }
    const f = smooth((k - a.t) / Math.max(1e-6, b.t - a.t));
    for (const key of ['x', 'y', 'z', 'rx', 'ry', 'rz']) out[key] = a[key] + (b[key] - a[key]) * f;
  }

  function startInspect() {
    const p = S.player;
    // 忙碌状态不允许检视（换弹/开火冷却/蓄力/挥砍/冲刺/倒地/灵魂态）
    if (p.reloading > 0 || p.fireCd > 0 || p.charging > 0 || p.swingT < 1 || p.dashT > 0 || p.down || p.soul) return;
    p.inspectT = (CFG.anim.inspect && CFG.anim.inspect.dur) || 2.8;
    if (SFX.inspectFor) SFX.inspectFor(CFG.weapon.id); else if (SFX.bolt) SFX.bolt();
  }

  function cancelInspect() { S.player.inspectT = 0; }

  function updateInspect(dt) {
    const p = S.player, o = p.inspectOff;
    if (p.inspectT <= 0) {
      if (o.x || o.y || o.z || o.rx || o.ry || o.rz) o.x = o.y = o.z = o.rx = o.ry = o.rz = 0;
      return;
    }
    if (S.animFreeze) return;                    // 截图冻结：保持某一帧姿态
    p.inspectT = Math.max(0, p.inspectT - dt);
    const dur = (CFG.anim.inspect && CFG.anim.inspect.dur) || 2.8;
    inspectPose(1 - p.inspectT / dur, o);        // u: 0→1 检视进度
    S.inspectU = p.inspectT > 0 ? 1 - p.inspectT / dur : 0;   // __audit 验收看这个
  }

  // ===== T23：蓄力姿态 —— 短弓拉弓 / 法杖聚能 =====
  // 弓臂、弦、箭、拉弦手在 models.js 里都是独立可动件（挂 root 不进烘焙组），
  // 这里按蓄力进度 u 算它们的位置；姿态偏移 drawOff 和挥砍/换弹一样叠加到武器基准位姿。
  const DRAW_ZERO = { x: 0, y: 0, z: 0, rx: 0, ry: 0, rz: 0 };
  const AXIS_X = new T.Vector3(1, 0, 0);
  const AXIS_Y = new T.Vector3(0, 1, 0);

  function drawPose(u, out) {
    const o = out || DRAW_ZERO;
    o.x = o.y = o.z = o.rx = o.ry = o.rz = 0;
    const k = Math.max(0, Math.min(1, u || 0));
    const id = CFG.weapon.id;
    if (id === 'shortbow' && WM() && WM().userData.bow) {
      const C = CFG.anim.draw.bow, B = WM().userData.bow;
      const draw = C.draw * k, bend = C.bend * k;
      B.upper.rotation.x = bend;
      B.lower.rotation.x = -bend;                 // 上下弓梢同时向玩家方向受压
      // T50：静止时弦扣在弦的正中（弦是弓梢到弓梢的一条直线），开始拉弓后滑到箭台一侧，
      // 箭杆贴着箭台从握把左侧穿过 —— 不会像以前那样从握把中间穿过去。
      const slide = T.MathUtils.smoothstep(k, 0.02, 0.10);
      const nock = V3(B.rest.x * slide, B.rest.y * slide, B.brace + B.pivot + draw);   // 弦扣后拉：这是"拉弓"最显眼的一处位移
      function tip(sign) {
        // 弓臂在 YZ 平面里向 +Z（射手一侧）弯，弓梢局部坐标 (0, ±limbY, brace)
        const v = V3(0, sign * B.limbY, B.brace).applyAxisAngle(AXIS_X, sign * bend);
        v.z += B.pivot; return v;
      }
      const tu = tip(1), td = tip(-1);
      function setString(mesh, a, b) {
        const d = new T.Vector3().subVectors(b, a);
        const len = Math.max(0.02, d.length());
        mesh.position.copy(a).add(b).multiplyScalar(0.5);
        mesh.quaternion.setFromUnitVectors(AXIS_Y, d.normalize());
        mesh.scale.set(1, len, 1);
      }
      setString(B.sUp, nock, tu);
      setString(B.sDn, td, nock);
      B.arrow.position.set(nock.x, nock.y, nock.z - B.tail);                    // 箭尾扣在弦扣上
      B.head.position.set(nock.x, nock.y, nock.z - B.tail - B.half - 0.045);     // 箭头接在箭杆前端
      B.hand.position.copy(nock);                                                // 拉弦手整只手跟着弦扣走
      B.hand.visible = k > 0.035;
      B.arrow.visible = B.head.visible = k > 0.10;                              // 箭要等弦扣滑到箭台一侧才出现
      o.x = C.side * k; o.z = C.push * k; o.rz = -C.tilt * k; o.y = -C.drop * k;
      o.rx = -C.drop * 0.6 * k; o.ry = -C.tilt * 0.45 * k;
      return { stage: k >= C.fullAt ? 'full' : k > 0.04 ? 'draw' : 'idle', bow: true,
        draw: +draw.toFixed(4), bend: +bend.toFixed(4), nockZ: +nock.z.toFixed(4), off: { ...o } };
    }
    if (id === 'staff' && WM() && WM().userData.staff) {
      const C = CFG.anim.draw.staff, orb = WM().userData.staff.orb;
      const scale = 0.55 + k * (1 + C.orb);
      orb.visible = k > 0.02;
      orb.scale.setScalar(scale);
      orb.material.opacity = 0.10 + 0.52 * k;
      o.z = C.push * k; o.y = -C.drop * k;
      o.rx = C.tilt * k; o.rz = -C.tilt * 0.32 * k;
      return { stage: k >= C.fullAt ? 'full' : k > 0.04 ? 'charge' : 'idle', staff: true,
        orb: +scale.toFixed(3), off: { ...o } };
    }
    return { stage: '', bow: false, staff: false, off: { ...o } };
  }

  function updateDraw(dt) {
    const p = S.player, w = CFG.weapon, o = p.drawOff;
    const R = CFG.anim.draw.release;
    if (S.releaseT > 0) {
      S.releaseT = Math.max(0, S.releaseT - dt);
      const k = 1 - S.releaseT / R.dur;
      const u = (S.releaseFrom || 0) * (1 - Math.pow(k, R.snap));  // 立刻弹回，再小幅收住
      const st = drawPose(u, o);
      S.drawU = u; S.drawStage = st.stage;
      if (S.releaseT <= 0) { S.releaseFrom = 0; drawPose(0, o); S.drawU = 0; S.drawStage = ''; }
      return;
    }
    const frozen = S.drawFreeze >= 0;
    const u = frozen ? S.drawFreeze
      : (w.kind === 'charged' && p.charging > 0 ? Math.min(1, p.charging / w.charge) : 0);
    const st = drawPose(u, o);
    S.drawU = u; S.drawStage = st.stage;
    if (frozen || u <= 0) return;
    const C = w.id === 'shortbow' ? CFG.anim.draw.bow : CFG.anim.draw.staff;
    while (S.drawStep < C.steps.length - 1 && u >= C.steps[S.drawStep + 1]) {
      S.drawStep++;
      SFX.draw(w.id, C.steps[S.drawStep]);
    }
    if (!S.drawFull && u >= C.fullAt) { S.drawFull = true; SFX.drawFull(w.id); }
  }

  function startKick(peak) {
    const p = S.player;
    p.kickT = 0;
    p.kickPeak = peak == null ? 1 : peak;
  }
  function updateKick(dt) {
    const p = S.player;
    if (p.kickT < 1) p.kickT = Math.min(1, p.kickT + dt / 0.15);   // T19：150ms 一个完整后坐周期
    const t = p.kickT;
    let v;
    if (t >= 1) v = 0;
    else if (t < 0.22) v = t / 0.22;              // 0→1 上升（40ms）
    else if (t < 0.42) v = 1.06;                  // 峰值保持 36ms：连射也能看见过冲
    else {
      const u = (t - 0.42) / 0.58;
      v = (1 - Math.pow(u, 0.7)) * 1.06;          // ease-out 回弹
      if (u > 0.86) v *= (1 - (u - 0.86) / 0.14); // 末尾收回 0
    }
    p.weaponKick = v * (p.kickPeak || 1);
    if (p.weaponKick > S.__kickPeak) S.__kickPeak = +p.weaponKick.toFixed(3);
  }

  // ===== T20：近战挥砍动作 =====
  // 武器模型原点就在握把上，绕自身原点旋转 = 以手腕为轴挥动，不用另建骨骼。
  // 轴的选择是关键：刀身沿 -Z 伸出，所以 rx（俯仰）让刀上下劈、ry（偏航）让刀左右扫；
  // rz 只是绕刀身自转（滚转），单独用看着像"转刀"，只能当腕部小动作。
  const SWING_KEY = {
    down: { wind: { x: -0.14, y: 0.02, z: 0.06, rx: 0.34, ry: -0.34, rz: 0.22 },
            hit:  { x: 0.16, y: 0.20, z: -0.26, rx: -0.40, ry: 0.42, rz: -0.30 } },
    up:   { wind: { x: -0.12, y: -0.12, z: 0.05, rx: -0.36, ry: 0.34, rz: -0.24 },
            hit:  { x: 0.14, y: 0.20, z: -0.24, rx: 0.44, ry: -0.40, rz: 0.28 } },
    wide: { wind: { x: -0.22, y: 0.04, z: 0.02, rx: 0.10, ry: 0.85, rz: 0.18 },
            hit:  { x: 0.26, y: 0.18, z: -0.24, rx: -0.14, ry: -0.95, rz: -0.22 } },
    // 匕首基准位姿自带 rot.x=0.76（刀尖朝上前方 39°），刺击必须把刀身压平到接近水平：
    // 命中帧 rx 取大负值（0.76-0.55≈0.21 → 仰角 12°；突刺 0.76-0.74≈0.02 → 仰角 1°），
    // 刀尖才会指向准星而不是继续朝天举着（旧值 rx 为正，越刺越朝天，模型像没在刺）。
    // 蓄势先把手里的匕首压平指向目标（rx 负值=刀尖下压；世界仰角 39°→21°/15°），命中帧再压到 11°/1° 并送出 0.5m：
    // 平移量在 swingPose 里还要乘 k=reach/0.26（匕首 1.38~1.77 倍），所以蓄势只给极小位移，避免刀顶到镜头前糊屏。
    stab: { wind: { x: 0.03, y: 0.01, z: 0.01, rx: -0.35, ry: 0.04, rz: 0.04 },
            hit:  { x: 0.03, y: 0.07, z: -0.42, rx: -0.55, ry: -0.10, rz: -0.02 } },
    // T48 多段打击新增（stabR=反手刺：刀从左偏架平、再横抹到正中；thrust=虚空突刺：压得最平、送出最远）
    stabR: { wind: { x: 0.02, y: 0.01, z: 0.01, rx: -0.30, ry: 0.14, rz: 0.10 },
             hit:  { x: -0.08, y: 0.07, z: -0.40, rx: -0.55, ry: -0.25, rz: 0.06 } },
    thrust:{ wind: { x: 0.03, y: 0.01, z: 0.01, rx: -0.46, ry: 0.06, rz: 0.05 },
             hit:  { x: 0.02, y: 0.05, z: -0.48, rx: -0.74, ry: -0.15, rz: -0.03 } }
  };
  const SWING_ZERO = { x: 0, y: 0, z: 0, rx: 0, ry: 0, rz: 0 };
  // T48：多段打击新增的挥砍关键帧序列（按 t=0~1 分段插值，e 是该段的到位缓动）
  //  - spin：回旋斩 —— 右起手 → 第一圈扫到左 → 快速绕回收势 → 第二圈扫到左 → 回位
  //  - rip ：撕裂 —— 推→拉→推→收 的锯割冲刺，叠加高频抖动（在 swingPose 里加）
  const SWING_SEQ = {
    spin: [
      { t: 0.00, x: 0, y: 0, z: 0, rx: 0, ry: 0, rz: 0 },
      { t: 0.16, e: 'io',  x: -0.24, y: 0.05, z: 0.04, rx: 0.10, ry: 1.20, rz: 0.30 },
      { t: 0.36, e: 'out', x: 0.26, y: 0.13, z: -0.25, rx: -0.14, ry: -1.20, rz: -0.30 },
      { t: 0.52, e: 'io',  x: -0.22, y: 0.03, z: 0.03, rx: 0.08, ry: 1.12, rz: 0.28 },
      { t: 0.70, e: 'out', x: 0.24, y: 0.15, z: -0.27, rx: -0.16, ry: -1.30, rz: -0.32 },
      { t: 1.00, e: 'out', x: 0, y: 0, z: 0, rx: 0, ry: 0, rz: 0 }
    ],
    rip: [
      { t: 0.00, x: 0, y: 0, z: 0, rx: 0, ry: 0, rz: 0 },
      { t: 0.16, e: 'out', x: 0.03, y: 0.02, z: -0.11, rx: 0.06, ry: 0.10, rz: 0.10 },
      { t: 0.36, e: 'out', x: -0.03, y: -0.02, z: 0.04, rx: -0.05, ry: -0.12, rz: -0.08 },
      { t: 0.54, e: 'out', x: 0.03, y: 0.01, z: -0.12, rx: 0.06, ry: 0.12, rz: 0.12 },
      { t: 0.74, e: 'out', x: -0.02, y: -0.01, z: -0.03, rx: -0.04, ry: -0.07, rz: -0.05 },
      { t: 1.00, e: 'out', x: 0, y: 0, z: 0, rx: 0, ry: 0, rz: 0 }
    ]
  };
  // T48：一次挥砍要亮哪几道弧光（[弧光key, 触发时刻占 dur 的比例]）；没列出的走默认 0.30 单弧
  const ARC_SCHED = {
    spin: [['spin', 0.34], ['spinB', 0.50], ['spin2', 0.69]]
  };

  function swingCfg(kind) {
    const S2 = CFG.juice.swing || {};
    return S2[kind] || S2.down || { dur: 0.3, reach: 0.26, roll: 0.03 };
  }

  function startSwing(kind) {
    const p = S.player;
    p.swingKind = kind;
    p.swingDur = swingCfg(kind).dur;
    p.swingT = 0;
    p.swingArcDone = false;
    p.swingArcAt = p.swingDur * 0.30;      // 蓄力过后刀锋才扫出去，弧光要等这一刻
    p.swingArcs = (ARC_SCHED[kind] || [[kind, 0.30]]).map(function (a) {
      return { k: a[0], at: p.swingDur * a[1], on: false };
    });
  }

  // T48：序列关键帧插值（e='out' 前端快末端顿，'io' 两端缓）
  function seqPose(seq, u, o) {
    let i = 0;
    while (i < seq.length - 2 && u > seq[i + 1].t) i++;
    const a = seq[i], b = seq[i + 1];
    let t = (u - a.t) / Math.max(1e-4, b.t - a.t);
    t = Math.max(0, Math.min(1, t));
    if (b.e === 'out') t = 1 - Math.pow(1 - t, 2.4);
    else if (b.e !== 'lin') t = t * t * (3 - 2 * t);
    o.x = a.x + (b.x - a.x) * t;
    o.y = a.y + (b.y - a.y) * t;
    o.z = a.z + (b.z - a.z) * t;
    o.rx = a.rx + (b.rx - a.rx) * t;
    o.ry = a.ry + (b.ry - a.ry) * t;
    o.rz = a.rz + (b.rz - a.rz) * t;
    return o;
  }

  // 三段插值：0~0.26 起手 / 0.26~0.50 挥出 / 0.50~1 收招
  function swingPose(kind, u, out) {
    const o = out || SWING_ZERO;
    const c = swingCfg(kind);
    if (kind === 'rev' || kind === 'revR') {
      // 链锯：不抡，只高频抖动 + 前顶（rev=推进）/ 后收（revR=回拉），像锯齿在咬合
      const t = performance.now() * 0.001;
      const dir = kind === 'revR' ? 1 : -1;                  // revR 往镜头方向收
      const push = 0.35 + 0.65 * (1 - u);
      const k = (c.reach || 0.06) / 0.06;
      o.x = Math.sin(t * 63) * (kind === 'revR' ? 0.016 : 0.010) * k;
      o.y = Math.sin(t * 47 + 1.7) * 0.012;
      o.z = dir * (c.reach || 0.06) * push;
      o.rx = Math.sin(t * 55) * 0.020 + (kind === 'revR' ? -0.06 * Math.min(1, u * 2) : 0);
      o.ry = Math.sin(t * 39) * 0.012 + (kind === 'revR' ? 0.12 * Math.min(1, u * 2) : 0);
      o.rz = Math.sin(t * 71 + 0.6) * 0.014 + (kind === 'revR' ? 0.05 * Math.min(1, u * 2) : 0);
      return o;
    }
    if (SWING_SEQ[kind]) {
      seqPose(SWING_SEQ[kind], Math.max(0, Math.min(1, u)), o);
      if (kind === 'rip') {                                  // 撕裂：锯齿高频抖动叠在锯割序列上
        const t = performance.now() * 0.001;
        o.x += Math.sin(t * 70) * 0.006;
        o.y += Math.sin(t * 53 + 1.1) * 0.007;
        o.z += Math.sin(t * 80) * 0.006;
        o.rz += Math.sin(t * 66) * 0.030;
      }
      return o;
    }
    const K = SWING_KEY[kind] || SWING_KEY.down;
    const k = (c.reach || 0.26) / 0.26;      // reach 只缩放平移，旋转手感保持不变
    let a = SWING_ZERO, b = K.wind, t, fade = 1;
    if (u < 0.26) {
      t = Math.pow(u / 0.26, 0.6);                                   // 起手：稍快，别拖
    } else if (u < 0.50) {
      a = K.wind; b = K.hit;
      t = 1 - Math.pow(1 - (u - 0.26) / 0.24, 2.4);                  // 挥出：前端极快，末端顿住
    } else {
      a = K.hit; b = SWING_ZERO;
      const e = (u - 0.50) / 0.50;
      t = 1 - Math.pow(1 - e, 0.7);                                  // 收招：ease-out 回位
      if (e > 0.86) fade = Math.max(0, 1 - (e - 0.86) / 0.14);       // 末尾强制收到 0，不留残姿
    }
    o.x = (a.x + (b.x - a.x) * t) * k * fade;
    o.y = (a.y + (b.y - a.y) * t) * k * fade;
    o.z = (a.z + (b.z - a.z) * t) * k * fade;
    o.rx = (a.rx + (b.rx - a.rx) * t) * fade;
    o.ry = (a.ry + (b.ry - a.ry) * t) * fade;
    o.rz = (a.rz + (b.rz - a.rz) * t) * fade;
    return o;
  }

  function updateSwing(dt) {
    const p = S.player, o = p.swingOff;
    if (p.swingT < 1) {
      p.swingT = Math.min(1, p.swingT + dt / (p.swingDur || 0.2));
      const tSec = p.swingT * (p.swingDur || 0.2);
      // T48：一次挥砍可能有多道弧光（回旋斩三弧），按各自时刻依次亮
      const arcs = p.swingArcs;
      if (arcs && arcs.length) {
        for (const a of arcs) {
          if (!a.on && tSec >= a.at) { a.on = true; showSlash(a.k); }
        }
        if (!p.swingArcDone && arcs.every(a => a.on)) p.swingArcDone = true;
      } else if (!p.swingArcDone && tSec >= p.swingArcAt) {
        p.swingArcDone = true;
        showSlash(p.swingKind);
      }
      swingPose(p.swingKind, p.swingT, o);
    } else if (o.x || o.y || o.z || o.rx || o.ry || o.rz) {
      o.x = o.y = o.z = o.rx = o.ry = o.rz = 0;
    }
    // 镜头跟着刀走：横斩往哪边扫，镜头就往哪边侧倾一点（链锯只抖不侧倾）
    const kb = p.swingKind === 'rev' || p.swingKind === 'revR' ? 0 : o.ry;
    S.swingRoll = kb * swingCfg(p.swingKind).roll * 2.2;
  }

  // 屏幕弧光：挂在相机上（永远贴眼位），RingGeometry 取一段圆弧 = 一道刀光
  let slashRig = null;
  // 刀光是一条细弧带，不是大圆环：半径压小、带宽收窄，位置偏向持械侧，才不会糊成一片雾。
  // center 决定弧带在屏幕上的基准朝向（π/2=正上方，0=右侧），rot0→rot1 是扫过去的动画。
  const SLASH_ARCS = {
    down: { inner: 0.24, outer: 0.34, theta: 1.35, center: Math.PI / 2, dy: 0.02, rot0: 0.85, rot1: -0.95, scale: 0.95, life: 0.16, band: 0.20 },
    up:   { inner: 0.24, outer: 0.34, theta: 1.35, center: Math.PI / 2, dy: 0.02, rot0: -0.85, rot1: 0.95, scale: 0.95, life: 0.16, band: 0.20 },
    wide: { inner: 0.24, outer: 0.35, theta: 1.95, center: 0.15, dy: -0.02, rot0: 1.45, rot1: -0.95, scale: 0.92, life: 0.19, band: 0.22 },
    stab: { inner: 0.13, outer: 0.20, theta: 0.62, center: -0.40, dy: 0.00, rot0: 0.35, rot1: -0.25, scale: 1.00, life: 0.10, band: 0.16 },
    // T48 多段打击新增弧光
    spin:  { inner: 0.22, outer: 0.36, theta: 2.25, center: 0.08, dy: 0.00, rot0: 1.60, rot1: -1.10, scale: 0.98, life: 0.20, band: 0.26 },  // 回旋斩第一圈
    spinB: { inner: 0.26, outer: 0.36, theta: 1.70, center: 0.10, dy: 0.05, rot0: -1.15, rot1: 1.25, scale: 0.90, life: 0.13, band: 0.15 },  // 绕回收势（淡）
    spin2: { inner: 0.20, outer: 0.37, theta: 2.45, center: 0.06, dy: -0.01, rot0: 1.70, rot1: -1.20, scale: 1.04, life: 0.24, band: 0.30 },  // 回旋斩第二圈（更大更亮）
    stabR: { inner: 0.13, outer: 0.20, theta: 0.62, center: 0.40, dy: 0.00, rot0: -0.35, rot1: 0.25, scale: 1.00, life: 0.10, band: 0.16 },  // 反手刺（stab 镜像）
    thrust:{ inner: 0.11, outer: 0.20, theta: 0.78, center: -0.34, dy: 0.01, rot0: 0.30, rot1: -0.32, scale: 1.08, life: 0.15, band: 0.24 }   // 虚空突刺
  };

  function buildSlashRig() {
    slashRig = new T.Group();
    slashRig.position.set(0.20, -0.10, -0.86);
    CAM().add(slashRig);
    for (const key of Object.keys(SLASH_ARCS)) {
      const c = SLASH_ARCS[key];
      const g = new T.Group();
      const th0 = c.center - c.theta / 2;
      const band = new T.Mesh(
        new T.RingGeometry(c.inner, c.outer, 40, 1, th0, c.theta),
        new T.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0,
          blending: T.AdditiveBlending, depthWrite: false, depthTest: false, toneMapped: false, side: T.DoubleSide })
      );
      const rim = new T.Mesh(
        new T.RingGeometry(c.outer - 0.010, c.outer + 0.003, 40, 1, th0, c.theta),
        new T.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0,
          blending: T.AdditiveBlending, depthWrite: false, depthTest: false, toneMapped: false, side: T.DoubleSide })
      );
      band.renderOrder = 900; rim.renderOrder = 901;
      band.userData.own = true; rim.userData.own = true;
      g.add(band); g.add(rim);
      g.visible = false;
      g.userData = { key, cfg: c, band, rim, matB: band.material, matR: rim.material };
      slashRig.add(g);
    }
  }

  function showSlash(kind) {
    if (!slashRig) return;
    const c = SLASH_ARCS[kind];
    if (!c) return;                          // 链锯没有弧光
    const g = slashRig.children.find(o => o.userData.key === kind);
    if (!g || !WM()) return;
    const w = CFG.weapon;
    const col = new T.Color(w && w.color ? w.color : 0xdfefff).lerp(new T.Color(0xffffff), 0.55);
    g.userData.matB.color.copy(col);
    g.userData.matR.color.setHex(0xffffff);
    // 刀光的圆心必须是握把、半径必须等于刃尖在屏幕上的张角半径，否则永远对不上刀锋轨迹。
    // 关键：不能用 3D 距离，刀尖比握把远得多，投影到 z=-0.86 平面才是屏幕上看到的那段长度。
    WM().updateMatrixWorld();
    const PLANE = 0.86;
    const tip = CAM().worldToLocal(WM().localToWorld(V3(0, 0, muzzleZ())));
    const kt = PLANE / Math.max(0.05, -tip.z);
    const gz = Math.max(0.05, -WM().position.z);
    const kg = PLANE / gz;
    const cx = WM().position.x * kg, cy = WM().position.y * kg;
    const r = Math.max(0.08, Math.hypot(tip.x * kt - cx, tip.y * kt - cy));
    const u = g.userData;
    // 圆心往画面中心收 20%、半径封顶：刀挥到边缘时刀光不能整块跑出屏外
    const u_base = Math.min(1.05, Math.max(0.5, r / ((c.inner + c.outer) / 2)));
    u.base = u_base;
    slashRig.position.set(
      Math.max(-0.5, Math.min(0.5, cx * 0.8)),
      Math.max(-0.42, Math.min(0.32, cy * 0.8 + c.dy)),
      -PLANE);
    g.visible = true;
    g.rotation.z = c.rot0;
    g.scale.setScalar(u.base * c.scale);
    u.life = c.life;
    u.max = c.life;
    u.hold = false;
    S.slashCount++;
  }

  function muzzleZ() {
    const mz = WM() && WM().userData.muzzle;
    return mz ? mz.z : -1.2;
  }

  function updateSlash(dt) {
    if (!slashRig) return;
    for (const g of slashRig.children) {
      if (!g.visible) continue;
      const u = g.userData, c = u.cfg;
      if (u.hold) {
        u.matB.opacity = c.band;
        u.matR.opacity = 0.62;
        continue;
      }
      u.life -= dt;
      if (u.life <= 0) {
        g.visible = false; u.matB.opacity = 0; u.matR.opacity = 0; continue;
      }
      const k = u.life / u.max;                  // 1 → 0
      const p = 1 - k;                           // 0 → 1
      g.rotation.z = c.rot0 + (c.rot1 - c.rot0) * p;
      g.scale.setScalar(u.base * (1 + p * 0.14) * c.scale);
      u.matB.opacity = c.band * Math.pow(k, 1.4);
      u.matR.opacity = 0.62 * Math.pow(k, 1.8);
    }
  }


  return {
    updateIdleAnim, reloadPose, magRest, updateReload,
    inspectPose, startInspect, cancelInspect, updateInspect,
    drawPose, updateDraw,
    startKick, updateKick,
    swingCfg, startSwing, swingPose, updateSwing,
    buildSlashRig, showSlash, muzzleZ, updateSlash,
    slashRig: () => slashRig                 // main 的 __audit 取证钩子要查弧光可见性
  };
};
