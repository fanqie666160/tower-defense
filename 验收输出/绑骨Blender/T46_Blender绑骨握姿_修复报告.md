# T46 Blender 绑骨握姿：指尖缠绕「折返被压平」修复报告

- 日期：2026-12-20
- 工程：`E:\游戏开发区\02_塔防原型_浏览器版`（本地服务 `http://127.0.0.1:8099/index.html`）
- Blender：`E:\DEEPSEEK\05-工具软件\Blender\blender-4.5.3-windows-x64\blender.exe`（4.5.3 LTS，无头）
- 资产：`assets\arms\ak74m\ak74_arms.glb`（骨架 `Object_8` / 网格 `Object_11`，8193 顶点 / 14852 三角）

## 1. 结论

上一版（T45）在 Blender 里烘焙出来的握姿和旧运行时几乎等价，逐手查角度后发现根因：

**`atan2` 值域折返**。缠绕求解里每节指骨方向角用 `atan2(q.x−p.x, −(q.z−p.z))` 计算，值域 `(−π, π]`。当手指沿柄绕到超过 180° 时，后一节的角度会从 ≈3.4 翻成 ≈−2.84。旧代码下一行直接 `a[2] = max(a[2], a[1] + 0.02)`，把翻负的指尖角度压成了「与中节几乎同向」——指尖那节没绕过去、近似伸直悬在柄外，视觉上就是四根「圆头香肠」停在握柄侧面。

受影响（修复前 `a[2]` 被压成 `a[1]+0.02`）：

| 武器 | 手 | 被压平的指 |
|---|---|---|
| dagger | R | f0 / f1 / f2 |
| chainsaw | L | f0 / f1 / f2 / f3 |
| chainsaw | R | f0 / f1 / f2 |
| longsword | L | f0 / f1 / f2 |
| longsword | R | f0 / f1 / f2 |

另：`staff L`、`shortbow L` 的小指 f3 是轻微负超伸（`a1 < a0`，被 clamp 成 `a1 = a0 + 0.02`），**不是折返**，本轮不动。
`dagger L`、`shortbow R` 的握柄很细（半径 0.022 / 0.021），缠绕圆 `ρ = r + 0.009` 无解，走 IK 回退（4 指全命中），不经过此函数。

## 2. 三处同步改动（同一算法）

| 文件 | 函数 | 位置 |
|---|---|---|
| `js/models.js` | `gripWrapAngles` | L4486–4495（T46 新增 loop） |
| `tools/blender/blender_grip_pose.py` | `wrap_angles` | 同上算法（逐节展开） |
| `tools/blender/blender_grip_bake.py` | `wrap_angles` | 同上算法（逐节展开） |

算法：每节角度取「离前一节最近的等价角」（相邻两节的真实弯角不会超过 180°）：

```
raw = [ang(B,P1), ang(P1,P2), ang(P2,P3)]
for k in 1..2:
    d = raw[k] − raw[k−1]
    while d < −π: d += 2π
    while d >  π: d −= 2π
    raw[k] = raw[k−1] + d
a = raw − open;  a[0]=max(a[0],−0.25);  a[1]=max(a[1],a[0]+0.02);  a[2]=max(a[2],a[1]+0.02)
```

注：期间踩过一个坑——最初写成「`raw[k] < raw[k−1]` 就 +2π」，把 `staff L f3`、`shortbow L f3` 这类本来就只比前节小 0.03 弧度的轻微超伸错加成了 2π（7.19 / 7.068 rad），改成「最近等价角」后消除。

## 3. 修复前后指尖角度（rad，`blender_grip_pose.py` 实跑日志）

`a = [a0, a1, a2]`（掌指 / 近节 / 中节 / 远节的累计绕柄角，`open` 回退一并计入）。「修复前」列为旧代码 `max(a2, a1+0.02)` 的结果（即 `a1+0.02`）。

| 武器/手 | 指 | 修复前 a[2] | 修复后 a[2] | 修复后完整 a |
|---|---|---|---|---|
| dagger R | f0 | 2.178 | **3.440** | [0.922, 2.158, 3.440] |
| dagger R | f1 | 2.043 | **3.306** | [0.994, 2.023, 3.306] |
| dagger R | f2 | 1.975 | **3.210** | [0.899, 1.955, 3.210] |
| dagger R | f3 | 2.363 | 2.363（未受影响） | [0.702, 1.351, 2.363] |
| chainsaw L | f0 | 2.834 | **5.145** | [1.180, 2.814, 5.145] |
| chainsaw L | f1 | 3.158 | **5.296** | [1.248, 3.138, 5.296] |
| chainsaw L | f2 | 2.853 | **4.936** | [1.149, 2.833, 4.936] |
| chainsaw L | f3 | 1.663 | **3.234** | [1.044, 1.643, 3.234] |
| chainsaw R | f0 | 2.169 | **3.426** | [0.920, 2.149, 3.426] |
| chainsaw R | f1 | 2.036 | **3.293** | [0.992, 2.016, 3.293] |
| chainsaw R | f2 | 1.967 | **3.197** | [0.897, 1.947, 3.197] |
| chainsaw R | f3 | 2.354 | 2.354（未受影响） | [0.701, 1.347, 2.354] |
| longsword L | f0 | 2.006 | **3.377** | [0.993, 1.986, 3.377] |
| longsword L | f1 | 2.189 | **3.558** | [1.031, 2.169, 3.558] |
| longsword L | f2 | 1.992 | **3.331** | [0.973, 1.972, 3.331] |
| longsword L | f3 | 2.277 | 2.277（未受影响） | [0.984, 1.188, 2.277] |
| longsword R | f0 | 2.218 | **3.524** | [0.914, 2.198, 3.524] |
| longsword R | f1 | 2.101 | **3.406** | [1.009, 2.081, 3.406] |
| longsword R | f2 | 2.032 | **3.309** | [0.915, 2.012, 3.309] |
| longsword R | f3 | 2.432 | 2.432（未受影响） | [0.711, 1.390, 2.432] |

未受影响、仅作对照的 wrap 手：
- staff L：f0 [0.843, 1.478, 2.484] / f1 [0.877, 1.622, 2.631] / f2 [0.851, 1.492, 2.480] / f3 [0.938, 0.958, 1.712]（小指轻微负超伸 clamp，未动）
- staff R：f0 [0.661, 1.365, 2.169] / f1 [0.808, 1.339, 2.147] / f2 [0.702, 1.280, 2.071] / f3 [0.594, 0.892, 1.539]
- shortbow L：f0 [0.803, 1.287, 2.138] / f1 [0.829, 1.410, 2.265] / f2 [0.794, 1.286, 2.123] / f3 [0.916, 0.936, 1.469]（小指轻微负超伸 clamp，未动）

`WRAPCHK`（关节到柄轴距离 vs `r_w`）修复后仍全部与圆柱吻合（如 longsword L：关节半径 [0.095, 0.054, 0.054] / `r_w=0.046`；chainsaw L：[0.080, 0.040, 0.040] / `r_w=0.032`）。

## 4. 重新烘焙与接入

```
blender.exe -b -P tools\blender\blender_grip_bake.py -- assets\arms\ak74m\ak74_arms.glb js\grip_baked.js
```

- 产物 `js\grip_baked.js`：**2,999,870 bytes**（2026-12-20 18:43:53），`window.GRIP_BAKED`，10 手：
  `staffL/R、daggerL/R、chainsawL/R、longswordL/R、shortbowL/R`，每手 verts 4096（L）/ 4097（R）、tris 7426。
- 权重清洗统计（Blender 与 JS 一致）：`mod 2167 / rem 3266 / mass 464.9144`；`BAKE_OK`。
- `index.html`：`js/grip_baked.js?v=1` → **`?v=2`**（防缓存）。
- 烘焙版 vs 运行时求解（`?gripbaked=0`）逐顶点一致性 `_grip_cmp.cjs`：

| 手 | mean | max | 手 | mean | max |
|---|---|---|---|---|---|
| staff L | 0.00046 | 0.0030 | staff R | 0.00045 | 0.0098 |
| dagger L | 0.00088 | 0.0102 | dagger R | 0.00045 | 0.0068 |
| chainsaw L | 0.00084 | 0.0105 | chainsaw R | 0.00056 | 0.0079 |
| longsword L | 0.00073 | 0.0118 | longsword R | 0.00053 | 0.0072 |
| shortbow L | 0.00055 | 0.0060 | shortbow R | 0.00069 | 0.0084 |

- 无头校验：`hasBaked true`、10 手 `baked=4096/4097`、`ERRS 0`。
- 运行时求解命中（`?gripbaked=0`，JS `gripStats`，与 Blender bake 同）：`staffL/R、daggerR、chainsawL/R、longswordL/R、shortbowL = wrap 4`；`daggerL、shortbowR = ik 4`；`fb 0`。

## 5. 视觉验收（图）

| 图 | 内容 |
|---|---|
| `验收输出\握姿优化\T46_final\_cmpA.jpg` | 上 T45 / 下 T46（烘焙）：staff、dagger、chainsaw |
| `验收输出\握姿优化\T46_final\_cmpB.jpg` | 上 T45 / 下 T46（烘焙）：longsword、shortbow |
| `验收输出\握姿优化\T46_final\{staff,dagger,chainsaw,longsword,shortbow}.png` | T46 烘焙终图（1600×1000，5 把） |
| `验收输出\握姿优化\shortbow_charge.png`、`staff_charge.png` | T46 重拍蓄力姿态（u=0.65 / 0.75） |
| `验收输出\绑骨Blender\render\grip_<weapon>_<side>_{before,after,after2,endon,endon2}.png` | Blender 端渲染，本轮已按修复后重渲（5 武器 ×2 手） |

肉眼可辨的变化：**longsword 最明显**——T45 指尖是 4 个圆头停在剑柄侧；T46 指节沿柄绕到另一侧、指端收在柄后。dagger R、chainsaw L/R 同步由「指尖停住」变成「指端绕过柄」。

## 6. 未做 / 遗留

1. `dagger L`、`shortbow R` 仍是 IK 回退（细柄无法缠绕），本轮没有单独按「设计过的握姿」再调 `yaw` / `thumb`。
2. `staff L` / `shortbow L` 小指 f3 的轻微负超伸（`a1<a0` → clamp）属 wrap 参数层面，未动。
3. 指节「装甲香肠节」的外观来自源 GLB 几何 + 贴图（逐骨滑动蒙皮），不是求解器问题。
4. 运行时 `?gripbaked=0` 路径与烘焙版共用同一 `gripWrapAngles`，两边已一致；如后续再改，需同时重读两份 `.py`。