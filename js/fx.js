// fx.js — 特效对象池（零 GC 尖峰）：beam / ring / spark / sparkDir / arrow / shell / update
// 从 main.js 抽出的纯表现层。对象池一次性 init(70)，运行期零 new。
window.createFx = function (ctx) {
  const { T, V3, rand, CFG } = ctx;
  const GROUP = () => ctx.getFxGroup();   // fxGroup 在 initRenderer 里创建，走惰性取用

  const FX = {
    pool: [], active: [],
    init(n) {
      for (let i = 0; i < n; i++) {
        const beam = new T.Mesh(
          new T.CylinderGeometry(0.035, 0.035, 1, 4),
          new T.MeshBasicMaterial({ color: 0xffd27f, transparent: true, opacity: 0.9, depthWrite: false })
        );
        beam.visible = false; beam.userData.kind = 'beam';
        GROUP().add(beam); this.pool.push(beam);
        const ring = new T.Mesh(
          new T.RingGeometry(0.7, 1, 16),
          new T.MeshBasicMaterial({ color: 0xff8844, transparent: true, opacity: 0.8, side: T.DoubleSide, depthWrite: false })
        );
        ring.rotation.x = -Math.PI / 2; ring.visible = false; ring.userData.kind = 'ring';
        GROUP().add(ring); this.pool.push(ring);
        const spark = new T.Mesh(
          new T.BoxGeometry(0.14, 0.14, 0.14),
          new T.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9, depthWrite: false })
        );
        spark.visible = false; spark.userData.kind = 'spark';
        GROUP().add(spark); this.pool.push(spark);
        // T23：步枪抛壳 + 短弓箭矢。同样进池，切武器/连射都不产生 GC 尖峰。
        const arrow = new T.Mesh(
          new T.CylinderGeometry(0.012, 0.012, 1, 4),
          new T.MeshBasicMaterial({ color: 0xc7ffb0, transparent: true, opacity: 0.95, depthWrite: false })
        );
        arrow.visible = false; arrow.userData.kind = 'arrow';
        GROUP().add(arrow); this.pool.push(arrow);
        const shell = new T.Mesh(
          new T.BoxGeometry(0.022, 0.022, 0.042),
          new T.MeshBasicMaterial({ color: 0xffcf6a, transparent: true, opacity: 0.95, depthWrite: false })
        );
        shell.visible = false; shell.userData.kind = 'shell';
        GROUP().add(shell); this.pool.push(shell);
      }
    },
    get(kind) {
      for (const o of this.pool) {
        if (o.userData.kind === kind && !o.visible) { o.visible = true; this.active.push(o); return o; }
      }
      return null;
    },
    beam(a, b, color) {
      const m = this.get('beam'); if (!m) return;
      const d = new T.Vector3().subVectors(b, a);
      const len = d.length(); if (len < 0.01) { m.visible = false; return; }
      m.position.copy(a).add(b).multiplyScalar(0.5);
      m.quaternion.setFromUnitVectors(V3(0, 1, 0), d.normalize());
      m.scale.set(1, len, 1);
      m.material.color.setHex(color || 0xffd27f);
      m.material.opacity = 0.9;
      m.userData.life = 0.09; m.userData.max = 0.09; m.userData.baseScale = len;
    },
    ring(pos, radius, color, life) {
      const m = this.get('ring'); if (!m) return;
      m.position.copy(pos); m.position.y += 0.12;
      m.scale.setScalar(radius);
      m.material.color.setHex(color || 0xff8844);
      m.material.opacity = 0.85;
      m.userData.life = life || 0.4; m.userData.max = life || 0.4; m.userData.baseScale = radius;
    },
    spark(pos, color, n, tag) {
      for (let i = 0; i < (n || 4); i++) {
        const m = this.get('spark'); if (!m) return;
        m.position.copy(pos);
        m.material.color.setHex(color || 0xffffff);
        m.material.opacity = 0.9;
        m.userData.vel = V3(rand(-2.5, 2.5), rand(1, 4), rand(-2.5, 2.5));
        m.userData.life = rand(0.3, 0.55); m.userData.max = 0.55;
        m.userData.tag = tag || null;      // P6：冒烟粒子打 tag，验收按 tag 计数
      }
    },
    // T23：箭矢从弓口飞向落点（伤害即时结算，视觉只负责"箭真的射出去了"）
    arrow(a, b, color, life) {
      const m = this.get('arrow'); if (!m) return;
      const d = new T.Vector3().subVectors(b, a);
      if (d.lengthSq() < 0.0001) { m.visible = false; return; }
      m.quaternion.setFromUnitVectors(V3(0, 1, 0), d.clone().normalize());
      m.scale.set(1, 0.55, 1);
      m.material.color.setHex(color || 0xc7ffb0);
      m.material.opacity = 0.95;
      m.userData.from = a.clone(); m.userData.to = b.clone();
      m.userData.life = life || 0.12; m.userData.max = life || 0.12;
    },
    // T23：黄铜弹壳向右后方弹出并翻滚落地，是连射武器独有的节奏反馈
    shell(pos, right, color) {
      const m = this.get('shell'); if (!m) return;
      const E = CFG.juice.eject;
      m.position.copy(pos);
      m.rotation.set(0, 0, 0);
      m.material.color.setHex(color || E.color);
      m.material.opacity = 0.95;
      m.userData.vel = V3(right.x * E.speed + rand(-0.3, 0.3), rand(0.8, 1.8), right.z * E.speed + rand(-0.2, 0.8));
      m.userData.spin = rand(-14, 14);
      m.userData.life = E.life; m.userData.max = E.life;
    },
    // T16B J6：沿命中法线反向飞散的火星（比随机四散更像"打中了"）
    sparkDir(pos, color, n, dir) {
      const d = dir || V3(0, 1, 0);
      for (let i = 0; i < (n || 8); i++) {
        const m = this.get('spark'); if (!m) break;
        m.position.copy(pos);
        m.material.color.setHex(color || 0xffffff);
        m.material.opacity = 0.95;
        m.scale.setScalar(rand(0.45, 1.0));
        const sp = rand(1.6, 3.4);
        m.userData.vel = V3(
          d.x * sp + rand(-1.1, 1.1),
          d.y * sp + rand(0.6, 2.2),
          d.z * sp + rand(-1.1, 1.1)
        );
        m.userData.life = rand(0.14, 0.22); m.userData.max = 0.22;
      }
    },
    update(dt) {
      for (let i = this.active.length - 1; i >= 0; i--) {
        const m = this.active[i];
        m.userData.life -= dt;
        if (m.userData.life <= 0) {
          m.visible = false; this.active.splice(i, 1); continue;
        }
        const k = m.userData.life / m.userData.max;
        m.material.opacity = k * 0.9;
        if (m.userData.kind === 'ring') m.scale.setScalar(m.userData.baseScale * (1 + (1 - k) * 0.8));
        else if (m.userData.kind === 'spark') {
          m.position.addScaledVector(m.userData.vel, dt);
          m.userData.vel.y -= 8 * dt;
        } else if (m.userData.kind === 'arrow') {
          const t = Math.min(1, 1 - k);
          m.position.lerpVectors(m.userData.from, m.userData.to, t);
        } else if (m.userData.kind === 'shell') {
          m.position.addScaledVector(m.userData.vel, dt);
          m.userData.vel.y -= 9 * dt;
          m.rotation.z += (m.userData.spin || 0) * dt;
        }
      }
    }
  };


  return FX;
};
