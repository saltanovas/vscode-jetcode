// Keep icon colours in the selected row of extension tree views.
// VS Code recolours these icons with two kinds of rule. CSS can't bring back whatever colour an icon
// had before, so stop those rules from matching while the theme is active.
(() => {
    const key = Symbol.for('jetcode.workbench.treeIcons');
    window[key]?.();
    const tree = '.customview-tree .monaco-list';
    const otherThemes = `.monaco-workbench:not(.${THEME_CLASS}) `;
    const selectionIcon = /^var\(--vscode-list-(in)?activeSelectionIconForeground\)$/;

    function exclude(sheet, matches) {
        let rules;
        try {
            rules = sheet.cssRules;
        } catch {
            return; // A stylesheet from another origin can't be read.
        }
        for (const rule of rules) {
            const selector = rule.selectorText;
            if (!selector || selector.includes(otherThemes) || !matches(rule)) continue;
            rule.selectorText = selector
                .split(',')
                .map((part) => otherThemes + part.trim())
                .join(', ');
        }
    }

    // 1. The bundled stylesheet forces the icon before the label to the text colour.
    for (const sheet of document.styleSheets) {
        exclude(
            sheet,
            ({ selectorText, style }) =>
                selectorText.startsWith(tree + ' .monaco-list-row.selected') &&
                selectorText.includes('.custom-view-tree-node-item-icon') &&
                style.getPropertyPriority('color') === 'important',
        );
    }

    // 2. Every list also writes its own stylesheet, which recolours all icons in the row, including
    // the action buttons. VS Code rewrites it on theme changes, so check it whenever a tree gets focus.
    function focus({ target }) {
        const list = target.closest?.(tree);
        for (const style of list?.querySelectorAll(':scope > style') ?? [])
            exclude(style.sheet, (rule) => selectionIcon.test(rule.style.color));
    }

    document.addEventListener('focusin', focus);
    window[key] = () => document.removeEventListener('focusin', focus);
})();
