import * as vscode from 'vscode';
import { gitApi } from './api';

const { window, workspace, commands } = vscode;

// Read history only when requested, using VS Code's built-in local Git provider.
async function history(uri: vscode.Uri): Promise<unknown> {
    const api = await gitApi();
    const repo = api?.getRepository(uri);
    if (!api || !repo) return window.showInformationMessage('No Git repository for this file.');
    const commits = await repo.log({ path: uri.fsPath, maxEntries: 40 });
    if (!commits.length) return window.showInformationMessage('No commits found for this file path.');
    const items = commits.map((commit) => ({
        label: '$(git-commit) ' + commit.message.split('\n')[0].replaceAll('$(', '\\$('),
        description: commit.hash.slice(0, 8),
        detail: [commit.authorName, commit.commitDate?.toLocaleDateString()].filter(Boolean).join(' · '),
        hash: commit.hash,
    }));
    const chosen = await window.showQuickPick(items, {
        title: workspace.asRelativePath(uri),
        placeHolder: 'Compare a revision with your working file',
        matchOnDescription: true,
        matchOnDetail: true,
    });
    if (chosen)
        await commands.executeCommand(
            'vscode.diff',
            api.toGitUri(uri, chosen.hash),
            uri,
            workspace.asRelativePath(uri) + ' · ' + chosen.description + ' ↔ Working tree',
        );
}

// Dispatch to native views. Leave repository selection and diff navigation to VS Code.
export function registerFileChanges(context: vscode.ExtensionContext): void {
    context.subscriptions.push(
        commands.registerCommand('jetcode.ide.fileChanges', async () => {
            const editor = window.activeTextEditor;
            if (!editor || editor.document.uri.scheme !== 'file') return;
            const item = await window.showQuickPick(
                [
                    { label: '$(arrow-down) Next change', command: 'workbench.action.editor.nextChange' },
                    {
                        label: '$(arrow-up) Previous change',
                        command: 'workbench.action.editor.previousChange',
                    },
                    { label: '$(git-compare) Open changes', command: 'git.openChange' },
                    { label: '$(git-commit) Compare with revision…', command: 'history' },
                    { label: '$(history) File timeline', command: 'timeline.focus' },
                    { label: '$(git-branch) Source Control', command: 'workbench.view.scm' },
                ],
                { placeHolder: workspace.asRelativePath(editor.document.uri) },
            );
            if (item && window.activeTextEditor === editor) {
                if (item.command === 'history')
                    return history(editor.document.uri).catch((error: Error) =>
                        window.showErrorMessage('Could not compare revision: ' + error.message),
                    );
                if (item.command === 'git.openChange')
                    return commands.executeCommand(item.command, editor.document.uri);
                return commands.executeCommand(item.command);
            }
        }),
    );
}
