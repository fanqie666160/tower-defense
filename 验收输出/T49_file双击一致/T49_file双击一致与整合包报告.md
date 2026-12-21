# T49 · 双击 index.html（file://）与网页版效果不一致 —— 根因、修复与验收

日期：2026-12-20　工程：`E:\游戏开发区\02_塔防原型_浏览器版`

## 0. 结论

- 用户反馈属实。**T48 交付时写的「file:// 实测通过」是假阳性**：`tools\_file_sword_test.cjs` 启动 Edge 时带了 `--allow-file-access-from-files`，把 file:// 的 fetch 放行了；真实双击没有这个放行。
- 修复前真实 file://（不带放行参数）：**除 AI 队友（ally）外，所有 GLB 模型都回退成了程序化模型**（蓝色方块步枪代替 AK-74M+双臂、发光蓝棍代替晶核长剑、塔/核心/BOSS 全是程序化）；PBR 贴图全丢（墙/地纯灰）；石灯柱 GLB 退化成球头棒灯。旧对照图：`验收输出\T48_近战多段打击\_cmp_file_*.png`（左 file 右 http）。
- 修复后：**真实 file:// 与 http 逐项对齐 —— 23 项对账全 PASS / FAIL 0，file 段控制台 0 warning / 0 error，12.7 s 全部落定**（http 段 10.0 s）。对比图：`_对比_file左_http右.jpg`（三行：AK-74M 步枪 / 晶核长剑 / 匕首·虚空突刺；左 file，右 http）。

## 1. 根因（4 条，缺一条都会「不一样」）

| # | 根因 | 现象 |
|---|---|---|
| 1 | **glbpack 竞态（最致命）**：`js/models.js` `ensureGLBPack()` 是异步注入 `<script src="js/glbpack.js">`；主循环第 1 帧就同步调 `loadBossGLB / loadTowerGLB×6 / loadStaffGLB / loadLongswordGLB / loadRifleGLB / loadCoreGLB / loadScrapGLB / loadAirTowerGLB / loadDropshipGLB`，`loadGLBFile()` 见 `window.__GLB` 还没到就 `loader.load(url)` 抢跑 → file:// 被 CORS 拦 → 各 loader 打 `failed=true` 永久回退程序化。`ensureGLBPack(cb)` 在下载中直接 `return` 不登记回调；`resetGLBLoads()` 又只重置 staff/longsword/boss/towers → 只有 ally（arena 初始化时先 `ensureGLBPack(cb)` 再 `loadAllyGLB`）能拿到 GLB | 场上全是程序化模型 |
| 2 | **glbpack 缺 5 个 key**：`rifle`(AK74 双臂 15.0 MB)、`scrapper` 3.5 MB、`tower`(airtower 0.18 MB)、`dropship` 0.18 MB、`decor_lantern` 灯柱 0.03 MB。竞态修好后这几个仍无数据可解析 | 步枪/拾荒巨兽/塔台/运载机/灯柱仍回退 |
| 3 | **PBR 贴图全走 TextureLoader**：`js/pbr.js`（wall/floor 6 张）与 `js/texup.js`（props 5 套 15 张）都是 `TextureLoader.load('assets/tex/...')`，file:// 被拦 → `[MatUp] 贴图套装加载失败 wall/metalDark/...`、`[Pbr] PBR 贴图加载失败` → 墙/地/道具/塔/灯柱/木箱保持原材质。HDRI 没事（`assets/hdri/hdri_pack.js` 同步 `<script>` 定义 `window.TD_HDRI_B64`） | 城堡/地面纯色，塔和灯柱没贴图 |
| 4 | **灯柱 GLB** `js/decor.js` 直接 `new GLTFLoader().load('assets/decor/lantern_post.glb')`，file:// 被拦 → 超时/失败 → `Decor lamps=fallback`（程序化球头棒灯） | 20 根石灯柱变成球头灯 |

## 2. 改动清单

### `js/models.js`
- `loadGLBFile(key, url, onLoad, onProgress, onErr, noQueue)`：file:// 且 pack 未落定（`!GLBPACK.settled`）时**不再抢跑 url**，把请求 push 进 `GLB_WAIT` 队列并调 `ensureGLBPack()`；有 `window.__GLB[key]` 则照旧 `loader.parse(b64ToBuf(packed))`。
- `ensureGLBPack(cb)`：新增 `GLBPACK_CBS` 回调队列（下载期间任何调用方都登记、到货统一回调）；新增 `GLBPACK.settled`；脚本地址 `js/glbpack.js?v=20261220t49`。
- 新增 `flushGLBWait()`：pack onload / onerror 后逐条 `loadGLBFile(..., noQueue=true)` —— 包里有 key 就 `parse`；**缺 key 或包加载失败**才 `loader.load(url)` 走一次（失败照常 `onErr` 回退程序化），不会再次排队死循环。
- `resetGLBLoads()`：重置范围补齐（`staffGLB / longswordGLB / bossGLB / coreGLB / rifleGLB / scrapGLB / airTowerGLB / dropGLB / towerGLBS[*]`，只清 `failed`，已 ready 的不动）。
- `glbPackState()` 增加 `settled / wait / keys`；新增导出 `glbKeyBuf(key)`（给 decor.js 等非模型模块取 packed glb）。

### `js/decor.js`
- 新增 `loadLampGLTF(onLoad, onErr)`：file:// 下 `Models.ensureGLBPack` → `Models.glbKeyBuf('decor_lantern')` → `GLTFLoader.parse`；http 仍走原 `.load(url)`。
- file:// 下超时余量 8 s → 25 s（要等 46 MB 的 glbpack.js 注入 + 解析）。

### `js/pbr.js` / `js/texup.js`
- `pbr.js` 新增 `ensureTexPack(cb)`（导出 `window.ensureTexPack`）：**只在 file://** 注入 `assets/tex/texpack.js?v=20261220t49`，http 直接放行；`loadTex()` 先查 `window.__TEX[url]`（data URL），没有再用原 url；`initMaterials()` 包一层 `ensureTexPack`；`info()` 增加 `texPack / w / f`。
- `texup.js`：`loadTex()` 同样先查 `window.__TEX[url]`；`loadAll()` 经 `ensureTexPack` 等包到货；`info()` 增加 `texPack`。

### `index.html`
- 版本号：`models.js ?v=20261220t49a`、`decor.js ?v=20261220t49a`、`pbr.js ?v=20261220t49a`、`texup.js ?v=20261220t49a`。

### 数据包
| 包 | 之前 | 现在 | 生成 |
|---|---|---|---|
| `js/glbpack.js` | 11 keys，20,990,274 chars | **16 keys，46,227,759 chars**（+rifle, +scrapper, +tower, +dropship, +decor_lantern；备份 `%TEMP%\glbpack_backup_*.js`） | `node tools\pack_glb.cjs "rifle=assets/arms/ak74m/ak74_arms.glb" "scrapper=assets/boss/scrapper.glb" "tower=assets/boss/airtower.glb" "dropship=assets/boss/dropship.glb" "decor_lantern=assets/decor/lantern_post.glb"` |
| `assets/tex/texpack.js` | 无 | **新增 4.52 MB**（21 张 jpg → `window.__TEX[url] = 'data:image/jpeg;base64,...'`，1:1 原图） | `node tools\pack_tex.cjs`（新脚本） |

- **不打包的东西（有意）**：`assets/hand/hand_r_grip.glb` 16.97 MB（3 张 4K PNG，gzip 后 99% 压不动）只在「步枪 GLB 加载失败」的回退分支用，打进包只会让 glbpack 再胖 22 MB；`hand_r.glb / hand_curl_*.glb`（4×17 MB）运行时不用；`assets/decor/brazier.glb` 代码里没引用。
- **体积权衡**：glbpack 20.99 MB → 46.23 MB（其中 rifle 20.0 MB = 6.7 MB 内嵌 jpg + 15 MB 网格）。若以后嫌大：可换 gzip + `DecompressionStream`（实测 raw gzip：rifle 9.14 MB/61%、scrapper 2.30 MB/65%，整体可从 46 MB 压到 ~31 MB），需改包格式与加载器，本版没做。

## 3. 验收（真实 file://，**不带** `--allow-file-access-from-files`）

命令：`node tools\T49_file_parity.cjs`（新脚本，输出 `T49_parity.json` + 6 张截图）
- 等全部落定（pack.settled、10 个模型状态类 + 6 塔全部 ready/failed、Pbr 贴图、MatUp 套装、Decor 灯柱非 none）才开始对账。
- **对账 23 项全 PASS，FAIL COUNT = 0**：
  - `glb.*.ready`：staff / longsword / rifle / core / boss / ally / scrap / airTower / drop —— file=true http=true
  - `tower.{flame,mg,frost,wall,pierce,drone}.ready` —— 全 true
  - `packed(file)=true`；`decor.mode=glb`（tris 22120，file 与 http 相同）
  - `pbr.mat.wall=true / mat.floor=true / hdri=true`；`matup.loaded=[wall,metalDark,metalBright,wood,leather,fabric]`
  - `matup.patched.prop=4 / decor=2`（与 http 相同）
- file 段耗时 12.7 s（http 10.0 s）；**file 段 warns = 0**（修复前每条模型都有 `加载失败，回退…`）。
- 截图 `_对比_file左_http右.jpg`：左 file / 右 http，三行 = 步枪（AK-74M + 双臂 GLB）、晶核长剑、匕首·虚空突刺（pose 冻结）。场景里写实砖墙/鹅卵石、石灯柱 GLB + 贴图、HDRI 夜空、远处 BOSS 全部一致；差异只剩动态对局状态（波数计时、敌人位置、升级卡片）。

## 4. 回归

- `node tools\T48_melee_combo.cjs`（http）：**34 PASS / 0 ERRORS**（多段打击/连段/HUD/位移断言不受影响）。
- `node --check` 语法通过：models.js / decor.js / pbr.js / texup.js / assets/tex/texpack.js / js/glbpack.js。

## 5. 整合包 / 运行说明

- `提交包\运行说明.md` 已更新：**可以直接双击 `index.html`**（file:// 下模型/贴图/HDRI 全走内置数据包，与 http 一致）；`打开游戏.bat`（起本地 8099 服务走 http）依旧可用。删掉了旧版那句「不要直接双击 index.html」。
- `提交包\双人肉鸽塔防_源码包.zip`（12-17 旧包，36.1 MB，缺长剑/glbpack 新 key/贴图/HDRI，还带着 `js/glbpack.bak.js`）已删除，换成新打的 **`提交包\双人肉鸽塔防_整合包.zip`：276 个文件，解压 98.2 MB，压缩 56.5 MB**（`python tools\build_release.py` 生成）。
  - 进包：`index.html / style.css / 打开游戏.bat / 一键联机测试.bat / 一键跨电脑主机.bat / 运行说明.md / 作品说明.md / 工程说明.md / 更新日志.md / 军械库界面规格文档.md` + `css/ js/ lib/ server/ tools/ assets/`。
  - 不进包（开发件/运行时用不到）：`js/glbpack.bak.js`、`lib/postfx_src/`、`assets/hand/`（5×17 MB，仅步枪失败回退用）、`assets/arms/ak74m/textures/`（glb 已内嵌）、`assets/decor/brazier.glb`、`assets/boss/boss_{full,low,white}.glb`（js 未引用）、`art/`、`验收输出/`、`node_modules/`、`.verify/`、`提交包/`。
- **整合包实测**：解压到 `%TEMP%\t49_release\` → `node tools\T49_release_smoke.cjs %TEMP%\t49_release\index.html`（真实 file://，无放行参数）→ `SMOKE PASS`：10 s 内 16 个 key 全部落定，decor=glb(tris 22120)，matup patched `{towerMeshes:42, prop:4, decor:2, cover:1}`，pbr.mat `{wall:true, floor:true, arena:true}`，warns=0；截图 `%TEMP%\t49_release_smoke.png`（AK-74M 双臂 + 写实城堡 + 石灯柱 + HDRI）。

## 6. 复现命令

```powershell
cd E:\游戏开发区\02_塔防原型_浏览器版
node tools\pack_glb.cjs "rifle=assets/arms/ak74m/ak74_arms.glb" "scrapper=assets/boss/scrapper.glb" "tower=assets/boss/airtower.glb" "dropship=assets/boss/dropship.glb" "decor_lantern=assets/decor/lantern_post.glb"
node tools\pack_tex.cjs
node tools\serve_detach.cjs 8099              # http 对照用
node tools\T49_file_parity.cjs                # 真实 file:// vs http 对账（23 PASS / FAIL 0）
node tools\T48_melee_combo.cjs                # 多段打击回归 34 PASS
python tools\build_release.py                 # 重打整合包该 zip
node tools\T49_release_smoke.cjs <解压目录>\index.html   # 解压后的整合包 file:// 冒烟
```