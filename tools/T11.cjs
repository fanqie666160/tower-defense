const { run } = require("./verify.cjs");
run(async (p, out) => {
  const r = await p.evaluate(() => {
    const types = window.__audit.towerTypes();
    const placed = [];
    types.forEach((t, i) => { window.__audit.place(t, -12 + i * 3, 6, "player"); placed.push(t); });
    return { count: types.length, types, towers: window.__audit.state().towers,
      wheel: document.querySelectorAll("#wheelSectors .wheel-sector").length };
  });
  console.log("T11:", JSON.stringify(r));
  if (r.count < 9) throw new Error("塔不足 9 座");
  if (r.towers < 9) throw new Error("有塔放置失败，实际 " + r.towers);
  if (r.wheel !== r.count) throw new Error("轮盘扇区数与塔数不一致：" + r.wheel);

  await p.waitForTimeout(8000);   // 让召唤塔 / 墙面跑起来
  const after = await p.evaluate(() => ({
    towers: window.__audit.state().towers,
    enemies: window.__audit.state().enemies,
    pets: window.__audit.raw.towers.filter(t => t.pet).length,
    killed: window.__audit.stats().kills
  }));
  console.log("T11 AFTER_8S:", JSON.stringify(after));
  if (after.pets < 2) throw new Error("召唤塔未生成召唤物");

  // 轮盘：开一次看 9 个扇区可见
  await p.evaluate(() => window.__audit.raw.player.buildCd = 0);
  await p.mouse.move(640, 300);
  await p.mouse.click(640, 300, { button: "right" });   // 步枪右键按住是开镜，开轮盘要用快速单击
  await p.waitForTimeout(300);
  await p.screenshot({ path: out + "\\T11_九塔.png" });
  await p.mouse.up({ button: "right" });
}, "T11_九种塔");
