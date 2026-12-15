// T48 · 近战多段打击验收
// 断言：长剑四段（下劈/上撩/横扫/回旋斩 2 拍）/ 匕首三段（快刺/反刺/虚空突刺 + 沿途穿刺）/ 链锯三段（推进/回拉/撕裂 3 连锯）
//       命中帧对齐（按下当帧不结算）、连段窗口超时回退、HUD 段名、终结拍重击
const { run } = require("./verify.cjs");
const fs = require("fs");
const OUT = require("./_env.cjs").resolveOut("T48_近战多段打击");

run(async (p, out) => {
  let pass = 0;
  const ok = (cond, name, detail) => {
    if (!cond) throw new Error("FAIL: " + name + (detail ? " | " + detail : ""));
    pass++;
    console.log("PASS", pass, name, detail ? "| " + detail : "");
  };
  const sleep = (ms) => p.waitForTimeout(ms);

  await p.evaluate(() => {
    const a = window.__audit, S = a.raw;
    S.core.hp = 100;
    if (a.aiTune) a.aiTune({ enabled: false });
  });

  // 站位 (0,1.7,16) 朝 -z；靶子定身（speed 0）、高血量、零护甲 → 每一拍的名义伤害可精确核对
  async function setup(weapon, list) {
    await p.evaluate(([id, arr]) => {
      const a = window.__audit, S = a.raw;
      a.arena();
      for (const e of S.enemies.slice()) if (!e.dead) window.__TD.killEnemy(e);
      S.player.pos.set(0, 1.7, 16); S.player.yaw = 0; S.player.pitch = 0;
      S.player.vy = 0; S.player.dashT = 0; S.player.dashLeft = 0;
      S.player.dashPierce = null; S.player.dashHitSet = null;
      a.setWeapon(id);
      a.meleeReset(); a.meleeLogClear();
      S.player.hp = 9999;
      S.player.fireCd = 0;
      for (const [type, dx, dz] of arr) {
        const e = a.spawn(type, dx, dz);
        e.cfg = Object.assign({}, e.cfg, { speed: 0 });
        e.hp = e.maxHp = 1e5; e.armor = 0;
      }
    }, [weapon, list || []]);
    await sleep(120);
  }

  // 无头机帧率低（实测游戏时间约 0.25× 墙钟）：按下后轮询等命中日志到齐，不写死等待
  async function press(idx, expectN, timeoutMs) {
    const before = await p.evaluate(() => window.__audit.meleeLog().length);
    const r = await p.evaluate((i) => {
      const a = window.__audit, S = a.raw;
      const ret = a.meleeForce(i);
      return { ret, logNow: a.meleeLog().length, q: a.meleeInfo().queue, cd: +S.player.fireCd.toFixed(3),
        pos: [+S.player.pos.x.toFixed(2), +S.player.pos.z.toFixed(2)] };
    }, idx);
    const t0 = Date.now();
    let all = [];
    do {
      await sleep(80);
      all = await p.evaluate(() => window.__audit.meleeLog());
      if (expectN && all.length - before >= expectN) break;
    } while (Date.now() - t0 < (timeoutMs || 25000));
    const hud = await p.evaluate(() => document.getElementById("ammoTxt").textContent);
    const posEnd = await p.evaluate(() => [+window.__audit.raw.player.pos.x.toFixed(2), +window.__audit.raw.player.pos.z.toFixed(2)]);
    return Object.assign(r, { newLogs: all.slice(before), hud, posEnd, wall: Date.now() - t0 });
  }
  // 轮询等待条件成立（游戏时间比墙钟慢时用）
  async function waitFor(fn, timeoutMs) {
    const t0 = Date.now();
    let v;
    do { await sleep(120); v = await p.evaluate(fn); } while (!v && Date.now() - t0 < (timeoutMs || 25000));
    return v;
  }

  // ======================= 一、长剑：四段连斩 =======================
  // 主目标 (0,13.8) 正前 2.2m；两侧 (±1.5,13.7) 侧前 33°；背靶 (0,17.9) 身后 1.9m
  await setup("longsword", [["armored", 0, 13.8], ["armored", 1.5, 13.7], ["armored", -1.5, 13.7], ["armored", 0, 17.9]]);
  const lsSeq = await p.evaluate(() => window.__audit.meleeInfo().seq);
  ok(lsSeq.length === 4, "长剑连段表 4 段", JSON.stringify(lsSeq.map(s => s.name + "/" + s.kind)));

  const L1 = await press(1, 1);
  ok(L1.logNow === 0, "按下当帧不结算（命中排到挥砍命中帧）", "logNow=" + L1.logNow + " queue=" + JSON.stringify(L1.q));
  ok(L1.q.length === 1 && L1.q[0].name === "下劈" && L1.q[0].dmg === 15 && L1.q[0].type === "hit", "一段 下劈 排队 1 拍 15", JSON.stringify(L1.q));
  ok(L1.newLogs.length === 1 && L1.newLogs[0].kind === "down" && L1.newLogs[0].targets === 3,
    "一段 下劈：主目标 + 两侧扇形溅射共 3，背靶不吃", JSON.stringify(L1.newLogs));
  ok(/1\/4/.test(L1.hud) && /下劈/.test(L1.hud), "HUD 显示 连段 1/4 · 下劈", L1.hud);

  const L2 = await press(2, 1);
  ok(L2.newLogs.length === 1 && L2.newLogs[0].name === "上撩" && L2.newLogs[0].kind === "up" && L2.newLogs[0].dmg === 18 && L2.newLogs[0].targets === 3,
    "二段 上撩 18（3 目标）", JSON.stringify(L2.newLogs));
  ok(/2\/4/.test(L2.hud) && /上撩/.test(L2.hud), "HUD 显示 连段 2/4 · 上撩", L2.hud);

  const L3 = await press(3, 1);
  ok(L3.newLogs.length === 1 && L3.newLogs[0].name === "横扫" && L3.newLogs[0].kind === "wide" && L3.newLogs[0].dmg === 22 && L3.newLogs[0].targets === 3,
    "三段 横扫 22（3 目标）", JSON.stringify(L3.newLogs));

  const L4 = await press(4, 2, 40000);
  ok(L4.q.length === 2 && L4.q[0].type === "fan" && L4.q[0].dmg === 24 && L4.q[1].type === "nova" && L4.q[1].dmg === 20,
    "四段 回旋斩 排 2 拍（fan 24 → nova 20）", JSON.stringify(L4.q));
  ok(L4.newLogs.length === 2 && L4.newLogs[0].type === "fan" && L4.newLogs[0].targets === 3 && L4.newLogs[1].type === "nova" && L4.newLogs[1].targets === 4 && L4.newLogs[1].big === true,
    "回旋斩两拍：第一拍前扇 3 个 → 第二拍全向新星 4 个（含背靶）且为重击", JSON.stringify(L4.newLogs));
  const gap = L4.newLogs[1].t - L4.newLogs[0].t;
  // 拍子按游戏时间排程（0.36/0.70×dur），日志 t 是墙钟 ms；无头机游戏时间≈0.03~0.25×墙钟，上界放宽到 15s 防抖
  ok(gap >= 80 && gap <= 15000, "回旋斩两拍有节奏间隔（非同一帧）", "gap=" + gap + "ms");
  ok(/4\/4/.test(L4.hud) && /回旋斩/.test(L4.hud), "HUD 显示 连段 4/4 · 回旋斩", L4.hud);

  // ======================= 连段窗口 =======================
  await setup("longsword", [["armored", 0, 13.8]]);
  await press(1, 1);
  const wMid = await p.evaluate(() => window.__audit.meleeInfo());
  ok(wMid.combo === 0, "窗口内连段保持在第 1 段", "combo=" + wMid.combo);
  // 无头慢机：轮询等 comboWindow(1.15s 游戏时间) 过期
  const expired = await waitFor(() => window.__audit.meleeInfo().combo === -1, 60000);
  ok(expired === true, "超过 comboWindow(1.15s) 连段回退", "combo=" + (await p.evaluate(() => window.__audit.meleeInfo().combo)));
  await sleep(150);
  const wExp = await p.evaluate(() => ({ info: window.__audit.meleeInfo(), hud: document.getElementById("ammoTxt").textContent }));
  ok(wExp.info.combo === -1, "过期后 comboIdx=-1", "combo=" + wExp.info.combo);
  ok(/0\/4/.test(wExp.hud) && /起手/.test(wExp.hud), "HUD 回到 0/4 起手态", wExp.hud);
  const wAgain = await p.evaluate(() => { const a = window.__audit; a.raw.player.fireCd = 0; a.fireOnce(); return a.meleeInfo().last; });
  ok(wAgain && wAgain.idx === 0 && wAgain.name === "下劈", "窗口过期后再出手从第 1 段重新起手", JSON.stringify(wAgain));
  await sleep(700);

  // ======================= 二、匕首：三段连刺 + 突刺穿刺 =======================
  // 主目标 (0,14.0) 正前 2.0m；穿刺靶 (0,12.8)；够不到的远处靶 (0,9.0)
  await setup("dagger", [["armored", 0, 14.0], ["armored", 0, 12.8], ["armored", 0, 9.0]]);
  const dSeq = await p.evaluate(() => window.__audit.meleeInfo().seq);
  ok(dSeq.length === 3 && dSeq[0].kind === "stab" && dSeq[1].kind === "stabR" && dSeq[2].kind === "thrust",
    "匕首连段表 3 段 (stab / stabR / thrust)", JSON.stringify(dSeq.map(s => s.name + "/" + s.kind)));

  const D1 = await press(1, 1);
  ok(D1.newLogs.length === 1 && D1.newLogs[0].name === "快刺" && D1.newLogs[0].kind === "stab" && D1.newLogs[0].dmg === 22 && D1.newLogs[0].targets === 1,
    "匕首一段 快刺 22（单体，无溅射）", JSON.stringify(D1.newLogs));
  const D2 = await press(2, 1);
  ok(D2.newLogs.length === 1 && D2.newLogs[0].name === "反刺" && D2.newLogs[0].kind === "stabR" && D2.newLogs[0].dmg === 24 && D2.newLogs[0].targets === 1,
    "匕首二段 反刺 24", JSON.stringify(D2.newLogs));
  ok(/2\/3/.test(D2.hud) && /反刺/.test(D2.hud), "HUD 显示 连段 2/3 · 反刺", D2.hud);

  const D3 = await press(3, 3, 40000);
  await waitFor(() => window.__audit.raw.player.dashT <= 0, 25000);
  const zEnd = await p.evaluate(() => +window.__audit.raw.player.pos.z.toFixed(2));
  const dz0 = 16 - zEnd;
  ok(D3.q.length === 1 && D3.q[0].type === "hit" && D3.q[0].dmg === 30 && D3.q[0].name === "虚空突刺", "三段 虚空突刺 排队 1 拍 30", JSON.stringify(D3.q));
  const thrustHit = D3.newLogs.filter(x => x.name === "虚空突刺");
  const pierce = D3.newLogs.filter(x => x.type === "pierce");
  ok(thrustHit.length === 1 && thrustHit[0].kind === "thrust" && thrustHit[0].dmg === 30 && thrustHit[0].targets === 1, "虚空突刺 主目标 30", JSON.stringify(thrustHit));
  ok(pierce.length === 2 && pierce.every(x => x.dmg === 12), "突刺沿途穿刺 2 个靶各 12（含主目标，多段命中）", JSON.stringify(pierce.map(x => x.t)));
  ok(dz0 >= 3.8 && dz0 <= 4.6, "虚空突刺冲刺位移 ≈4.2m", "dz=" + dz0.toFixed(2));
  // T48b：hitAt 0.22→0.44 后主刺落在冲刺末段（刀身完全送出），沿途穿刺在冲刺途中先结算，两次命中不同帧即可
  ok(pierce.length && thrustHit.length && Math.abs(pierce[pierce.length - 1].t - thrustHit[0].t) >= 20, "穿刺与突刺主刺分属不同时刻（多段命中）", "thrust@" + thrustHit[0].t + " pierce@" + pierce.map(x => x.t).join(","));

  // ======================= 三、链锯：三段锯击 + 撕裂三连锯 =======================
  await setup("chainsaw", [["armored", 0, 14.2]]);
  const cSeq = await p.evaluate(() => window.__audit.meleeInfo().seq);
  ok(cSeq.length === 3 && cSeq[0].kind === "rev" && cSeq[1].kind === "revR" && cSeq[2].kind === "rip",
    "链锯连段表 3 段 (rev / revR / rip)", JSON.stringify(cSeq.map(s => s.name + "/" + s.kind)));

  const C1 = await press(1, 1);
  ok(C1.newLogs.length === 1 && C1.newLogs[0].name === "推进" && C1.newLogs[0].kind === "rev" && C1.newLogs[0].dmg === 6 && C1.newLogs[0].targets === 1,
    "链锯一段 推进 6", JSON.stringify(C1.newLogs));
  const C2 = await press(2, 1);
  ok(C2.newLogs.length === 1 && C2.newLogs[0].name === "回拉" && C2.newLogs[0].kind === "revR" && C2.newLogs[0].dmg === 8 && C2.newLogs[0].targets === 1,
    "链锯二段 回拉 8", JSON.stringify(C2.newLogs));
  ok(/2\/3/.test(C2.hud) && /回拉/.test(C2.hud), "HUD 显示 连段 2/3 · 回拉", C2.hud);

  const C3 = await press(3, 3, 40000);
  ok(C3.q.length === 3 && C3.q.every(x => x.dmg === 5) && C3.q[2].name === "撕裂", "三段 撕裂 排 3 拍（3×5）", JSON.stringify(C3.q));
  ok(Math.abs(C3.cd - 0.244) < 0.02, "撕裂 cdMul 2.2 放慢（≈0.244s）", "fireCd=" + C3.cd);
  ok(C3.newLogs.length === 3 && C3.newLogs.every(x => x.name === "撕裂" && x.dmg === 5) && C3.newLogs[2].big === true, "撕裂 3 连锯全部结算，末锯重击", JSON.stringify(C3.newLogs));
  const cgap = C3.newLogs[2].t - C3.newLogs[0].t;
  ok(cgap >= 70, "撕裂三连锯拉开节奏（跨帧多段命中）", "spread=" + cgap + "ms");

  // （姿态/弧光截图由 tools/T48_shots.cjs 单独拍：新开局干净场景，避免波次刷怪挡镜头）

  // 参数快照
  const cfg = await p.evaluate(() => ({ swing: window.CFG.juice.swing,
    weapons: Object.fromEntries(Object.entries(window.CFG.weapons).map(([k, w]) => [k, {
      damage: w.damage, rof: w.rof, combo: w.combo, comboWindow: w.comboWindow, comboSeq: w.comboSeq || null }])) }));
  fs.writeFileSync(out + "\\T48_combo_cfg.json", JSON.stringify(cfg, null, 1));
  console.log("T48 PASS_COUNT:", pass);
}, OUT);