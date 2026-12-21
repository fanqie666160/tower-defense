# T45 · Blender 绑骨握姿（阶段记录）

日期：2026-12-20 ｜ 工具：`E:\DEEPSEEK\05-工具软件\Blender\blender-4.5.3-windows-x64\blender.exe`（4.5.3 LTS，无界面 `-b -P`）

## 1. 之前 Blender 里「变形崩坏」的根因（已修）

- 这份 `ak74_arms.glb` 的 **bind pose（IBM 反推的 rest）是塌陷的**：整只手被压成几根细线（见 `render/diag_rest.png`）。
  Blender 默认 `guess_original_bind_pose=True` 会拿 IBM 还原 rest → 姿态/蒙皮全部撕裂，
  所以之前用 DEEPSEEK 现成的 `blender_render_preview.py` 渲原 GLB（`render/preview_orig.png`）也是烂的，不是脚本问题。
- 正确入口：`bpy.ops.import_scene.gltf(filepath=..., guess_original_bind_pose=False)`
  → **rest = 节点默认 TRS = AK 持枪姿态**，手是完好的（`render/base_both.png`、`render/variantB_guessFalse.png`）。
- 导入后要清掉自带的 `Rig|AK_Idle` 动作（`arm.animation_data.action = None`）并把 pose 归零，否则摆姿会被动作覆盖。

## 2. JS ↔ Blender 坐标对账（`tools/_grip_probe_js.cjs`）

| 量 | JS（three.js 世界） | Blender 世界 | 关系 |
|---|---|---|---|
| 腕→食指根 | 0.3475 | 0.309 | JS = Blender × 1.121 |
| 食指 近节 | 0.1151 | 0.1027 | 同上 |
| 小指根 local | (−0.0075, −0.1012, −0.3314) | (−0.0066, −0.0910, −0.2942) | 同上（×1.121） |

结论：**手局部 1 单位 = Blender 世界 1/1.121**（1.121 = `RIFLE_FIT.scale`）。
`grips` / `GRIP_POSE` / `GRIP_PAD=0.009` / `cz=−0.334` 全在 JS 单位下 → Blender 世界里要除 1.121。
本轮把 `rifleGripSource` 也加到 `window.Models`（调试导出，不影响游戏逻辑）。

## 3. 求解器移植：`tools/blender/blender_grip_pose.py`

按 `grips` / `GRIP_POSE` 同一套 `gripWrapAngles` + 拇指 CCD，在手局部系里算角度，
再在 Blender 里对每节指骨「绕骨头做世界空间旋转」（`pb.matrix = T(h)·R·T(−h)·pb.matrix`，逐节 update）。

**WRAPCHK（摆完姿后指骨关节到握柄轴线垂距，世界单位）**

| 手 | r | ρ=(r+PAD)/1.121 | 实测关节→轴（近/中/远） |
|---|---|---|---|
| 法杖 左 | 0.0641 | 0.0722 | f0 .075/.075 ｜ f1 .074/.074 ｜ f2 .072/.072 ｜ f3 .072/.069 ✓ |
| 法杖 右 | 0.0807 | 0.0888 | 4 指均为 .089 ✓ |

→ 三节指骨都落在 r+PAD 的圆柱面上（= 缠绕解在 Blender 里成立，不是直弦/悬空）。

## 4. 本轮渲染（`验收输出\绑骨Blender\render\`）

- `grip_staff_L_before.png`（AK 待机原始）/ `grip_staff_L_after.png` / `after2.png`（摆姿后，隐藏代理圆柱）
- `grip_staff_L_endon.png` / `endon2.png`（沿柄轴看，可见手握在圆柱上）
- `grip_staff_R_before.png` / `after.png` / `after2.png` / `endon*.png`

## 5. 全量烘焙：`tools/blender/blender_grip_bake.py`

一次跑完 10 只手（5 武器 × 2 手），四步都在 Blender 里做：

1. **真改顶点组**（跨指权重清洗，T44 同规则，按 83 组顶点组改）：`mod 2167 / rem 3266 / mass 464.9144` —— 与 JS 侧 `gripWeightStats` 逐位一致。
2. **摆指骨**：wrap（缠绕）→ ik（`gripFingerAngles` 两节 IK 扫描，本轮补移植）→ fb 兜底；统计与 JS `gripStats` 完全一致：
   `staffL/R · daggerR · chainsawL/R · longswordL/R · shortbowL = wrap 4`；`daggerL · shortbowR = ik 4`。
   （踩过一坑：chainsaw 只有 R 手带 `'vertical'`，L 手是 tilt=−π/2；抄错导致 L 手烘出来绕 X 转 90°，已修）
3. **保体积蒙皮**：Armature 修改器 `use_deform_preserve_volume = True`（双四元数），评估后取变形网格。
4. **落回武器局部系**：`orient(p) = q·(p−center)·size`（three.js 的 Euler XYZ 四元数在 Python 里手写还原），
   带 `p.z<−0.16` 的握柄推离；蒙皮权重 `[1−upper−lower, lower, upper, 0]` 仍按 `UpArm` / `smoothstep(p·axis,−.065,.165)` 算。

产物：`js/grip_baked.js`（`window.GRIP_BAKED`，10 手各 4096/4097 顶点 · 7426 三角，约 3.0 MB）。

## 6. 接进游戏（`js/models.js` · `gripGeometry`）

- `gripGeometry()` 开头优先读 `window.GRIP_BAKED[key]`：直接建 BufferGeometry（pos/uv/skinIndex/skinWeight/normal），
  `data.w/e/s` 仍用原 `orient(vec()/local(elbow)/local(shoulder))`，`poseGrip` 的相机空间双臂 IK 完全没动。
- `index.html` 在 models.js 后加 `<script src="js/grip_baked.js?v=1">`。
- `?gripbaked=0` 可关掉烘焙回落旧运行时求解（A/B 用）；`window.Models.rifleGripSource` 为调试导出（T45 加）。

**验收**

- 无头浏览器 `_grip_baked_check.cjs`：`hasBaked true`，10 手 `gripStats.baked = 4096/4097`，`ERRS 0`。
- `_grip_cmp.cjs`（?gripbaked=0 的旧网格 vs 烘焙网格，逐顶点最近距离，武器局部单位）：

| 手 | 平均 | 最大 | 手 | 平均 | 最大 |
|---|---|---|---|---|---|
| staffL | .00046 | .0030 | staffR | .00045 | .0098 |
| daggerL | .00088 | .0102 | daggerR | .00046 | .0068 |
| chainsawL | .00091 | .0113 | chainsawR | .00058 | .0079 |
| longswordL | .00075 | .0119 | longswordR | .00055 | .0072 |
| shortbowL | .00055 | .0060 | shortbowR | .00069 | .0084 |

→ 烘焙结果与 T44 运行时求解是**同一套姿态**（差异只来自保体积蒙皮 + 4 位小数），画面基本一致：
**管线已换成 Blender 烘焙，但姿态数值没变，视觉上还没有“更好”。**
- A/B 截图：`验收输出\握姿优化\T45_ab\{weapon}_{old|baked}.png`（5 把武器，1600×1000）。
  中途发现 `chainsaw_baked` 袖子被拉飞 → 就是上面 'vertical' 那个坑，修后与 old 一致。

## 7. 下一步

1. **在 Blender 里改姿态数值**（这才是“像真人”的来源）：逐武器调 thumb φ / 各指 wrap / yaw，用 `blender_grip_pose.py` 渲图看效果，再 `blender_grip_bake.py` 重烤。
2. daggerL（虚握拳，ik 4）与 shortbowR（捏弦，ik 4）现在是 IK 回退，不是“设计过的姿态”，优先重定。
3. 步枪 GLB 本体（AK 持枪）没动权重 —— 若要连步枪一起改绑骨，需要另外导出新 GLB 并替换 assets/arms/ak74m/ak74_arms.glb。