/**
 * v3.1.3 层叠回归：force 玻璃 / 浅色主题 / 移动端 的互相覆盖
 * ---------------------------------------------------------------------------
 * 修复前：
 *   - `dialog.nvui-tl[data-nvui-glass="force"] .nvui-panel`（含 !important）
 *     把浅色主题的玻璃底和模糊全部压回深色桌面配方；
 *   - 浅色主题类只写了后代选择器，加在 dialog 自身上时不命中；
 *   - 移动端 `@media (max-width: 600px)` 的降档规则权重低于浅色主题规则，
 *     且 force 的 !important 直接跳过降档。
 *
 * 验收（真实计算样式）：
 *   T1  桌面深色 + force：backdrop-filter 走深色 force 配方（brightness 1.12）
 *   T2  浅色类在 dialog 自身 + force：走浅色配方（brightness 1.05），overlay 底色变浅
 *   T3  浅色类在祖先 body + force：同样走浅色配方
 *   T4  移动端 + 深色 + force：降档（brightness 1.08），不再 1.12
 *   T5  移动端 + 浅色 + force：降档优先于浅色桌面配方（1.08）
 *   T6  移动端 + 浅色 + 非 force：浅色规则也降档（1.08）
 *   T7  全程 0 pageerror / 0 console error
 *
 * 运行：node test/v313-theme-glass.spec.js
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
    <title>NVUI v3.1.3 theme / glass cascade</title>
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
    console.log('\x1b[1m\x1b[35m  v3.1.3 · force / 浅色 / 移动端 层叠覆盖                 \x1b[0m');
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

    await page.emulateMedia({ colorScheme: 'dark' });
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
        window.__panel = NVUI.createPanel({
            id: 'v313-glass', title: '层叠测试', glass: 'force', persist: false,
        });
        window.__panel.open();
        window.__read = () => {
            const p = window.__panel;
            const dialog = p.panel.closest('dialog');
            const overlay = p.panel.parentElement;
            const cs = getComputedStyle(p.panel);
            const oscs = getComputedStyle(overlay);
            return {
                glass: dialog.getAttribute('data-nvui-glass'),
                filter: cs.backdropFilter || cs.webkitBackdropFilter || '',
                overlayBg: oscs.backgroundColor,
                bodyLight: document.body.classList.contains('nvui-theme-light'),
                dialogLight: dialog.classList.contains('nvui-theme-light'),
                mqMobile: window.matchMedia('(max-width: 600px)').matches,
            };
        };
    });
    await page.waitForTimeout(250);

    const run = async (id, name, fn) => {
        const t0 = Date.now();
        try {
            const res = await page.evaluate(fn);
            record(id, name, res && res.pass, res && res.detail, Date.now() - t0);
        } catch (err) {
            record(id, name, false, '抛错: ' + (err && err.message), Date.now() - t0);
        }
    };

    // ------------------------------------------------------------------ T1
    let darkOverlay = null;
    await run('T1', '桌面深色 + force：backdrop-filter 走深色 force 配方（brightness 1.12）', () => {
        const r = window.__read();
        window.__darkOverlay = r.overlayBg;
        return {
            pass: r.glass === 'force' && /brightness\(1\.12\)/.test(r.filter)
                && !/brightness\(1\.05\)/.test(r.filter) && !/brightness\(1\.08\)/.test(r.filter),
            detail: JSON.stringify(r),
        };
    });
    darkOverlay = await page.evaluate(() => window.__darkOverlay);

    // ------------------------------------------------------------------ T2
    await run('T2', '浅色类在 dialog 自身 + force：走浅色配方（brightness 1.05）且 overlay 底色变浅', () => {
        const p = window.__panel;
        const dialog = p.panel.closest('dialog');
        dialog.classList.add('nvui-theme-light');
        const r = window.__read();
        dialog.classList.remove('nvui-theme-light');
        return {
            pass: r.dialogLight === true && /brightness\(1\.05\)/.test(r.filter)
                && !/brightness\(1\.12\)/.test(r.filter)
                && r.overlayBg !== window.__darkOverlay,
            detail: JSON.stringify({ ...r, dialogLight: r.dialogLight, darkOverlay: window.__darkOverlay }),
        };
    });

    // ------------------------------------------------------------------ T3
    await run('T3', '浅色类在祖先 body + force：同样走浅色配方（brightness 1.05）', () => {
        document.body.classList.add('nvui-theme-light');
        const r = window.__read();
        document.body.classList.remove('nvui-theme-light');
        return {
            pass: r.bodyLight === true && /brightness\(1\.05\)/.test(r.filter)
                && !/brightness\(1\.12\)/.test(r.filter),
            detail: JSON.stringify(r),
        };
    });

    // ------------------------------------------------------------------ T4
    await page.setViewportSize({ width: 500, height: 800 });
    await page.waitForTimeout(120);
    await run('T4', '移动端 + 深色 + force：降档为 brightness 1.08（不再 1.12）', () => {
        const r = window.__read();
        return {
            pass: r.mqMobile === true && r.glass === 'force'
                && /brightness\(1\.08\)/.test(r.filter)
                && !/brightness\(1\.12\)/.test(r.filter),
            detail: JSON.stringify(r),
        };
    });

    // ------------------------------------------------------------------ T5
    await run('T5', '移动端 + 浅色 + force：降档优先于浅色桌面配方（1.08）', () => {
        document.body.classList.add('nvui-theme-light');
        const r = window.__read();
        document.body.classList.remove('nvui-theme-light');
        return {
            pass: r.mqMobile === true && /brightness\(1\.08\)/.test(r.filter)
                && !/brightness\(1\.05\)/.test(r.filter) && !/brightness\(1\.12\)/.test(r.filter),
            detail: JSON.stringify(r),
        };
    });

    // ------------------------------------------------------------------ T6
    await run('T6', '移动端 + 浅色 + 非 force：浅色规则同样降档（1.08）', () => {
        const p = window.__panel;
        p.setGlassMode('auto');
        document.body.classList.add('nvui-theme-light');
        const r = window.__read();
        document.body.classList.remove('nvui-theme-light');
        p.setGlassMode('force');
        return {
            pass: r.glass === 'auto' && r.mqMobile === true
                && /brightness\(1\.08\)/.test(r.filter)
                && !/brightness\(1\.05\)/.test(r.filter),
            detail: JSON.stringify(r),
        };
    });

    await page.setViewportSize({ width: 1280, height: 860 });
    await page.waitForTimeout(120);

    // ------------------------------------------------------------------ T7
    await new Promise((r) => setTimeout(r, 200));
    record('T7', '全程 0 pageerror / 0 console error',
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
