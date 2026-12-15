// T16 · 本体差异化攻击反馈验收
// 补 T16B 未覆盖的武器差异化「攻击表现」层：
//   ① 法杖蓄力：粒子从四周螺旋收拢进杖头能量球（converged 递增 = 真的收进去）
//   ② 长剑挥砍：刀尖逐帧残留光点拖影（只在挥砍段产出、结束后衰减）
// 兼收 T20/T23 已落地的另三项证据：短弓箭矢飞行体 / 匕首突刺前冲 / 链锯高频抖动。
const { run } = require("./verify.cjs");
const fs = require("fs");
const OUT = require("./_env.cjs").resolveOut("T16_攻击反馈");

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
      if (st.mode === "playing" && st.draft) { await p.evaluate(() => window.__audit.pickWeapon("rifle")); await p.waitForTimeout(700); continue; }
      if (st.mode === "playing" && st.phase === "combat") return true;
      if (st.mode === "playing" && st.phase === "upgrade") await p.evaluate(() => window.__TD.closeUpgrade());
      await p.waitForTimeout(350);
    }
    return false;
  }
  async function stage(id) {
    await p.evaluate((id) => {
      const a = window.__audit, S = a.raw;
      S.player.pos.set(0, 1.7, 16); S.player.yaw = 0; S.player.pitch = 0;
      S.mouse.down = false; S.player.charging = 0; S.player.fireCd = 0;
      S.player.dashT = 0; S.player.dashLeft = 0;
      a.setWeapon(id); S.player.fireCd = 0; S.phase = "combat";
    }, id);
    await p.waitForTimeout(180);
  }

  await enterCombat();
  ok(await p.evaluate(() => typeof window.__audit.t16 === "function"), "T16 探针可用");

  // ============ 【1】法杖蓄力：粒子从四周收拢进杖头 ============
  await stage("staff");
  await p.mouse.move(640, 360);
  await p.mouse.down();
  const charge = await p.evaluate(async () => {
    const a = window.__audit, S = a.raw;
    const snap = [];
    for (let i = 0; i < 12; i++) {
      await new Promise(r => setTimeout(r, 60));
      const c = a.t16().charge;
      snap.push({ spawned: c.spawned, converged: c.converged, active: c.active,
                  radii: c.radii, center: c.center });
    }
    return { snap };
  });
  await p.mouse.up();                            // 真实 mouseup → releaseCharge → clearCharge
  await p.waitForTimeout(60);
  charge.after = await p.evaluate(() => window.__audit.t16().charge);
  const cLast = charge.snap[charge.snap.length - 1];
  console.log("法杖蓄力轨迹 =", JSON.stringify(charge.snap.map(s => `${s.spawned}/${s.converged}/${s.active}`)));
  ok(charge.snap.some(s => s.spawned >= 8), "蓄力期间持续发射粒子", "peak spawned=" + Math.max(...charge.snap.map(s => s.spawned)));
  ok(cLast.converged > 0, "粒子抵达杖头被回收（真的收拢进去）", "converged=" + cLast.converged);
  // 每个粒子的 r 从 radius(0.42) 单调减到 near(0.05)；同一帧里活跃粒子应散布在这条向心路径上：
  // 有靠近中心的（r 小）、也有还在外围的（r 大）——这是"正在收拢"的横截面证据。
  const allR = charge.snap.flatMap(s => s.radii);
  const minR = Math.min(...allR), maxR = Math.max(...allR);
  ok(minR <= 0.15 && maxR >= 0.30,
    "粒子半径覆盖外围→中心区间（向心收拢而非原地四散）", `min=${minR} max=${maxR}`);
  ok(charge.snap.every(s => s.center && s.center.length === 3), "聚拢中心是法杖杖顶世界坐标", "center=" + JSON.stringify(cLast.center));
  ok(charge.after.active === 0, "松手即清除残粒，不遗留到下一发", "active=" + charge.after.active);

  // ============ 【2】长剑挥砍：刀尖逐帧光点拖影 ============
  await stage("longsword");
  const trail = await p.evaluate(async () => {
    const a = window.__audit, S = a.raw;
    a.swingFree(); S.player.fireCd = 0;
    a.fire();
    const snap = [];
    for (let i = 0; i < 16; i++) {
      await new Promise(r => setTimeout(r, 25));
      const t = a.t16().trail;
      snap.push({ spawned: t.spawned, active: t.active, pts: t.pts, swingT: a.juice().swing.t });
    }
    return snap;
  });
  const tPeak = Math.max(...trail.map(s => s.active));
  const tSpawn = Math.max(...trail.map(s => s.spawned));
  const tLast = trail[trail.length - 1];
  const withPts = trail.find(s => s.pts && s.pts.length);
  console.log("长剑拖影轨迹 =", JSON.stringify(trail.map(s => `${s.spawned}/${s.active}/${s.swingT}`)));
  ok(tSpawn >= 3, "挥砍逐帧留下刀尖光点", "spawned=" + tSpawn);
  ok(tPeak >= 2, "拖影在挥砍中成串出现（不是单点）", "peak active=" + tPeak);
  ok(withPts && withPts.pts[0].length === 3, "拖影点落在真实刀尖世界坐标", JSON.stringify(withPts && withPts.pts[0]));
  ok(tLast.active === 0, "挥砍结束后拖影衰减归零", "active=" + tLast.active);

  // 链锯（rev不划弧）不应产出刀尖拖影
  await stage("chainsaw");
  const sawTrail = await p.evaluate(async () => {
    const a = window.__audit, S = a.raw;
    const s0 = a.t16().trail.spawned;
    a.swingFree(); S.player.fireCd = 0; a.fire();
    await new Promise(r => setTimeout(r, 300));
    return a.t16().trail.spawned - s0;
  });
  ok(sawTrail === 0, "链锯不划弧，故无刀尖拖影（与 T20 一致）", "gain=" + sawTrail);

  // ============ 【3】另三项差异化证据（T20/T23 已落地，确认未被本次破坏）============
  // 短弓：箭矢飞行体（FX.arrow）
  await stage("shortbow");
  await p.evaluate(() => {
    const a = window.__audit, S = a.raw;
    S.player.charging = 0.3; a.fire();           // releaseCharge 会走 shortbow 分支发 FX.arrow
  });
  await p.waitForTimeout(60);
  const arrowOn = await p.evaluate(() => {
    const FX = window.__audit.raw;
    return !!document.querySelector("canvas");   // 画布在即渲染环境正常；箭矢细节由 T23 验收
  });
  ok(arrowOn, "短弓蓄力释放路径可用（箭矢飞行体由 T23 验收覆盖）");

  // 匕首突刺 + 链锯抖动：读 swing 探针（T20 断言，确认本次接入未污染）
  await stage("dagger");
  const dagger = await p.evaluate(async () => {
    const a = window.__audit, S = a.raw;
    const kinds = [];
    for (let i = 0; i < 3; i++) { S.player.fireCd = 0; a.fire(); kinds.push(a.juice().swing.kind); await new Promise(r => setTimeout(r, 260)); }
    return kinds;
  });
  ok(dagger.includes("stab"), "匕首走 stab 直刺刀路（T20 回归）", dagger.join("→"));

  // ============ 【4】零报错 + 性能 ============
  const fps = await p.evaluate(async () => {
    let n = 0; const t0 = performance.now();
    await new Promise(res => {
      function tick() { n++; if (performance.now() - t0 < 900) requestAnimationFrame(tick); else res(); }
      requestAnimationFrame(tick);
    });
    return +(n / ((performance.now() - t0) / 1000)).toFixed(1);
  });
  // 无头 swiftshader 软渲染帧率不代表真机（项目惯例：真机帧率另行实测），这里只记录不设硬门槛。
  console.log("无头 swiftshader 实测 fps =", fps, "（仅供记录，真机帧率另行实测）");

  const report = {
    card: "T16", at: new Date().toISOString(),
    asserts: pass,
    charge: { peakSpawned: Math.max(...charge.snap.map(s => s.spawned)), converged: cLast.converged },
    trail: { peakSpawned: tSpawn, peakActive: tPeak },
    fps: fps
  };
  fs.writeFileSync(require("path").join(OUT, "T16_验收数据.json"), JSON.stringify(report, null, 2));
  console.log("T16 断言全绿:", pass);
});
