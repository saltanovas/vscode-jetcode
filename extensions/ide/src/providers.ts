import * as vscode from 'vscode';

type Outline = (vscode.DocumentSymbol | vscode.SymbolInformation)[];
const outlines = new WeakMap<
    vscode.TextDocument,
    { version: number; request: Promise<Outline>; retryAfter: number }
>();

// Share both the pending request and its result between usages and the gutter.
export function symbolsFor(doc: vscode.TextDocument): Promise<Outline> {
    const hit = outlines.get(doc);
    if (hit && hit.version === doc.version && hit.retryAfter > Date.now()) return hit.request;
    const entry = {
        version: doc.version,
        retryAfter: Infinity,
        request: Promise.resolve(
            vscode.commands.executeCommand<Outline>('vscode.executeDocumentSymbolProvider', doc.uri),
        ).then(
            (items) => items ?? [],
            () => [] as Outline,
        ),
    };
    outlines.set(doc, entry);
    entry.request.then((items) => {
        if (!items.length) entry.retryAfter = Date.now() + 2000;
    });
    return entry.request;
}

export function forgetOutline(doc: vscode.TextDocument) {
    outlines.delete(doc);
}

// No retained arrays of locations: a busy project can produce thousands of matches.
const pending = new Map<string, Promise<vscode.Location[]>>();
export function references(uri: vscode.Uri, pos: vscode.Position): Promise<vscode.Location[]> {
    const version = vscode.workspace.textDocuments.find((d) => d.uri.toString() === uri.toString())?.version;
    const key = JSON.stringify([uri.toString(), version, pos.line, pos.character]);
    let result = pending.get(key);
    if (!result) {
        result = Promise.resolve(
            vscode.commands.executeCommand<vscode.Location[]>('vscode.executeReferenceProvider', uri, pos),
        ).finally(() => pending.delete(key));
        pending.set(key, result);
    }
    return result;
}
