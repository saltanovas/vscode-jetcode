// CSS supplies the mode and action. Only the position changes during navigation.
(() => {
    const key = Symbol.for('jetcode.workbench.palette');
    window[key]?.();
    const inputSelector = `.${THEME_CLASS} .quick-input-box input`;
    const footer = document.createElement('div');
    footer.className = 'dc-palette-footer';
    footer.hidden = true; // Visible only under the theme's Quick Access selectors.
    footer.setAttribute('aria-hidden', 'true');
    const enter = document.createElement('kbd');
    const escape = document.createElement('kbd');
    enter.textContent = '↵';
    escape.textContent = 'esc';
    footer.append(enter, document.createElement('span'), escape, 'Close');

    let input;
    const observer = new MutationObserver(update);
    function reset() {
        observer.disconnect();
        footer.remove();
        input = undefined;
    }

    function update() {
        const widget = input.closest('.quick-input-widget');
        if (!widget?.isConnected || widget.style.display === 'none') return reset();
        const row = document.getElementById(input.getAttribute('aria-activedescendant'));
        if (!row?.ariaPosInSet || !row.ariaSetSize || !widget.contains(row)) {
            footer.remove();
            return;
        }
        const position = row.ariaPosInSet + ' of ' + row.ariaSetSize;
        if (footer.dataset.position !== position) footer.dataset.position = position;
        if (!footer.isConnected) widget.append(footer);
    }

    function focus({ target }) {
        if (target === input || !target?.matches(inputSelector)) return;
        reset();
        const widget = target.closest('.quick-input-widget');
        if (!widget) return;
        input = target;
        observer.observe(widget, { attributeFilter: ['style'] });
        observer.observe(input, { attributeFilter: ['aria-activedescendant', 'placeholder'] });
        const list = widget.querySelector('.quick-input-list');
        // Observe row metadata only. Icons and highlighted text change on every keystroke.
        if (list)
            observer.observe(list, { subtree: true, attributeFilter: ['aria-setsize', 'aria-posinset'] });
        update();
    }

    document.addEventListener('focusin', focus);
    focus({ target: document.activeElement });
    window[key] = () => {
        document.removeEventListener('focusin', focus);
        reset();
    };
})();
