const fs = require('node:fs/promises');
const { randomUUID } = require('node:crypto');
const { homedir } = require('node:os');
const { join, dirname } = require('node:path');
const { pathToFileURL } = require('node:url');

const loaderId = 'be5invis.vscode-custom-css';
const setting = 'vscode_custom_css.imports';
const files = ['custom.css', 'custom.js'];
// Fixed rather than $XDG_DATA_HOME, which VS Code may not inherit when opened outside a shell.
const folder = ['.local', 'share', 'jetcode', 'renderer'];
const legacy =
    /^file:.*\/(?:\.jetcode|jetcode\.workbench-\d+\.\d+\.\d+[^/]*|vscode-jetcode\/extensions\/workbench)\/renderer\/custom\.(css|js)$/i;

function updateImports(imports, directory) {
    const bundle = files.map((file) =>
        process.platform === 'win32'
            ? pathToFileURL(join(directory, file)).href
            : 'file://${userHome}/' + [...folder, file].join('/'),
    );
    const managed = (url) => bundle.includes(url) || legacy.test(url);
    const first = imports.findIndex(managed);
    const result = imports.filter((url) => !managed(url));
    result.splice(first < 0 ? result.length : first, 0, ...bundle);
    return result;
}

// Local builds can change without a version bump. Never expose a partial file to the loader.
async function syncFile(source, target) {
    const content = await fs.readFile(source);
    try {
        if (content.equals(await fs.readFile(target))) return false;
    } catch (error) {
        if (error.code !== 'ENOENT') throw error;
    }
    await fs.mkdir(dirname(target), { recursive: true });
    const temp = target + '.' + randomUUID();
    try {
        await fs.writeFile(temp, content);
        await fs.rename(temp, target);
    } finally {
        await fs.rm(temp, { force: true });
    }
    return true;
}

async function configureRenderer(context, vscode, home = homedir()) {
    const { workspace, window, extensions, commands, ConfigurationTarget } = vscode;
    if (!workspace.getConfiguration('jetcode.workbench').get('manageRenderer', true)) return;
    if (!extensions.getExtension(loaderId)) {
        if (context.globalState.get('loaderSuggested')) return;
        await context.globalState.update('loaderSuggested', true);
        const choice = await window.showInformationMessage(
            'JetCode’s custom layout requires Custom CSS and JS Loader.',
            'View Extension',
        );
        if (choice) await commands.executeCommand('extension.open', loaderId);
        return;
    }

    const directory = join(home, ...folder);
    const changed = await Promise.all(
        files.map((file) => syncFile(join(context.extensionPath, 'renderer', file), join(directory, file))),
    );
    // Never promote workspace-provided scripts into user settings.
    const config = workspace.getConfiguration();
    const imports = config.inspect(setting)?.globalValue ?? [];
    if (!Array.isArray(imports)) throw Error('Expected an array in ' + setting);
    const next = updateImports(imports, directory);
    if (JSON.stringify(next) !== JSON.stringify(imports)) {
        await config.update(setting, next, ConfigurationTarget.Global);
    } else if (!changed.includes(true)) return;
    await window.showInformationMessage(
        'JetCode renderer updated. Review your imports, then run Reload Custom CSS and JS and restart VS Code.',
    );
}

module.exports = { configureRenderer, updateImports };
