/* S1 · 设置面板 验收（体验补完手册 §1.6）
 * 断言：默认值 / 灵敏度 6.3 倍 / FOV / 音量 / 画质像素比 / 刷新保留 / 坏档回默认不清档 / reset / 面板 DOM
 */
const { run } = require("./verify.cjs");

const results = [];
let pass = 0, fail = 0;
function ok(cond, msg, detail) {
  results.push((cond ? "PASS " : "FAIL ") + msg + (detail !== undefined ? " " + JSON.stringify(detail) : ""));
  cond ? pass++ : fail++;
}
const sleep = ms => new Promise(r => setTimeout(r, ms));

run(async (p) => {
  const A = () => p.evaluate(() => window.__audit);

  // fresh 起点：清掉上次跑残留的设置存档（一次性删除，不用 addInitScript——否则【6】刷新保留断言会被它删掉）
  await p.evaluate(() => { try { localStorage.removeItem("td_settings_v1"); } catch (e) {} });
  await p.goto("http://127.0.0.1:8099/index.html", { waitUntil: "domcontentloaded" });
  await sleep(2600);

  // ---------- 【1】首次进入：全部默认 ----------
  await sleep(400);
  const d0 = await p.evaluate(() => window.__audit.settings());
  const C = await p.evaluate(() => window.CFG.settings);
  ok(d0.sens === C.sens.def && d0.volume === C.volume.def && d0.musicVol === C.musicVol.def &&
     d0.fov === C.fov.def && d0.chSize === C.crosshair.def && d0.chColor === C.crosshair.defColor &&
     d0.quality === C.defQuality,
    "S1【1】：首次进入 settings() 全部为默认值", d0);

  // ---------- 【2】灵敏度 10 vs 1 ≈ 6.3 倍 ----------
  await p.evaluate(() => window.__audit.setSetting("sens", 10));
  const probe10 = await p.evaluate(() => window.__audit.sensProbe(100));
  await p.evaluate(() => window.__audit.setSetting("sens", 1));
  const probe1 = await p.evaluate(() => window.__audit.sensProbe(100));
  const ratio = probe10 / probe1;
  ok(Math.abs(ratio - 6.3) / 6.3 <= 0.10, "S1【2】：灵敏度 10/1 的 yaw 变化 ≈ 6.3 倍（±10%）",
    { probe10: +probe10.toFixed(4), probe1: +probe1.toFixed(4), ratio: +ratio.toFixed(3) });

  // ---------- 【3】FOV ----------
  await p.evaluate(() => window.__audit.setSetting("fov", 100));
  const fovNow = await p.evaluate(() => window.__audit.settings().appliedFov);
  ok(fovNow === 100, "S1【3】：setSetting('fov',100) → camera.fov === 100", { fov: fovNow });
  await p.evaluate(() => window.__audit.setSetting("fov", window.CFG.settings.fov.def));

  // ---------- 【4】主音量 ----------
  await p.evaluate(() => window.__audit.setSetting("volume", 0));
  const g0 = await p.evaluate(() => window.SFX.getMasterGain());
  await p.evaluate(() => window.__audit.setSetting("volume", 100));
  const g100 = await p.evaluate(() => window.SFX.getMasterGain());
  ok(g0 === 0 && Math.abs(g100 - 0.75) < 1e-9, "S1【4】：volume 0 → 主增益 0；100 → 增益恢复 0.75",
    { g0, g100 });
  await p.evaluate(() => window.__audit.setSetting("volume", window.CFG.settings.volume.def));

  // ---------- 【5】画质 → 像素比变化 ----------
  const prHigh = await p.evaluate(() => window.__TD.renderer.getPixelRatio());
  await p.evaluate(() => window.__audit.setSetting("quality", "low"));
  const prLow = await p.evaluate(() => window.__TD.renderer.getPixelRatio());
  ok(prLow !== prHigh && prLow === 0.8, "S1【5】：setSetting('quality','low') → 像素比变化",
    { high: prHigh, low: prLow });
  await p.evaluate(() => window.__audit.setSetting("quality", "high"));

  // ---------- 【6】改值后刷新页面，值保留 ----------
  await p.evaluate(() => window.__audit.setSetting("sens", 7));
  await p.evaluate(() => window.__audit.setSetting("chSize", 6));
  await p.goto("http://127.0.0.1:8099/index.html", { waitUntil: "domcontentloaded" });
  await sleep(2600);
  const d6 = await p.evaluate(() => window.__audit.settings());
  ok(d6.sens === 7 && d6.chSize === 6, "S1【6】：刷新页面后设置保留（sens=7, chSize=6）",
    { sens: d6.sens, chSize: d6.chSize });

  // ---------- 【7】坏档 → 回默认、不清档、无报错 ----------
  await p.evaluate(() => {
    localStorage.setItem("td_settings_v1", "{oops not json!!");
    localStorage.setItem("s1_marker", "keep-me");          // 证明坏档不清其它数据
  });
  await p.goto("http://127.0.0.1:8099/index.html", { waitUntil: "domcontentloaded" });
  await sleep(2600);
  const d7 = await p.evaluate(() => window.__audit.settings());
  const marker = await p.evaluate(() => localStorage.getItem("s1_marker"));
  ok(d7.sens === C.sens.def && d7.volume === C.volume.def && d7.chSize === C.crosshair.def &&
     marker === "keep-me",
    "S1【7】：td_settings_v1 写成乱码 → 刷新回默认、不清档", { sens: d7.sens, marker });

  // ---------- 【8】reset 后全部回默认 ----------
  const d8 = await p.evaluate(() => {
    window.__audit.setSetting("sens", 10);
    window.__audit.setSetting("volume", 90);
    window.SETTINGS.reset();
    return window.__audit.settings();
  });
  ok(d8.sens === C.sens.def && d8.volume === C.volume.def && d8.musicVol === C.musicVol.def &&
     d8.fov === C.fov.def && d8.quality === C.defQuality,
    "S1【8】：reset() 后全部回默认", d8);

  // ---------- 【9】面板 DOM：入口存在 / 打开 / 控件齐全 / Esc 只关面板 ----------
  const dom1 = await p.evaluate(() => {
    const btn = document.getElementById("settingsBtn");
    const pauseBtn = document.getElementById("pauseSettingsBtn");
    window.__audit.settingsOpen();
    const panel = document.getElementById("settingsPanel");
    const sliders = panel.querySelectorAll('input[type="range"]').length;
    const segs = panel.querySelectorAll(".set-seg").length;
    return { btn: !!btn, pauseBtn: !!pauseBtn, open: !panel.classList.contains("hidden"), sliders, segs };
  });
  ok(dom1.btn && dom1.pauseBtn && dom1.open && dom1.sliders >= 4 && dom1.segs >= 6,
    "S1【9】：主菜单+暂停菜单有入口，面板打开且滑块/分段控件齐全", dom1);
  await p.keyboard.press("Escape");
  await sleep(200);
  const escClosed = await p.evaluate(() => {
    const panel = document.getElementById("settingsPanel");
    return panel.classList.contains("hidden");
  });
  ok(escClosed, "S1【9】：Esc 关闭设置面板（不进暂停）", { escClosed });

  for (const line of results) console.log(line);
  console.log("RESULT: PASS_COUNT " + pass + " FAIL_COUNT " + fail);
}, "01_塔防P0执行/S1_设置面板");
