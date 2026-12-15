/* P5 双人协同 验收
 * 手册 5.6 的 8 条断言（第 8 条是回归，在外部跑），逐条对应：
 *   ① trySpectate() 后相机切到队友视角，3 秒后自动回到自己（限：队友倒地/灵魂态才可看）
 *   ② 1.5s 内两次命中同一敌人（玩家 + AI 队友各一刀）→ 立即死亡 + 环爆（executes +1）
 *   ③ 对 Boss 使用协同处决 → 不生效（Boss 仍存活，飘「免疫」）
 *   ④ 超过 1.5s 的两次命中 → 不处决
 *   ⑤ tryGift() 后队友弹药 +5、建材 +10（玩家侧等量转出）
 *   ⑥ 3 秒内重复 tryGift() → 被冷却拒绝
 *   ⑦ 距离 >3m → 拒绝并提示
 *   ⑧ 回归 10 张全绿 + ERRORS: none
 * 单机可测（手册 5.4）：AI 队友 S.ally 就是第二个玩家，不开联机。
 */
const { launch, outDir } = require("./_env.cjs");
const fs = require("fs");

const sleep = ms => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
function ok(cond, name, detail) {
  if (cond) { pass++; console.log("PASS", name, detail == null ? "" : detail); }
  else { fail++; console.log("FAIL", name, detail == null ? "" : detail); }
}

(async () => {
  const out = outDir("P5_双人协同");
  const b = await launch({ headless: true,
    args: ["--no-sandbox", "--enable-gpu", "--use-angle=d3d11", "--ignore-gpu-blocklist"] });
  const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
  const errs = [];
  p.on("pageerror", e => errs.push(String(e).slice(0, 240)));
  p.on("console", m => { if (m.type() === "error") errs.push(m.text().slice(0, 240)); });

  await p.goto("http://127.0.0.1:8099/index.html?autostart=1&v=" + Date.now(),
    { waitUntil: "domcontentloaded" });
  await sleep(3200);

  // 冻相位居：停波次推进 / 清怪 / 关 AI（AI 抢刀会污染处决窗口），相位停 'test'
  await p.evaluate(() => {
    const a = window.__audit, S = a.raw;
    a.aiTune({ enabled: false });
    if (S.waveTimer) { clearInterval(S.waveTimer); S.waveTimer = 0; }
    S.spawnTimerActive = false;
    for (const e of S.enemies) e.dead = true;
    S.enemies.length = 0;
    S.waveHpMul = 1;
    S.phase = "test"; S.mode = "playing"; S.paused = false;
    S.player.pos.set(0, 1.7, 0); S.player.yaw = 0; S.player.pitch = 0;
    S.player.down = false; S.player.soul = false;
    ["runMapPanel", "shopPanel", "eventPanel", "upgradePanel", "consumePanel", "pauseScreen"]
      .forEach(id => { const el = document.getElementById(id); if (el) el.classList.add("hidden"); });
    S.paused = false;
  });
  await sleep(200);

  // ---------- 【1】共享视野：队友倒地 → Tab/trySpectate → 3s 后回位 ----------
  {
    const r1 = await p.evaluate(() => {
      const a = window.__audit, S = a.raw;
      a.setAllyState({ down: true, soul: false });
      a.allyTo(10, 10);
      return a.coopSpectate();
    });
    await sleep(400);
    const mid2 = await p.evaluate(() => window.__TD.cam());   // 相机坐标走 __TD.cam（P5 新增钩子）
    ok(r1 && r1.ok === true, "1a 队友倒地时 trySpectate 接受",
      "ok=" + (r1 && r1.ok) + " dur=" + (r1 && r1.duration));
    ok(mid2 && Math.abs(mid2.x - 10) < 0.15 && Math.abs(mid2.z - 10) < 0.15 && Math.abs(mid2.y - 1.75) < 0.15,
      "1b 相机切到队友视角", JSON.stringify(mid2));
    await sleep(3300);
    const back = await p.evaluate(() => window.__TD.cam());
    ok(back && Math.abs(back.x - 0) < 0.15 && Math.abs(back.z - 0) < 0.15 && Math.abs(back.y - 1.7) < 0.15,
      "1c 3 秒后相机回到自己", JSON.stringify(back));
    const alive = await p.evaluate(() => {
      const a = window.__audit;
      a.setAllyState({ down: false, soul: false });
      return a.coopSpectate();
    });
    ok(alive && alive.ok === false && alive.reason === "alive",
      "1d 队友站着时拒绝共享视野", JSON.stringify(alive));
  }

  // ---------- 【2】协同处决：玩家 + AI 队友 1.5s 内各一刀 → 秒杀 + 环爆 ----------
  {
    const r = await p.evaluate(() => {
      const a = window.__audit;
      a.clearEnemies();
      a.spawn("armored", 5, 5);
      const before = a.coop().executes;
      const h1 = a.hitEnemy(0, 10, "weapon");          // 玩家先中一刀
      const h2 = a.simAlliesHit(0);                    // 队友 1.5s 内补一刀 → 处决
      const st = a.coop();
      return { h1, h2, executes: st.executes, before };
    });
    ok(r.h2 && r.h2.dead === true, "2a 两次命中 → 敌人立即死亡",
      "before=" + r.h2.before + " after=" + r.h2.after);
    ok(r.executes === r.before + 1, "2b 处决结算 + 环爆（executes +1）", "executes=" + r.executes);
  }

  // ---------- 【3】Boss 免疫协同处决 ----------
  {
    const r = await p.evaluate(() => {
      const a = window.__audit;
      a.clearEnemies();
      a.spawn("boss", 5, 5);
      const before = a.coop().executes;
      a.hitEnemy(0, 10, "weapon");
      const h2 = a.simAlliesHit(0);                    // 期望：免疫，Boss 存活
      const info = a.enemyInfo()[0];
      return { h2, info, executes: a.coop().executes, before };
    });
    ok(r.info && r.info.type === "boss" && r.info.hp > 0 && !r.h2.dead,
      "3 Boss 免疫协同处决（仍存活）", "hp=" + (r.info && r.info.hp) + " dead=" + (r.h2 && r.h2.dead));
    await p.evaluate(() => window.__audit.clearEnemies());
  }

  // ---------- 【4】超过 1.5s 的两次命中 → 不处决 ----------
  {
    const r = await p.evaluate(async () => {
      const a = window.__audit;
      a.clearEnemies();
      a.spawn("armored", 5, 5);
      const before = a.coop().executes;
      a.hitEnemy(0, 10, "weapon");
      await new Promise(rs => setTimeout(rs, 1700));   // 故意超窗
      const h2 = a.simAlliesHit(0);
      const info = a.enemyInfo()[0];
      return { h2, info, executes: a.coop().executes, before };
    });
    ok(r.info && r.info.hp > 0 && !r.h2.dead && r.executes === r.before,
      "4 超 1.5s 不处决", "hp=" + (r.info && r.info.hp) + " executes=" + r.executes);
    await p.evaluate(() => window.__audit.clearEnemies());
  }

  // ---------- 【5】【6】【7】互赠资源：弹药 +5 / 建材 +10 / 冷却 / 距离 ----------
  {
    // 面向 +x（队友摆在 (2,0)）：相机 forward = (-sin(yaw), -cos(yaw))，yaw = -π/2 → forward = (1, 0)
    await p.evaluate(() => {
      const a = window.__audit, S = a.raw;
      a.setAllyState({ down: false, soul: false });
      a.allyTo(2, 0);
      S.player.yaw = -Math.PI / 2;
      a.addMaterial(15);                               // 开局建材 0，先攒 15 才有得给
      const r = a.raw.res;                              // 弹药池
      return r;
    });
    const before = await p.evaluate(() => ({
      ally: window.__audit.allyRes(),
      mat: window.__audit.raw.material,
      pool: window.__audit.raw.res.mechanical
    }));
    const g1 = await p.evaluate(() => window.__audit.coopGift());
    const after = await p.evaluate(() => ({
      ally: window.__audit.allyRes(),
      mat: window.__audit.raw.material,
      pool: window.__audit.raw.res.mechanical
    }));
    ok(g1 && g1.ok === true, "5a 面向 + 3m 内互赠接受", JSON.stringify(g1));
    ok(after.ally.ammo === before.ally.ammo + 5 && after.ally.material === before.ally.material + 10,
      "5b 队友弹药 +5 / 建材 +10",
      "ammo " + before.ally.ammo + "->" + after.ally.ammo + " mat " + before.ally.material + "->" + after.ally.material);
    ok(after.mat === before.mat - 10 && after.pool === before.pool - 5,
      "5c 玩家侧等量转出（记账不凭空造资源）", "mat " + before.mat + "->" + after.mat + " pool " + before.pool + "->" + after.pool);

    const g2 = await p.evaluate(() => window.__audit.coopGift());
    ok(g2 && g2.ok === false && g2.reason === "cooldown",
      "6 冷却期内重复互赠被拒", JSON.stringify(g2));

    await sleep(3200);                                  // 等冷却过去
    const g3 = await p.evaluate(() => {
      const a = window.__audit;
      a.allyTo(10, 0);                                  // 拉到 10m 外
      return a.coopGift();
    });
    ok(g3 && g3.ok === false && g3.reason === "range",
      "7 距离 >3m 拒绝并提示", JSON.stringify(g3));
  }

  // ---------- 汇总 ----------
  const summary = await p.evaluate(() => window.__audit.coop());
  console.log("COOP_STATE", JSON.stringify(summary));
  console.log("PAGE_ERRORS", JSON.stringify(errs));
  ok(errs.length === 0, "页面零报错", errs.join(" | ").slice(0, 200));

  console.log("RESULT pass=" + pass + " fail=" + fail);
  console.log(fail === 0 ? "ERRORS: none" : "ERRORS: " + fail);
  await b.close();
  process.exit(fail === 0 ? 0 : 1);
})().catch(e => { console.error("FATAL", e); process.exit(2); });
