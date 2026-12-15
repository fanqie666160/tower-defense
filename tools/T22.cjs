// T22 · 人物战斗动作与换弹验收
// 断言目标：换弹必须有卸匣→插匣→拉栓→归位四段位姿与独立弹匣；待机/走动/受击/空仓
// 都要有可测的武器偏移；队友四肢要真的摆动、开火要后坐。
const { run } = require("./verify.cjs");
const fs = require("fs");

const OUT = require("./_env.cjs").resolveOut("T22_战斗动作与换弹");

// 弹匣静止位 = 模型自己给的 mag.userData.rest.y（js/models.js）。
// T25 起 main.js 的 magRest() 就读这个值，不再写死 -0.20；T27 重做 AK 弹匣后该值变成 -0.034。
// 所以验收卡必须跟着模型走：断言写成「相对静止位的抽出量」，别再对绝对坐标。
const MAG_REST = -0.034;
const magDrop = (y) => +(y - MAG_REST).toFixed(3);   // 负值 = 向下抽出

run(async (p, out) => {
  let pass = 0;
  const ok = (cond, name, detail) => {
    if (!cond) throw new Error("FAIL: " + name + (detail ? " | " + detail : ""));
    pass++;
    console.log("PASS", pass, name, detail ? "| " + detail : "");
  };
  const A = () => p.evaluate(() => window.__audit.anim());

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

  async function stage(weapon) {
    await p.evaluate((id) => {
      const a = window.__audit, S = a.raw;
      S.core.hp = 100;
      if (S.phase === "upgrade") window.__TD.closeUpgrade();
      for (const e of S.enemies.slice()) if (!e.dead) window.__TD.killEnemy(e);
      S.player.pos.set(0, 1.7, 16); S.player.yaw = 0; S.player.pitch = 0;
      a.setWeapon(id);
      S.player.fireCd = 0; S.player.reloading = 0;
      S.animFreeze = false;
    }, weapon);
    await p.waitForTimeout(220);
  }

  await enterCombat();
  await stage("rifle");

  // ============ 【1】弹匣是独立部件，且只属于步枪 ============
  const hasMag = await A();
  ok(!!hasMag.mag, "步枪有独立可动弹匣", JSON.stringify(hasMag.mag));
  ok(hasMag.mag.visible && Math.abs(hasMag.mag.y - MAG_REST) < 0.01,
    "静止时弹匣在原位", `y=${hasMag.mag.y} 静止位=${MAG_REST}`);
  await p.evaluate(() => window.__audit.setWeapon("staff"));
  await p.waitForTimeout(120);
  const noMag = await A();
  ok(noMag.mag === null, "法杖没有弹匣（不会凭空多出换弹动作）");
  await stage("rifle");

  // ============ 【2】换弹四段确定性位姿 ============
  const poses = {};
  for (const [name, u] of [["out", 0.18], ["pause", 0.42], ["in", 0.66], ["bolt", 0.84], ["settle", 0.995]]) {
    poses[name] = await p.evaluate((uu) => window.__audit.animPose(uu), u);
    await p.waitForTimeout(55);
  }
  console.log("换弹位姿 =", JSON.stringify({
    out: [poses.out.stage, poses.out.off.y, poses.out.off.rz, poses.out.mag.y, poses.out.mag.op],
    pause: [poses.pause.stage, poses.pause.mag.y, poses.pause.mag.op],
    in: [poses.in.stage, poses.in.mag.y, poses.in.mag.op],
    bolt: [poses.bolt.stage, poses.bolt.off.z],
    settle: [poses.settle.stage, poses.settle.off.y, poses.settle.mag.y]
  }));
  ok(poses.out.stage === "out" && poses.out.off.y <= -0.02 && poses.out.off.rz >= 0.05,
    "卸匣：枪身下沉并侧倾（手去摸弹匣）", `y=${poses.out.off.y} rz=${poses.out.off.rz}`);
  ok(magDrop(poses.out.mag.y) <= -0.05 && poses.out.mag.op < 0.65,
    "卸匣：弹匣向下抽出并淡出", `抽出 ${magDrop(poses.out.mag.y)}m | ${JSON.stringify(poses.out.mag)}`);
  ok(poses.pause.stage === "pause" && magDrop(poses.pause.mag.y) <= -0.10 && poses.pause.mag.op <= 0.15,
    "空档：弹匣完全离位", `抽出 ${magDrop(poses.pause.mag.y)}m | ${JSON.stringify(poses.pause.mag)}`);
  ok(poses.in.stage === "in" && poses.in.mag.y > poses.pause.mag.y && poses.in.mag.op > poses.pause.mag.op,
    "插匣：弹匣回位并淡入", JSON.stringify([poses.pause.mag, poses.in.mag]));
  ok(poses.bolt.stage === "bolt" && poses.bolt.off.z >= 0.04,
    "拉栓：枪身猛地后拉一下", "z=" + poses.bolt.off.z);
  ok(poses.settle.stage === "settle" && Math.abs(poses.settle.off.y) < 0.01
    && Math.abs(poses.settle.mag.y - MAG_REST) < 0.01,
    "收尾：武器与弹匣都归位", JSON.stringify([poses.settle.off, poses.settle.mag]));

  // 截图：卸匣 / 插匣 / 拉栓
  const shotPoses = [["T22_换弹_卸匣.png", 0.20], ["T22_换弹_插匣.png", 0.66], ["T22_换弹_拉栓.png", 0.84]];
  for (const [name, u] of shotPoses) {
    await p.evaluate((uu) => window.__audit.animPose(uu), u);
    await p.waitForTimeout(90);
    await p.screenshot({ path: out + "\\" + name });
  }

  // ============ 【3】真实换弹流程：计时 / 补弹 / 期间不能开火 ============
  await p.evaluate(() => window.__audit.animFree());
  await p.evaluate(() => {
    const a = window.__audit, S = a.raw;
    S.player.ammo = 1; S.player.fireCd = 0; S.player.reloading = 0;
    a.fire();
  });
  await p.waitForTimeout(90);
  const r0 = await A();
  ok(r0.reloading > 0 && r0.dur > 1, "打空一发后自动进入换弹", JSON.stringify([r0.reloading, r0.dur]));
  // 不能走 __audit.fire()：那个接口为绕过鼠标锁会强清 reloading，测不了"换弹中禁射"
  const shots0 = await p.evaluate(() => window.__audit.raw.shots);
  await p.evaluate(() => { window.__audit.raw.mouse.down = true; });
  await p.waitForTimeout(260);
  await p.evaluate(() => { window.__audit.raw.mouse.down = false; });
  const shots1 = await p.evaluate(() => window.__audit.raw.shots);
  ok(shots1 === shots0, "换弹期间扣扳机不会偷开火", `${shots0}→${shots1}`);
  // 无头浏览器帧率不稳，换弹按逻辑 dt 走：轮询等到真正结束，不按墙钟猜
  for (let i = 0; i < 45; i++) {
    if ((await p.evaluate(() => window.__audit.raw.player.reloading)) <= 0) break;
    await p.waitForTimeout(100);
  }
  const r1 = await A();
  const ammo1 = await p.evaluate(() => window.__audit.raw.player.ammo);
  ok(r1.reloading === 0 && ammo1 > 1, "换弹完成后弹匣补满", "ammo=" + ammo1);
  ok(Math.abs(r1.off.y) + Math.abs(r1.off.rz) + Math.abs(r1.mag.y - MAG_REST) < 0.02,
    "换弹结束后动作完全归位", JSON.stringify([r1.off, r1.mag]));

  // ============ 【4】空仓扣扳机 ============
  // 同样不能走 __audit.fire()：它会强补一发子弹，永远碰不到空仓分支
  await p.evaluate(() => {
    const S = window.__audit.raw;
    S.player.ammo = 0; S.player.fireCd = 0; S.player.reloading = 0; S.mouse.down = true;
  });
  await p.waitForTimeout(80);
  await p.evaluate(() => { window.__audit.raw.mouse.down = false; });
  const dry = await A();
  ok(dry.dry > 0, "空仓扣扳机触发下压动作", "dry=" + dry.dry);
  await p.evaluate(() => window.__audit.animFree());

  // ============ 【5】待机呼吸 / 走动步伐 ============
  await stage("rifle");
  const idleSamples = [];
  for (let i = 0; i < 10; i++) { idleSamples.push((await A()).idle.y); await p.waitForTimeout(90); }
  const idleRange = Math.max(...idleSamples) - Math.min(...idleSamples);
  ok(idleRange > 0.002, "静止时武器有轻微呼吸起伏", "range=" + idleRange.toFixed(4));

  await p.keyboard.down("w");
  await p.waitForTimeout(180);
  const moveSamples = [];
  for (let i = 0; i < 8; i++) { moveSamples.push((await A()).idle); await p.waitForTimeout(85); }
  await p.keyboard.up("w");
  const moveX = Math.max(...moveSamples.map(o => Math.abs(o.x)));
  const moveRz = Math.max(...moveSamples.map(o => Math.abs(o.rz)));
  ok(moveX > 0.005 && moveRz > 0.008, "走动时武器左右摆并轻微侧倾", `x=${moveX} rz=${moveRz}`);

  // ============ 【6】受击抖动 ============
  await stage("rifle");
  const hurt = await p.evaluate(() => window.__audit.hurt(10));
  await p.waitForTimeout(45);
  const fl = await A();
  ok(hurt > 0 && fl.flinch > 0 && fl.idle.rx > 0.02,
    "被 hit 时武器被打歪再回弹", JSON.stringify([hurt, fl.flinch, fl.idle.rx]));

  // ============ 【7】队友四肢与开火后坐 ============
  const al0 = (await A()).ally;
  ok(al0.legs.length === 2 && al0.arms.length === 2, "队友有独立双腿双臂", JSON.stringify([al0.legs, al0.arms]));
  await p.evaluate(() => window.__audit.aiTune({ enabled: false }));
  const legSamples = [];
  for (let i = 0; i < 10; i++) {
    await p.evaluate((k) => { window.__audit.raw.ally.pos.x = -1 + k * 0.3; }, i);
    await p.waitForTimeout(50);
    legSamples.push((await A()).ally);
  }
  const legMax = Math.max(...legSamples.map(o => Math.abs(o.legs[0])));
  ok(legSamples[legSamples.length - 1].speed > 1 && legMax > 0.03,
    "队友跑动时腿真的在迈", `speed=${legSamples[legSamples.length - 1].speed} leg=${legMax}`);
  await p.evaluate(() => { const S = window.__audit.raw; S.ally.fireAnim = 1; });
  await p.waitForTimeout(45);
  const firePose = (await A()).ally;
  ok(firePose.fire > 0 && firePose.arms[1] > firePose.armBases[1] + 0.04,
    "队友开火时持枪臂后坐", JSON.stringify([firePose.fire, firePose.arms, firePose.armBases]));

  // 队友战斗截图：把队友摆到前方
  await p.evaluate(() => {
    const a = window.__audit, S = a.raw;
    S.player.pos.set(0, 1.7, 16); S.player.yaw = 0;
    S.ally.pos.set(0.6, 1.7, 9.0); S.ally.aim = Math.PI * 0.68; S.ally.fireAnim = 1;
    S.ally.down = false; S.ally.soul = false;
    a.spawn("armored", 1.2, 6.5);
  });
  await p.waitForTimeout(160);
  await p.screenshot({ path: out + "\\T22_队友战斗姿态.png" });

  const cfg = await p.evaluate(() => ({ anim: window.CFG.anim, reload: window.CFG.weapon.reload }));
  fs.writeFileSync(out + "\\T22_参数快照.json", JSON.stringify({ cfg, poses }, null, 1));
  console.log("T22 PASS_COUNT:", pass);
}, OUT);
