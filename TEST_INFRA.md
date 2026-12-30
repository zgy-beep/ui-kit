# Test Infrastructure Specification: SillyTavern UI Kit v2.7.0

## 1. Test Philosophy

The testing infrastructure for SillyTavern UI Kit v2.7.0 adheres to the following principles:

1. **Opaque-Box Verification**: Tests interact strictly with public API surfaces (`NVUI.createPanel`, `NVUI.setTheme`, `NVUI.clearLayoutState`, `panel.open`, `panel.close`, `panel.destroy`, `panel.showUpdate`, `panel.clearLayoutState`), observable DOM elements (`.nvui-panel`, `.nvui-theme-toggle`, `.nvui-update-pill`), storage artifacts (`localStorage` keys `nvui_state_${id}`), and HTTP/browser runtime events. Internal implementation details are never asserted directly unless mandated by static security and structural contracts.
2. **Requirement-Driven Derivation**: Every test case directly derives from `ORIGINAL_REQUEST.md`, `PROJECT.md`, and `ISSUES.md` (#5 and #6).
3. **Zero-Dependency Runtime Respect**: The UI Kit runtime has zero external npm dependencies. The test runner uses native Node.js APIs and standalone browser automation via `playwright-core` with Google Chrome.
4. **Authoritative Expected Output**: Expected outputs are derived from the specifications in `ORIGINAL_REQUEST.md` and the mathematical clamping models documented in `survey_spec_miner/handoff.md`.
5. **Real-Host End-to-End Validation**: In addition to synthetic DOM and browser context verification, tests execute against a live SillyTavern host at `http://127.0.0.1:8000`, validating real-world plugin execution with a strict zero-pageerror requirement.

---

## 2. Test Execution Architecture & Toolchain

### 2.1 Execution Command
```bash
# Offline static contract guard (no browser, no host)
npm test
# 其中 test-ui-kit.js 末尾会加载 test-layout-standard.js，守护控件 32/28 两档、
# 间距 token 化、compact 密度边界与 footer.size 受控取值。

# Full E2E: 58 declared cases; needs local Chrome and a reachable host
node test/test-e2e-v250.js

# No-host run: the 6 live-host cases are reported as SKIP, 52 cases execute
node test/test-e2e-v250.js --no-host

# Reporting / skip-accounting / version-assertion regression (pure Node)
node test/test-e2e-reporting.js

# All local issue browser regressions (#9–#14)
npm run test:browser
```
Options supported:
- `--tier=1|2|3|4`: Run only the specified test tier.
- `--filter=<regex>`: Filter tests by pattern in test name.
- `--no-host`: Skip live SillyTavern host tests (running purely in local browser contexts). The skipped cases are still recorded explicitly as `SKIP` with a reason.
- `--require-host`: Keep explicit `SKIP` records but exit 1 when any live-host case is skipped — use it when the run must prove a real host (e.g. ST 1.20.2). Default exit code remains 0 for SKIP-only runs.
- `--verbose`: Echo detailed console logs and diagnostic payloads.

When the host does not answer within 3s, a normal run also records the 6 host cases as `SKIP` (reason includes the connection error) instead of silently dropping them. A `--no-host` run selects 58 declared cases: 52 execute and 6 are skipped; `--tier` / `--filter` may reduce the selected subset and are reported as `Not selected`.

### 2.2 Automation Toolchain
- **Runtime**: Node.js v24+
- **Browser Automation**: `playwright-core` (located at `C:\Users\Administrator\.workbuddy\binaries\node\workspace\node_modules\playwright-core` or standard `NODE_PATH`)
- **Browser Engine**: Google Chrome (`C:\Program Files\Google\Chrome\Application\chrome.exe`), launched with `--no-sandbox --disable-dev-shm-usage`
- **Network Isolation**: Proxy environment variables (`http_proxy`, `https_proxy`, `all_proxy`) stripped; `NO_PROXY=*` enforced to prevent loopback proxy issues.
- **Diagnostics**: Real-time tracking of `pageerror`, `console.error`, uncaught exceptions, and assertion tables with formatted summary reporting.

### 2.3 Issue-specific Browser Regressions (local)

```bash
node test/test-issues-9-10-forms.js
node test/test-issue-11-accordion.js
node test/issue-12-optgroup-dark-theme.spec.js
node test/issue-13-14-focus-escape.spec.js
```

- These scripts run against local pages (static DOM / ephemeral HTTP server); no active SillyTavern service is required.
- `test-issues-9-10-forms.js` (#9 / #10) reads `tokens.css` / `components.css` directly. Optional env: `CHROME_PATH` (Chrome/Edge executable), `PLAYWRIGHT_MODULE_PATH` (`playwright-core` directory).
- `test-issue-11-accordion.js` (#11) starts its own ephemeral server. Optional env: `ST_CHROME` (Chrome executable); `playwright-core` resolves via `NODE_PATH` or the built-in fallback.
- `issue-12-optgroup-dark-theme.spec.js` (#12) checks both asset copies, theme variants, Kit carrier bounds and computed `optgroup` colors; the native popup's pixels still require manual Windows Chrome inspection.
- `issue-13-14-focus-escape.spec.js` (#13 / #14) sends real Tab, Shift+Tab and Escape keys against both asset copies, including a host modal that prevents its own `cancel`.
- Live-host runs (`test/host/smoke-*.js` and the 6 host cases in `test-e2e-v250.js`) call `test/host/host-ready.js` → `dismissHostDialogs(page)` after page load and before injecting kit: SillyTavern 1.20+ on an empty dataRoot opens a first-run `<dialog class="popup">` (top layer) that would otherwise cover the panel and block focus / keyboard. It only clicks the dialog's own confirm / close button and never writes host settings. `smoke-panel` branches its glass assertion on `body.no-blur` (Fast UI default → `.nvui-glass-fallback` + near-opaque 0.97; otherwise `backdrop-filter` active), clears console logs before injection (so host-load noise such as `about:srcdoc` unload warnings is excluded), and compares the post-destroy `.nvui-panel` count against the pre-injection baseline (third-party extensions may ship hidden panels). `smoke-deep` exits 1 on any failure.

---

### 2.4 Four-state Visual Regression Smoke (v3.3.1)

`test/visual.spec.js` 提供「主题 × 玻璃表面 × 桌面 / 移动」的像素级冒烟基线，用于捕获主题色、层叠（玻璃透出 / 实心回退 / force 玻璃）与面板尺寸的回归。零第三方依赖（仅复用 `scripts/resolve-browser.js` 解析本机 Chrome 与 `playwright-core`），无需 SillyTavern 宿主。

```bash
npm run test:visual      # 对比入库基线 test/visual-baseline.json
npm run visual:update    # 重写基线并归档截图到 st-lab-out/visual/
npm run visual:self      # 纯 Node 反向自检（不启动 Chrome）
```

- **场景（6）**：`desktop-dark` / `desktop-light` / `desktop-solid` / `desktop-glass` / `mobile-dark` / `mobile-light`。桌面视口 1280×860、移动 500×860；`desktop-glass` 给宿主 `body.no-blur`（模拟 ST Fast UI `backdrop-filter: unset !important`）并传 `glass: 'force'`。
- **确定性**：固定 CSS 色块渐变背景（不依赖字体 / 图片）、`prefers-reduced-motion: reduce` 模拟关闭动效、`deviceScaleFactor: 1`；每个场景截两张 PNG 并比较两次采样，抖动 > 2 即红（flake 门禁）。
- **采样方式**：浏览器内 `createImageBitmap` + canvas 解码，取「面板内部空白区」与「遮罩外左上角宿主区」两块平均 RGB，再加全图抽样颜色数（非空白判定）；`test/visual-baseline.json`（schema 1）只存均色与面板 bbox，不存整图。
- **9 项断言**：V1 可见 / 截图尺寸 = viewport / 无横向溢出；V2 桌面 4 态 bbox 一致 720 × 88vh 且水平居中；V3 移动抽屉 100% 宽、92dvh 贴底、tabs 隐藏 / bottomNav 显示；V4 浅色面板 / 遮罩采样明显亮于深色；V5 solid ≈ `--nvui-bg` 且无 blur、dark 含 blur、glass 在宿主 no-blur 下仍为 blur 且 `data-nvui-glass` 正确；V6 截图非空白（distinct 颜色足够）；V7 两次截图抖动 ≤ 2；V8 与基线在容差内；V9 零 pageerror / console error。
- **容差**：采样均色每通道 8（`desktop-glass` 因 backdrop blur 为 12）；bbox 1.2px；重复截图 2。调整容差后**必须**跑 `npm run visual:self`（7 项反向自检：一致 0 问题、面板色 +20 / 遮罩色 -15 / 宽 +6px / 顶偏移 +4px 必红、glass 容差边界、缺场景与无基线必红）。
- **基线维护**：有意改变视觉后运行 `npm run visual:update` 重写基线并目检 `st-lab-out/visual/*.png`（`VISUAL_OUT` 可覆盖输出目录）；`test/visual-baseline.json` 入库，`st-lab-out/` 已 gitignore。缺少基线时 `test:visual` 失败并提示 `--update`。
- **门禁边界**：`test:visual` 独立运行，不塞进 `test:browser`（避免默认门禁时长膨胀），也不在 `verify:all` 中强制执行。

---

### 2.5 Mobile Sheet Swipe-Close (v3.4.0；v3.5.0 扩至 17 项)

`test/v340-swipe-close.spec.js` 覆盖 `createPanel({ swipeToClose: true })` 的手机底部抽屉手势关闭与键盘等价，并验证默认 `false` 时行为零变化。零第三方依赖（复用 `scripts/resolve-browser.js`），通过 CDP `Input.dispatchTouchEvent` 派发真实触摸事件（500×860、`hasTouch: true`；桌面场景 1280×860 与 601px 边界）；快速轻扫（S4）与多指（S16）用页内同步合成 `Touch` / `TouchEvent`，避免真实时钟抖动。

```bash
npm run test:swipeclose   # 17 项断言（已接入 test:browser 链末尾）
```

- **S1 / S9 默认与作用域**：默认把手仍是 `div[aria-hidden="true"]`、面板不带 `.is-swipe-close`、触摸不关闭且 `NVUI.defaults.createPanel.swipeToClose === false`；桌面 1280px 与 601px 边界下 opt-in 也不触发（仅 ≤600px 抽屉）。
- **S2 / S11 / S17 键盘等价与可访问名称**：opt-in 把手为 `button`（`aria-label` 取 `swipeCloseLabel` 默认 `下滑关闭面板`，与关闭按钮 `关闭面板` 区分、可聚焦），`::after` 命中区经 `elementFromPoint` 验证 56×24（上 / 下 / 左 / 右 / 中心均可命中），Enter / Space / click 均等价关闭；Esc 仍走全局单层调度，只关最上层的手势面板；labels 覆盖时把手与关闭按钮各自取值。
- **S3 / S4 关闭阈值**：手柄缓慢下滑 140px（≥ 96px）关闭，拖动中 `.is-swiping`、`--nvui-swipe-y` > 0 且 `touchmove` 触发 `preventDefault`；标题栏页内合成触摸轻扫 88px（< 96px、≥ 32px 且 ≥ 0.45px/ms）走速度判据关闭，不依赖 wall clock 耗时。
- **S5 / S6 回弹与轴锁**：44px 慢速下滑松手进入 `.is-swiping-snap`（`--nvui-swipe-y: 0px`）并保持打开，约 360ms 后清理；横向为主 / 向上滑动立即放弃，不进入拖动态。
- **S7 / S8 / S10 滚动冲突与交互元素**：内容区 `scrollTop = 60` 时下滑不拦截（0 次 `preventDefault`、无 `.is-swiping`，原生滚动把 `scrollTop` 滚回 0）；`scrollTop = 0` 时可关闭；起手落在按钮上不触发。
- **S13 / S14 / S15 / S16 边界**：滑掉后 360ms 内立即 `open()` 由 `reset()` 清残留样式且面板 `transform: none`；回弹后 250ms 点击把手正常关闭（120ms 抑制窗已过）；CDP `touchCancel` 回弹、保持打开、360ms 后清理；拖动中第二指落下取消手势回弹、不关闭、不留样式。
- **S12**：全程 0 pageerror / 0 console error。
- **静态契约**：`test/test-ui-kit.js` 另断言 `swipeToClose` 默认 `false`、按钮把手仅 opt-in 渲染（`labels.swipeCloseLabel`）、`.is-swiping` / `.is-swiping-snap` / 窄屏 `touch-action: pinch-zoom` 作用域、`::after` 命中区、阈值常量（96 / 32 / 0.45 / 6 / 120ms）与重开 `reset()` 接线；`--nvui-swipe-y` 已登记为 JS 运行时几何变量（不进 `tokens.css` / `tokens.json`）；`test/test-labels.js` 锁定 `DEFAULT_LABELS` 19 项。

---

## 3. Feature Inventory Coverage Matrix

| Feature ID | Feature Name | Requirement Ref | Target Milestone | Tier 1 Tests | Tier 2 Tests | Tier 3 Tests | Tier 4 Scenarios |
|---|---|---|---|---|---|---|---|
| F-01 | `createPanel` persist option (`true` / object) | R1 / Issue #5 | M1 | T1-R1-01 ~ 03 | T2-BC-01 | T3-CB-01 | T4-SC-01, 02 |
| F-02 | `StorageAdapter` pluggable interface | R1 / Issue #5 | M1 | T1-R1-04 ~ 06 | T2-BC-02 | T3-CB-02 | T4-SC-01 |
| F-03 | 250ms debounced write engine | R1 / Issue #5 | M1 | T1-R1-07 ~ 09 | T2-BC-03 | T3-CB-04 | T4-SC-04 |
| F-04 | Viewport Clamping (4K to mobile) | R1 / Issue #5 | M1 | T1-R1-10 ~ 12 | T2-BC-04, 05 | T3-CB-04 | T4-SC-03 |
| F-05 | `clearLayoutState` APIs | R1 / Issue #5 | M1 | T1-R1-13 ~ 15 | T2-BC-06 | T3-CB-05 | T4-SC-01, 04 |
| F-06 | Standardized Header action ordering | R2 / Issue #6 | M2 | T1-R2-01 ~ 03 | T2-BC-07 | T3-CB-01 | T4-SC-01, 02 |
| F-07 | Preset `themeToggle` button & icon transition | R2 / Issue #6 | M2 | T1-R2-04 ~ 07 | T2-BC-08 | T3-CB-01 | T4-SC-01, 02 |
| F-08 | `onThemeChange` callback & `setTheme` sync | R2 / Issue #6 | M2 | T1-R2-08 ~ 10 | T2-BC-09 | T3-CB-01 | T4-SC-01 |
| F-09 | Version update pill & `panel.showUpdate` | R2 / Issue #6 | M2 | T1-R2-11 ~ 14 | T2-BC-10, 11 | T3-CB-02 | T4-SC-01 |
| F-10 | Update pill A11y & Flat Glass no-outline | R2 / Issue #6 | M2 | T1-R2-15 ~ 18 | T2-BC-12 | T3-CB-02 | T4-SC-01 |
| F-11 | SillyTavern ESM calling paradigm | R3 | M3 | T1-R3-01 ~ 03 | T2-BC-13 | T3-CB-02 | T4-SC-01 |
| F-12 | Tavern Helper single-file IIFE paradigm | R3 | M3 | T1-R3-04 ~ 06 | T2-BC-14 | T3-CB-01 | T4-SC-02 |
| F-13 | Safe migration & FAQ compliance | R3 | M3 | T1-R3-07 ~ 09 | T2-BC-15 | T3-CB-05 | T4-SC-01, 02 |
| F-14 | 6-place version alignment to the current `package.json` version | R3 | M3 | T1-R3-10 ~ 13 | T2-BC-16 | N/A | T4-SC-05 |
| F-15 | Live SillyTavern Host & Zero Pageerror | R4 | M4 | T1-R4-01 ~ 05 | T2-BC-17 | T3-CB-06 | T4-SC-05 |
| F-16 | Host form-control isolation (`dialog.nvui-tl` / `.nvui-panel`, 7 bounded `!important`) | Issue #9 | v2.6.0 | local `test/test-issues-9-10-forms.js` | — | — | browser context matrix (carrier × theme) |
| F-17 | Independent `.nvui-checkbox` (16px, `:checked` / `:indeterminate`, host `::before` suppression) | Issue #10 | v2.6.0 | local `test/test-issues-9-10-forms.js` | — | — | browser context matrix |
| F-18 | Injected accordion adoption (`trackAccordion` / `adoptAccordions`, raw keys, idempotent re-render) | Issue #11 | v2.6.0 | local `test/test-issue-11-accordion.js` | — | — | re-render / close-rebuild / CJK keys / destroy |

### 3.1 Implicit coupling map (G-02, 2026-11-13)

Knowledge-graph finding: three lifecycle paths out of `createPanel()` are `INFERRED`
`indirect_call` edges, not explicit `calls` edges. Per §1 (Opaque-Box Verification),
tests must not assert internal symbols directly; each path is covered by an observable
behaviour instead. **Any change to `createPanel()`（G-01 两步拆分后为
`nvui-api.js` L2662–L3192、531 行）MUST run all scripts listed below** — this is the
missing "change → which regression" mapping that made the coupling a blind spot.
accordion 与持久化已抽到模块级 `createAccordionRegistry()` / `createPersistence()`，
改这两个 factory 时按同样清单执行（持久化另加 `test/stress-m1-persistence.js`）。

**必跑入口**：`npm run test:host`（`test/host/smoke-panel.js` 35 条 + `test/host/smoke-deep.js` 19 条）
与 `npm run test:browser`（4 个 spec）；另有三条**可直接跑、无需 lab 扩展**的历史回归，
改动持久化 / 头部控制流时必须加跑：`npm run test:stress`（`stress-m1-persistence` 19 条 +
`stress-m2-header` 15 条，含异步存储、损坏数据、初始化竞态）、`npm run test:e2e`（58 条）。
下表 `test/probe/st-*.js` 保留为历史实机脚本（2026-11-16 起统一收进 `test/probe/`），但它们依赖
宿主侧 `window.__NVUI_LAB__`（lab 扩展），ST 1.19.0 默认不带，**不能作为唯一门禁**。

| Graph path (INFERRED) | Community bridge | Observable behaviour | Existing assertion |
| :--- | :--- | :--- | :--- |
| `createPanel() → isTrapFocusable()` | C7 → C32 | Tab / Shift+Tab stay inside the panel; focus returns to the opener on close | `test/probe/st-live-check.js` ("focus trap 生效", "焦点归还正确"); `test/issue-13-14-focus-escape.spec.js` |
| `createPanel() → destroy()` | C7 → C21 | dialog count drops after destroy; `keydown` listeners do not accumulate across panels | `test/probe/st-live-check.js` ("destroy() 清理 DOM", "Esc 单例 + 无监听器泄漏"); `test/probe/st-destroy-close-check.js` (11 cases) |
| `createPanel() → openPanel()` | C7 → C27 | Esc closes and restores focus; overlay exit animation is not truncated by a child `animationend` | `test/probe/st-live-check.js` ("冒泡截断已修复", "焦点归还正确") |

> No new test code was added: all three observable behaviours were already asserted.
> The gap was documentation-only. Two further INFERRED bridges (`warn() → logAt()`,
> `createPanel() → debug()`) are logging paths and carry no lifecycle risk.
> Community ids bind to the de-noised `graphify-out/graph.json` built 2026-11-13 16:31
> (900 nodes / 1366 edges / 57 communities); rebuilding the graph reassigns ids.
> Source: `graphify-out/.graphify_analysis.json` → `surprises`.

### 3.2 实机基线快照（G-01 重构前，2026-11-16）

`createPanel()` 内部重组（P1-1）前冻结的**可观察行为基线**。任何改动后重跑 `npm run test:host`，
逐条比对；数字下降即视为回归，必须定位到具体断言而不是调整期望值。

| 套件 | 位置 | 结果 | 覆盖 |
| :--- | :--- | :--- | :--- |
| 主套 35 条 | `test/host/smoke-panel.js` | **35 / 35** | 面板骨架、z-index 命中栈、玻璃探测、tab / 折叠 / 持久化、焦点与 Esc、吐司、宿主模态让位、destroy 清理、浅色、移动端 390×844、360×640、减弱动效、底部导航触控尺寸 |
| 深水区 19 条 | `test/host/smoke-deep.js` | **19 / 19** | 长内容滚动 + sticky footer、footer 按钮回调、双面板堆叠与 Esc 只关顶层、4 条吐司堆叠不重叠、Fast UI 回退与恢复、360 宽无横向滚动、长标题不溢出 |

环境：SillyTavern 1.19.0（`06bde939f`）+ Chrome，宿主 `127.0.0.1:8000` 返回 200；
注入仓库当前 `nvui-api.js`。**已入库**，入口 `npm run test:host`（2026-11-16，G-08）。
截图与 JSON 产物默认写 `st-lab-out/host/`（gitignore），可用 `NVUI_HOST_OUT` 覆盖。

**重构后复验（2026-11-16，G-01 第一步）**：`createPanel()` 内 accordion 子系统抽成
`createAccordionRegistry(ctx)` 后重跑同一套，结果 **35/35 + 19/19**，与基线逐条一致；
同时浏览器 4 spec（455 + 18 + 217 + 15）全绿。基线因此可作为后续拆持久化 / 焦点 / 玻璃的对照。

**ST 1.20.2 实机复验（2026-12-30，v3.3.2）**：将上游 tag `1.20.2` 用 `git archive` 解到 gitignored 的
`st-lab-out/st-1.20.2`，独立 `dataRoot` 启动（`node server.js --port 8012`，全新默认配置
`fast_ui_mode: true` → `body.no-blur`；首次启动会弹「欢迎来到 SillyTavern!」模态，由
`host/host-ready.js` 点掉）。结果：

| 套件 | Fast UI 默认（no-blur） | Fast UI 关闭（玻璃） |
| :--- | :--- | :--- |
| `test/host/smoke-panel.js` | **35 / 35** | **35 / 35** |
| `test/host/smoke-deep.js` | **19 / 19** | —（同一服务，Fast UI 小节自行切换 no-blur） |
| `test/test-e2e-v250.js --require-host` | **58 / 58，Skipped 0**（含 T1-R4-01..05、T4-SC-05） | — |

- Fast UI 默认分支验证的是 kit 的宿主适配：`detectGlassSupport() === false`、根节点 `.nvui-glass-fallback`、面板 `blur none` 且 alpha 0.97 近不透明回退；关闭 Fast UI 后验证 `backdrop-filter: blur(48px) saturate(1.9) brightness(1.12)` 玻璃生效。
- `--require-host` 反向验证：宿主不可达时 `--require-host` 退出码 1（`--tier=1` 报 5 条宿主用例被跳过），默认模式仍为 0 并显式列出 SKIP。
- ST 1.19.0（本机已装扩展环境）复跑：主套 35/35、深水区 19/19、e2e 58/58；该宿主装了第三方扩展，页面预置一个隐藏 `.nvui-panel`（`novel-stream`）并有一条 `about:srcdoc` unload 告警，测试按注入前基线与注入后日志容忍。
- 未发现 ST 1.20.2 的宿主 DOM / 浮层兼容差异，兼容矩阵宿主最低仍为 1.12.0。

前置条件：真实宿主在跑、Chrome 存在、`playwright-core` 可解析。缺任一条件时脚本以
退出码 2 结束并打印修复命令，不会被误当成断言失败（Roadmap A2 的验收口径之一）。

---

## 4. 4-Tier Test Methodology & Specification Details

### 4.1 Tier 1: Feature Coverage (>=5 test cases per feature area)

#### R1: Layout State Persistence Engine
- **T1-R1-01**: `createPanel({ persist: true })` creates a panel with persistent lifecycle attached; state defaults are loaded when no stored state exists.
- **T1-R1-02**: Panel size adjustments are saved into `window.localStorage` under key `nvui_state_${id}`.
- **T1-R1-03**: Reopening panel or creating a new panel with same ID correctly restores saved width and height from localStorage.
- **T1-R1-04**: Active tab switching is recorded to persistent storage; re-opening the panel restores the active tab.
- **T1-R1-05**: Accordion open/collapse states are tracked per item key; state persists and restores on next open.
- **T1-R1-06**: `persist: { size: false, tab: true }` ignores size changes but persists tab selection.
- **T1-R1-07**: Custom `StorageAdapter` with `get(key)` and `set(key, val)` receives reads and debounced writes.
- **T1-R1-08**: 250ms debounced write consolidates multiple rapid state changes into a single storage write.
- **T1-R1-09**: Closing or destroying the panel flushes any pending debounced writes immediately.
- **T1-R1-10**: `NVUI.clearLayoutState(id)` removes the stored layout state from default localStorage.
- **T1-R1-11**: `NVUI.clearLayoutState(id, customStorage)` removes state using the custom storage adapter.
- **T1-R1-12**: `panel.clearLayoutState()` clears storage and immediately resets the active panel's DOM styles to default dimensions.

#### R2: Standardized Panel Header
- **T1-R2-01**: Panel header actions order follows strictly: `[custom actions...] -> [themeToggle] -> [closeBtn]`.
- **T1-R2-02**: When no custom actions are specified, `themeToggle` sits immediately to the left of `closeBtn`.
- **T1-R2-03**: Action buttons in header use `.nvui-icon-btn` without borders or outlines.
- **T1-R2-04**: `themeToggle: true` renders a button with `.nvui-theme-toggle` in header actions.
- **T1-R2-05**: Clicking `.nvui-theme-toggle` toggles `.nvui-theme-light` on `document.body` via `NVUI.setTheme`.
- **T1-R2-06**: Theme toggle button alternates between Sun (`fa-sun`) and Moon (`fa-moon`) icons with smooth transition CSS.
- **T1-R2-07**: `themeToggle` has proper `aria-label` ("切换为浅色主题" / "切换为深色主题").
- **T1-R2-08**: `opts.onThemeChange` callback is called with the next theme ('light' or 'dark') upon clicking.
- **T1-R2-09**: `opts.themeToggle.onThemeChange` object syntax callback is correctly invoked.
- **T1-R2-10**: `createPanel({ update: { version: '2.5.0', label: '新版本' } })` renders static badge in `.nvui-panel-title`.
- **T1-R2-11**: `panel.showUpdate({ version: '2.5.1', label: 'v2.5.1 可用' })` dynamically injects `.nvui-update-pill` into `.nvui-panel-title`.
- **T1-R2-12**: Calling `panel.showUpdate(null)` smoothly removes the update pill.
- **T1-R2-13**: Update pill uses `role="button"` and `tabindex="0"`.
- **T1-R2-14**: Pressing Enter or Space on the focused update pill triggers `onClick` handler or navigates to `url`.
- **T1-R2-15**: Update pill conforms to Flat Glass design with zero border outlines (no 1px solid border).

#### R3: User Calling Paradigms & Version Integrity
- **T1-R3-01**: SillyTavern ESM calling paradigm: `extension_settings` mock storage adapter properly reads and writes.
- **T1-R3-02**: Tavern Helper IIFE calling paradigm: works zero-build with direct script inclusion and default `localStorage`.
- **T1-R3-03**: Safe migration: existing v2.4.0 panels created without `persist` or `themeToggle` behave identically without regression.
- **T1-R3-04**: 6-place version alignment: the expected version is read from `package.json`; `tokens.json`, `tokens.css`, `components.css`, `nvui-api.js` (source `VERSION`, header, and runtime `NVUI.version`), `README.md`, and `AI-GUIDE.md` must all declare that same version. A single drifting declaration fails the case with a per-file diagnostic.
- **T1-R3-05**: Template parity: `st-extension-template/ui-kit/` assets match repository root assets.

#### R4: Live SillyTavern Host & Zero Pageerrors
- **T1-R4-01**: SillyTavern host on `http://127.0.0.1:8000` is reachable and returns HTTP 200.
- **T1-R4-02**: UI Kit injected into live SillyTavern host executes without throwing.
- **T1-R4-03**: Panel can open, switch tabs, toggle accordion, and close inside live SillyTavern DOM.
- **T1-R4-04**: Theme toggle functions without altering SillyTavern core stylesheet invariants.
- **T1-R4-05**: Entire host test run finishes with 0 `pageerror` events and 0 uncaught exceptions.

---

### 4.2 Tier 2: Boundary & Corner Cases (>=5 test cases per dimension)

- **T2-BC-01: Empty & Invalid Persist Configuration**
  - Passing `persist: {}` defaults all sub-flags (`size`, `tab`, `accordion`) to `true` with default `localStorage`.
  - Passing invalid non-object values (`persist: 123` or `persist: "true"`) logs a warning and falls back gracefully without crashing.
- **T2-BC-02: Storage Write Exceptions (QuotaExceeded & Sandboxed Storage)**
  - When `localStorage.setItem` throws `QuotaExceededError` or `SecurityError`, the adapter catches the exception, emits a warning, falls back to in-memory session persistence, and does not interrupt UI interactions.
- **T2-BC-03: Viewport Clamping: 4K Desktop to Mobile Viewport**
  - Stored size of 1600x1200 saved in 4K resolution (3840x2160) loaded into a mobile viewport (390x844).
  - Width inline style is cleared, falling back to 100% drawer layout; height is clamped to <= 92vh. Close button remains fully visible and clickable.
- **T2-BC-04: Viewport Clamping: Multi-Monitor Off-Screen Recovery**
  - Stored coordinates `(x: 2500, y: 1500)` from a disconnected secondary monitor.
  - When loaded in a single 1440x900 viewport, coordinates clamp to safe bounds `(x <= vw - width - 16, y <= vh - height - 16)`.
- **T2-BC-05: Missing / Deleted Tab Key Recovery**
  - Stored `tab` points to an obsolete key `'deprecated_tab'` not present in the panel's current `tabs` configuration.
  - Panel self-heals by activating the first available valid tab and logging a warning.
- **T2-BC-06: Orphaned Accordion State Handling**
  - Stored state contains accordion keys that no longer exist in the DOM.
  - Panel applies states only to matching elements and silently ignores orphans.
- **T2-BC-07: XSS Attack Payload in Update Pill**
  - Calling `panel.showUpdate({ version: '<script>alert("XSS")</script>', label: '<img src=x onerror=alert(1)>' })`.
  - The badge uses `textContent` and `createTextNode`; HTML tags are rendered verbatim as text and script never executes.
- **T2-BC-08: Malicious Pseudo-Protocol in Update URL**
  - Calling `panel.showUpdate({ version: '2.5.0', url: 'javascript:alert(document.cookie)' })`.
  - The handler rejects or disables `javascript:` pseudo-protocols, preventing script injection on click.

---

### 4.3 Tier 3: Cross-Feature Combinations (Pairwise Coverage)

- **T3-CB-01: Simultaneous `persist: true` + `themeToggle: true`**
  - User opens panel, resizes it, clicks theme toggle.
  - Theme switches, panel layout state is saved; theme toggle button icon and state are preserved; neither interferes with the other.
- **T3-CB-02: Custom Storage Adapter + Dynamic `showUpdate` Pill**
  - Panel uses custom asynchronous `extension_settings` adapter.
  - Dynamic call to `panel.showUpdate(...)` displays the update pill without triggering redundant layout persistence writes.
- **T3-CB-03: Accordion State Persistence Across Tab Switches & Panel Reopen**
  - User expands Accordion A in Tab 1, switches to Tab 2, switches back to Tab 1. Accordion A remains expanded.
  - Panel is closed and reopened; Accordion A state remains accurately restored.
- **T3-CB-04: Active 250ms Debounce with Viewport Resize & Clamping**
  - Rapid resize events trigger debounce; before 250ms fires, the browser window is resized.
  - Clamping logic dynamically adjusts dimensions; the debounced flush writes the correctly clamped dimensions.
- **T3-CB-05: `clearLayoutState` Invocation on Open Panel**
  - User clears state while panel is actively open via `panel.clearLayoutState()`.
  - Storage is deleted, inline width/height reset to CSS defaults, active tab reset without DOM destruction or event listener breakage.
- **T3-CB-06: Multi-Panel Key Sandbox Isolation**
  - Two distinct panels (`id: 'plugin_a_panel'`, `id: 'plugin_b_panel'`) persist states simultaneously.
  - Keys `nvui_state_plugin_a_panel` and `nvui_state_plugin_b_panel` maintain separate records; clearing one does not affect the other.

---

### 4.4 Tier 4: Real-World Application Scenarios

- **T4-SC-01: Scenario 1 — SillyTavern Standard Extension Lifecycle**
  - Complete simulation of a SillyTavern ESM extension:
    1. Initializes with mock `extension_settings`.
    2. Builds a panel with `storage: stStorageAdapter`, `themeToggle: true`, and `onThemeChange`.
    3. Asynchronously queries mock GitHub release endpoint.
    4. Triggers `panel.showUpdate({ version: 'v2.5.1', url: '...' })`.
    5. User clicks update pill, triggering handler.
    6. Panel closes, settings are flushed via debounced writer.
- **T4-SC-02: Scenario 2 — Tavern Helper Single-File Script Zero-Build Paradigm**
  - Simulates a Tampermonkey / user-script scenario:
    1. Injects Kit into page dynamically.
    2. Calls `NVUI.createPanel({ persist: true, themeToggle: true })`.
    3. External floating trigger opens panel.
    4. Switch controls toggled; localStorage updated; theme toggled.
- **T4-SC-03: Scenario 3 — Multi-Window Cross-Monitor Resolution Shift**
  - Simulates moving a browser window from 4K/high-DPI display to mobile device:
    1. Large viewport (1920x1080) opens and resizes panel to 1200x800.
    2. Context changes viewport to 390x844 (iPhone 14 size).
    3. Panel opens; clamping algorithm ensures header and close button are inside viewable bounds.
- **T4-SC-04: Scenario 4 — Fast Repeated Panel Toggle & Debounce Stress**
  - Simulates a user rapidly opening, dragging, and closing panels in <100ms intervals:
    1. 10 rapid open/close cycles with simulated size mutations.
    2. Verify all pending debounce timers flush or terminate cleanly.
    3. No memory leaks, orphan DOM nodes, or unhandled promise rejections.
- **T4-SC-05: Scenario 5 — Full Host E2E Probe on Live SillyTavern**
  - Executes directly on `http://127.0.0.1:8000`:
    1. Connects to live SillyTavern instance.
    2. Injects the current UI Kit version.
    3. Opens panel alongside native ST elements (`#chat`, `#top-settings-holder`).
    4. Interacts with theme toggle and confirms zero console errors or `pageerror` events.

---

## 5. Test Output & Assertion Reporting Protocol

The test runner `node test/test-e2e-v250.js` outputs:
- Real-time formatted test logs:
  - `[PASS] [T<n>] <test_id>: <description>`
  - `[FAIL] [T<n>] <test_id>: <description> -> <diagnostic>`
  - `[SKIP] [T<n>] <test_id>: <description> -> <reason>`
- Aggregated summary:
  - Declared (58), Selected (after `--tier` / `--filter`)
  - Passed count
  - Failed count
  - Skipped count
  - Not selected count (only when a filter/tier is active)
  - Duration in ms
- A full reason list for every skipped case (e.g. `--no-host`, host unreachable with the connection error, 3000ms timeout).
- Exit Code: `0` when `Failed = 0` (skips do not fail the run); `1` when any case fails.

The expected version for `T1-R3-04` is read from `package.json`; the case then compares `tokens.json`, `tokens.css`, `components.css`, `nvui-api.js` (source `VERSION`, header, and runtime `NVUI.version`), `README.md`, and `AI-GUIDE.md`. `node test/test-e2e-reporting.js` locks this version logic, the declared-case count, and the host-skip accounting without launching a browser.
