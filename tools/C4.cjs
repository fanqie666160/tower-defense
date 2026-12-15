// C4 · 假决策修复验收
// 核心：超时不再粉饰成「存着也算决策」。拆开「面板弹出次数(opened)」与
//   「主动决策(made) / 超时放弃(timeout)」——只有玩家主动买/存着才计入决策。
// 断言：探针可读 / 开局归零 / 买与存着各算一次 / 超时不算决策且明示 /
//   config 开关(timeoutCountsAsDecision)生效 / autoFirst 策略兜底 / HUD 明示 / 零报错。
const { run } = require("./verify.cjs");
const fs = require("fs");
const path = require("path");
const OUT = require("./_env.cjs").resolveOut("C4_假决策修复");

run(async (p, out) => {
  let pass = 0;
  const ok = (cond, name, detail) => {
    if (!cond) throw new Error("FAIL: " + name + (detail ? " | " + detail : ""));
    pass++;
    console.log("PASS", pass, name, detail ? "| " + detail : "");
  };

  // 开面板的通用前置：给足建材
  const open = async () => p.evaluate(() => {
    const a = window.__audit;
    a.addMaterial(200);
    a.openConsume();
    return a.economy();
  });
  // 逼近超时并等主循环处理（设 timer=0.01，等两帧）
  const expire = async () => p.evaluate(async () => {
    window.__audit.raw.consumeTimer = 0.01;
    await new Promise(r => setTimeout(r, 300));
    return window.__audit.economy();
  });

  // ============ 【1】探针可读 ============
  const probe = await p.evaluate(() => window.__audit.economy());
  ok(typeof probe.decisionsMade === "number" && typeof probe.decisionsTimeout === "number"
    && typeof probe.timeoutPolicy === "string",
    "economy 探针暴露决策计数与超时策略", JSON.stringify({
      made: probe.decisionsMade, timeout: probe.decisionsTimeout, policy: probe.timeoutPolicy }));

  // ============ 【2】开局计数归零、默认策略 forfeit ============
  ok(probe.decisionsMade === 0 && probe.decisionsTimeout === 0 && probe.timeoutPolicy === "forfeit"
    && probe.timeoutCountsAsDecision === false,
    "开局决策计数归零、默认 forfeit 且超时不计决策", JSON.stringify(probe));

  // ============ 【3】打开面板不算决策（只 opened +1）============
  await p.evaluate(() => { window.__audit.raw.decisionsMade = 0; window.__audit.raw.decisionsTimeout = 0; });
  const o1 = await open();
  ok(o1.phase === "consume" && o1.decisionsMade === 0 && o1.decisionsTimeout === 0,
    "仅打开面板不产生决策（打破 opened 虚增）", JSON.stringify({ phase: o1.phase, made: o1.decisionsMade }));

  // ============ 【4】主动买 = 一次真决策 ============
  const bought = await p.evaluate(() => {
    const a = window.__audit, m0 = a.economy().material;
    const r = a.buy("repairAll");
    return { r, m0, m1: a.economy().material, ...a.economy() };
  });
  ok(bought.r === true && bought.m0 - bought.m1 === 20 && bought.decisionsMade === 1
    && bought.decisionsTimeout === 0,
    "主动买：扣 20 建材且记 1 次决策", JSON.stringify({ made: bought.decisionsMade, timeout: bought.decisionsTimeout }));

  // ============ 【5】主动存着（4 键）= 一次真决策 ============
  await open();
  const saved = await p.evaluate(() => {
    dispatchEvent(new KeyboardEvent("keydown", { key: "4" }));
    return window.__audit.economy();
  });
  ok(saved.decisionsMade === 2 && saved.decisionsTimeout === 0 && saved.phase !== "consume",
    "主动存着（按 4）：记 1 次决策、面板关闭", JSON.stringify({ made: saved.decisionsMade, timeout: saved.decisionsTimeout }));

  // ============ 【6】超时 = 放弃本次，不计决策、记超时 ============
  await open();
  const before6 = await p.evaluate(() => window.__audit.economy());
  const to = await expire();
  ok(to.decisionsTimeout === 1 && to.decisionsMade === before6.decisionsMade
    && to.phase !== "consume",
    "超时：记 1 次放弃、决策计数不变、面板关闭", JSON.stringify({
      made前: before6.decisionsMade, made后: to.decisionsMade, timeout: to.decisionsTimeout, phase: to.phase }));

  // ============ 【7】决策计数剔除超时：opened 涨但 made 不涨 ============
  const openedAfter3 = await p.evaluate(() => window.__audit.economy().opened);
  await open();
  await expire();
  const gap = await p.evaluate(() => window.__audit.economy());
  ok(gap.opened > openedAfter3 && gap.decisionsMade === 2 && gap.decisionsTimeout === 2,
    "面板弹出 3 次但主动决策仍 2 次——超时被剔除", JSON.stringify({
      opened: gap.opened, made: gap.decisionsMade, timeout: gap.decisionsTimeout }));

  // ============ 【8】config 开关：timeoutCountsAsDecision=true 时超时计入 ============
  await p.evaluate(() => { window.CFG.economy.timeoutCountsAsDecision = true; });
  await open();
  const onOff = await expire();
  ok(onOff.decisionsMade === 3 && onOff.decisionsTimeout === 3,
    "开关 timeoutCountsAsDecision=true：超时也计入决策", JSON.stringify({ made: onOff.decisionsMade, timeout: onOff.decisionsTimeout }));
  await p.evaluate(() => { window.CFG.economy.timeoutCountsAsDecision = false; });  // 还原

  // ============ 【9】autoFirst 策略：超时自动买第一张（算决策、防卡关）============
  await p.evaluate(() => { window.__audit.raw.decisionsMade = 0; window.__audit.raw.decisionsTimeout = 0;
    window.CFG.economy.timeoutPolicy = "autoFirst"; });
  const auto = await p.evaluate(async () => {
    const a = window.__audit;
    a.addMaterial(200); a.openConsume();
    const m0 = a.economy().material;
    a.raw.consumeTimer = 0.01;
    await new Promise(r => setTimeout(r, 300));
    const e = a.economy();
    return { m0, m1: e.material, made: e.decisionsMade, timeout: e.decisionsTimeout, phase: e.phase };
  });
  ok(auto.made === 1 && auto.timeout === 0 && auto.m0 - auto.m1 === 20,
    "autoFirst：超时自动买第一张、扣费、记决策", JSON.stringify({ made: auto.made, spent: auto.m0 - auto.m1 }));
  await p.evaluate(() => { window.CFG.economy.timeoutPolicy = "forfeit"; });  // 还原

  // ============ 【10】HUD 明示「放弃本次」============
  const hud = await p.evaluate(() => {
    const a = window.__audit;
    a.addMaterial(200); a.openConsume();
    return { foot: document.getElementById("consumeFoot").textContent, timer: document.getElementById("consumeTimer").textContent };
  });
  ok(/放弃本次/.test(hud.foot) && /不计决策/.test(hud.foot) && /\d+s/.test(hud.timer),
    "面板明示「超时=放弃本次（不计决策）」与倒计时", JSON.stringify(hud));
  await p.evaluate(() => window.__audit.closeConsume());  // 探针无参清理，不记账

  // ============ 【11】零报错 ============
  const alive = await p.evaluate(() => window.__audit ? 0 : 1);
  ok(alive === 0, "__audit 保持完整、无致命错误");

  const report = {
    card: "C4", at: new Date().toISOString(), asserts: pass,
    summary: {
      defaultPolicy: probe.timeoutPolicy,
      openedVsMade: { opened: gap.opened, made: gap.decisionsMade, timeout: gap.decisionsTimeout },
      autoFirst: { made: auto.made, timeout: auto.made && auto.timeout },
      hudFoot: hud.foot
    },
    note: "超时策略取合并方案裁决 forfeit；timeoutPolicy/timeoutCountsAsDecision 均可在 CFG.economy 热调"
  };
  const dst = path.join(OUT, "C4_验收数据.json");
  for (let i = 0; i < 5; i++) {
    try { fs.writeFileSync(dst, JSON.stringify(report, null, 2)); break; }
    catch (e) { if (i === 4) console.log("WARN json 写入失败（不影响断言）:", e.code); else await new Promise(r => setTimeout(r, 300)); }
  }
  console.log("C4 断言全绿:", pass);
});
