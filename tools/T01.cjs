const { run } = require("./verify.cjs");

// 从 scene 里找出 90° 扇形 mesh，读几何与颜色（不依赖 console.log）
const readSector = () => {
  let sec = null;
  for (const g of window.__TD.scene.children) {
    if (!g.children) continue;
    for (const c of g.children) {
      const pa = c.geometry && c.geometry.parameters;
      if (pa && pa.thetaLength !== undefined && Math.abs(pa.thetaLength - Math.PI / 2) < 0.01) {
        sec = { theta: +pa.thetaLength.toFixed(3), color: '#' + c.material.color.getHexString() };
      }
    }
  }
  return sec;
};

run(async (p, out) => {
  // 站到远处，常态眼高 1.7m（|Δh|=1.7 → 黄）
  await p.evaluate(() => { window.__audit.teleport(0, 18); });
  await p.waitForTimeout(500);
  await p.mouse.move(640, 300);
  await p.mouse.click(640, 300, { button: "right" });   // 步枪右键按住是开镜，开轮盘要用快速单击
  await p.waitForTimeout(300);
  await p.screenshot({ path: out + "\\T01_扇形.png" });

  // 临时隐藏轮盘 UI，拍纯地面预览（UI 遮挡中心，无法判断形状）
  await p.evaluate(() => { document.getElementById('wheel').style.visibility = 'hidden'; });
  await p.waitForTimeout(120);
  const secNormal = await p.evaluate(readSector);
  console.log("T01 SECTOR_NORMAL:", JSON.stringify(secNormal));
  await p.screenshot({ path: out + "\\T01_扇形_无UI.png" });
  await p.evaluate(() => { document.getElementById('wheel').style.visibility = ''; });
  await p.mouse.up({ button: "right" });

  // 断言：放塔后 yaw 有值且为数字
  const r = await p.evaluate(() => {
    window.__audit.place("mg", 3, 10, "player");
    const t = window.__audit.towers().find(t => t.pos[0] === 3);
    return { yaw: t && t.yaw, hasYaw: typeof t.yaw === "number" && !isNaN(t.yaw) };
  });
  console.log("T01 ASSERT:", JSON.stringify(r));
  if (!r.hasYaw) throw new Error("塔 yaw 未写入");
  if (!secNormal || Math.abs(secNormal.theta - Math.PI / 2) > 0.01) throw new Error("扇形不是 90°");

  // 模拟 |Δh| > 3m 的高处站位，验证扇形变红
  const dh = await p.evaluate(() => {
    const pl = window.__audit.raw.player;
    pl.pos.y = 5; pl.vy = 0;
    return Math.abs(0 - pl.pos.y);
  });
  await p.mouse.move(640, 300);
  await p.mouse.down({ button: "right" });
  await p.evaluate(() => { document.getElementById('wheel').style.visibility = 'hidden'; });
  await p.waitForTimeout(120);
  const secHigh = await p.evaluate(readSector);
  console.log("T01 DH:", JSON.stringify(dh), "SECTOR_HIGH:", JSON.stringify(secHigh));
  await p.screenshot({ path: out + "\\T01_扇形_高处红色.png" });
  await p.evaluate(() => { document.getElementById('wheel').style.visibility = ''; });
  await p.mouse.up({ button: "right" });

  if (dh <= 3 || secHigh.color !== '#f87171') throw new Error("高低差三色标未生效");
}, "T01_射界扇形预览");
