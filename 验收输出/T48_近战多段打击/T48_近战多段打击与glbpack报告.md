# T48 近战多段打击 + 晶核长剑进 glbpack（file:// 双击可用）验收报告

日期：2026-12-20　工程：`E:\游戏开发区\02_塔防原型_浏览器版`

---

## 一、近战多段打击：三把近战武器全部改为数据驱动的连段

设计要点：每段连招 = 自己的挥砍动作 + 自己的弧光 + 自己的命中帧 + 自己的节奏/冷却倍率；连段窗口内接上就进下一段，窗口超时或换武器回到第 1 段起手。命中判定不再"按下立即结算"，而是按 `hitAt` 排进 `p.meleeQueue`，等挥刀的命中帧到点才 `meleeResolve()` 结算。

### 1. 参数表（`js/config.js` L199 / L216 / L233，`CFG.juice.swing` L778–782）

| 武器 | 段 | 段名 | 动作 kind | 伤害 | 命中帧 hitAt | 判定 | 冷却倍率 | 备注 |
|---|---|---|---|---|---|---|---|---|
| 长剑 longsword | 1 | 下劈 | down | 15 | 0.40 | 前向命中 + 扇形溅射 0.70 | ×1 | combo [15,18,22,44]，comboRange 2.8，comboWindow 1.15 s，弧光色 0xffe08a |
| 长剑 | 2 | 上撩 | up | 18 | 0.40 | 溅射 0.72 | ×1 | 走旧 down/up 挥砍关键帧 |
| 长剑 | 3 | 横扫 | wide | 22 | 0.40 | 溅射 0.85 | ×1 | |
| 长剑 | 4 | 回旋斩 | spin | 24 + 20 | 0.36 / 0.70 | 两拍：fan 115° 半径 3.3 全体全额 → nova 半径 3.0 全体全额 + 震动 | ×1.12 | 6 关键帧双圈扫，3 道弧光 spin/spinB/spin2 |
| 匕首 dagger | 1 | 快刺 | stab | 22 | 0.38 | 单体 | ×1 | combo [22,24,30]，comboWindow 1.0 s |
| 匕首 | 2 | 反手刺 | stabR | 24 | 0.38 | 单体 | ×1 | 镜像刺（新关键帧 + 镜像弧光） |
| 匕首 | 3 | 虚空突刺 | thrust | 30 | **0.44**（T48b 由 0.22 改） | 突刺 4.2 m / 0.16 s，沿途穿透每个 12（半径 1.35） | ×1 | 新关键帧 + 细长突刺弧光，dashPierce；命中帧与刀身压平送出（u≈0.44）对齐 |
| 链锯 chainsaw | 1 | 推进 | rev | 6 | 0.20 | 单体，armorMul 1.8 | ×1 | combo [6,8,15]，comboWindow 1.0 s |
| 链锯 | 2 | 回拉 | revR | 8 | 0.20 | 单体 | ×1 | 反向收 + 更大抖幅（新 swing 参数 revR） |
| 链锯 | 3 | 撕裂 | rip | 5×3 | 0.14 / 0.44 / 0.76 | 三拍连锯，末拍 big → 重震 | ×2.2 | 推拉推收 + 高频抖动（SWING_SEQ.rip） |

`CFG.juice.swing` 新增 5 项：`spin {.46,.34,.050}`、`stabR {.17,.36,.012}`、`thrust {.24,.46,.020}`、`revR {.11,.06,.004}`、`rip {.26,.11,.010}`。
无 `comboSeq` 的武器（其余远程/法杖）走 `meleeSeq()` 的旧 `combo` 字段退化，行为不变。

### 2. 动作与弧光（`js/weaponanim.js`）

- `SWING_KEY`（约 L289–305）：新增 `stabR`、`thrust` 的 wind/hit 两组关键帧。
- `SWING_SEQ`（L308）+ `seqPose()`（L349）：`spin` 6 关键帧两圈（0→0.16 右抬手 ry+1.20 → 0.36 扫到 ry−1.20 → 0.52 绕回 +1.12 → 0.70 二圈扫到 −1.30 → 1.0 归零）；`rip` 推拉推收叠高频抖动；`swingPose` L384 走序列支路；`revR` 反向收支路。
- `ARC_SCHED`（L327）：`spin: [['spin',0.34],['spinB',0.50],['spin2',0.69]]`；`startSwing` L343 给每刀生成 `p.swingArcs`，`updateSwing` 按各自时刻依次亮弧光。
- `SLASH_ARCS`（L454–457）：`spinB`（淡、反向）、`spin2`（更宽 2.45 rad / 更长寿命 .24）、`stabR`（stab 镜像）、`thrust`（细长 0.78 rad，前推）。

### 3. 战斗逻辑（`js/main.js`）

- `S.player` 新增 `comboAt / comboWeapon / meleeQueue / dashSpd / dashPierce / dashHitSet`（L68–69），`S.gameT` 在 `updatePlayer` 开头累加；连段窗口全部用**游戏时间** `S.gameT`（无头慢机 dt 上限 0.05，墙钟会误判回退，已修）。
- `meleeSeq(w)` L1294 → `meleeAttack(w)` L1310：窗口超时重置 → `comboIdx` 取模递增 → `fireCd = 1/(rof·mods.weaponRof·towerFeedRof())·(st.cdMul||1)` → `fireFeedback` → `WANIM.startSwing(st.kind)` → 按 `st.beats` 或 `hitAt` 把拍子以 `t = dur·at` 推入 `p.meleeQueue` → 突刺时立刻起冲刺（`dashSpd = dist/t`、`dashHitSet = new Set()`、`dashPierce = st.pierce`）。
- `updateMeleeQueue(dt)` L1345（在 L1035 的 `updatePlayer` 计时器区每帧调用）：倒计到点 `meleeResolve(it)`；超窗口且队列空时 `comboIdx = -1`。
- `meleeResolve(it)` L1363：`hit`（射线 + 扇形兜底，主目标全额、按 `st.splash` 溅射）/ `fan`（前方 halfDeg 全员全额）/ `nova`（全向半径 +0.4 全员全额 + 内外两圈 `FX.ring`）；护甲乘 `armorMul × mods.weaponDamage`；`big` 拍触发 `JFX.shakeAt(shake.heavy×1.15)`；准星脉冲 `S.fx.chT = 0.11`；每拍写 `S.meleeLog`。
- 冲刺段（L939–956）：`dashPierce` 生效时扫描半径内未命中过的敌人，每个结算一次 `PR.dmg`、写 `meleeLog {name:'穿刺', type:'pierce'}`。
- `setWeapon`（L5347）：清 `comboAt / comboWeapon / meleeQueue / dashPierce / dashHitSet`。
- HUD：近战显示 `连段 {i+1}/{n} · {段名}`，空闲 `连段 0/{n} · {首段名}起手`。
- `__audit`（L7660 起）：`meleeInfo()`、`meleeForce(idx)`、`meleeReset()`、`meleeLog()`、`meleeLogClear()`、`slashClear()`。
- `index.html` L323/325/346/352：config / models / weaponanim / main 版本号 → `?v=20261220t48a`。

### 4. 断言验收：`node tools\T48_melee_combo.cjs` → **34 PASS / 0 ERRORS**

| 项 | 实测结果 |
|---|---|
| 长剑 4 段 | 下劈 15（3 目标）→ 上撩 18（3）→ 横扫 22（3）→ 回旋斩 fan 24（3 目标）→ nova 20（4 目标，big），两拍时间间隔存在 |
| HUD 文案 | 段名/进度/起手提示与当前段一致 |
| 连段窗口 | 窗口 1.15 s 超时后 `comboIdx` 回 -1，HUD 显示 `0/4 下劈起手`；窗口后 `fireOnce` 重新从 idx 0 起手 |
| 匕首 3 段 | 快刺 22 → 反刺 24 → 突刺 30（主目标）+ 穿刺 2 次各 12（含主目标），冲刺位移 dz = 4.20 m |
| 链锯 3 段 | 推进 6 → 回拉 8 → 撕裂 3 拍 5/5/5，末拍 big；`fireCd` 0.244（×2.2）；三拍跨帧分开命中（spread 4276 ms 墙钟） |

### 5. 截图取证（`tools\T48_shots.cjs`，新开局干净场景 1600×1000，12 张 + 总览 `_T48_动作总览.jpg`）

`新_长剑_回旋斩_第一圈.png`、`新_长剑_回旋斩_第二圈.png`、`新_匕首_待机.png`、`新_匕首_快刺.png`、`新_匕首_反手刺_蓄势.png`、`新_匕首_反手刺.png`、`新_匕首_虚空突刺_蓄势.png`、`新_匕首_虚空突刺.png`、`新_链锯_回拉.png`、`新_链锯_撕裂.png`，以及旧动作对照 `旧_长剑_下劈.png`、`旧_匕首_直刺.png`。
（最初的截图段因第 1 波刷怪挡住镜头已从 T48 断言脚本裁掉，改为独立脚本新开局拍，旧图已删除。）

### 5b. T48b 修正：匕首刺击的模型朝向（用户反馈“下刺的时候模型不对”）

**病根**：整个武器模型绕握把原点旋转，匕首基准位姿自带 `WEAPON_HOLD.dagger.rot = [0.76, 0.40, -0.31]`，也就是待机时刀身就朝上前方 39°。旧 `SWING_KEY.stab / stabR / thrust` 的命中帧 `rx` 是 **正值**（+0.14 / +0.10 / +0.16），等于在 39° 基础上再往上抬，命中时刀身仰角实测 47° / 41° / 48°，和待机一个样——看起来像举着匕首没刺出去。

**修法**（`js/weaponanim.js` SWING_KEY L298–307）：`rx` 负值 = 刀尖下压。
- 蓄势帧：先把刀压平指向目标，只给小位移（平移在 `swingPose` 里还要乘 k=reach/0.26≈1.38–1.77，给大会把刀顶到镜头前糊满屏，已实测）：
  - 快刺 wind `{x .03, y .01, z .01, rx -.35, ry .04, rz .04}` → 仰角 21°
  - 反手刺 wind `{x .02, y .01, z .01, rx -.30, ry .14, rz .10}` → 仰角 22°（刀架在左偏）
  - 虚空突刺 wind `{x .03, y .01, z .01, rx -.46, ry .06, rz .05}` → 仰角 15°
- 命中帧：压到接近水平并送出：
  - 快刺 hit `{x .03, y .07, z -.42, rx -.55, ry -.10, rz -.02}` → 仰角 11.5°
  - 反手刺 hit `{x -.08, y .07, z -.40, rx -.55, ry -.25, rz .06}` → 仰角 11.9°
  - 虚空突刺 hit `{x .02, y .05, z -.48, rx -.74, ry -.15, rz -.03}` → 仰角 1.1°
- `js/config.js` L202：虚空突刺 `hitAt` 0.22 → 0.44（原来命中在挥砍 u=0.22，刀刚压平还没送出就结算；现在与刀身完全送出 u≈0.44 对齐；突刺冲刺/穿刺仍在按下瞬间开始，不受影响）。
- `index.html` 版本：config.js / weaponanim.js → `?v=20261220t48f`（models.js / main.js 仍 t48a）。
- 校核方法：按 three.js Euler 顺序 XYZ 还原刀身方向，确认刀尖屏幕落点 NDC≈(0.09~0.17, -0.03~-0.07) 正对准星。
- 截图：`新_匕首_待机.png`（39°，对照基准）、`新_匕首_快刺.png`（水平前刺）、`新_匕首_反手刺_蓄势.png` / `新_匕首_反手刺.png`（压平→横抹到正中）、`新_匕首_虚空突刺_蓄势.png` / `新_匕首_虚空突刺.png`（压平瞄准→送出最远），旧 `旧_匕首_直刺.png` 是修复前（仰角 47° 朝天）。
- 顺手改的两处测试基建（非游戏逻辑）：① `tools\T48_melee_combo.cjs` 墙钟轮询上限放宽（press 9s→25s、回旋斩/突刺/撕裂 14s→40s、连段窗口 15s→60s、回旋斩两拍墙钟上界 3.5s→15s）——无头机这轮游戏时间只有墙钟的 ~3%，纯抖动；② 匕首第 28 条断言由“穿刺晚于主刺”改为“穿刺与主刺分属不同时刻（|Δt|≥20ms）”：hitAt 改到 0.44 后主刺落在冲刺末段（刀身送出时），沿途穿刺在冲刺途中先结算，先后次序变化但仍是两段不同帧的命中。

### 6. 复现命令

```powershell
cd E:\游戏开发区\02_塔防原型_浏览器版
node tools\serve_detach.cjs 8099          # 若本地服务未起
node tools\T48_melee_combo.cjs            # 34 条断言（写 验收输出\T48_近战多段打击\T48_combo_cfg.json）
node tools\T48_shots.cjs                  # 8 张姿态截图 + 总览
```

---

## 二、晶核长剑 GLB 已打进 `js/glbpack.js`（file:// 双击显示新长剑）

**原因**：`file://` 协议下 `fetch('assets/...glb')` 被浏览器 CORS 拦截，只有 `js/glbpack.js` 内嵌 base64 的 key 可用。此前 GLB 只有 `assets/weapons/longsword_crystal.glb` 文件，没进包，双击打开就退回程序化旧长剑。

**做法**
- 新建 `tools\pack_glb.cjs`：`node tools\pack_glb.cjs key=相对路径.glb [...]`。读 `js/glbpack.js`，从首个 `{` 到末个 `}` 解析 JSON，只增改指定 key，先备份到 `%TEMP%\glbpack_backup_*.js`，再写回 `window.__GLB=` + JSON + `;`（UTF-8 无 BOM）。
- 执行 `node tools\pack_glb.cjs longsword=assets/weapons/longsword_crystal.glb`：366,828 B → base64 489,104 字符；keys 10 → **11**（boss, tower_flame, tower_mg, tower_frost, tower_wall, tower_pierce, tower_drone, staff, core, ally, **longsword**）；`js/glbpack.js` 20,501,155 → 20,990,274 字符；备份 `%TEMP%\glbpack_backup_1797769564805.js`。
- `js/models.js` `ensureGLBPack` 注入版本 `glbpack.js?v=20261213p12a` → `glbpack.js?v=20261220ls2`。
- `js/main.js` `ensureGLBPack` 回调：原来只 `if (S.weaponId==='staff') setWeaponModel('staff')`，改为 `staff || longsword` 都调用 `setWeaponModel(S.weaponId)`。
- `js/models.js` `loadGLBFile` 优先读 `window.__GLB[key]` base64，未改。

**实测（`tools\_file_sword_test.cjs`，Playwright 直接 `file://` 打开 index.html）**
- `PACKED {"protocol":"file:","hasPack":true,"packKeys":11}`
- `STATE {"ls":{"ready":true,"failed":false,"loading":false},"weapon":null}`
- `ERRS 0`，日志含 `[LongswordGLB] ready` / `[GLB] 已接入 glb 晶核长剑` / `[GLBPack] ready（file:// 模式，模型走内置数据）`
- 截图：`验收输出\握姿优化\T47_sword\longsword_file_protocol.png`（蓝色晶核长剑，正常）

**给别人用的整合包打开方式**（`file://` 现在能出长剑；推荐走本地服务更稳）
1. 双击工程根 `打开游戏.bat` —— 会起 `http://127.0.0.1:8099` 服务并用 Edge/Chrome 打开，全部 GLB 走 `assets/` 原文件，最稳。
2. 或者直接双击 `index.html`（`file://`）—— 走内置 `glbpack.js`，11 个模型（含晶核长剑）都能显示。
3. 前提：对方机器装了 Node（走 .bat 起服务时）或 Chrome/Edge；整个文件夹一起拷走，别只拷 index.html。

---

## 三、已知局限 / 未做

1. **联机权威伤害表未同步**（`server/index.js`：staff 16, dagger 26, rifle 8, chainsaw 7, longsword 15, shortbow 13）：联机模式按服务端单次伤害逐条 shoot 结算，不走本地连段表；单机/本地不受影响。
2. **旧验收脚本 `tools\T20.cjs` 未适配**：其【6】横扫、【7】近战击退只等 120/80 ms 取结果，现在命中在挥砍命中帧（0.12 s 游戏时间、无头更慢）才结算，直接跑会误报；本次未改 T20。
3. **未打进化的大 GLB**：`assets/hand/hand_r_grip.glb` 16.97 MB、`assets/arms/ak74m/ak74_arms.glb` 15.00 MB、`scrapper.glb` 3.5 MB 等，以及缺失 key `hand / rifle / scrapper / tower / dropship`——用户未要求，未打包（会让 glbpack.js 再涨 ~50 MB）。
4. **`提交包\双人肉鸽塔防_源码包.zip`（2026-12-17，36 MB）是旧包**：本次未重打；要发给别人请直接从工程根打包（排除 `node_modules`、`验收输出` 可选）。
5. 挥砍/蓄力专属光效仍是静态自发光（沿用 T47 局限）。