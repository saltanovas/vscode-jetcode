// Show search prefixes in empty Quick Open and contextual actions once typing starts.
(() => {
    const key = Symbol.for('jetcode.workbench.palette');
    window[key]?.();
    const inputSelector = `.${THEME_CLASS} .quick-input-box input`;
    const footer = document.createElement('div');
    footer.className = 'dc-palette-footer';
    footer.hidden = true; // Visible only under the theme's Quick Access selectors.
    footer.setAttribute('aria-hidden', 'true');
    const prefixes = [
        ['>', 'Commands'],
        ['@', 'File symbols'],
        ['#', 'Workspace symbols'],
        [':', 'Line'],
    ];
    function setHints(mode) {
        if (footer.dataset.mode === mode) return;
        footer.dataset.mode = mode;
        footer.replaceChildren();
        const hints =
            mode === 'actions'
                ? [
                      ['↵', document.createElement('span')],
                      ['esc', 'Close'],
                  ]
                : prefixes;
        for (const [key, label] of hints) {
            const cap = document.createElement('kbd');
            cap.textContent = key;
            footer.append(cap, label);
        }
    }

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
        const empty = !input.value && input.placeholder.startsWith('Search files by name');
        setHints(empty ? 'prefixes' : 'actions');
        const row = document.getElementById(input.getAttribute('aria-activedescendant'));
        if (!row?.ariaPosInSet || !row.ariaSetSize || !widget.contains(row)) {
            delete footer.dataset.position;
            if (empty) widget.append(footer);
            else footer.remove();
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
        if (list) observer.observe(list, { subtree: true, attributeFilter: ['aria-setsize', 'aria-posinset'] });
        update();
    }

    function updateHints({ target, isComposing }) {
        if (target !== input || isComposing || !input.placeholder.startsWith('Search files by name')) return;
        if (!input.value || footer.dataset.mode !== 'actions') update();
    }
    document.addEventListener('input', updateHints);
    document.addEventListener('focusin', focus);
    focus({ target: document.activeElement });
    window[key] = () => {
        document.removeEventListener('input', updateHints);
        document.removeEventListener('focusin', focus);
        reset();
    };
})();
