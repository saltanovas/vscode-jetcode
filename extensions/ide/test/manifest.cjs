const test = require('node:test'),
    assert = require('node:assert/strict'),
    fs = require('node:fs'),
    path = require('node:path');
const { contributes } = require('../package.json');
const src = path.join(__dirname, '../src');
const source = fs
    .readdirSync(src, { recursive: true })
    .filter((file) => file.endsWith('.ts'))
    .map((file) => fs.readFileSync(path.join(src, file), 'utf8'))
    .join('\n');

test('commands and settings share one prefix', () => {
    const ids = [
        ...contributes.commands.map(({ command }) => command),
        ...Object.keys(contributes.configuration.properties),
    ];
    for (const id of ids) assert.match(id, /^jetcode\.ide\./);
    assert.doesNotMatch(source + JSON.stringify(contributes), /usagesFinder/i);
});

test('every setting read in the source is declared', () => {
    const declared = Object.keys(contributes.configuration.properties);
    const sections = new Set(source.match(/(?<=getConfiguration\(')jetcode\.ide\.[^']+/g));
    assert.ok(sections.size >= 3);
    for (const section of sections) {
        assert.ok(
            declared.some((id) => id.startsWith(section + '.')),
            section,
        );
    }
});
