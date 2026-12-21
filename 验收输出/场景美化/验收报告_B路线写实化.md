# 场景美化 B 路线（写实向）验收报告

日期：2026-12-18　工程：`F:\游戏开发区\02_塔防原型_浏览器版`（全程项目相对路径，无写死盘符）

---

## 1. 这次改了什么（一句话）

把第 1 关古堡场景从「程序化 canvas 石纹 + 程序化夜空 + 纯灯光」升级为 **CC0 写实 PBR 贴图（albedo+normal+roughness）+ HDRI 夜景全景（IBL 环境反射 + 天空背景）+ 墙/地/道具分材质**，全部在浏览器 three.js r170 内完成，不新增引擎依赖。

## 2. 素材（全部 CC0，可商用）

| 用途 | 来源 | 落地文件 | 大小 |
|---|---|---|---|
| 城墙 / 塔楼 / 门楼 / 竞技场矮墙 | ambientCG **Bricks066**（1K-JPG） | `assets/tex/wall/{albedo,normal,rough}.jpg` | 358 KB / 623 KB / 96 KB |
| 院内广场 / 台座 / 城外地面 | ambientCG **PavingStones142**（1K-JPG） | `assets/tex/floor/{albedo,normal,rough}.jpg` | 483 KB / 577 KB / 316 KB |
| 夜景天空 + 环境照明 | Poly Haven **kloppenheim_02_puresky**（1K HDR） | `assets/hdri/night_sky_1k.hdr` + `hdri_pack.js`（base64，file:// 直开用） | 1.39 MB / 1.86 MB |
| 贴图离线处理 | 自写 | `tools/prep_pbr.py`（AO 下限 0.45 乘进 albedo 并提亮 8%、1024 统一、JPG 压缩、拼预览图） | — |

预览拼图：`验收输出\场景美化\pbr_textures_preview.jpg`（上=墙 albedo/normal，下=地 albedo/normal）。

## 3. 代码改动

| 文件 | 改动 |
|---|---|
| `js/pbr.js`（新增） | ① Radiance `.hdr` 解析（RGBE RLE → HalfFloat `DataTexture`，three 包内无 RGBELoader）→ `PMREMGenerator` → `scene.environment` + `scene.background`；② 6 张贴图异步加载并 patch 材质；③ `patchArena()`：克隆共用 `vmat` + 三平面 UV（2.4 m）+ 砌块石贴图；④ `setStage(decor)` 第 2/3 关让出背景；⑤ 调参表 `TUNE`；⑥ 任何一步失败→`warn` 并维持 P0/P1 原状 |
| `js/castle.js` | `build()` 拆 3 网格 3 材质：`castle`（墙/塔/门楼）/`castle_floor`（院+台座+外地面）/`castle_props`（火盆、木箱、碎石、枯树，纯顶点色）；drawcall 2→4；台座大圆环改 `cylPlanar()` 走平面投影（避免柱面 UV 顶盖拉花） |
| `js/scenery.js` | 新增 `setHdriSky(bool)`：HDRI 生效时隐藏程序化天穹组（天空/月亮/星空/星云），`setDecorVisible` 同步联动 |
| `js/main.js` | `Pbr.init(scene, renderer)` 接线；`applyStageLayout` 末尾 `Pbr.setStage(decor)`；两处 `arenaGroup.name='ArenaRoot'`；Hemi 1.55→0.72→**0.55**；调色 pass `uVig 0.55→0.46 / uCon 1.08→1.05 / uTone 0.85→0.50`（减弱风格化冷暖分离） |
| `js/decor.js` | GLB 路灯超时 3 s→8 s（配合下面的错峰加载） |
| `index.html` | 引入 `assets/hdri/hdri_pack.js` 与 `js/pbr.js?v=20261218b`；`decor.js?v=20261218c` |
| `tools/probe_real.cjs`（新增） | 4 图快速探针（菜单/开局/8 怪压上/转身看外墙）+ `Pbr.info()`，用于调光迭代 |

### 加载时序（踩过的坑）

软渲染 / 低端机上，HDRI base64 解析 + PMREM 会把主线程占住 >3 s，把 `Decor` 的 GLB 路灯 3 s 超时顶穿变成 fallback（探针第一次就复现了）。修复：`Pbr.init` 轮询等 `Decor.info().mode !== 'none'`（最多 9 s）后才解析 HDRI、再 320 ms 后拉贴图；`decor.js` 超时放到 8 s。之后 `cap_scene` 与 `verify_scene` 均回到 `Decor lamps=GLB x20`。

### 调参（线性增益补偿 `TUNE`，三轮）

| 轮次 | wallGain | floorGain | arenaGain | envInt | 墙区亮度(03_wave) | 地区亮度 | 结论 |
|---|---|---|---|---|---|---|---|
| v1 | 2.30 / 2.40 / 2.72 | 1.90 / 2.00 / 2.22 | — | 0.62 | 0.506 | 0.217 | 过曝发白，砖缝被洗平 |
| v2 | 0.95 / 1.08 / 1.36 | 0.95 / 1.04 / 1.24 | 1.75 / 1.95 / 2.45 | 0.55 | 0.424 | 0.199 | 砖纹/法线读得出来，仍偏亮偏中性 |
| **v3（终版）** | **0.80 / 0.92 / 1.16** | **0.95 / 1.04 / 1.24** | **1.75 / 1.95 / 2.45** | **0.50** | **0.392** | **0.187** | 冷蓝月光调回来，保留暗部层次 |

注：增益灵敏度低是因为 IBL 高光/环境反射与增益无关（漫反射 × gain，镜面反射不变），所以不能按线性比例去推亮度，只能实测回代。

## 4. 验收结果

### 4.1 截图（同机位 6 图，`验收输出\场景美化\real\`）

`01_menu` / `02_start` / `03_wave` / `04_fire` / `05_towers` / `06_boss`。肉眼结论：
- 院内外鹅卵石铺地有真实法线浮雕、月光高光与缝内 AO；台座三级圆环、台阶同材质，不穿帮；
- 城墙 / 角塔为错缝砌块石，砖缝有法线凹凸；竞技场矮墙（原一圈发白的平面方块）已换成砌块石 + 三平面 UV，不再像积木；
- HDRI 夜空带星与地平线云辉，火把/石灯柱在 HDRI 玻璃与金属上出现反射，暖光在石板上有光池；
- 道具（木箱/火盆/碎石/枯树）独立材质后保留木色/铁色，不再被糊上砖纹。

### 4.2 亮度 / 对比（03_wave，Python 取样）

| 指标 | before（原始） | after（P0+P1） | **real（B 路线）** |
|---|---|---|---|
| 整帧平均亮度 | 0.301 | 0.219 | **0.263** |
| 整帧亮度标准差（立体感） | — | 0.156 | **0.166** |
| 左侧城墙区域均值 | 0.421 | 0.320 | **0.392** |
| 右下地面区域均值 | 0.230 | 0.152 | **0.187** |
| 高光分位 p95 | 0.637 | 0.543 | **0.565**（未过曝） |

### 4.3 性能（无头 swiftshader，`real\metrics.json`）

| 场景 | draw call（含阴影 pass） | 三角形数 | 对比 after |
|---|---|---|---|
| start | 215 | 723,679 | 223 / 724,859（DC −8，tris −1,180） |
| wave | 271 | 730,731 | 287 / 732,483（DC −16，tris −1,752） |
| boss | 447 | 935,655 | 413 / 933,883（DC +34，tris +1,772） |

- 拆三网格只多 2 个常驻 draw call，DC 总体与 P0/P1 持平；
- **FPS 2 是无头 swiftshader（CPU 软渲染）的数字，不代表真机**，真机帧率需在带 GPU 的浏览器实测；
- 新增资源总量 ≈ 5.0 MB（贴图 2.45 MB + HDRI 1.39 MB + base64 重复 1.86 MB 只在 file:// 时省掉一次 XHR，仍会被 HTTP 也下载——如需省流量可只保留一种加载方式）。

### 4.4 回归

`node tools\verify_scene.cjs`：**FAILS none / ERRORS none**
- `decor.mode = glb`，三材质 InstancedMesh × 20 根（22,120 tris，glass 不投影、iron/stone 投影）
- `shadowMap.enabled=true`、`PCFSoftShadowMap`、2048、±60 盒；`sun.castShadow=true`
- 点光 10 盏 = 8 场景 + 核心 + 武器
- `applyQuality('low')` → `sun.castShadow=false`、场景点光仅剩 2 盏；切回 `high` 全部恢复
- 页面 `pageerror` = 0

## 5. 未做 / 局限（如实说明）

1. **无 SSAO / GTAO / TAA / 体积光 / 运动模糊**：`lib/three.global.js` 里没有 `SSAOPass / GTAOPass`，要做得自己写或换含 examples 后处理的包。当前遮蔽由「烘进 albedo 的 AO + 阴影贴图 + 法线贴图」承担。
2. **武器、敌人、炮塔、核心仍是 GLB 低模**：写实场景里近处那把 AK/剑的平直硬边与场景质感有落差——这是 B 路线下一步（Blender/Sculta 重做带倒角高模 + 手绘/程序贴图）的工作量，比换贴图大得多。
3. **城墙仍是「方块盒子拼装 + 贴图」**，没有真正的倒角、破损、雕刻级几何；细看（贴脸 1 m 内）能看出直角边。
4. **第 2/3 关未截图验证**：`Pbr.setStage(decor)` 已写（HDRI 背景让回关卡天穹、重建的 arena 重新贴图），但主菜单第 2/3 关按钮受存档锁，只能代码走查。环境光 `scene.environment` 在两关仍生效（可能让第 2/3 关整体略亮，需实测再定）。
5. **低画质档位没有关闭 PBR**：贴图常驻显存约 6 张 1024² + HDRI 1024×512 half-float ≈ 20–25 MB 显存，低端机若吃紧要加 `Pbr.setQuality('low')` 降级分支。
6. 仅做了 `sRGB JPG` 贴图 1K 档；4K 手绘/扫描贴图会更锐，但包体会翻数倍。

## 6. 建议的下一步（C 路线，按性价比排序）

1. **接触阴影 / SSAO**（自写 depth-based SSAO pass 或引入 `three/examples/jsm/postprocessing/GTAOPass`）：对「低模摆在写实地面上」的贴地感提升最大。
2. **武器与塔 GLB 重做**：现有 Sculta 工作流（`.sculta`→GLB）+ Blender 加倒角/法线烘焙，先换近景武器与 6 座塔。
3. **按材质拆 PBR**：木箱/木门/铁艺用独立 wood / metal 贴图组（现在统一走砌块石材质）。
4. **城墙细节贴花**：苔痕/水渍/裂纹 decal 或第二个叠加层（第二 UV 通道），打破重复。
5. **真机性能实测**：chrome://tracing 或 `renderer.info` + 帧时间直方图，确认 1080p 中端显卡可 60 fps 后再谈 4K 贴图 / 体积光。

## 7. 回滚方式

`art\backup_pre_realistic\` 里有改造前的 `castle.js / scenery.js / main.js / index.html`；删除 `js/pbr.js` 的 `index.html` 引用与 `Pbr.init` 调用即可退回 P0/P1 画面（`assets/tex`、`assets/hdri` 留着无副作用）。