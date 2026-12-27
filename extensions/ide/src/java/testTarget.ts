import { lstat, readFile } from 'node:fs/promises';
import { basename } from 'node:path';
import { commands, workspace } from 'vscode';

// Resolve discovered JUnit classes and methods through VS Code's test tree.
// Keep the full controller path, never a launcher's transient port or classpath.
export async function resolveTestId(args: unknown, project?: string): Promise<string | undefined> {
    if (typeof args === 'string')
        args = args.match(/"[^"]*"|[^\s"]+/g)?.map(arg => arg.replace(/^"|"$/g, ''));
    if (!Array.isArray(args) || args.includes('-uniqueId')) return;
    const index = args.findIndex(arg => ['-test', '-classNames', '-className', '-testNameFile'].includes(arg));
    if (index < 0 || !args[index + 1]) return;
    let selector = args[index + 1];
    if (args[index] === '-testNameFile') {
        // Java Test Runner writes one selector per line for class launches.
        // Never treat a multi-test selection as just its first class.
        if (!/^testNames\d+\.txt$/.test(basename(selector))) return;
        const stat = await lstat(selector);
        if (!stat.isFile() || stat.size > 8192) return;
        selector = (await readFile(selector, 'utf8')).trim();
        if (!selector || /[\r\n]/.test(selector)) return;
    } else if (args[index + 2] && !args[index + 2].startsWith('-')) return;
    const [type, method] = selector.split(':');
    if (!/^[\w.$]+$/.test(type)) return;
    const file = type.split('$')[0].split('.').pop();
    const files = await workspace.findFiles('**/' + file + '.java', undefined, 10);
    const matches = new Set<string>();
    for (const uri of files) {
        const paths = await commands.executeCommand<string[][]>('vscode.testing.getTestsInFile', uri);
        for (const path of paths ?? []) {
            const leaf = path.at(-1);
            if (!leaf || path[0] !== 'java' || !leaf.includes('@')) continue;
            const [owner, test] = leaf.split('@');
            if (project && owner !== project) continue;
            const expected = method ? type + '#' + method.replace(/\(\)$/, '') : type;
            if (test === expected || (method && test.split('(')[0] === expected))
                matches.add(path.join('\0'));
        }
    }
    return matches.size === 1 ? [...matches][0] : undefined;
}
