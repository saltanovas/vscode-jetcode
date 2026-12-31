// Mirror existing actions. VS Code owns their commands, labels and workspace state.
(() => {
    const key = Symbol.for('jetcode.workbench.titlebar');
    window[key]?.();
    const projectColors = ['#d7ad72', '#83bfbd', '#9fb7e3', '#e59381', '#b29ad9', '#8bbd8c'];
    const actionPrefix = 'jetcode.workbench.title.';
    const branchId = 'status.scm.0';
    // A branch, protected branch, tag, detached commit or running checkout.
    const branchIcons =
        '[class*="codicon-git-branch"], .codicon-git-commit, .codicon-lock, .codicon-tag, .codicon-loading';
    const sourceSelector = `[id="${branchId}"], [id^="${actionPrefix}"]`;
    const runOptions = [
        ...Array.from({ length: 5 }, (_, i) => ['recent' + i, 'play-circle', 'Recent target']),
        ['choose', 'list-selection', 'Select Run Target…'],
        ['configure', 'gear', 'Edit Configurations…'],
        ['parameters', 'edit', 'Run with Parameters…'],
    ];

    let frame, workbench, footer, title;
    function schedule() {
        frame ??= requestAnimationFrame(render);
    }

    function containsMatch(nodes, selector) {
        return Array.from(nodes).some((node) => node.matches?.(selector) || node.querySelector?.(selector));
    }

    // Ignore cursor, progress, blame and our own mirrored labels.
    function affectsTitle({ type, target, addedNodes, removedNodes }) {
        if (type === 'attributes') return !workbench && target.classList.contains(THEME_CLASS);
        if (!title || !footer) return containsMatch(addedNodes, '.part.titlebar, .part.statusbar, .monaco-workbench');
        const element = target.nodeType === 1 ? target : target.parentElement;
        if (!footer.contains(element)) return !element?.closest('.dc-title');
        const item = element.closest('.statusbar-item');
        if (item) return item.matches(sourceSelector);
        return containsMatch(addedNodes, sourceSelector) || containsMatch(removedNodes, sourceSelector);
    }
    const observer = new MutationObserver((records) => {
        // Hidden windows can suspend animation frames. Tear down on theme change immediately.
        if (workbench && !workbench.classList.contains(THEME_CLASS)) {
            cancelAnimationFrame(frame);
            render();
        } else if (records.some(affectsTitle)) {
            // Mount before the first paint. Batch subsequent updates as usual.
            if (!title || !footer) render();
            else schedule();
        }
    });

    function projectColor(name) {
        let hash = 0;
        for (const char of name) hash = (hash * 31 + char.codePointAt(0)) >>> 0;
        return projectColors[hash % projectColors.length];
    }

    const setText = (node, value) => {
        if (node.textContent !== value) node.textContent = value;
    };
    // Mark only the Git action currently mirrored in the title bar.
    let mirroredBranch;
    function mirrorBranch(item) {
        if (item === mirroredBranch) return;
        mirroredBranch?.removeAttribute('data-dc-mirrored');
        mirroredBranch = item;
        item?.setAttribute('data-dc-mirrored', '');
    }
    function source(name) {
        if (name !== 'branch') {
            return footer?.querySelector(`[id="${actionPrefix}${name}"] .statusbar-item-label`);
        }
        // Git drops the command while it commits, pushes, pulls or checks out. The item is still the branch.
        const branch = footer?.querySelector(`[id="${branchId}"] .statusbar-item-label`);
        return branch?.querySelector(branchIcons) ? branch : null;
    }
    function button(container, name, icon, caption) {
        const control = document.createElement('button');
        control.type = 'button';
        control.className = 'dc-' + name;
        control.title = caption;
        control.setAttribute('aria-label', caption);
        const symbol = document.createElement('span');
        symbol.className = icon ? 'codicon codicon-' + icon : 'dc-monogram';
        const label = document.createElement('span');
        label.className = 'dc-label';
        control.append(symbol, label);
        if (['project', 'branch'].includes(name)) {
            const more = document.createElement('span');
            more.className = 'codicon codicon-chevron-down';
            control.append(more);
        }
        control.addEventListener('click', () => source(name)?.click());
        container.append(control);
        return control;
    }

    function addOptions(group) {
        const trigger = document.createElement('button');
        trigger.type = 'button';
        trigger.className = 'dc-options';
        const chevron = document.createElement('span');
        chevron.className = 'codicon codicon-chevron-down';
        const label = document.createElement('span');
        label.className = 'dc-label';
        trigger.append(label, chevron);
        trigger.title = 'Run options';
        trigger.setAttribute('aria-label', 'Run options');
        trigger.setAttribute('aria-haspopup', 'menu');
        trigger.setAttribute('aria-expanded', 'false');
        const menu = document.createElement('div');
        menu.className = 'dc-launch-menu';
        menu.popover = 'auto';
        menu.setAttribute('role', 'menu');
        menu.setAttribute('aria-label', 'Run options');
        group.append(trigger, menu);
        for (const [id, icon, label] of runOptions) {
            const entry = document.createElement('button');
            entry.type = 'button';
            entry.className = 'dc-menu-' + id;
            entry.setAttribute('role', 'menuitem');
            const symbol = document.createElement('span');
            symbol.className = 'codicon codicon-' + icon;
            entry.append(symbol, label);
            entry.addEventListener('pointerenter', () => entry.focus());
            entry.addEventListener('click', () => {
                menu.hidePopover();
                source(id)?.click();
            });
            menu.append(entry);
        }
        trigger.popoverTargetElement = menu;
        menu.addEventListener('toggle', () => {
            const open = menu.matches(':popover-open');
            trigger.setAttribute('aria-expanded', String(open));
            if (open) menu.querySelector('button:not([hidden])')?.focus();
        });
        menu.addEventListener('keydown', (e) => {
            const entries = [...menu.children].filter((entry) => !entry.hidden);
            const index = entries.indexOf(document.activeElement);
            if (e.key === 'Escape' || e.key === 'Tab') {
                menu.hidePopover();
                trigger.focus();
                if (e.key === 'Tab') return;
            } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                entries[(index + (e.key === 'ArrowDown' ? 1 : -1) + entries.length) % entries.length].focus();
            } else return;
            e.preventDefault();
            e.stopPropagation();
        });
    }
    function controls(parent, id) {
        let group = parent.querySelector('.dc-' + id);
        if (!group) {
            group = document.createElement('div');
            group.className = 'dc-title dc-' + id;
            if (id === 'workspace') {
                button(group, 'project', '', 'Open Recent');
                button(group, 'branch', 'git-branch', 'Switch branch');
            } else {
                addOptions(group);
                button(group, 'run', 'play', 'Run target');
                button(group, 'debug', 'debug-alt', 'Debug target');
                button(group, 'session', 'circle-filled', 'Switch session');
                button(group, 'restart', 'debug-restart', 'Rerun active session');
                button(group, 'stop', 'debug-stop', 'Stop active session');
            }
            parent.prepend(group);
        }
        return group;
    }
    function render() {
        frame = undefined;
        const root = document.querySelector('.monaco-workbench');
        if (!root?.classList.contains(THEME_CLASS)) {
            observer.disconnect();
            clear();
            if (root) observer.observe(root, { attributeFilter: ['class'] });
            else observer.observe(document.documentElement, { childList: true, subtree: true });
            return;
        }

        if (root !== workbench || !title?.isConnected || !footer?.isConnected) {
            observer.disconnect();
            clear();
            workbench = root;
            title = root.querySelector('.part.titlebar');
            footer = root.querySelector('.part.statusbar');
            if (!title || !footer) {
                // Wait for the grid to mount. Filter out ordinary editor changes.
                observer.observe(root, { childList: true, subtree: true });
                return;
            }
            observer.observe(root, { attributeFilter: ['class'] });
            observer.observe(footer, { childList: true, subtree: true, characterData: true });
            observer.observe(title, { childList: true, subtree: true });
            observer.observe(footer.parentElement, { childList: true });
            observer.observe(title.parentElement, { childList: true });
        }
        const left = title.querySelector('.titlebar-left');
        const right = title.querySelector('.titlebar-right');
        if (!left || !right) {
            return mirrorBranch(null);
        }
        const project = source('project')?.textContent.trim();
        const active = !!project;
        if (!active) {
            mirrorBranch(null);
            title.querySelectorAll('.dc-title').forEach((el) => el.remove());
            return;
        }
        const group = controls(left, 'workspace');
        updateProject(group, project);
        updateBranch(group);
        updateLauncher(controls(right, 'launch'));
    }

    function updateProject(group, project) {
        const projectButton = group.querySelector('.dc-project');
        const projectLabel = projectButton.querySelector('.dc-label');
        if (projectLabel.textContent !== project) {
            const badge = projectButton.querySelector('.dc-monogram');
            badge.style.backgroundColor = projectColor(project);
            setText(badge, Array.from(project)[0].toUpperCase());
            projectLabel.textContent = project;
            projectButton.title = project + ' · Open Recent';
        }
    }

    function updateBranch(group) {
        const branchLabel = source('branch');
        const branch = branchLabel?.textContent.trim();
        const branchButton = group.querySelector('.dc-branch');
        branchButton.hidden = !branch;
        if (branch) {
            setText(branchButton.querySelector('.dc-label'), branch);
            branchButton.title = branch + ' · Switch branch';
        }
        mirrorBranch(branch ? branchLabel.closest('.statusbar-item') : null);
    }

    function updateLauncher(launch) {
        const run = source('run');
        const session = source('session')?.textContent.trim();
        const running = Boolean(session);
        const available = Boolean(run && source('debug'));
        launch.hidden = !running && !available;
        launch.querySelector('.dc-run').hidden = !available;
        launch.querySelector('.dc-debug').hidden = !available;
        for (const id of ['session', 'restart', 'stop']) {
            launch.querySelector('.dc-' + id).hidden = !running || !source(id);
        }
        if (running) {
            const button = launch.querySelector('.dc-session');
            setText(button.querySelector('.dc-label'), session);
            button.title = 'Switch session · ' + session;
            button.setAttribute('aria-label', button.title);
        }
        const options = launch.querySelector('.dc-options');
        for (const [id] of runOptions) {
            const entry = launch.querySelector('.dc-menu-' + id);
            const action = source(id);
            entry.hidden = !available || !action;
            if (action && id.startsWith('recent')) {
                const label = action.textContent.trim();
                const icon = action.querySelector('.codicon-beaker') ? 'beaker' : 'play-circle';
                entry.firstElementChild.className = 'codicon codicon-' + icon;
                setText(entry.lastChild, label);
                entry.title = 'Select ' + label;
            }
        }
        options.hidden = !launch.querySelector('.dc-launch-menu button:not([hidden])');
        if (options.hidden) {
            launch.querySelector('.dc-launch-menu:popover-open')?.hidePopover();
        }
        if (available) {
            const target = run.textContent.trim().replace(/^(?:Run|Rerun)(?:\s+|…$)/, '') || 'Select Target';
            setText(options.querySelector('.dc-label'), target);
            for (const [control, action] of [
                [options, 'Select target'],
                [launch.querySelector('.dc-run'), 'Run'],
                [launch.querySelector('.dc-debug'), 'Debug'],
            ]) {
                control.title = action + ' ' + target;
                control.setAttribute('aria-label', control.title);
            }
        }
    }
    function clear() {
        mirrorBranch(null);
        title?.querySelectorAll('.dc-title').forEach((el) => el.remove());
        workbench = footer = title = null;
    }
    window[key] = () => {
        cancelAnimationFrame(frame);
        observer.disconnect();
        clear();
    };
    render();
})();
