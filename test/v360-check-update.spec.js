/**
 * v3.6.0 在线更新检查回归：NVUI.checkUpdate(options)
 * ---------------------------------------------------------------------------
 * 约定：kit 不自带更新服务器，manifest 由宿主自托管（{ version, url?, notes?, label? }）；
 * 有新版时联动 panel.showUpdate 胶囊 + onUpdate 回调；坏清单 / 伪协议 / stop 短路不抛错。
 *
 * 运行：node test/v360-check-update.spec.js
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
    '/newer.json': JSON.stringify({ version: '9.9.9', url: 'https://example.com/release', notes: '大更新', label: '新版!' }),
    '/same.json': JSON.stringify({ version: '3.6.0' }),
    '/older.json': JSON.stringify({ version: '1.0.0' }),
    '/bad.json': '{not-json',
    '/noversion.json': JSON.stringify({ url: 'https://example.com' }),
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
    <title>NVUI v3.6.0 checkUpdate</title>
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
    console.log('\x1b[1m\x1b[35m  v3.6.0 · 在线更新检查（checkUpdate）回归                  \x1b[0m');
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
        /* 坏清单 / 404 等 onError 场景本身会触发 kit 的 error 级日志，属预期 */
        if (/checkUpdate/.test(m.text())) return;
        consoleErrors.push(m.text());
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
            const p = NVUI.createPanel({ id: id, title: '更新检查', persist: false, tabs: [{ key: 'main', label: '主区' }] });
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

    // ---------------------------------------------------------------- U1
    await run('U1', '有新版：result.updateAvailable + 胶囊出现 + onUpdate 回调', () => {
        window.__cleanupAll();
        const p = window.__mkPanel('u1-panel');
        const events = [];
        const u = NVUI.checkUpdate({
            manifestUrl: '/newer.json',
            currentVersion: '3.6.0',
            panel: p,
            onUpdate: (r) => events.push('update:' + r.latest),
        });
        window.__updaters.push(u);
        return u.check().then((r) => {
            const pill = p.panel.querySelector('.nvui-update-pill');
            /* 构造时自动首查 + 手动 check() 共两次回调（设计行为）：至少一次、值一致 */
            /* manifest 带 label='新版!' 时胶囊文本显示 label；版本号在 aria-label 里 */
            const pillAria = pill ? (pill.getAttribute('aria-label') || '') : '';
            const okEvents = events.length >= 1 && events.every((e) => e === 'update:9.9.9');
            return {
                pass: r.checked === true && r.updateAvailable === true && r.latest === '9.9.9'
                    && !!pill && pill.textContent === '新版!' && pillAria.indexOf('9.9.9') !== -1
                    && okEvents
                    && r.url === 'https://example.com/release' && r.notes === '大更新',
                detail: JSON.stringify({ r, pill: pill && pill.textContent, pillAria, events }),
            };
        });
    });

    // ---------------------------------------------------------------- U2
    await run('U2', '同版本 / 旧版本：updateAvailable=false，不渲染胶囊', () => {
        window.__cleanupAll();
        const p = window.__mkPanel('u2-panel');
        const u = NVUI.checkUpdate({ manifestUrl: '/same.json', panel: p });
        window.__updaters.push(u);
        return u.check().then((rSame) => {
            const u2 = NVUI.checkUpdate({ manifestUrl: '/older.json', panel: p });
            window.__updaters.push(u2);
            return u2.check().then((rOld) => {
                const pill = p.panel.querySelector('.nvui-update-pill');
                return {
                    pass: rSame.updateAvailable === false && rSame.checked === true
                        && rOld.updateAvailable === false && rOld.checked === true
                        && !pill,
                    detail: JSON.stringify({ rSame, rOld, pill: !!pill }),
                };
            });
        });
    });

    // ---------------------------------------------------------------- U3
    await run('U3', '坏 JSON / 缺 version：checked=false + onError，不抛错', () => {
        window.__cleanupAll();
        const errors = [];
        const u = NVUI.checkUpdate({ manifestUrl: '/bad.json', onError: (e) => errors.push(String(e && e.message)) });
        window.__updaters.push(u);
        return u.check().then((r1) => {
            const u2 = NVUI.checkUpdate({ manifestUrl: '/noversion.json', onError: (e) => errors.push(String(e && e.message)) });
            window.__updaters.push(u2);
            return u2.check().then((r2) => {
                return {
                    pass: r1.checked === false && r1.reason === 'error'
                        && r2.checked === false && r2.reason === 'error'
                        && errors.length >= 2 && errors.every((e) => /bad-json|no-version/.test(e)),
                    detail: JSON.stringify({ r1: r1.reason, r2: r2.reason, errors }),
                };
            });
        });
    });

    // ---------------------------------------------------------------- U4
    await run('U4', '伪协议 manifestUrl：reason=bad-url，不发起网络请求', () => {
        window.__cleanupAll();
        const calls = [];
        const origFetch = window.fetch;
        window.fetch = function (url) { calls.push(String(url)); return origFetch.apply(this, arguments); };
        const u = NVUI.checkUpdate({ manifestUrl: 'javascript:alert(1)', onError: () => {} });
        window.__updaters.push(u);
        return u.check().then((r) => {
            window.fetch = origFetch;
            return {
                pass: r.checked === false && r.reason === 'bad-url' && calls.length === 0,
                detail: JSON.stringify({ r, fetchCalls: calls }),
            };
        });
    });

    // ---------------------------------------------------------------- U5
    await run('U5', 'stop() 短路：之后 check() 返回 reason=stopped', () => {
        window.__cleanupAll();
        const u = NVUI.checkUpdate({ manifestUrl: '/newer.json' });
        u.stop();
        u.stop();
        return u.check().then((r) => ({
            pass: r.checked === false && r.reason === 'stopped' && r.updateAvailable === false,
            detail: JSON.stringify(r),
        }));
    });

    // ---------------------------------------------------------------- U6
    await run('U6', 'interval 轮询：自动首查 + stop 停表 + lastResult 可读', () => {
        window.__cleanupAll();
        const resultsSeen = [];
        const u = NVUI.checkUpdate({
            manifestUrl: '/newer.json',
            currentVersion: '3.6.0',
            interval: 60,
            onResult: (r) => resultsSeen.push(r.updateAvailable),
        });
        window.__updaters.push(u);
        return new Promise((resolve) => setTimeout(() => {
            const ok = resultsSeen.length >= 2 && resultsSeen.every(Boolean)
                && u.lastResult && u.lastResult.latest === '9.9.9';
            u.stop();
            const n = resultsSeen.length;
            setTimeout(() => resolve({
                pass: ok && resultsSeen.length === n,
                detail: JSON.stringify({ seen: resultsSeen, last: u.lastResult && u.lastResult.latest }),
            }), 180);
        }, 200));
    });

    // ---------------------------------------------------------------- U7
    await run('U7', '语义化比对：v 前缀与 pre-release tag 可解析不抛错', () => {
        window.__cleanupAll();
        const u = NVUI.checkUpdate({ manifestUrl: '/newer.json', currentVersion: 'v3.6.0-beta.1' });
        window.__updaters.push(u);
        return u.check().then((r) => ({
            pass: r.checked === true && r.updateAvailable === true && r.current === 'v3.6.0-beta.1',
            detail: JSON.stringify(r),
        }));
    });

    // ---------------------------------------------------------------- F
    await page.evaluate(() => window.__cleanupAll());
    await page.evaluate(() => window.__wait = window.__wait || ((ms) => new Promise((r) => setTimeout(r, ms))));
    await page.evaluate(() => window.__wait(80));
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
