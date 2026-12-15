const { launch } = require("./_env.cjs");
const { startServer, stopServer } = require("./netrun.cjs");
const fs = require("fs");

const OUT = require("./_env.cjs").resolveOut("T10_灵魂态");
fs.mkdirSync(OUT, { recursive: true });

(async () => {
  const srv = await startServer();
  const b = await launch({ headless: true });
  const errs = [];
  const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
  p.on("pageerror", e => errs.push("PAGEERROR: " + String(e).slice(0, 160)));
  p.on("console", m => { if (m.type() === "error") errs.push("CONSOLE: " + m.text().slice(0, 160)); });
  try {
    await p.goto("http://127.0.0.1:8099/index.html?room=t10_" + Date.now().toString().slice(-6), { waitUntil: "domcontentloaded" });
    await p.waitForTimeout(2400);
    await p.evaluate(() => document.querySelector("#startBtn")?.click());
    await p.waitForTimeout(900);

    const before = await p.evaluate(() => window.__audit.soul());
    console.log("T10 BEFORE:", JSON.stringify(before));

    // 进入灵魂态
    await p.evaluate(() => {
      const S = window.__audit.raw;
      S.player.hp = 0; S.player.down = true;
      S.ally.hp = 0; S.ally.down = true;
      window.__TD.checkSoul();
    });
    await p.waitForTimeout(500);
    const inSoul = await p.evaluate(() => window.__audit.soul());
    console.log("T10 IN_SOUL:", JSON.stringify(inSoul));
    if (!inSoul.player) throw new Error("未进入灵魂态");
    if (inSoul.opacity === null || inSoul.opacity > 0.4) throw new Error("武器未降到半透明：" + inSoul.opacity);
    if (inSoul.sway > 0.5) throw new Error("灵魂态视野晃动幅度未减半：" + inSoul.sway);

    // 穿模：把玩家直接放到一只怪身上，位置应保持、血量不掉（不阻挡、不受伤）
    const pass = await p.evaluate(async () => {
      const S = window.__audit.raw;
      const e = S.enemies[0];
      if (!e) return { skipped: true };
      S.player.hp = 50;                       // 便于观察是否受伤
      window.__audit.teleport(e.pos.x, e.pos.z);
      const px = S.player.pos.x, pz = S.player.pos.z;
      const ex = e.pos.x, ez = e.pos.z;
      await new Promise(r => setTimeout(r, 400));
      return { skipped: false, moved: +Math.hypot(S.player.pos.x - px, S.player.pos.z - pz).toFixed(2),
        cross: +Math.hypot(px - ex, pz - ez).toFixed(2), hp: S.player.hp };
    });
    console.log("T10 PASS_THROUGH:", JSON.stringify(pass));
    if (!pass.skipped) {
      if (pass.cross > 0.5) throw new Error("没有站到怪物位置上");
      if (pass.moved > 0.5) throw new Error("穿模时被怪物挡住，位移 " + pass.moved);
      if (pass.hp !== 50) throw new Error("穿模时仍受伤，血量 " + pass.hp);
    }
    await p.screenshot({ path: OUT + "\\T10_灵魂态.png" });

    // 退出灵魂态恢复
    await p.evaluate(() => window.__TD.reviveSelf());
    await p.waitForTimeout(400);
    const after = await p.evaluate(() => window.__audit.soul());
    console.log("T10 AFTER_REVIVE:", JSON.stringify(after));
    if (after.player) throw new Error("复活后仍在灵魂态");
    if (after.opacity !== null && after.opacity < 0.9) throw new Error("武器不透明度未恢复：" + after.opacity);

    console.log("ERRORS:", errs.length ? errs.slice(0, 6) : "none");
    if (errs.length) throw new Error("页面报错");
  } finally {
    await b.close();
    await stopServer(srv);
  }
})().catch(e => { console.error("FATAL:", e.message); process.exit(1); });
