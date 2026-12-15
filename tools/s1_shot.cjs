/* S1 截图：设置面板打开态 */
const { launch } = require("./_env.cjs");

(async () => {
  const b = await launch({ headless: true });
  const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
  await p.goto("http://127.0.0.1:8099/index.html", { waitUntil: "domcontentloaded" });
  await p.waitForTimeout(2600);
  await p.click("#settingsBtn");
  await p.waitForTimeout(600);
  await p.screenshot({ path: "E:/workbuddy工作区/01_塔防P0执行/S1_设置面板/S1_设置面板.png" });
  await b.close();
  console.log("截图完成");
})().catch(e => { console.error(e); process.exit(1); });
