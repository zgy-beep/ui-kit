# test/ 索引

按「能否无宿主复跑」分类。**新增脚本前先确定它属于哪一类**，别再往根目录堆一次性探针。

## 1. 静态门禁（无需宿主 / 无需浏览器）

| 入口 | 脚本 | 说明 |
| :--- | :--- | :--- |
| `npm test` | `test-ui-kit.js` | 规范守护主体：文件结构、令牌清单、组件三方覆盖、CSS 红线、版本一致性、复杂度冻结、模板自洽 |
| `npm run test:api` | `test-api-surface.js` | 导出面冻结（29 顶层导出 + 控制器方法） |
| `npm run test:v280` | `test-v280-features.js` | v2.8.x 功能契约（selfCheck / defaults / force 玻璃） |
| `npm run test:compat` | `test-compat-matrix.js` | 兼容矩阵硬门禁：README §11.5 当前大版本线那行 ↔ `manifest.minimum_client_version` ↔ `package.json engines.node` ↔ `checkCompatibility` / `migrateStateV1toV2` 四方自洽 |
| `npm run tokens:check` | `scripts/tokens-v1-to-v2.js --check` | `tokens.json` schema 2 元信息与 `tokens.css` 注释是否漂移（`tokens:migrate` 重新生成） |
| `npm run verify:release` | `scripts/verify-release.js` | 发布一致性：10 处版本声明 + AI-GUIDE 头 / UPGRADING 当前版本 / package-lock 两处 / preview 徽标、模板 MD5、CDN tag、CHANGELOG / README 时间线；`--self-test` 18 项反向验证 |
| `npm run test:labels` | `test-labels.js` | 可配置 ARIA / 内置文案守护（Node 单测：默认中文逐字锁定、无硬编码残留、优先级规则、文档同步；随 `npm test` 一起执行） |
| `npm run lint` | `.eslintrc.cjs` | 独立代码质量检查（v3.5.1 引入；**v3.5.2 起接入 `verify:all` 第 0 步与 CI**）：`max-len` 120 只约束 `nvui-api.js` / `scripts` / `st-extension-template/index.js`，`no-var` / `no-console` 关闭；忽略 `test/archive/`、`test/probe/` 与模板镜像 |
| `npm run test:perf` | `perf.spec.js` | 性能基线 + 体积预算（7 项：gzip 预算 / 生命周期 / 玻璃同步 / 宿主模态变更流 / 多面板 / 零错误）；`verify:all` 浏览器段第 11 步 |
| `npm run test:switchglass` | `v330-switch-glass.spec.js` | 玻璃容器内关闭态开关（v3.3.0，6 项浏览器断言：深色弹窗 / 面板与页面基础值 / popover 四容器 / 浅色 / `.nvui-solid` 回退 / 零错误） |
| `npm run test:swipeclose` | `v340-swipe-close.spec.js` | 手机底部抽屉下滑关闭（v3.4.0 引入 / v3.5.0 修复 / v3.5.2 增 S18，18 项浏览器断言：默认关闭不触发 / opt-in 把手 button 与 Enter·Space·click 等价 / 56×24 命中区 / `swipeCloseLabel` 与 labels 覆盖 / 96px 距离 / 页内合成触摸速度 flick / 回弹 / 横向与向上不触发 / 滚动冲突（0 次 preventDefault + scrollTop 下降）/ 内容区顶部可关 / 交互元素不触发 / 桌面与 601px 不参与 / Esc 单层调度 / 滑掉后立即重开 reset / 回弹后 250ms 点击把手 / `touchcancel` / 第二指落下 / **S18 回弹窗口触摸交互元素不打断 snap** / 零错误；CDP 真实触摸事件） |
| `npm run test:robust` | `v352-robustness.spec.js` | v3.5.2 健壮性回归（9 项浏览器断言：toast type 白名单 / `closing` 注入不再卡 dismiss / 非法与 Symbol type 回退中性 / Symbol message / Symbol 全通道降级 / 挂载失败返回 null 无残骸 / `clearLayoutState` 空值不触碰存储 / progress scaleX 载体 / 运行期追加触发渐隐重算 / 零错误） |
| `npm run test:checkupdate` | `v360-check-update.spec.js` | v3.6.0 在线更新检查（8 项浏览器断言：有新版联动胶囊与 onUpdate / 同版本与旧版本不提示 / 坏 JSON 与缺 version / 伪协议 bad-url 零请求 / stop 短路 / interval 轮询与 lastResult / v 前缀比对 / 零错误） |
| `npm run test:hardening` | `v361-check-update-hardening.spec.js` | v3.6.1 checkUpdate 加固（10 项浏览器断言：stop 连同在途请求收场零回调 / single-flight 并发单请求 / 无 AbortController 超时兜底 / ftp·file·`//host` 白名单零请求且 http 放行 / manifest.url 非 http(s) 剥离 / 销毁面板零胶囊 / warnOnce 按 URL / Symbol ariaLabel 回退 / bottomNav 空键兜底 / 零错误） |
| `npm run visual:self` | `visual.spec.js --self-test` | 视觉基线比对纯函数反向自检（7 项：一致 0 问题 / 面板色 +20 与遮罩色 -15 必红 / 宽 +6px 与顶偏移 +4px 必红 / glass 容差边界 / 缺场景与无基线必红；纯 Node，不启动 Chrome） |

## 2. 浏览器 spec（需 Chrome + `playwright-core`，无需 ST 宿主）

**前置**：`npm i`（`playwright-core` 是 devDependency）+ 本机 Chrome（`CHROME_PATH` / `ST_CHROME` 可覆盖）。
解析顺序与缺包时的修复命令统一在 [`scripts/resolve-browser.js`](../scripts/resolve-browser.js)，缺环境时退出码 2。

| 入口 | 脚本 |
| :--- | :--- |
| `npm run test:browser` | `test-issues-9-10-forms.js` → `test-issue-11-accordion.js` → `issue-12-optgroup-dark-theme.spec.js` → `issue-13-14-focus-escape.spec.js` → `issue-16-persist-size.js`（12）→ `issue-21-ux.spec.js`（11）→ `v290-layout-state.spec.js`（11）→ `v290-width-only.spec.js`（9）→ `v290-diagnostics.spec.js`（8）→ `v290-theme-auto.spec.js`（10）→ `v290-resize.spec.js`（12）→ `v290-inputrow.spec.js`（9）→ `v300-size-vars.spec.js`（8）→ `v310-audit.spec.js`（GH-#23–GH-#29，7 项）→ `layout-standard.spec.js` → `v313-clamp-persist.spec.js`（3，缩窗不改写存档）→ `v313-theme-glass.spec.js`（7，force / 浅色 / 移动端层叠）→ `v314-hotpath.spec.js`（4，延迟 dialog 发现 / 玻璃缓存）→ `v320-labels.spec.js`（6，默认文案 / 自定义 labels / config 全局 / showToast / 非法值）→ `v330-switch-glass.spec.js`（6，玻璃内关闭态开关轨道 / 面板与页面不增强 / popover 四容器 / 浅色 / solid 回退）→ `v340-swipe-close.spec.js`（18，手机抽屉下滑关闭：默认关闭 / 键盘等价与命中区 / 距离与速度阈值 / 回弹 / 轴锁 / 滚动冲突 / 重开 reset / 回弹后点击 / touchcancel / 多指取消 / labels 覆盖 / 桌面与 601px 不参与 / Esc 单层调度 / S18 回弹窗口触摸交互不打断 snap）→ `v352-robustness.spec.js`（9，toast type 白名单 / Symbol 降级 / 挂载失败回收 / 存储键守卫 / progress scaleX / 追加渐隐重算）→ `v360-check-update.spec.js`（8，`NVUI.checkUpdate`：胶囊联动 / 同旧版本不提示 / 坏 JSON 与缺 version / 伪协议零请求 / stop 短路 / interval 轮询 / v 前缀比对）→ `v361-check-update-hardening.spec.js`（10，v3.6.1 加固：stop 收场 / single-flight / 超时兜底 / 协议白名单 / url 剥离 / 销毁零胶囊 / warnOnce 按 URL / Symbol ariaLabel / bottomNav 兜底） |
| `npm run test:issue16` / `test:issue21` / `test:layout` / `test:widthonly` / `test:diagnostics` / `test:theme` / `test:resize` / `test:inputrow` / `test:sizevars` / `test:hotpath` | 单跑某一条回归（改持久化 / 进度条 / 滚动行为 / 布局导入导出 / 尺寸三态 / 诊断快照 / 主题跟随系统 / 调尺寸手柄 / 输入行 / 尺寸载体与状态迁移时） |
| `npm run test:visual` | `visual.spec.js`（6 场景 dark / light / solid / glass × 桌面 / 移动，9 项断言：可见与无溢出 / bbox 720×88vh 居中 / 移动抽屉贴底 / 主题亮度差 / solid ≈ `--nvui-bg` 与 blur 判定 / 非空白 / 重复截图抖动 ≤ 2 / 基线容差 / 零错误）。**独立运行，不进 `test:browser`**；`--update`（`npm run visual:update`）重写 `test/visual-baseline.json` 并归档截图到 `st-lab-out/visual/`（已 gitignore） |
| `npm run test:stress` | `stress-m1-persistence.js`（19，持久化/损坏数据/竞态）→ `stress-m2-header.js`（15，头部控制流） |
| `npm run test:e2e` | `test-e2e-v250.js`（58，v2.5.0 全路径；宿主不可达时 6 条宿主用例显式 SKIP；`--require-host` 让 SKIP 以退出码 1 失败，供真实宿主验证） |
| `npm run test:glass` | `st-glass-transparency.js` |

## 3. 宿主实机（需真实 SillyTavern + Chrome）

**前置**：宿主在 `http://127.0.0.1:8000`（可 `NVUI_HOST_URL` 覆盖）、Chrome 可执行（`CHROME_PATH`）、
`playwright-core` 可解析（`npm i` 后的本地 devDependency，或 `NODE_PATH`）。三者统一由
`scripts/resolve-browser.js` 解析，缺条件时退出码 2 并打印修复命令。

| 入口 | 脚本 | 断言数 |
| :--- | :--- | :--- |
| `npm run test:host` | `host/smoke-panel.js` + `host/smoke-deep.js` | 35 + 19 |
| `npm run test:host:panel` | `host/smoke-panel.js` | 35 |
| `npm run test:host:deep` | `host/smoke-deep.js` | 19 |

宿主脚本共用 `host/host-ready.js`：先点掉 ST 1.20+ 空 dataRoot 首次启动弹出的欢迎等 `<dialog class="popup">` 再注入 kit（只点弹窗按钮，不写宿主设置）；`smoke-panel` 的玻璃断言按 `body.no-blur` 分支（Fast UI → 近不透明回退，否则玻璃），无控制台错误只统计注入 kit 之后，`destroy` 面板计数按注入前基线比对（容忍第三方扩展的隐藏 `.nvui-panel`）；`smoke-deep` 失败退出码 1。

产物（截图 / result.json）默认写 `st-lab-out/host/`，已被 `.gitignore` 排除。
基线结果与覆盖范围见 `TEST_INFRA.md` §3.2。

## 4. 历史实机脚本与一次性探针 → `probe/`

**2026-11-16 起根目录只保留可回归脚本**（上表 1–3 类），其余 30 个历史实机脚本与一次性探针统一收进
[`probe/`](probe/README.md)：依赖宿主 lab 扩展的（`st-live-check.js` 等 8 个）、根因/性能探针
（`st-layer-probe.js`、`st-perf-*.js` 等）、2026-10 审查批次（`st-review-*.js`）都在那里。

它们**不进任何门禁**，清单、用途与 lab 依赖见 [`probe/README.md`](probe/README.md)。新增回归请写到
`test/*.spec.js` / `test/stress-*.js` / `test/host/`，不要往根目录堆一次性探针。

## 5. 一次性探针（归档）

`archive/2026-10/` 存放已退役的一次性探针（7 个），仅作历史证据，不纳入任何门禁。
判据与依赖改动见该目录的 `README.md`。
