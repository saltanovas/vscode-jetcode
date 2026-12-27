import * as vscode from 'vscode';
import * as cp from 'child_process';
import * as path from 'path';
import { gitApi } from './api';

const DEFAULT_TEMPLATE = '${subject}, ${authorName} (${authorDateAgo})';

/** "3 days ago", like VS Code's fromNow with full words. */
function ago(epochSeconds: number): string {
    const s = Math.max(0, Math.round(Date.now() / 1000 - epochSeconds));
    const units: [number, string][] = [
        [31536000, 'year'],
        [2592000, 'month'],
        [604800, 'week'],
        [86400, 'day'],
        [3600, 'hour'],
        [60, 'minute'],
    ];
    for (const [secs, name] of units) {
        const n = Math.floor(s / secs);
        if (n >= 1) return `${n} ${name}${n === 1 ? '' : 's'} ago`;
    }
    return 'now';
}

export interface BlameInfo {
    sha: string;
    author: string;
    email: string;
    time: number;
    summary: string;
}

export function parsePorcelain(out: string): BlameInfo | undefined {
    const lines = out.split('\n');
    // 40 hex characters for SHA-1 repositories, 64 for SHA-256 ones.
    const head = /^([0-9a-f]{64}|[0-9a-f]{40}) /.exec(lines[0] ?? '');
    if (!head) return undefined;
    const info: BlameInfo = { sha: head[1], author: '', email: '', time: 0, summary: '' };
    for (const l of lines.slice(1)) {
        if (l.startsWith('\t')) break;
        const sp = l.indexOf(' ');
        const k = sp < 0 ? l : l.slice(0, sp),
            v = sp < 0 ? '' : l.slice(sp + 1);
        if (k === 'author') info.author = v;
        else if (k === 'author-mail') info.email = v.replace(/^<|>$/g, '');
        else if (k === 'author-time') info.time = Number(v);
        else if (k === 'summary') info.summary = v;
    }
    return info;
}

/** Formats blame like VS Code's built-in end-of-line blame, using its own template setting. */
export function formatBlame(b: BlameInfo, template: string): string {
    if (/^0+$/.test(b.sha)) return 'Not Committed Yet';
    const subject = b.summary.length > 50 ? b.summary.slice(0, 49) + '…' : b.summary;
    const date = new Date(b.time * 1000);
    return template
        .replace(/\$\{hash\}/g, b.sha)
        .replace(/\$\{hashShort\}/g, b.sha.slice(0, 7))
        .replace(/\$\{subject\}/g, subject)
        .replace(/\$\{authorName\}/g, b.author)
        .replace(/\$\{authorEmail\}/g, b.email)
        .replace(/\$\{authorDate\}/g, date.toLocaleString())
        .replace(/\$\{authorDateAgo\}/g, ago(b.time));
}

export type Provider = 'github' | 'gitlab' | 'bitbucket' | 'gitea';
const NAMES: Record<Provider, string> = {
    github: 'GitHub',
    gitlab: 'GitLab',
    bitbucket: 'Bitbucket',
    gitea: 'Gitea',
};
const ICONS: Record<Provider, string> = {
    github: '$(github)',
    gitlab: '$(link-external)',
    bitbucket: '$(link-external)',
    gitea: '$(link-external)',
};

/** Web address of a repository from its remote URL (ssh, scp-like or https), e.g. git@github.com:a/b.git. */
export function webRemote(
    url: string,
    hosts: Record<string, string> = {},
): { base: string; provider: Provider } | undefined {
    url = url.trim();
    let host: string, repoPath: string;
    try {
        if (url.includes('://')) {
            const u = new URL(url);
            host = u.hostname;
            repoPath = u.pathname;
        } else {
            const m = /^(?:[^@/]+@)?([^:/]+):(.+)$/.exec(url); // git@host:owner/repo.git
            if (!m) return undefined;
            host = m[1];
            repoPath = m[2];
        }
    } catch {
        return undefined;
    }
    repoPath = repoPath
        .replace(/^\/+/, '')
        .replace(/\.git$/, '')
        .replace(/\/+$/, '');
    if (!repoPath) return undefined;
    const provider =
        (hosts[host] as Provider | undefined) ??
        (/github/i.test(host)
            ? 'github'
            : /gitlab/i.test(host)
              ? 'gitlab'
              : /bitbucket/i.test(host)
                ? 'bitbucket'
                : undefined);
    if (!provider || !(provider in NAMES)) return undefined;
    return { base: `https://${host}/${repoPath}`, provider };
}

export function commitUrl(r: { base: string; provider: Provider }, sha: string): string {
    switch (r.provider) {
        case 'gitlab':
            return `${r.base}/-/commit/${sha}`;
        case 'bitbucket':
            return `${r.base}/commits/${sha}`;
        default:
            return `${r.base}/commit/${sha}`;
    }
}

/**
 * Blame for the cursor line of the active editor, drawn by UsageDecorations after the usage count
 * (so the count always comes first). Runs `git blame --porcelain -L n,n --contents -` with the editor's
 * current text, so edited lines show "Not Committed Yet" right away. Debounced and cached.
 */
export class LineBlame implements vscode.Disposable {
    private readonly changed = new vscode.EventEmitter<void>();
    readonly onDidChange = this.changed.event;
    private cache = new Map<string, { text: string; info: BlameInfo; file: string } | null>();
    private messages = new Map<string, Promise<string>>();
    private remotes = new Map<string, Promise<{ base: string; provider: Provider } | undefined>>();
    private pushed = new Map<string, Promise<boolean>>();
    private timer: ReturnType<typeof setTimeout> | undefined;
    private subs: vscode.Disposable[] = [];
    private gitPath?: Promise<string>;

    constructor(private readonly log: vscode.LogOutputChannel) {
        this.subs.push(
            vscode.window.onDidChangeTextEditorSelection((e) => {
                if (e.textEditor === vscode.window.activeTextEditor && this.enabled()) this.schedule(120);
            }),
            vscode.window.onDidChangeActiveTextEditor(() => this.schedule(0)),
            vscode.workspace.onDidChangeTextDocument((e) => {
                if (e.document === vscode.window.activeTextEditor?.document) this.schedule(400);
            }),
            vscode.workspace.onDidSaveTextDocument(() => {
                this.cache.clear();
                this.schedule(200);
            }),
            vscode.workspace.onDidChangeConfiguration((e) => {
                if (e.affectsConfiguration('jetcode.ide.blame.remoteHosts')) this.remotes.clear();
            }),
            vscode.workspace.onDidChangeConfiguration((e) => {
                if (e.affectsConfiguration('jetcode.ide.blame') || e.affectsConfiguration('git.blame')) {
                    this.cache.clear();
                    this.schedule(0);
                }
            }),
        );
        this.schedule(500);
    }

    private enabled(): boolean {
        if (!vscode.workspace.getConfiguration('jetcode.ide.blame').get<boolean>('enabled', true))
            return false;
        // Never show two blames: while VS Code's own end-of-line blame is on, leave it to VS Code.
        if (vscode.workspace.getConfiguration('git.blame').get<boolean>('editorDecoration.enabled', false)) {
            return false;
        }
        return true;
    }

    private key(ed: vscode.TextEditor): string {
        return `${ed.document.uri.toString()}|${ed.document.version}|${ed.selection.active.line}`;
    }

    /** Blame text for the editor's cursor line, if it is the active editor and the blame is ready. */
    current(ed: vscode.TextEditor): { line: number; text: string } | undefined {
        if (ed !== vscode.window.activeTextEditor || !this.enabled()) return undefined;
        const e = this.cache.get(this.key(ed));
        return e ? { line: ed.selection.active.line, text: e.text } : undefined;
    }

    private schedule(delay: number): void {
        if (this.timer) clearTimeout(this.timer);
        this.timer = setTimeout(() => {
            this.timer = undefined;
            void this.compute();
        }, delay);
    }

    private git(): Promise<string> {
        this.gitPath ??= (async () => {
            try {
                return (await gitApi())?.git.path || 'git';
            } catch {
                return 'git';
            }
        })();
        return this.gitPath;
    }

    private async compute(): Promise<void> {
        const ed = vscode.window.activeTextEditor;
        if (!ed || ed.document.uri.scheme !== 'file' || !this.enabled()) return;
        const key = this.key(ed);
        if (this.cache.has(key)) {
            this.changed.fire();
            return;
        }
        const file = ed.document.uri.fsPath;
        const line = ed.selection.active.line + 1;
        if (line > ed.document.lineCount) return;
        const entry = await this.run(await this.git(), path.dirname(file), file, line, ed.document.getText());
        if (this.cache.size > 500) this.cache.clear();
        this.cache.set(key, entry);
        if (key === (vscode.window.activeTextEditor && this.key(vscode.window.activeTextEditor)))
            this.changed.fire();
    }

    private run(
        git: string,
        cwd: string,
        file: string,
        line: number,
        contents: string,
    ): Promise<{ text: string; info: BlameInfo; file: string } | null> {
        return new Promise((resolve) => {
            const child = cp.execFile(
                git,
                ['blame', '--porcelain', '-L', `${line},${line}`, '--contents', '-', '--', file],
                { cwd, maxBuffer: 1024 * 1024, timeout: 5000 },
                (err, stdout, stderr) => {
                    // Not a repository, untracked file, … : no blame for this line.
                    if (err) {
                        this.log.debug(`git blame ${file}:${line} failed: ${(stderr || err.message).trim()}`);
                        resolve(null);
                        return;
                    }
                    const info = parsePorcelain(stdout);
                    if (!info)
                        this.log.warn(
                            `git blame ${file}:${line}: could not read the output: ${stdout.slice(0, 120)}`,
                        );
                    const template =
                        vscode.workspace.getConfiguration('jetcode.ide.blame').get<string>('template', '') ||
                        vscode.workspace
                            .getConfiguration('git.blame')
                            .get<string>('editorDecoration.template', DEFAULT_TEMPLATE) ||
                        DEFAULT_TEMPLATE;
                    resolve(info ? { text: formatBlame(info, template), info, file } : null);
                },
            );
            child.stdin?.on('error', () => {
                /* git exited early */
            });
            child.stdin?.end(contents);
        });
    }

    private gitOut(args: string[], cwd: string): Promise<string | undefined> {
        return this.git().then(
            (git) =>
                new Promise((resolve) => {
                    cp.execFile(git, args, { cwd, timeout: 5000 }, (err, out) =>
                        resolve(err ? undefined : out.trim()),
                    );
                }),
        );
    }

    /** Web address of the repository: the current branch's upstream remote, else origin, else the first remote. */
    private remote(cwd: string): Promise<{ base: string; provider: Provider } | undefined> {
        let p = this.remotes.get(cwd);
        if (!p) {
            p = (async () => {
                const upstream = await this.gitOut(
                    ['rev-parse', '--abbrev-ref', '--symbolic-full-name', '@{u}'],
                    cwd,
                );
                const names = (await this.gitOut(['remote'], cwd))?.split('\n').filter(Boolean) ?? [];
                const name =
                    (upstream && names.find((n) => upstream.startsWith(n + '/'))) ||
                    (names.includes('origin') ? 'origin' : names[0]);
                if (!name) return undefined;
                const url = await this.gitOut(['remote', 'get-url', name], cwd);
                const hosts = vscode.workspace
                    .getConfiguration('jetcode.ide.blame')
                    .get<Record<string, string>>('remoteHosts', {});
                return url ? webRemote(url, hosts) : undefined;
            })();
            this.remotes.set(cwd, p);
        }
        return p;
    }

    /** Whether a commit is on any remote branch (otherwise the web link would not work yet). */
    private isPushed(sha: string, cwd: string): Promise<boolean> {
        let p = this.pushed.get(sha);
        if (!p) {
            p = this.gitOut(['branch', '-r', '--contains', sha], cwd).then((out) => !!out);
            p.then((yes) => {
                if (!yes) setTimeout(() => this.pushed.delete(sha), 60000);
            }); // re-check later
            this.pushed.set(sha, p);
        }
        return p;
    }

    /** Message and change summary, loaded together only on hover. */
    private message(sha: string, cwd: string): Promise<string> {
        let p = this.messages.get(sha);
        if (!p) {
            p = this.git().then(
                (git) =>
                    new Promise<string>((resolve) => {
                        cp.execFile(
                            git,
                            ['show', '--first-parent', '--shortstat', '--format=%B%x00', sha, '--'],
                            { cwd, timeout: 5000 },
                            (err, out) => resolve(err ? '' : out.trim()),
                        );
                    }),
            );
            this.messages.set(sha, p);
        }
        return p;
    }

    /** Commit details for the hover over the end of the cursor line (shown by CountHover, after the usages links). */
    async hoverContent(
        doc: vscode.TextDocument,
        pos: vscode.Position,
    ): Promise<vscode.MarkdownString | undefined> {
        const ed = vscode.window.activeTextEditor;
        if (!ed || ed.document !== doc || !this.enabled()) return undefined;
        if (!vscode.workspace.getConfiguration('jetcode.ide.blame').get<boolean>('hover', true))
            return undefined;
        const lineText = doc.lineAt(pos.line).text;
        if (pos.line !== ed.selection.active.line || pos.character < lineText.length) return undefined;
        const e = this.cache.get(this.key(ed));
        if (!e) return undefined;
        const b = e.info;
        const arg = (...a: unknown[]) => encodeURIComponent(JSON.stringify(a));
        const md = new vscode.MarkdownString('', true);
        md.isTrusted = {
            enabledCommands: [
                'jetcode.ide.blame.copyHash',
                'jetcode.ide.blame.showFiles',
                'jetcode.ide.blame.openCommitChanges',
                'jetcode.ide.blame.openWorkingChanges',
            ],
        };
        if (/^0+$/.test(b.sha)) {
            md.appendMarkdown(
                '$(account) **Not Committed Yet**\n\nThis line has changes that are not committed yet.\n\n---\n\n',
            );
            md.appendMarkdown(
                `[$(diff) Open Changes](command:jetcode.ide.blame.openWorkingChanges?${arg(doc.uri.toString())} "Show the uncommitted changes of this file")`,
            );
        } else {
            const date = new Date(b.time * 1000);
            const when = date.toLocaleString(undefined, { dateStyle: 'long', timeStyle: 'short' });
            md.appendMarkdown('$(account) **');
            md.appendText(b.author);
            md.appendMarkdown('**');
            if (b.email) {
                md.appendText(` <${b.email}>`);
            }
            md.appendText(`, ${ago(b.time)} (${when})`);
            md.appendMarkdown('\n\n');
            const [body, stats] = (await this.message(b.sha, path.dirname(e.file))).split('\0');
            const message = body.trim() || b.summary;
            // Re-join hard-wrapped lines into paragraphs; keep trailers like "Co-Authored-By: …" one per line.
            message.split(/\n\s*\n/).forEach((para, i) => {
                if (!i) {
                    const [subject, ...rest] = para.split('\n');
                    md.appendMarkdown('**');
                    md.appendText(subject);
                    md.appendMarkdown('**');
                    if (!rest.length) return;
                    para = rest.join('\n');
                }
                md.appendMarkdown('\n\n');
                const lines = para
                    .split('\n')
                    .map((l) => l.trim())
                    .filter(Boolean);
                if (lines.length > 1 && lines.every((l) => /^[A-Za-z][\w-]*: /.test(l))) {
                    lines.forEach((l, k) => {
                        if (k) md.appendMarkdown('  \n');
                        md.appendText(l);
                    });
                } else {
                    md.appendText(lines.join(' '));
                }
            });
            md.appendMarkdown('\n\n---\n\n');
            md.appendMarkdown(
                `$(git-commit) \`${b.sha.slice(0, 7)}\` [$(copy)](command:jetcode.ide.blame.copyHash?${arg(b.sha)} "Copy commit hash")`,
            );
            md.appendMarkdown(
                `&nbsp;&nbsp;|&nbsp;&nbsp;[$(diff) Open Changes](command:jetcode.ide.blame.openCommitChanges?${arg(doc.uri.toString(), b.sha)} "Show what this commit changed in this file")`,
            );
            md.appendMarkdown('\n\n[$(files) Changed files](command:jetcode.ide.blame.showFiles?' +
                arg(doc.uri.toString(), b.sha) + ')');
            if (stats?.trim()) md.appendText(' · ' + stats.trim());
            const cwd = path.dirname(e.file);
            const [web, pushed] = await Promise.all([this.remote(cwd), this.isPushed(b.sha, cwd)]);
            if (web) {
                const name = NAMES[web.provider];
                md.appendMarkdown('&nbsp;&nbsp;|&nbsp;&nbsp;');
                if (pushed)
                    md.appendMarkdown(
                        `[${ICONS[web.provider]} Open on ${name}](${commitUrl(web, b.sha)} "Open this commit on ${name}")`,
                    );
                else md.appendMarkdown(`${ICONS[web.provider]} Not pushed to ${name} yet`);
            }
        }
        return md;
    }

    /** Diff of the file before and after a commit, through VS Code's git extension. */
    async openCommitChanges(uriString: string, sha: string): Promise<void> {
        const uri = vscode.Uri.parse(uriString);
        try {
            const api = await gitApi();
            if (!api) throw new Error('Built-in Git is unavailable');
            const name = path.basename(uri.fsPath);
            await vscode.commands.executeCommand(
                'vscode.diff',
                api.toGitUri(uri, `${sha}^`),
                api.toGitUri(uri, sha),
                `${name} (${sha.slice(0, 7)})`,
            );
        } catch (e) {
            this.log.warn(`Could not open the changes of ${sha}: ${e instanceof Error ? e.message : e}`);
            void vscode.window.showWarningMessage(
                'JetCode IDE: could not open the changes of this commit.',
            );
        }
    }

    dispose(): void {
        if (this.timer) clearTimeout(this.timer);
        this.subs.forEach((s) => s.dispose());
        this.changed.dispose();
    }
}
