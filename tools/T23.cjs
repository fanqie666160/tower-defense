// T23 · 武器差异化反馈验收
// 断言目标：短弓蓄力必须真的拉弓（弦扣后移 / 弓臂受压 / 手随弦走 / 松手回弹），
// 法杖蓄力必须聚能，六把武器的开火/命中/补弹/换弹音必须按武器族分派且互不相同。
const { run } = require("./verify.cjs");

const OUT = require("./_env.cjs").resolveOut("T23_武器差异化反馈");

run(async (p, out) => {
  let pass = 0;
  const ok = (cond, name, detail) => {
    if (!cond) throw new Error("FAIL: " + name + (detail ? " | " + detail : ""));
    pass++;
    console.log("PASS", pass, name, detail ? "| " + detail : "");
  };
  const D = () => p.evaluate(() => window.__audit.draw());
  const LOG = () => p.evaluate(() => window.__audit.sfx());

  async function enterCombat() {
    for (let i = 0; i < 30; i++) {
      const st = await p.evaluate(() => {
        const a = window.__audit, S = a.raw;
        S.core.hp = 100;
        if (S.mode !== "playing") {
          const b = document.querySelector("#restartBtn");
          if (b) b.click();
        }
        return { phase: a.state().phase, mode: S.mode, draft: a.weaponDraftOpen() };
      });
      if (st.mode === "playing" && st.draft) {
        await p.evaluate(() => window.__audit.pickWeapon("rifle"));
        await p.waitForTimeout(700);
        continue;
      }
      if (st.mode === "playing" && st.phase === "combat") return true;
      if (st.mode === "playing" && st.phase === "upgrade")
        await p.evaluate(() => window.__TD.closeUpgrade());
      await p.waitForTimeout(350);
    }
    return false;
  }

  async function stage(id) {
    await p.evaluate((weapon) => {
      const a = window.__audit, S = a.raw;
      S.core.hp = 100;
      if (S.phase === "upgrade") window.__TD.closeUpgrade();
      for (const e of S.enemies.slice()) if (!e.dead) window.__TD.killEnemy(e);
      a.setWeapon(weapon);
      S.player.fireCd = 0; S.player.reloading = 0; S.mouse.down = false;
      a.drawFree();
    }, id);
    await p.waitForTimeout(180);
  }

  await enterCombat();
  const cfg = await p.evaluate(() => window.__audit.weaponFx());
  console.log("T23 配置 =", JSON.stringify({
    bow: cfg.draw.bow, staff: cfg.draw.staff,
    shots: Object.fromEntries(Object.entries(cfg.perWeapon).map(([k, v]) => [k, v.shot])),
    reloadTone: cfg.reloadTone
  }));

  // ============ 【1】短弓：拉弓是几何位移，不是换个准心颜色 ============
  await stage("shortbow");
  const poses = {};
  for (const [name, u] of [["idle", 0], ["half", 0.5], ["full", 1]]) {
    await p.evaluate(x => window.__audit.drawPose(x), u);
    await p.waitForTimeout(80);
    poses[name] = await D();
    await p.screenshot({ path: out + "\\T23_拉弓_" + name + ".png" });
  }
  console.log("拉弓位姿 =", JSON.stringify({
    idle: poses.idle.bow, half: poses.half.bow, full: poses.full.bow,
    offHalf: poses.half.off, offFull: poses.full.off
  }));
  // T50：短弓重做后弦扣静止在 z=+0.175（射手一侧），满拉 0.375；箭要 k>0.10 才出现
  ok(poses.idle.bow && Math.abs(poses.idle.bow.nockZ - 0.175) < 0.01 && !poses.idle.bow.arrow && !poses.idle.bow.hand,
    "未拉弓：弦在原位（一条直线）、箭未搭上、拉弦手不在弦上", JSON.stringify(poses.idle.bow));
  ok(poses.half.bow.nockZ > poses.idle.bow.nockZ + 0.05,
    "半拉：弦扣朝玩家后移", `${poses.idle.bow.nockZ} → ${poses.half.bow.nockZ}`);
  ok(poses.half.bow.upperX > 0.04 && poses.half.bow.lowerX < -0.04,
    "半拉：上下弓臂同时受压弯曲", `${poses.half.bow.upperX} / ${poses.half.bow.lowerX}`);
  ok(poses.half.bow.arrow && poses.half.bow.hand && poses.half.bow.head,
    "半拉：箭、箭头、拉弦手都出现");
  ok(poses.full.stage === "full" && poses.full.bow.nockZ > poses.idle.bow.nockZ + 0.15 && poses.full.off.z > 0.005,
    "满拉：进入 full、弦扣后拉到位、整弓微收", `nockZ=${poses.full.bow.nockZ} z=${poses.full.off.z}`);
  ok(poses.full.bow.nockZ > poses.half.bow.nockZ
      && (poses.full.bow.upY + poses.full.bow.dnY) > (poses.half.bow.upY + poses.half.bow.dnY),
    "拉弓位移单调：进度越大弦越靠后、弦总长越长");
  await p.evaluate(() => window.__audit.drawFree());

  // ============ 【2】真实按住蓄力：三段拉弦音 + 满蓄提示 + 准心外圈 ============
  await p.evaluate(() => {
    const a = window.__audit;
    a.sfxClear();
    a.raw.player.charging = 0;
    a.raw.mouse.down = true;
  });
  for (let i = 0; i < 45; i++) {
    const lg = await LOG();
    if (lg.some(x => x.n === "drawFull" && x.id === "shortbow")) break;
    await p.evaluate(() => {
      if (window.__audit.state().phase === "upgrade") window.__TD.closeUpgrade();
    });
    await p.waitForTimeout(75);
  }
  const dCharge = await D();
  const logCharge = await LOG();
  const cross = await p.evaluate(() => document.getElementById("crosshair").style.boxShadow);
  const drawSteps = logCharge.filter(x => x.n === "draw" && x.id === "shortbow").map(x => x.s);
  console.log("蓄力音 =", JSON.stringify({ drawSteps, full: logCharge.some(x => x.n === "drawFull"), cross }));
  ok(dCharge.u >= 0.86 && dCharge.bow.arrow, "真实按住能蓄满且弓保持拉开", "u=" + dCharge.u);
  ok(drawSteps.length >= 3, "拉弦音分三段渐强", JSON.stringify(drawSteps));
  ok(logCharge.some(x => x.n === "drawFull" && x.id === "shortbow"), "满蓄有独立提示音");
  ok(!!cross && cross.length > 8, "准心随蓄力发光", cross);
  await p.evaluate(() => { window.__audit.raw.mouse.down = false; });

  // ============ 【3】松手：弦弹回 + 放弦音 + 自动搭下一支箭 ============
  await p.evaluate(() => { window.__audit.sfxClear(); window.__audit.fire(); });
  const relNow = await D();
  ok(relNow.u > 0 || relNow.releaseT > 0, "松手瞬间进入回弹动画",
    `u=${relNow.u} releaseT=${relNow.releaseT}`);
  // 回弹动画时长随蓄力量变化（T50 弓弦行程变长后 500ms 不够），改为轮询到 u 归零
  let relEnd = await D();
  for (let i = 0; i < 40 && relEnd.u !== 0; i++) {
    await p.waitForTimeout(60);
    relEnd = await D();
  }
  const logRel = await LOG();
  ok(relEnd.u === 0 && Math.abs(relEnd.bow.nockZ - 0.175) < 0.01 && !relEnd.bow.hand,
    "回弹结束：弦/箭/手全部归位", JSON.stringify(relEnd.bow));
  ok(logRel.some(x => x.n === "shoot" && x.id === "shortbow"), "放弦音按短弓分派");
  ok(logRel.some(x => x.n === "reloadFor" && x.id === "shortbow" && x.s === "topup"),
    "短弓射完有搭箭音（蓄力武器的换弹语言）", JSON.stringify(logRel.slice(-4)));

  // ============ 【4】法杖：聚能球随蓄力长大，音色与弓不同 ============
  await stage("staff");
  await p.evaluate(() => window.__audit.drawPose(1));
  await p.waitForTimeout(90);
  const dStaff = await D();
  console.log("法杖满蓄 =", JSON.stringify({ staff: dStaff.staff, off: dStaff.off }));
  ok(dStaff.staff && dStaff.staff.visible && dStaff.staff.scale > 2 && dStaff.staff.opacity > 0.5,
    "满蓄：杖顶聚能球放大并发亮", JSON.stringify(dStaff.staff));
  ok(dStaff.off.rx < -0.1 && dStaff.off.z > 0.02, "满蓄：举杖后仰、聚能前推", JSON.stringify(dStaff.off));
  await p.screenshot({ path: out + "\\T23_法杖_满蓄.png" });
  await p.evaluate(() => {
    const a = window.__audit;
    a.drawFree();                              // 解除上一步的确定性冻结，否则真实蓄力不发声
    a.raw.player.charging = 0; a.raw.mouse.down = false;
    if (a.state().phase === "upgrade") window.__TD.closeUpgrade();
  });
  await p.waitForTimeout(120);                 // 等 updateDraw 把冻结帧刷掉，别读到上一帧的 full
  await p.evaluate(() => {
    const a = window.__audit;
    a.sfxClear(); a.raw.mouse.down = true;
  });
  for (let i = 0; i < 45; i++) {
    const lg = await LOG();
    if (lg.some(x => x.n === "drawFull" && x.id === "staff")) break;
    await p.evaluate(() => {
      if (window.__audit.state().phase === "upgrade") window.__TD.closeUpgrade();
    });
    await p.waitForTimeout(75);
  }
  const staffLog = await LOG();
  console.log("法杖蓄力过程 =", JSON.stringify({
    u: (await D()).u, phase: await p.evaluate(() => window.__audit.state().phase),
    log: staffLog.slice(-8)
  }));
  ok(staffLog.some(x => x.n === "draw" && x.id === "staff"), "法杖蓄力嗡鸣按自身分派");
  ok(staffLog.some(x => x.n === "drawFull" && x.id === "staff"), "法杖满蓄三音提示");
  await p.evaluate(() => {
    window.__audit.raw.mouse.down = false;
    window.__audit.sfxClear();
    window.__audit.fire();
  });
  const staffFire = await LOG();
  ok(staffFire.some(x => x.n === "shoot" && x.id === "staff"), "法杖释放音按自身分派");
  ok(staffFire.some(x => x.n === "reloadFor" && x.id === "staff" && x.s === "topup"),
    "法杖射完有法力回流音");
  await p.evaluate(() => window.__audit.drawFree());

  // ============ 【5】六把武器：开火 / 命中音色确实分家 ============
  const ids = ["rifle", "shortbow", "staff", "dagger", "chainsaw", "longsword"];
  const seen = {};
  for (const id of ids) {
    await stage(id);
    await p.evaluate(() => {
      const a = window.__audit, S = a.raw;
      S.player.yaw = Math.PI;
      a.teleport(0, 14);
      a.spawn("armored", 0, 17);
      a.sfxClear();
    });
    await p.waitForTimeout(130);
    await p.evaluate(() => window.__audit.fire());
    await p.waitForTimeout(90);
    const lg = await LOG();
    seen[id] = {
      shoot: lg.filter(x => x.n === "shoot").map(x => x.id),
      hit: lg.filter(x => x.n === "hit").map(x => x.id)
    };
  }
  console.log("六武器音色 =", JSON.stringify(seen));
  for (const id of ids) {
    ok(seen[id].shoot.includes(id), id + "：开火音按自身 id 分派", JSON.stringify(seen[id].shoot));
  }
  const shotIds = Object.values(cfg.perWeapon).map(x => x.shot);
  ok(new Set(shotIds).size === 6, "六把武器命中音色标识互不相同", JSON.stringify(shotIds));
  const hitIds = ids.filter(id => seen[id].hit.length).map(id => seen[id].hit[0]);
  ok(hitIds.length >= 4 && new Set(hitIds).size === hitIds.length,
    "实弹命中至少 4 把且音色各不相同", JSON.stringify(hitIds));

  // ============ 【6】步枪换弹四段：声音跟着动作走，音量足够被听见 ============
  await stage("rifle");
  await p.evaluate(() => {
    const a = window.__audit, S = a.raw;
    S.player.ammo = 1; S.player.fireCd = 0;
    a.sfxClear();
    a.fire();                                   // 打掉最后一发 → 自动换弹
  });
  const r0 = await p.evaluate(() => window.__audit.raw.player.reloading);
  ok(r0 > 0, "打空自动进入换弹", "reloading=" + r0);
  await p.evaluate(() => window.__audit.animPose(0.66));
  await p.waitForTimeout(90);
  await p.screenshot({ path: out + "\\T23_步枪_换弹插匣.png" });
  // animPose 为了截图会置 animFreeze=true。animFree() 会连 reloading 一起清零，
  // 所以这里只手动解冻，让真实换弹继续跑到 in / bolt / done。
  await p.evaluate(() => { window.__audit.raw.animFreeze = false; });
  for (let i = 0; i < 60; i++) {
    if ((await p.evaluate(() => window.__audit.raw.player.reloading)) <= 0) break;
    await p.waitForTimeout(100);
  }
  const reloadLog = await LOG();
  const stages = [...new Set(reloadLog.filter(x => x.n === "reloadFor" && x.id === "rifle").map(x => x.s))];
  console.log("换弹音阶段 =", JSON.stringify(stages));
  for (const s of ["out", "in", "bolt", "done"]) {
    ok(stages.includes(s), "步枪换弹音包含 " + s + " 段");
  }
  const tones = new Set(Object.values(cfg.reloadTone));
  ok(tones.size >= 5, "换弹音按武器族分出至少 5 种", JSON.stringify([...tones]));

  console.log("T23 PASS: 拉弓/聚能姿态、六武器差异化音效、分段换弹音全部通过");
}, OUT);
