import * as vscode from 'vscode';

/** The parts of the built-in Git extension's API (version 1) used here. */
export interface GitApi {
    git: { path: string };
    getRepository(uri: vscode.Uri): Repository | null;
    toGitUri(uri: vscode.Uri, ref: string): vscode.Uri;
}
interface Repository {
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
