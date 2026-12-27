import * as vscode from 'vscode';
import { UsageCounts, UsageDecorations } from './usages/hints';
import { gitApi, watchCheckouts } from './git/api';
import { showCommitFiles } from './git/commitFiles';
import { LineBlame } from './git/blame';
import { registerFileChanges } from './git/changes';
import { activateGutter } from './java/gutter';
import { activateJavaLaunch } from './java/launch';
import { CountHover, CountNavigation, showImplementations, showReferences } from './usages/nav';

export function activate(ctx: vscode.ExtensionContext): void {
    const log = vscode.window.createOutputChannel('JetCode IDE', { log: true });
    const counts = new UsageCounts();
    const blame = new LineBlame(log);
    const decorations = new UsageDecorations(counts, blame);
    registerFileChanges(ctx);
    void gitApi().then(api => {
        if (api) ctx.subscriptions.push(watchCheckouts(api, () => counts.clear(true)));
    }).catch(error => log.debug('Git checkout tracking unavailable', error));
    const updateLaunch = activateJavaLaunch(ctx);
    // Git and hints are independent. Wait for a visible Java document before
    // registering gutter listeners, decorations or CodeLens providers.
    const startJava = (editors: readonly vscode.TextEditor[]) => {
        if (!editors.some(({ document }) =>
            document.languageId === 'java' && document.uri.scheme === 'file'
        )) return;
        waiting.dispose();
        activateGutter(ctx, updateLaunch);
    };
    const waiting = vscode.window.onDidChangeVisibleTextEditors(startJava);
    ctx.subscriptions.push(waiting);
    startJava(vscode.window.visibleTextEditors);
    const files: vscode.DocumentSelector = [{ scheme: 'file' }, { scheme: 'untitled' }];

    ctx.subscriptions.push(
        log,
        counts,
        blame,
        decorations,
        // Cmd/Ctrl+click on a count opens its references.
        vscode.languages.registerDefinitionProvider(files, new CountNavigation(decorations)),
        // Hovering the end of a line: usages links, then commit details on the cursor line.
        vscode.languages.registerHoverProvider(files, new CountHover(decorations, blame)),

        vscode.commands.registerCommand('jetcode.ide.usages.showReferences', showReferences),
        vscode.commands.registerCommand('jetcode.ide.usages.showImplementations', showImplementations),
        vscode.commands.registerCommand('jetcode.ide.blame.showFiles', showCommitFiles),
        vscode.commands.registerCommand('jetcode.ide.blame.copyHash', async (sha: string) => {
            await vscode.env.clipboard.writeText(sha);
            vscode.window.setStatusBarMessage(`Copied ${sha.slice(0, 7)}`, 2000);
        }),
        vscode.commands.registerCommand('jetcode.ide.blame.openCommitChanges', (uri: string, sha: string) =>
            blame.openCommitChanges(uri, sha),
        ),
        vscode.commands.registerCommand('jetcode.ide.blame.openWorkingChanges', (uri: string) =>
            vscode.commands.executeCommand('git.openChange', vscode.Uri.parse(uri)),
        ),
        vscode.commands.registerCommand('jetcode.ide.usages.refreshCounts', () => counts.clear()),
        vscode.commands.registerCommand('jetcode.ide.usages.toggleHints', async () => {
            const cfg = vscode.workspace.getConfiguration('jetcode.ide.usages');
            await cfg.update(
                'enabled',
                !cfg.get<boolean>('enabled', true),
                vscode.ConfigurationTarget.Global,
            );
        }),

        vscode.workspace.onDidSaveTextDocument((doc) => counts.invalidate(doc)),
        vscode.workspace.onDidCloseTextDocument((d) => counts.forget(d)),
        vscode.workspace.onDidChangeConfiguration((e) => {
            if (e.affectsConfiguration('jetcode.ide.usages')) counts.clear();
        }),
    );
}

export function deactivate(): void {}
