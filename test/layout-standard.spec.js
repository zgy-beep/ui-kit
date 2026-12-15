'use strict';

/**
 * 组件大小与间距标准的浏览器回归：
 *   - 默认控件 32px；小按钮 / 图标按钮 28px；输入框 32px；
 *   - 标准间距：操作组 8px、堆栈 12px；
 *   - createPanel({ density: 'compact' }) 只收紧容器/重复行，控件高度不变；
 *   - footer.size 支持 sm / md，默认 md。
 * 运行：node test/layout-standard.spec.js
 */

const assert = require('node:assert/strict');
const path = require('node:path');
const browserDeps = require('../scripts/resolve-browser');
const { chromium } = browserDeps.requirePlaywright();

async function main() {
    const browser = await chromium.launch({ executablePath: browserDeps.requireChrome() });
    try {
        const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
        const pageErrors = [];
        page.on('pageerror', (error) => pageErrors.push(error.message));
        await page.setContent('<!doctype html><html><body></body></html>');

        const root = path.join(__dirname, '..');
        await page.addStyleTag({ path: path.join(root, 'tokens.css') });
        await page.addStyleTag({ path: path.join(root, 'components.css') });
        await page.addScriptTag({ path: path.join(root, 'nvui-api.js') });

        const measured = await page.evaluate(() => {
            const fixture = document.createElement('div');
            fixture.innerHTML = [
                '<button type="button" class="nvui-btn" id="std-btn-md">默认按钮</button>',
                '<button type="button" class="nvui-btn is-sm" id="std-btn-sm">小按钮</button>',
                '<button type="button" class="nvui-icon-btn" id="std-icon" aria-label="图标按钮"><i class="fa-solid fa-xmark"></i></button>',
                '<input class="nvui-input" id="std-input" value="x">',
                '<div class="nvui-actions" id="std-actions"><button type="button" class="nvui-btn">A</button><button type="button" class="nvui-btn">B</button></div>',
                '<div class="nvui-stack" id="std-stack"><div>A</div><div>B</div></div>',
                '<div class="nvui-row" id="std-row"><span>A</span><span>B</span></div>',
            ].join('');
            document.body.appendChild(fixture);

            const style = (id) => getComputedStyle(document.getElementById(id));
            const base = {
                tokenH: getComputedStyle(document.documentElement).getPropertyValue('--nvui-control-h').trim(),
                tokenHSm: getComputedStyle(document.documentElement).getPropertyValue('--nvui-control-h-sm').trim(),
                btnMd: style('std-btn-md').minHeight,
                btnSm: style('std-btn-sm').minHeight,
                iconW: style('std-icon').width,
                iconH: style('std-icon').height,
                inputMd: style('std-input').minHeight,
                actionsGap: style('std-actions').gap,
                stackGap: style('std-stack').gap,
                rowGap: style('std-row').gap,
            };

            const normal = NVUI.createPanel({
                id: 'std-normal',
                title: '标准密度',
                tabs: [{ key: 'main', label: '主区' }],
                footer: [
                    { label: '默认' },
                    { label: '小号', size: 'sm' },
                    { label: '中号', size: 'md' },
                ],
            });
            const compact = NVUI.createPanel({
                id: 'std-compact',
                title: '紧凑密度',
                tabs: [{ key: 'main', label: '主区' }],
                density: 'compact',
                footer: [{ label: '默认' }],
            });

            function populate(panel) {
                const stack = document.createElement('div');
                stack.className = 'nvui-stack';
                stack.id = panel.id + '-stack';
                stack.innerHTML = '<div>A</div><div>B</div>';
                panel.addNode('main', stack);
                const loose = document.createElement('div');
                loose.className = 'nvui-stack is-loose';
                loose.id = panel.id + '-loose';
                loose.innerHTML = '<div>A</div><div>B</div>';
                panel.addNode('main', loose);
                panel.addSwitch('main', { label: '开关行', value: false });
                panel.addInput('main', { label: '输入行', value: 'x' });
                panel.addAccordion('main', { title: '分组一', summary: '摘要一', content: [] });
                panel.addAccordion('main', { title: '分组二', summary: '摘要二', content: [] });
            }
            populate(normal);
            populate(compact);
            normal.open();
            compact.open();

            const panelStyle = (panel, selector, prop) => {
                const node = panel.panel.querySelector(selector);
                return node ? getComputedStyle(node)[prop] : 'missing';
            };
            const normalButtons = normal.panel.querySelectorAll('.nvui-panel-footer .nvui-btn');
            const compactButtons = compact.panel.querySelectorAll('.nvui-panel-footer .nvui-btn');
            const panels = {
                normalHasClass: normal.panel.classList.contains('is-compact'),
                compactHasClass: compact.panel.classList.contains('is-compact'),
                normalBodyPad: getComputedStyle(normal.body).paddingTop,
                compactBodyPad: getComputedStyle(compact.body).paddingTop,
                normalHeaderPad: panelStyle(normal, '.nvui-panel-header', 'paddingTop'),
                compactHeaderPad: panelStyle(compact, '.nvui-panel-header', 'paddingTop'),
                normalInputRowPad: panelStyle(normal, '.nvui-input-row', 'paddingTop'),
                compactInputRowPad: panelStyle(compact, '.nvui-input-row', 'paddingTop'),
                normalSwitchRowPad: panelStyle(normal, '.nvui-switch-row', 'paddingTop'),
                compactSwitchRowPad: panelStyle(compact, '.nvui-switch-row', 'paddingTop'),
                normalAccGap: panelStyle(normal, '.nvui-acc', 'marginBottom'),
                compactAccGap: panelStyle(compact, '.nvui-acc', 'marginBottom'),
                compactLastAccGap: (() => {
                    const all = compact.panel.querySelectorAll('.nvui-panel-body .nvui-acc');
                    return all.length ? getComputedStyle(all[all.length - 1]).marginBottom : 'missing';
                })(),
                normalStackGap: panelStyle(normal, '.nvui-stack', 'gap'),
                compactStackGap: panelStyle(compact, '.nvui-stack', 'gap'),
                normalLooseGap: (() => getComputedStyle(document.getElementById('std-normal-loose')).gap)(),
                compactLooseGap: (() => getComputedStyle(document.getElementById('std-compact-loose')).gap)(),
                normalButtonSizes: [...normalButtons].map((b) => ({
                    sm: b.classList.contains('is-sm'),
                    minHeight: getComputedStyle(b).minHeight,
                })),
                compactButtonMinHeight: getComputedStyle(compactButtons[0]).minHeight,
                compactControlHeightUnchanged: getComputedStyle(compactButtons[0]).minHeight,
            };

            normal.destroy();
            compact.destroy();
            return { base, panels };
        });

        assert.equal(pageErrors.length, 0, pageErrors.join('\n'));
        assert.deepEqual(measured.base, {
            tokenH: '32px',
            tokenHSm: '28px',
            btnMd: '32px',
            btnSm: '28px',
            iconW: '28px',
            iconH: '28px',
            inputMd: '32px',
            actionsGap: '8px',
            stackGap: '12px',
            rowGap: '8px',
        });
        console.log('PASS 控件两档 / 标准间距 token 实际计算值');

        assert.deepEqual(measured.panels, {
            normalHasClass: false,
            compactHasClass: true,
            normalBodyPad: '16px',
            compactBodyPad: '12px',
            normalHeaderPad: '12px',
            compactHeaderPad: '8px',
            normalInputRowPad: '10px',
            compactInputRowPad: '6px',
            normalSwitchRowPad: '10px',
            compactSwitchRowPad: '6px',
            normalAccGap: '8px',
            compactAccGap: '4px',
            compactLastAccGap: '0px',
            normalStackGap: '12px',
            compactStackGap: '8px',
            normalLooseGap: '20px',
            compactLooseGap: '16px',
            normalButtonSizes: [
                { sm: false, minHeight: '32px' },
                { sm: true, minHeight: '28px' },
                { sm: false, minHeight: '32px' },
            ],
            compactButtonMinHeight: '32px',
            compactControlHeightUnchanged: '32px',
        });
        console.log('PASS compact 密度只收紧节奏，footer.size 与控件高度保持一致');
    } finally {
        await browser.close();
    }
}

main().catch((error) => {
    console.error(error && error.stack || error);
    process.exit(1);
});
