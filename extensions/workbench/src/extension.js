const { configureRenderer } = require('./renderer');
const { createRegistry } = require('./launch');

const { label: theme } = require('../theme.json');

const rendererScript = '/renderer/custom.js';
const recentSlots = Array.from({ length: 5 }, (_, i) => 'recent' + i);
const actions = {
    project: ['Open Recent', '$(folder)'],
    session: ['Switch Session', '$(debug-alt)'],
    restart: ['Rerun', '$(debug-restart)'],
    stop: ['Stop', '$(debug-stop)'],
    run: ['Run', '$(play)'],
    debug: ['Debug', '$(debug-alt)'],
    choose: ['Select Run Target', '$(list-selection)'],
    configure: ['Edit Configurations', '$(gear)'],
    parameters: ['Run with Parameters', '$(edit)'],
};

function activate(context, vscode = require('vscode')) {
    const { workspace, window, StatusBarAlignment } = vscode;
    configureRenderer(context, vscode).catch((error) =>
        window.showWarningMessage('JetCode could not update the renderer. ' + error.message),
    );
    const items = new Map();
    function show(id, command, label = '', prefix = '') {
        let item = items.get(id);
        if (!command) {
            item?.hide();
            return;
        }
        const [name, icon] = actions[id] ?? ['Select recent target', '$(history)'];
        if (!item) {
            item = window.createStatusBarItem('title.' + id, StatusBarAlignment.Left, -100);
            item.name = 'Workbench · ' + name;
            items.set(id, item);
            context.subscriptions.push(item);
        }
        const text = label ? prefix + label.replaceAll('$(', '\\$(') : icon;
        if (item.text !== text) item.text = text;
        if (item.command !== command) item.command = command;
        item.tooltip = name;
        item.show();
    }

    // Synchronous startup: no file scans, extension activation or Git queries.
    function render(launch) {
        const imports = workspace.getConfiguration('vscode_custom_css').get('imports', []);
        const enabled =
            workspace.getConfiguration('workbench').get('colorTheme') === theme &&
            Array.isArray(imports) &&
            imports.some((path) => typeof path === 'string' && path.endsWith(rendererScript));
        if (!enabled) {
            for (const item of items.values()) item.hide();
            return;
        }
        show('project', 'workbench.action.openRecent', workspace.name || 'Open Recent');
        // Use the focused session for both the label and VS Code's native actions.
        const session = vscode.debug.activeDebugSession;
        const attach = session?.configuration.request === 'attach';
        show('session', session && 'workbench.action.debug.selectDebugSession', session?.name);
        show('restart', session && !attach && 'workbench.action.debug.restart');
        show('stop', session && !attach && 'workbench.action.debug.stop');
        show('run', launch?.run, launch?.label);
        show('debug', launch?.debug);
        recentSlots.forEach((id, index) => {
            const entry = launch?.recent?.[index];
            const icon = entry?.kind === 'test' ? '$(beaker)' : '$(play-circle)';
            show(id, entry?.command, entry?.label, icon);
        });
        show('choose', launch?.choose);
        show('configure', launch?.configure);
        show('parameters', launch?.parameters);
    }

    const registry = createRegistry(render);
    context.subscriptions.push(
        vscode.debug.onDidChangeActiveDebugSession(registry.refresh),
        workspace.onDidChangeWorkspaceFolders(registry.refresh),
        workspace.onDidChangeConfiguration((event) => {
            if (
                event.affectsConfiguration('workbench.colorTheme') ||
                event.affectsConfiguration('vscode_custom_css.imports')
            )
                registry.refresh();
        }),
    );
    registry.refresh();
    return { registerLaunchProvider: registry.registerLaunchProvider };
}

module.exports = { activate };
