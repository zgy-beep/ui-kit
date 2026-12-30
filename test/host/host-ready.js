'use strict';
/**
 * 宿主实机测试前置（宿主版本无关）
 * ---------------------------------------------------------------------------
 * SillyTavern 1.20+ 在空 dataRoot 首次启动时会弹出「欢迎来到 SillyTavern!」
 * 等 <dialog class="popup"> 模态（top layer）。它挡在 kit 面板上方并拦截
 * 焦点 / 键盘，会让宿主冒烟在「点击命中自身 / Tab 循环 / Esc 关闭 / 焦点归还 /
 * 宿主模态让位还原」上误报。
 *
 * 这里在注入 kit 之前逐个点掉已打开的宿主弹窗：只点击弹窗自带的确认或关闭
 * 按钮（不写宿主 localStorage / settings），并返回被关闭弹窗的标识列表。
 */
async function dismissHostDialogs(page, options) {
    const limit = (options && options.limit) || 6;
    const dismissed = [];
    for (let i = 0; i < limit; i++) {
        const label = await page.evaluate(() => {
            const openers = [...document.querySelectorAll('dialog.popup[open], dialog[open].popup, dialog[open][data-id]')];
            const dlg = openers[0];
            if (!dlg) return null;
            const name = dlg.getAttribute('data-id') || dlg.className || 'dialog';
            const confirm = dlg.querySelector('.popup-button-ok, #dialogue_popup_ok');
            const close = dlg.querySelector('.popup-button-close, .popup-close');
            if (confirm) { confirm.click(); return name; }
            if (close) { close.click(); return name; }
            if (typeof dlg.close === 'function') { dlg.close(); return name; }
            return null;
        });
        if (!label) break;
        dismissed.push(label);
        await page.waitForTimeout(400);
    }
    return dismissed;
}

module.exports = { dismissHostDialogs };
