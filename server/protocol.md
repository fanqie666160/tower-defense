# 双人塔防 · 权威服协议（v1，T07）

> 铁律：**服务器是唯一真值。** 客户端只做预测与表现，不自己扣怪血、不自己造怪。

## 连接

- 地址：`ws://<host>:8100`
- 页面通过 `?room=<房间码>` 进入联机模式；不带 `room` 参数时为单机模式，行为与原来完全一致。

## 消息表

| 方向 | type | 载荷 | 频率 |
|---|---|---|---|
| C→S | `join` | `{room, name}` | 一次 |
| S→C | `welcome` | `{playerId, room, seed}` | 一次 |
| S→C | `peer` | `{playerId, joined}` | 事件 |
| C→S | `input` | `{seq, x, z, yaw, hp}` | 20 Hz |
| C→S | `placeTower` | `{reqId, towerType, x, z, yaw, tick}` | 事件 |
| S→C | `placeReject` | `{reqId, reason}` | 事件 |
| S→C | `towerSpawn` | `{id, towerType, owner, x, z, yaw, hp}` | 事件 |
| S→C | `snapshot` | `{tick, players[], enemies[], core, wave}` | 15 Hz |
| C→S | `shoot` | `{seq, ox,oy,oz, dx,dy,dz}` | 事件 |
| S→C | `hit` | `{enemyId, dmg, by}` | 事件 |
| C→S | `ping` | `{x,z,kind}` | 事件 |
| S→C | `ping` | `{playerId, x, z, kind}` | 事件（转发，不持久化） |

## 快照字段

```jsonc
{
  "tick": 1234,
  "players": [{ "id": "p1", "x": 0, "z": 15, "yaw": 0, "hp": 100 }],
  "enemies": [{ "id": 7, "type": "swarm", "x": 12.3, "z": -4.5, "hp": 15 }],
  "core": 100,
  "wave": 1
}
```

- **塔不进快照**：塔只在建造 / 摧毁 / 连线变化时发 `towerSpawn` 这类事件。
- 敌人 `type` 必要：客户端首次见到该 `id` 时要按类型建模型。这是唯一在快照里携带的静态字段。
- 坐标保留 2 位小数。

## 权威边界

| 谁算 | 内容 |
|---|---|
| 服务器 | 刷怪、怪物移动、到达核心扣血、武器命中判定、波次推进 |
| 客户端 | 玩家移动（本地预测）、特效、弹道、血条、相机 |

客户端收到 `snapshot` 后按 `id` **复用**已有怪物对象，禁止新建；`id` 不在快照里则移除。

## 运行

```bash
node server/index.js
```

服务端唯一依赖 `ws`，已放在 `server/node_modules/ws`（离线拷贝，不联网安装）。客户端零依赖。

---

## 字段命名铁律（v2 修正）

信封字段 `type` 表示消息类型，**载荷里绝不能再出现名为 `type` 的字段**。
塔的类型统一叫 `towerType`，武器的叫 `weaponType`。

原因：`broadcast(rm, { type: "towerSpawn", ...t })` 里若 `t.type` 存在会覆盖信封字段，客户端收不到正确消息。
正确写法：`broadcast(rm, Object.assign({}, t, { type: "towerSpawn" }))`（信封放最后）。
