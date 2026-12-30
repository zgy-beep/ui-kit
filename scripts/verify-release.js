#!/usr/bin/env node
/**
 * verify-release.js
 * ---------------------------------------------------------------------------
 * 以 package.json.version 为唯一版本源，校验发布前必须一致的静态契约。
 * 零依赖；失败 exit 1 并逐条打印原因。
 *
 * v3.1.7 起：
 *   - 把「版本源一致性」抽成纯函数 checkVersionSources(src, version)，同时覆盖
 *     AI-GUIDE 头部、UPGRADING 当前版本、package-lock 两处 version 与 preview 徽标；
 *   - --self-test 对每一项做反向验证（基线 0 失败，逐项写错必红），不再只测时间线；
 *   - 导出 checkVersionSources / runSelfTest 供 test/test-ui-kit.js 断言。
 */

'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ROOT = path.resolve(__dirname, '..');

function read(name, root) {
    return fs.readFileSync(path.join(root || ROOT, name), 'utf8');
}
function md5(file) {
    return crypto.createHash('md5').update(fs.readFileSync(file)).digest('hex');
}

/**
 * 版本源一致性（纯函数）。
 * @param {Record<string, string>} src 各文件文本
 * @param {string} version 期望版本
 * @returns {{ failures: string[], notes: string[] }}
 */
function checkVersionSources(src, version) {
    const failures = [];
    const notes = [];
    const fail = (msg) => failures.push(msg);
    const ok = (msg) => notes.push(msg);
    const text = (key) => (src && src[key] != null ? String(src[key]) : '');

    if (src === null || typeof src !== 'object') {
        fail('checkVersionSources 需要源文件对象');
        return { failures, notes };
    }

    if (!text('tokensCss').includes(`ui-kit v${version}`)) fail(`tokens.css 文件头不是 v${version}`);
    else ok('tokens.css 文件头');

    if (!text('componentsCss').includes(`ui-kit v${version}`)) fail(`components.css 文件头不是 v${version}`);
    else ok('components.css 文件头');

    if (!text('apiSrc').includes(`var VERSION = '${version}'`)) fail(`nvui-api.js VERSION 不是 ${version}`);
    else ok('nvui-api.js VERSION');

    let tokensJson = null;
    try {
        tokensJson = JSON.parse(text('tokensJson'));
    } catch (err) {
        fail('tokens.json 解析失败: ' + err.message);
    }
    if (tokensJson) {
        if (tokensJson.version !== version) fail(`tokens.json version=${tokensJson.version}，期望 ${version}`);
        else ok('tokens.json version');
    }

    const kitVersionMatch = text('tokensCss').match(/--nvui-kit-version:\s*"?([^";\s]+)"?/);
    if (!kitVersionMatch) fail('tokens.css 缺少 --nvui-kit-version');
    else if (kitVersionMatch[1] !== version) fail(`--nvui-kit-version=${kitVersionMatch[1]}，期望 ${version}`);
    else ok('--nvui-kit-version');

    if (!text('readme').includes(`版本：**v${version}**`)) fail(`README 标题版本不是 v${version}`);
    else ok('README 标题版本');

    if (!text('preview').includes(`UI Kit v${version}`)) fail(`preview.html 标题不是 v${version}`);
    else ok('preview.html 标题');
    if (!text('preview').includes(`>v${version}<`)) fail(`preview.html 页面徽标不是 v${version}`);
    else ok('preview.html 徽标');

    if (!text('aiGuide').includes(`版本：**v${version}**`)) fail(`AI-GUIDE 头部版本不是 v${version}`);
    else ok('AI-GUIDE 头部版本');

    if (!text('changelog').includes(`## v${version}`)) fail(`CHANGELOG 缺少 v${version} 条目`);
    else ok('CHANGELOG 条目');

    if (!text('upgrading').includes(`# UPGRADING · v${version}`)) fail(`UPGRADING 标题不是 v${version}`);
    else ok('UPGRADING 标题');
    if (!text('upgrading').includes(`当前版本是 v${version}`)) fail(`UPGRADING 当前版本不是 v${version}`);
    else ok('UPGRADING 当前版本');

    let packageLock = null;
    try {
        packageLock = JSON.parse(text('packageLock'));
    } catch (err) {
        fail('package-lock.json 解析失败: ' + err.message);
    }
    if (packageLock) {
        if (packageLock.version !== version) fail(`package-lock.json version=${packageLock.version}，期望 ${version}`);
        else ok('package-lock.json version');
        const rootPkg = packageLock.packages && packageLock.packages[''];
        const rootVer = rootPkg && rootPkg.version;
        if (rootVer !== version) fail(`package-lock.json packages[""].version=${rootVer}，期望 ${version}`);
        else ok('package-lock.json packages[""].version');
    }

    return { failures, notes };
}

/* README §11.4 版本时间线：必须含当前版本行。
   反向验证用 --self-test：把合成文本喂给同一判定函数，证明「版本写错时会红」。 */
function hasTimelineRow(text, v) {
    const i = text.indexOf('### 11.4');
    if (i === -1) return false;
    return text.slice(i).includes(`| v${v} |`);
}

function fixture(version) {
    return {
        tokensCss: ` * 版本：ui-kit v${version}（语义化版本）\n    --nvui-kit-version: ${version};`,
        componentsCss: ` * 版本：ui-kit v${version}；依赖：tokens.css`,
        apiSrc: `var VERSION = '${version}';`,
        tokensJson: JSON.stringify({ version }),
        readme: `> 版本：**v${version}**（2026-12-30）· 设计语言 Flat Glass`,
        preview: `<title>SillyTavern UI Kit v${version} · Flat Glass 组件预览</title>\n<span class="nvui-badge">v${version}</span>`,
        aiGuide: `> 版本：**v${version}** · 适用对象：SillyTavern 插件开发者`,
        changelog: `## v${version}（2026-12-30）· 示例（PATCH）`,
        upgrading: `# UPGRADING · v${version}\n\n当前版本是 v${version}。`,
        packageLock: JSON.stringify({ version, packages: { '': { version } } }),
    };
}

/**
 * 反向自检：
 *   - 基线 fixture 必须 0 失败；
 *   - 14 项版本源逐项写错必须报失败；
 *   - README 时间线 3 个用例（命中 / 版本不匹配 / 缺章节）。
 * @returns {{ total: number, passed: number, failures: string[] }}
 */
function runSelfTest() {
    const V = '9.9.9';
    const failures = [];
    let total = 0;
    let passed = 0;

    const base = checkVersionSources(fixture(V), V);
    total += 1;
    if (base.failures.length) failures.push(`基线 fixture 应 0 失败，实际：${base.failures.join('; ')}`);
    else passed += 1;

    const mutations = [
        ['tokens.css 文件头', (s) => { s.tokensCss = s.tokensCss.replace(`ui-kit v${V}`, 'ui-kit v0.0.0'); }],
        ['components.css 文件头', (s) => { s.componentsCss = s.componentsCss.replace(`ui-kit v${V}`, 'ui-kit v0.0.0'); }],
        ['nvui-api.js VERSION', (s) => { s.apiSrc = `var VERSION = '0.0.0';`; }],
        ['tokens.json version', (s) => { s.tokensJson = JSON.stringify({ version: '0.0.0' }); }],
        ['tokens.css --nvui-kit-version', (s) => { s.tokensCss = s.tokensCss.replace(`--nvui-kit-version: ${V};`, '--nvui-kit-version: 0.0.0;'); }],
        ['README 头部版本', (s) => { s.readme = s.readme.replace(`v${V}`, 'v0.0.0'); }],
        ['preview.html 标题', (s) => { s.preview = s.preview.replace(`UI Kit v${V}`, 'UI Kit v0.0.0'); }],
        ['preview.html 徽标', (s) => { s.preview = s.preview.replace(`>v${V}<`, '>v0.0.0<'); }],
        ['AI-GUIDE 头部版本', (s) => { s.aiGuide = s.aiGuide.replace(`v${V}`, 'v0.0.0'); }],
        ['CHANGELOG 条目', (s) => { s.changelog = s.changelog.replace(`## v${V}`, '## v0.0.0'); }],
        ['UPGRADING 标题', (s) => { s.upgrading = s.upgrading.replace(`# UPGRADING · v${V}`, '# UPGRADING · v0.0.0'); }],
        ['UPGRADING 当前版本', (s) => { s.upgrading = s.upgrading.replace(`当前版本是 v${V}`, '当前版本是 v0.0.0'); }],
        ['package-lock 顶层 version', (s) => {
            const lock = JSON.parse(s.packageLock); lock.version = '0.0.0'; s.packageLock = JSON.stringify(lock);
        }],
        ['package-lock packages[""] version', (s) => {
            const lock = JSON.parse(s.packageLock); lock.packages[''].version = '0.0.0'; s.packageLock = JSON.stringify(lock);
        }],
    ];

    for (const [label, mutate] of mutations) {
        total += 1;
        const src = fixture(V);
        mutate(src);
        const res = checkVersionSources(src, V);
        if (!res.failures.length) failures.push(`写错「${label}」未被拦截`);
        else passed += 1;
    }

    const timelineCases = [
        ['### 11.4 版本时间线（摘要）\n\n| v1.2.3 | 2026-01-01 |', '1.2.3', true],
        ['### 11.4 版本时间线（摘要）\n\n| v1.2.4 | 2026-01-01 |', '1.2.3', false],
        ['## 11. 版本管理\n\n无时间线', '1.2.3', false],
    ];
    for (const [text, v, expect] of timelineCases) {
        total += 1;
        const got = hasTimelineRow(text, v);
        if (got !== expect) failures.push(`时间线用例写错：got ${got}, expect ${expect}`);
        else passed += 1;
    }

    return { total, passed, failures };
}

function main() {
    const argv = process.argv.slice(2);
    const failures = [];
    const notes = [];
    const ok = (msg) => notes.push(msg);
    const fail = (msg) => failures.push(msg);

    const src = {
        tokensCss: read('tokens.css'),
        componentsCss: read('components.css'),
        apiSrc: read('nvui-api.js'),
        tokensJson: read('tokens.json'),
        readme: read('README.md'),
        preview: read('preview.html'),
        aiGuide: read('AI-GUIDE.md'),
        changelog: read('CHANGELOG.md'),
        upgrading: read('UPGRADING.md'),
        packageLock: read('package-lock.json'),
    };
    const pkg = JSON.parse(read('package.json'));
    const version = String(pkg.version || '');
    const semverOk = /^\d+\.\d+\.\d+$/.test(version);
    if (!semverOk) fail(`package.json.version 不是合法 semver: ${version}`);
    else ok(`version=${version}`);

    const versionRes = checkVersionSources(src, version);
    notes.push(...versionRes.notes);
    failures.push(...versionRes.failures);

    const tokensJson = JSON.parse(src.tokensJson);
    const darkCount = Object.keys(tokensJson.dark || {}).length;
    if (darkCount !== 113) fail(`tokens.json dark 令牌 ${darkCount}，期望 113`);
    else ok('tokens.json dark 113');

    const componentsCssClean = src.componentsCss.replace(/\/\*[\s\S]*?\*\//g, '');
    const important = (componentsCssClean.match(/!important/g) || []).length;
    if (important !== 18) fail(`components.css !important=${important}，期望 18`);
    else ok('!important 18');

    /* 升级文档：UPGRADING 是常青入口，MIGRATION-v2 是 v2 全系速查。
       v3 起每开一个 MAJOR 都要有一份 MIGRATION-v<major>.md —— 破坏性变更不能只写在 CHANGELOG 里。
       判据跟着 major 走，升到 v4 时要求的是 MIGRATION-v4.md，不用改这段代码。 */
    const docList = ['UPGRADING.md', 'MIGRATION-v2.md'];
    const majorVersion = Number(version.split('.')[0]);
    if (majorVersion >= 3) docList.push(`MIGRATION-v${majorVersion}.md`);
    for (const doc of docList) {
        if (!fs.existsSync(path.join(ROOT, doc))) fail(`缺少升级文档 ${doc}`);
        else ok(`升级文档 ${doc}`);
    }

    /* 流程规范文档：发布动作、提交纪律、issue 关闭判据的唯一出处。
       缺章节说明有人只删了文档没改流程，发布前必须拦住。 */
    const maintainDoc = read('MAINTAINING.md');
    const maintainSections = ['## 1. 提交规范', '## 2. 版本迭代规范', '## 3. GitHub Issue 维护规范'];
    const missingSections = maintainSections.filter((h) => !maintainDoc.includes(h));
    if (missingSections.length) fail(`MAINTAINING.md 缺少章节：${missingSections.join(' / ')}`);
    else ok('MAINTAINING.md 三章齐全（提交 / 版本 / Issue）');

    const TPL = path.join(ROOT, 'st-extension-template', 'ui-kit');
    for (const name of ['tokens.css', 'components.css', 'nvui-api.js', 'tokens.json']) {
        const rootFile = path.join(ROOT, name);
        const tplFile = path.join(TPL, name);
        if (!fs.existsSync(tplFile)) { fail(`模板缺少 ${name}`); continue; }
        const rootMd5 = md5(rootFile);
        const tplMd5 = md5(tplFile);
        if (rootMd5 !== tplMd5) fail(`模板 ${name} MD5 不一致`);
        else ok(`模板 ${name} MD5`);
    }

    if (!hasTimelineRow(src.readme, version)) fail(`README §11.4 版本时间线缺少 v${version} 行`);
    else ok('README §11.4 时间线');

    if (argv.includes('--self-test')) {
        const res = runSelfTest();
        for (const msg of res.failures) console.error(`  SELFTEST FAIL ${msg}`);
        if (res.failures.length) process.exit(1);
        console.log(`  SELFTEST PASS ${res.passed}/${res.total}（基线 0 失败，逐项写错必红）`);
    }

    const cdnRe = new RegExp(`@v?${version.replace(/\./g, '\\.')}`, 'g');
    const cdnCount = (src.readme.match(cdnRe) || []).length;
    if (cdnCount < 3) fail(`README CDN 示例未锁定 @v${version}（命中 ${cdnCount} 次）`);
    else ok(`README CDN tag v${version}`);

    console.log(`=== verify:release (v${version}) ===`);
    notes.forEach((n) => console.log('  PASS', n));
    if (failures.length) {
        failures.forEach((f) => console.error('  FAIL', f));
        process.exit(1);
    }
    console.log('全部通过。');
}

if (require.main === module) {
    main();
}

module.exports = { checkVersionSources, hasTimelineRow, runSelfTest };
