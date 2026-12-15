const { run } = require("./verify.cjs");
run(async (p, out) => {
  const r = await p.evaluate(() => {
    window.__audit.raw.player.buildCd = 0;
    window.__audit.teleport(3, 12);
    window.__audit.place("mg", 3, 10, "player");
    const before = window.__audit.towers().find(t => t.pos[0] === 3).yaw;
    window.__audit.teleport(6, 10);          // 换位置，朝向应改变
    const ok = window.__audit.adjust();
    const after = window.__audit.towers().find(t => t.pos[0] === 3).yaw;
    return { before, after, ok, changed: before !== after, lock: window.__audit.raw.adjustLock };
  });
  console.log("T02 ASSERT:", JSON.stringify(r));
  if (!r.ok || !r.changed) throw new Error("调整未生效");
  await p.screenshot({ path: out + "\\T02_调整.png" });

  // DoD：超过 3 秒窗口的塔不可调整
  const timeout = await p.evaluate(() => {
    const now = performance.now() * 0.001;
    for (const t of window.__audit.raw.towers) t.placedAt = now - 10;
    return window.__audit.adjust();
  });
  console.log("T02 TIMEOUT(should be false):", JSON.stringify(timeout));
  if (timeout) throw new Error("超时塔仍可调整");

  // DoD：超过 5 米的塔不可调整
  const far = await p.evaluate(() => {
    window.__audit.teleport(3, 12);
    window.__audit.place("flame", 3, 10, "player");
    window.__audit.teleport(25, 25);
    return window.__audit.adjust();
  });
  console.log("T02 FAR(should be false):", JSON.stringify(far));
  if (far) throw new Error("超距塔仍可调整");

  // DoD：后摇会自然衰减
  await p.waitForTimeout(900);
  const lockAfter = await p.evaluate(() => window.__audit.raw.adjustLock);
  console.log("T02 LOCK_AFTER:", JSON.stringify(lockAfter));
  if (lockAfter > 0) throw new Error("后摇未衰减");
}, "T02_落地调整朝向");
