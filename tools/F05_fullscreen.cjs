/* F05：全屏入口自检
 * 验证：点「第 1 关」开始 → 是否进入 Fullscreen；Alt+Enter 是否能切回窗口
 * 无头环境下 Fullscreen API 可能被拒（不是用户手势/策略限制），脚本会把真实结果原样打印
 */
const { launch } = require("./_env.cjs");

(async () => {
  const b = await launch({ headless: true, args: ["--no-sandbox"] });
  const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
  const errs = [];
  p.on("pageerror", e => errs.push(String(e)));

  await p.goto("http://127.0.0.1:8099/index.html?v=" + Date.now(), { waitUntil: "domcontentloaded" });
  await p.waitForTimeout(2600);
  await p.click("#startBtn");
  await p.waitForTimeout(1500);

  const s1 = await p.evaluate(() => ({
    fs: !!document.fullscreenElement,
    mode: window.__audit ? window.__audit.raw.mode : "n/a",
    phase: window.__audit ? window.__audit.state().phase : "n/a"
  }));
  console.log("F05 START:", JSON.stringify(s1));

  await p.keyboard.press("Alt+Enter");
  await p.waitForTimeout(700);
  const s2 = await p.evaluate(() => !!document.fullscreenElement);
  console.log("F05 ALT_ENTER:", JSON.stringify({ fs: s2 }));

  console.log("ERRORS:", errs.length ? errs.join(" | ") : "none");
  await b.close();
})().catch(e => { console.error("F05 异常:", e.message); process.exit(1); });