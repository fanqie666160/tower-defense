// T19 · 打击冲击力验收（屏幕震动 / 击杀白闪 / FOV 冲击 / 数字弹出 / 音效去重 / 连杀不连停）
const { run } = require("./verify.cjs");
const fs = require("fs");

const OUT = require("./_env.cjs").resolveOut("T19_打击冲击力");

run(async (p, out) => {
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
      await p.waitForTimeout(400);
    }
    return false;
  }

  await enterCombat();
  // P5：关掉 AI 队友。协同处决会让「队友命中 + 玩家命中」直接秒杀靶子，
  // 吞掉 T19 要测的命中/连击/击杀反馈；T19 只测手感，与队友 AI 正交
  await p.evaluate(() => window.__audit.aiTune({ enabled: false }));
  const cfg = await p.evaluate(() => window.__audit.juiceCfg());
  console.log("T19 手感参数 =", JSON.stringify(cfg));

  // ============ 【1】命中：屏幕震动 + 顿帧 + 准心收束 + 数字弹出（同一帧取证） ============
  await p.evaluate(() => {
    const a = window.__audit, S = a.raw;
    for (const e of S.enemies.slice()) if (!e.dead) window.__TD.killEnemy(e);
    a.setWeapon("rifle");
    S.player.yaw = Math.PI;              // 正前方 +z
    a.teleport(0, 14);
    a.give(60);
    a.spawn("armored", 0, 19);           // 5m 外靶子
    S.__killFxAt = 0;
  });
  await p.waitForTimeout(350);

  const hit = await p.evaluate(() => {
    const a = window.__audit, S = a.raw;
    a.resetKickPeak();
    let sfx = 0;
    const orig = window.SFX.hit;
    window.SFX.hit = function () { sfx++; return orig.apply(this, arguments); };
    a.fire();
    const j = a.juice();
    window.SFX.hit = orig;
    const ft = document.querySelector(".floatText");
    const ch = document.getElementById("crosshair");
    return {
      shake: j.shake, hitStop: j.hitStop, hitStopPeak: j.hitStopPeak,
      sfxCalls: sfx,           // 一枪只该响一次（此前 fireAuto 与 onWeaponHit 各响一次）
      hitmark: j.hitmark,
      floatAnim: ft ? getComputedStyle(ft).animationName : null,
      floatBig: ft ? ft.classList.contains("big") : false,
      crosshair: ch.style.transform
    };
  });
  console.log("命中同帧 =", JSON.stringify(hit));
  if (!(hit.shake >= 0.3)) throw new Error("命中没有触发屏幕震动：shake=" + hit.shake);
  if (!(hit.hitStop >= 0.030 && hit.hitStop <= 0.041)) throw new Error("命中顿帧不在 30–40ms：" + hit.hitStop);
  if (hit.sfxCalls !== 1) throw new Error("命中音重复播放：" + hit.sfxCalls + " 次");
  if (hit.floatAnim !== "dmgPop") throw new Error("伤害数字没有弹出动画：" + hit.floatAnim);
  if (!/scale\(1\.1/.test(hit.crosshair)) throw new Error("准心没有收束：" + hit.crosshair);

  // 震动必须回落（否则镜头一直在抖）。S1 卡适配：衰减按游戏 dt 走，慢机（内存紧张无头 ~10fps）
  // 420ms 墙钟里游戏时间只走 ~0.05s，固定等待不够——改轮询等归零，断言语义不变（必须衰减到 0.02 以下）
  let calm = 1;
  for (let i = 0; i < 80 && calm > 0.02; i++) {
    await p.waitForTimeout(100);
    calm = await p.evaluate(() => window.__audit.juice().shake);
  }
  console.log("震动残余（轮询至衰减） =", calm);
  if (calm > 0.02) throw new Error("屏幕震动没有衰减：" + calm);

  // ============ 【2】击杀冲击：白闪 / FOV 压角 / 镜头下沉（同帧） ============
  await p.evaluate(() => {
    const a = window.__audit, S = a.raw;
    S.player.yaw = Math.PI; a.teleport(0, 14);
    const e = a.spawn("swarm", 0, 18);
    e.hp = 1;
    S.__killFxAt = 0;
    S.fx.domFlash = 0;
  });
  await p.waitForTimeout(200);
  const kill = await p.evaluate(() => {
    const a = window.__audit, S = a.raw;
    const e = S.enemies.filter(x => !x.dead).sort((x, y) => x.pos.distanceTo(S.player.pos) - y.pos.distanceTo(S.player.pos))[0];
    e.hp = 1;
    window.__TD.damageEnemy(e, 9999, "weapon");
    return a.juice();
  });
  console.log("击杀同帧 =", JSON.stringify({ domFlash: kill.domFlash, flashOpacity: kill.flashOpacity, fovPunch: kill.fovPunch, fov: kill.fov, camDip: kill.camDip, hitStopPeak: kill.hitStopPeak }));
  if (!(kill.domFlash >= 1)) throw new Error("击杀没有触发白闪计数");
  if (!(kill.flashOpacity > 0.05)) throw new Error("白闪叠加层没有亮：opacity=" + kill.flashOpacity);
  if (!(kill.fovPunch > 1)) throw new Error("击杀没有 FOV 冲击：" + kill.fovPunch);
  if (!(kill.camDip > 0)) throw new Error("击杀没有镜头下沉");
  if (!(kill.hitStopPeak >= 0.09 && kill.hitStopPeak <= 0.121)) throw new Error("击杀顿帧不在 90–120ms：" + kill.hitStopPeak);

  // 白闪截图：把淡出拉到 6s（无头环境截图要 1–2 秒，150ms 的闪早就结束了）
  await p.evaluate(() => {
    const a = window.__audit;
    a.juicePatch("flash.killMs", 6000);
    a.punchTest();
    a.juicePatch("flash.killMs", 150);
  });
  await p.screenshot({ path: out + "\\T19_kill_flash.png" });

  // FOV 必须回弹到 75（否则整局都在鱼眼里）
  await p.waitForTimeout(900);
  const back = await p.evaluate(() => window.__audit.juice());
  console.log("900ms 后 FOV =", back.fov, "| camDip =", back.camDip, "| fovPunch =", back.fovPunch);
  if (Math.abs(back.fov - 75) > 0.35) throw new Error("FOV 没有回弹：" + back.fov);
  if (back.camDip > 0.002) throw new Error("镜头下沉没有回弹：" + back.camDip);

  // ============ 【3】连杀不连停：一次打死 5 个，顿帧不得叠加超上限 ============
  await p.evaluate(() => {
    const a = window.__audit, S = a.raw;
    S.player.yaw = Math.PI; a.teleport(0, 14);
    S.__killFxAt = 0;
    for (let i = 0; i < 5; i++) { const e = a.spawn("swarm", -1.2 + i * 0.6, 17 + i * 0.4); e.hp = 1; }
  });
  await p.waitForTimeout(200);
  const burst = await p.evaluate(() => {
    const a = window.__audit, S = a.raw;
    a.resetKickPeak();
    S.__killFxAt = 0;
    for (const e of S.enemies.slice()) if (!e.dead) window.__TD.damageEnemy(e, 9999, "weapon");
    return a.juice();
  });
  console.log("连杀 5 只：顿帧峰值 =", burst.hitStopPeak, "| 上限", cfg.hitStop.cap);
  if (burst.hitStopPeak > cfg.hitStop.cap + 0.001) throw new Error("连杀顿帧超上限：" + burst.hitStopPeak);

  // ============ 【4】大伤害走金色放大数字 ============
  await p.evaluate(() => {
    const a = window.__audit, S = a.raw;
    for (const e of S.enemies.slice()) if (!e.dead) window.__TD.killEnemy(e);
    a.setWeapon("staff");               // 蓄满 48 伤害 → 大数字
    S.player.yaw = Math.PI; a.teleport(0, 14);
    const e = a.spawn("swarm", 0, 19);
    e.armor = 0; e.hp = 500; e.maxHp = 500;   // 无甲厚血靶：只测"大伤害"样式，不测击杀
  });
  await p.waitForTimeout(300);
  const big = await p.evaluate(() => {
    const a = window.__audit, S = a.raw;
    S.player.charging = 999;            // 直接置满
    a.fire(1);                          // fire(1) = 满蓄释放
    const el = document.querySelector(".floatText.big");
    return { big: !!el, text: el ? el.textContent : null, size: el ? getComputedStyle(el).fontSize : null };
  });
  console.log("大伤害数字 =", JSON.stringify(big));
  if (!big.big) throw new Error("大伤害没有走金色放大样式");
  await p.screenshot({ path: out + "\\T19_dmg_big.png" });

  // ============ 【5】命中瞬间画面（震动 + 火星 + 准心） ============
  await p.evaluate(() => {
    const a = window.__audit, S = a.raw;
    a.setWeapon("rifle");
    for (const e of S.enemies.slice()) if (!e.dead) window.__TD.killEnemy(e);
    S.player.yaw = Math.PI; a.teleport(0, 14);
    a.give(60); a.spawn("armored", 0.2, 17.5);
  });
  await p.waitForTimeout(300);
  await p.evaluate(() => { window.__audit.fire(); });
  await p.waitForTimeout(60);
  await p.screenshot({ path: out + "\\T19_hit_impact.png" });

  // ============ 【6】参数热调：改配置必须真的影响手感（否则只是写死的常量） ============
  const tune = await p.evaluate(() => {
    const a = window.__audit;
    a.juicePatch("shake.hit", 1.42);
    a.juicePatch("hitStop.hit", 0.055);
    const S = a.raw;
    const e = S.enemies.find(x => !x.dead) || a.spawn("swarm", 0, 18);
    e.hp = 1e6;
    a.resetKickPeak();
    window.__TD.damageEnemy(e, 1, "weapon");
    const j = a.juice();
    a.juicePatch("shake.hit", 0.55);
    a.juicePatch("hitStop.hit", 0.034);
    return { shake: j.shake, hitStopPeak: j.hitStopPeak };
  });
  console.log("热调后 =", JSON.stringify(tune));
  // 步枪是自动武器：实际震动 = 配置值 × autoMul
  const wantShake = 1.42 * cfg.shake.autoMul;
  if (Math.abs(tune.shake - wantShake) > 0.02) throw new Error("shake 热调无效：" + tune.shake + "（期望 " + wantShake.toFixed(2) + "）");
  if (Math.abs(tune.hitStopPeak - 0.055) > 0.002) throw new Error("hitStop 热调无效：" + tune.hitStopPeak);

  // ============ 【5b】连击升调：700ms 内连续命中，档位必须往上爬 ============
  await p.waitForTimeout(900);           // 先断连，从 0 开始数
  const streak = await p.evaluate(async () => {
    const a = window.__audit, S = a.raw;
    a.setWeapon("rifle");
    S.player.yaw = Math.PI; a.teleport(0, 14);
    a.give(60);
    const e = a.spawn("armored", 0, 19); e.hp = 9999;
    const out = [];
    for (let i = 0; i < 3; i++) {
      a.fire();
      out.push(a.juice().hitStreak);
      await new Promise(r => setTimeout(r, 80));
    }
    return out;
  });
  console.log("连击档位 =", JSON.stringify(streak));
  if (!(streak[0] >= 1 && streak[1] > streak[0] && streak[2] > streak[1]))
    throw new Error("连击档位没有递进：" + JSON.stringify(streak));

  fs.writeFileSync(out + "\\T19_参数快照.json", JSON.stringify({ cfg, hit, kill, burst, tune, streak }, null, 1));
  console.log("T19 PASS");
}, OUT);
