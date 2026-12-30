/**
 * v3.1.3 回归：视口钳制不得改写已保存的面板尺寸
 * ---------------------------------------------------------------------------
 * 复现（修复前）：
 *   setSize(900, 600) → 存档 w=900；窗口缩到 760 宽 → applyClamping() 把钳制后的
 *   728px 写回 --nvui-panel-w，ResizeObserver 随即把 728 落盘；窗口恢复到 1440 后
 *   存档与面板都永久停在 728。
 *
 * 覆盖：
 *   C1  缩窗：显示宽度被钳制到视口内（<= vw-32），存档仍为 900；恢复窗口后回到 900
 *   C2  persist.size:'width-only'：同样只钳制显示，存档宽度保持 900
 *   C3  全程 0 pageerror / 0 console error
 *
 * 运行：node test/v313-clamp-persist.spec.js
 */

'use strict';

const fs = require('fs');
const path = require('path');
const http = require('http');

const browserDeps = require('../scripts/resolve-browser');
const { chromium } = browserDeps.requirePlaywright();

const KIT_ROOT = path.resolve(__dirname, '..');
const CHROME_PATH = browserDeps.requireChrome();

const PATHS = {
    tokensCss: path.join(KIT_ROOT, 'tokens.css'),
    componentsCss: path.join(KIT_ROOT, 'components.css'),
    nvuiApi: path.join(KIT_ROOT, 'nvui-api.js'),
};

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
    <title>NVUI v3.1.3 clamp persist</title>
    <link rel="stylesheet" href="/tokens.css">
    <link rel="stylesheet" href="/components.css">
</head>
<body>
    <div id="host-fixture">宿主聊天区</div>
    <script src="/nvui-api.js"></script>
</body>
</html>`);
                return;
            }
            let filePath = null;
            let mimeType = 'text/plain';
            if (url === '/tokens.css') { filePath = PATHS.tokensCss; mimeType = 'text/css'; }
            else if (url === '/components.css') { filePath = PATHS.componentsCss; mimeType = 'text/css'; }
            else if (url === '/nvui-api.js') { filePath = PATHS.nvuiApi; mimeType = 'application/javascript'; }
            if (filePath && fs.existsSync(filePath)) {
                res.writeHead(200, { 'Content-Type': mimeType + '; charset=utf-8' });
                res.end(fs.readFileSync(filePath));
            } else {
                res.writeHead(404, { 'Content-Type': 'text/plain' });
                res.end('Not Found');
            }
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
    console.log('\x1b[1m\x1b[35m  v3.1.3 · 视口钳制不改写存档尺寸                            \x1b[0m');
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
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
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

    const ready = await page.evaluate(() => typeof window.NVUI === 'object'
        && window.NVUI !== null && typeof window.NVUI.createPanel === 'function');
    if (!ready) {
        console.error('[FATAL] NVUI 未加载');
        await browser.close();
        await sandbox.close();
        process.exit(1);
    }

    await page.evaluate(() => {
        window.__wait = (ms) => new Promise((r) => setTimeout(r, ms));
        window.__mkStore = () => {
            const data = {};
            return {
                data: data,
                get: (k) => (data[k] === undefined ? null : JSON.parse(JSON.stringify(data[k]))),
                set: (k, v) => { data[k] = JSON.parse(JSON.stringify(v)); },
                delete: (k) => { delete data[k]; },
            };
        };
    });

    const waitSaved = async (storeVar, key, expectedW) => {
        await page.waitForFunction(([sv, k, w]) => {
            const s = window[sv] && window[sv].data[k];
            return !!(s && s.size && s.size.w === w);
        }, [storeVar, key, expectedW], { timeout: 2500 });
    };

    // ------------------------------------------------------------------ C1
    {
        const t0 = Date.now();
        await page.evaluate(() => {
            window.__store = window.__mkStore();
            window.__p = NVUI.createPanel({
                id: 'clamp1', title: 'Clamp1', resizable: true, persist: { storage: window.__store },
            });
            window.__p.open();
        });
        await page.waitForTimeout(120);
        await page.evaluate(() => window.__p.setSize(900, 600));
        await waitSaved('__store', 'nvui_state_clamp1', 900);
        await page.waitForTimeout(350);
        const savedBefore = await page.evaluate(() => JSON.parse(JSON.stringify(window.__store.data['nvui_state_clamp1'].size)));

        await page.setViewportSize({ width: 760, height: 700 });
        await page.waitForTimeout(650);
        const during = await page.evaluate(() => ({
            saved: JSON.parse(JSON.stringify(window.__store.data['nvui_state_clamp1'].size)),
            varW: window.__p.panel.style.getPropertyValue('--nvui-panel-w'),
            rectW: Math.round(window.__p.panel.getBoundingClientRect().width),
            vw: window.innerWidth,
        }));

        await page.setViewportSize({ width: 1440, height: 900 });
        await page.waitForTimeout(650);
        const after = await page.evaluate(() => ({
            saved: JSON.parse(JSON.stringify(window.__store.data['nvui_state_clamp1'].size)),
            varW: window.__p.panel.style.getPropertyValue('--nvui-panel-w'),
            rectW: Math.round(window.__p.panel.getBoundingClientRect().width),
        }));
        await page.evaluate(() => { window.__p.destroy(); window.__p = null; });

        const c1Pass = savedBefore.w === 900
            && during.saved.w === 900
            && during.rectW <= during.vw - 32
            && during.varW === '728px'
            && after.saved.w === 900
            && after.varW === '900px'
            && after.rectW === 900;
        record('C1', '缩窗只钳制显示：存档保持 900，恢复窗口后面板回到 900',
            c1Pass,
            JSON.stringify({ before: savedBefore, during: during, after: after }),
            Date.now() - t0);
    }

    // ------------------------------------------------------------------ C2
    {
        const t0 = Date.now();
        await page.evaluate(() => {
            window.__store2 = window.__mkStore();
            window.__p2 = NVUI.createPanel({
                id: 'clamp2', title: 'Clamp2', resizable: true,
                persist: { size: 'width-only', storage: window.__store2 },
            });
            window.__p2.open();
        });
        await page.waitForTimeout(120);
        await page.evaluate(() => window.__p2.setSize(900, 600));
        await waitSaved('__store2', 'nvui_state_clamp2', 900);
        await page.waitForTimeout(350);

        await page.setViewportSize({ width: 760, height: 700 });
        await page.waitForTimeout(650);
        const during = await page.evaluate(() => ({
            saved: JSON.parse(JSON.stringify(window.__store2.data['nvui_state_clamp2'].size)),
            varW: window.__p2.panel.style.getPropertyValue('--nvui-panel-w'),
        }));
        await page.setViewportSize({ width: 1440, height: 900 });
        await page.waitForTimeout(650);
        const after = await page.evaluate(() => ({
            saved: JSON.parse(JSON.stringify(window.__store2.data['nvui_state_clamp2'].size)),
            varW: window.__p2.panel.style.getPropertyValue('--nvui-panel-w'),
        }));
        await page.evaluate(() => { window.__p2.destroy(); window.__p2 = null; });

        record('C2', 'width-only：缩窗只钳制显示，存档宽度保持 900，恢复后回到 900px',
            during.saved.w === 900 && during.saved.h === null
                && after.saved.w === 900 && after.varW === '900px',
            JSON.stringify({ during: during, after: after }), Date.now() - t0);
    }

    // ------------------------------------------------------------------ C3
    await page.waitForTimeout(200);
    record('C3', '全程 0 pageerror / 0 console error',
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
