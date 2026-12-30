/**
 * 四态视觉回归冒烟（dark / light / solid / glass）
 * ---------------------------------------------------------------------------
 * 目标：给「主题 × 玻璃表面 × 桌面/移动」四态一组可重复的像素级冒烟基线，
 * 捕获主题色、层叠（玻璃透出 / 实心回退 / force 玻璃）与面板尺寸的回归。
 *
 * 设计（零第三方依赖）：
 *   - 固定确定性宿主背景（纯 CSS 色块，不依赖字体/图片）＋ reducedMotion 模拟关闭动效；
 *   - 用 NVUI.createPanel 打开标准面板（720px / 88vh 桌面；500px 底部抽屉移动）；
 *   - 截取 viewport PNG，再在浏览器内用 createImageBitmap + canvas 解码取「平均 RGB 采样」：
 *       panel    面板内部空白区（避开文字/按钮）——主题色 + 玻璃/实心底色的合成结果
 *       overlay  面板外左上角宿主区——遮罩叠加后的结果
 *   - 同一场景重截一张比较两次采样，保证无随机抖动（flake 门禁）；
 *   - 数值基线入库：test/visual-baseline.json（只存采样均色与面板 bbox，非整图）；
 *     截图归档到 st-lab-out/visual/（已 gitignore，供人工目检）。
 *
 * 场景：
 *   V1  6 场景全部可见面板、截图尺寸 = viewport、无横向溢出
 *   V2  桌面 4 态面板尺寸一致（720 × 88vh、水平居中）
 *   V3  移动 2 态底部抽屉贴底、100% 宽、tabs 隐藏 / 底部导航显示
 *   V4  浅色主题面板 / 遮罩采样明显亮于深色（主题切换真正生效）
 *   V5  solid 采样 ≈ --nvui-bg 且 backdrop-filter = none；dark / glass 含 blur；
 *       glass 场景在宿主 no-blur（Fast UI 模拟）+ glass:'force' 下仍为 blur；data-nvui-glass 正确
 *   V6  截图内容非空白（抽样颜色足够多样）
 *   V7  重复截图抖动 <= 2（每通道）
 *   V8  与 test/visual-baseline.json 的采样/bbox 差在容差内（--update 生成基线）
 *   V9  全程 0 pageerror / 0 console error
 *
 * 运行：
 *   node test/visual.spec.js             # 对比基线（缺基线则失败并提示 --update）
 *   node test/visual.spec.js --update    # 重新生成 test/visual-baseline.json（同时归档截图）
 *   node test/visual.spec.js --self-test # 纯 Node 反向自检（改动基线比对容差后必跑）
 *   可选环境变量：VISUAL_OUT=<目录> 覆盖截图归档目录
 */

'use strict';

const fs = require('fs');
const path = require('path');
const http = require('http');

const KIT_ROOT = path.resolve(__dirname, '..');
const BASELINE_PATH = path.join(__dirname, 'visual-baseline.json');
const OUT_DIR = process.env.VISUAL_OUT || path.join(KIT_ROOT, 'st-lab-out', 'visual');
const ARGV = process.argv.slice(2);
const UPDATE = ARGV.includes('--update');
const SELF_TEST = ARGV.includes('--self-test');

const VIEWPORTS = {
    desktop: { width: 1280, height: 860 },
    mobile: { width: 500, height: 860 },
};

/* tol：采样均色的每通道允许漂移（glass 场景有 backdrop blur，给宽一点） */
const SCENARIOS = [
    { name: 'desktop-dark', viewport: 'desktop', theme: 'dark', glass: 'auto', hostNoBlur: false, tol: 8, expectGlassAttr: 'auto' },
    { name: 'desktop-light', viewport: 'desktop', theme: 'light', glass: 'auto', hostNoBlur: false, tol: 8, expectGlassAttr: 'auto' },
    { name: 'desktop-solid', viewport: 'desktop', theme: 'dark', glass: 'solid', hostNoBlur: false, tol: 8, expectGlassAttr: 'solid' },
    { name: 'desktop-glass', viewport: 'desktop', theme: 'dark', glass: 'force', hostNoBlur: true, tol: 12, expectGlassAttr: 'force' },
    { name: 'mobile-dark', viewport: 'mobile', theme: 'dark', glass: 'auto', hostNoBlur: false, tol: 8, expectGlassAttr: 'auto' },
    { name: 'mobile-light', viewport: 'mobile', theme: 'light', glass: 'auto', hostNoBlur: false, tol: 8, expectGlassAttr: 'auto' },
];

const STABLE_TOL = 2;
const BBOX_TOL = 1.2;
const NVUI_BG_DARK = [22, 26, 36];

function startEphemeralServer() {
    return new Promise((resolve) => {
        const server = http.createServer((req, res) => {
            const url = req.url.split('?')[0];
            if (url === '/favicon.ico') { res.writeHead(204); res.end(); return; }
            if (url === '/' || url === '/index.html') {
                res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
                res.end(`<!DOCTYPE html>
<html lang="zh-CN">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>NVUI visual smoke</title>
    <link rel="stylesheet" href="/tokens.css">
    <link rel="stylesheet" href="/components.css">
    <style>
        html, body { margin: 0; height: 100%; overflow: hidden; background: #0b1220; }
        #host-bg {
            position: fixed; inset: 0;
            background:
                linear-gradient(135deg, #102a43 0%, #102a43 25%, #e0a45c 25%, #e0a45c 45%,
                    #d64545 45%, #d64545 60%, #2f855a 60%, #2f855a 78%, #f2f4f7 78%, #f2f4f7 100%);
        }
        #host-stripes {
            position: fixed; left: 0; right: 0; top: 34%; height: 22%;
            background: repeating-linear-gradient(90deg, rgba(255,255,255,0.22) 0 18px, rgba(0,0,0,0.18) 18px 36px);
        }
        /* 模拟 SillyTavern Fast UI 的全局禁模糊（仅 glass 场景给 body 加 no-blur） */
        body.no-blur * { backdrop-filter: unset !important; -webkit-backdrop-filter: unset !important; }
    </style>
</head>
<body>
    <div id="host-bg" aria-hidden="true"></div>
    <div id="host-stripes" aria-hidden="true"></div>
    <script src="/nvui-api.js"></script>
</body>
</html>`);
                return;
            }
            const files = {
                '/tokens.css': ['tokens.css', 'text/css'],
                '/components.css': ['components.css', 'text/css'],
                '/nvui-api.js': ['nvui-api.js', 'application/javascript'],
            };
            const hit = files[url];
            if (!hit) { res.writeHead(404); res.end('Not Found'); return; }
            res.writeHead(200, { 'Content-Type': hit[1] + '; charset=utf-8' });
            res.end(fs.readFileSync(path.join(KIT_ROOT, hit[0])));
        });
        server.listen(0, '127.0.0.1', () => {
            resolve({
                server,
                url: 'http://127.0.0.1:' + server.address().port + '/',
                close: () => new Promise((r) => server.close(r)),
            });
        });
    });
}

function sampleRects(bbox) {
    /* 面板内：header + tabs 之下的 body 空白区（本夹具 body 无内容） */
    return {
        panel: { x: bbox.left + 24, y: bbox.top + 128, w: 40, h: 24 },
        overlay: { x: 24, y: 24, w: 32, h: 32 },
    };
}

const round1 = (n) => Math.round(n * 10) / 10;
const round2 = (n) => Math.round(n * 100) / 100;
const mean = (rgb) => (rgb[0] + rgb[1] + rgb[2]) / 3;
const maxChannelDiff = (a, b) => Math.max(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1]), Math.abs(a[2] - b[2]));

/* 在浏览器内解码 PNG 并取采样块平均色 + 全图颜色多样性（非空白） */
async function decodeSamples(page, pngBase64, rects) {
    return page.evaluate(async ({ b64, rects }) => {
        const res = await fetch('data:image/png;base64,' + b64);
        const blob = await res.blob();
        const bmp = await createImageBitmap(blob);
        const cv = document.createElement('canvas');
        cv.width = bmp.width;
        cv.height = bmp.height;
        const ctx = cv.getContext('2d', { willReadFrequently: true });
        ctx.drawImage(bmp, 0, 0);
        const out = {};
        for (const [name, r] of Object.entries(rects)) {
            const x = Math.max(0, Math.min(bmp.width - 1, Math.round(r.x)));
            const y = Math.max(0, Math.min(bmp.height - 1, Math.round(r.y)));
            const w = Math.max(1, Math.min(bmp.width - x, Math.round(r.w)));
            const h = Math.max(1, Math.min(bmp.height - y, Math.round(r.h)));
            const d = ctx.getImageData(x, y, w, h).data;
            let sr = 0; let sg = 0; let sb = 0; let n = 0;
            for (let i = 0; i < d.length; i += 4) { sr += d[i]; sg += d[i + 1]; sb += d[i + 2]; n++; }
            out[name] = [Math.round(sr / n * 10) / 10, Math.round(sg / n * 10) / 10, Math.round(sb / n * 10) / 10];
        }
        const distinct = new Set();
        const step = 16;
        for (let y = 4; y < bmp.height; y += step) {
            for (let x = 4; x < bmp.width; x += step) {
                const px = ctx.getImageData(x, y, 1, 1).data;
                distinct.add((px[0] >> 4) + ',' + (px[1] >> 4) + ',' + (px[2] >> 4));
            }
        }
        return { width: bmp.width, height: bmp.height, samples: out, distinct: distinct.size };
    }, { b64: pngBase64, rects });
}

async function captureScenario(browser, serverUrl, sc) {
    const ctx = await browser.newContext({
        viewport: VIEWPORTS[sc.viewport],
        deviceScaleFactor: 1,
        reducedMotion: 'reduce',
    });
    const page = await ctx.newPage();
    const pageErrors = [];
    const consoleErrors = [];
    page.on('pageerror', (e) => pageErrors.push(String(e && e.message)));
    page.on('console', (m) => {
        if (m.type() !== 'error') return;
        if (/favicon/i.test(m.text())) return;
        consoleErrors.push(m.text());
    });
    await page.goto(serverUrl, { waitUntil: 'domcontentloaded' });
    await page.evaluate((cfg) => {
        if (cfg.theme === 'light') document.body.classList.add('nvui-theme-light');
        if (cfg.hostNoBlur) document.body.classList.add('no-blur');
        const p = window.NVUI.createPanel({
            id: 'visual-panel',
            title: '设置',
            persist: false,
            glass: cfg.glass,
            tabs: [{ key: 'basic', label: '基本' }, { key: 'advanced', label: '高级' }],
            footer: [{ label: '取消', variant: 'ghost' }, { label: '保存', variant: 'primary' }],
        });
        p.open();
        window.__visualPanel = p;
    }, sc);
    await page.waitForTimeout(140);

    const dom = await page.evaluate(() => {
        const p = window.__visualPanel;
        const panel = p.panel;
        const dialog = p.dialog;
        const r = panel.getBoundingClientRect();
        const cs = getComputedStyle(panel);
        const tabs = panel.querySelector('.nvui-tabs');
        const bottomNav = panel.querySelector('.nvui-bottom-nav');
        return {
            bbox: { left: r.left, top: r.top, width: r.width, height: r.height, bottom: r.bottom, right: r.right },
            backdrop: cs.backdropFilter || cs.webkitBackdropFilter || '',
            background: cs.backgroundColor,
            glassAttr: dialog.getAttribute('data-nvui-glass'),
            glassModeAttr: dialog.getAttribute('data-nvui-glass-mode'),
            panelSolidClass: panel.classList.contains('nvui-solid') || dialog.classList.contains('nvui-solid'),
            tabsDisplay: tabs ? getComputedStyle(tabs).display : null,
            bottomNavDisplay: bottomNav ? getComputedStyle(bottomNav).display : null,
            htmlGlassFallback: document.documentElement.classList.contains('nvui-glass-fallback'),
            scrollWidth: document.documentElement.scrollWidth,
            innerWidth: window.innerWidth,
            innerHeight: window.innerHeight,
        };
    });

    const rects = sampleRects(dom.bbox);
    const png1 = await page.screenshot({ type: 'png' });
    const shot1 = await decodeSamples(page, png1.toString('base64'), rects);
    /* 第二次截图：验证无随机抖动 / 动画残留 */
    const png2 = await page.screenshot({ type: 'png' });
    const shot2 = await decodeSamples(page, png2.toString('base64'), rects);

    try {
        fs.mkdirSync(OUT_DIR, { recursive: true });
        fs.writeFileSync(path.join(OUT_DIR, sc.name + '.png'), png1);
    } catch (err) {
        console.warn('[visual] 截图归档写入失败（忽略，不影响断言）: ' + err.message);
    }

    await ctx.close();
    return { sc, dom, shot1, shot2, pageErrors, consoleErrors };
}

const results = [];
function record(id, name, pass, detail) {
    results.push({ id, name, pass: !!pass, detail: detail || '' });
    const tag = pass ? '\x1b[32m[PASS]\x1b[0m' : '\x1b[31m[FAIL]\x1b[0m';
    console.log(tag + ' ' + id + ': ' + name);
    if (detail) console.log('       \x1b[90m└─ ' + detail + '\x1b[0m');
}

/**
 * 与视觉基线比较（纯函数，可被 --self-test 反向验证）：
 * 采样均色容差 = 场景 tol（主题/桌面 8，glass 12）；面板 bbox 容差 1.2px。
 */
function compareWithBaseline(current, baseline) {
    if (!baseline || baseline.schema !== 1 || !baseline.scenarios) {
        return { fatal: '缺少或无法解析 test/visual-baseline.json —— 运行 `node test/visual.spec.js --update` 生成', issues: [] };
    }
    const issues = [];
    for (const sc of SCENARIOS) {
        const b = baseline.scenarios[sc.name];
        const cur = current.scenarios[sc.name];
        if (!b) { issues.push(sc.name + ' 基线缺失'); continue; }
        if (!cur) { issues.push(sc.name + ' 当前结果缺失'); continue; }
        for (const key of ['left', 'top', 'width', 'height']) {
            const d = Math.abs(cur.bbox[key] - b.bbox[key]);
            if (!(d <= BBOX_TOL)) issues.push(`${sc.name}.bbox.${key} 差 ${round2(d)}（基线 ${b.bbox[key]} / 现 ${cur.bbox[key]}）`);
        }
        for (const key of ['panel', 'overlay']) {
            const d = maxChannelDiff(cur.samples[key], b.samples[key]);
            if (!(d <= sc.tol)) issues.push(`${sc.name}.samples.${key} 差 ${round1(d)} > ${sc.tol}（基线 ${b.samples[key]} / 现 ${cur.samples[key]}）`);
        }
    }
    return { fatal: null, issues };
}

function runSelfTest() {
    const mk = () => ({
        schema: 1,
        scenarios: Object.fromEntries(SCENARIOS.map((sc, i) => [sc.name, {
            bbox: { left: sc.viewport === 'desktop' ? 280 : 0, top: 51.59, width: sc.viewport === 'desktop' ? 720 : 500, height: 756 },
            samples: { panel: [54 + i, 58 + i, 62 + i], overlay: [6, 40, 75] },
        }])),
    });
    const cases = [];
    {
        const base = mk();
        cases.push({ name: '基线一致 → 0 问题', ok: compareWithBaseline(mk(), base).issues.length === 0 });
    }
    {
        const base = mk();
        const cur = mk();
        cur.scenarios['desktop-dark'].samples.panel[0] += 20;
        cases.push({ name: '主题面板色漂移 +20 → 必红', ok: compareWithBaseline(cur, base).issues.length > 0 });
    }
    {
        const base = mk();
        const cur = mk();
        cur.scenarios['desktop-light'].samples.overlay[1] -= 15;
        cases.push({ name: '遮罩层色漂移 -15 → 必红', ok: compareWithBaseline(cur, base).issues.length > 0 });
    }
    {
        const base = mk();
        const cur = mk();
        cur.scenarios['desktop-dark'].bbox.width += 6;
        cases.push({ name: '面板尺寸变化 +6px → 必红', ok: compareWithBaseline(cur, base).issues.length > 0 });
    }
    {
        const base = mk();
        const cur = mk();
        cur.scenarios['mobile-dark'].bbox.top += 4;
        cases.push({ name: '面板位置偏移 +4px → 必红', ok: compareWithBaseline(cur, base).issues.length > 0 });
    }
    {
        const base = mk();
        const cur = mk();
        cur.scenarios['desktop-glass'].samples.panel[0] += 11;
        const withinGlassTol = compareWithBaseline(cur, base).issues.length === 0;
        cur.scenarios['desktop-glass'].samples.panel[0] += 4;
        const beyondGlassTol = compareWithBaseline(cur, base).issues.length > 0;
        cases.push({ name: 'glass 容差 12：偏移 11 仍过、再 +4 必红', ok: withinGlassTol && beyondGlassTol });
    }
    {
        const base = mk();
        const cur = mk();
        delete base.scenarios['desktop-light'];
        const missingRed = compareWithBaseline(cur, base).issues.some((x) => /基线缺失/.test(x));
        const noBaseFatal = !!compareWithBaseline(cur, null).fatal;
        cases.push({ name: '基线缺场景 → 必红；无基线 → fatal 提示 --update', ok: missingRed && noBaseFatal });
    }
    return cases;
}

(async () => {
    if (SELF_TEST) {
        const cases = runSelfTest();
        for (const c of cases) console.log((c.ok ? '  PASS ' : '  FAIL ') + c.name);
        if (cases.some((c) => !c.ok)) { console.error('visual self-test 失败'); process.exit(1); }
        console.log(`  SELFTEST PASS ${cases.length}/${cases.length}`);
        return;
    }
    console.log('\x1b[1m\x1b[35m============================================================\x1b[0m');
    console.log('\x1b[1m\x1b[35m  四态视觉回归冒烟 · dark / light / solid / glass          \x1b[0m');
    console.log('\x1b[1m\x1b[35m============================================================\x1b[0m\n');

    for (const k of ['http_proxy', 'https_proxy', 'HTTP_PROXY', 'HTTPS_PROXY', 'ALL_PROXY', 'all_proxy']) {
        delete process.env[k];
    }
    process.env.NO_PROXY = '*';

    const browserDeps = require('../scripts/resolve-browser');
    const { chromium } = browserDeps.requirePlaywright();
    const CHROME_PATH = browserDeps.requireChrome();

    const sandbox = await startEphemeralServer();
    const browser = await chromium.launch({
        executablePath: CHROME_PATH,
        args: ['--no-sandbox', '--disable-dev-shm-usage'],
    });

    const captured = {};
    for (const sc of SCENARIOS) {
        captured[sc.name] = await captureScenario(browser, sandbox.url, sc);
    }
    await browser.close();
    await sandbox.close();

    const byName = (n) => captured[n];
    const all = Object.values(captured);

    // ------------------------------------------------------------ V1
    const v1Issues = [];
    for (const c of all) {
        const vp = VIEWPORTS[c.sc.viewport];
        if (!(c.dom.bbox.width > 0 && c.dom.bbox.height > 0)) v1Issues.push(c.sc.name + ' 面板不可见');
        if (c.shot1.width !== vp.width || c.shot1.height !== vp.height) {
            v1Issues.push(c.sc.name + ` 截图 ${c.shot1.width}×${c.shot1.height} ≠ ${vp.width}×${vp.height}`);
        }
        if (c.dom.scrollWidth > c.dom.innerWidth) v1Issues.push(c.sc.name + ' 存在横向溢出');
    }
    record('V1', '6 场景面板可见、截图尺寸 = viewport、无横向溢出',
        v1Issues.length === 0, v1Issues.join(' | ') || all.map((c) => c.sc.name + ' ' + c.shot1.width + '×' + c.shot1.height).join(' / '));

    // ------------------------------------------------------------ V2
    const desktopNames = ['desktop-dark', 'desktop-light', 'desktop-solid', 'desktop-glass'];
    const dvp = VIEWPORTS.desktop;
    const v2Issues = [];
    const dBoxes = desktopNames.map((n) => byName(n).dom.bbox);
    for (const [i, n] of desktopNames.entries()) {
        const b = dBoxes[i];
        if (Math.abs(b.width - 720) > 1.5) v2Issues.push(n + ` width=${round1(b.width)}（期望 720）`);
        if (Math.abs(b.height - dvp.height * 0.88) > 1.5) v2Issues.push(n + ` height=${round1(b.height)}（期望 88vh=${round1(dvp.height * 0.88)}）`);
        if (Math.abs(b.left - (dvp.width - b.right)) > 1.5) v2Issues.push(n + ' 未水平居中');
        if (Math.abs(b.top - (dvp.height - b.bottom)) > 1.5) v2Issues.push(n + ' 未垂直居中');
    }
    for (const b of dBoxes.slice(1)) {
        if (Math.abs(b.width - dBoxes[0].width) > 1.5 || Math.abs(b.height - dBoxes[0].height) > 1.5) {
            v2Issues.push('四态面板尺寸不一致');
            break;
        }
    }
    record('V2', '桌面 4 态面板尺寸一致：720 × 88vh 且居中',
        v2Issues.length === 0,
        v2Issues.join(' | ') || `bbox=${round2(dBoxes[0].width)}×${round2(dBoxes[0].height)} @ (${round2(dBoxes[0].left)}, ${round2(dBoxes[0].top)})`);

    // ------------------------------------------------------------ V3
    const mv = VIEWPORTS.mobile;
    const v3Issues = [];
    for (const n of ['mobile-dark', 'mobile-light']) {
        const c = byName(n);
        const b = c.dom.bbox;
        if (Math.abs(b.width - mv.width) > 1.5) v3Issues.push(n + ` width=${round1(b.width)}（期望 ${mv.width}）`);
        if (Math.abs(b.bottom - mv.height) > 1.5) v3Issues.push(n + ` bottom=${round1(b.bottom)}（期望贴底 ${mv.height}）`);
        if (Math.abs(b.height - mv.height * 0.92) > 1.5) v3Issues.push(n + ` height=${round1(b.height)}（期望 92dvh）`);
        if (c.dom.tabsDisplay !== 'none') v3Issues.push(n + ' 顶部 tabs 未隐藏');
        if (!c.dom.bottomNavDisplay || c.dom.bottomNavDisplay === 'none') v3Issues.push(n + ' 底部导航未显示');
    }
    record('V3', '移动 2 态底部抽屉：100% 宽、92dvh 贴底、tabs 隐藏 / 底部导航显示',
        v3Issues.length === 0, v3Issues.join(' | ') || 'mobile bbox=' + JSON.stringify(byName('mobile-dark').dom.bbox, (k, v) => (typeof v === 'number' ? round2(v) : v)));

    // ------------------------------------------------------------ V4
    const dd = byName('desktop-dark');
    const dl = byName('desktop-light');
    const panelDiff = mean(dl.shot1.samples.panel) - mean(dd.shot1.samples.panel);
    const overlayDiff = mean(dl.shot1.samples.overlay) - mean(dd.shot1.samples.overlay);
    record('V4', '浅色主题面板 / 遮罩采样明显亮于深色（主题切换生效）',
        panelDiff >= 80 && overlayDiff >= 15,
        `panel 亮度差 ${round1(panelDiff)}（light ${dl.shot1.samples.panel} vs dark ${dd.shot1.samples.panel}）/ overlay 亮度差 ${round1(overlayDiff)}`);

    // ------------------------------------------------------------ V5
    const ds = byName('desktop-solid');
    const dg = byName('desktop-glass');
    const v5Issues = [];
    const solidDiff = maxChannelDiff(ds.shot1.samples.panel, NVUI_BG_DARK);
    if (solidDiff > 3) v5Issues.push(`solid 面板采样 ${ds.shot1.samples.panel} 偏离 --nvui-bg ${NVUI_BG_DARK} 超过 3`);
    if (maxChannelDiff(dd.shot1.samples.panel, NVUI_BG_DARK) < 10) v5Issues.push('dark 玻璃面板与 --nvui-bg 几乎无差（玻璃未见透出）');
    if (ds.dom.backdrop !== 'none' && ds.dom.backdrop !== '') v5Issues.push('solid 仍带 backdrop-filter: ' + ds.dom.backdrop);
    if (!/blur/.test(dd.dom.backdrop)) v5Issues.push('dark(auto) 面板缺少 backdrop blur: ' + dd.dom.backdrop);
    if (!/blur/.test(dg.dom.backdrop)) v5Issues.push('glass(force + 宿主 no-blur) 面板缺少 backdrop blur: ' + dg.dom.backdrop);
    for (const c of all) {
        if (c.dom.glassAttr !== c.sc.expectGlassAttr) v5Issues.push(c.sc.name + ` data-nvui-glass=${c.dom.glassAttr}（期望 ${c.sc.expectGlassAttr}）`);
    }
    if (!ds.dom.panelSolidClass) v5Issues.push('solid 场景缺 .nvui-solid 类');
    record('V5', 'surface 层叠可区分：solid ≈ --nvui-bg 且无 blur；dark / glass 含 blur；glass 压过宿主 no-blur',
        v5Issues.length === 0,
        v5Issues.join(' | ') || `solid diff=${round1(solidDiff)}; darkBackdrop=${dd.dom.backdrop}; glassBackdrop=${dg.dom.backdrop}; glassFallback=${dg.dom.htmlGlassFallback}`);

    // ------------------------------------------------------------ V6
    const v6Issues = [];
    for (const c of all) {
        if (!(c.shot1.distinct >= 12)) v6Issues.push(c.sc.name + ` distinct=${c.shot1.distinct}`);
    }
    record('V6', '截图内容非空白（全图抽样颜色种类 >= 12）',
        v6Issues.length === 0, v6Issues.join(' | ') || all.map((c) => c.sc.name + ':' + c.shot1.distinct).join(' '));

    // ------------------------------------------------------------ V7
    const v7Issues = [];
    let maxStable = 0;
    for (const c of all) {
        for (const key of Object.keys(c.shot1.samples)) {
            const d = maxChannelDiff(c.shot1.samples[key], c.shot2.samples[key]);
            if (d > maxStable) maxStable = d;
            if (d > STABLE_TOL) v7Issues.push(`${c.sc.name}.${key} 两次截图差 ${round1(d)}`);
        }
    }
    record('V7', `重复截图抖动 <= ${STABLE_TOL}（无随机误差 flake）`,
        v7Issues.length === 0, v7Issues.join(' | ') || `max diff=${round1(maxStable)}`);

    // ------------------------------------------------------------ V8 基线对比
    const current = { schema: 1, viewports: VIEWPORTS, scenarios: {} };
    for (const c of all) {
        current.scenarios[c.sc.name] = {
            bbox: {
                left: round2(c.dom.bbox.left), top: round2(c.dom.bbox.top),
                width: round2(c.dom.bbox.width), height: round2(c.dom.bbox.height),
            },
            samples: {
                panel: c.shot1.samples.panel.map(round1),
                overlay: c.shot1.samples.overlay.map(round1),
            },
        };
    }

    let baseline = null;
    if (!UPDATE && fs.existsSync(BASELINE_PATH)) {
        try { baseline = JSON.parse(fs.readFileSync(BASELINE_PATH, 'utf8')); } catch (err) { baseline = null; }
    }

    if (UPDATE) {
        fs.writeFileSync(BASELINE_PATH, JSON.stringify(current, null, 2) + '\n');
        record('V8', '--update：已写入 test/visual-baseline.json', true, BASELINE_PATH);
    } else {
        const cmp = compareWithBaseline(current, baseline);
        if (cmp.fatal) {
            record('V8', '与视觉基线对比', false, cmp.fatal);
        } else {
            record('V8', '与视觉基线对比（采样均色容差 8 / glass 12；面板 bbox 容差 1.2px）',
                cmp.issues.length === 0, cmp.issues.join(' | ') || '6 场景全部在容差内');
        }
    }

    // ------------------------------------------------------------ V9
    const errs = [];
    for (const c of all) {
        if (c.pageErrors.length) errs.push(c.sc.name + ' pageerror: ' + c.pageErrors.join('; '));
        if (c.consoleErrors.length) errs.push(c.sc.name + ' console: ' + c.consoleErrors.join('; '));
    }
    record('V9', '全程 0 pageerror / 0 console error', errs.length === 0, errs.join(' | '));

    console.log('\n截图归档：' + OUT_DIR + (UPDATE ? '（基线已更新：' + BASELINE_PATH + '）' : ''));

    const failed = results.filter((r) => !r.pass);
    console.log('\n\x1b[1m------------------------------------------------------------\x1b[0m');
    if (failed.length) {
        console.log(`\x1b[31m  结果: ${results.length - failed.length}/${results.length} PASS\x1b[0m`);
        failed.forEach((f) => console.log('   \x1b[31mFAIL ' + f.id + ' ' + f.name + '  ' + f.detail + '\x1b[0m'));
        process.exit(1);
    }
    console.log(`\x1b[32m  结果: ${results.length}/${results.length} PASS\x1b[0m`);
    console.log('\x1b[1m------------------------------------------------------------\x1b[0m');
})().catch((err) => {
    console.error('[FATAL] ' + (err && err.stack || err));
    process.exit(1);
});
