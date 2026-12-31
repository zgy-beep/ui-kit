/**
 * v3.5.2 全面审查收口 · 健壮性行为回归
 * ---------------------------------------------------------------------------
 * B2 showToast type 白名单：'closing' 等非法值不再注入 className（此前
 *   'is-closing' 会让 dismiss 守卫永远命中、吐司永不消失；Symbol 抛 TypeError）。
 * B3 Symbol 入参防护：id / placeholder / toast 文案 / 焦点选择器 / 玻璃模式
 *   传 Symbol 不抛错，按空串 / 中性默认降级。
 * B1 挂载失败回收：mountNode.appendChild 抛错时 createPanel 返回 null
 *   且已创建的子系统（glassCtl 的 MQ 监听、scrollFade 的 observer）被回收 ——
 *   至少验证「不抛错 + 返回 null + 不留 DOM 残骸」。
 * C9 进度条 scaleX 载体：setValue 写 transform 而非 width（aria 与可视值同步）。
 *
 * 运行：node test/v352-robustness.spec.js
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
    <title>NVUI v3.5.2 robustness</title>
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
    console.log('\x1b[1m\x1b[35m  v3.5.2 · 健壮性回归（toast 白名单 / Symbol / 挂载失败）      \x1b[0m');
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
        /* R6 场景本身会触发 kit 的 error 级日志（挂载失败被内部吸收并显式报告），属预期 */
        if (/面板挂载失败/.test(m.text())) return;
        consoleErrors.push(m.text());
    });

    await page.goto(sandbox.url, { waitUntil: 'domcontentloaded' });

    const ready = await page.evaluate(() => typeof window.NVUI === 'object'
        && window.NVUI !== null && typeof window.NVUI.createPanel === 'function'
        && typeof window.NVUI.showToast === 'function');
    if (!ready) {
        console.error('[FATAL] NVUI 未加载');
        await browser.close();
        await sandbox.close();
        process.exit(1);
    }

    await page.evaluate(() => {
        window.__wait = (ms) => new Promise((r) => setTimeout(r, ms));
        /* data-nvui-fade 由 rAF 更新：无头页面偶发调度延迟，按「达到预期值或超时」轮询 */
        window.__waitFade = (body, timeout) => new Promise((resolve) => {
            const t0 = performance.now();
            (function check() {
                const v = body.getAttribute('data-nvui-fade');
                if (v || performance.now() - t0 >= timeout) resolve(v);
                else setTimeout(check, 40);
            })();
        });
        /* 吐司层挂载点：挂在可见容器里 */
        window.__toastHost = document.createElement('div');
        window.__toastHost.style.cssText = 'position:fixed;left:0;top:0;width:420px;z-index:1;';
        document.body.appendChild(window.__toastHost);
        /* 统一清理：面板 / 吐司全拆 */
        window.__cleanupAll = () => {
            if (window.__panels) {
                window.__panels.forEach((p) => { try { p.destroy(); } catch (err) { /* 忽略 */ } });
            }
            window.__panels = [];
            document.querySelectorAll('.nvui-toast-stack .nvui-toast').forEach((t) => {
                if (t.parentNode) t.parentNode.removeChild(t);
            });
        };
        window.__panels = [];
    });

    const run = async (id, name, fn) => {
        const t0 = Date.now();
        try {
            const res = await page.evaluate(fn);
            record(id, name, res && res.pass, res && res.detail, Date.now() - t0);
            return !!(res && res.pass);
        } catch (err) {
            record(id, name, false, '抛错: ' + (err && err.message), Date.now() - t0);
            return false;
        }
    };

    // ---------------------------------------------------------------- R1
    await run('R1', 'B2: 合法 type 正常着色（success/warn/danger/info）', () => {
        const out = {};
        ['success', 'warn', 'danger', 'info'].forEach((t) => {
            const el = NVUI.showToast({ message: 'R1-' + t, type: t, duration: 60000 }).element;
            out[t] = el ? el.className : null;
            if (el && el.parentNode) el.parentNode.removeChild(el);
        });
        return {
            pass: /is-success/.test(out.success) && /is-warn/.test(out.warn)
                && /is-danger/.test(out.danger) && out.info === 'nvui-toast',
            detail: JSON.stringify(out),
        };
    });

    // ---------------------------------------------------------------- R2
    await run('R2', 'B2: type=closing 不注入 is-closing（dismiss 不再被卡死）', () => {
        const el = NVUI.showToast({ message: 'R2-closing', type: 'closing', duration: 60000 }).element;
        const cls = el ? el.className : null;
        if (el && el.parentNode) el.parentNode.removeChild(el);
        return {
            pass: cls === 'nvui-toast',
            detail: JSON.stringify({ cls }),
        };
    });

    // ---------------------------------------------------------------- R3
    await run('R3', 'B2: 非法 type 回退中性 + Symbol type 不抛错', () => {
        const el = NVUI.showToast({ message: 'R3-weird', type: 'hacker;}', duration: 60000 }).element;
        const cls = el ? el.className : null;
        if (el && el.parentNode) el.parentNode.removeChild(el);
        let symbolCls = 'throw';
        try {
            const el2 = NVUI.showToast({ message: 'R3-symbol', type: Symbol('success'), duration: 60000 }).element;
            symbolCls = el2 ? el2.className : null;
            if (el2 && el2.parentNode) el2.parentNode.removeChild(el2);
        } catch (err) { /* 保持 throw */ }
        return {
            pass: cls === 'nvui-toast' && symbolCls === 'nvui-toast',
            detail: JSON.stringify({ cls, symbolCls }),
        };
    });

    // ---------------------------------------------------------------- R4
    await run('R4', 'B3: Symbol message 不抛错，吐司渲染为空文案', () => {
        let cls = 'throw';
        try {
            const el = NVUI.showToast({ message: Symbol('x'), duration: 60000 }).element;
            cls = el ? el.className : null;
            const text = el ? el.querySelector('span') : null;
            const ok = cls === 'nvui-toast' && text && text.textContent === '';
            if (el && el.parentNode) el.parentNode.removeChild(el);
            return { pass: ok, detail: JSON.stringify({ cls, text: text && text.textContent }) };
        } catch (err) {
            return { pass: false, detail: 'throw: ' + err.message };
        }
    });

    // ---------------------------------------------------------------- R5
    await run('R5', 'B3: Symbol 入参全通道降级（panel id / input placeholder / focusFallback / glass）', () => {
        const out = {};
        try {
            const p = NVUI.createPanel({ id: Symbol('id'), title: 'R5', persist: false, glass: Symbol('force') });
            out.panelId = p ? 'created' : 'null';
            if (p) { window.__panels.push(p); p.destroy(); out.destroyed = true; }
        } catch (err) { out.panelErr = err.message; }
        try {
            const input = NVUI.inputRow({ label: 'R5', placeholder: Symbol('ph') });
            const inputEl = input.querySelector('input');
            out.placeholder = inputEl ? String(inputEl.placeholder) : 'no-input';
        } catch (err) { out.inputErr = err.message; }
        try {
            const p2 = NVUI.createPanel({ id: 'r5-focus', title: 'R5b', persist: false, focusFallback: Symbol('#x') });
            window.__panels.push(p2);
            p2.open();
            p2.close();
            p2.destroy();
            out.focus = 'ok';
        } catch (err) { out.focusErr = err.message; }
        return {
            pass: !out.panelErr && !out.inputErr && !out.focusErr && out.destroyed === true
                && out.placeholder === '',
            detail: JSON.stringify(out),
        };
    });

    // ---------------------------------------------------------------- R6
    await run('R6', 'B1: mount.appendChild 抛错 → 返回 null、不抛错、无 DOM 残骸', () => {
        const beforeDialogs = document.querySelectorAll('dialog.nvui-tl').length;
        const rogueMount = {
            appendChild: function () { throw new Error('host rejected appendChild'); },
        };
        let returned = 'throw';
        try {
            returned = NVUI.createPanel({ id: 'r6-mount', title: 'R6', persist: false, mount: rogueMount });
        } catch (err) { returned = 'throw: ' + err.message; }
        const afterDialogs = document.querySelectorAll('dialog.nvui-tl').length;
        return {
            pass: returned === null && afterDialogs === beforeDialogs,
            detail: JSON.stringify({ returned, beforeDialogs, afterDialogs }),
        };
    });

    // ---------------------------------------------------------------- R7
    await run('R7', 'B6: clearLayoutState(Symbol/空串) 不抛错、不触碰存储；合法 id 走 delete', () => {
        let setCalls = 0;
        let deleteCalls = 0;
        const deletedKeys = [];
        const storage = {
            get: function () { return null; },
            set: function () { setCalls++; },
            delete: function (k) { deleteCalls++; deletedKeys.push(String(k)); },
        };
        try {
            NVUI.clearLayoutState(Symbol('x'), storage);
            NVUI.clearLayoutState('', storage);
            NVUI.clearLayoutState('r7-panel', storage);
            return {
                pass: setCalls === 0 && deleteCalls === 1
                    && deletedKeys[0] === 'nvui_state_r7-panel',
                detail: JSON.stringify({ setCalls, deleteCalls, deletedKeys }),
            };
        } catch (err) {
            return { pass: false, detail: 'throw: ' + err.message };
        }
    });

    // ---------------------------------------------------------------- R8
    await run('R8', 'C9: progress.setValue 写 transform:scaleX 且 aria 同步', () => {
        const track = NVUI.progress({ value: 10, label: 'R8' });
        track.setValue(66);
        const bar = track.querySelector('.nvui-progress-bar');
        return {
            pass: bar.style.transform === 'scaleX(0.66)' && bar.style.width === ''
                && track.getAttribute('aria-valuenow') === '66',
            detail: JSON.stringify({ transform: bar.style.transform, width: bar.style.width }),
        };
    });

    // ---------------------------------------------------------------- R9
    await run('R9', 'B4: 运行期 addNode 后滚动渐隐重算（追加内容触发 sync）', () => {
        const p = NVUI.createPanel({ id: 'r9-append', title: 'R9', persist: false });
        window.__panels.push(p);
        p.open();
        p.addNode('main', document.createElement('div'));
        for (let i = 0; i < 80; i++) {
            const d = document.createElement('div');
            d.textContent = 'R9 段落 ' + i;
            p.addNode('main', d);
        }
        return window.__waitFade(p.body, 2000).then((fade) => {
            const detail = {
                fade,
                children: p.body.children.length,
                scrollH: p.body.scrollHeight,
                clientH: p.body.clientHeight,
                open: p.dialog ? p.dialog.open : null,
                hidden: p.overlay ? p.overlay.hidden : null,
            };
            const ok = (fade === 'bottom' || fade === 'both')
                && detail.scrollH > detail.clientH;
            p.destroy();
            return { pass: ok, detail: JSON.stringify(detail) };
        });
    });

    // ---------------------------------------------------------------- F
    await page.evaluate(() => window.__cleanupAll());
    await page.evaluate(() => window.__wait(120));
    record('F', '全程 0 pageerror / 0 console error',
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
