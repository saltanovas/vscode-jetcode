// Keep icon colours in the selected row of extension tree views.
// VS Code forces these icons to the text colour with !important. CSS can't bring back whatever
// colour an icon had before, so stop that one rule from matching while the theme is active.
(() => {
    const row = '.customview-tree .monaco-list .monaco-list-row.selected';
    const otherThemes = `.monaco-workbench:not(.${THEME_CLASS}) `;
    for (const sheet of document.styleSheets) {
        let rules;
        try {
            rules = sheet.cssRules;
        } catch {
            continue; // A stylesheet from another origin can't be read.
        }
        for (const rule of rules) {
            const selector = rule.selectorText;
            if (
                selector?.includes(row) &&
                selector.includes('.custom-view-tree-node-item-icon') &&
                !selector.includes(otherThemes) &&
                rule.style.getPropertyPriority('color') === 'important'
            )
                rule.selectorText = selector.replaceAll(row, otherThemes + row);
        }
    }
})();
