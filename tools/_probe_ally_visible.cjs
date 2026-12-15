// 探针：确认队友模型在单机游戏里真实可见（修复 visible=false 写死的问题）
const { run } = require("./verify.cjs");
const fs = require("fs");
const OUT = require("./_env.cjs").outDir("队友可见探针");

run(async (p, out) => {
  const dir = OUT || out;
  fs.mkdirSync(dir, { recursive: true });

  // 进入战斗后把队友摆到镜头前空旷处
  const info = await p.evaluate(async () => {
    const a = window.__audit;
    const S = window.__TD.S;
    S.mode = "playing"; S.paused = false;
    S.ally.down = false; S.ally.soul = false;
    S.ally.hp = 100;
    S.ally.pos.set(0, 1.7, 4);
    S.player.pos.set(0, 1.7, 10);
    S.player.yaw = 0; S.player.pitch = -0.05;
    await new Promise(r => setTimeout(r, 600));
    return a.ally();
  });
  console.log("队友状态:", JSON.stringify(info));
  await p.screenshot({ path: dir + "\\队友可见.png" });

  const ok = info.hasMesh && info.visible;
  console.log(ok ? "ALLY VISIBLE PASS" : "ALLY VISIBLE FAIL");
  if (!ok) process.exitCode = 1;
}, OUT);
