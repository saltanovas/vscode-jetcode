const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const pack = require('../extensions/jetcode/package.json');
const root = path.join(__dirname, '../extensions');

test('pack contains each local component exactly once', () => {
    const members = fs
        .readdirSync(root)
        .map((dir) => require(path.join(root, dir, 'package.json')))
        .filter((pkg) => pkg !== pack)
        .map((pkg) => pkg.publisher + '.' + pkg.name);
    assert.equal(pack.publisher + '.' + pack.name, 'jetcode.pack');
    assert.deepEqual(members.sort(), ['jetcode.icons', 'jetcode.ide', 'jetcode.themes', 'jetcode.workbench']);
    assert.deepEqual([...pack.extensionPack].sort(), members.sort());
});

test('theme and icon assets resolve and Workbench targets the installed theme', () => {
    const { themes, grammars } = require('../extensions/themes/package.json').contributes;
    const { productIconThemes } = require('../extensions/icons/package.json').contributes;
    const theme = require('../extensions/workbench/theme.json');
    assert.equal(productIconThemes[0].id, 'jetcode.icons');
    assert.ok(themes.some((item) => item.label === theme.label));
    for (const item of [...themes, ...grammars]) fs.accessSync(path.join(root, 'themes', item.path));
    for (const item of productIconThemes) {
        const file = path.join(root, 'icons', item.path);
        for (const font of require(file).fonts) {
            for (const src of font.src) fs.accessSync(path.join(path.dirname(file), src.path));
        }
    }
});

test('file icons resolve and shell scripts share the sh icon', () => {
    const [theme] = require('../extensions/icons/package.json').contributes.iconThemes;
    assert.equal(theme.id, 'jetcode.files');
    const file = path.join(root, 'icons', theme.path);
    const icons = require(file);
    assert.ok(icons.fileExtensions.sh);
    assert.equal(icons.languageIds.shellscript, icons.fileExtensions.sh);
    assert.notEqual(icons.file, icons.fileExtensions.sh);
    for (const { iconPath } of Object.values(icons.iconDefinitions))
        fs.accessSync(path.join(path.dirname(file), iconPath));
});
