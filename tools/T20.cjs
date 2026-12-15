// T20 · 近战挥砍验收
// 断言目标：近战武器必须有"起手→挥出→收招"的位姿曲线、镜头随刀侧倾、刀光弧带；
// 远程武器绝不能被这套动作污染；横扫要能一刀扫到多个目标。
const { run } = require("./verify.cjs");
const fs = require("fs");

const OUT = require("./_env.cjs").resolveOut("T20_近战挥砍");

run(async (p, out) => {
  let pass = 0;
  const ok = (cond, name, detail) => {
    if (!cond) throw new Error("FAIL: " + name + (detail ? " | " + detail : ""));
    pass++;
    console.log("PASS", pass, name, detail ? "| " + detail : "");
  };

  async function enterCombat() {
    for (let i = 0; i < 30; i++) {
      const st = await p.evaluate(() => {
        const a = window.__audit, S = a.raw;
        S.core.hp = 100;
        if (S.mode !== "playing") { const b = document.querySelector("#restartBtn"); if (b) b.click(); }
        return { phase: a.state().phase, mode: S.mode, draft: a.weaponDraftOpen() };
      });
      if (st.mode === "playing" && st.draft) {
        await p.evaluate(() => window.__audit.pickWeapon("rifle"));
        await p.waitForTimeout(700); continue;
      }
      if (st.mode === "playing" && st.phase === "combat") return true;
      if (st.mode === "playing" && st.phase === "upgrade") await p.evaluate(() => window.__TD.closeUpgrade());
      await p.waitForTimeout(350);
    }
    return false;
  }

  async function clearEnemies() {
    await p.evaluate(() => {
      const S = window.__audit.raw;
      for (const e of S.enemies.slice()) if (!e.dead) window.__TD.killEnemy(e);
    });
  }

  // 站定 + 摆靶子：yaw=0 → 朝向 -z（靶子放 z 更小的一侧）
  async function stage(weapon, list) {
    await p.evaluate(([id, arr]) => {
      const a = window.__audit, S = a.raw;
      S.player.pos.set(0, 1.7, 16);
      S.player.yaw = 0; S.player.pitch = 0;
      S.player.dashT = 0; S.player.dashLeft = 0; S.player.fireCd = 0;
      a.setWeapon(id);
      S.player.fireCd = 0;
      for (const [type, dx, dz] of arr) {
        const e = a.spawn(type, dx, dz);
        e.cfg = Object.assign({}, e.cfg, { speed: 0 });
        e.hp = e.maxHp = 800;
      }
    }, [weapon, list || []]);
    await p.waitForTimeout(200);
  }

  // 冻结在挥砍的某个进度，读回真实武器位姿（确定性，不受无头帧率影响）
  async function poseAt(kind, u) {
    await p.evaluate(([k, uu]) => window.__audit.swingPose(k, uu), [kind, u]);
    await p.waitForTimeout(70);
    return await p.evaluate(() => {
      const a = window.__audit, w = a.weapon(), j = a.juice().swing;
      return {
        off: j.off, roll: j.roll,
        dx: +(w.pos[0] - w.base[0]).toFixed(3),
        dy: +(w.pos[1] - w.base[1]).toFixed(3),
        dz: +(w.pos[2] - w.base[2]).toFixed(3),
        rx: +(w.rot[0] - w.baseRot[0]).toFixed(3),
        ry: +(w.rot[1] - w.baseRot[1]).toFixed(3),
        rz: +(w.rot[2] - w.baseRot[2]).toFixed(3)
      };
    });
  }

  await enterCombat();

  // ============ 【1】长剑一段：反向起手 → 正扫挥出 → 收招归位 ============
  await clearEnemies();
  await stage("longsword", [["armored", 0, 13.9]]);
  const L = {};
  for (const u of [0.10, 0.26, 0.42, 0.50, 0.75, 0.995]) L[u] = await poseAt("down", u);
  const windRx = L[0.26].off.rx, windRy = L[0.26].off.ry;
  const hitRx = L[0.50].off.rx, hitRy = L[0.50].off.ry;
  const dxHit = L[0.50].dx, dzHit = L[0.50].dz;
  const rollPeak = Math.max(...[0.26, 0.42, 0.50].map(u => Math.abs(L[u].roll)));
  const back = L[0.995];
  console.log("长剑一段位姿 =", JSON.stringify({
    windRx, windRy, hitRx, hitRy, dxHit, dzHit, rollPeak,
    end: [back.dx, back.dy, back.dz, back.rx, back.ry, back.rz] }));
  ok(windRx >= 0.25 && windRy <= -0.20, "起手把刀抬到右上（反向蓄力）", `rx=${windRx} ry=${windRy}`);
  ok(hitRx <= -0.35, "挥出时刀身往下劈", "rx@0.50=" + hitRx);
  ok(hitRy >= 0.28, "挥出后刀身扫到另一侧（真的有横向行程）", "ry@0.50=" + hitRy);
  ok(Math.abs(dxHit) >= 0.10 && Math.abs(dzHit) >= 0.15, "挥出时刀往前送出", `dx=${dxHit} dz=${dzHit}`);
  ok(rollPeak >= 0.008, "镜头随刀侧倾", "roll peak=" + rollPeak);
  // T22 起武器常驻待机呼吸（±0.01），归位断言要读挥砍自己的偏移，不能读叠加后的最终位姿
  const bOff = back.off;
  ok(Math.abs(bOff.x) + Math.abs(bOff.y) + Math.abs(bOff.z) < 0.005 &&
     Math.abs(bOff.rx) + Math.abs(bOff.ry) + Math.abs(bOff.rz) < 0.005, "收招后挥砍偏移完全归位",
     JSON.stringify(bOff));

  // 实时推进：挥砍进度必须真的会从 0 走到 1（不是冻结姿态）
  const live = await p.evaluate(async () => {
    const a = window.__audit;
    a.swingFree();
    a.raw.player.fireCd = 0;
    a.fire();
    const t0 = performance.now();
    const seen = [];
    // NET 卡适配：慢机 dt 累计慢，1.4s 墙钟只能走到 u≈0.85；放宽到 4s 只多等不少采
    while (performance.now() - t0 < 4000) {
      const j = a.juice().swing;
      seen.push({ t: +(performance.now() - t0).toFixed(0), u: j.t, arc: j.arcOn });
      if (j.t >= 0.99) break;
      await new Promise(r => setTimeout(r, 40));
    }
    return { seen: seen.slice(-4), slash: a.juice().swing.slashCount, kind: a.juice().swing.kind };
  });
  console.log("长剑实时推进 =", JSON.stringify(live));
  ok(live.seen[live.seen.length - 1].u >= 0.99, "挥砍会走完一整个周期", "last u=" + live.seen[live.seen.length - 1].u);
  ok(live.slash >= 1, "挥砍过程中真的划出刀光", "slashCount=" + live.slash);
  ok(live.seen.some(s => s.arc) || live.slash >= 1, "刀光弧带在挥砍中亮过", "arcOn=" + live.seen.map(s => s.arc).join(","));

  // ============ 【2】三段连段必须换刀路 ============
  await clearEnemies();
  await stage("longsword", [["armored", 0, 13.9]]);
  const combo = [];
  for (let i = 0; i < 3; i++) {
    combo.push(await p.evaluate(() => {
      const a = window.__audit;
      a.raw.player.fireCd = 0;
      a.fire();
      return a.juice().swing.kind;
    }));
    await p.waitForTimeout(650);
  }
  console.log("连段刀路 =", JSON.stringify(combo));
  ok(combo[0] === "down" && combo[1] === "up" && combo[2] === "wide",
    "三段连段分别走 斜劈 / 反手撩 / 横扫", combo.join("→"));

  // ============ 【3】匕首：刺击必须往前走，且不是枪式后坐 ============
  await clearEnemies();
  await stage("dagger", [["armored", 0, 13.9]]);
  const D0 = await poseAt("stab", 0.20);
  const D1 = await poseAt("stab", 0.50);
  console.log("匕首直刺 =", JSON.stringify({ wind: D0.dz, thrust: D1.dz, rx: D1.rx, ry: D1.ry }));
  ok(D1.dz <= -0.30, "刺击把刀往前送出（明显前移）", "dz@0.50=" + D1.dz);
  ok(Math.abs(D1.dz) > Math.abs(D0.dz) * 1.6, "往前送的行程远大于回抽", `wind=${D0.dz} thrust=${D1.dz}`);
  ok(Math.abs(D1.ry) <= 0.12, "刺击方向是正的（不左右乱偏）", "ry@0.50=" + D1.ry);

  // ============ 【4】链锯：高频抖动咬合，且不划弧 ============
  await clearEnemies();
  await stage("chainsaw", [["armored", 0, 14.3]]);
  const beforeSlash = await p.evaluate(() => window.__audit.juice().swing.slashCount);
  const jit = await p.evaluate(async () => {
    const a = window.__audit;
    const s0 = a.juice().swing.slashCount;
    a.swingFree();
    a.raw.player.fireCd = 0;
    a.fire();
    const arr = [];
    for (let i = 0; i < 10; i++) { arr.push(a.juice().swing.off); await new Promise(r => setTimeout(r, 45)); }
    return { arr, kind: a.juice().swing.kind, arcGain: a.juice().swing.slashCount - s0 };
  });
  const jitter = jit.arr.reduce((a, o) => Math.max(a, Math.abs(o.x), Math.abs(o.rz), Math.abs(o.rx)), 0);
  console.log("链锯 =", JSON.stringify({ kind: jit.kind, jitter, arcGain: jit.arcGain }));
  ok(jit.kind === "rev", "链锯走 rev 抖动帧", jit.kind);
  ok(jitter >= 0.006, "链锯有高频抖动（不是纹丝不动）", "jitter=" + jitter);
  ok(jit.arcGain === 0, "链锯不划刀光（它没有弧线）", "arcGain=" + jit.arcGain);

  // ============ 【5】远程武器绝不能被挥砍污染 ============
  await clearEnemies();
  await stage("rifle", [["armored", 0, 10]]);
  const rifle = await p.evaluate(async () => {
    const a = window.__audit;
    const s0 = a.juice().swing.slashCount;
    for (let i = 0; i < 3; i++) { a.raw.player.fireCd = 0; a.fire(); await new Promise(r => setTimeout(r, 90)); }
    await new Promise(r => setTimeout(r, 300));
    const j = a.juice().swing;
    return { kind: j.kind, u: j.t, arcGain: j.slashCount - s0, off: j.off };
  });
  console.log("步枪对照 =", JSON.stringify(rifle));
  ok(rifle.kind === "" && rifle.u === 1, "步枪不进入挥砍状态", JSON.stringify({ kind: rifle.kind, u: rifle.u }));
  ok(rifle.arcGain === 0, "步枪不产生刀光", "arcGain=" + rifle.arcGain);
  ok(Math.abs(rifle.off.x) + Math.abs(rifle.off.y) + Math.abs(rifle.off.z) < 0.001,
    "步枪位移偏移为 0（只有后坐）", JSON.stringify(rifle.off));

  // ============ 【6】长剑横扫：一刀扫到多个目标 ============
  await clearEnemies();
  await stage("longsword", [["armored", 0, 13.9], ["armored", 1.6, 14.2], ["armored", -1.7, 14.1]]);
  const sweep = await p.evaluate(async () => {
    const a = window.__audit, S = a.raw;
    // 波次可能在测试期间刷出新怪；只盯本次摆好的三个 armored 靶子
    const list = S.enemies.filter(e => !e.dead && e.type === "armored" &&
      Math.hypot(e.pos.x - S.player.pos.x, e.pos.z - S.player.pos.z) < 5);
    const before = list.map(e => Math.round(e.hp));
    a.raw.player.fireCd = 0;
    a.fire();
    await new Promise(r => setTimeout(r, 120));
    return { before, after: list.map(e => Math.round(e.hp)), n: list.length, hits: a.stats().hits };
  });
  console.log("横扫判定 =", JSON.stringify(sweep));
  ok(sweep.n >= 3 && sweep.before.every((v, i) => sweep.after[i] < v),
    "一刀扫到扇形内的全部目标", JSON.stringify(sweep));

  // ============ 【7】近战击退更远（重量感） ============
  const knock = await p.evaluate(async () => {
    const a = window.__audit, S = a.raw;
    for (const e of S.enemies.slice()) if (!e.dead) window.__TD.killEnemy(e);
    const e = a.spawn("armored", 0, 14.0);
    e.cfg = Object.assign({}, e.cfg, { speed: 0 });
    e.hp = e.maxHp = 900;
    a.setWeapon("longsword");
    S.player.fireCd = 0;
    a.fire();
    await new Promise(r => setTimeout(r, 80));
    return { mul: e.knockMul || 1, knockT: +(e.knockT || 0).toFixed(3) };
  });
  console.log("近战击退 =", JSON.stringify(knock));
  ok(knock.mul >= 1.5, "近战击退倍率生效", "knockMul=" + knock.mul);

  // ============ 【8】取证截图：冻结在挥出中段 + 刀光常亮 ============
  await p.evaluate(() => window.__audit.swingFree());
  async function shot(name, weapon, kind, u, arc) {
    // 清场+关面板；用"直接标记死亡"而不是 killEnemy，避免击杀冲击环在截图里炸成一团白
    await p.evaluate(() => {
      const a = window.__audit, S = a.raw;
      S.core.hp = 100;
      if (S.phase === "upgrade") window.__TD.closeUpgrade();
      for (const e of S.enemies) {
        if (e.dead) continue;
        e.dead = true;
        if (e.mesh) e.mesh.visible = false;
        if (e.proxy) e.proxy.visible = false;
      }
    });
    await p.waitForTimeout(900);
    await p.evaluate(([id, k, uu, a]) => {
      const A = window.__audit, S = A.raw;
      S.player.pos.set(0, 1.7, 22); S.player.yaw = 0; S.player.pitch = 0;
      S.player.fireCd = 0; S.player.dashT = 0;
      A.setWeapon(id);
      S.player.fireCd = 0;
      for (const [dx, dz] of [[0.15, 19.1], [-1.9, 19.6]]) {
        const e = A.spawn("armored", dx, dz);
        e.cfg = Object.assign({}, e.cfg, { speed: 0 });
        e.hp = e.maxHp = 800;
      }
      A.swingPose(k, uu);
      if (a) A.slashFreeze(k);
    }, [weapon, kind, u, arc]);
    await p.waitForTimeout(150);
    await p.screenshot({ path: out + "\\" + name });
  }
  await shot("T20_长剑_斜劈.png", "longsword", "down", 0.44, true);
  await shot("T20_长剑_横扫.png", "longsword", "wide", 0.46, true);
  await shot("T20_匕首_直刺.png", "dagger", "stab", 0.50, false);
  await shot("T20_链锯_咬合.png", "chainsaw", "rev", 0.35, false);

  await p.evaluate(() => window.__audit.swingFree());

  // 参数快照
  const cfg = await p.evaluate(() => ({ swing: window.CFG.juice.swing, cone: window.CFG.juice.cone,
    fastMelee: window.CFG.juice.fastMelee, meleeKnockMul: window.CFG.juice.meleeKnockMul }));
  fs.writeFileSync(out + "\\T20_参数快照.json", JSON.stringify({ cfg, poses: L }, null, 1));

  console.log("T20 PASS_COUNT:", pass);
}, OUT);
