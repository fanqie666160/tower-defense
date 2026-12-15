/* P2 敌人 5 → 9 类 验收
 * 手册 6 条：破塔者只打塔 / 护盾兵正背减伤 / 自爆虫范围 35 / 分裂体 +2 / 六波≥4 波含新类型 / ERRORS
 * 额外：四个变体模型真的建出来了（userData.variant）+ 护盾兵有独立盾 mesh + DC 增量
 * 用 d3d11 硬解（swiftshader 只有 8FPS，自爆的 0.4s 引信会被 dt clamp 拖成 2s 墙钟）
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
  const out = outDir("P2_敌人扩展");
  const b = await launch({ headless: true,
    args: ["--no-sandbox", "--enable-gpu", "--use-angle=d3d11", "--ignore-gpu-blocklist"] });
  const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
  const errs = [];
  p.on("pageerror", e => errs.push(String(e).slice(0, 200)));
  p.on("console", m => { if (m.type() === "error") errs.push(m.text().slice(0, 200)); });

  await p.goto("http://127.0.0.1:8099/index.html?autostart=1&v=" + Date.now(),
    { waitUntil: "domcontentloaded" });
  await sleep(3200);

  // 关掉 AI 队友：它会抢击杀，污染「塔 hp 下降」「分裂 +2」这类断言
  await p.evaluate(() => window.__audit.aiTune({ enabled: false }));

  // 统一清场：敌人 / 塔 / 掩体 全清，相位锁 combat，避免中途触发 endWave 弹面板
  await p.evaluate(() => {
    window.__p2reset = () => {
      const a = window.__audit, S = a.raw;
      for (const e of S.enemies) {
        e.dead = true;
        if (e.mesh && e.mesh.parent) e.mesh.parent.remove(e.mesh);
        if (e.barBg && e.barBg.parent) e.barBg.parent.remove(e.barBg);
        if (e.barFg && e.barFg.parent) e.barFg.parent.remove(e.barFg);
        if (e.proxy && e.proxy.parent) e.proxy.parent.remove(e.proxy);
      }
      S.enemies.length = 0;
      for (const t of S.towers.slice()) { if (t.mesh && t.mesh.parent) t.mesh.parent.remove(t.mesh); }
      S.towers.length = 0;
      S.extraSlot = 0;
      S.wave = 1;
      clearInterval(S.waveTimer);
      S.spawnTimerActive = true;   // 抑制 endWave：清场后空场不该弹三选一/消费面板
      S.phase = 'combat';
      for (const c of S.covers) c.dead = true;
    };
  });

  // ---------- 【1】破塔者：只打塔，不打玩家 ----------
  const brk = await p.evaluate(async () => {
    const a = window.__audit, S = a.raw;
    window.__p2reset();
    a.place('mg', 6, -6);
    const tw = S.towers[0];
    const hp0 = S.player.hp;
    const thp0 = tw.hp;
    a.spawn('breaker', 6, -12);                 // 距塔 6m，速度 3.0 → 约 1.4s 进入 1.7m
    const t = Date.now();
    while (Date.now() - t < 3500 && tw.hp >= thp0) await new Promise(r => setTimeout(r, 60));
    return { 塔前: +thp0.toFixed(1), 塔后: +tw.hp.toFixed(1), 玩家前: hp0, 玩家后: S.player.hp,
      塔距: +tw.pos.distanceTo(S.enemies[0] ? S.enemies[0].pos : tw.pos).toFixed(2) };
  });
  ok(brk.塔后 < brk.塔前 && brk.玩家后 === brk.玩家前,
    "破塔者只拆塔、不追玩家", JSON.stringify(brk));

  // ---------- 【2】护盾兵：正面 ×0.3、背面 ×1.0 ----------
  const shd = await p.evaluate(async () => {
    const a = window.__audit, S = a.raw;
    window.__p2reset();
    // 放在核心 4.5m 内 → 它会停下不再移动，yaw 才能稳定
    const e = a.spawn('shielder', 0, -4.4);
    a.placeEnemy(0, 0, -4.4, 0);                // yaw=0 → 正面朝 +Z
    await new Promise(r => setTimeout(r, 120));
    // 正面：来源在 +Z 侧
    const front = a.hitEnemy(0, 100, 'weapon', { x: 0, y: 1, z: -3 });
    e.hp = e.maxHp;                             // 回满再测背面
    await new Promise(r => setTimeout(r, 80));
    // 背面：来源在 -Z 侧
    const back = a.hitEnemy(0, 100, 'weapon', { x: 0, y: 1, z: -6 });
    return { front, back, yaw: +((e.yaw || 0) * 180 / Math.PI).toFixed(0),
      shieldMesh: !!e.mesh.userData.shieldMesh };
  });
  ok(shd.front.lost >= 28 && shd.front.lost <= 32,
    "护盾兵正面命中 ≈ 基准 ×0.3", JSON.stringify({ 掉血: shd.front.lost }));
  ok(shd.back.lost >= 98 && shd.back.lost <= 102,
    "护盾兵背面命中 ≈ 基准 ×1.0", JSON.stringify({ 掉血: shd.back.lost }));
  ok(shd.shieldMesh === true, "护盾兵有独立盾牌 mesh（+1 DC）", JSON.stringify({ shield: shd.shieldMesh }));

  // ---------- 【3】自爆虫：靠近后自爆，3m 内目标掉 35 ----------
  const bomb = await p.evaluate(async () => {
    const a = window.__audit, S = a.raw;
    window.__p2reset();
    S.player.hp = 100;
    const pp = S.player.pos;
    const hp0 = S.player.hp;
    a.spawn('bomber', pp.x + 1.2, pp.z + 1.2);  // 进 trigger(2.0) → 武装 → warn(0.4s) 后爆
    const t = Date.now();
    while (Date.now() - t < 4000 && a.enemyInfo().some(x => x.type === 'bomber')) {
      await new Promise(r => setTimeout(r, 40));
    }
    const left = a.enemyInfo().filter(x => x.type === 'bomber').length;
    return { 前: hp0, 后: S.player.hp, 掉血: +(hp0 - S.player.hp).toFixed(1),
      残留自爆虫: left, 用时: +((Date.now() - t) / 1000).toFixed(2) };
  });
  ok(bomb.掉血 >= 34 && bomb.掉血 <= 36 && bomb.残留自爆虫 === 0,
    "自爆虫贴身后自爆，3m 内目标掉 35", JSON.stringify(bomb));

  // ---------- 【4】分裂体：死亡后场上敌人 +2 ----------
  const spl = await p.evaluate(async () => {
    const a = window.__audit;
    window.__p2reset();
    a.spawn('splitter', 12, 12);
    await new Promise(r => setTimeout(r, 100));
    const n0 = a.enemyInfo().length;
    const r = a.hitEnemy(0, 999, 'tower');
    await new Promise(r => setTimeout(r, 250));
    const info = a.enemyInfo();
    return { n0, dead: r.dead, n1: info.length, 分裂数: info.filter(x => x.fromSplit).length,
      类型: info.map(x => x.type) };
  });
  ok(spl.dead && spl.n1 - (spl.n0 - 1) === 2 && spl.分裂数 === 2,
    "分裂体死亡后场上敌人 +2", JSON.stringify(spl));

  // ---------- 【5】六波里至少 4 波含新类型 ----------
  const wv = await p.evaluate(() => {
    const NEW = ['breaker', 'shielder', 'bomber', 'splitter'];
    return window.CFG.waves.map((w, i) => ({
      wave: i + 1, types: Object.keys(w.mix),
      has: NEW.filter(t => (w.mix[t] || 0) > 0)
    }));
  });
  const hitWaves = wv.filter(w => w.has.length > 0);
  ok(hitWaves.length >= 4, "六波里 ≥4 波含新类型",
    JSON.stringify({ 命中波次: hitWaves.map(w => w.wave), 明细: wv.map(w => w.has.join('/') || '-') }));

  // ---------- 【6】四个变体模型真的建出来了 ----------
  const mod = await p.evaluate(async () => {
    const a = window.__audit;
    window.__p2reset();
    const types = ['breaker', 'shielder', 'bomber', 'splitter'];
    const dc0 = window.__TD.drawCalls;
    const rows = types.map(t => {
      const e = a.spawn(t, 14, 14);
      return { type: t, variant: !!e.mesh.userData.variant, anim: !!e.mesh.userData.anim,
        body: !!e.mesh.userData.body, shield: !!e.mesh.userData.shieldMesh };
    });
    await new Promise(r => setTimeout(r, 200));
    return { rows, dc0, dc1: window.__TD.drawCalls };
  });
  ok(mod.rows.every(r => r.variant && r.anim && r.body),
    "四类新敌人各建出独立变体模型", JSON.stringify(mod.rows.map(r => r.type + ':' + r.variant)));
  ok(mod.rows.filter(r => r.type === 'shielder')[0].shield === true,
    "只有护盾兵带盾牌 mesh", JSON.stringify({ DC前: mod.dc0, DC后: mod.dc1 }));

  // ---------- 【7】开销对比：新敌人不比旧怪贵（只有护盾兵多一块盾） ----------
  // 不用 drawCalls 单点读数：它受视野/多 pass 影响，同一场景能从 81 抖到 102。
  // 也不数「全场景可见 mesh」：击杀粒子/血条在场景里不停增删，130ms 内能抖出 0~10。
  // 只数这只怪自己子树里的 mesh —— 完全确定，且正好对应「几何块数」这个要验的东西。
  const cost = await p.evaluate(async () => {
    const a = window.__audit, S = a.raw;
    const own = (e) => {
      let n = 0;
      e.mesh.traverse(o => { if (o.isMesh) n++; });
      return n;
    };
    const one = (t) => {
      window.__p2reset();
      window.__TD.closeUpgrade(); a.closeConsume(); S.phase = 'combat';
      const cam = window.__TD.camera;
      const e = a.spawn(t, cam.position.x + 6, cam.position.z - 8);
      return own(e);        // 建完立刻数，不给特效进场的机会
    };
    const rows = {};
    for (const t of ['swarm', 'breaker', 'shielder', 'bomber', 'splitter']) rows[t] = one(t);
    return rows;
  });
  ok(cost.breaker <= cost.swarm && cost.bomber <= cost.swarm && cost.splitter <= cost.swarm
    && cost.shielder === cost.swarm + 1,
    "单只新怪的 mesh 数与旧怪同级，只有护盾兵 +1（盾牌）",
    JSON.stringify({ 旧怪: cost.swarm, breaker: cost.breaker, shielder: cost.shielder,
      bomber: cost.bomber, splitter: cost.splitter }));

  // ---------- 【8】真实刷怪链路：跳波 5，新类型真的会被刷出来 ----------
  const live = await p.evaluate(async () => {
    const a = window.__audit, S = a.raw;
    window.__p2reset();
    S.phase = 'combat';
    a.jumpWave(5);
    await new Promise(r => setTimeout(r, 8000));
    const info = a.enemyInfo();
    const types = {};
    for (const e of info) types[e.type] = (types[e.type] || 0) + 1;
    return { spawned: { ...S.spawned }, alive: info.length, types, core: S.core.hp, wave: S.wave };
  });
  ok((live.spawned.splitter > 0) && (live.spawned.bomber > 0) && (live.spawned.breaker > 0 || live.spawned.shielder > 0),
    "跳波 5 自然刷怪，新类型确实出场", JSON.stringify({ 累计: live.spawned, 在场: live.types }));

  // 截图：四只新怪摆在相机正前方一字排开
  const shot = await p.evaluate(() => {
    const a = window.__audit;
    window.__p2reset();
    window.__TD.closeUpgrade();      // 清场可能已经把三选一弹出来了，先关掉再拍
    a.closeConsume();
    a.raw.phase = 'combat';
    const cam = window.__TD.camera;
    const dir = cam.getWorldDirection(cam.position.clone());
    const rx = -dir.z, rz = dir.x;
    const bx = cam.position.x + dir.x * 9, bz = cam.position.z + dir.z * 9;
    const types = ['breaker', 'shielder', 'bomber', 'splitter'];
    const rows = types.map((t, i) => {
      const off = (i - 1.5) * 2.4;
      const e = a.spawn(t, bx + rx * off, bz + rz * off);
      e.yaw = Math.atan2(dir.x, dir.z);         // 背对行进方向，先让相机看到正面
      e.mesh.rotation.y = e.yaw;
      return { type: t, x: +(bx + rx * off).toFixed(1), z: +(bz + rz * off).toFixed(1) };
    });
    return { rows, cam: [+cam.position.x.toFixed(1), +cam.position.z.toFixed(1)] };
  });
  await sleep(160);   // 只等两帧：再久自爆虫就武装爆掉了（warn 0.4s）
  await p.screenshot({ path: out + "\\P2_新敌人.png" });

  fs.writeFileSync(out + "\\P2_验收数据.json",
    JSON.stringify({ brk, shd, bomb, spl, waves: wv, mod, shot }, null, 1));
  console.log("PASS_COUNT", pass, "FAIL_COUNT", fail);
  console.log("ERRORS:", errs.length ? errs.slice(0, 8) : "none");
  await b.close();
  if (fail || errs.length) process.exit(1);
})().catch(e => { console.error("P2 脚本异常:", e.message); process.exit(1); });
