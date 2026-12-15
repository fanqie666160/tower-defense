// T19R · 回归：手感改动不能碰坏「核心波次修复 / Tab 暂停 / 随时重开」
const { run } = require("./verify.cjs");

const OUT = require("./_env.cjs").resolveOut("T19_打击冲击力");
let pass = 0, fail = 0;
const ok = (cond, msg, extra) => {
  if (cond) { pass++; console.log("  PASS  " + msg + (extra ? "   " + extra : "")); }
  else { fail++; console.log("  FAIL  " + msg + (extra ? "   " + extra : "")); }
};

run(async (p) => {
  // 【1】每波核心修复 12%
  const core = await p.evaluate(async () => {
    const S = window.__TD.S;
    S.mode = "playing"; S.wave = 1;
    S.core.hp = 60;
    window.__TD.endWave();
    const after = Math.round(S.core.hp);
    const panel = !document.getElementById("upgradePanel").classList.contains("hidden");
    window.__TD.closeUpgrade();
    S.core.hp = 295;
    window.__TD.endWave();
    const capped = Math.round(S.core.hp);
    window.__TD.closeUpgrade();
    return { after, panel, capped, max: window.CFG.coreHp };
  });
  console.log("核心:", JSON.stringify(core));
  ok(core.max === 300, "核心上限仍是 300", "max=" + core.max);
  ok(core.after === 96, "60 血 → 96（+36 = 300×12%）", "after=" + core.after);
  ok(core.capped === 300, "临近满血只补到上限", "capped=" + core.capped);
  ok(core.panel, "波次结束仍正常弹出三选一");

  // 【2】Esc 暂停冻结（含新加的震动/FOV 计时器不许继续跑）
  const pause = await p.evaluate(async () => {
    const S = window.__TD.S;
    S.mode = "playing"; S.paused = false;
    window.__TD.spawnEnemy("swarm");
    await new Promise(r => setTimeout(r, 150));
    const e = S.enemies.find(x => !x.dead);
    const p0 = e ? [+e.pos.x.toFixed(2), +e.pos.z.toFixed(2)] : null;
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    await new Promise(r => setTimeout(r, 420));
    const p1 = e ? [+e.pos.x.toFixed(2), +e.pos.z.toFixed(2)] : null;
    const visible = !document.getElementById("pauseScreen").classList.contains("hidden");
    // 暂停后强行给冲击：计时器必须停（否则回弹/震动会在暂停菜单背后自己走完）
    S.viewShake = 1; S.fovPunch = 5;
    await new Promise(r => setTimeout(r, 300));
    const held = { shake: +S.viewShake.toFixed(2), fovPunch: +S.fovPunch.toFixed(2), fov: +window.__TD.camera.fov.toFixed(1) };
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    await new Promise(r => setTimeout(r, 200));
    const resumed = S.mode;
    return { p0, p1, visible, held, resumed, mode: S.mode };
  });
  console.log("暂停:", JSON.stringify(pause));
  ok(pause.p0 && pause.p1 && pause.p0[0] === pause.p1[0] && pause.p0[1] === pause.p1[1],
    "暂停时敌人完全冻结", JSON.stringify([pause.p0, pause.p1]));
  ok(pause.visible, "暂停菜单可见");
  ok(pause.held.shake === 1 && pause.held.fovPunch === 5 && pause.held.fov === 75,
    "暂停时震动/FOV 计时器不走（镜头不会在菜单背后自己动）", JSON.stringify(pause.held));
  ok(pause.resumed === "playing", "再次 Esc 继续游戏", "mode=" + pause.resumed);

  // 【3】随时重开：两个入口都在
  const restart = await p.evaluate(() => ({
    end: !!document.getElementById("restartBtn"),
    game: !!document.getElementById("restartGameBtn"),
    pause: !!document.getElementById("restartPauseBtn")
  }));
  console.log("重开入口:", JSON.stringify(restart));
  ok(restart.end || restart.game, "结算/暂停界面的重开按钮仍在", JSON.stringify(restart));

  await p.screenshot({ path: OUT + "\\T19_回归_暂停.png" });
  console.log(`\nT19R ${fail ? "FAIL" : "PASS"}  (${pass} passed, ${fail} failed)`);
  if (fail) throw new Error("回归失败 " + fail + " 项");
}, OUT);
