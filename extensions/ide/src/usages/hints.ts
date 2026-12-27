import { symbolsFor, forgetOutline, references } from '../providers';
import * as vscode from 'vscode';
import type { LineBlame } from '../git/blame';

interface Sym {
    key: string;
    name: string;
    kind: vscode.SymbolKind;
    pos: vscode.Position; // start of the symbol name
    nameRange: vscode.Range;
}

interface Count {
    n: number;
    impl?: number;
    expires: number;
}

interface Job {
    key: string;
    doc: vscode.TextDocument;
    sym: Sym;
    version: number;
    generation?: number;
    epoch: number;
}

/** A counted symbol on a line: where its name starts (for the reference lookup) and its name range. */
export interface CountedSym {
    pos: vscode.Position;
    nameRange: vscode.Range;
    name: string;
    kind: vscode.SymbolKind;
    n: number;
    impl?: number;
}
export interface Label {
    line: number;
    text: string;
    syms: CountedSym[];
}

const plural = (n: number) => (n === 0 ? 'no usages' : n === 1 ? '1 usage' : `${n} usages`);
const many = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** Kinds that can have implementations; others drop the {implementations} part of the format. */
export const IMPLEMENTABLE = new Set([
    vscode.SymbolKind.Class,
    vscode.SymbolKind.Interface,
    vscode.SymbolKind.Method,
    vscode.SymbolKind.Enum,
    vscode.SymbolKind.Struct,
    vscode.SymbolKind.Function,
]);

const formatSetting = () =>
    vscode.workspace.getConfiguration('jetcode.ide.usages').get<string>('format', '{usages}') || '{usages}';
const wantsImpl = () => formatSetting().includes('{implementations}');

/** Fills the label template, e.g. "{references} | {implementations}" -> "21 references | 0 implementations". */
function label(c: Pick<Count, 'n' | 'impl'>, kind: vscode.SymbolKind): string {
    let parts = formatSetting().split(' | ');
    if (!IMPLEMENTABLE.has(kind) || c.impl === undefined)
        parts = parts.filter((p) => !p.includes('{implementations}'));
    return parts
        .join(' | ')
        .replace(/\{usages\}/g, plural(c.n))
        .replace(/\{references\}/g, many(c.n, 'reference'))
        .replace(/\{implementations\}/g, many(c.impl ?? 0, 'implementation'))
        .replace(/\{count\}/g, String(c.n));
}

const SCROLL_SETTLE_MS = 450;
const WORKSPACE_SETTLE_MS = 1200;
const COUNT_TTL_MS = 120_000;

/** Cache scalar counts. Provider commands have no cancellation token, so obsolete
 * jobs are dropped before dispatch and results are checked again on return. */
export class UsageCounts implements vscode.Disposable {
    private readonly changed = new vscode.EventEmitter<void>();
    readonly onDidChange = this.changed.event;
    private readonly counts = new Map<string, Count>();
    private readonly failures = new Map<string, number>();
    private readonly outlines = new WeakMap<vscode.TextDocument, { items: object; syms: Sym[] }>();
    private readonly queued = new Set<string>();
    private jobs: Job[] = [];
    private active = 0;
    private epoch = 0;
    private disposed = false;
    private refreshTimer?: ReturnType<typeof setTimeout>;
    private readonly generations = new WeakMap<vscode.TextDocument, number>();
    private readonly retries = new Map<
        vscode.TextDocument,
        { attempt: number; timer?: ReturnType<typeof setTimeout> }
    >();
    private readonly idle = new WeakMap<vscode.TextDocument, number>();

    private readonly scrolling = new Map<vscode.TextDocument, ReturnType<typeof setTimeout>>();
    private workspaceIdleAt = 0;

    scroll(doc: vscode.TextDocument): void {
        clearTimeout(this.scrolling.get(doc));
        this.scrolling.set(doc, setTimeout(() => {
            this.scrolling.delete(doc);
            this.changed.fire();
        }, SCROLL_SETTLE_MS));
    }

    invalidate(doc: vscode.TextDocument): void {
        const excluded = vscode.workspace.getConfiguration('jetcode.ide.usages').get<string[]>('excludeLanguages', []);
        if (excluded.includes(doc.languageId)) return;
        // A caller can change without changing the declaration's document version.
        this.resetJobs();
        this.workspaceIdleAt = Date.now() + WORKSPACE_SETTLE_MS;
        for (const count of this.counts.values()) count.expires = 0;
        this.changed.fire();
    }

    cancel(doc: vscode.TextDocument): void {
        clearTimeout(this.retries.get(doc)?.timer);
        this.retries.delete(doc);
        this.generations.set(doc, (this.generations.get(doc) ?? 0) + 1);
        this.idle.set(doc, Date.now() + 400);
        this.jobs = this.jobs.filter((j) => {
            if (j.doc !== doc) return true;
            this.queued.delete(j.key);
            return false;
        });
    }

    private resetJobs(): void {
        for (const entry of this.retries.values()) clearTimeout(entry.timer);
        this.retries.clear();
        this.epoch++;
        this.failures.clear();
        for (const j of this.jobs) this.queued.delete(j.key);
        this.jobs = [];
    }

    clear(afterCheckout = false): void {
        this.resetJobs();
        this.workspaceIdleAt = afterCheckout ? Date.now() + WORKSPACE_SETTLE_MS : 0;
        this.counts.clear();
        for (const ed of vscode.window.visibleTextEditors) forgetOutline(ed.document);
        if (!this.disposed) this.changed.fire();
    }

    dispose(): void {
        this.disposed = true;
        for (const timer of this.scrolling.values()) clearTimeout(timer);
        this.scrolling.clear();
        clearTimeout(this.refreshTimer);
        this.clear();
        this.changed.dispose();
    }

    forget(doc: vscode.TextDocument): void {
        this.cancel(doc);
        clearTimeout(this.scrolling.get(doc));
        this.scrolling.delete(doc);
        forgetOutline(doc);
        this.outlines.delete(doc);
        const prefix = doc.uri.toString() + '|';
        for (const map of [this.counts, this.failures])
            for (const k of map.keys()) if (k.startsWith(prefix)) map.delete(k);
    }

    wait(doc: vscode.TextDocument): number {
        return Math.max(0, this.workspaceIdleAt - Date.now(), (this.idle.get(doc) ?? 0) - Date.now());
    }

    async labels(doc: vscode.TextDocument, ranges: readonly vscode.Range[]): Promise<Label[]> {
        const cfg = vscode.workspace.getConfiguration('jetcode.ide.usages');
        if (
            this.disposed ||
            !cfg.get('enabled', true) ||
            cfg.get<string[]>('excludeLanguages', []).includes(doc.languageId)
        )
            return [];
        const version = doc.version,
            epoch = this.epoch,
            generation = this.generations.get(doc);
        const items = await symbolsFor(doc);
        if (
            this.disposed ||
            epoch !== this.epoch ||
            doc.version !== version ||
            doc.isClosed ||
            generation !== this.generations.get(doc)
        )
            return [];
        // A cold server can return an empty outline before it finishes importing.
        if (!items.length && doc.languageId === 'java') {
            const retry = this.retries.get(doc) ?? { attempt: 0 };
            if (!retry.timer && retry.attempt < 2) {
                retry.timer = setTimeout(() => {
                    retry.timer = undefined;
                    if (vscode.window.visibleTextEditors.some((ed) => ed.document === doc)) this.refresh();
                }, [2500, 8000][retry.attempt++]);
                this.retries.set(doc, retry);
            }
            return [];
        }
        clearTimeout(this.retries.get(doc)?.timer);
        this.retries.delete(doc);
        let hit = this.outlines.get(doc);
        if (!hit || hit.items !== items) {
            hit = { items, syms: flatten(doc.uri, items) };
            this.outlines.set(doc, hit);
        }
        const kinds = new Set(cfg.get<string[]>('symbolKinds', []));
        const byLine = new Map<number, CountedSym[]>();
        const now = Date.now();
        const canSearch = !this.scrolling.has(doc) && !(doc.languageId === 'java' && doc.isDirty);
        const fresh: Job[] = [];
        for (const sym of hit.syms) {
            const { key, pos, kind, name, nameRange } = sym;
            if (!kinds.has(vscode.SymbolKind[kind]) || !ranges.some((r) => r.contains(pos))) continue;
            const cached = this.counts.get(key);
            if (
                canSearch &&
                (!cached || cached.expires <= now) &&
                !this.queued.has(key) &&
                (this.failures.get(key) ?? 0) <= now
            ) {
                this.queued.add(key);
                fresh.push({ key, doc, sym, version, epoch, generation });
            }
            if (!cached) continue;
            const row = byLine.get(pos.line) ?? [];
            row.push({ pos, nameRange, name, kind, n: cached.n, impl: cached.impl });
            byLine.set(pos.line, row);
        }
        if (fresh.length) {
            this.jobs.unshift(...fresh);
            while (this.jobs.length > 150) this.queued.delete(this.jobs.pop()!.key);
            this.pump();
        }
        return [...byLine].map(([line, syms]) => ({
            line,
            syms,
            text: syms.map((s) => (syms.length > 1 ? s.name + ': ' : '') + label(s, s.kind)).join('   '),
        }));
    }

    private live(j: Job): boolean {
        return (
            !this.disposed &&
            !j.doc.isClosed &&
            !(j.doc.languageId === 'java' && j.doc.isDirty) &&
            j.epoch === this.epoch &&
            j.version === j.doc.version &&
            j.generation === this.generations.get(j.doc) &&
            vscode.window.visibleTextEditors.some(
                (ed) => ed.document === j.doc && ed.visibleRanges.some((r) => r.contains(j.sym.pos)),
            )
        );
    }

    private pump(): void {
        const limit = vscode.workspace
            .getConfiguration('jetcode.ide.usages')
            .get<number>('maxConcurrentRequests', 1);
        while (!this.disposed && this.active < limit && this.jobs.length) {
            const j = this.jobs.shift()!;
            if (this.scrolling.has(j.doc) || !this.live(j)) {
                this.queued.delete(j.key);
                continue;
            }
            this.active++;
            this.count(j)
                .catch(() => {
                    if (this.live(j)) {
                        this.failures.set(j.key, Date.now() + 30000);
                        if (this.failures.size > 256)
                            this.failures.delete(this.failures.keys().next().value!);
                    }
                })
                .finally(() => {
                    this.active--;
                    this.queued.delete(j.key);
                    if (!this.live(j)) this.refresh();
                    this.pump();
                });
        }
    }

    private async count(j: Job): Promise<void> {
        const { doc, sym, key } = j;
        const refs = await references(doc.uri, sym.pos);
        if (!this.live(j)) return;
        if (!Array.isArray(refs)) throw new Error('Reference provider unavailable');
        let n = 0;
        for (const r of refs)
            if (r.uri.toString() !== doc.uri.toString() || !r.range.intersection(sym.nameRange)) n++;
        let impl: number | undefined;
        if (wantsImpl() && IMPLEMENTABLE.has(sym.kind)) {
            try {
                const r = await vscode.commands.executeCommand<unknown[]>(
                    'vscode.executeImplementationProvider',
                    doc.uri,
                    sym.pos,
                );
                impl = r?.length;
            } catch {
                /* References are still useful while Java imports. */
            }
        }
        if (!this.live(j)) return;
        this.failures.delete(key);
        this.counts.delete(key);
        this.counts.set(key, { n, impl, expires: Date.now() + COUNT_TTL_MS });
        if (this.counts.size > 4096) this.counts.delete(this.counts.keys().next().value!);
        this.refresh();
    }

    private refresh(): void {
        if (this.disposed || this.refreshTimer) return;
        this.refreshTimer = setTimeout(() => {
            this.refreshTimer = undefined;
            this.changed.fire();
        }, 120);
    }
}

function flatten(uri: vscode.Uri, items: (vscode.DocumentSymbol | vscode.SymbolInformation)[]): Sym[] {
    const out: Sym[] = [];
    const seen = new Map<string, number>();
    const add = (path: string, name: string, kind: vscode.SymbolKind, r: vscode.Range) => {
        const base = `${uri.toString()}|${path}|${kind}`;
        const dup = seen.get(base) ?? 0;
        seen.set(base, dup + 1);
        out.push({ key: `${base}|${dup}`, name, kind, pos: r.start, nameRange: r });
    };
    const walk = (s: vscode.DocumentSymbol, parent: string) => {
        const path = parent ? `${parent}/${s.name}` : s.name;
        add(path, s.name, s.kind, s.selectionRange);
        for (const c of s.children ?? []) walk(c, path);
    };
    for (const s of items) {
        if ('selectionRange' in s) walk(s, '');
        else
            add(
                `${s.containerName ?? ''}/${s.name}`,
                s.name,
                s.kind,
                new vscode.Range(s.location.range.start, s.location.range.start),
            );
    }
    return out;
}

interface Style {
    margin: string;
    textDecoration: string;
    blameMargin: string;
    blameAloneMargin: string;
    blameTextDecoration?: string;
}

/** Sizes, font and gaps, applied per decoration so settings changes never re-create the decoration types. */
function readStyle(): Style {
    const hints = vscode.workspace.getConfiguration('jetcode.ide.usages');
    const blame = vscode.workspace.getConfiguration('jetcode.ide.blame');
    const editor = vscode.workspace.getConfiguration('editor');
    const editorSize = editor.get<number>('fontSize', 13);
    const lensSize = editor.get<number>('codeLensFontSize', 0);
    // Same defaults as CodeLens: 90% of the editor font (rounded down) in the interface font.
    const size =
        hints.get<number>('fontSize', 0) || (lensSize >= 5 ? lensSize : Math.floor(editorSize * 0.9));
    const family =
        hints.get<string>('fontFamily', '') ||
        editor.get<string>('codeLensFontFamily', '') ||
        'var(--vscode-font-family, -apple-system, BlinkMacSystemFont, "Segoe WPC", "Segoe UI", system-ui, "Ubuntu", "Droid Sans", sans-serif)';
    const gap = hints.get<number>('gap', 6);
    const bSize = blame.get<number>('fontSize', 0);
    const bFamily = blame.get<string>('fontFamily', '');
    const bGap = blame.get<number>('gap', 40);
    // font-size/family are not decoration options; VS Code copies textDecoration into the CSS rule.
    return {
        margin: `0 0 0 ${gap}px`,
        // Pointer over the count, since cmd/ctrl+click on it opens the references.
        textDecoration: `none; font-size: ${size}px; font-family: ${family};${hints.get<boolean>('cmdClick', true) && hints.get<boolean>('pointer', true) ? ' cursor: pointer;' : ''}`,
        blameMargin: `0 0 0 ${bGap}px`,
        blameAloneMargin: `0 0 0 ${Math.max(gap, bGap)}px`,
        // Match native Git blame unless the user explicitly overrides typography.
        blameTextDecoration: bSize || bFamily
            ? `none; font-size: ${bSize ? bSize + 'px' : 'inherit'}; font-family: ${bFamily || 'inherit'};`
            : undefined,
    };
}

export class UsageDecorations implements vscode.Disposable {
    private type: vscode.TextEditorDecorationType;
    private blameType: vscode.TextEditorDecorationType;
    private style: Style;
    private revisions = new WeakMap<vscode.TextEditor, number>();
    private stopped = false;
    private timers = new Map<vscode.TextEditor, ReturnType<typeof setTimeout>>();
    /** Counted symbols per line of each document, as last drawn (used by cmd+click). */
    readonly drawn = new Map<string, Map<number, CountedSym[]>>();
    private subs: vscode.Disposable[] = [];

    constructor(
        private readonly counts: UsageCounts,
        private readonly blame?: LineBlame,
    ) {
        this.type = vscode.window.createTextEditorDecorationType({
            after: { color: new vscode.ThemeColor('editorCodeLens.foreground') },
            rangeBehavior: vscode.DecorationRangeBehavior.ClosedClosed,
        });
        this.blameType = vscode.window.createTextEditorDecorationType({
            after: { color: new vscode.ThemeColor('git.blame.editorDecorationForeground') },
            rangeBehavior: vscode.DecorationRangeBehavior.ClosedClosed,
        });
        this.style = readStyle();
        this.subs.push(
            counts.onDidChange(() => this.renderAll(0)),
            ...(blame
                ? [
                      blame.onDidChange(() => {
                          const ed = vscode.window.activeTextEditor;
                          if (ed) this.schedule(ed, 0);
                      }),
                  ]
                : []),
            // The blame follows the cursor line, so the previous line's blame must go.
            vscode.window.onDidChangeTextEditorSelection((e) => {
                if (blame && !vscode.workspace.getConfiguration('git.blame').get('editorDecoration.enabled'))
                    this.schedule(e.textEditor, 0);
            }),
            vscode.window.onDidChangeVisibleTextEditors((editors) => {
                for (const ed of this.timers.keys())
                    if (!editors.includes(ed)) {
                        clearTimeout(this.timers.get(ed));
                        this.timers.delete(ed);
                    }
                this.renderAll(0);
            }),
            vscode.workspace.onDidCloseTextDocument((doc) => this.drawn.delete(doc.uri.toString())),
            vscode.window.onDidChangeTextEditorVisibleRanges(({ textEditor }) => {
                this.counts.scroll(textEditor.document);
                this.schedule(textEditor, 80);
            }),
            vscode.workspace.onDidChangeTextDocument((e) => {
                if (!e.contentChanges.length) return;
                this.counts.cancel(e.document);
                this.drawn.delete(e.document.uri.toString());
                for (const ed of vscode.window.visibleTextEditors)
                    if (ed.document === e.document) this.schedule(ed, 300);
            }),
            vscode.workspace.onDidChangeConfiguration((e) => {
                if (
                    e.affectsConfiguration('jetcode.ide.usages') ||
                    e.affectsConfiguration('git.blame') ||
                    e.affectsConfiguration('jetcode.ide.blame') ||
                    e.affectsConfiguration('editor.fontSize') ||
                    e.affectsConfiguration('editor.codeLensFontSize') ||
                    e.affectsConfiguration('editor.codeLensFontFamily')
                ) {
                    this.style = readStyle();
                    this.renderAll(0);
                }
            }),
        );
        this.renderAll(0);
    }

    private renderAll(delay: number): void {
        for (const ed of vscode.window.visibleTextEditors) this.schedule(ed, delay);
    }

    private schedule(ed: vscode.TextEditor, delay: number): void {
        if (this.stopped) return;
        this.revisions.set(ed, (this.revisions.get(ed) ?? 0) + 1);
        delay = Math.max(delay, this.counts.wait(ed.document));
        const t = this.timers.get(ed);
        if (t) clearTimeout(t);
        this.timers.set(
            ed,
            setTimeout(() => {
                this.timers.delete(ed);
                void this.render(ed);
            }, delay),
        );
    }

    private async render(ed: vscode.TextEditor): Promise<void> {
        if (ed.document.uri.scheme !== 'file' && ed.document.uri.scheme !== 'untitled') return;
        const vr = ed.visibleRanges;
        if (!vr.length) return;
        const rev = this.revisions.get(ed);
        const version = ed.document.version;
        const labels = await this.counts.labels(ed.document, vr);
        if (this.stopped || rev !== this.revisions.get(ed)) return;
        if (ed.document.version !== version || !vscode.window.visibleTextEditors.includes(ed)) return;
        this.drawn.set(ed.document.uri.toString(), new Map(labels.map((l) => [l.line, l.syms])));
        const end = (line: number) => ed.document.lineAt(line).range.end;
        const at = (line: number) => new vscode.Range(end(line), end(line));
        ed.setDecorations(
            this.type,
            labels.map((l) => ({
                range: at(l.line),
                renderOptions: {
                    after: {
                        contentText: l.text,
                        margin: this.style.margin,
                        textDecoration: this.style.textDecoration,
                    },
                },
            })),
        );
        // The cursor line's blame: right after the count when the line has one, else after the code.
        const b = this.blame?.current(ed);
        ed.setDecorations(
            this.blameType,
            b
                ? [
                      {
                          range: at(b.line),
                          renderOptions: {
                              after: {
                                  contentText: b.text,
                                  margin: labels.some((l) => l.line === b.line)
                                      ? this.style.blameMargin
                                      : this.style.blameAloneMargin,
                                  textDecoration: this.style.blameTextDecoration,
                              },
                          },
                      },
                  ]
                : [],
        );
    }

    dispose(): void {
        this.stopped = true;
        for (const t of this.timers.values()) clearTimeout(t);
        this.subs.forEach((s) => s.dispose());
        this.type.dispose();
        this.blameType.dispose();
    }
}
