// F04：手势插件遮罩清扫验收
// 用「假插件」复刻 crxMouse 的三类残留物，验证 250ms 内被摘掉，且不误伤游戏自己的节点。
const { run } = require("./verify.cjs");
const OUT = process.env.F04_OUT || require("./_env.cjs").resolveOut("F04_手势插件清扫");

const assert = (cond, msg) => { if (!cond) { console.log("  ✗ " + msg); process.exitCode = 1; } else console.log("  ✓ " + msg); };

run(async (p, out) => {
  const dir = OUT || out;

  // 【0】基线：清道夫已就位，游戏节点齐全
  const base = await p.evaluate(() => ({
    guard: window.__audit.guard(),
    roots: ["viewport", "hud", "wheel", "upgradePanel", "startScreen", "endScreen"].map(id => !!document.getElementById(id)),
    bodyChildren: document.body.children.length
  }));
  console.log("【0】基线 guard =", JSON.stringify(base.guard), "roots =", base.roots.join(","), "body子节点", base.bodyChildren);
  assert(base.roots.every(Boolean), "六个游戏根节点都在");
  assert(base.guard.suspects === 0, "初始没有被误判的残留层");

  // 【1】假插件复刻：三类残留物同时注入
  const injected = await p.evaluate(() => {
    const made = [];
    // 1) crxMouse 式全屏 canvas，最大 z-index，不吃事件
    const cv = document.createElement("canvas");
    cv.id = "crxCanvas";
    cv.width = innerWidth; cv.height = innerHeight;
    cv.style.cssText = "position:fixed;left:0;top:0;width:100%;height:100%;z-index:2147483647;pointer-events:none";
    const g = cv.getContext("2d");
    g.strokeStyle = "#2b9cf0"; g.lineWidth = 6; g.beginPath();
    for (let i = 0; i < 240; i++) g.lineTo(120 + i * 4, 180 + Math.sin(i / 12) * 150);
    g.stroke();
    document.body.appendChild(cv); made.push(["全屏canvas蓝线", !!document.getElementById("crxCanvas")]);

    // 2) 「无效手势」提示条（无特征 id/class，只能靠文字识别）
    const tip = document.createElement("div");
    tip.textContent = "无效手势";
    tip.style.cssText = "position:fixed;left:50%;top:50%;transform:translate(-50%,-50%);z-index:2147483647;" +
      "color:#fff;font:700 20px/1 'Microsoft YaHei';pointer-events:none";
    document.body.appendChild(tip); made.push(["无效手势提示", !!tip.parentNode]);

    // 3) 匿名全屏 fixed 层（模拟换名的插件画布）
    const anon = document.createElement("div");
    anon.style.cssText = "position:fixed;inset:0;z-index:999999;pointer-events:none;background:rgba(0,0,0,0)";
    const inner = document.createElement("i");
    inner.style.cssText = "position:absolute;inset:0;display:block;background:rgba(43,156,240,.0)";
    anon.appendChild(inner);
    document.body.appendChild(anon); made.push(["匿名全屏层", !!anon.parentNode]);

    // 4) 有的插件会把画布塞进游戏容器里（#viewport / #hud），靠 closest 白名单会漏，必须单独处理
    for (const host of ["viewport", "hud"]) {
      const h = document.getElementById(host);
      const c2 = document.createElement("canvas");
      c2.width = 200; c2.height = 200;
      c2.style.cssText = "position:fixed;left:0;top:0;width:100%;height:100%;z-index:2147483647;pointer-events:none";
      c2.getContext("2d").fillRect(0, 0, 10, 10);
      h.appendChild(c2); made.push(["塞进#" + host + "的canvas", !!c2.parentNode]);
    }
    made.push(["renderer canvas 存在", document.querySelectorAll("canvas").length]);
    return made;
  });
  console.log("【1】注入假插件节点：", JSON.stringify(injected));

  // 注入瞬间截图（用于对照：这一帧蓝线还在）
  await p.evaluate(() => {
    const cv = document.getElementById("crxCanvas");
    if (cv) cv.style.border = "0";
  });
  await p.screenshot({ path: dir + "\\F04_01_注入瞬间.png" });

  // 【2】等一个清扫周期，验证全被摘掉
  await p.waitForTimeout(600);
  const after = await p.evaluate(() => ({
    guard: window.__audit.guard(),
    left: ["crxCanvas"].map(id => !!document.getElementById(id)),
    bodies: Array.from(document.body.children).map(e => (e.id || e.tagName) + "|" + (e.textContent || "").trim().slice(0, 6)).slice(0, 12)
  }));
  console.log("【2】清扫后 guard =", JSON.stringify(after.guard), "crxCanvas 残留 =", after.left[0]);
  console.log("    body 子节点：", after.bodies.join(" / "));
  assert(after.guard.killed >= 5, "五类残留层全部被摘掉（killed=" + after.guard.killed + "）");
  assert(!after.left[0], "全屏蓝线 canvas 已不存在");
  assert(after.guard.suspects === 0, "清扫后无残留可疑层");
  const canvases = await p.evaluate(() => ({
    total: document.querySelectorAll("canvas").length,
    isRenderer: (() => { const c = document.querySelector("canvas"); return !!(c && c.closest("#viewport")); })()
  }));
  console.log("【2b】canvas 总数 =", canvases.total, "（应只剩 renderer 那块）");
  assert(canvases.total === 1, "只留下 renderer 自己的 canvas");

  // 【3】不能误伤：游戏自己的节点与开局流程仍在
  const alive = await p.evaluate(() => {
    const a = window.__audit;
    const vis = id => { const e = document.getElementById(id); return !!(e && getComputedStyle(e).display !== "none"); };
    a.fire(1.2);
    return {
      hud: vis("hud"), wheelHost: !!document.getElementById("wheel"),
      weapon: a.weaponInfo().id, shots: a.stats().shots,
      floats: document.querySelectorAll("body > div.floatText").length
    };
  });
  await p.waitForTimeout(300);
  assert(alive.hud, "HUD 仍在显示，没被误删");
  assert(!!alive.weapon, "武器状态正常（weapon=" + alive.weapon + "）");
  assert(alive.shots >= 0, "开火计数可读（shots=" + alive.shots + "）");

  // 【4】伤害飘字（body 直挂 + z-index 40）必须活着
  await p.evaluate(() => window.__audit.teleport(0, 12));
  const dmg = await p.evaluate(async () => {
    window.__audit.spawn("swarm", 0, 6);
    await new Promise(r => setTimeout(r, 400));
    const e = window.__audit.enemies()[0];
    if (e) { window.__TD.S.enemies.find(x => !x.dead && x.type === e.type).hp -= 1; }
    await new Promise(r => setTimeout(r, 200));
    const n = document.querySelectorAll("body > div").length;
    const texts = Array.from(document.querySelectorAll("body > div")).map(d => (d.textContent || "").slice(0, 5));
    return { n, texts };
  });
  assert(dmg.n > 0, "body 上的飘字/横幅节点没被清道夫吃掉（" + dmg.n + " 个）");

  // 【5】轮盘打开时再来一次清扫，确保轮盘不被误伤
  const wheel = await p.evaluate(async () => {
    const a = window.__audit;
    a.teleport(0, 14);
    window.dispatchEvent(new MouseEvent("mousedown", { button: 2, bubbles: true }));
    await new Promise(r => setTimeout(r, 260));
    const open = document.getElementById("wheel");
    const shown = open && !open.classList.contains("hidden");
    return { shown, secs: document.querySelectorAll("#wheelSectors *").length, guard: a.guard() };
  });
  console.log("【5】轮盘打开 =", wheel.shown, "扇区节点", wheel.secs, "guard", JSON.stringify(wheel.guard));
  assert(wheel.shown && wheel.secs > 0, "轮盘正常打开且扇区未被清道夫破坏");
  await p.screenshot({ path: dir + "\\F04_02_清扫后_轮盘.png" });

  // 【6】长时间扫描：3 秒后节点数稳定（防止 250ms 定时器反复删自己的节点）
  const stable = await p.evaluate(async () => {
    const n0 = document.body.children.length;
    await new Promise(r => setTimeout(r, 3000));
    return { n0, n1: document.body.children.length, guard: window.__audit.guard() };
  });
  assert(Math.abs(stable.n1 - stable.n0) <= 1, "3 秒后 body 子节点数稳定（" + stable.n0 + " → " + stable.n1 + "）");

  await p.evaluate(() => window.dispatchEvent(new MouseEvent("mouseup", { button: 2, bubbles: true })));
  await p.waitForTimeout(200);
  await p.screenshot({ path: dir + "\\F04_03_正常战斗.png" });
  console.log("F04 PASS");
}, OUT);
