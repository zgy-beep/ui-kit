/**
 * 性能基线：面板生命周期 / 玻璃同步热路径 / 宿主模态观察器变更流
 * ---------------------------------------------------------------------------
 * 目标：给运行时热路径一个可重复的数字基线，防后续改动把「打开面板」「宿主
 * 聊天区 DOM 增删」等高频路径拖慢。判定指标取 3 轮中位数，阈值留足余量，
 * 避免无头环境抖动误报；精确数字连同阈值一起打印，便于人工对比。
 *
 *   P0  4 资产 gzip 体积预算断言（超预算即 FAIL，v3.6.1 起有牙齿）
 *   P1  面板 create / open / close / destroy ×50 中位耗时
 *   P2  syncGlassFallback() ×400（含 body 样式失效）中位耗时
 *   P3  宿主模态观察器：300 批 ×20 子节点 append/remove 相对无观察器基线的开销
 *   P4  15 个面板依次 open / close 的中位耗时
 *   P5  全程 0 pageerror / 0 console error
 *
 * 运行：node test/perf.spec.js
 */

'use strict';

const fs = require('fs');
const path = require('path');
const http = require('http');
const zlib = require('zlib');

const browserDeps = require('../scripts/resolve-browser');
const { chromium } = browserDeps.requirePlaywright();

const KIT_ROOT = path.resolve(__dirname, '..');
const CHROME_PATH = browserDeps.requireChrome();

const ASSETS = {
    'nvui-api.js': { gzipBudget: 72 * 1024 },
    'components.css': { gzipBudget: 28 * 1024 },
    'tokens.css': { gzipBudget: 8 * 1024 },
};

/* 阈值（毫秒）：基于本机基线的宽松上限，只拦数量级回退，不卡微秒抖动 */
const BUDGET_MS = {
    lifecycle50: 3000,
    glassSync2000: 1200,
    mutationDelta: 1200,
    multiPanels: 1200,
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
    <title>NVUI perf baseline</title>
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
            if (url === '/tokens.css') filePath = path.join(KIT_ROOT, 'tokens.css'), mimeType = 'text/css';
            else if (url === '/components.css') filePath = path.join(KIT_ROOT, 'components.css'), mimeType = 'text/css';
            else if (url === '/nvui-api.js') filePath = path.join(KIT_ROOT, 'nvui-api.js'), mimeType = 'application/javascript';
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

function assetSizes() {
    const out = {};
    for (const name of Object.keys(ASSETS)) {
        const raw = fs.readFileSync(path.join(KIT_ROOT, name));
        out[name] = { raw: raw.length, gzip: zlib.gzipSync(raw).length, budget: ASSETS[name].gzipBudget };
    }
    return out;
}

(async () => {
    console.log('\x1b[1m\x1b[35m============================================================\x1b[0m');
    console.log('\x1b[1m\x1b[35m  性能基线 · 生命周期 / 玻璃同步 / 宿主变更流             \x1b[0m');
    console.log('\x1b[1m\x1b[35m============================================================\x1b[0m\n');

    for (const k of ['http_proxy', 'https_proxy', 'HTTP_PROXY', 'HTTPS_PROXY', 'ALL_PROXY', 'all_proxy']) {
        delete process.env[k];
    }
    process.env.NO_PROXY = '*';

    const sizes = assetSizes();
    console.log('\x1b[90m资产体积（gzip / 预算）：' + Object.entries(sizes).map(([n, s]) =>
        `${n}=${(s.gzip / 1024).toFixed(1)}KB/${(s.budget / 1024).toFixed(0)}KB`).join('  ') + '\x1b[0m\n');

    /* P0 体积门禁：超预算必须红（v3.6.0 及之前只打印不拦截，属门禁失效） */
    {
        const over = Object.entries(sizes)
            .filter(([n, s]) => s.gzip > s.budget)
            .map(([n, s]) => `${n} ${s.gzip}B > ${s.budget}B (超 ${s.gzip - s.budget}B)`);
        record('P0', '资产 gzip 体积预算（' + Object.keys(sizes).length + ' 项）',
            over.length === 0,
            over.length ? '超标: ' + over.join('; ') : JSON.stringify(Object.fromEntries(
                Object.entries(sizes).map(([n, s]) => [n, s.gzip + '/' + s.budget + 'B']))), 0);
    }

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
        && typeof window.NVUI.createPanel === 'function');
    if (!ready) {
        console.error('[FATAL] NVUI 未加载');
        await browser.close();
        await sandbox.close();
        process.exit(1);
    }

    await page.evaluate(() => {
        window.__median = (arr) => {
            const s = arr.slice().sort((a, b) => a - b);
            return s[Math.floor(s.length / 2)];
        };
        window.__cleanupPanels = () => {
            document.querySelectorAll('dialog.nvui-tl').forEach((d) => d.remove());
            document.querySelectorAll('#probe').forEach((n) => n.replaceChildren());
        };

        window.__benchLifecycle = (rounds, cycles) => {
            const medians = [];
            for (let r = 0; r < rounds; r++) {
                const t0 = performance.now();
                for (let i = 0; i < cycles; i++) {
                    const p = NVUI.createPanel({
                        id: 'perf-life-' + r + '-' + i, title: '性能测试', persist: false,
                    });
                    p.open();
                    p.close();
                    p.destroy();
                }
                medians.push(performance.now() - t0);
                window.__cleanupPanels();
            }
            return { median: window.__median(medians), rounds: medians, cycles };
        };

        window.__benchGlass = (rounds, calls) => {
            const p = NVUI.createPanel({ id: 'perf-glass', title: '玻璃', persist: false });
            p.open();
            NVUI.syncGlassFallback();
            const medians = [];
            for (let r = 0; r < rounds; r++) {
                const t0 = performance.now();
                for (let i = 0; i < calls; i++) {
                    /* 每次改 body 内联变量使样式失效，再调同步入口：未缓存时会被迫重算样式 */
                    document.body.style.setProperty('--nvui-perf-probe', String(i));
                    NVUI.syncGlassFallback();
                }
                medians.push(performance.now() - t0);
            }
            document.body.style.removeProperty('--nvui-perf-probe');
            p.destroy();
            window.__cleanupPanels();
            return { median: window.__median(medians), rounds: medians, calls };
        };

        window.__benchMutations = async (rounds, batches, children) => {
            const host = document.createElement('div');
            host.id = 'perf-mut-host';
            document.body.appendChild(host);
            const addTimes = [];
            const removeTimes = [];
            for (let r = 0; r < rounds; r++) {
                const wrappers = [];
                const t0 = performance.now();
                for (let b = 0; b < batches; b++) {
                    const d = document.createElement('div');
                    d.className = 'mes';
                    for (let c = 0; c < children; c++) {
                        const s = document.createElement('span');
                        s.textContent = 'x';
                        d.appendChild(s);
                    }
                    host.appendChild(d);
                    wrappers.push(d);
                }
                /* 让 MutationObserver 回调在微任务里跑完再停表 */
                await Promise.resolve();
                await Promise.resolve();
                addTimes.push(performance.now() - t0);

                const t1 = performance.now();
                for (let i = 0; i < wrappers.length; i++) wrappers[i].remove();
                await Promise.resolve();
                await Promise.resolve();
                removeTimes.push(performance.now() - t1);
            }
            host.remove();
            return {
                addMedian: window.__median(addTimes),
                removeMedian: window.__median(removeTimes),
                totalMedian: window.__median(addTimes) + window.__median(removeTimes),
                rounds: rounds, batches: batches, children: children,
            };
        };

        window.__benchMulti = (rounds, count) => {
            const medians = [];
            for (let r = 0; r < rounds; r++) {
                const panels = [];
                const t0 = performance.now();
                for (let i = 0; i < count; i++) {
                    const p = NVUI.createPanel({ id: 'perf-multi-' + i, title: '多面板', persist: false });
                    p.open();
                    panels.push(p);
                }
                for (let i = panels.length - 1; i >= 0; i--) {
                    panels[i].close();
                    panels[i].destroy();
                }
                medians.push(performance.now() - t0);
                window.__cleanupPanels();
            }
            return { median: window.__median(medians), rounds: medians, count: count };
        };
    });

    const run = async (id, name, fn, extra) => {
        const t0 = Date.now();
        try {
            const res = await page.evaluate(fn);
            const pass = !extra || extra(res);
            record(id, name, pass, JSON.stringify(res), Date.now() - t0);
            return res;
        } catch (err) {
            record(id, name, false, '抛错: ' + (err && err.message), Date.now() - t0);
            return null;
        }
    };

    /* P3 基线必须在任何 createPanel() 之前取：创建面板会安装宿主模态观察器 */
    const noWatcher = await run('P3a', 'DOM 变更基准（未安装宿主模态观察器）',
        () => window.__benchMutations(3, 250, 25),
        (r) => !!r);

    await run('P1', '面板 create/open/close/destroy ×50 中位耗时 ≤ ' + BUDGET_MS.lifecycle50 + 'ms',
        () => window.__benchLifecycle(3, 50),
        (r) => r && r.median <= BUDGET_MS.lifecycle50);

    await run('P2', 'syncGlassFallback ×2000（含样式失效）中位耗时 ≤ ' + BUDGET_MS.glassSync2000 + 'ms',
        () => window.__benchGlass(3, 2000),
        (r) => r && r.median <= BUDGET_MS.glassSync2000);

    const withObserver = await run('P3b', 'DOM 变更 + 宿主模态观察器（已安装）',
        () => window.__benchMutations(3, 250, 25),
        (r) => !!r);
    if (noWatcher && withObserver) {
        const delta = withObserver.totalMedian - noWatcher.totalMedian;
        const p3Pass = delta <= BUDGET_MS.mutationDelta;
        record('P3c', '宿主模态观察器变更流开销（相对无观察器增量）≤ ' + BUDGET_MS.mutationDelta + 'ms',
            p3Pass, JSON.stringify({
                baseline: noWatcher.totalMedian,
                withObserver: withObserver.totalMedian,
                delta: delta,
                budget: BUDGET_MS.mutationDelta,
            }), 0);
    }

    await run('P4', '15 个并存面板依次 open/close 中位耗时 ≤ ' + BUDGET_MS.multiPanels + 'ms',
        () => window.__benchMulti(3, 15),
        (r) => r && r.median <= BUDGET_MS.multiPanels);

    await new Promise((r) => setTimeout(r, 200));
    record('P5', '全程 0 pageerror / 0 console error',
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
