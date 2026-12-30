/**
 * 低端设备 / 多实例玻璃与动效降级实测（任务 #9）
 * ---------------------------------------------------------------------------
 * 目的：补上 README §13.6 明确标注的空白 —— 无 GPU 加速（软件合成）下
 * backdrop-filter、多面板并存与循环动效组合的帧间隔代价。
 *
 * 对照矩阵（每格采样 1200ms rAF 帧间隔，稳态后测量）：
 *   - GPU 默认（硬件加速）
 *   - --disable-gpu + --disable-gpu-compositing（软件合成，近似无 GPU 低端机）
 *   - 软件合成 + CDP CPU 4x 降速（进一步模拟低端 CPU）
 * 页面状态：无面板基线 / 1 面板玻璃 / 5 面板玻璃 / 5 面板 .nvui-solid /
 *           1 面板玻璃 + 滚动边缘 mask + indeterminate 进度 + pulse 动效。
 *
 * 本脚本是**评估探针**，不进任何门禁（结论见 README §13.6 与 CHANGELOG）。
 * 运行：node test/probe/perf-lowend-frames.js
 */

'use strict';

const fs = require('fs');
const path = require('path');
const http = require('http');

const ROOT = path.resolve(__dirname, '..', '..');
const browserDeps = require(path.join(ROOT, 'scripts', 'resolve-browser'));
const { chromium } = browserDeps.requirePlaywright();
const CHROME_PATH = browserDeps.requireChrome();

function startServer() {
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
    <title>NVUI low-end frame probe</title>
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
            const file = path.join(ROOT, hit[0]);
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

const CONFIGS = [
    { key: 'baseline', label: '无面板基线' },
    { key: 'glass1', label: '1 面板 glass' },
    { key: 'glass5', label: '5 面板 glass' },
    { key: 'solid5', label: '5 面板 solid' },
    { key: 'anim', label: '1 面板 glass + mask + 循环动效' },
];

const ENVS = [
    { key: 'gpu', label: 'GPU 默认', args: [], throttle: 1 },
    { key: 'soft', label: '软件合成 (--disable-gpu)', args: ['--disable-gpu', '--disable-gpu-compositing'], throttle: 1 },
    { key: 'soft4x', label: '软件合成 + CPU 4x', args: ['--disable-gpu', '--disable-gpu-compositing'], throttle: 4 },
];

function pct(sorted, p) {
    if (!sorted.length) return 0;
    return sorted[Math.min(sorted.length - 1, Math.floor((sorted.length - 1) * p))];
}

(async () => {
    console.log('\nNVUI low-end frame probe（1200ms rAF 采样；阈值参考 60fps = 16.7ms）\n');

    const sandbox = await startServer();
    const results = [];

    for (const env of ENVS) {
        const browser = await chromium.launch({
            executablePath: CHROME_PATH,
            args: ['--no-sandbox', '--disable-dev-shm-usage'].concat(env.args),
        });
        const context = await browser.newContext({ viewport: { width: 1280, height: 860 } });
        const page = await context.newPage();
        const errors = [];
        page.on('pageerror', (e) => errors.push(String(e && e.message)));

        await page.goto(sandbox.url, { waitUntil: 'domcontentloaded' });
        await page.waitForFunction(() => typeof window.NVUI === 'object' && window.NVUI
            && typeof window.NVUI.createPanel === 'function', null, { timeout: 3000 });

        if (env.throttle > 1) {
            const cdp = await context.newCDPSession(page);
            await cdp.send('Emulation.setCPUThrottlingRate', { rate: env.throttle });
        }

        for (const cfg of CONFIGS) {
            const stats = await page.evaluate(async (key) => {
                document.querySelectorAll('dialog.nvui-tl').forEach((d) => d.remove());
                document.getElementById('probe').replaceChildren();
                const anims = [];

                const makePanel = (i, solid) => {
                    const p = NVUI.createPanel({
                        id: 'lowend-' + key + '-' + i, title: '低端设备', persist: false,
                        tabs: [{ key: 'a', label: '概览' }],
                    });
                    p.open();
                    if (solid) {
                        try { p.setGlassMode('solid'); } catch (e) { p.panel.classList.add('nvui-solid'); }
                    }
                    /* 错开位置，让 5 个面板真实并存合成，而不是完全互相遮挡 */
                    p.dialog.style.transform = 'translate(' + (i * 36) + 'px,' + (i * 24) + 'px)';
                    return p;
                };

                if (key === 'glass1') {
                    makePanel(0, false);
                } else if (key === 'glass5') {
                    for (let i = 0; i < 5; i++) makePanel(i, false);
                } else if (key === 'solid5') {
                    for (let i = 0; i < 5; i++) makePanel(i, true);
                } else if (key === 'anim') {
                    const p = makePanel(0, false);
                    const scroll = document.createElement('div');
                    scroll.style.cssText = 'height:120px;overflow:auto;';
                    scroll.setAttribute('data-nvui-fade', '');
                    scroll.innerHTML = '<div style="height:600px">scroll</div>';
                    p.body.appendChild(scroll);
                    const prog = document.createElement('div');
                    prog.className = 'nvui-progress is-indeterminate';
                    prog.innerHTML = '<div class="nvui-progress-bar"></div>';
                    p.body.appendChild(prog);
                    const pulse = document.createElement('div');
                    pulse.className = 'nvui-pulse';
                    pulse.textContent = '脉冲';
                    p.body.appendChild(pulse);
                    anims.push(prog, pulse);
                }

                await new Promise((r) => setTimeout(r, 120));
                const deltas = await new Promise((resolve) => {
                    const out = [];
                    let last = performance.now();
                    const t0 = last;
                    const tick = (now) => {
                        out.push(now - last);
                        last = now;
                        if (now - t0 < 1200) requestAnimationFrame(tick);
                        else resolve(out.slice(1));
                    };
                    requestAnimationFrame(tick);
                });
                document.querySelectorAll('dialog.nvui-tl').forEach((d) => d.remove());
                document.getElementById('probe').replaceChildren();
                return deltas;
            }, cfg.key);

            const sorted = stats.slice().sort((a, b) => a - b);
            const p50 = pct(sorted, 0.5);
            const p95 = pct(sorted, 0.95);
            const max = sorted.length ? sorted[sorted.length - 1] : 0;
            const over33 = stats.filter((d) => d > 33.4).length;
            results.push({ env: env.key, envLabel: env.label, cfg: cfg.key, cfgLabel: cfg.label, frames: stats.length, p50, p95, max, over33 });
            console.log(
                '[' + env.label + '] ' + cfg.label.padEnd(28)
                + ' frames=' + String(stats.length).padStart(3)
                + '  p50=' + p50.toFixed(1).padStart(5) + 'ms'
                + '  p95=' + p95.toFixed(1).padStart(5) + 'ms'
                + '  max=' + max.toFixed(1).padStart(6) + 'ms'
                + '  >33ms=' + over33
            );
        }

        if (errors.length) console.log('  pageerrors:', errors.join(' | '));
        await browser.close();
    }

    await sandbox.close();
    console.log('\n--- 汇总 JSON ---');
    console.log(JSON.stringify(results, null, 2));
})().catch((err) => {
    console.error('[FATAL] ' + (err && err.stack || err));
    process.exit(1);
});
