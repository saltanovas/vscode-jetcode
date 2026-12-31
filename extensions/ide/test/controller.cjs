const test = require('node:test'),
    assert = require('node:assert/strict');
function load(path, vscode) {
    const code = require('esbuild').buildSync({
        entryPoints: [path],
        bundle: true,
        format: 'cjs',
        platform: 'node',
        external: ['vscode'],
        write: false,
    }).outputFiles[0].text;
    const mod = { exports: {} };
    new Function('module', 'exports', 'require', code)(mod, mod.exports, (id) =>
        id === 'vscode' ? vscode : require(id),
    );
    return mod.exports;
}
const tick = () => new Promise((r) => setImmediate(r));
function setup() {
    const uri = { scheme: 'file', toString: () => 'file:///A.java' };
    const doc = {
        version: 1,
        uri,
        lineCount: 10,
        languageId: 'java',
        getText: () => '',
        lineAt: () => ({ text: 'x' }),
        getWordRangeAtPosition: () => ({}),
    };
    const ed = {
        document: doc,
        visibleRanges: [{ contains: (p) => p.line < 2 }],
        selection: { active: { line: 0 } },
    };
    const v = {
        window: { visibleTextEditors: [ed], activeTextEditor: ed },
        workspace: {
            textDocuments: [doc],
            getConfiguration: () => ({ get: (k, f) => (k === 'symbolKinds' ? ['Method'] : f) }),
        },
        SymbolKind: { Method: 5, 5: 'Method' },
        EventEmitter: class {
            fire() {}
            dispose() {}
        },
    };
    return { doc, ed, v };
}
test('visible counts share outline, run serially and reuse scalar results', async (t) => {
    const { doc, ed, v } = setup();
    let outlines = 0;
    const queue = [];
    v.commands = {
        executeCommand: (id, uri, pos) => {
            if (id === 'vscode.executeDocumentSymbolProvider') {
                outlines++;
                return [0, 1, 2].map((line) => ({
                    kind: 5,
                    name: 'm' + line,
                    selectionRange: { start: { line, character: 0 } },
                }));
            }
            assert.equal(id, 'vscode.executeReferenceProvider');
            return new Promise((done) => queue.push({ done, line: pos.line }));
        },
    };
    const c = new (load('src/usages/hints.ts', v).UsageCounts)();
    t.after(() => c.dispose());
    const labels = () => c.labels(doc, ed.visibleRanges);
    await Promise.all([labels(), labels()]);
    assert.equal(outlines, 1);
    assert.equal(queue.length, 1);
    queue[0].done([{ uri: 'elsewhere' }]);
    await tick();
    assert.equal(queue[1].line, 1);
    queue[1].done([]);
    await tick();
    assert.deepEqual(
        (await labels()).map((l) => l.text),
        ['1 usage', 'no usages'],
    );
    assert.equal(queue.length, 2);
    c.clear();
    await labels();
    ed.visibleRanges = [];
    queue[2].done([]);
    await tick();
    assert.equal(queue.length, 3);
    ed.visibleRanges = [{ contains: () => true }];
    assert.deepEqual(await labels(), []);
    doc.version++;
    c.cancel(doc);
    queue[3].done([]);
    await tick();
    assert.deepEqual(await labels(), []);
    assert.equal(queue.length, 5);
    c.dispose();
    queue[4].done([]);
});
test('IDE leaves diagnostics and Quick Fix actions to VS Code', async () => {
    const { doc, ed, v } = setup();
    const calls = [],
        handlers = {},
        marks = {};
    const event = () => ({ dispose() {} });
    let sync;
    const status = { hide() {}, show() {} };
    Object.assign(v, {
        StatusBarAlignment: {},
        Uri: { joinPath: (_, dir, name) => name },
        DecorationRangeBehavior: {},
        DiagnosticSeverity: { Error: 0 },
        MarkdownString: class {
            appendMarkdown() {}
        },
        Selection: class {
            constructor(p) {
                this.active = p;
            }
        },
        debug: {
            breakpoints: [],
            onDidChangeBreakpoints: (fn) => {
                sync = fn;
                return event();
            },
        },
        languages: {
            registerCodeLensProvider: event,
            getDiagnostics: () => [{ severity: 0, range: { start: { line: 0 } } }],
            onDidChangeDiagnostics: event,
        },
        commands: {
            registerCommand: (k, fn) => {
                handlers[k] = fn;
                return event();
            },
            executeCommand: (id) => calls.push(id),
        },
    });
    Object.assign(v.window, {
        createStatusBarItem: () => status,
        createTextEditorDecorationType: (o) => o.gutterIconPath,
        onDidChangeTextEditorSelection: event,
        onDidChangeActiveTextEditor: event,
        onDidChangeVisibleTextEditors: event,
    });
    Object.assign(v.workspace, {
        onDidChangeTextDocument: event,
        onDidGrantWorkspaceTrust: event,
        onDidChangeConfiguration: event,
    });
    ed.setDecorations = (k, a) => (marks[k] = a);
    const ctx = { subscriptions: [] };
    load('src/java/gutter.ts', v).activateGutter(ctx);
    assert.equal(marks['error.svg'], undefined);
    assert.equal(handlers['jetcode.ide.gutter.fix'], undefined);
    assert.equal(status.command, undefined);
    v.debug.breakpoints.push({ location: { uri: doc.uri, range: { start: { line: 0 } } } });
    sync();
    assert.equal(marks['error.svg'], undefined);
    ctx.subscriptions.at(-1).dispose();
});

test('Java background reference scans wait for save; cached hints remain visible', async (t) => {
    const { doc, ed, v } = setup();
    let searches = 0;
    v.commands = {
        executeCommand: (id) => {
            if (id === 'vscode.executeDocumentSymbolProvider')
                return [{ name: 'method', kind: 5, selectionRange: { start: { line: 0, character: 0 } } }];
            searches++;
            return [{ uri: 'another file' }];
        },
    };
    const c = new (load('src/usages/hints.ts', v).UsageCounts)();
    t.after(() => c.dispose());
    const render = () => c.labels(doc, ed.visibleRanges);
    await render();
    await tick();
    assert.equal(searches, 1);
    doc.isDirty = true;
    doc.version++;
    c.cancel(doc);
    assert.equal((await render())[0].text, '1 usage');
    c.clear();
    await render();
    await tick();
    assert.equal(searches, 1);
    doc.isDirty = false;
    c.invalidate(doc);
    assert.ok(c.wait(doc) > 1000);
    await render();
    await tick();
    assert.equal(searches, 2);
});
test('scrolling reuses existing counts and searches only the settled viewport', async (t) => {
    t.mock.timers.enable({ apis: ['setTimeout'] });
    const { doc, ed, v } = setup();
    const searches = [];
    v.commands = {
        executeCommand(id, uri, pos) {
            if (id === 'vscode.executeDocumentSymbolProvider')
                return [0, 1, 2].map((line) => ({
                    name: 'm' + line,
                    kind: 5,
                    selectionRange: { start: { line, character: 0 } },
                }));
            searches.push(pos.line);
            return [];
        },
    };
    const counts = new (load('src/usages/hints.ts', v).UsageCounts)();
    t.after(() => counts.dispose());
    const render = () => counts.labels(doc, ed.visibleRanges);
    ed.visibleRanges = [{ contains: (p) => p.line === 0 }];
    await render();
    await tick();
    counts.scroll(doc);
    ed.visibleRanges = [{ contains: (p) => p.line <= 1 }];
    assert.equal((await render())[0].text, 'no usages');
    t.mock.timers.tick(280);
    counts.scroll(doc);
    ed.visibleRanges = [{ contains: (p) => p.line === 2 }];
    t.mock.timers.tick(280);
    await render();
    assert.deepEqual(searches, [0]);
    t.mock.timers.tick(200);
    await render();
    await tick();
    assert.deepEqual(searches, [0, 2]);
    assert.equal((await render())[0].line, 2);
});

test('a pending lookup cannot start the next queued search during a scroll', async (t) => {
    t.mock.timers.enable({ apis: ['setTimeout'] });
    const { doc, ed, v } = setup();
    const pending = [];
    v.commands = {
        executeCommand(id) {
            if (id === 'vscode.executeDocumentSymbolProvider')
                return [0, 1].map((line) => ({
                    name: 'm' + line,
                    kind: 5,
                    selectionRange: { start: { line, character: 0 } },
                }));
            return new Promise((resolve) => pending.push(resolve));
        },
    };
    const counts = new (load('src/usages/hints.ts', v).UsageCounts)();
    t.after(() => counts.dispose());
    await counts.labels(doc, ed.visibleRanges);
    counts.scroll(doc);
    pending[0]([]);
    await tick();
    assert.equal(pending.length, 1);
    t.mock.timers.tick(450);
    await counts.labels(doc, ed.visibleRanges);
    assert.equal(pending.length, 2);
    pending[1]([]);
    await tick();
});

test('saving a caller refreshes cached zero counts in other documents', async (t) => {
    const { doc, ed, v } = setup();
    let searches = 0;
    v.commands = {
        executeCommand(id) {
            if (id === 'vscode.executeDocumentSymbolProvider')
                return [{ name: 'method', kind: 5, selectionRange: { start: { line: 0, character: 5 } } }];
            searches++;
            return searches === 1 ? [] : [{ uri: 'caller' }];
        },
    };
    const counts = new (load('src/usages/hints.ts', v).UsageCounts)();
    t.after(() => counts.dispose());
    const render = async () => {
        await counts.labels(doc, ed.visibleRanges);
        await tick();
    };
    await render();
    counts.invalidate({ ...doc, uri: { toString: () => 'file:///Caller.java' } });
    assert.ok(counts.wait(doc) > 0);
    await render();
    assert.equal(searches, 2);
    assert.equal((await counts.labels(doc, ed.visibleRanges))[0].text, '1 usage');
    counts.clear(true);
    assert.deepEqual(await counts.labels(doc, ed.visibleRanges), []);
});

test('late usage and implementation responses cannot reopen a file or move the caret after edits', async () => {
    const { v, doc, ed } = setup();
    v.Uri = { parse: () => doc.uri };
    v.Position = class {};
    ed.selection.isEqual = (other) => other === ed.selection;
    const calls = [];
    let resolve;
    v.commands = {
        executeCommand: (id) => {
            calls.push(id);
            if (id === 'editor.action.goToLocations') return;
            return new Promise((r) => (resolve = r));
        },
    };
    const nav = load('src/usages/nav.ts', v);
    for (const search of [nav.showReferences, nav.showImplementations]) {
        const request = search(doc.uri.toString(), 0, 0, doc.version);
        await tick();
        doc.version++;
        resolve([]);
        await request;
    }
    assert.equal(calls.includes('editor.action.goToLocations'), false);
    const valid = nav.showReferences(doc.uri.toString(), 0, 0, doc.version);
    await tick();
    resolve([]);
    await valid;
    assert.equal(calls.at(-1), 'editor.action.goToLocations');
});

test('Java targets work without Workbench and persist across tabs and restarts', async () => {
    const { v, doc } = setup();
    doc.uri.path = '/A.java';
    const saved = new Map(),
        actions = {},
        launches = [];
    v.workspace.getConfiguration = () => ({ get: (_, fallback) => fallback });
    v.workspace.name = 'demo';
    v.workspace.isTrusted = true;
    v.workspace.asRelativePath = (uri) => uri.path;
    v.workspace.getWorkspaceFolder = () => ({ name: 'demo', uri: doc.uri });
    v.workspace.onDidChangeWorkspaceFolders = v.workspace.onDidDeleteFiles = () => ({});
    v.workspace.onDidChangeConfiguration = () => ({});
    v.extensions = { getExtension: (id) => (id === 'jetcode.workbench' ? undefined : {}) };
    v.Uri = { parse: () => doc.uri, file: () => doc.uri };
    v.commands = {
        registerCommand: (id, fn) => {
            actions[id] = fn;
            return {};
        },
        executeCommand: (id, uri) => {
            if (id === 'setContext') return;
            if (id === 'java.execute.workspaceCommand') return [{ filePath: '/A.java', mainClass: 'A' }];
            launches.push([id, uri]);
        },
    };
    const ctx = {
        subscriptions: [],
        workspaceState: { get: (k) => saved.get(k), update: (k, value) => saved.set(k, value) },
    };
    v.debug = {
        onDidStartDebugSession: () => ({}),
        startDebugging: (_folder, c, options) => launches.push([c.args, c.vmArgs, options.noDebug]),
    };
    const activate = load('src/java/launch.ts', v).activateJavaLaunch;
    v.workspace.workspaceFolders = [{ uri: doc.uri, name: 'demo' }];
    v.workspace.findFiles = async () => [];
    const update = activate(ctx);
    await tick();
    update(doc, 0);
    update({ languageId: 'markdown' }, undefined);
    assert.equal(saved.get('titlebar.javaMain').file, 'file:///A.java');
    await actions['jetcode.ide.launch.run']();
    assert.deepEqual(launches[0], ['java.debug.runJavaFile', doc.uri]);
    activate(ctx);
    await actions['jetcode.ide.launch.debug']();
    assert.deepEqual(launches[1], ['java.debug.debugJavaFile', doc.uri]);
    saved.clear();
    const first = activate(ctx);
    first(doc, undefined);
    v.window.showQuickPick = async (rows) => rows[0];
    await actions['jetcode.ide.launch.run']();
    assert.equal(saved.get('titlebar.javaMain').file, 'file:///A.java');
    assert.equal(launches.length, 3);
    const config = {
        type: 'java',
        request: 'launch',
        name: 'With args',
        mainClass: 'A',
        args: 'original',
        vmArgs: '-Xmx512m',
    };
    v.workspace.workspaceFolders = [{ uri: doc.uri, name: 'demo' }];
    const get = v.workspace.getConfiguration;
    v.workspace.getConfiguration = (section) => (section === 'launch' ? { get: () => [config] } : get());
    await actions['jetcode.ide.launch.choose']();
    assert.equal(launches.length, 3);
    first({ languageId: 'java', uri: { scheme: 'file', path: '/B.java', toString: () => 'file:///B.java' } }, 0);
    assert.equal(saved.get('titlebar.javaMain').config, 'With args');
    v.window.showInputBox = async () => undefined;
    await actions['jetcode.ide.launch.parameters']();
    assert.equal(launches.length, 3);
    v.window.showInputBox = async () => 'temporary';
    await actions['jetcode.ide.launch.parameters']();
    assert.deepEqual(launches[3], ['temporary', '-Xmx512m', true]);
    assert.equal(config.args, 'original');
    await actions['jetcode.ide.launch.debug']();
    assert.deepEqual(launches[4], ['original', '-Xmx512m', false]);
});

test('Java launch controls follow project markers without starting a language server', async () => {
    const { v, doc } = setup();
    let published, enabled, started, choose;
    const actions = {};
    v.debug = {
        onDidStartDebugSession(fn) {
            started = fn;
            return event();
        },
    };
    let rootsChanged, resolveScan;
    const event = () => ({ dispose() {} });
    v.workspace = {
        workspaceFolders: [{ uri: doc.uri }],
        isTrusted: true,
        getConfiguration: () => ({ get: (_, fallback) => fallback }),
        onDidChangeConfiguration: event,
        onDidDeleteFiles: event,
        onDidChangeWorkspaceFolders(fn) {
            rootsChanged = fn;
            return event();
        },
        findFiles: (glob, _, limit) => {
            assert.match(glob, /pom\.xml/);
            assert.ok(!glob.includes('**'));
            assert.equal(limit, 1);
            return new Promise((resolve) => {
                resolveScan = resolve;
            });
        },
    };
    v.commands = {
        registerCommand(id, fn) {
            actions[id] = fn;
            if (id === 'jetcode.ide.launch.choose') choose = fn;
            return event();
        },
        executeCommand(id, key, value) {
            if (id === 'java.execute.workspaceCommand') return [];
            assert.equal(id, 'setContext');
            assert.equal(key, 'jetcode.ide.canLaunch');
            enabled = value;
        },
    };
    const workbench = {
        activate: async () => ({
            registerLaunchProvider: () => ({
                update(state) {
                    published = state;
                },
                dispose() {},
            }),
        }),
    };
    v.extensions = { getExtension: (id) => (id === 'jetcode.workbench' ? workbench : { activate: assert.fail }) };
    const update = load('src/java/launch.ts', v).activateJavaLaunch({
        subscriptions: [],
        workspaceState: { get: () => undefined },
    });
    resolveScan([doc.uri]);
    await tick();
    update({ languageId: 'markdown' });
    assert.equal(enabled, true);
    assert.equal(published.run, 'jetcode.ide.launch.run');
    started({ type: 'java', configuration: { name: 'Launch Java Tests - FixtureLayoutTest' } });
    update({ languageId: 'markdown' });
    assert.equal(published.label, 'Run FixtureLayoutTest');
    assert.equal(published.run, 'jetcode.ide.launch.runTest');
    assert.equal(published.debug, 'jetcode.ide.launch.debugTest');
    assert.equal(published.choose, 'jetcode.ide.launch.choose');
    assert.equal(published.parameters, undefined);
    started({ type: 'java', configuration: { name: 'Sample', request: 'launch' } });
    assert.equal(published.run, 'jetcode.ide.launch.run');
    v.window.showQuickPick = async (rows) => {
        assert.match(rows[0].label, /FixtureLayoutTest/);
        return rows[0];
    };
    await choose();
    assert.equal(published.run, 'jetcode.ide.launch.runTest');
    const originalFind = v.workspace.findFiles;
    const originalCommand = v.commands.executeCommand;
    v.workspace.findFiles = async () => [doc.uri];
    const runs = [];
    v.commands.executeCommand = (id, ...args) => {
        if (id === 'vscode.testing.getTestsInFile')
            return ['one', 'two'].map((name) => ['java', 'demo', 'demo@pkg.Suite#' + name]);
        if (id === 'vscode.runTestsById') return runs.push(args);
        return originalCommand(id, ...args);
    };
    for (const name of ['one', 'two']) {
        started({
            type: 'java',
            configuration: { name: 'Launch Java Tests - ' + name, args: '-test pkg.Suite:' + name },
        });
    }
    await tick();
    assert.deepEqual(
        published.recent.map((r) => r.label),
        ['two', 'one'],
    );
    actions[published.recent[1].command]();
    actions[published.run]();
    actions[published.debug]();
    assert.deepEqual(runs, [
        [2, 'java\0demo\0demo@pkg.Suite#one'],
        [4, 'java\0demo\0demo@pkg.Suite#one'],
    ]);
    v.workspace.findFiles = originalFind;
    v.commands.executeCommand = originalCommand;
    rootsChanged();
    const stale = resolveScan;
    rootsChanged();
    resolveScan([]);
    stale([doc.uri]);
    await tick();
    assert.equal(enabled, false);
    assert.equal(published, undefined);
    v.extensions.getExtension = (id) => (id === 'redhat.java' ? undefined : {});
    v.workspace.findFiles = assert.fail;
    rootsChanged();
    assert.equal(enabled, false);
});

test('checkout tracking ignores status updates and releases closed repositories', () => {
    const { EventEmitter } = require('node:events');
    const events = new EventEmitter();
    const event = (name) => (fn) => {
        events.on(name, fn);
        return { dispose: () => events.off(name, fn) };
    };
    const Disposable = { from: (...items) => ({ dispose: () => items.forEach((item) => item.dispose()) }) };
    const { watchCheckouts } = load('src/git/api.ts', { Disposable });
    const repo = { state: { HEAD: { name: 'main' }, onDidChange: event('change') } };
    let changes = 0;
    const sub = watchCheckouts(
        {
            repositories: [repo],
            onDidOpenRepository: event('open'),
            onDidCloseRepository: event('close'),
        },
        () => changes++,
    );
    events.emit('change');
    assert.equal(changes, 0);
    repo.state.HEAD.name = 'feature';
    events.emit('change');
    events.emit('change');
    assert.equal(changes, 1);
    events.emit('close', repo);
    assert.equal(events.listenerCount('change'), 0);
    events.emit('open', repo);
    repo.state.HEAD = { commit: 'abc' };
    events.emit('change');
    assert.equal(changes, 2);
    sub.dispose();
    assert.equal(events.listenerCount('change'), 0);
});

test('changed files keep the exact path and status apart from the searchable label', () => {
    const { changedFileItems } = load('src/git/commitFiles.ts', { ThemeIcon: class {} });
    const files = changedFileItems('M\0a/b/c/Foo.java\0D\0other/Foo.java\0A\0New file\0');
    assert.deepEqual(
        files.map((f) => [f.label, f.description, f.status]),
        [
            ['Foo.java', 'a/b/c', 'M'],
            ['Foo.java', 'other', 'D'],
            ['New file', '', 'A'],
        ],
    );
    assert.equal(files[0].path, 'a/b/c/Foo.java');
});

test('JUnit recents resolve specific tests without reusing the latest launch', async () => {
    const paths = ['one', 'two'].map((name) => ['java', 'demo', 'demo@pkg.Suite#' + name]);
    const { resolveTestId } = load('src/java/testTarget.ts', {
        workspace: { findFiles: async () => ['Suite.java'] },
        commands: { executeCommand: async () => paths },
    });
    assert.equal(await resolveTestId('-port 5000 -test pkg.Suite:one', 'demo'), paths[0].join('\0'));
    assert.equal(await resolveTestId(['-test', 'pkg.Suite:two'], 'demo'), paths[1].join('\0'));
    assert.equal(await resolveTestId('-test pkg.Suite:two', 'other'), undefined);
    assert.equal(await resolveTestId('-classNames pkg.Suite pkg.Other'), undefined);
});

test('Java class runs resolve separate IDs from runner files, including quoted paths', async (t) => {
    const fs = require('node:fs');
    const path = require('node:path');
    const dir = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'java tests '));
    t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
    const names = ['ConfigurationLoaderTest', 'BpmnFormatterTest'];
    const { resolveTestId } = load('src/java/testTarget.ts', {
        workspace: { findFiles: async (glob) => [path.basename(glob, '.java')] },
        commands: { executeCommand: async (_, name) => [['java', 'demo', 'demo@pkg.' + name]] },
    });
    function resolve(name, i) {
        const file = path.join(dir, 'testNames' + i + '.txt');
        fs.writeFileSync(file, 'pkg.' + name + '\r\n');
        return resolveTestId('-testNameFile "' + file + '" -port 5000', 'demo');
    }
    assert.deepEqual(
        await Promise.all(names.map(resolve)),
        names.map((name) => 'java\0demo\0demo@pkg.' + name),
    );
    assert.equal(await resolve('One\nTwo', 3), undefined);
});
