/* P3 质变词条 6 条 + 三件套 验收
 * 手册 7 条：nomad 拖塔+8s CD / overload 10 倍伤害 / resonance 5 命中充满 / recycle 100% 返还 /
 *            bloodpact 扣 20 血换塔 / feedback 塔击杀 +3 弹药 / 三件齐 true、缺一件 false
 * 额外：第 8 条三件套生效值（充能期换弹 +3 发）；第 9 条 ERRORS: none（回归在外部脚本跑）
 * 用 d3d11 硬解：swiftshader 只有 8FPS，主循环 dt 被 clamp，8 秒 CD 会被拖成 20 秒墙钟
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
  const out = outDir("P3_质变词条");
  const b = await launch({ headless: true,
    args: ["--no-sandbox", "--enable-gpu", "--use-angle=d3d11", "--ignore-gpu-blocklist"] });
  const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
  const errs = [];
  p.on("pageerror", e => errs.push(String(e).slice(0, 200)));
  p.on("console", m => { if (m.type() === "error") errs.push(m.text().slice(0, 200)); });

  await p.goto("http://127.0.0.1:8099/index.html?autostart=1&v=" + Date.now(),
    { waitUntil: "domcontentloaded" });
  await sleep(3200);

  // 关掉 AI 队友：它会抢击杀，污染「塔击杀 +3 弹药」这类断言
  await p.evaluate(() => window.__audit.aiTune({ enabled: false }));

  // 统一清场：敌人 / 塔 / 掩体全清，相位锁 combat，技能冷却归零
  await p.evaluate(() => {
    window.__p3reset = () => {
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
      S.spawnTimerActive = true;
      S.phase = 'combat';
      for (const c of S.covers) c.dead = true;
      S.movingTower = null; S.nomadCd = 0; S.overloadCd = 0; S.bloodpactCd = 0;
    };
  });

  // ---------- 【1】游牧：拖塔成功 + 冷却 8 秒 ----------
  const nomad = await p.evaluate(async () => {
    const a = window.__audit, S = a.raw;
    window.__p3reset();
    a.grantPerk('nomad');
    const px = S.player.pos.x, pz = S.player.pos.z;
    a.place('mg', px + 3, pz);
    const t0 = S.towers[0];
    const before = { x: +t0.pos.x.toFixed(2), z: +t0.pos.z.toFixed(2) };
    const picked = a.nomadStart();
    const moving = a.nomadState().moving;
    const dropped = a.nomadMoveTo(px + 3, pz - 4);
    const t1 = S.towers[0];
    return { picked, moving, dropped, before,
      after: { x: +t1.pos.x.toFixed(2), z: +t1.pos.z.toFixed(2) },
      cd: a.perkState().nomadCd, cdCfg: a.perkCfg().nomad.cd };
  });
  const moved = Math.hypot(nomad.after.x - nomad.before.x, nomad.after.z - nomad.before.z) > 3;
  ok(nomad.picked && nomad.moving && nomad.dropped && moved
    && Math.abs(nomad.cd - nomad.cdCfg) < 0.2,
    "游牧：塔能拖走，落位后进入 8 秒冷却",
    JSON.stringify({ 前: nomad.before, 后: nomad.after, 位移: +Math.hypot(nomad.after.x - nomad.before.x, nomad.after.z - nomad.before.z).toFixed(2), CD: nomad.cd }));

  // ---------- 【2】过载：自爆造成 10 倍伤害，塔消失 ----------
  const ovl = await p.evaluate(async () => {
    const a = window.__audit, S = a.raw;
    window.__p3reset();
    a.grantPerk('overload');
    const px = S.player.pos.x, pz = S.player.pos.z;
    a.place('mg', px + 3, pz);
    const tw = S.towers[0];
    const base = tw.cfg.damage;
    const e = a.spawn('swarm', tw.pos.x + 1.5, tw.pos.z);
    e.hp = 5000; e.maxHp = 5000;
    await new Promise(r => setTimeout(r, 60));
    const hp0 = e.hp;
    const res = a.overload();
    const hp1 = e.hp;
    return { base, hp0, hp1, lost: +(hp0 - hp1).toFixed(1), res,
      towers: S.towers.filter(t => !t.dead).length, cd: a.perkState().overloadCd };
  });
  ok(ovl.res && ovl.lost >= ovl.base * 10 * 0.99 && ovl.towers === 0,
    "过载：自爆范围内敌人吃满 10 倍塔伤，塔自毁",
    JSON.stringify({ 塔基础伤害: ovl.base, 期望: ovl.base * 10, 实扣: ovl.lost, 命中: ovl.res.hit, 剩余塔: ovl.towers }));

  // ---------- 【3】共振：命中 5 次 → 最近塔充满，攻速 ×2 ----------
  const reso = await p.evaluate(async () => {
    const a = window.__audit, S = a.raw;
    window.__p3reset();
    a.grantPerk('resonance');
    const px = S.player.pos.x, pz = S.player.pos.z;
    a.place('mg', px + 3, pz);
    const e = a.spawn('swarm', px + 7, pz);
    e.hp = 99999; e.maxHp = 99999;
    const trail = [];
    for (let i = 0; i < 5; i++) {
      a.hitEnemy(0, 1, 'weapon', { x: px, y: 1.6, z: pz });
      trail.push(a.towerCharge()[0]);
    }
    return { trail, after: a.towerCharge()[0], step: a.perkCfg().resonance.step, dur: a.perkCfg().resonance.dur };
  });
  ok(reso.after.rateBonusT > reso.dur - 0.6 && Math.abs(reso.after.rateBonusMul - 0.5) < 1e-6,
    "共振：武器命中 5 次充满，塔攻速 ×2 持续 3 秒",
    JSON.stringify({ 每次充能: reso.trail.map(t => t.charge), 满充后: reso.after }));

  // ---------- 【4】回收：拆塔返还 100% ----------
  const rec = await p.evaluate(async () => {
    const a = window.__audit, S = a.raw;
    window.__p3reset();
    a.grantPerk('recycle');
    const px = S.player.pos.x, pz = S.player.pos.z;
    a.place('mg', px + 3, pz);
    const m0 = S.material;
    const r = a.sellNearest();
    return { m0, r, m1: S.material, sellValue: 12, towers: S.towers.filter(t => !t.dead).length };
  });
  ok(rec.r && rec.r.got === rec.sellValue && (rec.m1 - rec.m0) === rec.sellValue && rec.towers === 0,
    "回收：拆塔返还 100% 建材（12）",
    JSON.stringify({ 建材前: rec.m0, 返还: rec.r && rec.r.got, 建材后: rec.m1 }));

  // ---------- 【5】血祭：扣 20 血换一座免费塔 ----------
  const bp = await p.evaluate(async () => {
    const a = window.__audit, S = a.raw;
    window.__p3reset();
    a.grantPerk('bloodpact');
    S.player.hp = 100;
    const px = S.player.pos.x, pz = S.player.pos.z;
    const n0 = S.towers.filter(t => !t.dead).length;
    const okk = a.bloodpact(px + 3, pz);
    return { ok: okk, hp: S.player.hp, n0, n1: S.towers.filter(t => !t.dead).length,
      cd: a.perkState().bloodpactCd, cost: a.perkCfg().bloodpact.hp };
  });
  ok(bp.ok && bp.hp === 100 - bp.cost && bp.n1 === bp.n0 + 1,
    "血祭：扣 20 血，立刻多一座塔",
    JSON.stringify({ 血量前: 100, 血量后: bp.hp, 塔: bp.n0 + "→" + bp.n1, CD: bp.cd }));

  // ---------- 【6】反哺：塔击杀 → 武器 +3 弹药 ----------
  const fb = await p.evaluate(async () => {
    const a = window.__audit, S = a.raw;
    window.__p3reset();
    a.grantPerk('feedback');
    S.res.mechanical = 10; S.ammo = 10;
    const px = S.player.pos.x, pz = S.player.pos.z;
    a.place('mg', px + 3, pz);
    const e = a.spawn('swarm', px + 6, pz);
    e.hp = 1; e.maxHp = 1;
    const a0 = S.res.mechanical;
    const t = Date.now();
    while (Date.now() - t < 4000 && !e.dead) await new Promise(r => setTimeout(r, 50));
    return { a0, a1: S.res.mechanical, dead: !!e.dead, add: a.perkCfg().feedback.ammo };
  });
  ok(fb.dead && fb.a1 === fb.a0 + fb.add,
    "反哺：塔击杀后弹药 +3",
    JSON.stringify({ 弹药前: fb.a0, 弹药后: fb.a1, 击杀: fb.dead }));

  // ---------- 【7】三件套：三件齐 → true；缺一件 → false ----------
  const syn = await p.evaluate(async () => {
    const a = window.__audit;
    const need = a.synergySets()[0].need;
    const owned = a.perks();
    const all = need.every(k => owned[k]);
    const on1 = a.perkState().synergy.includes('loop');
    const loopOn1 = a.perkState().loopOn;
    a.revokePerk('nomad');
    const on2 = a.perkState().synergy.includes('loop');
    a.grantPerk('nomad');
    const on3 = a.perkState().synergy.includes('loop');
    return { need, all, owned: Object.keys(owned), on1, loopOn1, on2, on3 };
  });
  ok(syn.all && syn.on1 && !syn.on2 && syn.on3,
    "三件套：共振+反哺+游牧齐 → 成立；缺一件 → 不成立",
    JSON.stringify({ 需要: syn.need, 持有: syn.owned, 齐: syn.on1, 缺游牧: syn.on2, 补回: syn.on3 }));

  // ---------- 【8】三件套生效值：塔充能期换弹 → 弹药 +3；非充能期 → +0 ----------
  // 走真实键盘路径（keydown 'r' → startReload），不直调内部函数
  const loopBonus = await p.evaluate(async () => {
    const a = window.__audit, S = a.raw;
    window.__p3reset();
    a.grantPerk('nomad'); a.grantPerk('resonance'); a.grantPerk('feedback');
    const px = S.player.pos.x, pz = S.player.pos.z;
    a.place('mg', px + 3, pz);
    a.setWeapon("rifle");                      // 默认武器是长剑（无弹匣、不换弹），必须换成步枪才走得到换弹分支
    const press = k => {
      dispatchEvent(new KeyboardEvent("keydown", { key: k }));
      dispatchEvent(new KeyboardEvent("keyup", { key: k }));
    };
    const reloadOnce = () => {
      S.player.reloading = 0; S.player.reloadDur = 0;
      S.player.ammo = 0;                       // 弹匣空才会真进换弹流程
      S.res.mechanical = 10; S.ammo = 10;      // 储备弹固定基线
      press("r");
      const started = S.player.reloading > 0;
      const got = S.res.mechanical - 10;
      return { started, got };
    };
    S.towers[0].rateBonusT = 3; S.towers[0].rateBonusMul = 0.5;   // 塔在充能期
    const charged = reloadOnce();
    S.towers[0].rateBonusT = 0;                                    // 充能结束
    const plain = reloadOnce();
    return { charged, plain, loopOn: !!(S.synergyOn && S.synergyOn.loop),
      bonus: a.synergySets()[0].reloadBonus };
  });
  ok(loopBonus.loopOn && loopBonus.charged.started && loopBonus.charged.got === loopBonus.bonus
     && loopBonus.plain.got === 0,
    "三件套生效：充能期换弹弹药 +3，非充能期 +0",
    JSON.stringify({ 配置值: loopBonus.bonus, 充能期: loopBonus.charged.got,
      非充能期: loopBonus.plain.got, 成立: loopBonus.loopOn }));

  // 截图：三件套横幅 + 一座被共振充满的塔
  await p.evaluate(async () => {
    const a = window.__audit, S = a.raw;
    window.__p3reset();
    a.grantPerk('nomad'); a.grantPerk('resonance'); a.grantPerk('feedback');
    const cam = window.__TD.camera;
    const dir = cam.getWorldDirection(cam.position.clone());
    const bx = cam.position.x + dir.x * 7, bz = cam.position.z + dir.z * 7;
    a.place('mg', bx, bz);
    S.towers[0].rateBonusT = 3; S.towers[0].rateBonusMul = 0.5;
    const e = a.spawn('swarm', bx + 2, bz);
    e.hp = 9999; e.maxHp = 9999;
    await new Promise(r => setTimeout(r, 200));
  });
  await sleep(300);
  await p.screenshot({ path: out + "\\P3_质变词条.png" });

  fs.writeFileSync(out + "\\P3_验收数据.json",
    JSON.stringify({ nomad, ovl, reso, rec, bp, fb, syn, loopBonus }, null, 1));
  console.log("PASS_COUNT", pass, "FAIL_COUNT", fail);
  console.log("ERRORS:", errs.length ? errs.slice(0, 8) : "none");
  await b.close();
})().catch(e => { console.error("FATAL", e); process.exit(1); });
