/**
 * v3.2.0 可配置 ARIA / 内置文案回归
 * ---------------------------------------------------------------------------
 * 覆盖：
 *   L1  默认文案与旧版逐字一致（主题切换按状态翻转、更新胶囊、调整尺寸、
 *       通知层 / 关闭通知）；
 *   L2  createPanel({ labels }) 在真实 DOM / aria-* 上生效（含状态翻转与模板占位）；
 *   L3  NVUI.config.labels 作为全局默认，单次 labels 优先级更高，可重置；
 *   L4  showToast({ labels }) 覆盖通知层与关闭按钮文案；
 *   L5  空串 / 非字符串 / Symbol 等非法 labels 值静默回退默认，不抛错；
 *   L6  全程 0 pageerror / 0 console error。
 *
 * 运行：node test/v320-labels.spec.js
 */

'use strict';

const fs = require('fs');
const path = require('path');
const http = require('http');

const browserDeps = require('../scripts/resolve-browser');
const { chromium } = browserDeps.requirePlaywright();

const KIT_ROOT = path.resolve(__dirname, '..');
const CHROME_PATH = browserDeps.requireChrome();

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
    <title>NVUI v3.2.0 labels</title>
    <link rel="stylesheet" href="/tokens.css">
    <link rel="stylesheet" href="/components.css">
</head>
<body>
    <div class="nvui-scope" id="probe">宿主内容区</div>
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
            const file = path.join(KIT_ROOT, hit[0]);
            res.writeHead(200, { 'Content-Type': hit[1] + '; charset=utf-8' });
            res.end(fs.readFileSync(file));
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

const results = [];
function record(id, name, pass, detail, ms) {
    results.push({ id, name, pass: !!pass, detail: detail || '' });
    const tag = pass ? '\x1b[32m[PASS]\x1b[0m' : '\x1b[31m[FAIL]\x1b[0m';
    console.log(tag + ' ' + id + ': ' + name + ' \x1b[90m(' + ms + 'ms)\x1b[0m');
    if (detail) console.log('       \x1b[90m└─ ' + detail + '\x1b[0m');
}

(async () => {
    console.log('\x1b[1m\x1b[35m============================================================\x1b[0m');
    console.log('\x1b[1m\x1b[35m  v3.2.0 · 可配置 ARIA / 内置文案                        \x1b[0m');
    console.log('\x1b[1m\x1b[35m============================================================\x1b[0m\n');

    for (const k of ['http_proxy', 'https_proxy', 'HTTP_PROXY', 'HTTPS_PROXY', 'ALL_PROXY', 'all_proxy']) {
        delete process.env[k];
    }
    process.env.NO_PROXY = '*';

    const sandbox = await startEphemeralServer();
    const browser = await chromium.launch({
        executablePath: CHROME_PATH,
        args: ['--no-sandbox', '--disable-dev-shm-usage'],
    });
    const context = await browser.newContext({ viewport: { width: 1280, height: 860 } });
    const page = await context.newPage();

    const pageErrors = [];
    const consoleErrors = [];
    page.on('pageerror', (e) => pageErrors.push(String(e && e.message)));
    page.on('console', (m) => {
        if (m.type() !== 'error') return;
        if (/favicon/i.test(m.text())) return;
        consoleErrors.push(m.text());
    });

    await page.goto(sandbox.url, { waitUntil: 'domcontentloaded' });
    const ready = await page.evaluate(() => typeof window.NVUI === 'object' && window.NVUI !== null
        && typeof window.NVUI.createPanel === 'function'
        && typeof window.NVUI.showToast === 'function');
    if (!ready) {
        console.error('[FATAL] NVUI 未加载');
        await browser.close();
        await sandbox.close();
        process.exit(1);
    }

    await page.evaluate(() => {
        window.__readPanelLabels = (p) => {
            const dialog = p.dialog;
            const panel = p.panel;
            const close = panel.querySelector('.nvui-panel-actions > .nvui-icon-btn:last-child');
            const actions = panel.querySelectorAll('.nvui-panel-actions > .nvui-icon-btn');
            const themeBtn = panel.querySelector('.nvui-theme-toggle');
            const tabs = panel.querySelector('.nvui-tabs');
            const bottom = panel.querySelector('.nvui-bottom-nav');
            const grip = panel.querySelector('.nvui-resize');
            const pill = panel.querySelector('.nvui-update-pill');
            return {
                dialog: dialog.getAttribute('aria-label'),
                title: panel.querySelector('.nvui-panel-title').firstChild
                    ? panel.querySelector('.nvui-panel-title').firstChild.textContent : '',
                firstAction: actions.length > 1 ? actions[0].getAttribute('aria-label') : null,
                close: close ? close.getAttribute('aria-label') : null,
                themeTitle: themeBtn ? themeBtn.getAttribute('title') : null,
                themeAria: themeBtn ? themeBtn.getAttribute('aria-label') : null,
                tabs: tabs ? tabs.getAttribute('aria-label') : null,
                bottom: bottom ? bottom.getAttribute('aria-label') : null,
                gripAria: grip ? grip.getAttribute('aria-label') : null,
                gripTitle: grip ? grip.getAttribute('title') : null,
                gripValue: grip ? grip.getAttribute('aria-valuetext') : null,
                pillAria: pill ? pill.getAttribute('aria-label') : null,
                pillText: pill ? pill.textContent : null,
            };
        };
        window.__cleanup = (p) => {
            try { if (p) { p.close(); p.destroy(); } } catch (e) {}
            document.querySelectorAll('dialog.nvui-tl').forEach((d) => d.remove());
        };
    });

    let current = null;

    // ------------------------------------------------------------------ L1
    const l1 = await page.evaluate(() => {
        window.__p = NVUI.createPanel({
            id: 'labels-default', title: '设置', persist: false,
            tabs: [{ key: 'a', label: '分区' }],
            actions: [{ icon: 'fa-solid fa-star' }],
            themeToggle: true, resizable: true,
            update: { version: '2.0.0' },
        });
        window.__p.open();
        window.__p.panel.querySelector('.nvui-resize').dispatchEvent(
            new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
        const before = window.__readPanelLabels(window.__p);
        const themeBtn = window.__p.panel.querySelector('.nvui-theme-toggle');
        themeBtn.click();
        const afterLight = window.__readPanelLabels(window.__p);
        themeBtn.click();
        const afterDark = window.__readPanelLabels(window.__p);
        return { before, afterLight: afterLight.themeAria, afterDark: afterDark.themeAria };
    });
    const d = l1.before;
    const l1Pass = d.dialog === '设置 浮层'
        && d.title === '设置'
        && d.firstAction === '操作'
        && d.close === '关闭面板'
        && d.themeTitle === '切换主题'
        && /^切换为(深色|浅色)主题$/.test(d.themeAria || '')
        && d.tabs === '面板分区'
        && d.bottom === '面板分区（手机）'
        && d.gripAria === '调整面板尺寸（方向键调整，Shift 加速，Home 复位）'
        && d.gripTitle === '拖拽或方向键调整尺寸'
        && /^\d+ × \d+ 像素$/.test(d.gripValue || '')
        && d.pillAria === '发现新版本: 2.0.0'
        && d.pillText === 'v2.0.0 可用'
        && l1.afterLight !== d.themeAria && l1.afterDark === d.themeAria;
    record('L1', '默认文案与旧版逐字一致（主题状态翻转 / 更新胶囊 / 调整尺寸）',
        l1Pass, JSON.stringify(l1), 0);

    // ------------------------------------------------------------------ L2
    const l2 = await page.evaluate(() => {
        window.__cleanup(window.__p);
        const labels = {
            panelFallbackTitle: 'Panel',
            overlayLabel: '{title} overlay',
            actionsLabel: 'Actions',
            themeToggleTitle: 'Toggle theme',
            themeToDarkLabel: 'Switch to dark theme',
            themeToLightLabel: 'Switch to light theme',
            closePanelLabel: 'Close panel',
            tabsLabel: 'Panel sections',
            bottomNavLabel: 'Panel sections (mobile)',
            resizeLabel: 'Resize panel (arrow keys, Shift to speed up, Home to reset)',
            resizeTitle: 'Drag or use arrow keys to resize',
            resizeValueText: '{w} by {h} px',
            updateAvailable: 'Update available',
            updateAvailableVersion: 'New version available: {version}',
            updateBadge: 'New version',
            updateBadgeVersion: 'v{version} available',
            toastLayerLabel: 'Notifications',
            closeToastLabel: 'Dismiss notification',
        };
        window.__p = NVUI.createPanel({
            id: 'labels-custom', title: 'Settings', persist: false,
            tabs: [{ key: 'a', label: 'A' }],
            actions: [{ icon: 'fa-solid fa-star' }],
            themeToggle: true, resizable: true,
            update: { version: '3.0.0' },
            labels: labels,
        });
        window.__p.open();
        window.__p.panel.querySelector('.nvui-resize').dispatchEvent(
            new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
        const before = window.__readPanelLabels(window.__p);
        const themeBtn = window.__p.panel.querySelector('.nvui-theme-toggle');
        themeBtn.click();
        const afterLight = window.__readPanelLabels(window.__p);
        themeBtn.click();
        const afterDark = window.__readPanelLabels(window.__p);
        // 无 title 时回退到 labels.panelFallbackTitle
        const p2 = NVUI.createPanel({ id: 'labels-untitled', persist: false, labels: labels });
        const untitled = window.__readPanelLabels(p2);
        window.__cleanup(p2);
        return { before, afterLight: afterLight.themeAria, afterDark: afterDark.themeAria, untitled };
    });
    const c = l2.before;
    const l2Pass = c.dialog === 'Settings overlay'
        && c.title === 'Settings'
        && c.firstAction === 'Actions'
        && c.close === 'Close panel'
        && c.themeTitle === 'Toggle theme'
        && (c.themeAria === 'Switch to dark theme' || c.themeAria === 'Switch to light theme')
        && c.tabs === 'Panel sections'
        && c.bottom === 'Panel sections (mobile)'
        && c.gripAria === 'Resize panel (arrow keys, Shift to speed up, Home to reset)'
        && c.gripTitle === 'Drag or use arrow keys to resize'
        && /^\d+ by \d+ px$/.test(c.gripValue || '')
        && c.pillAria === 'New version available: 3.0.0'
        && c.pillText === 'v3.0.0 available'
        && l2.afterLight !== c.themeAria && l2.afterDark === c.themeAria
        && l2.untitled.dialog === 'Panel overlay' && l2.untitled.title === 'Panel';
    record('L2', 'createPanel({ labels }) 在 DOM / aria-* 上生效（含主题翻转与占位符）',
        l2Pass, JSON.stringify(l2), 0);

    // ------------------------------------------------------------------ L3
    const l3 = await page.evaluate(() => {
        window.__cleanup(window.__p);
        NVUI.config.labels = { closePanelLabel: 'Close panel (global)', actionsLabel: 'Actions (global)' };
        const pGlobal = NVUI.createPanel({
            id: 'labels-global', persist: false,
            actions: [{ icon: 'fa-solid fa-star' }],
        });
        const globalLabels = window.__readPanelLabels(pGlobal);
        const pOverride = NVUI.createPanel({
            id: 'labels-override', persist: false,
            actions: [{ icon: 'fa-solid fa-star' }],
            labels: { closePanelLabel: 'Close panel (local)', actionsLabel: 'Actions (local)' },
        });
        const localLabels = window.__readPanelLabels(pOverride);
        NVUI.config.labels = null;
        const pReset = NVUI.createPanel({ id: 'labels-reset', persist: false });
        const resetClose = window.__readPanelLabels(pReset).close;
        window.__cleanup(pGlobal); window.__cleanup(pOverride); window.__cleanup(pReset);
        return {
            globalClose: globalLabels.close, globalAction: globalLabels.firstAction,
            localClose: localLabels.close, localAction: localLabels.firstAction,
            resetClose: resetClose,
        };
    });
    record('L3', 'NVUI.config.labels 全局默认 + 单次 labels 优先 + 重置恢复默认',
        l3.globalClose === 'Close panel (global)' && l3.globalAction === 'Actions (global)'
        && l3.localClose === 'Close panel (local)' && l3.localAction === 'Actions (local)'
        && l3.resetClose === '关闭面板',
        JSON.stringify(l3), 0);

    // ------------------------------------------------------------------ L4
    const l4 = await page.evaluate(() => {
        const t1 = NVUI.showToast({ message: 'saved', duration: 0 });
        const layer1 = document.getElementById('nvui-api-toast-layer');
        const close1 = t1.element.querySelector('button');
        const def = { layer: layer1 && layer1.getAttribute('aria-label'), close: close1 && close1.getAttribute('aria-label') };
        t1.dismiss();
        const t2 = NVUI.showToast({
            message: 'saved', duration: 0,
            labels: { toastLayerLabel: 'Notifications', closeToastLabel: 'Dismiss notification' },
        });
        const layer2 = document.getElementById('nvui-api-toast-layer');
        const close2 = t2.element.querySelector('button');
        const custom = { layer: layer2 && layer2.getAttribute('aria-label'), close: close2 && close2.getAttribute('aria-label') };
        t2.dismiss();
        // 下一次默认调用把通知层标签还原
        const t3 = NVUI.showToast({ message: 'again', duration: 0 });
        const layer3 = document.getElementById('nvui-api-toast-layer');
        const restored = layer3 && layer3.getAttribute('aria-label');
        t3.dismiss();
        return { def, custom, restored };
    });
    record('L4', 'showToast({ labels }) 覆盖通知层 / 关闭按钮文案并可恢复默认',
        l4.def.layer === '通知层' && l4.def.close === '关闭通知'
        && l4.custom.layer === 'Notifications' && l4.custom.close === 'Dismiss notification'
        && l4.restored === '通知层',
        JSON.stringify(l4), 0);

    // ------------------------------------------------------------------ L5
    const l5 = await page.evaluate(() => {
        let threw = null;
        let readings = null;
        try {
            const p = NVUI.createPanel({
                id: 'labels-invalid', persist: false,
                tabs: [{ key: 'a', label: 'A' }],
                labels: {
                    closePanelLabel: '',
                    actionsLabel: 123,
                    tabsLabel: Symbol('x'),
                    bottomNavLabel: null,
                    overlayLabel: {},
                },
            });
            readings = window.__readPanelLabels(p);
            window.__cleanup(p);
        } catch (err) {
            threw = String(err && err.message);
        }
        return { threw, readings };
    });
    record('L5', '非法 labels 值（空串 / 数字 / Symbol / null / 对象）静默回退默认且不抛错',
        l5.threw === null && l5.readings
        && l5.readings.close === '关闭面板' && l5.readings.tabs === '面板分区'
        && l5.readings.bottom === '面板分区（手机）', JSON.stringify(l5), 0);

    await new Promise((r) => setTimeout(r, 200));

    // ------------------------------------------------------------------ L6
    record('L6', '全程 0 pageerror / 0 console error',
        pageErrors.length === 0 && consoleErrors.length === 0,
        JSON.stringify({ pageErrors, consoleErrors }), 0);

    await browser.close();
    await sandbox.close();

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
