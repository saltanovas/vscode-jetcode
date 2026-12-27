// Adapt only known native labels. Unrecognized or translated labels stay intact.
(() => {
    const key = Symbol.for('jetcode.workbench.statusbar');
    window[key]?.();
    const quietDefaults = new Map([
        ['status.editor.eol', 'LF'],
        ['status.editor.encoding', 'UTF-8'],
    ]);
    const problems = 'status.problems';
    const prettier = 'esbenp.prettier-vscode.prettier.status';
    const compactLabels = new Map([
        [
            'status.editor.selection',
            (value) => {
                const match = /^Ln ([\d,]+), Col ([\d,]+)$/.exec(value);
                return match && match[1] + ':' + match[2];
            },
        ],
        [
            'status.editor.indentation',
            (value) => {
                const match = /^Spaces: (\d+)$/.exec(value);
                return match && match[1] + (match[1] === '1' ? ' space' : ' spaces');
            },
        ],
    ]);
    const supported = new Set([problems, prettier, ...quietDefaults.keys(), ...compactLabels.keys()]);

    function set(node, name, value) {
        if (node.dataset[name] === (value || undefined)) return;
        if (value) node.dataset[name] = value;
        else delete node.dataset[name];
    }

    function updateProblems(item, label, value) {
        const icons = label.querySelectorAll('.codicon');
        const counts = value.split(/\s+/);
        const valid = icons.length === counts.length && counts.every((n) => /^\d+\+?$/.test(n));
        label.toggleAttribute('data-dc-problems', valid);
        icons.forEach((icon, index) => set(icon, 'dcCount', valid && counts[index]));
        item.toggleAttribute('data-dc-quiet', valid && counts.every((n) => n === '0'));
    }

    function update(item) {
        if (!supported.has(item.id)) return;
        const label = item.querySelector('.statusbar-item-label');
        if (!label) return;
        const value = label.textContent.trim();
        if (item.id === problems) updateProblems(item, label, value);
        else if (item.id === prettier) {
            label.toggleAttribute('data-dc-icon', value === 'Prettier' && !!label.querySelector('.codicon'));
        } else if (quietDefaults.has(item.id)) {
            item.toggleAttribute('data-dc-quiet', value === quietDefaults.get(item.id));
        } else set(label, 'dcCompact', compactLabels.get(item.id)(value));
    }

    // Workbench updates may replace a text node, an item or one side of the bar.
    const items = new MutationObserver((records) => {
        const changed = new Set();
        for (const { target, addedNodes } of records) {
            const element = target.nodeType === 1 ? target : target.parentElement;
            const item = element?.closest('.statusbar-item');
            if (item) {
                changed.add(item);
                continue;
            }
            for (const node of addedNodes) {
                if (node.nodeType !== 1) continue;
                if (node.matches('.statusbar-item')) changed.add(node);
                else node.querySelectorAll('.statusbar-item').forEach((el) => changed.add(el));
            }
        }
        changed.forEach(update);
    });

    let footer;
    const lifecycle = new MutationObserver(connect);
    function connect() {
        lifecycle.disconnect();
        const root = document.querySelector('.monaco-workbench');
        const enabled = root?.classList.contains(THEME_CLASS);
        const bar = enabled && root.querySelector('.part.statusbar');
        if (!root || (enabled && !bar)) {
            lifecycle.observe(root || document.documentElement, { subtree: true, childList: true });
        } else lifecycle.observe(root, { attributeFilter: ['class'] });
        if (bar) lifecycle.observe(bar.parentElement, { childList: true });
        if (bar === footer) return;
        items.disconnect();
        footer = bar;
        if (!bar) return;
        bar.querySelectorAll('.statusbar-item').forEach(update);
        items.observe(bar, { subtree: true, characterData: true, childList: true });
    }
    window[key] = () => {
        items.disconnect();
        lifecycle.disconnect();
    };
    connect();
})();
