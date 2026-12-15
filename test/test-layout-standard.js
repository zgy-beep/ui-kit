#!/usr/bin/env node
/**
 * 组件大小与间距标准守护（v3.1.2 标准）
 * ---------------------------------------------------------------------------
 * 锁定三件事：
 *   1. 公开控件高度只有 md=32 / sm=28 两档，主控件与小按钮都消费 token；
 *   2. components.css 的布局间距属性不写刻度外 px（仅保留 sr-only 的光学 -1px）；
 *   3. 面板密度与 footer 尺寸有受控入口，README / AI-GUIDE 同步记录标准。
 * 零依赖；可由 `npm test`、`npm run test:layout-standard` 单独执行。
 */
'use strict';

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const api = require(path.join(ROOT, 'nvui-api.js'));
const tokensCss = fs.readFileSync(path.join(ROOT, 'tokens.css'), 'utf8');
const componentsCss = fs.readFileSync(path.join(ROOT, 'components.css'), 'utf8');
const apiSrc = fs.readFileSync(path.join(ROOT, 'nvui-api.js'), 'utf8');
const readme = fs.readFileSync(path.join(ROOT, 'README.md'), 'utf8');
const aiGuide = fs.readFileSync(path.join(ROOT, 'AI-GUIDE.md'), 'utf8');
const stripComments = (text) => text.replace(/\/\*[\s\S]*?\*\//g, '');
const css = stripComments(componentsCss);

const checks = [];
function check(name, ok, detail) {
    checks.push({ name, ok: !!ok });
    console.log(`[${ok ? 'PASS' : 'FAIL'}] ${name}${detail ? '  ->  ' + detail : ''}`);
}

function rootToken(name) {
    const match = tokensCss.match(new RegExp(name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s*:\\s*([^;]+);'));
    return match ? match[1].trim() : '';
}

console.log('\n=== 组件大小与间距标准 ===');

const expectedSpaces = {
    '--nvui-space-05': '2px',
    '--nvui-space-1': '4px',
    '--nvui-space-15': '6px',
    '--nvui-space-2': '8px',
    '--nvui-space-25': '10px',
    '--nvui-space-3': '12px',
    '--nvui-space-4': '16px',
    '--nvui-space-5': '20px',
    '--nvui-space-6': '24px',
};
const spaceDrift = Object.entries(expectedSpaces)
    .filter(([name, value]) => rootToken(name) !== value)
    .map(([name, value]) => `${name}: 期望 ${value} / 实际 ${rootToken(name) || '缺失'}`);
check('间距刻度保持 4px 基准 + 2/6/10 半档（9 个 token）', spaceDrift.length === 0, spaceDrift.join(' | '));

check('控件高度两档：md=32px / sm=28px',
    rootToken('--nvui-control-h') === '32px' && rootToken('--nvui-control-h-sm') === '28px');

const btnBase = (css.match(/(?:^|\n)\.nvui-btn\s*\{[^}]*\}/) || [''])[0];
const btnSmall = (css.match(/(?:^|\n)\.nvui-btn\.is-sm\s*\{[^}]*\}/) || [''])[0];
const iconBtn = (css.match(/(?:^|\n)\.nvui-icon-btn\s*\{[^}]*\}/) || [''])[0];
const inputBase = (css.match(/(?:^|\n)\.nvui-input\s*\{[^}]*\}/) || [''])[0];
check('默认按钮 / 输入框消费 --nvui-control-h',
    /min-height:\s*var\(--nvui-control-h\)/.test(btnBase)
    && /min-height:\s*var\(--nvui-control-h\)/.test(inputBase));
check('小按钮与图标按钮消费 --nvui-control-h-sm（统一为 28px）',
    /min-height:\s*var\(--nvui-control-h-sm\)/.test(btnSmall)
    && /width:\s*var\(--nvui-control-h-sm\)/.test(iconBtn)
    && /height:\s*var\(--nvui-control-h-sm\)/.test(iconBtn));

const spacingDeclRe = /(?<![\w-])(gap|row-gap|column-gap|padding(?:-(?:inline|block|top|right|bottom|left))?|margin(?:-(?:inline|block|top|right|bottom|left))?)\s*:\s*([^;{}]+);/g;
const rawSpacing = [...css.matchAll(spacingDeclRe)]
    .filter((match) => /-?\d*\.?\d+px/.test(match[2]))
    .map((match) => `${match[1]}: ${match[2].trim()}`);
check('components.css 布局间距不写刻度外 px（仅保留 sr-only 光学 -1px）',
    rawSpacing.length === 1 && rawSpacing[0] === 'margin: -1px', rawSpacing.join(' | ') || '无原始 px');

check('compact 密度只收紧容器 / 重复行节奏，全部走 token',
    /\.nvui-panel\.is-compact \.nvui-panel-body\s*\{[^}]*padding:\s*var\(--nvui-space-3\)/.test(css)
    && /\.nvui-panel\.is-compact \.nvui-input-row,\s*\.nvui-panel\.is-compact \.nvui-switch-row\s*\{[^}]*padding-top:\s*var\(--nvui-space-15\)/.test(css)
    && /\.nvui-panel\.is-compact \.nvui-stack\s*\{[^}]*gap:\s*var\(--nvui-space-2\)/.test(css));

check('API：默认 comfortable 密度 + compact 类受控注入',
    api.defaults && api.defaults.createPanel && api.defaults.createPanel.density === 'comfortable'
    && /function panelDensityClass\(options\)/.test(apiSrc)
    && /density === 'compact'\) return ' is-compact'/.test(apiSrc)
    && /'nvui-panel' \+ panelDensityClass\(opts\)/.test(apiSrc));
check('API：footer.size 只接受 sm / md，sm 映射 is-sm',
    /function footerButtonClass\(safeVariant, requestedSize\)/.test(apiSrc)
    && /size !== 'sm' && size !== 'md'/.test(apiSrc)
    && /size === 'sm' \? ' is-sm' : ''/.test(apiSrc)
    && /footerButtonClass\(safeV, b\.size\)/.test(apiSrc));

check('README 同步记录尺寸 / 间距契约、密度与 API 尺寸参数',
    readme.includes('组件大小与间距契约')
    && readme.includes('--nvui-control-h-sm')
    && readme.includes("density: 'compact'")
    && readme.includes('footer.size'));
check('AI-GUIDE 同步记录组件几何硬约束与密度入口',
    aiGuide.includes('组件大小与间距')
    && aiGuide.includes("density: 'compact'")
    && aiGuide.includes("size: 'sm'"));

const failed = checks.filter((item) => !item.ok);
console.log(`\n布局标准：${checks.length} 项检查，${failed.length} 项失败。`);
if (failed.length) process.exit(1);
