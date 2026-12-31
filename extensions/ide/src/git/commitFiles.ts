import { execFile } from 'node:child_process';
import { basename } from 'node:path';
import { promisify } from 'node:util';
import * as vscode from 'vscode';
import { gitApi, GitApi, Repository } from './api';

const exec = promisify(execFile);
const { window } = vscode;
type Git = (...args: string[]) => Promise<string>;

function client(api: GitApi, repo: Repository): Git {
    return async (...args) =>
        (
            await exec(api.git.path, args, {
                cwd: repo.rootUri.fsPath,
                maxBuffer: 8 * 1024 * 1024,
                env: { ...process.env, GIT_TERMINAL_PROMPT: '0', GIT_EDITOR: 'true' },
            })
        ).stdout;
}

const changeIcons: Record<string, string> = { A: 'diff-added', D: 'diff-removed', M: 'diff-modified' };

export function changedFileItems(output: string) {
    const parts = output.split('\0');
    const files = [];
    for (let i = 0; i + 1 < parts.length; i += 2) {
        const status = parts[i];
        const path = parts[i + 1];
        const slash = path.lastIndexOf('/');
        files.push({
            path,
            status,
            label: path.slice(slash + 1).replaceAll('$(', '\\$('),
            description: slash < 0 ? '' : path.slice(0, slash).replaceAll('$(', '\\$('),
            iconPath: new vscode.ThemeIcon(changeIcons[status] ?? 'file'),
        });
    }
    return files;
}

export async function showCommitFiles(documentUri: string, sha: string) {
    if (!/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(sha)) return;
    const api = await gitApi();
    const repo = api?.getRepository(vscode.Uri.parse(documentUri));
    if (!api || !repo) return;
    const git = client(api, repo);
    const parents = await git('show', '-s', '--format=%P', sha);
    const from = parents.trim().split(' ')[0];
    const to = sha;
    const args = ['--name-status', '--no-renames', '-z'];
    const output = from
        ? await git('diff', ...args, from, to, '--')
        : await git('diff-tree', '--root', '-r', '--no-commit-id', ...args, to, '--');
    const files = changedFileItems(output);
    if (!files.length) return window.showInformationMessage('No file differences.');
    const picked = await window.showQuickPick(files, { placeHolder: 'Search changed files', matchOnDescription: true });
    if (!picked) return;
    const uri = vscode.Uri.joinPath(repo.rootUri, picked.path);
    if (!from || picked.status === 'A' || picked.status === 'D') {
        return vscode.commands.executeCommand(
            'vscode.open',
            api.toGitUri(uri, picked.status === 'D' && from ? from : to),
        );
    }
    return vscode.commands.executeCommand(
        'vscode.diff',
        api.toGitUri(uri, from),
        api.toGitUri(uri, to),
        basename(picked.path) + ' · ' + from.slice(0, 8) + ' ↔ ' + to.slice(0, 8),
    );
}
