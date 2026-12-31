const { test } = require('node:test');
const assert = require('node:assert/strict');
const { activate } = require('../src/extension');
const { createRegistry } = require('../src/launch');
const theme = require('../theme.json');
const launch = { label: 'Run sample', run: 'demo.run', debug: 'demo.debug' };

function setup() {
    const items = {};
    let changed;
    const debug = {
        onDidChangeActiveDebugSession(fn) {
            this.change = fn;
        },
    };
    const settings = { colorTheme: theme.label, imports: ['file:///renderer/custom.js'] };
    const api = activate(
        { subscriptions: [] },
        {
            debug,
            StatusBarAlignment: { Left: 1 },
            window: {
                createStatusBarItem(id) {
                    return (items[id] = {
                        show() {
                            this.visible = true;
                        },
                        hide() {
                            this.visible = false;
                        },
                    });
                },
            },
            workspace: {
                name: 'demo',
                getConfiguration: () => ({ get: (key) => settings[key] }),
                onDidChangeWorkspaceFolders() {},
                onDidChangeConfiguration(fn) {
                    changed = fn;
                },
            },
        },
    );
    return { settings, api, items, debug, refresh: () => changed({ affectsConfiguration: () => true }) };
}

test('project mounts synchronously without a provider, files or language services', () => {
    const { items } = setup();
    assert.deepEqual(Object.keys(items), ['title.project']);
    assert.equal(items['title.project'].text, 'demo');
    assert.equal(items['title.project'].command, 'workbench.action.openRecent');
});

test('theme and loader changes preserve the provider without orphaning controls', () => {
    const { api, settings, items, refresh } = setup();
    const provider = api.registerLaunchProvider('demo');
    provider.update({ ...launch, choose: 'demo.choose' });
    assert.equal(items['title.choose'].visible, true);
    assert.equal(items['title.run'].command, launch.run);
    settings.colorTheme = 'Other';
    refresh();
    assert.ok(Object.values(items).every((item) => !item.visible));
    settings.colorTheme = theme.label;
    refresh();
    assert.equal(items['title.run'].visible, true);
    settings.imports = [];
    refresh();
    assert.ok(Object.values(items).every((item) => !item.visible));
    settings.imports = ['file:///renderer/custom.js'];
    refresh();
    provider.update(undefined);
    assert.equal(items['title.run'].visible, false);
    assert.equal(items['title.project'].visible, true);
    provider.update(launch);
    assert.equal(items['title.choose'].visible, false);
    provider.dispose();
    assert.equal(items['title.run'].visible, false);
});

test('provider priority is stable and disposable', () => {
    let current;
    const registry = createRegistry((value) => (current = value));
    const first = registry.registerLaunchProvider('a');
    const second = registry.registerLaunchProvider('b');
    assert.throws(() => registry.registerLaunchProvider('a'));
    assert.throws(() => first.update({ run: 'demo.run' }));
    first.update(launch);
    second.update({ ...launch, label: 'Other' });
    assert.equal(current.label, launch.label);
    first.dispose();
    assert.equal(current.label, 'Other');
    second.dispose();
    assert.equal(current, undefined);
});

test('late updates from a disposed registration cannot replace its successor', () => {
    let current;
    const registry = createRegistry((value) => (current = value));
    const previous = registry.registerLaunchProvider('demo');
    previous.dispose();
    const active = registry.registerLaunchProvider('demo');
    active.update(launch);
    previous.update({ ...launch, label: 'Stale' });
    previous.dispose();
    assert.deepEqual(current, launch);
});

test('session commands follow debug focus independently of the editor and provider', () => {
    const { debug, items } = setup();
    function focus(name, request = 'launch') {
        debug.activeDebugSession = name && { name, configuration: { request } };
        debug.change(debug.activeDebugSession);
    }
    focus('Server');
    assert.equal(items['title.session'].command, 'workbench.action.debug.selectDebugSession');
    assert.equal(items['title.restart'].command, 'workbench.action.debug.restart');
    assert.equal(items['title.stop'].command, 'workbench.action.debug.stop');
    focus('Client');
    assert.equal(items['title.session'].text, 'Client');
    focus('Remote', 'attach');
    assert.equal(items['title.stop'].visible, false);
    focus(undefined);
    assert.equal(items['title.session'].visible, false);
    assert.equal(items['title.restart'].visible, false);
});
