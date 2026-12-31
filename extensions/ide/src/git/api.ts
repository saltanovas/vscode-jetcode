import * as vscode from 'vscode';

/** The parts of the built-in Git extension's API (version 1) used here. */
export interface GitApi {
    git: { path: string };
    repositories: readonly Repository[];
    onDidOpenRepository: vscode.Event<Repository>;
    onDidCloseRepository: vscode.Event<Repository>;
    getRepository(uri: vscode.Uri): Repository | null;
    toGitUri(uri: vscode.Uri, ref: string): vscode.Uri;
}
export interface Repository {
    rootUri: vscode.Uri;
    state: {
        HEAD?: { name?: string; commit?: string };
        onDidChange: vscode.Event<void>;
    };
    log(options: { path: string; maxEntries: number }): Promise<Commit[]>;
}
interface Commit {
    hash: string;
    message: string;
    authorName?: string;
    commitDate?: Date;
}

export async function gitApi(): Promise<GitApi | undefined> {
    const extension = vscode.extensions.getExtension<{ getAPI(version: 1): GitApi }>('vscode.git');
    return (await extension?.activate())?.getAPI(1);
}

// Git also fires state changes for staging and status updates. Only follow HEAD.
export function watchCheckouts(api: GitApi, onCheckout: () => void): vscode.Disposable {
    const listeners = new Map<Repository, vscode.Disposable>();
    function watch(repo: Repository) {
        const current = () => repo.state.HEAD?.name ?? repo.state.HEAD?.commit;
        let previous = current();
        listeners.set(
            repo,
            repo.state.onDidChange(() => {
                const next = current();
                if (!next || next === previous) return;
                previous = next;
                onCheckout();
            }),
        );
    }
    api.repositories.forEach(watch);
    return vscode.Disposable.from(
        api.onDidOpenRepository(watch),
        api.onDidCloseRepository((repo) => {
            listeners.get(repo)?.dispose();
            listeners.delete(repo);
        }),
        { dispose: () => listeners.forEach((listener) => listener.dispose()) },
    );
}
