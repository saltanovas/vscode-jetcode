// Pair the IDE's main glyph with the Java debugger's visible Run CodeLens.
(() => {
    const key = Symbol.for('jetcode.workbench.gutter');
    window[key]?.abort();
    const controller = new AbortController();
    window[key] = controller;
    const options = { capture: true, signal: controller.signal };
    const runIcon = /\/jetcode\.ide-[\d.]+\/icons\/main\.svg"/;
    const runLink = '.codelens-decoration a[title="Run Java Program"]';
    const lineTolerance = 3; // Monaco rounds glyph and CodeLens bounds independently.

    function findRunAction(event) {
        if (!event.isTrusted || event.altKey || event.shiftKey || event.ctrlKey || event.metaKey) return;
        const margin = event.target.closest?.('.glyph-margin-widgets, .margin');
        const editor = margin?.closest('.monaco-editor');
        if (!editor || editor.closest('.monaco-diff-editor')) return;

        // Respect the topmost glyph, including breakpoint overlays.
        const stack = document.elementsFromPoint(event.clientX, event.clientY);
        const glyph = stack.find(
            (el) => el.matches('.glyph-margin-widgets .cgmr') && el.closest('.monaco-editor') === editor,
        );
        if (
            !glyph ||
            glyph.className.includes('debug-breakpoint') ||
            !runIcon.test(getComputedStyle(glyph).backgroundImage)
        )
            return;

        const top = glyph.getBoundingClientRect().top;
        let action;
        for (const link of editor.querySelectorAll(runLink)) {
            if (link.closest('.monaco-editor') !== editor || link.textContent.trim() !== 'Run') continue;
            const box = link.getBoundingClientRect();
            if (!box.height || Math.abs(box.bottom - top) >= lineTolerance) continue;
            const x = box.x + box.width / 2;
            const y = box.y + box.height / 2;
            if (document.elementFromPoint(x, y) !== link) continue;
            if (action) return; // More than one possible target.
            action = { link, clientX: x, clientY: y };
        }
        return action;
    }

    function showPointer(event) {
        if (!findRunAction(event)) return;
        const element = event.target;
        const previous = element.style.cursor;
        element.style.cursor = 'pointer';
        element.addEventListener(
            'mouseleave',
            () => {
                element.style.cursor = previous;
            },
            { once: true },
        );
    }

    // Recheck on press because Monaco recycles glyphs while scrolling.
    function forwardRun(event) {
        if (event.button !== 0 || event.detail !== 1) return;
        const action = findRunAction(event);
        if (!action) return;
        event.preventDefault();
        event.stopImmediatePropagation();
        const { link, clientX, clientY } = action;
        const press = new MouseEvent('mousedown', {
            bubbles: true,
            cancelable: true,
            view: window,
            button: 0,
            buttons: 1,
            detail: 1,
            clientX,
            clientY,
        });
        link.dispatchEvent(press);
    }

    document.addEventListener('mouseover', showPointer, options);
    document.addEventListener('mousedown', forwardRun, options);
})();
