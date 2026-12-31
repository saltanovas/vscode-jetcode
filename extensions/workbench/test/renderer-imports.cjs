const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { configureRenderer, updateImports } = require('../src/renderer');

const other = 'file:///other/renderer/custom.js';
test('migration preserves unrelated imports and removes duplicate JetCode entries', () => {
    const bundle = updateImports([], tmpdir());
    const migrated = updateImports(
        [
            other,
            'file:///extensions/jetcode.workbench-0.0.1/renderer/custom.css',
            'file:///p/vscode-jetcode/extensions/workbench/renderer/custom.js',
            ...bundle,
            'file:///last.css',
        ],
        tmpdir(),
    );
    assert.deepEqual(migrated, [other, ...bundle, 'file:///last.css']);
    assert.deepEqual(updateImports(migrated, tmpdir()), migrated);
});

test('the old ~/.jetcode imports move to ~/.local/share in place', () => {
    const old = ['css', 'js'].map((type) => 'file://${userHome}/.jetcode/renderer/custom.' + type);
    const migrated = updateImports([other, ...old, 'file:///last.css'], tmpdir());
    assert.deepEqual(migrated, [other, ...updateImports([], tmpdir()), 'file:///last.css']);
    if (process.platform !== 'win32')
        assert.equal(migrated[1], 'file://${userHome}/.local/share/jetcode/renderer/custom.css');
});

test('startup installs user imports once, skips unchanged files and repairs stale assets', async (t) => {
    const home = await fs.mkdtemp(join(tmpdir(), 'jetcode-'));
    t.after(() => fs.rm(home, { recursive: true, force: true }));
    let imports = [other],
        writes = 0,
        notices = 0;
    const config = {
        get: () => true,
        inspect: () => ({ globalValue: imports, workspaceValue: ['file:///untrusted.js'] }),
        update(key, value, target) {
            assert.equal(key, 'vscode_custom_css.imports');
            assert.equal(target, 1);
            imports = value;
            writes++;
        },
    };
    const start = () =>
        configureRenderer(
            { extensionPath: join(__dirname, '..') },
            {
                extensions: { getExtension: () => ({}) },
                workspace: { getConfiguration: () => config },
                window: {
                    showInformationMessage() {
                        notices++;
                    },
                },
                ConfigurationTarget: { Global: 1 },
            },
            home,
        );
    await start();
    assert.equal(imports.length, 3);
    assert.equal(imports[0], other);
    const path = join(home, '.local', 'share', 'jetcode', 'renderer', 'custom.js');
    const original = await fs.readFile(path);
    const before = await fs.stat(path);
    await start();
    assert.equal((await fs.stat(path)).ino, before.ino);
    assert.equal(notices, 1);
    await fs.writeFile(path, 'old');
    await start();
    assert.deepEqual(await fs.readFile(path), original);
    assert.equal(notices, 2);
    assert.equal(writes, 1);
});

test('opt-out skips loader checks and file writes', async () => {
    await configureRenderer({}, { workspace: { getConfiguration: () => ({ get: () => false }) } });
});

test('missing loader offers setup only once', async () => {
    const state = new Map();
    const context = { globalState: { get: (key) => state.get(key), update: (key, v) => state.set(key, v) } };
    let offers = 0;
    const vscode = {
        workspace: { getConfiguration: () => ({ get: () => true }) },
        extensions: { getExtension() {} },
        window: {
            showInformationMessage() {
                offers++;
            },
        },
    };
    await configureRenderer(context, vscode);
    await configureRenderer(context, vscode);
    assert.equal(offers, 1);
});
