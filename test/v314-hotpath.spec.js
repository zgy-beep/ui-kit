/**
 * v3.1.4 热路径回归：延迟 dialog 发现 + 玻璃同步样式读取缓存
 * ---------------------------------------------------------------------------
 * 覆盖：
 *   H1  嵌套在容器里的宿主 dialog 被延迟发现（下一帧合并扫描）后仍会触发
 *       `.is-host-modal` 降级，不因延迟扫描漏掉；
 *   H2  宿主模态打开期间移除包含 dialog 的容器，载体降级态恢复；
 *   H3  玻璃 CSS 就绪状态缓存后，连续 syncGlassFallback() 不再触发
 *       getComputedStyle；invalidateTokenCache() 能重置该缓存；
 *   H4  全程 0 pageerror / 0 console error。
 *
 * 运行：node test/v314-hotpath.spec.js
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
    <title>NVUI v3.1.4 hot path regression</title>
    <link rel="stylesheet" href="/tokens.css">
    <link rel="stylesheet" href="/components.css">
</head>
<body>
    <div class="nvui-scope" id="probe">宿主聊天区</div>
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
    console.log('\x1b[1m\x1b[35m  v3.1.4 · 热路径回归（宿主模态延迟扫描 / 玻璃缓存）       \x1b[0m');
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
        && typeof window.NVUI.syncGlassFallback === 'function');
    if (!ready) {
        console.error('[FATAL] NVUI 未加载');
        await browser.close();
        await sandbox.close();
        process.exit(1);
    }

    await page.evaluate(() => {
        window.__wait = (ms) => new Promise((r) => setTimeout(r, ms));
        window.__panel = NVUI.createPanel({ id: 'v314-host', title: '热路径', persist: false });
        window.__panel.open();
    });
    await page.waitForFunction(() => {
        const layer = document.querySelector('dialog.nvui-tl');
        return !!(layer && window.__panel.overlay.hidden === false);
    }, null, { timeout: 3000 });

    // ------------------------------------------------------------------ H1
    let h1Pass = false;
    let h1Detail = '';
    try {
        const t0 = Date.now();
        await page.evaluate(() => {
            const wrap = document.createElement('div');
            wrap.id = 'nested-host-wrap';
            const dlg = document.createElement('dialog');
            dlg.id = 'nested-host';
            dlg.innerHTML = '<button type="button">host</button>';
            wrap.appendChild(dlg);
            document.body.appendChild(wrap);
            dlg.showModal();
        });
        await page.waitForFunction(() => {
            const layer = document.querySelector('dialog.nvui-tl');
            return !!(layer && layer.classList.contains('is-host-modal'));
        }, null, { timeout: 2000 });
        h1Pass = true;
        h1Detail = 'nested host dialog degraded within deferred scan';
        record('H1', '嵌套宿主 dialog：下一帧合并扫描后仍触发 .is-host-modal', h1Pass, h1Detail, Date.now() - t0);
    } catch (err) {
        record('H1', '嵌套宿主 dialog：下一帧合并扫描后仍触发 .is-host-modal', false, String(err && err.message), 0);
    }

    // ------------------------------------------------------------------ H2
    await page.evaluate(() => {
        const wrap = document.getElementById('nested-host-wrap');
        if (wrap) wrap.remove();
    });
    let h2Pass = false;
    try {
        const t0 = Date.now();
        await page.waitForFunction(() => {
            const layer = document.querySelector('dialog.nvui-tl');
            return !!(layer && !layer.classList.contains('is-host-modal'));
        }, null, { timeout: 2000 });
        h2Pass = true;
        record('H2', '移除含宿主 dialog 的容器后，载体降级态恢复', h2Pass,
            'is-host-modal removed', Date.now() - t0);
    } catch (err) {
        record('H2', '移除含宿主 dialog 的容器后，载体降级态恢复', false, String(err && err.message), 0);
    }

    // ------------------------------------------------------------------ H3
    const h3 = await page.evaluate(async () => {
        NVUI.syncGlassFallback();
        const orig = window.getComputedStyle;
        let calls = 0;
        window.getComputedStyle = function () {
            calls += 1;
            return orig.apply(window, arguments);
        };
        try {
            for (let i = 0; i < 20; i++) NVUI.syncGlassFallback();
            const cachedCalls = calls;
            NVUI.invalidateTokenCache();
            NVUI.syncGlassFallback();
            const afterInvalidateCalls = calls - cachedCalls;
            return {
                cachedCalls: cachedCalls,
                afterInvalidateCalls: afterInvalidateCalls,
            };
        } finally {
            window.getComputedStyle = orig;
        }
    });
    record('H3', '玻璃 CSS 就绪缓存：连续 syncGlassFallback 不再读 getComputedStyle，invalidateTokenCache 可重置',
        h3.cachedCalls === 0 && h3.afterInvalidateCalls > 0,
        JSON.stringify(h3), 0);

    await page.evaluate(() => {
        if (window.__panel) { window.__panel.close(); window.__panel.destroy(); }
    });
    await new Promise((r) => setTimeout(r, 200));

    // ------------------------------------------------------------------ H4
    record('H4', '全程 0 pageerror / 0 console error',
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
