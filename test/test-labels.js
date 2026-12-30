#!/usr/bin/env node
/**
 * 可配置 ARIA / 内置文案守护（v3.2.0）
 * ---------------------------------------------------------------------------
 * 纯 Node 单测（零 DOM，不依赖浏览器）：
 *   1. NVUI.config.labels 默认 null，defaults.createPanel / showToast 声明 labels: null；
 *   2. nvui-api.js 的 DEFAULT_LABELS 19 项默认中文文案逐字锁定（v3.5.0 起含 swipeCloseLabel）；
 *   3. 目标 ARIA 位置不再残留硬编码中文字面量，全部走 labels 变量；
 *   4. resolveLabels / pickLabel 的「非空字符串才覆盖」规则存在；
 *   5. README / AI-GUIDE 同步记录 labels 入口与英文示例。
 * 可由 `npm run test:labels` 单独执行，也被 test/test-ui-kit.js 调用。
 */
'use strict';

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const api = require(path.join(ROOT, 'nvui-api.js'));
const apiSrc = fs.readFileSync(path.join(ROOT, 'nvui-api.js'), 'utf8');
const readme = fs.readFileSync(path.join(ROOT, 'README.md'), 'utf8');
const aiGuide = fs.readFileSync(path.join(ROOT, 'AI-GUIDE.md'), 'utf8');

const DEFAULT_LABEL_ENTRIES = [
    ['panelFallbackTitle', '面板'],
    ['overlayLabel', '{title} 浮层'],
    ['actionsLabel', '操作'],
    ['themeToggleTitle', '切换主题'],
    ['themeToDarkLabel', '切换为深色主题'],
    ['themeToLightLabel', '切换为浅色主题'],
    ['closePanelLabel', '关闭面板'],
    ['swipeCloseLabel', '下滑关闭面板'],
    ['tabsLabel', '面板分区'],
    ['bottomNavLabel', '面板分区（手机）'],
    ['resizeLabel', '调整面板尺寸（方向键调整，Shift 加速，Home 复位）'],
    ['resizeTitle', '拖拽或方向键调整尺寸'],
    ['resizeValueText', '{w} × {h} 像素'],
    ['updateAvailable', '版本更新可用'],
    ['updateAvailableVersion', '发现新版本: {version}'],
    ['updateBadge', '新版本可用'],
    ['updateBadgeVersion', 'v{version} 可用'],
    ['toastLayerLabel', '通知层'],
    ['closeToastLabel', '关闭通知'],
];

function extractDefaultsBlock() {
    const start = apiSrc.indexOf('var DEFAULT_LABELS = Object.freeze({');
    if (start === -1) return '';
    const end = apiSrc.indexOf('});', start);
    return end === -1 ? '' : apiSrc.slice(start, end + 3);
}

function runLabelsChecks() {
    const checks = [];
    const check = (name, ok, detail) => {
        checks.push({ name, ok: !!ok, detail: detail || '' });
    };

    check('Node 侧 config.labels 默认为 null，defaults 两处声明 labels: null',
        api.config && api.config.labels === null
        && api.defaults && api.defaults.createPanel && api.defaults.createPanel.labels === null
        && api.defaults.showToast && api.defaults.showToast.labels === null);

    const block = extractDefaultsBlock();
    const missing = DEFAULT_LABEL_ENTRIES.filter(([key, value]) =>
        !block.includes(`${key}: '${value}',`));
    check(`DEFAULT_LABELS 锁定 ${DEFAULT_LABEL_ENTRIES.length} 项默认中文文案`,
        !!block && missing.length === 0,
        missing.length ? '缺少: ' + missing.map((e) => e[0]).join(', ') : '');

    const apiNoDefaults = block ? apiSrc.replace(block, '') : apiSrc;
    const hardcoded = [
        "'aria-label': '关闭面板'",
        "'aria-label': '操作'",
        "'aria-label': '面板分区'",
        "'aria-label': '面板分区（手机）'",
        "'aria-label': '关闭通知'",
        "'aria-label': '通知层'",
        "title: '切换主题'",
        "'切换为深色主题' : '切换为浅色主题'",
        "'调整面板尺寸（方向键调整，Shift 加速，Home 复位）'",
        "'拖拽或方向键调整尺寸'",
        "dialogTitleStr + ' 浮层'",
        "('版本更新可用')",
        "('发现新版本: ' + verStr)",
        "'v' + verStr + ' 可用'",
        "'新版本可用'",
        "w + ' × ' + h + ' 像素'",
    ].filter((needle) => apiNoDefaults.includes(needle));
    check('目标 ARIA / 内置文案位置不残留硬编码中文字面量',
        hardcoded.length === 0,
        hardcoded.length ? '残留: ' + hardcoded.join(' | ') : '');

    check('labels 优先级解析与非法值回退规则在位',
        /var labels = resolveLabels\(opts\.labels\);/.test(apiSrc)
        && /function pickLabel\(override, base, key, fallback\)/.test(apiSrc)
        && /if \(typeof v === 'string' && v !== ''\) return v;/.test(apiSrc)
        && /if \(typeof b === 'string' && b !== ''\) return b;/.test(apiSrc)
        && /var labels = ctx\.labels \|\| resolveLabels\(\);/.test(apiSrc)
        && /function formatLabel\(template, vars\)/.test(apiSrc));

    check('主题切换 aria-label 随状态使用 labels 并在点击后刷新',
        apiSrc.includes('curLight ? labels.themeToDarkLabel : labels.themeToLightLabel')
        && apiSrc.includes("light ? labels.themeToDarkLabel : labels.themeToLightLabel"));

    check('README / AI-GUIDE 同步记录 labels 入口与英文示例',
        readme.includes('createPanel({ labels') && readme.includes('showToast({ labels')
        && readme.includes('NVUI.config.labels')
        && readme.includes('closePanelLabel') && readme.includes('Close panel')
        && aiGuide.includes('labels') && aiGuide.includes('closePanelLabel'));

    return checks;
}

if (require.main === module) {
    const checks = runLabelsChecks();
    for (const c of checks) {
        console.log(`[${c.ok ? 'PASS' : 'FAIL'}] ${c.name}${c.detail ? '  ->  ' + c.detail : ''}`);
    }
    const failed = checks.filter((c) => !c.ok);
    console.log(`\n文案可配置：${checks.length} 项检查，${failed.length} 项失败。`);
    if (failed.length) process.exit(1);
}

module.exports = { runLabelsChecks, DEFAULT_LABEL_ENTRIES };
