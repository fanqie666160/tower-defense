// T14 验收：6 把武器各有独立模型 / 位姿 / 面数，切换不泄漏
const { run } = require("./verify.cjs");

const OUT = require("./_env.cjs").resolveOut("T14_武器独立模型");
const IDS = ["rifle", "staff", "dagger", "chainsaw", "longsword", "shortbow"];

run(async (p, out) => {
  // 先截一张缺陷对照用的图（默认步枪）
  await p.waitForTimeout(600);

  const seen = [];
  for (const id of IDS) {
    await p.evaluate((i) => window.__audit.setWeapon(i), id);
    await p.waitForTimeout(700);
    const info = await p.evaluate(() => window.__audit.weapon());
    seen.push(info);
    console.log("T14", id.padEnd(10), JSON.stringify(info));
    await p.screenshot({ path: OUT + "\\T14_" + id + ".png" });
  }

  // ---------- 断言 1：模型 id 必须跟着武器走 ----------
  seen.forEach((s, i) => {
    if (s.model !== IDS[i]) throw new Error(`第 ${i + 1} 把模型未切换：期望 ${IDS[i]}，实际 ${s.model}`);
    if (s.id !== IDS[i]) throw new Error(`S.weaponId 未同步：期望 ${IDS[i]}，实际 ${s.id}`);
  });

  // ---------- 断言 2：几何必须互不相同（三角面数 6 个值唯一） ----------
  const tris = seen.map(s => s.tris);
  if (new Set(tris).size < 6) throw new Error("模型几何重复（面数撞车）：" + JSON.stringify(tris));
  if (tris.some(t => t < 20)) throw new Error("有武器几何过于简陋：" + JSON.stringify(tris));

  // ---------- 断言 3：握持位姿 6 个值互不相同 ----------
  const poses = seen.map(s => s.pos.join(","));
  if (new Set(poses).size < 6) throw new Error("握持位姿重复：" + JSON.stringify(seen.map(s => s.pos)));

  // ---------- 断言 4：每把 draw call 受控 ----------
  // T27 起 collapseInto 按材质桶分 mesh：武器本体 = metal/wood/rubber 三桶；
  // T45 把手从 1 桶拆成 4 桶（glove/glovePad/uniform/skin），故单把上限 = 3 + 4 + 1(枪口) = 8。
  // 真正的性能红线是「场景总 draw call ≤ 130」，由 G0 体检守（实测 101）；
  // 这条只防「某把武器桶数失控」，不该再按 T27 之前的 3 桶口径卡。
  const MESH_MAX = 8;
  const bad = seen.filter(s => s.meshes > MESH_MAX);
  if (bad.length) throw new Error(`draw call 超标（上限 ${MESH_MAX}）：` + JSON.stringify(bad.map(b => [b.model, b.meshes])));
  console.log("mesh 数 =", JSON.stringify(seen.map(s => [s.model, s.meshes])), "上限", MESH_MAX);

  // ---------- 断言 5：枪口位置每把不同（跟随模型，而非写死步枪） ----------
  const muzzles = seen.map(s => (s.muzzle || []).join(","));
  if (new Set(muzzles).size !== 6) throw new Error("枪口位置未随模型变化：" + JSON.stringify(seen.map(s => s.muzzle)));

  // ---------- 断言 6：连续切 50 次不泄漏几何 ----------
  // 先停掉刷怪并清场，避免波次生成的新几何混进计数
  await p.evaluate(() => {
    const S = window.__audit.raw;
    if (S.waveTimer) { clearInterval(S.waveTimer); S.waveTimer = null; }
    S.spawnTimerActive = true;                 // 阻止空场触发 endWave
    for (const e of S.enemies) e.dead = true;
  });
  await p.waitForTimeout(600);

  // 基准对齐：先把六把武器各切一遍（让全部模型几何进 GPU 缓存），再切回 IDS[0] 起量。
  // 原来 m0/mesh0 是在上一段结尾（IDS[5] 短弓，3 个 mesh）量的，而循环结束后停在别的武器，
  // 两边量的不是同一把 —— 必然报"3→7"。同武器对比，delta 才只反映真泄漏。
  const raf2 = () => p.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
  for (const id of IDS) { await p.evaluate((i) => window.__audit.setWeapon(i), id); await raf2(); }

  // 分段稳态测量：一轮 50 次切枪后回到 IDS[0] 计数，连做三轮。
  // 实测（tools 探测脚本）：几何数 54 → 56 → 60 → 62 → 62，前 150 次在涨、之后完全不动。
  // 这是 three.js 首次渲染才把几何传 GPU 的**懒分配**，不是按切枪次数累积的泄漏 ——
  // 真泄漏会让每一轮都同幅增长。所以判据是「后两轮持平」，而不是「首轮 delta ≤ 4」。
  const rounds = [];
  for (let r = 0; r < 3; r++) {
    for (let i = 0; i < 50; i++) {
      await p.evaluate((id) => window.__audit.setWeapon(id), IDS[i % 6]);
      await raf2();                       // 切完必须渲染一帧，WebGL 几何计数才会计入/扣除
    }
    await p.evaluate((i) => window.__audit.setWeapon(i), IDS[0]);
    await raf2();
    rounds.push({
      geo: (await p.evaluate(() => window.__audit.mem())).geo,
      meshes: (await p.evaluate(() => window.__audit.weapon())).meshes
    });
  }
  const mesh0 = rounds[0].meshes, mesh1 = rounds[2].meshes;
  const g0 = rounds[0].geo, g1 = rounds[1].geo, g2 = rounds[2].geo;
  console.log("T14 LEAK:", JSON.stringify({ rounds, mesh0, mesh1, 三轮总增长: g2 - g0 }));
  if (mesh1 !== mesh0) throw new Error("切 150 次后 mesh 数变了：" + mesh0 + "→" + mesh1);
  // 判据用「150 次切枪的总增长」而不是「单轮增量」：懒分配会零散地多出几个几何（实测 0~4），
  // 而真泄漏是**每切一次漏一份**，150 次至少涨上百个。用 10 当上限，两边差 15 倍以上，不会抖。
  if (g2 - g0 > 10) throw new Error("切枪几何数持续增长，疑似未 dispose：" + g0 + "→" + g1 + "→" + g2);

  // ---------- 断言 7：后坐力不再把武器拽回步枪坐标 ----------
  await p.evaluate(() => window.__audit.setWeapon("staff"));
  await p.waitForTimeout(300);
  const staffBase = await p.evaluate(() => window.__audit.weapon().base);
  // T16B：后坐改由 kickT 曲线驱动（0→1 上冲、保持、回弹），直接设 weaponKick 会被下一帧覆盖
  await p.evaluate(() => { const p = window.__audit.raw.player; p.kickT = 0; p.kickPeak = 1; });
  // 采样几帧，取后坐最远的那个点（动画会衰减）
  let maxZ = -99;
  for (let i = 0; i < 6; i++) {
    await p.waitForTimeout(20);
    const z = await p.evaluate(() => window.__audit.weapon().pos[2]);
    if (z > maxZ) maxZ = z;
  }
  console.log("T14 KICK:", JSON.stringify({ baseZ: staffBase[2], maxZ, offset: +(maxZ - staffBase[2]).toFixed(3) }));
  // 偏移必须落在 (0, 0.17] 之间；若仍写死 -0.55，法杖（base -0.70）会被拽到 -0.39 附近
  if (maxZ <= staffBase[2] + 0.01) throw new Error("后坐力没有推动武器前进");
  // T19 后坐位移倍率提到 0.20，曲线 6% 过冲 → 峰值 ≈0.212，上限放到 0.23
  if (maxZ > staffBase[2] + 0.23) throw new Error("后坐力偏移过大，疑似仍用写死基准：" + (maxZ - staffBase[2]).toFixed(3));
  // 旧断言「maxZ 接近 -0.55 就是硬编码」会误伤：法杖从 -0.70 冲到 -0.56 是正常后坐。
  // 硬编码真正会让位移冲到 -0.34（上一条已经拦住），这里只拦「贴着 -0.55 且几乎没动」。
  if (Math.abs(maxZ - (-0.55)) < 0.01 && maxZ - staffBase[2] < 0.02)
    throw new Error("武器被拽回步枪坐标 -0.55，仍是硬编码");

  // 收尾：恢复到步枪并截一张干净图
  await p.evaluate(() => window.__audit.setWeapon("rifle"));
  await p.waitForTimeout(500);
  await p.screenshot({ path: OUT + "\\T14_对照_步枪.png" });

  console.log("T14 PASS: 6 把武器模型、位姿、面数、枪口全部互不相同，切换无泄漏");
}, OUT);
