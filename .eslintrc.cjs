'use strict';

/* 独立代码质量检查（v3.5.1，不接入 verify:all 硬门）：
 *   - 运行资产 nvui-api.js 坚持 ES5/UMD 风格，no-var 关闭；
 *   - scripts / test 是 Node CLI 与回归脚本，no-console 关闭；
 *   - max-len 只约束发布与工程脚本（120 字符），忽略注释 / 字符串 / 模板字符串 / 正则 / URL；
 *   - 历史探针与模板镜像不重复检查（模板副本由 MD5 门禁保证与根文件一致）。 */
module.exports = {
    root: true,
    env: { browser: true, node: true, es2022: true },
    parserOptions: { ecmaVersion: 2022, sourceType: 'script' },
    ignorePatterns: [
        'node_modules/',
        'dist/',
        'st-lab-out/',
        'graphify-out/',
        'test/archive/',
        'test/probe/',
        'st-extension-template/ui-kit/nvui-api.js',
    ],
    rules: {
        'no-var': 'off',
        'no-console': 'off',
    },
    overrides: [
        {
            files: ['st-extension-template/index.js'],
            parserOptions: { sourceType: 'module' },
        },
        {
            files: ['nvui-api.js', 'scripts/**/*.js', 'st-extension-template/index.js'],
            rules: {
                'max-len': ['error', {
                    code: 120,
                    ignoreUrls: true,
                    ignoreStrings: true,
                    ignoreTemplateLiterals: true,
                    ignoreRegExpLiterals: true,
                    ignoreComments: true,
                }],
            },
        },
    ],
};
