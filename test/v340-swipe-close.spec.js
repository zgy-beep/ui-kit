/**
 * v3.4.0 移动端底部抽屉下滑关闭（createPanel({ swipeToClose: true })）回归
 * ---------------------------------------------------------------------------
 * 覆盖：
 *   S1  默认关闭：把手仍是 div[aria-hidden] 且面板不带 is-swipe-close，触摸拖动不关闭；
 *       NVUI.defaults.createPanel.swipeToClose === false 且对象冻结；
 *   S2  opt-in：把手升级为可聚焦 button（aria-label = 关于标签默认值）、
 *       Enter / Space / click 均等价关闭；
 *   S3  手柄上缓慢下滑 >= 96px：拖动中 is-swiping + --nvui-swipe-y 实时位移，
 *       松手关闭（overlay 隐藏），稍后样式清理干净；
 *   S4  标题栏快速轻扫（>= 32px 且 >= 0.45px/ms，位移 < 96px）：走速度判据关闭；
 *   S5  未达阈值下滑（< 96px 且慢速）：回弹 is-swiping-snap、保持打开、清理归零；
 *   S6  横向为主 / 向上滑动：立刻放弃，不进入拖动态、不关闭；
 *   S7  内容区已滚动（scrollTop > 0）：不拦截，保持打开且无 is-swiping；
 *   S8  内容区在顶部（scrollTop = 0）：下滑可关闭；
 *   S9  桌面视口（>= 601px）：触摸拖动不关闭（只对 <= 600px 抽屉生效）；
 *   S10 起手落在交互元素（按钮）上：不触发手势，不关闭；
 *   S11 键盘等价：Esc 仍走全局单层调度，只关最上层的手势面板；
 *   S12 全程 0 pageerror / 0 console error。
 *
 * 运行：node test/v340-swipe-close.spec.js
 */

'use strict';

const fs = require('fs');
const path = require('path');
const http = require('http');

const browserDeps = require('../scripts/resolve-browser');
const { chromium } = browserDeps.requirePlaywright();

const KIT_ROOT = path.resolve(__dirname, '..');
const CHROME_PATH = browserDeps.requireChrome();

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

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
    <title>NVUI v3.4.0 swipe close</title>
    <link rel="stylesheet" href="/tokens.css">
    <link rel="stylesheet" href="/components.css">
</head>
<body>
    <div class="nvui-scope" id="root">宿主内容</div>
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

function setupPage(page) {
    return page.evaluate(() => {
        window.__mkPanel = (opts) => {
            if (window.__p) {
                try { window.__p.destroy(); } catch (err) { /* 忽略 */ }
                window.__p = null;
            }
            const id = opts.id;
            const p = NVUI.createPanel({
                id: id,
                title: '手势测试',
                mount: document.body,
                persist: false,
                swipeToClose: !!opts.swipe,
                tabs: [{ key: 'main', label: '主区' }],
            });
            const tall = document.createElement('div');
            tall.id = id + '-tall';
            tall.style.height = (opts.tall == null ? 1600 : opts.tall) + 'px';
            tall.style.paddingTop = '12px';
            tall.style.boxSizing = 'border-box';
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.id = id + '-probe';
            btn.className = 'nvui-btn';
            btn.textContent = '探针按钮';
            tall.appendChild(btn);
            p.addNode('main', tall);
            p.open();
            window.__p = p;
            return true;
        };
        window.__mkSecond = () => {
            const p = NVUI.createPanel({
                id: 'sw-second', title: '第二层', mount: document.body, persist: false,
                swipeToClose: true, tabs: [{ key: 'main', label: '主区' }],
            });
            p.addNode('main', document.createTextNode('第二层内容'));
            p.open();
            window.__p2 = p;
            return true;
        };
        window.__rect = (sel) => {
            const p = window.__p;
            if (!p) return null;
            let node = null;
            if (sel === 'body') node = p.body;
            else if (sel === 'probe') node = p.panel.querySelector('button[id$="-probe"]');
            else node = p.panel.querySelector(sel);
            if (!node) return null;
            const r = node.getBoundingClientRect();
            return {
                x: r.left + r.width / 2, y: r.top + r.height / 2,
                left: r.left, top: r.top, right: r.right, bottom: r.bottom,
                width: r.width, height: r.height,
            };
        };
        window.__snap = (which) => {
            const p = which === 2 ? window.__p2 : window.__p;
            if (!p) return null;
            const handle = p.panel.querySelector('.nvui-sheet-handle');
            const overlay = p.overlay;
            return {
                handleTag: handle ? handle.tagName : null,
                handleType: handle ? handle.getAttribute('type') : null,
                handleAriaHidden: handle ? handle.getAttribute('aria-hidden') : null,
                handleAriaLabel: handle ? handle.getAttribute('aria-label') : null,
                handleTabIndex: handle ? handle.tabIndex : null,
                handleW: handle ? handle.offsetWidth : 0,
                handleH: handle ? handle.offsetHeight : 0,
                swipeCloseClass: p.panel.classList.contains('is-swipe-close'),
                swiping: p.panel.classList.contains('is-swiping'),
                snap: p.panel.classList.contains('is-swiping-snap'),
                swipeVar: p.panel.style.getPropertyValue('--nvui-swipe-y'),
                transform: getComputedStyle(p.panel).transform,
                overlayHidden: overlay.hidden,
                overlayClosing: overlay.classList.contains('is-closing'),
                dialogOpen: p.dialog ? p.dialog.open : null,
                bodyScrollTop: p.body.scrollTop,
                bodyScrollable: p.body.scrollHeight > p.body.clientHeight + 1,
                defaultsSwipe: NVUI.defaults && NVUI.defaults.createPanel
                    ? NVUI.defaults.createPanel.swipeToClose : 'missing',
                defaultsFrozen: NVUI.defaults && NVUI.defaults.createPanel
                    ? Object.isFrozen(NVUI.defaults.createPanel) : false,
            };
        };
        window.__setScroll = (top) => {
            window.__p.body.scrollTop = top;
            return window.__p.body.scrollTop;
        };
        window.__focusHandle = () => {
            const h = window.__p.panel.querySelector('.nvui-sheet-handle');
            if (!h) return false;
            h.focus();
            return document.activeElement === h;
        };
        window.__cleanupAll = () => {
            if (window.__p2) { try { window.__p2.destroy(); } catch (err) { /* 忽略 */ } window.__p2 = null; }
            if (window.__p) { try { window.__p.destroy(); } catch (err) { /* 忽略 */ } window.__p = null; }
        };
    });
}

/**
 * 用 CDP 真实触摸事件拖动：touchStart -> 若干 touchMove -> touchEnd。
 * 返回拖动中（sampleAt 步）的 DOM 快照，便于断言实时位移。
 */
async function drag(cdp, page, from, to, options) {
    const opts = options || {};
    const steps = opts.steps || 8;
    const delay = opts.delay == null ? 16 : opts.delay;
    const id = 1;
    const x0 = Math.round(from.x);
    const y0 = Math.round(from.y);
    await cdp.send('Input.dispatchTouchEvent', {
        type: 'touchStart',
        touchPoints: [{ x: x0, y: y0, id }],
    });
    let mid = null;
    for (let i = 1; i <= steps; i++) {
        const x = Math.round(x0 + (to.x - from.x) * (i / steps));
        const y = Math.round(y0 + (to.y - from.y) * (i / steps));
        await cdp.send('Input.dispatchTouchEvent', {
            type: 'touchMove',
            touchPoints: [{ x, y, id }],
        });
        if (opts.sampleAt === i) mid = await page.evaluate(() => window.__snap());
        if (delay) await sleep(delay);
    }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    return { mid, elapsed: 0 };
}

async function waitClosed(page, which, timeout) {
    try {
        await page.waitForFunction((w) => {
            const s = window.__snap(w);
            return !!s && s.overlayHidden === true;
        }, which || 1, { timeout: timeout || 2500 });
        return true;
    } catch (err) {
        return false;
    }
}

async function openPanel(page, opts) {
    await page.evaluate((o) => window.__mkPanel(o), opts);
    await sleep(360);
}

(async () => {
    console.log('\x1b[1m\x1b[35m============================================================\x1b[0m');
    console.log('\x1b[1m\x1b[35m  v3.4.0 · 移动端底部抽屉下滑关闭（opt-in）               \x1b[0m');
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

    const pageErrors = [];
    const consoleErrors = [];
    function watch(page) {
        page.on('pageerror', (e) => pageErrors.push(String(e && e.message)));
        page.on('console', (m) => {
            if (m.type() !== 'error') return;
            if (/favicon/i.test(m.text())) return;
            consoleErrors.push(m.text());
        });
    }

    /* ---------- 手机视口（500x860，触摸开启） ---------- */
    const mobileCtx = await browser.newContext({
        viewport: { width: 500, height: 860 },
        hasTouch: true,
        deviceScaleFactor: 2,
    });
    const page = await mobileCtx.newPage();
    watch(page);
    await page.goto(sandbox.url, { waitUntil: 'domcontentloaded' });
    const ready = await page.evaluate(() => typeof window.NVUI === 'object' && window.NVUI !== null
        && typeof window.NVUI.createPanel === 'function');
    if (!ready) {
        console.error('[FATAL] NVUI 未加载');
        await browser.close();
        await sandbox.close();
        process.exit(1);
    }
    await setupPage(page);
    const cdp = await mobileCtx.newCDPSession(page);

    /* ---------- S1 默认关闭 ---------- */
    await openPanel(page, { id: 'sw-def', swipe: false, tall: 600 });
    const s1Before = await page.evaluate(() => window.__snap());
    const defHandle = await page.evaluate(() => window.__rect('.nvui-sheet-handle'));
    const defX = defHandle ? defHandle.x : 250;
    const defY = defHandle ? defHandle.y : 120;
    await drag(cdp, page, { x: defX, y: defY }, { x: defX, y: defY + 160 }, { steps: 8, delay: 20, sampleAt: 4 });
    await sleep(420);
    const s1After = await page.evaluate(() => window.__snap());
    record('S1', '默认关闭：把手是 div[aria-hidden]、无 is-swipe-close，触摸下滑不关闭',
        s1Before.defaultsSwipe === false && s1Before.defaultsFrozen === true
        && s1Before.handleTag === 'DIV' && s1Before.handleAriaHidden === 'true'
        && s1Before.swipeCloseClass === false
        && s1After.swiping === false && s1After.overlayHidden === false && s1After.dialogOpen === true,
        JSON.stringify({ defaults: s1Before.defaultsSwipe, tag: s1Before.handleTag, ariaHidden: s1Before.handleAriaHidden, afterSwiping: s1After.swiping, overlayHidden: s1After.overlayHidden }));
    await page.evaluate(() => window.__cleanupAll());

    /* ---------- S2 opt-in 把手语义 + Enter / Space / click 关闭 ---------- */
    await openPanel(page, { id: 'sw-kbd', swipe: true, tall: 600 });
    const s2Dom = await page.evaluate(() => window.__snap());
    const focused = await page.evaluate(() => window.__focusHandle());
    await page.keyboard.press('Enter');
    const enterClosed = await waitClosed(page, 1);
    await sleep(420);
    const afterEnter = await page.evaluate(() => window.__snap());

    await openPanel(page, { id: 'sw-kbd2', swipe: true, tall: 600 });
    await page.evaluate(() => window.__focusHandle());
    await page.keyboard.press('Space');
    const spaceClosed = await waitClosed(page, 1);
    await sleep(420);

    await openPanel(page, { id: 'sw-click', swipe: true, tall: 600 });
    const handleBox = await page.evaluate(() => window.__rect('.nvui-sheet-handle'));
    await page.mouse.click(handleBox.x, handleBox.y);
    const clickClosed = await waitClosed(page, 1);
    await sleep(420);
    const afterClick = await page.evaluate(() => window.__snap());
    record('S2', 'opt-in：把手为可聚焦 button（aria-label），Enter / Space / click 等价关闭',
        s2Dom.handleTag === 'BUTTON' && s2Dom.handleType === 'button'
        && s2Dom.handleAriaLabel === '关闭面板' && s2Dom.handleTabIndex === 0
        && s2Dom.handleW > 0 && s2Dom.handleH > 0 && s2Dom.swipeCloseClass === true
        && focused === true && enterClosed === true && spaceClosed === true && clickClosed === true
        && afterEnter.swipeVar === '' && afterEnter.swiping === false
        && afterClick.overlayHidden === true,
        JSON.stringify({ tag: s2Dom.handleTag, label: s2Dom.handleAriaLabel, focused, enterClosed, spaceClosed, clickClosed, afterEnterVar: afterEnter.swipeVar }));
    await page.evaluate(() => window.__cleanupAll());

    /* ---------- S3 手柄缓慢下滑 >= 96px 关闭 ---------- */
    await openPanel(page, { id: 'sw-dist', swipe: true, tall: 600 });
    const h3 = await page.evaluate(() => window.__rect('.nvui-sheet-handle'));
    const drag3 = await drag(cdp, page, { x: h3.x, y: h3.y }, { x: h3.x, y: h3.y + 140 }, { steps: 10, delay: 45, sampleAt: 5 });
    const close3 = await waitClosed(page, 1);
    await sleep(480);
    const s3After = await page.evaluate(() => window.__snap());
    const midVar = drag3.mid ? parseFloat(drag3.mid.swipeVar) : NaN;
    record('S3', '手柄缓慢下滑 >= 96px：拖动中 is-swiping 写入 --nvui-swipe-y，松手关闭并清理样式',
        drag3.mid && drag3.mid.swiping === true && drag3.mid.transform !== 'none'
        && isFinite(midVar) && midVar > 20
        && close3 === true && s3After.overlayHidden === true
        && s3After.swiping === false && s3After.snap === false && s3After.swipeVar === '',
        JSON.stringify({ mid: drag3.mid && { swiping: drag3.mid.swiping, var: drag3.mid.swipeVar, transform: drag3.mid.transform }, close3, after: { hidden: s3After.overlayHidden, swiping: s3After.swiping, snap: s3After.snap, var: s3After.swipeVar } }));
    await page.evaluate(() => window.__cleanupAll());

    /* ---------- S4 标题栏快速轻扫（flick）关闭 ---------- */
    await openPanel(page, { id: 'sw-flick', swipe: true, tall: 600 });
    const t4 = await page.evaluate(() => window.__rect('.nvui-panel-title'));
    const t0 = Date.now();
    await drag(cdp, page, { x: t4.x + 30, y: t4.y }, { x: t4.x + 30, y: t4.y + 88 }, { steps: 2, delay: 0, sampleAt: 2 });
    const elapsed = Date.now() - t0;
    const close4 = await waitClosed(page, 1);
    await sleep(450);
    record('S4', '标题栏快速轻扫（>=32px 且 >=0.45px/ms，位移 <96px）：走速度判据关闭',
        close4 === true && elapsed < 200,
        JSON.stringify({ elapsed, close4 }));
    await page.evaluate(() => window.__cleanupAll());

    /* ---------- S5 未达阈值慢速下滑：回弹且保持打开 ---------- */
    await openPanel(page, { id: 'sw-snap', swipe: true, tall: 600 });
    const t5 = await page.evaluate(() => window.__rect('.nvui-panel-title'));
    await drag(cdp, page, { x: t5.x + 30, y: t5.y }, { x: t5.x + 30, y: t5.y + 44 }, { steps: 4, delay: 60, sampleAt: 2 });
    const s5Snap = await page.evaluate(() => window.__snap());
    await sleep(460);
    const s5After = await page.evaluate(() => window.__snap());
    record('S5', '未达阈值慢速下滑：松手进入 is-swiping-snap 回弹，保持打开并归零清理',
        s5Snap.snap === true && s5Snap.swiping === false && s5Snap.swipeVar === '0px'
        && s5Snap.overlayHidden === false && s5Snap.overlayClosing === false
        && s5After.snap === false && s5After.swiping === false && s5After.swipeVar === ''
        && s5After.overlayHidden === false && s5After.dialogOpen === true,
        JSON.stringify({ snapAtEnd: { snap: s5Snap.snap, swiping: s5Snap.swiping, var: s5Snap.swipeVar, hidden: s5Snap.overlayHidden }, after: { snap: s5After.snap, var: s5After.swipeVar, hidden: s5After.overlayHidden } }));
    await page.evaluate(() => window.__cleanupAll());

    /* ---------- S6 横向 / 向上不触发 ---------- */
    await openPanel(page, { id: 'sw-axis', swipe: true, tall: 600 });
    const t6 = await page.evaluate(() => window.__rect('.nvui-panel-title'));
    const d6h = await drag(cdp, page, { x: 260, y: t6.y + 30 }, { x: 100, y: t6.y + 50 }, { steps: 6, delay: 16, sampleAt: 3 });
    await sleep(420);
    const s6h = await page.evaluate(() => window.__snap());
    const d6u = await drag(cdp, page, { x: t6.x + 30, y: t6.y }, { x: t6.x + 30, y: t6.y - 70 }, { steps: 6, delay: 16, sampleAt: 3 });
    await sleep(420);
    const s6u = await page.evaluate(() => window.__snap());
    record('S6', '横向为主 / 向上滑动：立即放弃，不进入拖动态、不关闭',
        d6h.mid && d6h.mid.swiping === false && s6h.swiping === false && s6h.overlayHidden === false
        && d6u.mid && d6u.mid.swiping === false && s6u.swiping === false && s6u.overlayHidden === false,
        JSON.stringify({ horizontalMid: d6h.mid && d6h.mid.swiping, horizontalAfter: s6h.overlayHidden, upMid: d6u.mid && d6u.mid.swiping, upAfter: s6u.overlayHidden }));
    await page.evaluate(() => window.__cleanupAll());

    /* ---------- S7 内容区已滚动：不拦截 ---------- */
    await openPanel(page, { id: 'sw-scroll', swipe: true, tall: 1600 });
    const scrolled = await page.evaluate(() => window.__setScroll(60));
    const body7 = await page.evaluate(() => window.__rect('body'));
    const d7 = await drag(cdp, page, { x: body7.left + 70, y: body7.top + body7.height * 0.6 },
        { x: body7.left + 70, y: body7.top + body7.height * 0.6 + 140 }, { steps: 10, delay: 30, sampleAt: 5 });
    await sleep(420);
    const s7 = await page.evaluate(() => window.__snap());
    record('S7', '内容区 scrollTop > 0：下滑不拦截（无 is-swiping，面板保持打开）',
        scrolled > 0 && body7 && d7.mid && d7.mid.swiping === false
        && s7.swiping === false && s7.overlayHidden === false && s7.dialogOpen === true,
        JSON.stringify({ scrolled, bodyScrollable: s7.bodyScrollable, midSwiping: d7.mid && d7.mid.swiping, afterSwiping: s7.swiping, hidden: s7.overlayHidden, scrollAfter: s7.bodyScrollTop }));
    await page.evaluate(() => window.__cleanupAll());

    /* ---------- S8 内容区 scrollTop = 0：可关闭 ---------- */
    await openPanel(page, { id: 'sw-top', swipe: true, tall: 1600 });
    const body8 = await page.evaluate(() => window.__rect('body'));
    await drag(cdp, page, { x: body8.left + 70, y: body8.top + body8.height * 0.6 },
        { x: body8.left + 70, y: body8.top + body8.height * 0.6 + 150 }, { steps: 10, delay: 40, sampleAt: 5 });
    const close8 = await waitClosed(page, 1);
    await sleep(460);
    record('S8', '内容区在顶部（scrollTop = 0）：下滑可关闭',
        close8 === true,
        JSON.stringify({ close8 }));
    await page.evaluate(() => window.__cleanupAll());

    /* ---------- S10 交互元素起手不触发 ---------- */
    await openPanel(page, { id: 'sw-int', swipe: true, tall: 600 });
    const btn = await page.evaluate(() => window.__rect('probe'));
    const d10 = await drag(cdp, page, { x: btn.x, y: btn.y }, { x: btn.x, y: btn.y + 150 }, { steps: 10, delay: 30, sampleAt: 5 });
    await sleep(420);
    const s10 = await page.evaluate(() => window.__snap());
    record('S10', '起手落在交互元素（按钮）上：不触发手势，不关闭',
        d10.mid && d10.mid.swiping === false && s10.swiping === false
        && s10.overlayHidden === false && s10.dialogOpen === true,
        JSON.stringify({ midSwiping: d10.mid && d10.mid.swiping, afterSwiping: s10.swiping, hidden: s10.overlayHidden }));
    await page.evaluate(() => window.__cleanupAll());

    /* ---------- S11 Esc 只关最上层 ---------- */
    await openPanel(page, { id: 'sw-a', swipe: true, tall: 300 });
    await page.evaluate(() => window.__mkSecond());
    await sleep(360);
    const secondOpen = await page.evaluate(() => {
        const s2 = window.__snap(2);
        const s1 = window.__snap(1);
        return { s2Hidden: s2.overlayHidden, s1Hidden: s1.overlayHidden };
    });
    await page.keyboard.press('Escape');
    const secondClosed = await waitClosed(page, 2);
    await sleep(420);
    const afterEsc = await page.evaluate(() => {
        const s2 = window.__snap(2);
        const s1 = window.__snap(1);
        return { s2Hidden: s2.overlayHidden, s1Hidden: s1.overlayHidden, s1Swiping: s1.swiping };
    });
    record('S11', '键盘等价：Esc 走既有全局单层调度，只关最上层手势面板',
        secondOpen.s1Hidden === false && secondOpen.s2Hidden === false
        && secondClosed === true && afterEsc.s2Hidden === true && afterEsc.s1Hidden === false && afterEsc.s1Swiping === false,
        JSON.stringify({ secondOpen, secondClosed, afterEsc }));
    await page.evaluate(() => window.__cleanupAll());

    /* ---------- S9 桌面视口不参与 ---------- */
    const deskCtx = await browser.newContext({ viewport: { width: 1280, height: 860 }, hasTouch: true });
    const deskPage = await deskCtx.newPage();
    watch(deskPage);
    await deskPage.goto(sandbox.url, { waitUntil: 'domcontentloaded' });
    await setupPage(deskPage);
    const deskCdp = await deskCtx.newCDPSession(deskPage);
    await openPanel(deskPage, { id: 'sw-desk', swipe: true, tall: 600 });
    const deskHeader = await deskPage.evaluate(() => window.__rect('.nvui-panel-title'));
    const d9 = await drag(deskCdp, deskPage, { x: deskHeader.x + 30, y: deskHeader.y }, { x: deskHeader.x + 30, y: deskHeader.y + 180 }, { steps: 10, delay: 20, sampleAt: 5 });
    await sleep(420);
    const s9 = await deskPage.evaluate(() => window.__snap());
    record('S9', '桌面视口（1280px）：触摸拖动不触发抽屉手势，面板保持打开',
        d9.mid && d9.mid.swiping === false && s9.swiping === false
        && s9.overlayHidden === false && s9.dialogOpen === true,
        JSON.stringify({ midSwiping: d9.mid && d9.mid.swiping, afterSwiping: s9.swiping, hidden: s9.overlayHidden }));
    await deskPage.evaluate(() => window.__cleanupAll());
    await deskCtx.close();

    /* ---------- S12 全程无运行时错误 ---------- */
    await sleep(150);
    record('S12', '全程 0 pageerror / 0 console error',
        pageErrors.length === 0 && consoleErrors.length === 0,
        JSON.stringify({ pageErrors, consoleErrors }));

    await mobileCtx.close();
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
