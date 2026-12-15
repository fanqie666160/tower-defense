/* cap_tour：参赛打磨用的观感取证巡回（只读截图，不改游戏逻辑）
 * 用途：一次性抓主菜单/战斗/开火/建塔/刷怪/三选一/换枪/Boss 的画面，供人工判断观感差距
 * 跑法：先在本目录起 http://127.0.0.1:8099，再 node tools/cap_tour.cjs
 */
const { launch, outDir } = require("./_env.cjs");

const OUT = outDir("参赛打磨");
const URL = "http://127.0.0.1:8099/index.html";

(async () => {
  const b = await launch({
    headless: true,
    args: ["--no-sandbox", "--enable-gpu", "--use-angle=d3d11", "--ignore-gpu-blocklist"]
  });
  const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
  const errs = [];
  p.on("pageerror", e => errs.push(String(e)));

  const shot = async (name) => {
    try {
      const f = OUT + "\\" + name + ".png";
      await p.screenshot({ path: f });
      console.log("SHOT", f);
    } catch (e) {
      console.log("SHOT-FAIL", name, e.message);
    }
  };

  // 01 主菜单
  await p.goto(URL + "?v=" + Date.now(), { waitUntil: "domcontentloaded" });
  await p.waitForTimeout(3200);
  await shot("01_menu");

  // 02 进战斗
  await p.goto(URL + "?autostart=1&v=" + Date.now(), { waitUntil: "domcontentloaded" });
  await p.waitForTimeout(4000);
  await shot("02_combat");

  // 03 开火瞬间
  await p.mouse.move(640, 360);
  await p.mouse.down();
  await p.waitForTimeout(260);
  await shot("03_fire");
  await p.mouse.up();

  // 04 建塔后的画面
  try {
    await p.evaluate(() => {
      const A = window.__audit;
      A.place("mg", 4, 3, "p1");
      A.place("pierce", -4, 3, "p1");
    });
  } catch (e) { console.log("place fail:", e.message); }
  await p.waitForTimeout(1200);
  await shot("04_towers");

  // 05 一群怪压上来
  try {
    await p.evaluate(() => {
      for (let i = 0; i < 8; i++) {
        const a = i / 8 * Math.PI * 2;
        window.__audit.spawn("swarm", Math.cos(a) * 8, Math.sin(a) * 8);
      }
    });
  } catch (e) { console.log("spawn fail:", e.message); }
  await p.waitForTimeout(1600);
  await shot("05_wave");

  // 06 开火打怪（命中反馈）
  await p.mouse.down();
  await p.waitForTimeout(500);
  await shot("06_hit");
  await p.mouse.up();

  // 07 三选一 / 升级面板（接口不存在就跳过）
  try {
    await p.evaluate(() => { if (window.__audit.rollDraft) window.__audit.rollDraft(); });
  } catch (e) { console.log("draft fail:", e.message); }
  await p.waitForTimeout(1000);
  await shot("07_draft");

  // 08 换到第二把武器
  await p.keyboard.press("2");
  await p.waitForTimeout(700);
  await shot("08_weapon2");

  // 09 Boss 波
  try {
    await p.evaluate(() => { if (window.__audit.jumpWave) window.__audit.jumpWave(10); });
  } catch (e) { console.log("boss fail:", e.message); }
  await p.waitForTimeout(5000);
  await shot("09_boss");

  // 10 开镜（只有突击步枪有开镜，先把武器切回步枪；右键按住也可，Y 是备选键）
  await p.evaluate(() => { try { window.__audit.setWeapon("rifle"); } catch (e) {} });
  await p.waitForTimeout(400);
  await p.keyboard.down("y");
  await p.waitForTimeout(800);
  await shot("10_aim");
  await p.keyboard.up("y");

  try {
    const st = await p.evaluate(() => window.__audit.state());
    console.log("STATE", JSON.stringify(st));
  } catch (e) { console.log("state fail:", e.message); }

  console.log("ERRORS:", errs.length ? errs.join(" | ") : "none");
  await b.close();
})().catch(e => { console.error("CAP 脚本异常:", e.message); process.exit(1); });