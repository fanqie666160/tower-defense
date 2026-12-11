/* P5 · 双人协同：共享视野 / 协同处决 / 互赠资源
 * 实现抽成独立文件：main.js 已 5127/5200 行，P5 三件事全塞进去必破线（手册新增强制规则）。
 *
 * 单机可测（手册 5.4）：AI 队友 S.ally 就是第二个玩家——
 *   协同处决 = 玩家命中后 1.5s 内 AI 队友再命中同一只（走真实 damageEnemy 的 ally 分支）；
 *   互赠     = 玩家把弹药/建材转给队友（弹药走 SRES 学派储备，建材走 addMaterial 记账）；
 *   共享视野 = 相机切到队友视角 3s 后自动回来。
 *
 * 联机说明（NET 卡已接通）：联机时协同处决由服务端裁决（damageEnemy 1.5s 窗口 → coopExecute
 * 广播，本端只放表现）；互赠走 gift 消息（服务端校验距离/冷却 + 建材权威转账，弹药双方本地记账）。
 * noteHit 在联机下短路（服务端 hitLog 才是权威），单机 AI 队友路径完全不变。
 */
window.createCoop = function (ctx) {
  const { CFG, S, toast, floatText, FX, SFX, SRES, addMaterial, damageEnemy, getCamera, Net } = ctx;
  const C = CFG.coop;
  // camera 在工厂创建时还没 initRenderer（照 perks.js 的处理方式改走惰性取用）
  const camera = () => getCamera();
  // NET：Net 是惰性 getter（工厂创建早于网络层就绪），统一走这里的发送
  const netSend = m => {
    const n = typeof Net === 'function' ? Net() : window.Net;
    if (n && n.connected) n.send(m);
  };

  const hitLog = new Map();                 // enemy -> { player: ms, ally: ms }
  let spectateT = 0;                        // 共享视野剩余秒数（>0 = 正在看队友）
  let giftCd = 0;                           // 互赠冷却剩余
  const stats = { executes: 0, gifts: 0, spectates: 0 };

  const allyAlive = () => {
    const a = S.ally;
    return !!(a && a.mesh && a.mesh.visible && !a.down && !a.soul);
  };
  const deny = (reason, msg) => { SFX.deny(); toast(msg); return { ok: false, reason, msg }; };

  // ---------- 共享视野：队友倒地/灵魂态按 Tab，3s 内看队友视角 ----------
  function trySpectate() {
    if (spectateT > 0) return { ok: true, again: true, left: +spectateT.toFixed(2) };
    const a = S.ally;
    if (!a || !a.mesh || !a.mesh.visible) return deny('no-ally', '没有队友可看');
    if (!(a.down || a.soul)) return deny('alive', '队友还站着，倒地/灵魂态才需要共享视野');
    spectateT = C.spectate.duration;
    stats.spectates++;
    SFX.soul();
    toast('共享视野 ' + C.spectate.duration + 's —— 队友视角');
    return { ok: true, duration: C.spectate.duration };
  }

  // 每帧在玩家相机更新之后调用：正处共享视野则把相机钉到队友头上
  function applyCamera() {
    const a = S.ally;
    if (!a) return;
    // 队友眼睛高度：pos.y(1.7) + eye；朝向跟队友一致（模型正面 +Z，相机看 -Z，所以 yaw+π）
    camera().position.set(a.pos.x, a.pos.y + C.spectate.eye, a.pos.z);
    camera().rotation.set(0, (a.aim || 0) + Math.PI, 0, 'YXZ');
  }

  // ---------- 协同处决：两个不同的人在 windowMs 内先后命中同一敌人 ----------
  // 由 damageEnemy 的 weapon 命中分支调用；owner: 'player' | 'ally'
  // NET：联机时服务端 hitLog 是权威，本函数短路（表现走 main.js 的 coopExecute 事件）
  function noteHit(e, owner) {
    if (S.net.active) return false;
    if (!e || e.dead || !e.pos || (owner !== 'player' && owner !== 'ally')) return false;
    const now = performance.now();
    let rec = hitLog.get(e);
    if (!rec) { rec = {}; hitLog.set(e, rec); }
    rec[owner] = now;
    const other = owner === 'player' ? 'ally' : 'player';
    const prev = rec[other];
    if (prev == null || now - prev > C.execute.windowMs) return false;   // 同一个人补刀不算
    rec.player = rec.ally = 0;                                           // 结算后清窗，防止连环处决
    return execute(e, owner);
  }

  function execute(e, by) {
    // P20：P17 之后 BOSS 分型号（boss / boss_scrapper / boss_airtower / boss_dropship），
    // 只认 'boss' 会让第 2 关三只 BOSS 被「玩家 + 队友各一枪」直接秒掉
    const isBoss = e.type === 'boss' || String(e.type).indexOf('boss_') === 0;
    if (C.execute.bossImmune && isBoss) {
      floatText(e.pos, '免疫', 0xff8a8a);
      SFX.deny();
      toast('首领免疫协同处决');
      return false;
    }
    stats.executes++;
    FX.ring(e.pos, C.execute.ringRadius, 0xffd166, 0.55);
    FX.ring(e.pos, C.execute.ringRadius * 0.6, 0xffffff, 0.35);
    SFX.execute();
    floatText(e.pos, '协同处决', 0xffd166, true);
    toast('协同处决！' + (e.cfg && e.cfg.name ? e.cfg.name : e.type));
    // 秒杀走真实 damageEnemy（击杀奖励/分裂等链路照常触发）；×20 抵消护甲减伤兜底
    damageEnemy(e, Math.max(e.hp, 1) * 20, 'execute');
    return true;
  }

  // ---------- 互赠资源：面向队友 3m 内按 Z，转 5 弹药 + 10 建材，3s 冷却 ----------
  // NET：联机目标 = 快照里的远端玩家；本地只做冷却/距离/面向预检，服务端权威校验转账
  function tryGift() {
    if (giftCd > 0) return deny('cooldown', '互赠冷却 ' + giftCd.toFixed(1) + 's');
    if (S.net.active) {
      const peers = Object.entries(S.remotePlayers || {});
      if (!peers.length) return deny('no-ally', '队友不在这里');
      let bestId = null, bestD = Infinity;
      const p = S.player.pos;
      for (const [id, r] of peers) {
        if (r.down || r.soul) continue;
        const d = Math.hypot(r.x - p.x, r.z - p.z);
        if (d < bestD) { bestD = d; bestId = id; }
      }
      if (!bestId) return deny('no-ally', '队友不在这里');
      if (bestD > C.gift.range) {
        return deny('range', '队友在 ' + bestD.toFixed(1) + 'm 外，走近 ' + C.gift.range + 'm 再给');
      }
      // 面向判定（与单机同款）
      const r = S.remotePlayers[bestId];
      const dot = (-Math.sin(S.player.yaw) * (r.x - p.x) - Math.cos(S.player.yaw) * (r.z - p.z)) / (bestD || 1);
      if (dot < C.gift.faceDot) return deny('facing', '先面向队友再按 ' + C.gift.key);
      netSend({ type: 'gift', targetId: bestId });
      giftCd = C.gift.cooldown;              // 本地预置冷却（服务端 giftDone/fail 再校正体验）
      stats.gifts++;
      return { ok: true, net: true, dist: +bestD.toFixed(2) };
    }
    if (!allyAlive()) return deny('no-ally', '队友不在这里');
    const a = S.ally, p = S.player.pos;
    const d = Math.hypot(a.pos.x - p.x, a.pos.z - p.z);
    if (d > C.gift.range) {
      return deny('range', '队友在 ' + d.toFixed(1) + 'm 外，走近 ' + C.gift.range + 'm 再给');
    }
    // 面向判定：玩家视线与「指向队友」方向的夹角（faceDot 越大要求越正）
    const dot = (-Math.sin(S.player.yaw) * (a.pos.x - p.x) - Math.cos(S.player.yaw) * (a.pos.z - p.z)) / (d || 1);
    if (dot < C.gift.faceDot) return deny('facing', '先面向队友再按 ' + C.gift.key);

    // 弹药：从当前学派储备扣，转给队友独立账户（S.ally.ammo）
    const poolKey = 'mechanical';                    // 六把武器共用 mechanical 储备池（T03 资源表）
    const ammoPool = S.res[poolKey];
    const giveAmmo = Math.min(C.gift.ammo, Math.floor(ammoPool));
    if (giveAmmo < 1 && S.material < 1) return deny('empty', '没有可给的东西');
    if (giveAmmo > 0) { SRES.take(poolKey, giveAmmo); a.ammo = (a.ammo || 0) + giveAmmo; }
    // 建材：走 P1 记账（负数 = 转出），联机时 addMaterial 自己发 material 消息
    const giveMat = Math.min(C.gift.material, S.material);
    if (giveMat > 0) { addMaterial(-giveMat); a.material = (a.material || 0) + giveMat; }
    giftCd = C.gift.cooldown;
    stats.gifts++;
    FX.ring(a.pos, 1.6, 0x7ee0ff, 0.4);
    SFX.upgrade();
    toast('已给队友 ' + giveAmmo + ' 弹药 / ' + giveMat + ' 建材');
    return { ok: true, ammo: giveAmmo, material: giveMat, dist: +d.toFixed(2) };
  }

  // NET ①：服务端 coopExecute 广播的表现（本地单机 execute() 的视觉/听觉部分复用）
  function showExecute(x, z) {
    const pos = { x, y: 0.8, z };
    FX.ring(pos, C.execute.ringRadius, 0xffd166, 0.55);
    FX.ring(pos, C.execute.ringRadius * 0.6, 0xffffff, 0.35);
    SFX.execute();
    floatText(pos, '协同处决', 0xffd166, true);
    stats.executes++;
  }

  // ---------- 每帧：冷却 / 视野计时 / 命中记录过期清理 ----------
  function update(dt) {
    if (giftCd > 0) giftCd = Math.max(0, giftCd - dt);
    if (spectateT > 0) {
      applyCamera();
      spectateT -= dt;
      if (spectateT <= 0) { spectateT = 0; toast('视野已回到自己'); SFX.revive(); }
    }
    if (hitLog.size > 48) {                     // 防泄漏：只留窗口内 + 最近几条
      const cut = performance.now() - C.execute.windowMs * 2;
      for (const [k, rec] of hitLog) {
        if ((rec.player || 0) < cut && (rec.ally || 0) < cut) hitLog.delete(k);
      }
    }
  }

  function state() {
    return {
      spectate: +spectateT.toFixed(2), giftCd: +giftCd.toFixed(2),
      executes: stats.executes, gifts: stats.gifts, spectates: stats.spectates,
      tracked: hitLog.size,
      ally: { ammo: S.ally.ammo || 0, material: S.ally.material || 0 }
    };
  }

  return { update, trySpectate, tryGift, noteHit, showExecute, state };
};
