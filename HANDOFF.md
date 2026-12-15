# 交接文档 · 全场景物理破坏原型（v0.3，第三阶段进行中）

> 写给接手的开发者 / AI 助手。先读本文件，再读 `README.md`（玩法和按键）和 `PROGRESS.md`（每阶段做了什么、实测数据）。

- 仓库：https://github.com/lizisama0712-cell/destruction-sandbox-prototype （公开）
- 在线试玩：https://lizisama0712-cell.github.io/destruction-sandbox-prototype/ （push 到 `main` 后约 1 分钟 GitHub Pages 自动更新）
- 最新提交：`5a4f8e3`「原型 v0.3（第三阶段阶段性版本）」

---

## 1. 工作原则（用户定的，必须遵守）

1. **每个阶段都必须能直接玩**：打开网页 → 进入场景 → 移动、冲刺、开火。不要只交设计文档或代码片段。
2. **先做核心机制，再做画面。**
3. **代码模块化，参数可调**：所有数值放在 `src/config.js`，调参面板（T 键）会自动生成对应的输入框。
4. **记录进度和已知问题**：每阶段完成后更新 `PROGRESS.md`（新阶段写在最上面）和 `README.md`。
5. **不要擅自改设计方向。** 不确定的地方先问用户。
6. **HC-30 必须是全游戏威力最大的武器。** 比它更强的留给以后的击杀奖励（导弹、RPG）。其他枪的弹着点火焰和爆炸效果都不到 HC-30 的一半。
7. **配件数值不要给得太慷慨。** 只有「降后坐力」和「消音」可以给得多一些。
8. **不做血腥效果**：身体破坏只用简单的方块碎块，不做血。
9. **外部素材（音效等）**：必须先列出文件名、来源和许可证（只能用 CC0，或游戏允许使用的 CC-BY），**等用户确认后**再下载，并在文档里记录来源和许可证。
10. 用户用中文交流。界面文字和文档都用中文。

---

## 2. 运行与测试

- 纯浏览器项目：three.js r170 放在 `vendor/three.module.js`，通过 importmap 引入，源码是 `src/` 下的 ES 模块。**不需要 npm install，也没有构建步骤。**
- 本地启动：`node server.mjs --open`（端口 5173），或在 Windows 上双击 `start.bat`。不能直接双击 `index.html` 打开。
- `?autostart`：跳过开始界面，直接运行（方便自动化测试）。
- 语法检查：`for f in src/*.js; do node --check $f; done`
- **测试 API**（在浏览器控制台里用）：
  - `GAME.snapshot()`：状态快照，包括位置、速度、弹药、当前武器、各种统计。
  - `GAME.step(n, dt)`：同步推进 n 帧，然后渲染一次。
  - `GAME.start()`：不锁定鼠标，直接开始运行。
  - `GAME.input.hold(code, bool)` / `holdButton(0, bool)` / `tap(code)` / `tapButton(0)`：模拟按键和鼠标。
  - 典型的打靶测试流程：
    1. 设置 `GAME.player.pos`、`yaw`、`pitch`。
    2. `GAME.weapon.instantSlot(i)` 切到要测的武器。
    3. `holdButton(0, true)` 按住开火，再用 `step(...)` 推进若干帧。
    4. 读取 `GAME.targets.list[i].stats` 和 `hp`、`struct`、`armor`。
- 调参面板保存的数值存在 localStorage `destruction-proto-config-v3`，配件方案存在 `destruction-proto-loadout-v1`，武器槽位存在 `destruction-proto-slots-v1`。调数值时如果发现不生效，先清掉这几项。

---

## 3. 代码结构（`src/`，约 5400 行）

| 文件 | 作用 |
|---|---|
| `main.js` | 入口 `Game`：组装各模块、主循环、镜头（FOV / 晃动 / 震屏）、命中分发（`_explosiveHit` 机炮 / `_bulletHit` 子弹 / `_bodyHit` 人形靶），以及 `raycastAll`（世界 + 人形靶 + 脱落肢体，取最近的命中）。B / 0 / F / T 键的处理也在这里。 |
| `config.js` | 全部可调参数。`weapon` 是 HC-30 的数值；`guns.{ak, ar, smg, pistol}` 是其他枪；`targets` 是人形靶的生命 / 结构 / 插板数值。 |
| `guns.js` | 5 把枪的模型（侧视轮廓挤出 + 倒角方块）和定义 `GUNS`（名称、射击模式、可装配件、默认配件、音效类型）。每把枪的 `buildX()` 返回一个 rig：包含弹匣 / 枪机 / 枪口 / 瞄具等部件，以及换弹和拉机柄的姿势。 |
| `attachments.js` | 配件数值 `ATTACHMENTS`、`computeStats(id, att)`（基础数值 × 配件修正，修正方式为 `stat *= 1 + v`）、`applyAttachments`（把配件模型装到 rig 上）、配件方案的保存和读取。 |
| `viewmodel.js` | 第一人称枪模：多枪通用。换弹时间轴由 rig 自动生成（`reloadDef`）。包含开镜、切枪时的收枪动作、改装界面的展示姿势（`updateInspect`），以及各配件位置的锚点（`slotAnchors`）。 |
| `weapon.js` | `Projectiles`（可见弹丸，每发带自己的 shot 参数）；`Weapon`（4 个槽位、切枪、全自动 / 半自动、换弹、扩散、后坐力）。 |
| `targets.js` | 人形靶（详见第 4 节）。 |
| `gunsmith.js` | B 键改装界面（DOM 在 `index.html` 的 `#gunsmith` 里）。 |
| `hud.js` | 准星、命中标记、伤害数字、武器槽位栏、靶场统计面板、击杀提示、倍镜遮罩。 |
| `world.js` | 可破坏砖块结构（46 个结构，1788 块）和全局支撑连通性（失去支撑的部分整体坍塌）。`raycast`、`applyExplosion`、`damageBrick` 都在这里。 |
| `terrain.js` | SDF 体素地形，用 Surface Nets 生成网格。`carve()` 挖坑，`flush()` 重建被挖动的分块。 |
| `effects.js` | 粒子、碎块物理（`DebrisSystem`：带 tag 的碎块可以被射击，用 `raycastTagged` 检测）、爆炸效果（`explosionVisual(p, n, s)` 中的 s 是规模，HC-30 为 1）、`bodyHit`。 |
| `player.js` | 移动、冲刺、Q 位移、攀爬。`speedMul` 和 `adsSensScale` 由当前武器设置。 |
| `audio.js` | WebAudio 合成音效。`shot(kind, suppressed, loudness)` 每把枪的声音不同；还有命中、击杀确认、换弹各步骤的音效。 |
| `input.js`、`collision.js`、`materials.js`、`tuning.js` | 输入（含滚轮）、AABB 和空间网格、材料耐久、调参面板。 |

**容易踩的坑：**
- 渲染分两遍：先渲染世界，再 `clearDepth`，然后渲染枪模场景（枪模有自己的相机）。
- 弹丸的逻辑弹道从眼睛出发（准星指哪打哪）；画面上显示的弹丸从枪口出发，飞出约 9 米后并入真实弹道。
- 在 three.js 中，欧拉角 `rx > 0` 会让零件的下端朝 −z（也就是向前）倾斜。所以手枪握把用负的 rx，香蕉弹匣的弯曲取正值。
- 开镜位置 = `(0, -sight.y, -sight.eye - sight.z)`。

---

## 4. 人形靶系统（`targets.js`）要点

- **三套互相独立的数值**：
  - 生命 `hp`：归零时记一次击杀，但靶子不会倒下，方便继续测试破坏。
  - 身体结构：每个部件有自己的 `hp` / `hpMax`；全身累计 `struct` 达到 `bodyDurability` 时彻底破坏。
  - 插板耐久：每块插板单独的 `dur` / `durMax`。
- **部件**：12 个（头、胸、腹、骨盆、左右大臂 / 小臂、左右大腿 / 小腿）。连接关系以两条小腿为接地的根。某个部件断开后，它以外的部分整体脱落，变成带 tag 的物理碎块，还能继续被打碎。头或胸被打断时直接判定击杀。
- **插板**：
  - 前胸上 / 下、后背上 / 下为主插板；左右侧板、左右肩甲、裆部为小插板（耐久 × `smallPlateMul`）；另有头盔。
  - 预设护甲方案 `KITS`：none / lv3 / lv4 / lv5。
- **穿甲判定**：
  - 穿甲等级 > 插板等级：伤害 × 0.9；相等：× 0.7；低于插板等级：钝伤 × 0.2，算作被挡住。
  - 插板耐久低于 30% 时，按低一级计算。
  - 每次命中插板损失的耐久 = 伤害 × armorDamage ×（被挡住时为 1，击穿时为 0.75）。
- **HC-30**：直接命中先按子弹结算一次，然后对范围内的所有靶子结算爆炸，生命、结构、每块插板分开算。对身体部件的溅射用更小的半径（`explosionPartRadius`、`explosionPartMul`）。
- **刚修复的 bug**：部件和插板原来用 `max` 字段存最大耐久，和碰撞盒的 `max` 重名，导致复活后碰撞盒失效。现在改成 `hpMax` / `durMax`。**以后不要再给部件或插板对象加名为 `min` / `max` 的数值字段。**

### 用户要求的数值目标（第三阶段追加需求 v0.2）
| 项目 | 目标 | 当前实测 |
|---|---|---|
| HC-30 彻底打碎一个人形靶 | 4~5 发 | **修 bug 并缩小溅射之后还没复测**（修之前是 2 发） |
| HC-30 打碎一块插板 | 约 2 发 | 2 发 ✓ |
| 普通步枪打碎一块插板 | 4~5 发 | M4A1 5 发、AKM 4~5 发 ✓ |
| 低威力武器彻底打碎靶子 | 约一个弹匣 | MP5 25 发（弹匣 30）✓；G17 22 发（弹匣 17），稍多 |

---

## 5. 待办（按优先级）

### A. 先收尾第三阶段（马上要做）
1. **复测数值**：用第 2 节的测试 API 直接调用 `GAME.targets.applyHit`、`applyExplosion`，复测上表的四项，特别是 HC-30 打碎一个靶子要 4~5 发。不达标就调 `config.js` 的 `targets` 段，测完更新 `PROGRESS.md` 里的表。
2. **实际打靶回归测试**：各种护甲方案都要试；脱落的肢体能继续被打碎；按 0 能复活；会移动的靶子（G、H）和转台上的靶子（E）都能正常命中。
3. **逐把检查第一人称枪模**：
   - 换弹（空仓 / 战术）和拉机柄的姿势：手和弹匣不能掉出屏幕，可以用 `viewmodel.js` / 各 rig 的 `reloadPose`、`chargePose` 调。
   - 开镜时准星要对准瞄具。
   - 各种配件的模型位置是否正确。
   - 全息 / 红点在部分枪上显得偏小。
4. **改装界面在小窗口下的排版**：宽度不到约 900px 时，枪模会和左右两侧的面板重叠（`gunsmith.js` 的 `update` 里 x0 / x1 的计算）。
5. **性能**：所有靶子在场、连续开火时，帧时间应该和第二阶段差不多（第二阶段：平均 1.3 ms，p95 3.7 ms）。
6. 完成后更新 `README.md` / `PROGRESS.md`，然后 commit 并 push。

### B. 下一阶段（用户已经提过，暂时推迟）
- **背包 / 装备界面**：简单的第三人称角色展示，能看到身上装了哪些插板，可以从背包里安装插板。
- **插板安装**：5 键安装大插板（前 / 后），6 键安装侧板 / 小插板。要有 COD 风格、约 2 秒的安装动画。这两个键目前空着，已经预留。
- **武器墙**：展示全部武器，可以拿起来查看、选择，放进背包槽位 1~4。目前用改装界面里的「放入槽位」功能代替。
- **开源音效**：每把枪各自的开火和换弹声，消音器改变枪声，保留随距离衰减。**下载前必须先把文件清单和许可证给用户确认**（见第 1 节第 9 条）。目前用的是合成音效。
- 原 GDD 里还有：声音传播、更多可破坏的结构等，以用户给的下一阶段需求为准。

---

## 6. 提交规范
- 提交信息用中文，简要说明本阶段的变化。
- 每次 push 后，确认 Pages 构建成功：`gh api repos/lizisama0712-cell/destruction-sandbox-prototype/pages/builds/latest`。然后打开在线地址，确认页面能加载、控制台没有错误。
- 不要提交 `node_modules/`、`.claude/`、日志（`.gitignore` 里已经写了）。
