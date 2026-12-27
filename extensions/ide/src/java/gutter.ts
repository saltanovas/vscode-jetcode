import * as vscode from 'vscode';
import { symbolsFor } from '../providers';
import type { LaunchUpdate } from './launch';

const { window, workspace, languages, commands, debug, extensions } = vscode;

type Kind = 'main' | 'super' | 'implement';
type Mark = [kind: Kind, pos: vscode.Position];
interface DocState {
    version: number;
    results: Mark[];
    retry?: boolean;
    timer?: ReturnType<typeof setTimeout>;
}
interface Row {
    kind: Kind;
    pos: vscode.Position;
}
/** Sent by CodeLens, hover links and the status item. The line number menu omits the version. */
interface ActionArgument {
    uri: string | vscode.Uri;
    lineNumber: number;
    version?: number;
}
interface JavaMain {
    range?: { start?: { line: number; character: number } };
}

const prefix = 'jetcode.ide.gutter.';
const actions: Record<string, [kind: Kind, title: string, command: string]> = {
    run: ['main', 'Run', 'java.debug.runJavaFile'],
    debug: ['main', 'Debug', 'java.debug.debugJavaFile'],
    super: ['super', 'Go to super', 'java.action.navigateToSuperImplementation'],
    implement: ['implement', 'Peek implementations', 'editor.action.peekImplementation'],
};

export function activateGutter(context: vscode.ExtensionContext, updateLaunch?: LaunchUpdate): void {
    const status = window.createStatusBarItem('jetcode.ide.lineActions', vscode.StatusBarAlignment.Right, 90);
    status.name = 'JetCode IDE · Line actions';
    context.subscriptions.push(status);

    const subscriptions = context.subscriptions;
    const cache = new Map<vscode.TextDocument, DocState>();
    const rows = new Map<vscode.TextDocument, Map<number, Row>>();
    let disposed = false;
    const enabled = () => workspace.getConfiguration('jetcode.ide.gutter').get('enabled', true);

    const runIcon = window.createTextEditorDecorationType({
        gutterIconPath: vscode.Uri.joinPath(context.extensionUri, 'icons', 'main.svg'),
        gutterIconSize: '16px',
        rangeBehavior: vscode.DecorationRangeBehavior.ClosedClosed,
    });
    subscriptions.push(runIcon);

    // A decoration has no mouse callback. CodeLens delegates clicks to VS Code.
    const changed = new vscode.EventEmitter<void>();
    const lensesEnabled = (doc: vscode.TextDocument) => workspace.getConfiguration('editor', doc).get('codeLens', true);
    const nativeRun = (doc: vscode.TextDocument) =>
        lensesEnabled(doc) &&
        workspace.getConfiguration('java.debug.settings').get('enableRunDebugCodeLens', true);
    subscriptions.push(
        changed,
        languages.registerCodeLensProvider(
            { scheme: 'file', language: 'java' },
            {
                onDidChangeCodeLenses: changed.event,
                provideCodeLenses(doc) {
                    const state = cache.get(doc);
                    if (!enabled() || !lensesEnabled(doc) || state?.version !== doc.version) return [];
                    const lenses: vscode.CodeLens[] = [];
                    for (const [kind, pos] of state.results) {
                        if (kind === 'main' && nativeRun(doc)) continue;
                        const arg = {
                            uri: doc.uri.toString(),
                            lineNumber: pos.line + 1,
                            version: doc.version,
                        };
                        for (const [id, [type, title]] of Object.entries(actions)) {
                            if (type !== kind) continue;
                            lenses.push(
                                new vscode.CodeLens(new vscode.Range(pos, pos), {
                                    command: prefix + id,
                                    title: kind === 'super' ? 'Go to super declaration' : title,
                                    arguments: [arg],
                                }),
                            );
                        }
                    }
                    return lenses;
                },
            },
        ),
    );

    // Only inspect declarations in visible Java source. Never search for references here.
    async function discover(doc: vscode.TextDocument, state: DocState, attempt: number): Promise<void> {
        if (disposed || cache.get(doc) !== state) return;
        const source = doc.getText();
        const results: Mark[] = [];
        const current = () => !disposed && cache.get(doc) === state && doc.version === state.version;
        if (/\bmain\s*\(/.test(source) && extensions.getExtension('redhat.java') &&
            extensions.getExtension('vscjava.vscode-java-debug')) {
            try {
                const mains = await commands.executeCommand<JavaMain[]>(
                    'java.execute.workspaceCommand',
                    'vscode.java.resolveMainMethod',
                    doc.uri.toString(),
                );
                if (!current()) return;
                if (!mains?.length && attempt < 1) state.retry = true;
                for (const main of mains || []) {
                    const start = main.range?.start;
                    if (start) results.push(['main', new vscode.Position(start.line, start.character)]);
                }
            } catch {
                state.retry = true;
            } // Java may still be importing.
        }
        if (/@Override\b|\b(?:interface|abstract)\b/.test(source)) {
            const symbols = await symbolsFor(doc);
            if (!current()) return;
            function visit(
                symbol: vscode.DocumentSymbol | vscode.SymbolInformation,
                parent?: vscode.SymbolKind,
            ) {
                if (!('selectionRange' in symbol)) return;
                const { kind, selectionRange, range } = symbol;
                if (!selectionRange || !range) return;
                const start = selectionRange.start;
                const head = doc.getText(new vscode.Range(range.start, start));
                const method = kind === vscode.SymbolKind.Method;
                if (method && /@Override\b/.test(head)) results.push(['super', start]);
                else if (
                    kind === vscode.SymbolKind.Interface ||
                    ((method || kind === vscode.SymbolKind.Class) && /\babstract\b/.test(head)) ||
                    (method &&
                        parent === vscode.SymbolKind.Interface &&
                        !/\b(default|static|private)\b/.test(head))
                ) {
                    results.push(['implement', start]);
                }
                for (const child of symbol.children || []) visit(child, kind);
            }
            if (!symbols?.length) state.retry = true;
            for (const symbol of symbols || []) visit(symbol);
        }
        if (!current()) return;
        state.results = [...new Map(results.map((entry) => [entry[1].line, entry] as const)).values()];
        changed.fire();
        render(doc);
    }

    // Keep unaffected CodeLens rows in place until the new outline arrives.
    // Positions refer to the document before this batch of edits.
    function moveRows(previous: Mark[], edits: readonly vscode.TextDocumentContentChangeEvent[]): Mark[] {
        return previous.flatMap(([kind, pos]): Mark[] => {
            let line = pos.line;
            for (const { range, text } of edits) {
                if (range.start.line > pos.line) continue;
                if (range.end.line >= pos.line) return [];
                line += text.split(/\r\n|\r|\n/).length - 1 - (range.end.line - range.start.line);
            }
            return [[kind, line === pos.line ? pos : new vscode.Position(line, pos.character)]];
        });
    }

    function schedule(
        doc: vscode.TextDocument,
        attempt = 0,
        edits: readonly vscode.TextDocumentContentChangeEvent[] = [],
    ): void {
        const old = cache.get(doc);
        clearTimeout(old?.timer);
        const state: DocState = { version: doc.version, results: moveRows(old?.results ?? [], edits) };
        cache.set(doc, state);
        state.timer = setTimeout(async () => {
            try {
                await discover(doc, state, attempt);
            } catch {
                state.retry = true;
            }
            if (state.retry && cache.get(doc) === state && attempt < 2) schedule(doc, attempt + 1);
        }, [550, 2500, 8000][attempt]);
    }

    // VS Code owns breakpoint clicks. A real button follows the caret instead.
    function showAction() {
        const ed = window.activeTextEditor;
        const line = ed?.selection.active.line ?? -1;
        const row = ed && rows.get(ed.document)?.get(line);
        if (!row || !enabled() || !workspace.getConfiguration('jetcode.ide.gutter').get('statusAction', true)) {
            status.hide();
            return;
        }
        const id = Object.keys(actions).find((id) => actions[id][0] === row.kind);
        const arg = { uri: ed.document.uri.toString(), lineNumber: line + 1, version: ed.document.version };
        status.text = {
            main: '$(play) Run / Debug',
            super: '$(arrow-up) Super',
            implement: '$(arrow-down) Implementations',
        }[row.kind];
        status.tooltip = 'Line ' + (line + 1) + ' · ' + status.text.split(') ')[1];
        status.command = {
            command: prefix + (row.kind === 'main' ? 'launch' : id),
            title: status.tooltip,
            arguments: [arg],
        };
        status.show();
    }
    subscriptions.push(
        window.onDidChangeTextEditorSelection(showAction),
        commands.registerCommand(prefix + 'launch', async (arg: ActionArgument) => {
            const choice = await window.showQuickPick(['Run', 'Debug'], { placeHolder: 'Launch Java file' });
            if (choice) return commands.executeCommand(prefix + choice.toLowerCase(), arg);
        }),
    );
    const last = new Map<Kind, string>();
    function publish() {
        if (!disposed) showAction();
        const doc = window.activeTextEditor?.document;
        const active = (doc && rows.get(doc)) || new Map<number, Row>();
        for (const kind of ['main', 'super', 'implement'] as const) {
            const numbers = [...active].filter(([, row]) => row.kind === kind).map(([line]) => line + 1);
            if (kind === 'main' && !disposed)
                updateLaunch?.(doc, numbers.length ? numbers[0] - 1 : undefined);
            const signature = numbers.join(',');
            if (last.get(kind) === signature) continue;
            last.set(kind, signature);
            void commands.executeCommand('setContext', prefix + kind + 'Lines', numbers);
        }
    }

    function render(doc: vscode.TextDocument): void {
        const lines = new Map<number, Row>();
        if (enabled() && ['file', 'untitled'].includes(doc.uri.scheme)) {
            for (const [kind, pos] of cache.get(doc)?.results || []) lines.set(pos.line, { kind, pos });
        }
        rows.set(doc, lines);
        const marks: vscode.DecorationOptions[] = [];
        const blocked = new Set(
            debug.breakpoints
                .map((b) => (b as Partial<vscode.SourceBreakpoint>).location)
                .filter((location) => location?.uri.toString() === doc.uri.toString())
                .map((location) => location!.range.start.line),
        );
        for (const [line, { kind, pos }] of lines) {
            // Navigation uses CodeLens. VS Code owns the single clickable Quick Fix bulb.
            if (kind !== 'main') continue;
            if (line >= doc.lineCount || blocked.has(line)) continue;
            const source = doc.lineAt(line);
            if (/^\s*@(Test|ParameterizedTest|RepeatedTest|TestFactory)\b/.test(source.text)) continue;
            const range = doc.getWordRangeAtPosition(pos) || source.range;
            const hover = new vscode.MarkdownString();
            const links = Object.entries(actions).filter(([, [type]]) => type === kind);
            hover.isTrusted = { enabledCommands: links.map(([id]) => prefix + id) };
            const arg = encodeURIComponent(
                JSON.stringify([{ lineNumber: line + 1, uri: doc.uri.toString(), version: doc.version }]),
            );
            hover.appendMarkdown(
                links
                    .map(([id, [, title]]) => '[' + title + '](command:' + prefix + id + '?' + arg + ')')
                    .join(' · '),
            );
            marks.push({ range, hoverMessage: hover });
        }
        for (const editor of window.visibleTextEditors.filter((e) => e.document === doc)) {
            editor.setDecorations(runIcon, marks);
        }
        if (window.activeTextEditor?.document === doc) publish();
    }

    function sync() {
        const visible = new Set(window.visibleTextEditors
            .map((e) => e.document)
            .filter((doc) => doc.languageId === 'java' && doc.uri.scheme === 'file'));
        for (const doc of rows.keys()) {
            if (!visible.has(doc) || !enabled()) {
                clearTimeout(cache.get(doc)?.timer);
                cache.delete(doc);
                rows.delete(doc);
            }
        }
        for (const doc of visible) {
            if (
                enabled() &&
                workspace.isTrusted &&
                doc.lineCount < 25000 &&
                !cache.has(doc)
            )
                schedule(doc);
            render(doc);
        }
        publish();
    }

    for (const [id, [kind, , command]] of Object.entries(actions)) {
        subscriptions.push(
            commands.registerCommand(prefix + id, async (arg?: ActionArgument) => {
                const editor = window.activeTextEditor;
                const doc = editor?.document;
                if (
                    !doc ||
                    !enabled() ||
                    !arg ||
                    arg.uri?.toString() !== doc.uri.toString() ||
                    (arg.version !== undefined && arg.version !== doc.version)
                )
                    return;
                const row = rows.get(doc)?.get(arg.lineNumber - 1);
                if (row?.kind !== kind) return;
                if (kind === 'main') {
                    if (workspace.isTrusted) return commands.executeCommand(command, doc.uri);
                    return;
                }
                editor.selection = new vscode.Selection(row.pos, row.pos);
                return commands.executeCommand(command);
            }),
        );
    }
    subscriptions.push(
        window.onDidChangeActiveTextEditor(publish),
        window.onDidChangeVisibleTextEditors(sync),
        workspace.onDidGrantWorkspaceTrust(sync),
        workspace.onDidChangeConfiguration((e) => {
            if (
                e.affectsConfiguration('jetcode.ide.gutter') ||
                e.affectsConfiguration('editor.codeLens') ||
                e.affectsConfiguration('java.debug.settings.enableRunDebugCodeLens')
            ) {
                for (const state of cache.values()) clearTimeout(state.timer);
                cache.clear();
                sync();
                changed.fire();
            }
        }),
        workspace.onDidChangeTextDocument(({ document, contentChanges }) => {
            if (contentChanges.length && rows.has(document)) {
                if (cache.has(document)) schedule(document, 0, contentChanges);
                render(document);
            }
        }),
        debug.onDidChangeBreakpoints(sync),
        {
            dispose() {
                disposed = true;
                for (const state of cache.values()) clearTimeout(state.timer);
                cache.clear();
                rows.clear();
                publish();
            },
        },
    );
    sync();
}
