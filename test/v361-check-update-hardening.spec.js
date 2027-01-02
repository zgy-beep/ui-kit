/**
 * v3.6.1 checkUpdate 加固回归
 * ---------------------------------------------------------------------------
 * 覆盖审查 F1-F4/F13/F15 与 F9/F10：
 *   H1  stop() 连同在途请求一起收场：不再触发 onUpdate / onResult / 胶囊
 *   H2  single-flight：interval 轮询 + 手动 check() 并发只发一次网络请求
 *   H3  无 AbortController 环境下 timeout 兜底仍生效（Promise 计时器）
 *   H4  manifestUrl 协议白名单收紧为 http(s)（ftp / file / 协议相对 → bad-url 零请求）
 *   H5  manifest.url 非 http(s) 时被剥掉（result.url === ''）
 *   H6  panel 销毁后在途检查完成不向游离节点写胶囊
 *   H7  warnOnce 按 manifestUrl 区分：不同 URL 的实例各自首错都打 warn
 *   H8  showUpdate ariaLabel 传 Symbol 时回退默认文案（aria-label 恒非空）
 *   H9  bottomNav 项 label/key 均空时 aria-label 回退「标签」
 *   F   全程 0 pageerror / 0 console error（checkUpdate 预期日志除外）
 *
 * 运行：node test/v361-check-update-hardening.spec.js
 */

'use strict';

const fs = require('fs');
const path = require('path');
const http = require('http');

const browserDeps = require('../scripts/resolve-browser');
const { chromium } = browserDeps.requirePlaywright();

const KIT_ROOT = path.resolve(__dirname, '..');
const CHROME_PATH = browserDeps.requireChrome();

const MANIFESTS = {
    '/newer.json': JSON.stringify({ version: '9.9.9', url: 'https://example.com/release', label: '新版!' }),
    '/newer-badurl.json': JSON.stringify({ version: '9.9.9', url: 'file:///etc/passwd' }),
    '/bad.json': '{not-json',
    '/bad2.json': '{also-not-json',
};

/* 慢端点：/slow.json 延迟 320ms、/slow2.json 延迟 220ms，其余同 v360 spec */
const SLOW_MS = { '/slow.json': 320, '/slow2.json': 220 };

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
    <title>NVUI v3.6.1 checkUpdate hardening</title>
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
            if (MANIFESTS[url]) {
                res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
                res.end(MANIFESTS[url]);
                return;
            }
            if (SLOW_MS[url]) {
                setTimeout(() => {
                    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
                    res.end(JSON.stringify({ version: '9.9.9' }));
                }, SLOW_MS[url]);
                return;
            }
            const map = { '/tokens.css': 'text/css', '/components.css': 'text/css', '/nvui-api.js': 'application/javascript' };
            if (map[url]) {
                res.writeHead(200, { 'Content-Type': map[url] + '; charset=utf-8' });
                res.end(fs.readFileSync(path.join(KIT_ROOT, url.slice(1))));
            } else {
                res.writeHead(404, { 'Content-Type': 'application/json' });
                res.end('{}');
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
    console.log('\x1b[1m\x1b[35m  v3.6.1 · checkUpdate 加固回归                            \x1b[0m');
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
    const consoleWarns = [];
    page.on('pageerror', (e) => pageErrors.push(String(e && e.message)));
    page.on('console', (m) => {
        if (/favicon/i.test(m.text())) return;
        /* 坏清单 / 404 等场景会触发 kit 的 checkUpdate 日志，属预期 */
        if (/checkUpdate/.test(m.text())) {
            if (m.type() === 'warning') consoleWarns.push(m.text());
            else if (m.type() === 'error') consoleErrors.push(m.text());
            return;
        }
        if (m.type() === 'error') consoleErrors.push(m.text());
    });

    await page.goto(sandbox.url, { waitUntil: 'domcontentloaded' });

    const ready = await page.evaluate(() => typeof window.NVUI === 'object'
        && window.NVUI !== null && typeof window.NVUI.checkUpdate === 'function');
    if (!ready) {
        console.error('[FATAL] NVUI 未加载或 checkUpdate 缺失');
        await browser.close();
        await sandbox.close();
        process.exit(1);
    }

    await page.evaluate(() => {
        window.__cleanupAll = () => {
            if (window.__panels) window.__panels.forEach((p) => { try { p.destroy(); } catch (err) { /* 忽略 */ } });
            window.__panels = [];
            if (window.__updaters) window.__updaters.forEach((u) => { try { u.stop(); } catch (err) { /* 忽略 */ } });
            window.__updaters = [];
        };
        window.__panels = [];
        window.__updaters = [];
        window.__mkPanel = (id) => {
            const p = NVUI.createPanel({ id: id, title: '加固回归', persist: false, tabs: [{ key: 'main', label: '主区' }] });
            window.__panels.push(p);
            p.open();
            return p;
        };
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

    // ---------------------------------------------------------------- H1
    await run('H1', 'stop() 连同在途请求一起收场：不触发 onUpdate / onResult', () => {
        window.__cleanupAll();
        const events = [];
        const u = NVUI.checkUpdate({
            manifestUrl: '/slow.json',
            onUpdate: (r) => events.push('update'),
            onResult: () => events.push('result'),
        });
        window.__updaters.push(u);
        const pending = u.check();
        u.stop();
        return pending.then((r) => {
            return new Promise((resolve) => setTimeout(() => resolve({
                pass: r.reason === 'stopped' && events.length === 0,
                detail: JSON.stringify({ r, events }),
            }), 450));
        });
    });

    // ---------------------------------------------------------------- H2
    await run('H2', 'single-flight：并发 check() 只发一次网络请求、onResult 只回调一次', () => {
        window.__cleanupAll();
        const seen = [];
        const u = NVUI.checkUpdate({
            manifestUrl: '/slow2.json',
            interval: 50,
            onResult: (r) => seen.push(r.latest),
        });
        window.__updaters.push(u);
        const c1 = u.check();
        const c2 = u.check();
        return Promise.all([c1, c2]).then(() => new Promise((resolve) => setTimeout(() => resolve({
            pass: seen.length === 1 && seen[0] === '9.9.9',
            detail: JSON.stringify({ onResultCount: seen.length, seen }),
        }), 100)));
    });

    // ---------------------------------------------------------------- H3
    await run('H3', '无 AbortController 环境：timeout 计时器兜底仍生效', () => {
        window.__cleanupAll();
        const origAC = window.AbortController;
        window.AbortController = undefined;
        const origFetch = window.fetch;
        window.fetch = () => new Promise(() => { /* 永不 resolve，模拟悬挂 */ });
        const t0 = Date.now();
        const u = NVUI.checkUpdate({ manifestUrl: '/newer.json', timeout: 120, onError: () => {} });
        window.__updaters.push(u);
        return u.check().then((r) => {
            window.fetch = origFetch;
            if (origAC === undefined) delete window.AbortController; else window.AbortController = origAC;
            const elapsed = Date.now() - t0;
            return {
                pass: r.reason === 'error' && elapsed < 3000,
                detail: JSON.stringify({ reason: r.reason, error: r.error, elapsed }),
            };
        });
    });

    // ---------------------------------------------------------------- H4
    await run('H4', '协议白名单：ftp / file / 协议相对 → bad-url 零请求；http(s) 放行', () => {
        window.__cleanupAll();
        const calls = [];
        const origFetch = window.fetch;
        window.fetch = function (url) { calls.push(String(url)); return origFetch.apply(this, arguments); };
        const bad = ['ftp://x/v.json', 'file:///x/v.json', '//host/v.json', 'intent:#update'];
        const resultsBad = [];
        let chain = Promise.resolve();
        bad.forEach((u) => {
            chain = chain.then(() => {
                const c = NVUI.checkUpdate({ manifestUrl: u, onError: () => {} });
                window.__updaters.push(c);
                return c.check().then((r) => resultsBad.push(r.reason));
            });
        });
        return chain.then(() => {
            const callsAfterBad = calls.length;
            const good = NVUI.checkUpdate({ manifestUrl: window.location.origin + '/newer.json' });
            window.__updaters.push(good);
            return good.check().then((rGood) => {
                window.fetch = origFetch;
                return {
                    pass: resultsBad.every((x) => x === 'bad-url') && callsAfterBad === 0
                        && rGood.checked === true && rGood.updateAvailable === true,
                    detail: JSON.stringify({ resultsBad, callsAfterBad, goodReason: rGood.reason }),
                };
            });
        });
    });

    // ---------------------------------------------------------------- H5
    await run('H5', 'manifest.url 非 http(s) 被剥掉：result.url 为空串', () => {
        window.__cleanupAll();
        const u = NVUI.checkUpdate({ manifestUrl: '/newer-badurl.json' });
        window.__updaters.push(u);
        return u.check().then((r) => ({
            pass: r.checked === true && r.updateAvailable === true && r.url === '',
            detail: JSON.stringify(r),
        }));
    });

    // ---------------------------------------------------------------- H6
    await run('H6', 'panel 销毁后在途检查完成：不向游离节点写胶囊', () => {
        window.__cleanupAll();
        const p = window.__mkPanel('h6-panel');
        const u = NVUI.checkUpdate({ manifestUrl: '/slow.json', panel: p });
        window.__updaters.push(u);
        p.destroy();
        return new Promise((resolve) => setTimeout(() => {
            const pills = document.querySelectorAll('.nvui-update-pill');
            resolve({
                pass: pills.length === 0,
                detail: JSON.stringify({ pills: pills.length }),
            });
        }, 450));
    });

    // ---------------------------------------------------------------- H7
    {
        const t0 = Date.now();
        await page.evaluate(() => {
            window.__cleanupAll();
            const u1 = NVUI.checkUpdate({ manifestUrl: '/bad.json', onError: () => {} });
            const u2 = NVUI.checkUpdate({ manifestUrl: '/bad2.json', onError: () => {} });
            window.__updaters.push(u1);
            window.__updaters.push(u2);
            return Promise.all([u1.check(), u2.check()]).then(() => 'done');
        });
        /* warn 经 playwright console 事件异步到达 Node 侧，让出一小段再统计 */
        await new Promise((r) => setTimeout(r, 200));
        /* 两个不同 URL 的实例各打一条「检查失败」warn（此前全局共享 key 只有一条） */
        const warnFailures = consoleWarns.filter((t) => t.indexOf('检查失败') !== -1).length;
        record('H7', 'warnOnce 按 manifestUrl 区分：不同实例首错各自打 warn',
            warnFailures >= 2, JSON.stringify({ warnFailures, warns: consoleWarns }), Date.now() - t0);
    }

    // ---------------------------------------------------------------- H8
    await run('H8', 'showUpdate ariaLabel 传 Symbol：回退默认文案，aria-label 恒非空', () => {
        window.__cleanupAll();
        const p = window.__mkPanel('h8-panel');
        p.showUpdate({ version: '9.9.9', ariaLabel: Symbol('x') });
        const pill = p.panel.querySelector('.nvui-update-pill');
        const aria = pill ? (pill.getAttribute('aria-label') || '') : '';
        return {
            pass: !!pill && aria.length > 0 && aria.indexOf('9.9.9') !== -1,
            detail: JSON.stringify({ pill: !!pill, aria }),
        };
    });

    // ---------------------------------------------------------------- H9
    await run('H9', 'bottomNav 项 label/key 均空：aria-label 回退「标签」', () => {
        window.__cleanupAll();
        const p = NVUI.createPanel({
            id: 'h9-panel', title: '空键', persist: false,
            tabs: [{ key: '', label: '' }, { key: 'b', label: '乙' }],
        });
        window.__panels.push(p);
        p.open();
        const btns = p.bottomNav ? Array.from(p.bottomNav.querySelectorAll('.nvui-bottom-nav-item')) : [];
        const empty = btns.length ? (btns[0].getAttribute('aria-label') || '') : '';
        return {
            pass: btns.length >= 2 && empty === '标签',
            detail: JSON.stringify({ count: btns.length, firstAria: empty }),
        };
    });

    // ---------------------------------------------------------------- F
    await page.evaluate(() => window.__cleanupAll());
    await new Promise((r) => setTimeout(r, 120));
    record('F', '全程 0 pageerror / 0 console error（checkUpdate 预期日志除外）',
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
