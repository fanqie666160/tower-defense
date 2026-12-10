/* P6 · 塔状态可视化：3D 血条 / 过载冒烟 / 休眠灰化（+光束粗细在 js/link.js）
 * 抽成独立文件：main.js 只剩 38 行余量，血条+灰化+冒烟写进去必破 5200 线（手册新增强制规则）。
 *
 * 血条（省 DC，手册 6.2）：
 *   一个 InstancedMesh 承载全场血条——每个塔占两个实例（背景条 + 前景条），
 *   instanceColor 区分底/前景与血量颜色。每帧只更新 instanceMatrix / instanceColor，不重建几何。
 *   → 整场只加 1 个 draw call。
 *   billboard：每帧把实例四元数设为相机四元数；血条世界宽度按距离换算目标像素数
 *   （近大远小，最小 6px——pxPerM 控制），前景条按 hp/maxHp 缩放并锚定左端。
 *
 * 过载冒烟：tw.rateBonusT > 0（共振满充攻速×2 / 过热同步 ×1.5，都是 3 秒级状态）
 *   时塔顶持续冒灰粒子，复用 FX 粒子池（spark 加 tag），过载结束 0.55s 内自然归零。
 *
 * 休眠灰化：超上限放的塔 dormant=true——整体压暗到 40%。塔的 mesh 材质是全局共享
 *   vmat（改 material.color 会染全场），所以照 enemyMats 的懒克隆模式：第一次灰化时
 *   逐材质 clone 并存原色，唤醒时恢复。休眠塔不攻击、不连线（link.js canLink 排除），
 *   上限提升（买塔位）或有塔被拆、活跃数 < 上限时自动唤醒并重建连线。
 */
window.createTowerVis = function (ctx) {
  const { S, CFG, T, FX, toast, countTowers, playerTowerLimit, LinkSystem, getScene, getCamera } = ctx;
  const C = CFG.towerVis;
  const MAX_TOWER = 24;                       // 实例上限（当前塔位 5 + 加购，24 够用）

  // ---------- 3D 血条：1 个 InstancedMesh = 1 DC ----------
  // 工厂创建时 scene 还没 init（照 camera 的处理走惰性挂载），首帧 update 时再 add
  const barGeo = new T.PlaneGeometry(1, 1);
  const barMat = new T.MeshBasicMaterial({ transparent: false, side: T.DoubleSide, depthWrite: false, toneMapped: false });
  const bars = new T.InstancedMesh(barGeo, barMat, MAX_TOWER * 2);
  bars.instanceMatrix.setUsage(T.DynamicDrawUsage);
  bars.frustumCulled = false;
  bars.instanceColor = new T.InstancedBufferAttribute(new Float32Array(MAX_TOWER * 2 * 3), 3);
  let added = false;

  const dummy = new T.Object3D();
  const camQ = new T.Quaternion();
  const rightV = new T.Vector3();
  const tmpColor = new T.Color();

  let visible = true;

  function ratioColor(r, dormant) {
    if (dormant) return C.barColor.dormant;
    return r > 0.6 ? C.barColor.hi : r > 0.3 ? C.barColor.mid : C.barColor.lo;
  }

  function hideInstance(i) {
    dummy.position.set(0, -999, 0);
    dummy.quaternion.identity();
    dummy.scale.set(0.0001, 0.0001, 0.0001);
    dummy.updateMatrix();
    bars.setMatrixAt(i, dummy.matrix);
  }

  function update(dt) {
    if (!added) { const sc = getScene && getScene(); if (!sc) return; sc.add(bars); added = true; }
    wakeDormantTowers();
    smoke(dt);
    drawBars();
    bars.instanceMatrix.needsUpdate = true;
    bars.instanceColor.needsUpdate = true;
  }

  function drawBars() {
    if (!visible) return;
    const camera = getCamera();
    if (!camera) return;
    camQ.copy(camera.quaternion);
    rightV.set(1, 0, 0).applyQuaternion(camQ);

    const list = S.towers.filter(t => !t.dead);
    let slot = 0;
    for (const tw of list) {
      if (slot + 2 > MAX_TOWER * 2) break;       // 实例用尽就不再画（防御，正常塔数远小于上限）
      const ratio = Math.max(0, Math.min(1, tw.hp / tw.maxHp));
      // 距离 → 目标像素 → 世界宽度（近大远小，最小 6px 可见）
      const dist = camera.position.distanceTo(tw.pos);
      const px = Math.max(C.bar.pxFar, Math.min(C.bar.pxNear, dist * C.bar.pxPerM));
      const worldPerPx = (2 * dist * Math.tan((camera.fov || 75) * Math.PI / 360)) / (window.innerHeight || 720);
      const w = Math.max(0.05, px * worldPerPx);
      const h = w * (C.bar.h / C.bar.w);
      const y = tw.pos.y * 0 + C.bar.y;

      // 背景条（暗底）
      dummy.position.set(tw.pos.x, y, tw.pos.z);
      dummy.quaternion.copy(camQ);
      dummy.scale.set(w, h, 1);
      dummy.updateMatrix();
      bars.setMatrixAt(slot, dummy.matrix);
      tmpColor.setHex(C.barColor.bg);
      bars.setColorAt(slot, tmpColor);

      // 前景条：按 ratio 缩放，锚定左端（中心随宽度左移），颜色随血量绿→黄→红
      const fgW = Math.max(0.001, w * ratio);
      dummy.position.copy(rightV).multiplyScalar((fgW - w) / 2).add(
        new T.Vector3(tw.pos.x, y, tw.pos.z));
      dummy.quaternion.copy(camQ);
      dummy.scale.set(fgW, h, 1);
      dummy.updateMatrix();
      bars.setMatrixAt(slot + 1, dummy.matrix);
      tmpColor.setHex(ratioColor(ratio, tw.dormant));
      bars.setColorAt(slot + 1, tmpColor);
      slot += 2;
    }
    for (let i = slot; i < MAX_TOWER * 2; i++) hideInstance(i);
  }

  // ---------- 过载冒烟：攻速加成状态（rateBonusT > 0）时塔顶冒灰烟 ----------
  function smoke(dt) {
    for (const tw of S.towers) {
      if (tw.dead || tw.dormant) continue;
      if (!(tw.rateBonusT > 0)) { tw.smokeAcc = 0; continue; }
      tw.smokeAcc = (tw.smokeAcc || 0) - dt;
      if (tw.smokeAcc <= 0) {
        tw.smokeAcc = C.smoke.interval;
        FX.spark(tw.pos.clone().setY(tw.pos.y + 1.9), C.smoke.color, 2, 'smoke');
      }
    }
  }

  function smokeCount() {
    let n = 0;
    for (const o of FX.active) {
      if (o.visible && o.userData.kind === 'spark' && o.userData.tag === 'smoke') n++;
    }
    return n;
  }

  // ---------- 休眠灰化 ----------
  // 塔的 makeTower 走 collapseInto：颜色烘在【顶点色】里、材质是全局共享 vmat——
  // 改 material.color 会把全场的塔/敌人/武器一起染灰，必须改几何的 color attribute。
  // 首次灰化时把原顶点色数组备份到 userData，唤醒时原样恢复。
  function dimTower(tw, on) {
    tw.mesh.traverse(o => {
      if (!o.isMesh || !o.geometry || !o.geometry.attributes.color) return;
      const attr = o.geometry.attributes.color;
      if (on) {
        if (!o.userData.__origColor) o.userData.__origColor = attr.array.slice();
        const arr = attr.array, orig = o.userData.__origColor;
        for (let i = 0; i < arr.length; i++) arr[i] = orig[i] * C.dormant.dim;
      } else if (o.userData.__origColor) {
        attr.array.set(o.userData.__origColor);
      }
      attr.needsUpdate = true;
    });
  }

  function setDormant(tw, on) {
    if (!tw || tw.dead) return;
    tw.dormant = on;
    // placeTower 建塔时 dormant 已在字面量里置好，这里用 __dimmed 单独追踪视觉，
    // 避免 dormant===on 的短路把灰显吞掉
    if (!!tw.__dimmed === on) return;
    tw.__dimmed = on;
    dimTower(tw, on);
    if (on) { tw.links = []; tw.linkBonus = 0; }
    else if (window.LinkSystem && getScene && getScene()) LinkSystem.rebuild(S.towers, getScene(), T, CFG, S);
  }

  // 活跃塔数 < 上限 → 按放置顺序唤醒休眠塔（买塔位 / 有塔被拆后自动生效）
  function wakeDormantTowers() {
    const dormant = S.towers.filter(t => !t.dead && t.dormant && t.owner === 'player');
    if (!dormant.length) return;
    let active = countTowers('player') - dormant.length;
    const limit = playerTowerLimit();
    for (const t of dormant) {
      if (active >= limit) break;
      setDormant(t, false);
      FX.ring(t.pos, 1.6, 0x7ff0b8, 0.5);
      toast(((t.cfg && t.cfg.name) || '塔') + ' 已唤醒', 1200);
      active++;
    }
  }

  // ---------- 验收钩子 ----------
  function towerVisual(i) {
    const list = S.towers.filter(t => !t.dead);
    const tw = list[i];
    if (!tw) return null;
    const st = LinkSystem.stats();
    const near = (p, x, z) => Math.abs(p.x - x) < 0.5 && Math.abs(p.z - z) < 0.5;
    const beam = st.find(s => (near(tw.pos, s.ax, s.az) && list.some(t => !t.dead &&
        Math.abs(t.pos.x - s.bx) < 0.5 && Math.abs(t.pos.z - s.bz) < 0.5)) ||
      (near(tw.pos, s.bx, s.bz) && list.some(t => !t.dead &&
        Math.abs(t.pos.x - s.ax) < 0.5 && Math.abs(t.pos.z - s.az) < 0.5)));
    return {
      hpBar: visible, ratio: +(tw.hp / tw.maxHp).toFixed(3),
      dormant: !!tw.dormant, beamW: beam ? beam.radius : 0
    };
  }

  function setVisible(on) {
    visible = on;
    bars.visible = on;             // 关掉就整个 InstancedMesh 不渲染（DC 对比验收用）
    if (!on) {
      for (let i = 0; i < MAX_TOWER * 2; i++) hideInstance(i);
      bars.instanceMatrix.needsUpdate = true;
    }
  }
  function isVisible() { return visible; }

  return { update, setDormant, smokeCount, towerVisual, setVisible, isVisible };
};
