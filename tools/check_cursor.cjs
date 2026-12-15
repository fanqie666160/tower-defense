// 验证：浏览器默认鼠标/触摸手势已被屏蔽（光标、右键菜单、拖拽、选区）
const { launch, resolveOut } = require("./_env.cjs");
const fs = require("fs");
const OUT = resolveOut("F01_浏览器手势修复");

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const b = await launch({ headless: true });
  const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
  const errs = [];
  p.on("pageerror", (e) => errs.push(String(e).slice(0, 200)));
  p.on("console", (m) => { if (m.type() === "error") errs.push(m.text().slice(0, 200)); });

  await p.goto("http://127.0.0.1:8099/index.html", { waitUntil: "domcontentloaded" });
  await p.waitForTimeout(2200);

  // ---------- 1. 开始界面：整体隐藏光标，按钮区域恢复 ----------
  const menu = await p.evaluate(() => {
    const cs = (sel) => { const el = document.querySelector(sel); return el ? getComputedStyle(el).cursor : "MISSING"; };
    return {
      body: getComputedStyle(document.body).cursor,
      bodyClass: document.body.className,
      canvas: cs("#viewport canvas"),
      startScreen: cs("#startScreen"),
      startBtn: cs("#startBtn"),
      touchAction: getComputedStyle(document.body).touchAction
    };
  });
  console.log("MENU_CURSOR:", JSON.stringify(menu));
  if (menu.body !== "default") throw new Error("开始界面 body 光标不是 default：" + menu.body);
  if (!/show-cursor/.test(menu.bodyClass)) throw new Error("开始界面没加 show-cursor 类");
  if (menu.startScreen !== "default") throw new Error("开始界面看不到光标，点不到按钮");
  if (menu.startBtn !== "pointer") throw new Error("开始按钮光标不是 pointer：" + menu.startBtn);
  if (menu.touchAction !== "none") throw new Error("touch-action 不是 none：" + menu.touchAction);

  // ---------- 2. 默认手势是否被拦截 ----------
  const blocked = await p.evaluate(() => {
    const fire = (type, target, init) => {
      const ev = new MouseEvent(type, Object.assign({ bubbles: true, cancelable: true }, init || {}));
      (target || document.body).dispatchEvent(ev);
      return ev.defaultPrevented;
    };
    const canvas = document.querySelector("#viewport canvas");
    return {
      contextmenu: fire("contextmenu", canvas),
      dragstart: fire("dragstart", canvas),
      selectstart: fire("selectstart", document.body),
      rightDown: fire("mousedown", canvas, { button: 2 }),
      leftDown: fire("mousedown", canvas, { button: 0 })
    };
  });
  console.log("BLOCKED:", JSON.stringify(blocked));
  if (!blocked.contextmenu) throw new Error("右键菜单没被拦住");
  if (!blocked.dragstart) throw new Error("拖拽没被拦住（这就是「无效手势」的来源）");
  if (!blocked.selectstart) throw new Error("文本选区没被拦住");
  if (!blocked.rightDown) throw new Error("右键按下没被拦住");
  if (blocked.leftDown) throw new Error("左键按下被误拦，会影响开火");

  // ---------- 3. 进游戏 + 开轮盘，光标依旧隐藏 ----------
  await p.evaluate(() => { document.getElementById("startBtn").click(); });
  await p.waitForTimeout(1200);
  await p.evaluate(() => { const a = window.__audit; if (a && a.weaponDraftOpen && a.weaponDraftOpen()) a.pickWeapon("rifle"); });
  await p.waitForTimeout(900);
  await p.evaluate(() => {
    const S = window.__audit.raw;
    S.wheelOpen = true;
    const w = document.getElementById("wheel");
    if (w) w.classList.remove("hidden");
    const cd = document.getElementById("wheelCdTxt");
    if (cd) cd.textContent = "就绪";
  });
  await p.waitForTimeout(400);
  const ingame = await p.evaluate(() => {
    const cs = (sel) => { const el = document.querySelector(sel); return el ? getComputedStyle(el).cursor : "MISSING"; };
    const sec = document.querySelector(".wheel-sector");
    return {
      pointerLocked: !!window.__audit.raw.pointerLocked,
      lockedEl: !!document.pointerLockElement,
      bodyClass: document.body.className,
      body: getComputedStyle(document.body).cursor,
      canvas: cs("#viewport canvas"), hud: cs("#hud"), wheel: cs("#wheel"),
      sector: sec ? getComputedStyle(sec).cursor : "MISSING"
    };
  });
  console.log("INGAME_CURSOR:", JSON.stringify(ingame));
  if (ingame.lockedEl) {
    // 真·指针锁定：系统光标本来就不可见，只校验我们没主动把它放出来
    if (/show-cursor/.test(ingame.bodyClass)) throw new Error("指针已锁定却仍挂着 show-cursor");
    if (ingame.body !== "none") throw new Error("指针已锁定但 body 光标不是 none：" + ingame.body);
    if (ingame.canvas !== "none") throw new Error("指针已锁定但 canvas 光标不是 none：" + ingame.canvas);
    if (ingame.sector !== "none") throw new Error("轮盘扇区光标未隐藏（原来写的是 pointer）：" + ingame.sector);
  } else {
    // 无头环境拿不到指针锁：此时按设计应放出光标（否则玩家没法操作），只校验没有 no-drop
    console.log("NOTE: 无头环境未获得指针锁，光标按「松开指针」策略显示");
    if (ingame.body === "no-drop" || ingame.canvas === "no-drop") throw new Error("仍出现 no-drop 无效手势光标");
  }
  if (ingame.wheel === "no-drop") throw new Error("轮盘仍是 no-drop 光标");

  await p.screenshot({ path: OUT + "\\F01_轮盘_无系统光标.png" });

  // ---------- 4. 三选一面板打开时必须能看见光标（否则玩家点不到卡） ----------
  await p.evaluate(() => { const S = window.__audit.raw; S.phase = "upgrade"; S.phaseTimer = 99; });
  await p.waitForTimeout(300);
  const draftUi = await p.evaluate(() => ({
    phase: window.__audit.raw.phase,
    bodyClass: document.body.className,
    canvas: getComputedStyle(document.querySelector("#viewport canvas")).cursor
  }));
  console.log("DRAFT_CURSOR:", JSON.stringify(draftUi));
  if (draftUi.phase === "upgrade") {
    if (!/show-cursor/.test(draftUi.bodyClass)) throw new Error("三选一打开后没有放出光标");
    if (draftUi.canvas !== "default") throw new Error("三选一打开后 canvas 光标不是 default：" + draftUi.canvas);
  }

  console.log("ERRORS:", errs.length ? errs.slice(0, 8) : "none");
  await b.close();
  if (errs.length) process.exit(1);
  console.log("T14 PASS");
})().catch((e) => { console.error("T14 FAIL:", e.message); process.exit(1); });
