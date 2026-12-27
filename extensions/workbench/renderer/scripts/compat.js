// Report VS Code markup that the styles and scripts rely on but can no longer find.
// Help > Toggle Developer Tools > Console shows the warnings, each once per window.
(() => {
    const key = Symbol.for('jetcode.workbench.compat');
    window[key]?.();
    const startupDelay = 15000;
    // [part, what it must contain]. Parts that are not on screen yet are skipped.
    const expected = [
        ['.monaco-workbench', ['.part.titlebar', '.part.statusbar']],
        ['.part.titlebar', ['.titlebar-left', '.titlebar-center', '.titlebar-right']],
        ['.part.statusbar', ['.statusbar-item .statusbar-item-label']],
        ['.part.editor .tabs-container > .tab', ['.tab-label .label-name', '.tab-actions']],
        ['.quick-input-widget', ['.quick-input-header', '.quick-input-box input', '.quick-input-list .monaco-list']],
        ['.suggest-widget', ['.monaco-list']],
    ];
    const reported = new Set();

    function report(problem) {
        if (reported.has(problem)) return;
        reported.add(problem);
        const version = /\bCode[^/ ]*\/([\d.]+)/.exec(navigator.userAgent)?.[1] ?? 'unknown';
        console.warn(`[jetcode.workbench] VS Code ${version}: ${problem}`);
    }

    function check() {
        const root = document.querySelector('.monaco-workbench');
        if (!root?.classList.contains(THEME_CLASS)) return;
        for (const [part, children] of expected) {
            const element = root.matches(part) ? root : root.querySelector(part);
            if (!element) continue;
            for (const child of children) {
                if (!element.querySelector(child)) report(`${part} has no ${child}`);
            }
        }
        const decorated = '.tabs-container > .tab [class*="monaco-decoration-itemColor-"]';
        for (const label of root.querySelectorAll(decorated)) {
            for (const name of label.classList) {
                if (name.startsWith('monaco-decoration-itemColor-') && !TAB_DECORATIONS.has(name))
                    report(`unknown tab decoration ${name}. Check tab-decorations.cjs`);
            }
        }
    }

    // Widgets appear on first use. Leaving the window is a free moment to look at them.
    const timer = setTimeout(check, startupDelay);
    window.addEventListener('blur', check);
    window[key] = () => {
        clearTimeout(timer);
        window.removeEventListener('blur', check);
    };
})();
