// F03：光标模式（Alt / Esc / 中键 三键切换）验收
// 用户诉求：玩游戏时随时把光标叫出来，再按一次回到原来的游戏模式
const fs = require("fs");
const { run } = require("./verify.cjs");

const OUT = require("./_env.cjs").resolveOut("F03_光标模式");
fs.mkdirSync(OUT, { recursive: true });

async function waitLocked(p, ms) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    const c = await p.evaluate(() => window.__audit.cursor());
    if (c.locked && !c.mode) return c;
    await p.waitForTimeout(150);
  }
  return await p.evaluate(() => window.__audit.cursor());
}

run(async (p) => {
  const base = await p.evaluate(() => window.__audit.cursor());
  console.log("F03 BASE:", JSON.stringify(base));
  if (!base.locked) throw new Error("起始没有锁指针，用例前提不成立");

  // ---------- 1. Alt 短按：呼出光标 ----------
  await p.keyboard.press("Alt");
  await p.waitForTimeout(400);
  const a1 = await p.evaluate(() => window.__audit.cursor());
  console.log("F03 ALT_ON:", JSON.stringify(a1));
  if (!a1.mode) throw new Error("Alt 没有进入光标模式");
  if (a1.locked) throw new Error("光标模式下指针锁还在");
  if (!a1.showCursor) throw new Error("光标模式下没有系统光标");
  if (a1.bodyCursor !== "default") throw new Error("光标模式 cursor 不是 default：" + a1.bodyCursor);
  if (!a1.hint || a1.hint.indexOf("光标模式") < 0) throw new Error("没有光标模式提示：" + a1.hint);
  await p.screenshot({ path: OUT + "\\F03_Alt呼出光标.png" });

  // 光标模式下：左键不能开火、右键不能开轮盘
  const s0 = await p.evaluate(() => window.__audit.stats().shots);
  await p.mouse.move(640, 360);
  await p.mouse.down({ button: "left" });
  await p.waitForTimeout(200);
  const mid = await p.evaluate(() => ({ shots: window.__audit.stats().shots, c: window.__audit.cursor(), mouseDown: window.__audit.raw.mouse.down }));
  console.log("F03 DOWN_IN_CURSOR:", JSON.stringify(mid));
  await p.mouse.up({ button: "left" });
  await p.waitForTimeout(300);
  const afterClick = await p.evaluate(() => ({ shots: window.__audit.stats().shots, c: window.__audit.cursor() }));
  console.log("F03 CLICK_IN_CURSOR:", JSON.stringify(afterClick));
  if (mid.shots !== s0) throw new Error("光标模式下按下左键还开火了：" + s0 + "→" + mid.shots);
  if (afterClick.shots !== s0) throw new Error("光标模式下点画面还开火了：" + s0 + "→" + afterClick.shots);
  // 上面这一下点击本身就等于“点画面回游戏”，所以这里顺便断言已经回锁
  const back = await waitLocked(p, 3000);
  console.log("F03 CLICK_RELOCK:", JSON.stringify(back));
  if (!back.locked || back.mode) throw new Error("光标模式点画面没有回到游戏");

  // ---------- 2. Alt 再按一次：回到游戏 ----------
  await p.keyboard.press("Alt");
  await p.waitForTimeout(300);
  await p.keyboard.press("Alt");
  await p.waitForTimeout(1200);
  const a2 = await p.evaluate(() => window.__audit.cursor());
  console.log("F03 ALT_ROUNDTRIP:", JSON.stringify(a2));
  if (!a2.locked) throw new Error("Alt 第二次没锁回去");
  if (a2.mode) throw new Error("Alt 第二次没退出光标模式");
  if (a2.showCursor) throw new Error("回游戏后光标没收起来");
  if (a2.hint) throw new Error("回游戏后提示还在：" + a2.hint);

  // ---------- 3. Esc：呼出 / 收回 ----------
  await p.keyboard.press("Escape");
  await p.waitForTimeout(400);
  const e1 = await p.evaluate(() => window.__audit.cursor());
  console.log("F03 ESC_ON:", JSON.stringify(e1));
  if (!e1.mode || e1.locked) throw new Error("Esc 没有呼出光标");
  await p.screenshot({ path: OUT + "\\F03_Esc呼出光标.png" });

  await p.keyboard.press("Escape");
  const e2 = await waitLocked(p, 4000);      // Esc 退出有 ~1.2s 冷却，脚本会重试
  console.log("F03 ESC_OFF:", JSON.stringify(e2));
  if (!e2.locked || e2.mode) throw new Error("Esc 第二次没回到游戏：" + JSON.stringify(e2));

  // ---------- 4. 中键：呼出 / 收回 ----------
  await p.mouse.down({ button: "middle" });
  await p.mouse.up({ button: "middle" });
  await p.waitForTimeout(400);
  const m1 = await p.evaluate(() => window.__audit.cursor());
  console.log("F03 MID_ON:", JSON.stringify(m1));
  if (!m1.mode || m1.locked) throw new Error("中键没有呼出光标");
  if (m1.wheel) throw new Error("中键不该再打开放置轮盘");

  await p.mouse.down({ button: "middle" });
  await p.mouse.up({ button: "middle" });
  const m2 = await waitLocked(p, 4000);
  console.log("F03 MID_OFF:", JSON.stringify(m2));
  if (!m2.locked || m2.mode) throw new Error("中键第二次没回到游戏");

  // ---------- 5. 回到游戏后，右键轮盘照常 ----------
  await p.mouse.move(640, 360);
  await p.mouse.down({ button: "right" });
  await p.waitForTimeout(200);
  const wheel = await p.evaluate(() => window.__audit.cursor().wheel);
  await p.screenshot({ path: OUT + "\\F03_回到游戏_右键轮盘.png" });
  await p.mouse.up({ button: "right" });
  console.log("F03 WHEEL_AFTER:", JSON.stringify({ wheel }));
  if (!wheel) throw new Error("回游戏后右键打不开轮盘了");
}, OUT);

console.log("F03 DONE");
