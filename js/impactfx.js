// impactfx.js — T16B 打击爽感 / T19 冲击三件套（顿帧 · 屏幕震动 · 全屏白闪 · FOV 冲击）
// 从 main.js 抽出的纯表现层：只写 S 上的状态字段与 DOM，不碰玩法判定。
window.createImpactFx = function (ctx) {
  const { S, CFG, D } = ctx;
  const CAM = () => ctx.getCamera();    // 相机晚于本工厂创建，走惰性取用

  // ===== T16B：打击爽感（顿帧 / 后坐曲线 / 同帧反馈 / 受击三层 / 伤害合并）=====
  // J5 受击三层时长（T19：直接引用配置，juiceTune 热调即生效）
  const HIT_T = CFG.juice.hit3;
  const KNOCK_DIST = () => CFG.juice.hit3.dist;

  // J1：顿帧统一入口。T19 上限放到 120ms（击杀需要明显"停一下"），超过就是卡死感
  function hitStop(sec) {
    S.hitStop = Math.min(CFG.juice.hitStop.cap, Math.max(S.hitStop || 0, sec || 0));
    // 峰值留档：24ms 的顿帧在 60fps 下只活一帧多，外部采样很容易正好读到衰减后的值
    if (S.hitStop > S.__hitStopPeak) S.__hitStopPeak = S.hitStop;
  }

  // ===== T19：冲击三件套（屏幕震动 / 全屏白闪 / 镜头 FOV 冲击）=====
  // 震动取较大值：叠加会把镜头甩到晕
  function shakeAt(v) { S.viewShake = Math.max(S.viewShake || 0, v || 0); }

  // 全屏白闪：用 opacity 过渡而不是 CSS 动画——动画在读层叠里不好采样，无头截图也容易扑空
  function impactFlash(strength, ms) {
    const el = D.impactFlash; if (!el) return;
    const k = strength == null ? CFG.juice.flash.kill : strength;
    el.style.transition = 'none';
    el.style.opacity = String(k);
    void el.offsetWidth;                                  // 强制回流，让上面的 0 时长先生效
    el.style.transition = 'opacity ' + ((ms || CFG.juice.flash.killMs) / 1000).toFixed(3) + 's ease-out';
    el.style.opacity = '0';
    S.fx.domFlash++;                                      // 计数：连续击杀时外部可取证
  }

  // 击杀/重击镜头冲击：FOV 瞬压 + 镜头下沉，两者都指数回弹
  function punchCamera(fovDeg, dip) {
    const p = CFG.juice.punch;
    S.fovPunch = Math.min(14, (S.fovPunch || 0) + (fovDeg == null ? p.fov : fovDeg));
    S.camDip = Math.min(0.12, (S.camDip || 0) + (dip == null ? p.dip : dip));
  }

  const BASE_FOV = 75;
  function updateCameraPunch(dt) {
    const p = CFG.juice.punch;
    if (S.fovPunch > 0.02) {
      S.fovPunch *= Math.exp(-dt * 3.4 / p.back);      // back 秒基本归零
      CAM().fov = BASE_FOV - S.fovPunch;
      CAM().updateProjectionMatrix();
    } else if (CAM().fov !== BASE_FOV) {
      S.fovPunch = 0; CAM().fov = BASE_FOV; CAM().updateProjectionMatrix();
    }
    if (S.camDip > 0.0005) {
      CAM().position.y -= S.camDip;                   // 只影响本帧渲染，下一帧已被 copy 覆盖
      S.camDip *= Math.exp(-dt * 11);
      if (S.camDip < 0.0005) S.camDip = 0;
    }
  }

  return { hitStop, shakeAt, impactFlash, punchCamera, updateCameraPunch,
           hit3: HIT_T, knockDist: KNOCK_DIST };
};
