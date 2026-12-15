const { run } = require("./verify.cjs");
run(async (p, out) => {
  const r = await p.evaluate(() => {
    const a0 = window.__audit.res();
    window.__audit.place("flame", 3, 8, "player");
    return { a0 };
  });
  console.log("T03 RES0:", JSON.stringify(r));
  await p.waitForTimeout(3000);
  const r2 = await p.evaluate(() => window.__audit.res());
  console.log("T03 RES1:", JSON.stringify(r2));
  if (typeof r2.arcane !== "number" || typeof r2.melee !== "number") throw new Error("三套资源未建立");
  if (r2.melee <= r.a0.melee) throw new Error("耐力未随时间回复");
  const hud = await p.evaluate(() => ({
    arcane: document.getElementById("arcaneTxt").textContent,
    melee: document.getElementById("meleeTxt").textContent,
    ammo: document.getElementById("ammoTxt").textContent
  }));
  console.log("T03 HUD:", JSON.stringify(hud));
  if (!hud.arcane || !hud.melee) throw new Error("HUD 未显示三套资源");
  await p.screenshot({ path: out + "\\T03_资源HUD.png" });
}, "T03_三流派资源");
