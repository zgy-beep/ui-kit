/**
 * v3.3.0 玻璃容器内关闭态开关（AUDIT §9.6-1 残余 C 收敛）回归
 * ---------------------------------------------------------------------------
 * 覆盖：
 *   G1  深色弹窗级 .nvui-modal 内：关闭态轨道 = --nvui-switch-off-bg-on-glass，
 *       滑钮 = --nvui-knob（白）；勾选态仍为主色轨道；
 *   G2  面板态 .nvui-panel 与页面普通开关保持基础 token（0.34 / --nvui-text 滑钮），不增强；
 *   G3  popover 级 .nvui-glass / .nvui-floating / .nvui-tooltip / .nvui-toast 同样使用 on-glass；
 *   G4  浅色主题弹窗内轨道 = rgba(15, 23, 42, 0.62) + 白滑钮；面板与页面保持 0.47；
 *   G5  .nvui-solid 实心回退下仍使用 on-glass（回退背景变化不丢类）；
 *   G6  全程 0 pageerror / 0 console error。
 *
 * 运行：node test/v330-switch-glass.spec.js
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
    <title>NVUI v3.3.0 switch glass</title>
    <link rel="stylesheet" href="/tokens.css">
    <link rel="stylesheet" href="/components.css">
</head>
<body>
    <div id="root"></div>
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
function record(id, name, pass, detail) {
    results.push({ id, name, pass: !!pass, detail: detail || '' });
    const tag = pass ? '\x1b[32m[PASS]\x1b[0m' : '\x1b[31m[FAIL]\x1b[0m';
    console.log(tag + ' ' + id + ': ' + name);
    if (detail) console.log('       \x1b[90m└─ ' + detail + '\x1b[0m');
}

(async () => {
    console.log('\x1b[1m\x1b[35m============================================================\x1b[0m');
    console.log('\x1b[1m\x1b[35m  v3.3.0 · 玻璃内关闭态开关轨道                            \x1b[0m');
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
    const ready = await page.evaluate(() => typeof window.NVUI === 'object' && window.NVUI !== null);
    if (!ready) {
        console.error('[FATAL] NVUI 未加载');
        await browser.close();
        await sandbox.close();
        process.exit(1);
    }

    await page.evaluate(() => {
        const row = (id, checked) => '<label class="nvui-switch-row"><input type="checkbox" id="' + id + '"'
            + (checked ? ' checked' : '') + '><span>sw ' + id + '</span></label>';
        document.getElementById('root').innerHTML = [
            '<div class="nvui-scope" id="dark">',
            '  <div class="nvui-modal" id="m">' + row('m-off', false) + row('m-on', true) + '</div>',
            '  <div class="nvui-panel" id="p">' + row('p-off', false) + '</div>',
            '  <div class="nvui-glass" id="g">' + row('g-off', false) + '</div>',
            '  <div class="nvui-toast" id="t">' + row('t-off', false) + '</div>',
            '  <div class="nvui-floating" id="f">' + row('f-off', false) + '</div>',
            '  <div class="nvui-tooltip" id="tp">' + row('tp-off', false) + '</div>',
            '  <div id="plain-wrap">' + row('plain-off', false) + '</div>',
            '</div>',
            '<div class="nvui-scope nvui-theme-light" id="light">',
            '  <div class="nvui-modal" id="lm">' + row('lm-off', false) + '</div>',
            '  <div class="nvui-panel" id="lp">' + row('lp-off', false) + '</div>',
            '  <div id="lplain-wrap">' + row('lplain-off', false) + '</div>',
            '</div>',
            '<div class="nvui-scope nvui-solid" id="solid">',
            '  <div class="nvui-modal" id="sm">' + row('sm-off', false) + '</div>',
            '</div>',
        ].join('\n');
        window.__sw = (id) => {
            const el = document.getElementById(id);
            const cs = getComputedStyle(el);
            const after = getComputedStyle(el, '::after');
            return { bg: cs.backgroundColor, knob: after.backgroundColor };
        };
    });

    const dark = await page.evaluate(() => ({
        modalOff: window.__sw('m-off'),
        modalOn: window.__sw('m-on'),
        panelOff: window.__sw('p-off'),
        glassOff: window.__sw('g-off'),
        toastOff: window.__sw('t-off'),
        floatingOff: window.__sw('f-off'),
        tooltipOff: window.__sw('tp-off'),
        plainOff: window.__sw('plain-off'),
    }));

    const OFF_GLASS = 'rgba(255, 255, 255, 0.42)';
    const OFF_BASE = 'rgba(255, 255, 255, 0.34)';
    const KNOB_GLASS = 'rgb(255, 255, 255)';
    const KNOB_OFF = 'rgb(233, 236, 243)';
    const ACCENT = 'rgb(139, 109, 255)';

    record('G1', '深色弹窗内关闭态走 on-glass 轨道 + 白滑钮；勾选态仍为主色轨道',
        dark.modalOff.bg === OFF_GLASS && dark.modalOff.knob === KNOB_GLASS
        && dark.modalOn.bg === ACCENT && dark.modalOn.knob === KNOB_GLASS,
        JSON.stringify({ off: dark.modalOff, on: dark.modalOn }));

    record('G2', '面板态与页面普通开关保持基础 token（不增强）',
        dark.panelOff.bg === OFF_BASE && dark.panelOff.knob === KNOB_OFF
        && dark.plainOff.bg === OFF_BASE && dark.plainOff.knob === KNOB_OFF,
        JSON.stringify({ panel: dark.panelOff, plain: dark.plainOff }));

    record('G3', 'popover 级容器（glass / toast / floating / tooltip）同样使用 on-glass',
        [dark.glassOff, dark.toastOff, dark.floatingOff, dark.tooltipOff].every((x) => x.bg === OFF_GLASS && x.knob === KNOB_GLASS),
        JSON.stringify({ glass: dark.glassOff, toast: dark.toastOff, floating: dark.floatingOff, tooltip: dark.tooltipOff }));

    const light = await page.evaluate(() => ({
        modalOff: window.__sw('lm-off'),
        panelOff: window.__sw('lp-off'),
        plainOff: window.__sw('lplain-off'),
    }));
    const solid = await page.evaluate(() => ({ off: window.__sw('sm-off') }));

    record('G4', '浅色弹窗内轨道 = rgba(15, 23, 42, 0.62) + 白滑钮；面板与页面保持 0.47',
        light.modalOff.bg === 'rgba(15, 23, 42, 0.62)' && light.modalOff.knob === KNOB_GLASS
        && light.panelOff.bg === 'rgba(15, 23, 42, 0.47)' && light.panelOff.knob === KNOB_GLASS
        && light.plainOff.bg === 'rgba(15, 23, 42, 0.47)' && light.plainOff.knob === KNOB_GLASS,
        JSON.stringify({ modal: light.modalOff, panel: light.panelOff, plain: light.plainOff }));

    record('G5', '.nvui-solid 实心回退下弹窗内仍使用 on-glass（回退不丢类）',
        solid.off.bg === OFF_GLASS && solid.off.knob === KNOB_GLASS,
        JSON.stringify(solid.off));

    await new Promise((r) => setTimeout(r, 200));

    record('G6', '全程 0 pageerror / 0 console error',
        pageErrors.length === 0 && consoleErrors.length === 0,
        JSON.stringify({ pageErrors, consoleErrors }));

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
