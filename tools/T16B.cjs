// T16B · 爽感增补验收（顿帧 / 后坐过冲 / 同帧通道 / 枪口占屏 / 受击三层 / 粒子预算 / 音效层）
const { run } = require("./verify.cjs");
const fs = require("fs");

const OUT = require("./_env.cjs").resolveOut("T16B_爽感增补");

run(async (p, out) => {
  const ids = ["rifle", "staff", "dagger", "chainsaw", "longsword", "shortbow"];
  const rows = [];

  // 波次被打空会弹三选一、敌人打穿核心会结算：每次截图前都拉回可战斗状态
  async function enterCombat() {
    for (let i = 0; i < 30; i++) {
      const st = await p.evaluate(() => {
        const a = window.__audit, S = a.raw;
        S.core.hp = 100;                       // 验收不测守家，核心持续回满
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
      await p.waitForTimeout(400);
    }
    return false;
  }

  // 面朝空旷方向：夜景背景干净，火光才量得准
  await p.evaluate(() => {
    const a = window.__audit;
    a.raw.player.yaw = Math.PI;
    a.teleport(0, 16);
    a.spawn("armored", 0, 24);
    a.spawn("armored", 2.4, 26);
  });
  await enterCombat();
  await p.waitForTimeout(600);

  // 【1】六把武器：开火帧四通道同帧（位移 / 枪口几何 / 光源 / 音效计数）
  for (const id of ids) {
    await enterCombat();
    // 清掉贴脸的敌人：否则大块头会把火光和武器整个挡住（截图就白拍了）
    await p.evaluate(() => {
      const S = window.__audit.raw;
      for (const e of S.enemies.slice()) if (!e.dead) window.__TD.killEnemy(e);
      // 留一个远处的活口：否则下一帧 endWave 弹出三选一，直接把武器盖掉
      window.__audit.spawn("armored", 0, -25);
      S.player.yaw = Math.PI;
      window.__audit.teleport(0, 16);
    });
    await p.waitForTimeout(300);
    await p.evaluate(i => window.__audit.setWeapon(i), id);
    await p.waitForTimeout(250);
    await p.evaluate(() => window.__audit.resetKickPeak());
    const r = await p.evaluate(async () => {
      const a = window.__audit;
      const before = a.juice();
      a.fire(1.5);
      const at = a.juice();                       // 同一帧快照
      await new Promise(res => setTimeout(res, 300));
      return { beforeFire: before.fire, at, peak: a.juice().kickPeakSeen };
    });
    rows.push({ id, fire: r.at.fire - r.beforeFire, flash: r.at.flash, light: r.at.light, peak: r.peak });
    // 每把武器开火瞬间截图（flashProbe 保活 400ms，仅为取证；正常游戏 60ms）
    await p.evaluate(() => window.__audit.flashProbe(400));
    await p.waitForTimeout(120);
    await p.screenshot({ path: out + "\\T16B_fire_" + id + ".png" });
    await p.waitForTimeout(450);
  }

  console.log("—— 六武器开火帧（同帧四通道）——");
  for (const r of rows) console.log(
    r.id.padEnd(10), "fire +" + r.fire, "| flash", r.flash, "| light", r.light, "| kickPeak", r.peak);
  const badFire = rows.filter(r => r.fire < 1);
  if (badFire.length) throw new Error("未触发开火反馈：" + badFire.map(r => r.id).join(","));
  // T26 刻意关掉了枪口冒光（CFG.juice.muzzle.show = false），flash 通道按设计恒为 false。
  // 断言改成跟随配置：配置开着就必须 flash=true；关着则只要求光源通道仍被点亮（light > 0）。
  const muzzleOn = await p.evaluate(() =>
    !!(window.CFG && window.CFG.juice && window.CFG.juice.muzzle && window.CFG.juice.muzzle.show));
  const badLight = rows.filter(r => !(r.light > 0));
  if (badLight.length) throw new Error("开火时光源通道未点亮：" + badLight.map(r => r.id).join(","));
  if (muzzleOn) {
    const badFlash = rows.filter(r => !r.flash);
    if (badFlash.length) throw new Error("枪口闪光配置为开但未触发：" + badFlash.map(r => r.id).join(","));
  }
  console.log("枪口闪光配置 =", muzzleOn ? "开 → 要求 flash=true" : "关（T26 设计）→ 只校验 light>0");

  // 【2】J1 顿帧：T19 上调基准后，普通命中必须在 30–40ms（读峰值，避免采样错过一帧的衰减）
  const hs = await p.evaluate(async () => {
    // T23：每把武器命中顿帧权重不同；T16B 的 30–40ms 基准按步枪量
    window.__audit.setWeapon("rifle");
    window.__audit.resetKickPeak();
    window.dispatchEvent(new Event("__forceHit"));
    await new Promise(res => setTimeout(res, 120));
    return window.__audit.juice().hitStopPeak;
  });
  console.log("普通命中顿帧峰值 =", hs, "s（T19 基准 30–40ms）");
  if (!(hs >= 0.030 && hs <= 0.040)) throw new Error("顿帧不在 30–40ms：" + hs);

  // 【3】J5 三层：同帧内三项必须同时存在
  const eh = await p.evaluate(() => {
    window.dispatchEvent(new Event("__forceHit"));
    return window.__audit.enemyHit();
  });
  console.log("受击三层 =", JSON.stringify(eh));
  if (!eh || !(eh.whiteT > 0) || !(eh.knockT > 0) || !(eh.squashT > 0))
    throw new Error("受击三层不齐：" + JSON.stringify(eh));
  if (eh.emissive !== "ffffff") throw new Error("闪白未生效 emissive=" + eh.emissive);
  if (!eh.cloned) throw new Error("敌人材质未克隆（会全场一起闪）");

  // 【4】J3 hitmark 保持 ≥250ms
  const hm = await p.evaluate(async () => {
    window.dispatchEvent(new Event("__forceHit"));
    await new Promise(res => setTimeout(res, 250));
    return parseFloat(getComputedStyle(document.getElementById("hitmark")).opacity);
  });
  console.log("命中 250ms 后 hitmark opacity =", hm);
  if (!(hm >= 0.9)) throw new Error("hitmark 未保持 250ms");

  // 【5】J2 后坐过冲 + J6 粒子预算：正前方靶子连射 20 发
  await p.evaluate(() => {
    const a = window.__audit;
    a.setWeapon("rifle");
    a.teleport(0, 14);          // yaw = π → 正前方是 +z
    a.give(200);
    a.spawn("swarm", 0, 21);
    a.spawn("swarm", 1.2, 22);
  });
  await p.waitForTimeout(300);
  await p.evaluate(() => window.__audit.resetKickPeak());
  const spray = await p.evaluate(async () => {
    const a = window.__audit;
    let maxP = 0, maxFloat = 0;
    for (let i = 0; i < 20; i++) {
      a.fire();
      const j = a.juice();
      if (j.particles > maxP) maxP = j.particles;
      if (j.floatTexts > maxFloat) maxFloat = j.floatTexts;
      await new Promise(res => setTimeout(res, 90));
    }
    return { maxP, maxFloat, peak: a.juice().kickPeakSeen, fps: a.juice().fps, juice: a.juice() };
  });
  console.log("连射 20 发：后坐峰值 =", spray.peak, "| 同屏粒子峰值 =", spray.maxP,
    "| 同屏伤害数字 =", spray.maxFloat, "| 帧率 =", spray.fps);
  if (!(spray.peak >= 1.04 && spray.peak <= 1.08))
    throw new Error("后坐过冲不在 4–8%：" + spray.peak);
  if (spray.maxP > 220) throw new Error("粒子超预算：" + spray.maxP);
  if (spray.maxFloat > 8) throw new Error("伤害数字超上限：" + spray.maxFloat);

  // 【6】J4 枪口占屏宽：flashProbe 给出枪口屏幕坐标，截图交给像素量测
  const probes = {};
  for (const id of ["rifle", "staff", "shortbow"]) {
    await enterCombat();
    await p.evaluate(i => window.__audit.setWeapon(i), id);
    await p.waitForTimeout(250);
    probes[id] = await p.evaluate(() => window.__audit.flashProbe(700));
    await p.waitForTimeout(120);
    await p.screenshot({ path: out + "\\T16B_muzzle_" + id + ".png" });
    await p.waitForTimeout(700);
  }
  fs.writeFileSync(out + "\\flash_probe.json", JSON.stringify(probes, null, 1));
  console.log("枪口取景 =", JSON.stringify(probes));

  // 【7】J5 取证：三层时长临时放大 4 倍后再连拍（T19 默认值 75/300/100ms）
  await enterCombat();
  await p.evaluate(() => {
    const a = window.__audit;
    a.raw.player.yaw = Math.PI;
    a.teleport(0, 14);
    a.spawn("armored", 0.3, 18.5);      // 靶子摆在正前方 4.5m，确保入镜
  });
  await p.waitForTimeout(220);
  await p.evaluate(() => window.__audit.juiceTune({ white: 0.30, knock: 1.20, squash: 0.40 }));
  await p.evaluate(() => { window.dispatchEvent(new Event("__forceHit")); });
  await p.waitForTimeout(90);
  await p.screenshot({ path: out + "\\T16B_hit_1_闪白.png" });
  await p.waitForTimeout(240);
  await p.screenshot({ path: out + "\\T16B_hit_2_击退.png" });
  await p.waitForTimeout(320);
  await p.screenshot({ path: out + "\\T16B_hit_3_形变.png" });
  const tuned = await p.evaluate(() => window.__audit.hitTune());
  await p.evaluate(() => window.__audit.juiceTune({ white: 0.075, knock: 0.30, squash: 0.10 }));
  console.log("取证用放大时长 =", JSON.stringify(tuned), "→ 已恢复默认");

  // 【8】收尾截图
  await p.evaluate(() => window.__audit.setWeapon("rifle"));
  await p.waitForTimeout(300);
  await p.screenshot({ path: out + "\\T16B_juice.png" });

  // 【9】枪口火光走共享几何：冻结战斗（排除敌人增减噪声）后切 60 次必须零增长
  await p.evaluate(() => { window.__audit.raw.mode = "test"; });
  await p.waitForTimeout(300);
  const g0 = (await p.evaluate(() => window.__audit.mem())).geo;
  for (let i = 0; i < 60; i++)
    await p.evaluate(i => window.__audit.setWeapon(["rifle","staff","dagger","chainsaw","longsword","shortbow"][i % 6]), i);
  await p.waitForTimeout(600);
  const g1 = (await p.evaluate(() => window.__audit.mem())).geo;
  await p.evaluate(() => { window.__audit.raw.mode = "playing"; });
  console.log("切 60 次几何数 =", g0, "→", g1, "| 增量", g1 - g0);
  if (g1 - g0 > 0) throw new Error("切武器泄漏几何：" + (g1 - g0));

  console.log("T16B PASS");
}, OUT);
