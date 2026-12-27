import { references } from '../providers';
import * as vscode from 'vscode';
import { IMPLEMENTABLE, type UsageDecorations } from './hints';
import type { LineBlame } from '../git/blame';

// Only deliver navigation to the editor and caret that requested it.
function navigationGuard(doc: vscode.TextDocument) {
    const editor = vscode.window.activeTextEditor;
    const version = doc.version;
    const selection = editor?.selection;
    return () =>
        !!editor &&
        editor.document === doc &&
        !doc.isClosed &&
        doc.version === version &&
        vscode.window.activeTextEditor === editor &&
        editor.selection.isEqual(selection!);
}

/**
 * Cmd/Ctrl+click on a usage count opens its references.
 *
 * The count is drawn after the end of the line, so VS Code reports the mouse there as the end-of-line
 * position. At that position (and only on lines with a count) we answer "go to definition" with the
 * symbol's references; with several results VS Code opens them in the peek, with one it jumps there.
 */
export class CountNavigation implements vscode.DefinitionProvider {
    constructor(private readonly decorations: UsageDecorations) {}

    async provideDefinition(
        doc: vscode.TextDocument,
        pos: vscode.Position,
        token: vscode.CancellationToken,
    ): Promise<vscode.Location[] | undefined> {
        if (!vscode.workspace.getConfiguration('jetcode.ide.usages').get<boolean>('cmdClick', true))
            return undefined;
        if (pos.character < doc.lineAt(pos.line).text.length) return undefined; // only past the code
        const syms = this.decorations.drawn.get(doc.uri.toString())?.get(pos.line);
        if (!syms?.length) return undefined;
        const current = navigationGuard(doc);
        if (!current()) return undefined;
        const results: vscode.Location[] = [];
        for (const sym of syms) {
            const refs = await references(doc.uri, sym.pos);
            if (token.isCancellationRequested || !current()) return undefined;
            for (const r of refs ?? []) {
                if (r.uri.toString() === doc.uri.toString() && r.range.intersection(sym.nameRange)) continue; // the declaration itself
                results.push(r);
            }
        }
        return results.length ? results : undefined;
    }
}

/** Opens locations like the references peek; one result jumps there, none shows a message. */
function peek(
    uri: vscode.Uri,
    pos: vscode.Position,
    locations: vscode.Location[],
    none: string,
): Thenable<unknown> {
    return vscode.commands.executeCommand('editor.action.goToLocations', uri, pos, locations, 'peek', none);
}

export async function showReferences(
    uriString: string,
    line: number,
    character: number,
    version?: number,
): Promise<void> {
    const doc = vscode.window.activeTextEditor?.document;
    if (!doc || doc.uri.toString() !== uriString || (version !== undefined && version !== doc.version))
        return;
    const current = navigationGuard(doc);
    const uri = vscode.Uri.parse(uriString),
        pos = new vscode.Position(line, character);
    const name = doc.getWordRangeAtPosition(pos) ?? new vscode.Range(pos, pos);
    const refs = (await references(uri, pos)) ?? [];
    const usages = refs.filter((r) => !(r.uri.toString() === uri.toString() && r.range.intersection(name)));
    if (current()) await peek(uri, pos, usages, 'No references');
}

export async function showImplementations(
    uriString: string,
    line: number,
    character: number,
    version?: number,
): Promise<void> {
    const doc = vscode.window.activeTextEditor?.document;
    if (!doc || doc.uri.toString() !== uriString || (version !== undefined && version !== doc.version))
        return;
    const current = navigationGuard(doc);
    const uri = vscode.Uri.parse(uriString),
        pos = new vscode.Position(line, character);
    const found =
        (await vscode.commands.executeCommand<(vscode.Location | vscode.LocationLink)[]>(
            'vscode.executeImplementationProvider',
            uri,
            pos,
        )) ?? [];
    const locations = found.map((l) =>
        'targetUri' in l ? new vscode.Location(l.targetUri, l.targetSelectionRange ?? l.targetRange) : l,
    );
    if (current()) await peek(uri, pos, locations, 'No implementations');
}

/**
 * Hovering a usage count shows a small menu: references and (for classes, interfaces and methods)
 * implementations, each opening its own peek. VS Code reports the mouse over the count as the end of the line.
 */
export class CountHover implements vscode.HoverProvider {
    constructor(
        private readonly decorations: UsageDecorations,
        private readonly blame?: LineBlame,
    ) {}

    /**
     * One hover for the end of the line. The count and the blame both sit there, and VS Code reports the
     * mouse over either as the same end-of-line position, so they share one popup in a fixed order:
     * usages links first, commit details below.
     */
    async provideHover(doc: vscode.TextDocument, pos: vscode.Position): Promise<vscode.Hover | undefined> {
        const lineText = doc.lineAt(pos.line).text;
        if (pos.character < lineText.length) return undefined;
        const [usages, commit] = await Promise.all([
            this.usagesContent(doc, pos.line),
            this.blame?.hoverContent(doc, pos),
        ]);
        const parts = [usages, commit].filter((m): m is vscode.MarkdownString => !!m);
        if (!parts.length) return undefined;
        return new vscode.Hover(
            parts,
            new vscode.Range(pos.line, lineText.length, pos.line, lineText.length),
        );
    }

    private async usagesContent(
        doc: vscode.TextDocument,
        line: number,
    ): Promise<vscode.MarkdownString | undefined> {
        if (!vscode.workspace.getConfiguration('jetcode.ide.usages').get<boolean>('hover', true))
            return undefined;
        const syms = this.decorations.drawn.get(doc.uri.toString())?.get(line);
        if (!syms?.length) return undefined;
        const md = new vscode.MarkdownString('', true);
        md.isTrusted = {
            enabledCommands: ['jetcode.ide.usages.showReferences', 'jetcode.ide.usages.showImplementations'],
        };
        const many = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;
        syms.forEach((sym, i) => {
            const arg = encodeURIComponent(
                JSON.stringify([doc.uri.toString(), sym.pos.line, sym.pos.character, doc.version]),
            );
            if (i) md.appendMarkdown('\n\n');
            if (syms.length > 1) {
                md.appendText(sym.name);
                md.appendMarkdown(':&nbsp;&nbsp;');
            }
            md.appendMarkdown(
                `[$(references) ${many(sym.n, 'reference')}](command:jetcode.ide.usages.showReferences?${arg} "Show references (or cmd+click the count)")`,
            );
            if (IMPLEMENTABLE.has(sym.kind)) {
                const n = sym.impl;
                const label = n === undefined ? 'Implementations' : many(n, 'implementation');
                md.appendMarkdown(
                    `&nbsp;&nbsp;·&nbsp;&nbsp;[$(symbol-interface) ${label}](command:jetcode.ide.usages.showImplementations?${arg} "Show implementations")`,
                );
            }
        });
        return md;
    }
}
