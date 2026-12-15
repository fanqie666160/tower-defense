// F02：鼠标手势隔离验收
// 验证方式：在 document 上装一个「假的手势插件」监听器（和 crxMouse 同一层级、同一阶段），
// 然后真的按住右键拖动，看它能不能收到事件。收不到 = 插件画不出蓝色螺旋。
const fs = require("fs");
const { run } = require("./verify.cjs");

const OUT = require("./_env.cjs").resolveOut("F02_鼠标手势隔离");
fs.mkdirSync(OUT, { recursive: true });

run(async (p) => {
  // ---------- 0. 装假插件 ----------
  await p.evaluate(() => {
    window.__spy = { down: 0, up: 0, move: 0, ctx: 0, btn: [] };
    const bump = (k) => (e) => { window.__spy[k]++; if (k === "down") window.__spy.btn.push(e.button); };
    // 手势插件就是挂在 document 上的，这里用同一个位置复刻
    document.addEventListener("mousedown", bump("down"), true);
    document.addEventListener("mouseup", bump("up"), true);
    document.addEventListener("mousemove", bump("move"), true);
    document.addEventListener("contextmenu", bump("ctx"), true);
  });

  const st0 = await p.evaluate(() => ({
    locked: !!document.pointerLockElement,
    phase: window.__audit.state().phase,
    mode: window.__audit.raw.mode
  }));
  console.log("F02 START:", JSON.stringify(st0));
  if (st0.mode !== "playing") throw new Error("没进入游戏：" + st0.mode);
  if (!st0.locked) {
    await p.mouse.click(640, 360);          // 信任点击 → 抓指针
    await p.waitForTimeout(500);
  }

  // ---------- 1. 按住右键画圈：插件必须收不到 ----------
  await p.evaluate(() => { window.__spy.down = 0; window.__spy.up = 0; window.__spy.move = 0; window.__spy.ctx = 0; window.__spy.btn = []; });
  await p.mouse.move(640, 360);
  await p.mouse.down({ button: "right" });
  await p.waitForTimeout(120);
  // 步枪默认武器：右键按住 = 开镜（不再弹轮盘），所以这里断言开镜而不是轮盘
  const rmbState = await p.evaluate(() => ({
    wheel: !!window.__audit.raw.wheelOpen,
    aim: +(window.__audit.raw.aim || 0).toFixed(2),
    weapon: window.__audit.raw.weaponId
  }));
  for (let i = 0; i < 16; i++) {
    const a = i / 16 * Math.PI * 4;
    await p.mouse.move(640 + Math.cos(a) * 140, 360 + Math.sin(a) * 90);
  }
  await p.screenshot({ path: OUT + "\\F02_右键拖动_无手势.png" });
  await p.mouse.up({ button: "right" });
  await p.waitForTimeout(120);

  const spy = await p.evaluate(() => window.__spy);
  console.log("F02 SPY:", JSON.stringify({ ...spy, ...rmbState }));
  if (spy.down !== 0) throw new Error("手势插件收到了 mousedown " + spy.down + " 次（按钮 " + spy.btn + "）");
  if (spy.up !== 0) throw new Error("手势插件收到了 mouseup " + spy.up + " 次");
  if (spy.ctx !== 0) throw new Error("手势插件收到了 contextmenu " + spy.ctx + " 次");
  if (rmbState.weapon === 'rifle' && !(rmbState.aim > 0.05)) throw new Error("步枪右键按住没进入开镜");

  // ---------- 2. 左键仍能正常开火（没误伤） ----------
  const s0 = await p.evaluate(() => window.__audit.stats().shots);
  await p.mouse.click(640, 360);
  await p.waitForTimeout(260);
  const s1 = await p.evaluate(() => window.__audit.stats().shots);
  console.log("F02 FIRE:", JSON.stringify({ shots0: s0, shots1: s1 }));
  if (s1 <= s0) throw new Error("左键开火被打断了：shots " + s0 + "→" + s1);

  // ---------- 3. 中键 = 光标模式开关（F02b 改的，不再开轮盘） ----------
  await p.mouse.down({ button: "middle" });
  await p.mouse.up({ button: "middle" });
  await p.waitForTimeout(260);
  const mid = await p.evaluate(() => ({ c: window.__audit.cursor(), spyDown: window.__spy.down }));
  await p.screenshot({ path: OUT + "\\F02_中键呼出光标.png" });
  console.log("F02 MIDDLE:", JSON.stringify(mid));
  if (!mid.c.mode) throw new Error("中键没有切到光标模式");
  if (!mid.c.showCursor) throw new Error("光标模式下系统光标没出来");
  if (mid.spyDown !== 0) throw new Error("中键被插件截走了");
  await p.evaluate(() => window.__audit.toggleCursor());
  await p.waitForTimeout(1400);

  // ---------- 4. 丢锁 = 光标模式（带提示），点画面回锁 ----------
  await p.evaluate(() => document.exitPointerLock());
  await p.waitForTimeout(400);
  const lost = await p.evaluate(() => window.__audit.cursor());
  console.log("F02 LOCKLOST:", JSON.stringify(lost));
  if (!lost.mode) throw new Error("丢锁后没有进入光标模式");
  if (!lost.showCursor) throw new Error("光标模式下看不到光标");
  if (lost.bodyCursor !== "default") throw new Error("光标模式 body 光标不是 default：" + lost.bodyCursor);
  if (!lost.hint || lost.hint.indexOf("光标模式") < 0) throw new Error("提示文案不对：" + lost.hint);
  await p.screenshot({ path: OUT + "\\F02_丢锁轻提示.png" });

  // 点一下应该自动回锁
  await p.mouse.click(640, 360);
  await p.waitForTimeout(1600);
  const relock = await p.evaluate(() => window.__audit.cursor());
  console.log("F02 RELOCK:", JSON.stringify(relock));
  if (!relock.locked) throw new Error("点击后没有自动重新锁定指针");
  if (relock.mode) throw new Error("回锁后仍停在光标模式");
}, OUT);

console.log("F02 DONE");
