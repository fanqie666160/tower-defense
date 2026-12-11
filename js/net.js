/* 双人塔防 P0 — 客户端网络层（T07 / 房间版）
 * 零依赖，只用浏览器原生 WebSocket。
 * 用法：
 *   Net.create(name)        创建房间 → 成功触发 created（含服务端分配的房号）
 *   Net.join(room, name)    加入房间 → 成功触发 welcome，失败触发 joinFail(reason)
 *   Net.start()             房主开局（服务端收到后才开始刷怪）
 *   Net.on('snapshot', fn)  订阅服务端消息
 */
window.Net = (function () {
  let ws = null, myId = null, roomCode = null, connected = false;
  let pending = null, openTimer = null;
  const handlers = {};

  function emit(type, payload) {
    const list = handlers[type];
    if (list) for (const fn of list) fn(payload);
  }

  // file:// 打开时 hostname 为空，退回本机；跨电脑必须用 http://主机IP 打开
  function serverHost() { return location.hostname || "127.0.0.1"; }

  function reset() {
    if (openTimer) { clearTimeout(openTimer); openTimer = null; }
    if (ws) {
      try { ws.onopen = ws.onmessage = ws.onclose = ws.onerror = null; ws.close(); } catch (_) {}
    }
    ws = null; myId = null; roomCode = null; connected = false; pending = null;
  }

  function open(payload) {
    reset();
    pending = payload;
    const url = "ws://" + serverHost() + ":8100";
    try {
      ws = new WebSocket(url);
    } catch (e) {
      emit("neterror", { reason: "WS_THROW", detail: String((e && e.message) || e) });
      return false;
    }
    // 连不上时不要无限等待：6 秒内没 open 就报错
    openTimer = setTimeout(() => {
      if (!connected) { emit("neterror", { reason: "TIMEOUT", url: url }); reset(); }
    }, 6000);

    ws.onopen = () => {
      if (openTimer) { clearTimeout(openTimer); openTimer = null; }
      if (pending) send(pending);
      pending = null;
    };
    ws.onmessage = (ev) => {
      let m; try { m = JSON.parse(ev.data); } catch { return; }
      if (m.type === "created" || m.type === "welcome") {
        myId = m.playerId; roomCode = m.room; connected = true;
      } else if (m.type === "joinFail") {
        myId = null; connected = false;
      }
      emit(m.type, m);
    };
    ws.onclose = () => {
      const was = connected;
      connected = false;
      if (was) emit("netclose", {});
    };
    ws.onerror = () => { connected = false; };
    return true;
  }

  function create(name, room) { return open({ type: "create", name: name || "host", room: room || "" }); }
  function join(room, name) { return open({ type: "join", room: String(room || "").trim(), name: name || "player" }); }
  // NET 卡：nodeMode=true → 服务端不自动开第 1 波（波次推进由 host 的 nodeStart 驱动）
  function start(nodeMode) { send({ type: "start", nodeMode: !!nodeMode }); }

  function send(m) {
    if (ws && ws.readyState === 1) { ws.send(JSON.stringify(m)); return true; }
    return false;
  }

  function on(type, fn) { (handlers[type] = handlers[type] || []).push(fn); }

  return {
    create, join, start, send, on, close: reset,
    get id() { return myId; },
    get room() { return roomCode; },
    get connected() { return connected && !!myId; }
  };
})();
