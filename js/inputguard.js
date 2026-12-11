// inputguard.js — 指针锁定生命周期（T15）+ 插件遮罩物理清扫（F04）
// 从 main.js 抽出的输入防御层：不碰玩法判定。dragLook 状态挪到 S.dragLook（bindInput 要读写）。
window.createInputGuard = function (ctx) {
  const { S, setLockHint, onResize } = ctx;
  const RENDERER = () => ctx.getRenderer();   // renderer 晚于本工厂创建，走惰性取用

  // ===== 指针锁定生命周期（T15 修复）=====
  // 内嵌（iframe / WebView2 面板）里指针锁定不可靠：浏览器会把系统光标夹在 canvas 矩形内，
  // 切走后夹子不释放，桌面鼠标就只能在小矩形里移动。所以内嵌模式不锁，改「按住左键拖动」转视角。
  const EMBEDDED = (() => { try { return window.self !== window.top; } catch (_) { return true; } })();

  // 唯一的光标夹子释放入口：任何丢焦点/卸载路径都走这里
  // 画布是否铺满窗口（容差 4px）。Chromium 的指针锁定会把系统光标夹进 canvas 矩形，
  // 画布一旦小于窗口，光标就会被永久关在那块小区域 —— 这就是"鼠标只能动半边"的根因。
  function canvasFillsWindow() {
    const cv = RENDERER() && RENDERER().domElement;
    if (!cv) return false;
    const r = cv.getBoundingClientRect();
    return Math.abs(r.width - innerWidth) <= 4 && Math.abs(r.height - innerHeight) <= 4;
  }

  // 锁定成功后复核：几何不对就立刻交还光标，不依赖任何外部工具
  function verifyLockGeometry() {
    setTimeout(function () {
      if (!document.pointerLockElement) return;
      if (!canvasFillsWindow()) {
        try { onResize(); } catch (_) {}
        if (!canvasFillsWindow()) {
          releasePointer();
          setLockHint(true, '画布尺寸异常，已自动释放光标');
        }
      }
    }, 300);
  }

  function releasePointer() {
    if (document.pointerLockElement) {
      // P4：主动放锁要打标记。exitPointerLock 是异步的，pointerlockchange 可能
      // 晚到好几百毫秒——那时相位可能已经切回 combat，会被误判成「意外丢锁」自动暂停。
      S.lockVoluntary = true;
      try { document.exitPointerLock(); } catch (_) {}
    }
    S.pointerLocked = false;
    S.lockPending = false;
    S.mouse.down = false;
    S.dragLook = false;
  }



  // ===== F04：插件遮罩清扫（F02 之后真正的解法）=====
  // F02 只挡住了「在 document 上监听」的插件。crxMouse 这一类由内容脚本在 document_start 注入，
  // 监听器注册得比页面脚本更早、还挂在 window 捕获阶段——它比我们先拿到事件，所以 stopPropagation
  // 永远慢一步，蓝线和「无效手势」照样画出来。
  // 但无论它怎么监听，画出来的东西一定落在 DOM 上：一个全屏 fixed 的 canvas/svg 覆盖层 + 跟随鼠标的提示。
  // 所以改成物理清扫：新增节点立刻摘，残留的每 250ms 扫一次。
  const OUR_ROOTS = ['viewport', 'hud', 'wheel', 'upgradePanel', 'consumePanel', 'runMapPanel', 'shopPanel', 'eventPanel', 'startScreen', 'endScreen', 'pauseScreen'];
  const ownNode = el => !!(el && el.nodeType === 1 && (
    OUR_ROOTS.indexOf(el.id) >= 0 ||
    (el.dataset && el.dataset.td) ||
    (el.closest && el.closest('#hud, #wheel, #upgradePanel, #consumePanel, #runMapPanel, #shopPanel, #eventPanel, #startScreen, #endScreen, #pauseScreen'))));
  // 插件类名/ID 的特征词（命中直接摘，不看尺寸）
  const PLUGIN_RE = /crx|gesture|mousegest|smoothscroll|superdrag|dragto|trail|swipe/i;
  let guardKilled = 0;                          // 被摘掉的节点数（__audit.guard() 取证用）

  function pluginLayer(el) {
    if (!el || el.nodeType !== 1 || ownNode(el)) return false;
    const sig = (el.id || '') + ' ' + (typeof el.className === 'string' ? el.className : '');
    if (PLUGIN_RE.test(sig)) return true;
    const txt = (el.textContent || '').trim();
    if (txt && txt.length <= 14 && /手势/.test(txt)) return true;          // 「无效手势」提示条
    const cs = getComputedStyle(el);
    if (cs.position !== 'fixed' && cs.position !== 'absolute') return false;
    if (cs.display === 'none' || cs.visibility === 'hidden') return false;
    const z = parseInt(cs.zIndex, 10);
    if (!(z >= 100)) return false;                                        // 自己的 HUD/飘字最高 60，且都带 data-td
    const r = el.getBoundingClientRect();
    return r.width * r.height >= innerWidth * innerHeight * 0.12;         // 覆盖层至少占 12% 屏幕
  }

  // 游戏全程只有 renderer 一个 canvas，别人插进来的 canvas 一定是插件的画布
  const foreignCanvas = el => el.tagName === 'CANVAS' && el !== RENDERER().domElement &&
    !(el.dataset && el.dataset.td);

  function sweepGuard() {
    let n = 0;
    for (const el of Array.from(document.querySelectorAll('canvas'))) {
      if (foreignCanvas(el)) { el.remove(); n++; }
    }
    for (const root of [document.body, document.documentElement]) {
      if (!root) continue;
      for (const el of Array.from(root.children)) {
        if (el === document.body || el === document.head) continue;
        if (pluginLayer(el)) { el.remove(); n++; }
      }
    }
    // 有个别插件把画布藏进 shadow DOM，querySelectorAll 穿不进去
    for (const host of Array.from(document.body.querySelectorAll('*'))) {
      const sr = host.shadowRoot;
      if (!sr) continue;
      for (const el of Array.from(sr.querySelectorAll('canvas'))) { el.remove(); n++; }
    }
    // 有的插件把覆盖层塞进 body 里某个容器里，不是直接子节点
    for (const el of Array.from(document.body.querySelectorAll('canvas, svg, iframe'))) {
      if (pluginLayer(el)) { el.remove(); n++; }
    }
    guardKilled += n;
    return n;
  }

  function installGuard() {
    if (installGuard.done) return;
    installGuard.done = true;
    if (window.MutationObserver) {
      new MutationObserver(muts => {
        for (const m of muts) {
          for (const n of m.addedNodes) {
            if (n.nodeType !== 1) continue;
            if (foreignCanvas(n) || pluginLayer(n)) { n.remove(); guardKilled++; }
          }
        }
      }).observe(document.documentElement, { childList: true, subtree: true });
    }
    sweepGuard();
    setInterval(sweepGuard, 250);
  }


  return {
    EMBEDDED, canvasFillsWindow, verifyLockGeometry, releasePointer,
    installGuard, sweepGuard, pluginLayer,
    guardKilled: () => guardKilled, ourRoots: OUR_ROOTS
  };
};
