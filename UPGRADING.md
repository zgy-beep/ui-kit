# UPGRADING · v3.6.1

本文件是**常青升级指南**：当前版本是 v3.6.1。**v3.0.0 是 MAJOR，四类破坏性变更的完整对照见
[MIGRATION-v3.md](MIGRATION-v3.md)**；再往前的历史版本差异见 [MIGRATION-v2.md](MIGRATION-v2.md)。
下文各节按版本从新到旧排列，历史小节保留其**当时**的版本号，不要拿它当当前版本。

## 3.6.0 → 3.6.1

覆盖 `tokens.css`、`components.css`、`nvui-api.js`、`tokens.json` 即可；这是审查收口 PATCH，**默认调用 100% 兼容**，既有调用无需改代码（token 113 / 48、组件类 84、顶层导出 30、`!important` 18 不变）。除非你踩中下列边界输入，否则升级是零感知的。

- **URL 白名单收紧（`checkUpdate`）**：`manifestUrl` 与 manifest.url 现在过 `isUpdateUrl` 白名单 —— 相对路径照常可用（同源部署），带协议时必须 http(s)；`ftp:` / `file:` / 协议相对 `//host` 由「放行」改为「拒绝（reason 'bad-url' / url 置空）」。
- **`checkUpdate` 并发语义**：并发 `check()` 复用同一在途请求（single-flight）；`stop()` 现在连同在途请求一起静默收场（stop 后不会再收到 onUpdate / onResult / 胶囊）；panel 已 `destroy()` 时不再写胶囊。依赖「stop 后在途回调仍触发」的代码需要调整（属缺陷修复，非契约）。
- **aria 兜底**：`showUpdate({ ariaLabel: <非字符串> })` 回退默认文案（此前 Symbol 会产生空 aria-label）；bottomNav 项 label/key 均空时 aria-label 回退「标签」。
- **体积预算**：`test:perf` 新增 P0 硬断言，预算上调至 72 / 28 / 8 KB（原因见 README §13.6 与 CHANGELOG）。
- 覆盖后用 `NVUI.selfCheck({ expect: '3.6.1' })` 核对版本；可运行 `npm run lint` 与完整门禁复验。

## 3.5.2 → 3.6.0

覆盖 `tokens.css`、`components.css`、`nvui-api.js`、`tokens.json` 即可；这是 MINOR（新增 `NVUI.checkUpdate`），**默认调用 100% 兼容**，不调用新 API 则运行时零变化（token 113 / 48、组件类 84、`!important` 18 不变；顶层导出 29 → 30）。

- **新增 `NVUI.checkUpdate(options)`**：宿主自托管版本清单（`{ version, url?, notes?, label? }`），kit 拉取比对后可自动联动 `panel.showUpdate` 胶囊。详细契约、安全边界与示例见 README §13「在线更新检查」。不调用即零副作用。
- 覆盖后用 `NVUI.selfCheck({ expect: '3.6.0' })` 核对版本；可运行 `npm run lint` 与完整门禁复验。

## 3.5.1 → 3.5.2

覆盖 `tokens.css`、`components.css`、`nvui-api.js`、`tokens.json` 即可；这是全面审查收口 PATCH，**默认调用 100% 兼容**，既有调用无需改代码（token 113 / 48、组件类 84、顶层导出 29、`!important` 18、DOM 契约与持久化格式均不变）。

- **行为变化（默认不可见，仅边界输入受影响）**：`showToast` 的 `type` 现在按白名单归一化——白名单外的值（含 `'closing'`、Symbol）回退中性样式；`Symbol` 传给 `id` / `placeholder` / 焦点选择器 / 玻璃模式 / toast 文案不再抛 TypeError，按空串降级；`createPanel` 的 `mount.appendChild` 抛错时返回 `null` 并回收已创建子系统（此前返回 `null` 但监听泄漏）。
- **视觉变化**：进度条从 `width: N%` 改为 `transform: scaleX()`（下游若直接写 `bar.style.width` 需改写 `style.transform = 'scaleX(...)'` 或 `width` + `transform: none`）；桌面面板遮罩层不再自带 backdrop-filter（面板磨砂保留，视觉更干净）；resize 手柄放大到 24×24（斜纹视觉 10×10 不变）；按钮 / 开关行 hover 包在 `@media (hover: hover)` 内。
- **工程**：`npm run lint` 接入 `verify:all` 第 0 步与 CI（12 步）；新增 `test:robust`（`test/v352-robustness.spec.js`）并进 `test:browser` 链；`test:swipeclose` 增至 18 项（S18）。
- 覆盖后用 `NVUI.selfCheck({ expect: '3.5.2' })` 核对版本；可运行 `npm run lint` 与完整门禁复验。

## 3.5.0 → 3.5.1

覆盖 `tokens.css`、`components.css`、`nvui-api.js`、`tokens.json` 即可；这是代码质量收口 PATCH，**运行语义零变化**，既有调用 100% 兼容（token 113 / 48、组件类 84、顶层导出 29、`!important` 18、DOM 契约与持久化格式均不变）。

- `nvui-api.js` 40 行超过 120 字符的行全部收口：`createPanel` 外 31 行拆分换行；`createPanel` 体内 9 行改走模块级轻量 helper（`panelTitleText` / `createPanelRoot` / `createPanelResizeGrip` / `createSheetHandle` / `swipeCloseFor` / `themeToggleHasInitial` / `notifyThemeChange` / `tabLabelText` / `sectionTitleNode`），函数体仍 ≤ 531 行冻结上限，行为不变。
- 新增独立 ESLint 8 配置（`.eslintrc.cjs` + `npm run lint`）：`max-len` 120 仅约束发布与工程脚本、`no-var` / `no-console` 关闭（保留 ES5/UMD 与 CLI 输出约定），忽略 `test/archive/`、`test/probe/` 与模板镜像；**不接入 `verify:all` 硬门**。新增 `eslint` 为 devDependency，不影响 4 个发布资产。
- 覆盖后用 `NVUI.selfCheck({ expect: '3.5.1' })` 核对版本；可运行 `npm run lint` 与完整门禁复验。

## 3.4.0 → 3.5.0

覆盖 `tokens.css`、`components.css`、`nvui-api.js`、`tokens.json` 即可；这是修复手势关闭审查缺陷的 MINOR，**默认调用 100% 兼容**（`swipeToClose` 仍默认 `false`），token（113 / 48）、组件类（84）、顶层导出（29）、`!important`（18）、DOM 契约与持久化格式均不变。

- **行为修复（仅 `swipeToClose: true` 启用后生效）**：滑掉后 360ms 内立即重开会 `reset()` 清掉残留 `.is-swiping` / `--nvui-swipe-y`（不再偏移）；把手 `::after` 命中区扩到 56×24（视觉仍 40×4）；误触 click 抑制窗由 600ms 缩短为 120ms 且新 `touchstart` 清零；第二指落下取消手势并回弹；窄屏 `touch-action: none` 改为 `pinch-zoom`（保留双指缩放）。
- **新增可选 label 键**：`labels.swipeCloseLabel`（默认 `下滑关闭面板`）成为 opt-in 把手的 `aria-label`，与关闭按钮 `labels.closePanelLabel`（默认 `关闭面板`）区分；不传时默认行为即新文案，非中文插件可按 README §13.1 追加英文键值。`DEFAULT_LABELS` 18 → 19 键，既有键默认值逐字节不变。
- 手写 DOM / 未启用 `swipeToClose` 的下游无需任何迁移；覆盖后可用 `NVUI.selfCheck({ expect: '3.5.0' })` 核对版本，行为回归可跑 `npm run test:swipeclose`。

## 3.3.2 → 3.4.0

覆盖 `tokens.css`、`components.css`、`nvui-api.js`、`tokens.json` 即可；这是新增可选能力的 MINOR，**默认调用 100% 兼容**（`swipeToClose` 默认 `false`），token（113 / 48）、组件类（84）、顶层导出（29）、`!important`（18）、DOM 契约与持久化格式均不变。

- 新增 `createPanel({ swipeToClose: true })`：为手机底部抽屉（≤600px、单指触摸）启用下滑关闭；默认 `false` 时把手仍是 `div[aria-hidden="true"]`，行为、样式与键盘焦点链零变化。想启用直接加参数，无需改 CSS / DOM。
- 启用后把手渲染为可聚焦 `<button type="button" aria-label="关闭面板">`（`aria-label` 取 `labels.closePanelLabel`），Enter / Space / click 等价关闭；Esc 仍走既有全局单层调度。手势规则：6px 轴锁、下滑 ≥ 96px 或 ≥ 32px 且 ≥ 0.45px/ms 关闭、内容区 `scrollTop > 0` 不拦截、未达阈值回弹；拖动只写 `--nvui-swipe-y`，不写内联宽高。
- 手写 DOM / 自实现下滑关闭的下游无需被迫迁移；README §12.11 给出同一套阈值、滚动冲突与键盘等价规则，可直接对齐。
- 覆盖后用 `NVUI.selfCheck({ expect: '3.4.0' })` 核对版本；行为回归可跑 `npm run test:swipeclose`。

## 3.3.1 → 3.3.2

4 个运行资产（`tokens.css` / `components.css` / `nvui-api.js` / `tokens.json`）除版本号外无任何变化，覆盖即可；无需改业务代码。

- 本版只更新测试基建与文档：ST 1.20.2 宿主实机回归通过（`test:host` 35/35 + 19/19，`test:e2e --require-host` 58/58 / 0 skipped）；宿主脚本新增启动弹窗清理 `test/host/host-ready.js`、`smoke-panel` 按 `body.no-blur` 分支断言、`smoke-deep` 失败退出码 1、e2e 新增 `--require-host`。
- 覆盖后用 `NVUI.selfCheck({ expect: '3.3.2' })` 核对版本。

## 3.3.0 → 3.3.1

4 个运行资产（`tokens.css` / `components.css` / `nvui-api.js` / `tokens.json`）除版本号外无任何变化，覆盖即可；无需改业务代码。

- 本版只新增仓库维护用的四态视觉回归冒烟（`test/visual.spec.js` + 入库基线 `test/visual-baseline.json`，命令 `npm run test:visual` / `visual:update` / `visual:self`），不改变任何运行时语义。
- 覆盖后用 `NVUI.selfCheck({ expect: '3.3.1' })` 核对版本。

## 3.2.0 → 3.3.0

覆盖 `tokens.css`、`components.css`、`tokens.json` 即可（`nvui-api.js` 仅版本号变化）；这是新增 token 的 MINOR，**既有调用、默认外观、DOM、状态格式与 `!important` 预算不变**。

- 新增 `--nvui-switch-off-bg-on-glass`（深 `rgba(255, 255, 255, 0.42)` / 浅 `rgba(15, 23, 42, 0.62)`）。承诺 AA 的玻璃容器内（`.nvui-modal` / `.nvui-floating` / `.nvui-tooltip` / `.nvui-toast` / `.nvui-glass`）关闭态开关轨道改用该 token，深色关闭态滑钮提亮为 `--nvui-knob`；最坏宿主下轨道对玻璃底与滑钮对轨道均 ≥ 3:1（README §4.4）。
- 面板态 `.nvui-panel`（30% / 62% 透明配方）属视觉优先档，**不承诺**该非文本对比；需要严格对比时用 `.nvui-solid` 或系统「减少透明度」降级。
- token 数量 112 → 113，浅色覆盖 47 → 48；组件类、`!important`（18）、顶层导出（29）不变；`NVUI.selfCheck({ expect: '3.3.0' })` 可核对版本。
- 若下游曾用自重选择器覆盖玻璃容器内开关轨道的 `background`，升级后请去掉该覆盖，统一走 `--nvui-switch-off-bg-on-glass` token。

## 3.1.7 → 3.2.0

覆盖 `tokens.css`、`components.css`、`nvui-api.js`、`tokens.json` 即可；这是新增可选能力的 MINOR，**默认调用与默认中文 ARIA 文案 100% 不变**，token / 组件类 / 顶层导出 / 持久化格式 / DOM 结构均不变。

- 需要非中文界面时，用 `createPanel({ labels: { ... } })`、`showToast({ labels: { ... } })` 或全局 `NVUI.config.labels = { ... }` 覆盖 18 个文案键（`closePanelLabel`、`themeToDarkLabel`、`resizeValueText` 等）。
- 优先级：单次 `labels` > `NVUI.config.labels` > 内置默认；只接受非空字符串，非法值回退；占位符支持 `{title}` / `{w}` / `{h}` / `{version}`。
- 覆盖后用 `NVUI.selfCheck({ expect: '3.2.0' })` 核对版本；完整键表与英文示例见 README §13.1。

## 3.1.6 → 3.1.7

4 个运行资产除版本号与一处注释外无任何变化，覆盖即可；无需改业务代码。

- 本版补齐发布门禁：`npm run verify:release -- --self-test` 现在同时校验 AI-GUIDE 头部、UPGRADING 当前版本、`package-lock.json` 两处 `version` 与 `preview.html` 徽标，并做 18 项反向自检。
- 文档修正：调尺寸手柄已写 CSS 变量 `--nvui-panel-w` / `--nvui-panel-h`（不再写内联 px）；性能探针路径统一为 `test/probe/`；`verify:all` 第 11 步与令牌数 112 对齐。
- 覆盖后用 `NVUI.selfCheck({ expect: '3.1.7' })` 核对版本。

## 3.1.5 → 3.1.6

4 个运行资产除版本号外无任何变化，覆盖即可；无需改业务代码。

- 本版只把浏览器 / 压力 / e2e / 性能基线纳入 GitHub Actions（新增 `browser` job，安装 Chromium 后跑完整 `verify:all`，不允许浏览器段静默 SKIP）。
- 本地仍可用 `npm run verify:all` 复现同一套门禁；CI 静态 `test` job 保持 `--no-browser`。
- 覆盖后用 `NVUI.selfCheck({ expect: '3.1.6' })` 核对版本。

## 3.1.4 → 3.1.5

4 个运行资产（`tokens.css` / `components.css` / `nvui-api.js` / `tokens.json`）除版本号外无任何变化，覆盖即可；无需改业务代码。

- 本版只补充低端 / 软件合成环境的实测结论与降级建议（README §13.6），以及复现探针 `test/probe/perf-lowend-frames.js`。
- 若运行环境无 GPU 加速（软件合成）：建议使用 `.nvui-solid` / `createPanel({ glass: 'solid' })`、调低 `--nvui-glass-blur`、关闭列表 `mask-image` 渐隐，并避免同时打开多个玻璃面板。
- 覆盖后用 `NVUI.selfCheck({ expect: '3.1.5' })` 核对版本。

## 3.1.3 → 3.1.4

用同一个 tag 下的 `tokens.css`、`components.css`、`nvui-api.js` 和 `tokens.json` 覆盖现有资产。
默认调用、DOM、持久化格式、token 与导出面保持兼容，无需改业务代码。

- 热路径优化：宿主模态观察器把同一任务内的新增节点合并到下一轮事件循环批量扫描；无宿主模态时移除节点不再触发全量计数；玻璃就绪判定缓存 `getComputedStyle` 读取，`NVUI.invalidateTokenCache()` 仍可重置。
- 想复查性能与体积预算可运行 `npm run test:perf`（`verify:all` 的浏览器段已包含）。
- 覆盖后用 `NVUI.selfCheck({ expect: '3.1.4' })` 核对版本。

## 3.1.2 → 3.1.3

用同一个 tag 下的 `tokens.css`、`components.css`、`nvui-api.js` 和 `tokens.json` 覆盖现有资产。
默认调用、DOM、持久化格式、token 与导出面保持兼容，无需改业务代码。

- 若你保存了面板尺寸：窗口缩小期间只会钳制显示，恢复窗口后回到原尺寸（不再被改小）。
- 若用 `inputRow` 的 `date` / `time`，或 `number` 的 `step: 'any'`：现在会正确落到属性。
- 若在浅色主题或移动端使用 `glass: 'force'`：模糊与底色会按主题 / 移动端降档生效。
- 覆盖后用 `NVUI.selfCheck({ expect: '3.1.3' })` 核对版本。

## 3.1.1 → 3.1.2

用同一个 tag 下的 `tokens.css`、`components.css`、`nvui-api.js` 和 `tokens.json` 覆盖现有资产。
默认调用保持兼容：小按钮 `.nvui-btn.is-sm` 由 26px 对齐到 `--nvui-control-h-sm` 的 28px（与 `.nvui-icon-btn` 一致），
组件内刻度外间距统一回现有 token；`createPanel()` 默认仍是 `density: 'comfortable'`，footer 按钮默认仍是 md。

- 需要小号底部操作时使用 `footer: [{ label, variant, size: 'sm' }]`，不再自己覆盖按钮高度。
- 需要更长列表或密集表单时使用 `createPanel({ density: 'compact' })` / `.nvui-panel.is-compact`；它会收紧容器与重复行的间距，但控件高度、字号和圆角保持不变。
- 按 README §6.5「存量插件收口顺序」移除对 `.nvui-btn` / `.nvui-input` / `.nvui-switch-row` 等 kit 类的局部几何覆盖，业务布局间距改用主刻度 token 或 `.nvui-actions` / `.nvui-stack` / `.nvui-row`。
- 覆盖后用 `NVUI.selfCheck({ expect: '3.1.2' })` 核对版本；新增静态与浏览器规范守护分别位于 `test/test-layout-standard.js` 与 `test/layout-standard.spec.js`。

## 3.1.0 → 3.1.1

用同一个 tag 下的 `tokens.css`、`components.css`、`nvui-api.js` 和 `tokens.json` 覆盖现有资产。
现有 `createPanel()` 调用和 StorageAdapter 接口可继续使用。

- 无需归一化的面板 ID 沿用原有存储键。需要归一化的 ID 采用独立编码键，旧记录可自动回读。
- 手动清理布局请调用 `panel.clearLayoutState()` 或传入原始 ID 的 `NVUI.clearLayoutState(id, storage)`。
- 覆盖后用 `NVUI.selfCheck({ expect: '3.1.1' })` 核对版本，并确认布局导入在下次打开时生效。

## 3.0.0 → 3.1.0

v3.1.0 是 **MINOR**，但包含一项 v3.0.0 发布时就承诺的移除：`data-nvui-legacy-size` 过渡开关。

| 变了什么 | 谁必须动 | 怎么改 |
| :--- | :--- | :--- |
| `data-nvui-legacy-size`（面板元素或 `<html>`）已移除。设了属性也不再写内联 px、不再告警 | **只有**靠这个开关回到内联 px 的下游 | 改用 `panel.style.setProperty('--nvui-panel-w', '640px')`，或自己的 CSS 选择器 `#my_layer .nvui-panel { width: 500px }`。详见 MIGRATION-v3 §1.4 |

其余全部不变：token 111 / 47、组件类 84、关键帧 16、`!important` 18、顶层导出 29、
DOM 必需层级、状态格式 v2、兼容矩阵与 `engines.node`。**不依赖该开关的下游覆盖 4 资产即可，
不改任何调用代码。**

### 验收清单

1. `NVUI.version === '3.1.0'`，`NVUI.selfCheck({ expect: '3.1.0' })` 干净；
2. 面板尺寸仍是你期望的值 —— 尤其确认没有代码路径依赖开关写的内联 px；
3. 有下游 CSS 覆盖面板宽度的，确认不加 `!important` 仍能生效；
4. `node ui-kit/test/downstream-check.js` exit 0；
5. 零 pageerror。

## 2.9.0 → 3.0.0

v3.0.0 是 **MAJOR**。它改的不是能力而是**契约**：面板尺寸的载体、布局状态格式、按钮组的声明方式、
`tokens.json` 的结构。四类变更的杀伤力差别很大 —— **只覆盖 4 资产、不碰下面四类的下游不用改代码**。

| # | 变了什么 | 谁必须动 | 怎么改 |
| :--- | :--- | :--- | :--- |
| C1 | 面板尺寸由内联 `style.width/height` 改为 CSS 变量 `--nvui-panel-w` / `--nvui-panel-h`；状态格式 `{ version: 1, size: { width, height, isMaximized } }` → `{ version: 2, size: { w, h, mode } }` | 读 `panel.style.width/height` 的下游；自己解析 / 存档布局状态的下游 | 改读变量或 `panel.getLayoutState().size`；存档过 v1 的跑一次 `NVUI.migrateStateV1toV2()`（内置读取路径已自动迁移）。**用 CSS 覆盖面板宽度的下游从这版起才真的生效** |
| C2 | `.nvui-actions` / `.nvui-btn-row` / 两个 footer 的四段规则归一为一条 `:where(...)`（零 specificity） | 一般不用动 | `.nvui-btn-row` 在 v3.x 内是 `.nvui-actions` 的别名。可见差异：窄屏按钮换行而非溢出、`.nvui-btn-row` 不再被默认拉伸对齐 |
| C3 | `tokens.json` 升 schema 2：新增 `schema` / `meta{group,type,description}` / `groupDescriptions`，**`dark` / `light` 的值结构与键顺序逐字节不变** | 遍历 `tokens.json` 顶层键当令牌名的下游 | 改成遍历 `json.dark` / `json.light`。只按 key 取值的不用动 |
| C4 | 新增 `engines.node: >=18.0.0` 与 README §11.5 兼容矩阵硬门禁 | 构建 / 测试脚本还在 Node 16 的下游 | 升级 Node（只影响开发期脚本，浏览器运行时无关）；可选地在初始化时调 `NVUI.checkCompatibility({ min: '3.0.0' })` 自查 |

**过渡开关已结束**：v3.0.0 曾提供 `data-nvui-legacy-size`（按 v2 方式写内联 px），
v3.1 起已移除，设了属性也不再有任何效果。宿主 CSS / 动画硬依赖 `panel.style.width` 的下游，
改用 `panel.style.setProperty('--nvui-panel-w', ...)` 或自己的选择器，详见 MIGRATION-v3 §1.4。

### 覆盖资产

```
tokens.css
components.css
nvui-api.js
tokens.json
```

保持 `tokens.css` 在 `components.css` 之前，CSS 先于 JS；4 个必须是同一版本（`--nvui-kit-version` 与
`NVUI.version` 都应为 `3.0.0`）。CSS 与 JS **都要换**：只换 CSS 会缺 `migrateStateV1toV2`，
只换 JS 会缺新的尺寸变量回落与按钮组统一规则。

### 验收清单

1. `NVUI.version === '3.0.0'`，`NVUI.selfCheck({ expect: '3.0.0' })` 干净；
2. `NVUI.diagnostics().status === 'ok'`，`assets.tokensCss === '3.0.0'`，`assets.componentsCss === true`；
3. `node ui-kit/test/downstream-check.js` exit 0（4 资产一致性）；
4. 面板宽度仍是期望值 —— 尤其检查「以前靠内联 px 生效、现在靠 CSS 默认值」的场景；
5. 有 `nvui_state_<id>` 旧存档的机器上打开面板一次，再读存储：`size` 已是 `{ w, h, mode }`；
6. 面板能拖 / 能拉（若开了 `resizable`）、最大化与还原后宽度正确回落；
7. 零 pageerror；深 / 浅两主题目检。

## 2.8.3 → 2.9.0

v2.9.0 是 **MINOR**：**全部为 opt-in 增量**，不传新参数的既有调用行为、DOM 结构、`nvui_state_v1`
状态格式、token 取值（111 / 47）与 `!important`（18）全部不变。覆盖 4 资产即可，**不改任何调用代码也能升**。

- **组件类 81 → 84**（+`.nvui-progress-field` / `.nvui-resize` / `.nvui-input-msg`），新增均只增不删；
- **顶层导出 27 → 28**（+`diagnostics`），冻结面只允许新增；
- 控制器新增 `getLayoutState()` / `setLayoutState()`；`createPanel` 新增可选 `resizable`；
  `inputRow` 新增 `textarea` 伪类型与 `rows` / `hint` / `error`；`progress` 新增 `showLabel` / `showValue`；
  `setTheme` 新增 `'auto'`；`persist.size` 新增第三态 `'width-only'`。

按需接入（都不改默认行为，逐个 opt-in）：

| 想要什么 | 怎么开 | 备注 |
| :--- | :--- | :--- |
| 布局存档导出/导入（同步进 `extension_settings`、多设备搬运） | `panel.getLayoutState()` / `panel.setLayoutState(state)` | `get` 返回游离副本且不含 `timestamp`；`set` 只写内存 + 调度落盘，真正生效在下一次 `open()`，需要 `silent` 时加 `{ silent: true }` |
| 「定宽 + 高度自适应」的面板只记宽 | `persist: { size: 'width-only' }` | 落盘 `height` 恒 `null` 且不记 `isMaximized`；下行 `height: 94vh` 之类得以生效。原有的 `true` / `false` 两态语义不变 |
| 给用户一张「你这装的是哪版」快照 | `NVUI.diagnostics()` | 纯只读，8 个字段；无 DOM 环境返回 `{ status: 'no-dom', version, assets: null }` |
| 面板跟随系统/宿主主题 | `panel.setTheme('auto')` | 双信号取并集（`prefers-color-scheme` 或宿主 `.nvui-theme-light`）；显式 `'light'` / `'dark'` 会摘掉监听 |
| 鼠标与键盘都能调面板尺寸 | `createPanel({ resizable: true })` | 默认关闭；方向键 ±8px / Shift ±32px / `Home` 复位；写入一律走 `applyClamping()`，钳制与持久化语义不变 |
| 多行文本输入、字段说明与错误提示 | `inputRow({ type: 'textarea', rows: 4 })`、`inputRow({ hint })`、`inputRow({ error })` | `textarea` 是伪类型，`input.type` 仍是 `text`（意图在 `data-nvui-type`）；`hint` / `error` 各占一个 `aria-describedby` id |
| 进度条显示标题与百分比 | `progress({ showLabel: true, showValue: true })` | 默认关闭；开启后容器变 `.nvui-progress-field`，轨道在 `container.track`，可视文本 `aria-hidden` 防重复播报 |

### 覆盖资产

```
tokens.css
components.css
nvui-api.js
tokens.json
```

保持 `tokens.css` 在 `components.css` 之前，CSS 先于 JS；4 个必须是同一版本（`--nvui-kit-version` 与
`NVUI.version` 都应为 `2.9.0`）。CSS 与 JS **都要换**：只换 CSS 会缺 `diagnostics` / `resizable` 等 API，
只换 JS 会缺 `.nvui-resize` / `.nvui-input-msg` 的样式。

### 验收清单（v2.9.0 增量部分）

1. `NVUI.version === '2.9.0'`，`NVUI.selfCheck({ expect: '2.9.0' })` 干净；
2. `NVUI.diagnostics().status === 'ok'`，`assets.tokensCss === '2.9.0'`，`assets.componentsCss === true`；
3. 打开过面板再关掉，`diagnostics().listenerCounts` 的 `resize` / `scroll` / `change` / `keydown` 回到基线；
4. `resizable: true` 的面板用 Tab 能到右下角手柄（`role="separator"`），方向键改尺寸且不滚走页面；
5. 浅色系统 + `setTheme('auto')` 下切系统主题，面板同帧变色；
6. 存量面板（不加任何新参数）在外观与 `nvui_state_<id>` 存储结构上与 v2.8.3 逐字节一致。

## 2.8.2 → 2.8.3

v2.8.3 是 **PATCH，且只动测试与工程脚本**：探针归档进 `test/probe/`、`issue-16` 尺寸语义矩阵补到 12 项、
`playwright-core` 进 devDependencies 并统一依赖解析、新增 `npm run verify:all` 一键门禁。
公开 API / 组件类 / token 取值 / DOM 契约 / `nvui_state_v1` 状态格式 / 运行语义**全部不变**。

- **4 个资产只有版本号变化**（文件头注释与 `--nvui-kit-version`），运行代码零改动 ——
  不覆盖资产也能继续用；需要版本号自检（`NVUI.selfCheck()`）的插件再同步覆盖即可。
- **不需要改任何调用代码**，也不涉及存储迁移；v2.8.2 的焦点陷阱修正与 40px 触控照常生效。
- **下游可选的验证动作**：新机器 `npm i && npm run test:browser` 应一次通过（`playwright-core` 已是
  devDependency，缺包/缺 Chrome 会打印可执行修复命令）；发布前可只跑 `npm run verify:all`
  （无 Chrome 时浏览器段自动跳过，退出码仍为 0）。

## 2.8.1 → 2.8.2

v2.8.2 是 **PATCH**：无公开 API、类名、token 取值或 `nvui_state_v1` 状态格式变化，覆盖 4 资产即可。
v2.8.1 的 `persist.size: false` 修复（#16）语义原样保留：重构只是把实现搬进 `createPersistence(ctx)`，
`test/issue-16-persist-size.js` 12/12 仍绿。

- **焦点陷阱修正**：`tabindex="-1"` 的未激活 tab 不再计入可 Tab 项，纯文本面板按 Tab 不会逃出模态（GH-#20）。
- **触控尺寸（视觉变化）**：移动端底部导航项 `min-height: 40px`（原 26px），抽屉整体 +14px（GH-#21）。
- **测试基线**：`test/host/` 两套实机冒烟入库，入口 `npm run test:host`；不改运行时行为。
- **内部重构（无行为变更）**：`createPanel()` 拆出 7 个模块级 factory，函数体 1433 → 531 行、嵌套函数 36 → 4 个；
  导出面、DOM、CSS、状态格式全部不变。

### 覆盖资产

```
tokens.css
components.css
nvui-api.js
tokens.json
```

保持 `tokens.css` 在 `components.css` 之前，CSS 先于 JS；4 个必须是同一版本（`--nvui-kit-version` 与 `NVUI.version` 都应为 `2.8.2`）。

## 2.8.0 → 2.8.1

v2.8.1 是 **PATCH**：只修 `persist.size: false` 的尺寸隔离缺陷（GitHub #16），没有 token / 组件类 / `!important` / 公开 API / DOM 契约 / 状态格式变更。

### 1. 覆盖 4 个运行资产

```
tokens.css
components.css
nvui-api.js
tokens.json
```

保持 `tokens.css` 在 `components.css` 之前，CSS 先于 JS。4 个必须是同一版本；v2.8.1 的 `--nvui-kit-version`、`NVUI.version` 都会读成 `2.8.1`。

### 2. 本次行为变化（只影响 `persist: { size: false }`）

`persist.size: false` 现在的语义是**完全不参与尺寸持久化**：

- 不再从 `nvui_state_<id>` 恢复 `size`；
- `applyClamping()` 不再把存档里的 px 宽高写回面板内联样式（下游 `height: var(--nvui-panel-max-h)` / `94vh` 不再被旧值压掉）；
- 下一次落盘会把历史遗留的 `size` 主动写回 `null`，即「一次性自愈」，无需下游清理存储；
- **面板自身的内联 px 仍然照常受视口钳制**（拖拽、`opts.width`、`setSize()`、最大化语义不变）。

`persist.size: true`（默认）行为完全不变。下游若此前写过「开面板前手动 `delete state.size`」的绕过补丁，升级后可以直接删掉。

```js
// 升级后：不再需要这段绕行
const state = storage.get('nvui_state_wbe');
if (state && state.size) { delete state.size; storage.set('nvui_state_wbe', state); }
```

## 2.7.2 → 2.8.0

v2.8.0 是 **MINOR（additive）**：没有删除/改名 token、组件类或公开 API；主要新增「版本可观测、自检、默认值、Fast UI 玻璃模式」与发布工具。

### 1. 覆盖 4 个运行资产

```
tokens.css
components.css
nvui-api.js
tokens.json
```

保持 `tokens.css` 在 `components.css` 之前，CSS 先于 JS。**4 个必须同一版本**：v2.8.0 新增 `--nvui-kit-version`、`.nvui-actions` 与 `glass` 控制器方法；只换 CSS 会缺 API，只换 JS 会缺样式。

### 2. 版本自检

```js
const r = NVUI.selfCheck({ expect: '2.8.0' });
if (!r.ok) console.warn('[my-plugin] ui-kit', r.issues);
```

- `r.cssLoaded`：tokens.css 是否加载；
- `r.glass.state` / `r.glass.autoFallback`：玻璃能力与自动回退；
- `r.issues`：版本不匹配、CSS 未加载、自动回退等。

### 3. 下游一条命令

把 `test/downstream-check.js` 随 4 资产一起拷入（例如 `ui-kit/test/`），运行：

```bash
node ui-kit/test/downstream-check.js
# exit 0 = 升级通过
```

它只依赖 4 资产 + package.json，不读 README/CHANGELOG/AUDIT。

### 4. 新增默认值/间距

- 正文内裸相邻 `.nvui-btn` 默认 8px；
- 新增 `.nvui-actions` 按钮组容器；
- `.nvui-btn-row` / `.nvui-panel-footer` / `.nvui-modal-footer` 内不会双倍间距；
- `NVUI.defaults` 可读各组件官方默认值；缺 label/title/message 会 `warnOnce`。

如果旧布局依赖「按钮贴紧」，用普通类覆盖 `margin-inline-start` 即可（新规则是零 specificity 的 `:where()`）。

### 5. Fast UI 玻璃模式（可选）

```js
const panel = NVUI.createPanel({ glass: 'auto' }); // 默认，尊重宿主
panel.setGlassMode('force');  // 仅本面板；Fast UI 开启时也强制真玻璃
panel.getGlassState();
// { mode, effective, fastUI, browserSupports, preferenceBlocked, reason }
```

- `force` 默认关闭，必须插件显式开启，并在插件设置里给用户关闭项；
- `prefers-reduced-transparency: reduce` / `forced-colors: active` / 浏览器不支持时自动回退；
- 只影响本面板，不提供全局 `NVUI.setGlassMode`；
- 旧版 Safari 的 `force` 玻璃不保证（只使用标准 `backdrop-filter`）。

### 6. 验收清单

1. 4 资产同版本；`NVUI.version === '2.8.0'`；
2. `NVUI.selfCheck({ expect: '2.8.0' })` 无 `version-mismatch` / `css-not-loaded`；
3. `node ui-kit/test/downstream-check.js` exit 0；
4. 面板/弹窗/吐司/折叠/表单冒烟，零 pageerror；
5. 检查相邻按钮间距、`.nvui-actions`、玻璃 auto/force/solid 三态；
6. 记录 `glass` 设置项与性能提示。
