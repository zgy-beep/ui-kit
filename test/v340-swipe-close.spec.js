/**
 * v3.4.0 / v3.5.0 移动端底部抽屉下滑关闭（createPanel({ swipeToClose: true })）回归
 * ---------------------------------------------------------------------------
 * 覆盖：
 *   S1  默认关闭：把手仍是 div[aria-hidden] 且面板不带 is-swipe-close，触摸拖动不关闭；
 *       NVUI.defaults.createPanel.swipeToClose === false 且对象冻结；
 *   S2  opt-in：把手升级为可聚焦 button（aria-label = swipeCloseLabel，与关闭按钮区分）、
 *       Enter / Space / click 均等价关闭；::after 命中区 56×24（色条仍 40×4）；
 *   S3  手柄上缓慢下滑 >= 96px：拖动中 is-swiping + --nvui-swipe-y 实时位移 + preventDefault，
 *       松手关闭（overlay 隐藏），稍后样式清理干净；
 *   S4  标题栏快速轻扫（>= 32px 且 >= 0.45px/ms，位移 < 96px）：页内同步合成触摸走速度判据；
 *   S5  未达阈值下滑（< 96px 且慢速）：回弹 is-swiping-snap、保持打开、清理归零；
 *   S6  横向为主 / 向上滑动：立刻放弃，不进入拖动态、不关闭；
 *   S7  内容区已滚动（scrollTop > 0）：不拦截（0 次 preventDefault），保持打开且无 is-swiping；
 *   S8  内容区在顶部（scrollTop = 0）：下滑可关闭；
 *   S9  桌面视口（1280px）与 601px 边界：触摸拖动不关闭（只对 <= 600px 抽屉生效）；
 *   S10 起手落在交互元素（按钮）上：不触发手势，不关闭；
 *   S11 键盘等价：Esc 仍走全局单层调度，只关最上层的手势面板；
 *   S13 滑掉后 360ms 内立即重开：reset() 清掉残留 .is-swiping / --nvui-swipe-y，面板不偏移；
 *   S14 回弹后 250ms 点击把手：不再被 600ms 旧抑制窗吞掉，正常关闭；
 *   S15 touchcancel 打断拖动：回弹、保持打开、清理干净；
 *   S16 拖动中第二指落下：取消手势、不关闭、不留样式；
 *   S17 labels 覆盖：把手与关闭按钮各自取 swipeCloseLabel / closePanelLabel；
 *   S18 回弹动画中触摸交互元素不打断 snap-back（v3.5.2 B7：clearStyle 后移）；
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
                labels: opts.labels || undefined,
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
        window.__closeLabel = () => {
            const b = window.__p.panel.querySelector('.nvui-panel-header .nvui-icon-btn');
            return b ? b.getAttribute('aria-label') : null;
        };
        window.__prevented = 0;
        window.__resetPrevented = () => { window.__prevented = 0; };
        document.addEventListener('touchmove', (e) => {
            if (e.defaultPrevented) window.__prevented++;
        }, false);
        /* 页内同步合成一次轻扫：Date.now() 增量确定（dt≈1ms），不受 CDP 往返耗时影响 */
        window.__flick = (x, y, dy) => {
            const target = document.elementFromPoint(x, y);
            if (!target) return 'no-target';
            const mk = (cx, cy) => new Touch({
                identifier: 1, target: target, clientX: cx, clientY: cy,
                pageX: cx, pageY: cy, screenX: cx, screenY: cy,
            });
            const fire = (type, t, active) => {
                target.dispatchEvent(new TouchEvent(type, {
                    bubbles: true, cancelable: true,
                    touches: active ? [t] : [], targetTouches: active ? [t] : [], changedTouches: [t],
                }));
            };
            const t0 = mk(x, y);
            fire('touchstart', t0, true);
            fire('touchmove', mk(x, y + Math.round(dy / 2)), true);
            fire('touchmove', mk(x, y + dy), true);
            fire('touchend', mk(x, y + dy), false);
            return 'ok';
        };
        window.__hitProbe = () => {
            const h = window.__p.panel.querySelector('.nvui-sheet-handle');
            const r = h.getBoundingClientRect();
            const cx = r.left + r.width / 2;
            const cy = r.top + r.height / 2;
            const hit = (x, y) => {
                const el = document.elementFromPoint(x, y);
                return !!(el && (el === h || h.contains(el)));
            };
            const after = getComputedStyle(h, '::after');
            return {
                box: { w: r.width, h: r.height },
                pseudo: { w: after.width, h: after.height, position: after.position },
                top: hit(cx, cy - 7),
                bottom: hit(cx, cy + 13),
                left: hit(cx - 26, cy),
                right: hit(cx + 26, cy),
                center: hit(cx, cy),
            };
        };
        window.__multiTouchProbe = (x, y) => {
            const target = document.elementFromPoint(x, y);
            if (!target) return null;
            const mk = (id, cx, cy) => new Touch({
                identifier: id, target: target, clientX: cx, clientY: cy,
                pageX: cx, pageY: cy, screenX: cx, screenY: cy,
            });
            const fire = (type, list, changed) => {
                target.dispatchEvent(new TouchEvent(type, {
                    bubbles: true, cancelable: true,
                    touches: list, targetTouches: list, changedTouches: changed,
                }));
            };
            const t1a = mk(1, x, y);
            fire('touchstart', [t1a], [t1a]);
            const t1b = mk(1, x, y + 30);
            fire('touchmove', [t1b], [t1b]);
            const locked = {
                swiping: window.__p.panel.classList.contains('is-swiping'),
                swipeVar: window.__p.panel.style.getPropertyValue('--nvui-swipe-y'),
            };
            const t2 = mk(2, x + 40, y + 10);
            fire('touchstart', [t1b, t2], [t2]);
            const second = {
                swiping: window.__p.panel.classList.contains('is-swiping'),
                snap: window.__p.panel.classList.contains('is-swiping-snap'),
                swipeVar: window.__p.panel.style.getPropertyValue('--nvui-swipe-y'),
                hidden: window.__p.overlay.hidden,
            };
            const t1c = mk(1, x, y + 150);
            fire('touchmove', [t1c, t2], [t1c]);
            const t1d = mk(1, x, y + 170);
            fire('touchmove', [t1d], [t1d]);
            fire('touchend', [], [t1d]);
            return {
                locked,
                second,
                afterEnd: {
                    swiping: window.__p.panel.classList.contains('is-swiping'),
                    snap: window.__p.panel.classList.contains('is-swiping-snap'),
                    swipeVar: window.__p.panel.style.getPropertyValue('--nvui-swipe-y'),
                    hidden: window.__p.overlay.hidden,
                    closing: window.__p.overlay.classList.contains('is-closing'),
                },
            };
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
    console.log('\x1b[1m\x1b[35m  v3.4.0 / v3.5.0 · 移动端底部抽屉下滑关闭（opt-in）       \x1b[0m');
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

    /* ---------- S2 opt-in 把手语义 + 56×24 命中区 + Enter / Space / click 关闭 ---------- */
    await openPanel(page, { id: 'sw-kbd', swipe: true, tall: 600 });
    const s2Dom = await page.evaluate(() => window.__snap());
    const s2CloseLabel = await page.evaluate(() => window.__closeLabel());
    const s2Hit = await page.evaluate(() => window.__hitProbe());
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
    const hitOk = s2Hit
        && Math.abs(parseFloat(s2Hit.pseudo.w) - 56) <= 0.5 && Math.abs(parseFloat(s2Hit.pseudo.h) - 24) <= 0.5
        && s2Hit.pseudo.position === 'absolute'
        && s2Hit.top === true && s2Hit.bottom === true
        && s2Hit.left === true && s2Hit.right === true && s2Hit.center === true;
    record('S2', 'opt-in：把手为可聚焦 button（aria-label=swipeCloseLabel），命中区 56×24，Enter / Space / click 等价关闭',
        s2Dom.handleTag === 'BUTTON' && s2Dom.handleType === 'button'
        && s2Dom.handleAriaLabel === '下滑关闭面板' && s2Dom.handleTabIndex === 0
        && s2CloseLabel === '关闭面板' && s2CloseLabel !== s2Dom.handleAriaLabel
        && s2Dom.handleW > 0 && s2Dom.handleH > 0 && s2Dom.swipeCloseClass === true
        && hitOk === true
        && focused === true && enterClosed === true && spaceClosed === true && clickClosed === true
        && afterEnter.swipeVar === '' && afterEnter.swiping === false
        && afterClick.overlayHidden === true,
        JSON.stringify({ tag: s2Dom.handleTag, label: s2Dom.handleAriaLabel, closeLabel: s2CloseLabel, hit: s2Hit, focused, enterClosed, spaceClosed, clickClosed, afterEnterVar: afterEnter.swipeVar }));
    await page.evaluate(() => window.__cleanupAll());

    /* ---------- S3 手柄缓慢下滑 >= 96px 关闭 ---------- */
    await openPanel(page, { id: 'sw-dist', swipe: true, tall: 600 });
    const h3 = await page.evaluate(() => window.__rect('.nvui-sheet-handle'));
    await page.evaluate(() => window.__resetPrevented());
    const drag3 = await drag(cdp, page, { x: h3.x, y: h3.y }, { x: h3.x, y: h3.y + 140 }, { steps: 10, delay: 45, sampleAt: 5 });
    const prevented3 = await page.evaluate(() => window.__prevented);
    const close3 = await waitClosed(page, 1);
    await sleep(480);
    const s3After = await page.evaluate(() => window.__snap());
    const midVar = drag3.mid ? parseFloat(drag3.mid.swipeVar) : NaN;
    record('S3', '手柄缓慢下滑 >= 96px：拖动中 is-swiping 写入 --nvui-swipe-y 并 preventDefault，松手关闭并清理样式',
        drag3.mid && drag3.mid.swiping === true && drag3.mid.transform !== 'none'
        && isFinite(midVar) && midVar > 20 && prevented3 > 0
        && close3 === true && s3After.overlayHidden === true
        && s3After.swiping === false && s3After.snap === false && s3After.swipeVar === '',
        JSON.stringify({ mid: drag3.mid && { swiping: drag3.mid.swiping, var: drag3.mid.swipeVar, transform: drag3.mid.transform }, prevented3, close3, after: { hidden: s3After.overlayHidden, swiping: s3After.swiping, snap: s3After.snap, var: s3After.swipeVar } }));
    await page.evaluate(() => window.__cleanupAll());

    /* ---------- S4 标题栏快速轻扫（flick）关闭 ---------- */
    await openPanel(page, { id: 'sw-flick', swipe: true, tall: 600 });
    const t4 = await page.evaluate(() => window.__rect('.nvui-panel-title'));
    const flick4 = await page.evaluate((pt) => window.__flick(pt.x, pt.y, 88), { x: t4.x, y: t4.y });
    const close4 = await waitClosed(page, 1);
    await sleep(450);
    record('S4', '标题栏快速轻扫（>=32px 且 >=0.45px/ms，位移 <96px）：页内同步合成触摸走速度判据关闭',
        flick4 === 'ok' && close4 === true,
        JSON.stringify({ flick4, close4 }));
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
    await page.evaluate(() => window.__resetPrevented());
    const d7 = await drag(cdp, page, { x: body7.left + 70, y: body7.top + body7.height * 0.6 },
        { x: body7.left + 70, y: body7.top + body7.height * 0.6 + 140 }, { steps: 10, delay: 30, sampleAt: 5 });
    const prevented7 = await page.evaluate(() => window.__prevented);
    await sleep(420);
    const s7 = await page.evaluate(() => window.__snap());
    record('S7', '内容区 scrollTop > 0：不拦截（0 次 preventDefault，无 is-swiping，面板保持打开）',
        scrolled > 0 && body7 && d7.mid && d7.mid.swiping === false
        && prevented7 === 0 && s7.bodyScrollTop < scrolled
        && s7.swiping === false && s7.overlayHidden === false && s7.dialogOpen === true,
        JSON.stringify({ scrolled, prevented7, bodyScrollable: s7.bodyScrollable, midSwiping: d7.mid && d7.mid.swiping, afterSwiping: s7.swiping, hidden: s7.overlayHidden, scrollAfter: s7.bodyScrollTop }));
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

    /* ---------- S13 滑掉后 360ms 内立即重开：reset() 清残留样式 ---------- */
    await openPanel(page, { id: 'sw-reopen', swipe: true, tall: 600 });
    const h13 = await page.evaluate(() => window.__rect('.nvui-sheet-handle'));
    await drag(cdp, page, { x: h13.x, y: h13.y }, { x: h13.x, y: h13.y + 150 }, { steps: 10, delay: 25 });
    const reopen13 = await page.evaluate(() => {
        window.__p.open();
        return window.__snap();
    });
    await sleep(420);
    const reopen13After = await page.evaluate(() => window.__snap());
    record('S13', '滑掉后立即重开：reset() 清掉残留 is-swiping / --nvui-swipe-y，面板不偏移',
        reopen13.swiping === false && reopen13.swipeVar === '' && reopen13.transform === 'none'
        && reopen13.overlayHidden === false && reopen13.dialogOpen === true
        && reopen13After.overlayHidden === false && reopen13After.swiping === false
        && reopen13After.swipeVar === '' && reopen13After.transform === 'none',
        JSON.stringify({ immediate: { swiping: reopen13.swiping, var: reopen13.swipeVar, transform: reopen13.transform, hidden: reopen13.overlayHidden }, after: { swiping: reopen13After.swiping, var: reopen13After.swipeVar, transform: reopen13After.transform, hidden: reopen13After.overlayHidden } }));
    await page.evaluate(() => window.__cleanupAll());

    /* ---------- S14 回弹后 250ms 点击把手：不被旧 600ms 抑制窗吞掉 ---------- */
    await openPanel(page, { id: 'sw-snapclick', swipe: true, tall: 600 });
    const t14 = await page.evaluate(() => window.__rect('.nvui-panel-title'));
    await drag(cdp, page, { x: t14.x + 30, y: t14.y }, { x: t14.x + 30, y: t14.y + 44 }, { steps: 4, delay: 60, sampleAt: 2 });
    await sleep(250);
    const before14 = await page.evaluate(() => window.__snap());
    const h14b = await page.evaluate(() => window.__rect('.nvui-sheet-handle'));
    await page.mouse.click(h14b.x, h14b.y);
    const click14 = await waitClosed(page, 1);
    await sleep(420);
    const after14 = await page.evaluate(() => window.__snap());
    record('S14', '回弹后 250ms 点击把手：120ms 抑制窗已过，点击正常关闭',
        before14.snap === true && before14.overlayHidden === false
        && click14 === true && after14.overlayHidden === true,
        JSON.stringify({ before: { snap: before14.snap, hidden: before14.overlayHidden }, click14, afterHidden: after14.overlayHidden }));
    await page.evaluate(() => window.__cleanupAll());

    /* ---------- S15 touchcancel 打断拖动：回弹、保持打开、清理干净 ---------- */
    await openPanel(page, { id: 'sw-cancel', swipe: true, tall: 600 });
    const h15 = await page.evaluate(() => window.__rect('.nvui-sheet-handle'));
    const x15 = Math.round(h15.x);
    const y15 = Math.round(h15.y);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: x15, y: y15, id: 1 }] });
    for (let i = 1; i <= 4; i++) {
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x15, y: y15 + i * 12, id: 1 }] });
        await sleep(20);
    }
    const before15 = await page.evaluate(() => window.__snap());
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchCancel', touchPoints: [] });
    const cancel15 = await page.evaluate(() => window.__snap());
    await sleep(420);
    const after15 = await page.evaluate(() => window.__snap());
    record('S15', 'touchcancel 打断拖动：回弹 is-swiping-snap、保持打开、360ms 后清理干净',
        before15.swiping === true && cancel15.swiping === false && cancel15.snap === true
        && cancel15.swipeVar === '0px' && cancel15.overlayHidden === false && cancel15.overlayClosing === false
        && after15.snap === false && after15.swiping === false && after15.swipeVar === ''
        && after15.overlayHidden === false && after15.dialogOpen === true,
        JSON.stringify({ before: { swiping: before15.swiping, var: before15.swipeVar }, cancel: { snap: cancel15.snap, swiping: cancel15.swiping, var: cancel15.swipeVar, hidden: cancel15.overlayHidden }, after: { snap: after15.snap, var: after15.swipeVar, hidden: after15.overlayHidden } }));
    await page.evaluate(() => window.__cleanupAll());

    /* ---------- S16 拖动中第二指落下：取消手势、不关闭、不留样式 ---------- */
    await openPanel(page, { id: 'sw-multi', swipe: true, tall: 600 });
    const t16 = await page.evaluate(() => window.__rect('.nvui-panel-title'));
    const m16 = await page.evaluate((pt) => window.__multiTouchProbe(pt.x + 20, pt.y), { x: t16.x, y: t16.y });
    const m16Now = await page.evaluate(() => window.__snap());
    await sleep(420);
    const m16After = await page.evaluate(() => window.__snap());
    record('S16', '拖动中第二指落下：取消手势并回弹，不关闭、不留样式',
        m16 && m16.locked.swiping === true
        && m16.second.swiping === false && m16.second.snap === true && m16.second.hidden === false
        && m16.afterEnd.swiping === false && m16.afterEnd.hidden === false && m16.afterEnd.closing === false
        && m16After.snap === false && m16After.swiping === false && m16After.swipeVar === ''
        && m16After.overlayHidden === false && m16Now.overlayHidden === false,
        JSON.stringify({ m16, now: { snap: m16Now.snap, var: m16Now.swipeVar, hidden: m16Now.overlayHidden }, after: { snap: m16After.snap, var: m16After.swipeVar, hidden: m16After.overlayHidden } }));
    await page.evaluate(() => window.__cleanupAll());

    /* ---------- S17 labels 覆盖：把手与关闭按钮各自独立取值 ---------- */
    await openPanel(page, {
        id: 'sw-labels', swipe: true, tall: 600,
        labels: { swipeCloseLabel: '下滑关闭', closePanelLabel: '关闭' },
    });
    const s17 = await page.evaluate(() => ({
        handle: window.__snap().handleAriaLabel,
        close: window.__closeLabel(),
    }));
    record('S17', 'labels 覆盖：把手取 swipeCloseLabel，关闭按钮取 closePanelLabel',
        s17.handle === '下滑关闭' && s17.close === '关闭' && s17.handle !== s17.close,
        JSON.stringify(s17));
    await page.evaluate(() => window.__cleanupAll());

    /* ---------- S18 回弹动画中触摸交互元素：不打断 snap-back（v3.5.2 B7） ---------- */
    /* clearStyle / suppressUntil 复位已后移到起点校验之后 —— 回弹 360ms 窗口内
       触摸按钮等交互元素时 onTouchStart 提前 return，不再清掉 is-swiping-snap。 */
    await openPanel(page, { id: 'sw-snap-guard', swipe: true, tall: 600 });
    const s18 = await page.evaluate(() => {
        const h = window.__p.panel.querySelector('.nvui-panel-title');
        const hr = h.getBoundingClientRect();
        /* dy=20：锁定手势但既不够距离也不构成 flick → touchend 走 snapBack */
        window.__flick(hr.left + 30, hr.top + 10, 20);
        const snapA = window.__snap().snap;
        /* 回弹窗口内触摸面板内的交互元素（探针按钮） */
        const probe = document.querySelector('#sw-snap-guard-probe');
        const pr = probe.getBoundingClientRect();
        const res = window.__flick(pr.left + pr.width / 2, pr.top + pr.height / 2, 20);
        const s = window.__snap();
        return { snapA, res, snapDuring: s.snap, swipingDuring: s.swiping, hidden: s.overlayHidden };
    });
    await sleep(420);
    const s18After = await page.evaluate(() => window.__snap());
    record('S18', '回弹动画中触摸交互元素：snap-back 不被打断，动画自然结束（v3.5.2 B7）',
        s18.snapA === true && s18.res === 'ok' && s18.snapDuring === true && s18.swipingDuring === false
        && s18After.snap === false && s18After.swiping === false && s18After.swipeVar === ''
        && s18After.overlayHidden === false && s18After.dialogOpen === true,
        JSON.stringify(s18) + ' after=' + JSON.stringify({ snap: s18After.snap, var: s18After.swipeVar }));
    await page.evaluate(() => window.__cleanupAll());

    /* ---------- S9 桌面视口与 601px 边界不参与 ---------- */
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
    await deskPage.evaluate(() => window.__cleanupAll());
    await deskCtx.close();

    const edgeCtx = await browser.newContext({ viewport: { width: 601, height: 860 }, hasTouch: true });
    const edgePage = await edgeCtx.newPage();
    watch(edgePage);
    await edgePage.goto(sandbox.url, { waitUntil: 'domcontentloaded' });
    await setupPage(edgePage);
    const edgeCdp = await edgeCtx.newCDPSession(edgePage);
    await openPanel(edgePage, { id: 'sw-edge', swipe: true, tall: 600 });
    const edgeHeader = await edgePage.evaluate(() => window.__rect('.nvui-panel-title'));
    const d9e = await drag(edgeCdp, edgePage, { x: edgeHeader.x + 30, y: edgeHeader.y }, { x: edgeHeader.x + 30, y: edgeHeader.y + 180 }, { steps: 10, delay: 20, sampleAt: 5 });
    await sleep(420);
    const s9e = await edgePage.evaluate(() => window.__snap());
    await edgePage.evaluate(() => window.__cleanupAll());
    await edgeCtx.close();
    record('S9', '桌面视口（1280px）与 601px 边界：触摸拖动不触发抽屉手势，面板保持打开',
        d9.mid && d9.mid.swiping === false && s9.swiping === false
        && s9.overlayHidden === false && s9.dialogOpen === true
        && d9e.mid && d9e.mid.swiping === false && s9e.swiping === false
        && s9e.overlayHidden === false && s9e.dialogOpen === true,
        JSON.stringify({ desk: { midSwiping: d9.mid && d9.mid.swiping, afterSwiping: s9.swiping, hidden: s9.overlayHidden }, edge601: { midSwiping: d9e.mid && d9e.mid.swiping, afterSwiping: s9e.swiping, hidden: s9e.overlayHidden } }));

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
