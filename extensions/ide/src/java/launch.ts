import * as vscode from 'vscode';

const { debug: debuggerApi, window, workspace, Uri, commands, extensions } = vscode;

/** A saved run target: a launch.json configuration or a main class. */
interface Target {
    config?: string;
    root?: string;
    file?: string;
    mainClass?: string;
    projectName?: string;
}
interface JavaMain {
    mainClass: string;
    projectName?: string;
    filePath?: string;
}
type Choice = vscode.QuickPickItem & { id: Target };
type Action = 'run' | 'debug' | 'parameters';

interface LaunchState {
    label: string;
    run: string;
    debug: string;
    choose?: string;
    configure?: string;
    parameters?: string;
}
/** The optional API of jetcode.workbench. */
interface Workbench {
    registerLaunchProvider?(id: string): vscode.Disposable & { update(state?: LaunchState): void };
}
/** Tells the launcher which Java document is active and the line of its first main method, if any. */
export type LaunchUpdate = (doc: vscode.TextDocument | undefined, mainLine?: number) => void;


const commandIds = {
    run: 'jetcode.ide.launch.run',
    debug: 'jetcode.ide.launch.debug',
    choose: 'jetcode.ide.launch.choose',
    configure: 'jetcode.ide.launch.configure',
    parameters: 'jetcode.ide.launch.parameters',
};
const launchContext = 'jetcode.ide.canLaunch';

export function activateJavaLaunch(context: vscode.ExtensionContext): LaunchUpdate {
    // Keep the existing workspace key so upgrades preserve the selected main.
    const key = 'titlebar.javaMain';
    const saved = context.workspaceState.get<string | Target>(key);
    const belongs = (uri?: vscode.Uri): uri is vscode.Uri =>
        uri?.scheme === 'file' && uri.path.endsWith('.java') && !!workspace.getWorkspaceFolder(uri);
    // Migrate the original per-workspace URI without changing the selected target.
    let target: Target | undefined = typeof saved === 'string' ? { file: saved } : saved;
    if (target?.file && !belongs(Uri.parse(target.file))) target = undefined;
    const label = (t?: Target) =>
        t?.config ||
        t?.mainClass?.split('.').pop() ||
        (t?.file &&
            Uri.parse(t.file)
                .path.split('/')
                .pop()!
                .replace(/\.java$/, ''));
    function configurations() {
        return (workspace.workspaceFolders || []).flatMap((folder) => {
            const configs = workspace
                .getConfiguration('launch', folder.uri)
                .get<vscode.DebugConfiguration[]>('configurations', []);
            return (Array.isArray(configs) ? configs : [])
                .filter((c) => c?.type === 'java' && c.request === 'launch' && c.name)
                .map((config) => ({
                    folder,
                    config,
                    id: { config: config.name, root: folder.uri.toString() },
                }));
        });
    }
    const validConfig = () => configurations().some(({ id }) =>
        id.config === target?.config && id.root === target?.root);
    if (target?.config && !validConfig()) target = undefined;
    let hasBuild = false;
    const sourceRoots = new Set<string>();
    function hasJavaSource() {
        return workspace.workspaceFolders?.some((folder) => sourceRoots.has(folder.uri.toString()));
    }
    let disposed = false;
    const available = () =>
        workspace.isTrusted &&
        !!extensions.getExtension('redhat.java') &&
        !!extensions.getExtension('vscjava.vscode-java-debug');
    let provider: ReturnType<NonNullable<Workbench['registerLaunchProvider']>> | undefined;
    let lastLabel: string | undefined;
    let canLaunch: boolean | undefined;
    const refresh = () => {
        if (disposed) return;
        const enabled = available() && !!(hasBuild || target || hasJavaSource() || configurations().length);
        if (enabled !== canLaunch) {
            canLaunch = enabled;
            void commands.executeCommand('setContext', launchContext, enabled);
        }
        const name = enabled && label(target);
        const nextLabel = enabled ? (name ? 'Run ' + name : 'Run…') : undefined;
        if (lastLabel === nextLabel) return;
        lastLabel = nextLabel;
        provider?.update(nextLabel ? { ...commandIds, label: nextLabel } : undefined);
    };

    // Optional integration. Commands and persisted targets work without the renderer.
    async function connect() {
        const workbench = extensions.getExtension<Workbench>('jetcode.workbench');
        if (!workbench) return;
        const api = await workbench.activate();
        if (disposed || !api?.registerLaunchProvider) return;
        provider = api.registerLaunchProvider('jetcode.ide');
        if (lastLabel) provider.update({ ...commandIds, label: lastLabel });
    }

    const remember = (next?: Target) => {
        target = next;
        void context.workspaceState.update(key, next);
        refresh();
    };
    async function choose(): Promise<Target | undefined> {
        if (!available()) return;
        const choices: Choice[] = configurations().map(({ folder, config, id }) => ({
            label: config.name,
            description: folder.name + ' · launch.json',
            id,
        }));
        let mains: JavaMain[] = [];
        try {
            mains =
                (await commands.executeCommand<JavaMain[]>(
                    'java.execute.workspaceCommand',
                    'vscode.java.resolveMainClass',
                )) || [];
        } catch {
            if (!choices.length) {
                void window.showWarningMessage('Wait for Java project import and try again.');
                return;
            }
        }
        for (const c of mains) {
            if (!c.filePath || !belongs(Uri.file(c.filePath))) continue;
            const uri = Uri.file(c.filePath);
            choices.push({
                label: c.mainClass,
                description: workspace.asRelativePath(uri),
                id: { file: uri.toString(), mainClass: c.mainClass, projectName: c.projectName },
            });
        }
        if (!choices.length) {
            void window.showInformationMessage(
                'No runnable Java classes found. Wait for Java import or add a launch configuration.',
            );
            return;
        }
        for (const row of choices) {
            const active = row.id.config
                ? row.id.config === target?.config && row.id.root === target?.root
                : row.id.file === target?.file &&
                  (!target?.mainClass || row.id.mainClass === target.mainClass);
            if (active) row.label = '$(check) ' + row.label;
        }
        const picked = await window.showQuickPick(choices, {
            placeHolder: 'Select a Java run target',
            matchOnDescription: true,
        });
        if (!picked || disposed) return;
        remember(picked.id);
        return picked.id;
    }
    async function launch(action: Action): Promise<unknown> {
        if (!available()) return;
        const chosen = target || (await choose());
        if (!chosen || disposed) return;
        let folder: vscode.WorkspaceFolder | undefined;
        let config: vscode.DebugConfiguration;
        if (chosen.config) {
            const entry = configurations().find(
                (c) => c.id.root === chosen.root && c.id.config === chosen.config,
            );
            if (!entry)
                return window.showWarningMessage(
                    'Launch configuration missing. Use Select Java Run Target to choose another.',
                );
            ({ folder, config } = entry);
        } else {
            const uri = Uri.parse(chosen.file!);
            if (!belongs(uri)) return;
            folder = workspace.getWorkspaceFolder(uri);
            let mains: JavaMain[] | undefined;
            try {
                mains = await commands.executeCommand<JavaMain[]>(
                    'java.execute.workspaceCommand',
                    'vscode.java.resolveMainMethod',
                    chosen.file,
                );
            } catch {
                return window.showWarningMessage(
                    'Java could not verify this target. Wait for Java import and try again.',
                );
            }
            if (disposed || chosen !== target) return;
            const main = chosen.mainClass ? mains?.find((m) => m.mainClass === chosen.mainClass) : mains?.[0];
            if (!mains || !main) return window.showWarningMessage('Main method missing. Use Select Java Run Target to choose another.');
            if (action !== 'parameters' && mains.length === 1)
                return commands.executeCommand('java.debug.' + action + 'JavaFile', uri);
            let selected = main;
            if (!chosen.mainClass && mains.length > 1) {
                const picked = await window.showQuickPick(
                    mains.map((m) => ({ label: m.mainClass, main: m })),
                    { placeHolder: 'Select a main class' },
                );
                if (!picked) return;
                selected = picked.main;
            }
            config = {
                type: 'java',
                request: 'launch',
                name: selected.mainClass,
                mainClass: selected.mainClass,
                projectName: selected.projectName,
            };
        }
        if (action === 'parameters') {
            const args = await window.showInputBox({
                title: 'Run ' + label(chosen) + ' with Parameters',
                prompt: 'Program arguments for this run only',
                placeHolder: '--input "example file.xml"',
                value: typeof config.args === 'string' ? config.args : '',
            });
            if (args === undefined) return;
            config = { ...config, args };
        }
        if (!disposed && available() && chosen === target)
            return debuggerApi.startDebugging(folder, config, { noDebug: action !== 'debug' });
    }
    const handlers = {
        run: () => launch('run'),
        debug: () => launch('debug'),
        choose,
        configure: () => commands.executeCommand('workbench.action.debug.configure'),
        parameters: () => launch('parameters'),
    };
    for (const [action, handler] of Object.entries(handlers)) {
        context.subscriptions.push(commands.registerCommand(commandIds[action as keyof typeof commandIds], () => {
            if (!disposed && available()) return handler();
        }));
    }

    let scan = 0;
    async function checkBuild() {
        const generation = ++scan;
        hasBuild = false;
        refresh();
        if (!available() || !workspace.workspaceFolders?.length) return;
        try {
            // Match Red Hat's root and first-level build markers without scanning source trees.
            const markers = ['pom.xml', 'build.gradle', 'build.gradle.kts',
                'settings.gradle', 'settings.gradle.kts', '.classpath'];
            const patterns = markers.flatMap((name) => [name, '*/' + name]);
            const hits = await workspace.findFiles('{' + patterns.join(',') + '}', null, 1);
            if (disposed || generation !== scan || !hits.length) return;
            hasBuild = true;
            refresh();
        } catch {
            // A visible Java file or launch configuration still works without file search.
        }
    }
    context.subscriptions.push(
        {
            dispose() {
                disposed = true;
                provider?.dispose();
                void commands.executeCommand('setContext', launchContext, false);
            },
        },
        workspace.onDidChangeWorkspaceFolders(() => {
            if (target?.file && !belongs(Uri.parse(target.file))) remember(undefined);
            if (target?.config && !validConfig()) remember(undefined);
            void checkBuild();
        }),
        workspace.onDidDeleteFiles(({ files }) => {
            if (files.some((f) => f.toString() === target?.file)) remember(undefined);
        }),
        workspace.onDidChangeConfiguration((e) => {
            if (e.affectsConfiguration('launch') && target?.config && !validConfig())
                return remember(undefined);
            if (e.affectsConfiguration('launch')) refresh();
        }),
    );
    void connect().catch(error => console.warn('Workbench launch controls unavailable', error));
    void checkBuild();
    return (doc?: vscode.TextDocument, line?: number) => {
        if (doc?.languageId !== 'java' || !belongs(doc.uri)) return;
        const root = workspace.getWorkspaceFolder(doc.uri)!.uri.toString();
        if (!sourceRoots.has(root)) {
            sourceRoots.add(root);
            refresh();
        }
        if (line !== undefined && !target) remember({ file: doc.uri.toString() });
    };
}
