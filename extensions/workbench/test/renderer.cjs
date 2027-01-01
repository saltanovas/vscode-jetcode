// Runs the generated custom.js against a small copy of the VS Code markup it depends on.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');
const theme = require('../theme.json');
const { known } = require('../renderer/tab-decorations.cjs');
const bundle = fs.readFileSync(path.join(__dirname, '../renderer/custom.js'), 'utf8');

const item = (id, label, extra = '') =>
    `<div class="statusbar-item ${extra}" id="${id}"><a class="statusbar-item-label">${label}</a></div>`;
const title = (name, label) => item('jetcode.workbench.title.' + name, label);
const branch = item('status.scm.0', '<span class="codicon codicon-git-branch"></span> main', 'has-command');
const launch = title('run', 'Run Demo') + title('debug', '<span class="codicon"></span>') + title('choose', 'x');

function open(t, { items = title('project', 'demo') + branch + launch, extra = '', themed = true } = {}) {
    const dom = new JSDOM(
        `<body><div class="monaco-workbench ${themed ? theme.class : ''}">
            <div><div class="part titlebar">
                <div class="titlebar-left"></div><div class="titlebar-center"></div><div class="titlebar-right"></div>
            </div></div>
            ${extra}
            <div><div class="part statusbar">${items}</div></div>
        </div></body>`,
        { runScripts: 'outside-only', pretendToBeVisual: true },
    );
    const { window } = dom;
    const warnings = [];
    window.console.warn = (message) => warnings.push(message);
    window.console.error = (...args) => assert.fail(args.join(' '));
    t.after(() => window.close());
    window.eval(bundle);
    const $ = (selector) => window.document.querySelector(selector);
    const settle = () => new Promise((resolve) => setTimeout(resolve, 60));
    return { window, warnings, $, settle, root: $('.monaco-workbench') };
}

test('title bar mirrors status items and forwards clicks to them', async (t) => {
    const { $, settle, window } = open(t);
    assert.equal($('.dc-project .dc-label').textContent, 'demo');
    assert.equal($('.dc-branch .dc-label').textContent, 'main');
    assert.equal($('.dc-options .dc-label').textContent, 'Demo');
    assert.ok($('.dc-options .dc-label + .codicon-chevron-down'));
    assert.equal($('.dc-debug').title, 'Debug Demo');
    assert.equal($('.dc-launch').hidden, false);
    assert.equal($('.dc-menu-choose').hidden, false);
    assert.equal($('.dc-menu-configure').hidden, true);
    assert.ok($('[id="status.scm.0"]').hasAttribute('data-dc-mirrored'));

    let clicks = 0;
    $('[id="jetcode.workbench.title.run"] a').addEventListener('click', () => clicks++);
    $('.dc-run').dispatchEvent(new window.MouseEvent('click'));
    assert.equal(clicks, 1);

    $('[id="status.scm.0"] a').lastChild.textContent = ' feature';
    await settle();
    assert.equal($('.dc-branch .dc-label').textContent, 'feature');
});

test('the branch stays in the title bar while Git is busy', async (t) => {
    const { $, settle } = open(t);
    await settle();
    // VS Code replaces the item. A running operation has no command, and a checkout shows a spinner.
    for (const icon of ['git-branch', 'git-branch-staged-changes', 'lock', 'tag', 'loading']) {
        $('[id="status.scm.0"]').outerHTML = item('status.scm.0', `<span class="codicon codicon-${icon}"></span> main`);
        await settle();
        assert.equal($('.dc-branch').hidden, false, icon);
        assert.equal($('.dc-branch .dc-label').textContent, 'main', icon);
        assert.ok($('[id="status.scm.0"]').hasAttribute('data-dc-mirrored'), icon);
    }
});

test('without project controls the native branch item stays', async (t) => {
    const { $, settle } = open(t, { items: branch });
    await settle();
    assert.equal($('.dc-title'), null);
    assert.equal($('[data-dc-mirrored]'), null);
});

test('title controls appear when Workbench activates after startup', async (t) => {
    const { $, settle } = open(t, { items: branch });
    await settle();
    assert.equal($('.dc-title'), null);

    $('.part.statusbar').insertAdjacentHTML('beforeend', title('project', 'demo') + launch);
    await settle();
    assert.equal($('.dc-project .dc-label').textContent, 'demo');
    assert.equal($('.dc-branch .dc-label').textContent, 'main');
    assert.equal($('.dc-launch').hidden, false);
    assert.equal($('.dc-options .dc-label').textContent, 'Demo');
    assert.ok($('.dc-options .dc-label + .codicon-chevron-down'));
});

test('switching themes removes and restores the controls without duplicates', async (t) => {
    const { $, settle, root, window } = open(t);
    await settle();
    root.classList.remove(theme.class);
    await settle();
    assert.equal($('.dc-title'), null);
    assert.equal($('[data-dc-mirrored]'), null);
    root.classList.add(theme.class);
    await settle();
    assert.equal(window.document.querySelectorAll('.dc-title').length, 2);
});

test('loading the bundle twice leaves one set of controls', async (t) => {
    const { settle, window } = open(t);
    await settle();
    window.eval(bundle);
    await settle();
    assert.equal(window.document.querySelectorAll('.dc-title').length, 2);
});

test('status bar compacts known labels and leaves others alone', async (t) => {
    const { $, settle } = open(t, {
        items:
            item('status.editor.selection', 'Ln 12, Col 3') +
            item('status.editor.indentation', 'Leerzeichen: 4') +
            item('status.editor.eol', 'LF') +
            item('status.editor.encoding', 'UTF-16 LE'),
    });
    const label = (id) => $(`[id="status.editor.${id}"] a`);
    assert.equal(label('selection').dataset.dcCompact, '12:3');
    assert.equal(label('indentation').dataset.dcCompact, undefined);
    assert.ok(label('eol').parentElement.hasAttribute('data-dc-quiet'));
    assert.ok(!label('encoding').parentElement.hasAttribute('data-dc-quiet'));
    label('eol').textContent = 'CRLF';
    await settle();
    assert.ok(!label('eol').parentElement.hasAttribute('data-dc-quiet'));
});

test('palette footer follows the selected row', async (t) => {
    const { $, settle } = open(t, {
        extra: `<div class="quick-input-widget"><div class="quick-input-header">
            <div class="quick-input-box"><input aria-activedescendant="row"></div></div>
            <div class="quick-input-list"><div class="monaco-list">
            <div id="row" aria-posinset="2" aria-setsize="9"></div></div></div></div>`,
    });
    $('input').focus();
    assert.equal($('.dc-palette-footer').dataset.position, '2 of 9');
    $('#row').setAttribute('aria-posinset', '3');
    await settle();
    assert.equal($('.dc-palette-footer').dataset.position, '3 of 9');
    $('.quick-input-widget').style.display = 'none';
    await settle();
    assert.equal($('.dc-palette-footer'), null);
});

const tab = (decoration) => `<div class="part editor"><div class="tabs-container"><div class="tab">
    <div class="tab-label ${decoration}"><a class="label-name">A.java</a></div><div class="tab-actions"></div>
    </div></div></div>`;

test('selected tree icons keep their colour only in the theme', (t) => {
    const { $, root, window } = open(t, {
        extra: `<style>.customview-tree .monaco-list .monaco-list-row.selected .custom-view-tree-node-item>.custom-view-tree-node-item-resourceLabel>.custom-view-tree-node-item-icon.codicon{color:currentColor!important}</style>
            <div class="customview-tree"><div class="monaco-list" tabindex="0">
            <style>.monaco-list:focus .monaco-list-row.selected .codicon { color: var(--vscode-list-activeSelectionIconForeground); }</style>
            <div class="monaco-list-row selected">
            <div class="custom-view-tree-node-item"><div class="custom-view-tree-node-item-resourceLabel">
            <div class="custom-view-tree-node-item-icon codicon"></div></div></div></div></div></div>`,
    });
    window.eval(bundle);
    const list = $('.monaco-list');
    const icon = $('.custom-view-tree-node-item-icon');
    const isRecoloured = () =>
        [...window.document.styleSheets].map((sheet) => icon.matches(sheet.cssRules[0].selectorText));
    list.focus();
    assert.deepEqual(isRecoloured(), [false, false]);
    root.classList.remove(theme.class);
    assert.deepEqual(isRecoloured(), [true, true]);

    // VS Code rewrites the list's stylesheet on theme changes.
    root.classList.add(theme.class);
    const style = list.querySelector('style');
    style.textContent = String(style.textContent);
    list.blur();
    list.focus();
    assert.deepEqual(isRecoloured(), [false, false]);
});

test('compatibility check is silent on known markup', (t) => {
    const { window, warnings } = open(t, { extra: tab(known[0]) });
    window.dispatchEvent(new window.Event('blur'));
    assert.deepEqual(warnings, []);
});

test('compatibility check reports each missing part once', (t) => {
    const { $, window, warnings } = open(t, { extra: tab('monaco-decoration-itemColor-new') });
    $('.titlebar-right').remove();
    window.dispatchEvent(new window.Event('blur'));
    window.dispatchEvent(new window.Event('blur'));
    assert.equal(warnings.length, 2);
    assert.match(warnings[0], /\.part\.titlebar has no \.titlebar-right/);
    assert.match(warnings[1], /unknown tab decoration monaco-decoration-itemColor-new/);
});

test('compatibility check ignores other themes', (t) => {
    const { $, window, warnings } = open(t, { themed: false });
    $('.titlebar-right').remove();
    window.dispatchEvent(new window.Event('blur'));
    assert.deepEqual(warnings, []);
});

test('gutter click runs the one matching CodeLens and respects breakpoints', (t) => {
    const { $, window } = open(t, {
        extra: `<div class="monaco-editor"><div class="glyph-margin-widgets"><div class="cgmr"></div></div>
            <div class="codelens-decoration"><a title="Run Java Program">Run</a></div></div>`,
    });
    const { document } = window;
    const glyph = $('.cgmr');
    const link = $('.codelens-decoration a');
    glyph.style.backgroundImage = 'url("vscode-file://x/jetcode.ide-0.0.1/icons/main.svg")';
    glyph.getBoundingClientRect = () => ({ top: 40 });
    link.getBoundingClientRect = () => ({ x: 10, y: 22, width: 20, height: 18, bottom: 40 });
    document.elementsFromPoint = () => [glyph];
    document.elementFromPoint = () => link;
    // Tests cannot create trusted events, so call the listener with a stand-in.
    let press;
    const add = document.addEventListener;
    document.addEventListener = (type, fn) => type === 'mousedown' && (press = fn);
    window.eval(bundle);
    document.addEventListener = add;
    let runs = 0;
    link.addEventListener('mousedown', () => runs++);
    const event = {
        isTrusted: true,
        target: glyph,
        button: 0,
        detail: 1,
        preventDefault() {},
        stopImmediatePropagation() {},
    };
    press(event);
    assert.equal(runs, 1);
    press({ ...event, shiftKey: true });
    press({ ...event, isTrusted: false });
    glyph.classList.add('codicon-debug-breakpoint');
    press(event);
    assert.equal(runs, 1);
});

test('empty file search lists prefixes and restores actions while typing', (t) => {
    const { $, window } = open(t, {
        extra: '<div class="quick-input-widget"><div class="quick-input-box"><input placeholder="Search files by name" aria-activedescendant="file"></div><div id="file" aria-posinset="1" aria-setsize="2"></div></div>',
    });
    const input = $('input');
    input.focus();
    const keys = () => [...$('.dc-palette-footer').querySelectorAll('kbd')].map((k) => k.textContent);
    assert.deepEqual(keys(), ['>', '@', '#', ':']);
    input.value = 'foo';
    input.dispatchEvent(new window.Event('input', { bubbles: true }));
    assert.deepEqual(keys(), ['↵', 'esc']);
    input.value = '';
    input.dispatchEvent(new window.Event('input', { bubbles: true }));
    assert.equal(keys().length, 4);
});

test('session controls mirror native commands and restore the launcher after exit', async (t) => {
    const { $, settle } = open(t);
    const footer = $('.part.statusbar');
    footer.insertAdjacentHTML(
        'beforeend',
        title('session', 'Server') + title('stop', 'Stop') + title('restart', 'Restart'),
    );
    await settle();
    assert.equal($('.dc-session .dc-label').textContent, 'Server');
    assert.equal($('.dc-run').hidden, false);
    assert.equal($('.dc-debug').hidden, false);
    for (const id of ['session', 'restart', 'stop']) {
        const source = $('[id="jetcode.workbench.title.' + id + '"]');
        let clicked = false;
        source.querySelector('a').onclick = () => (clicked = true);
        $('.dc-' + id).click();
        assert.ok(clicked);
        source.remove();
    }
    await settle();
    assert.equal($('.dc-session').hidden, true);
    assert.equal($('.dc-run').hidden, false);
});

test('completed Java tests expose rerun and debug after the session disappears', async (t) => {
    const { $, settle } = open(t, { items: title('project', 'demo') + launch + title('session', 'Test') });
    $('[id="jetcode.workbench.title.run"] a').textContent = 'Run FixtureLayoutTest';
    $('[id="jetcode.workbench.title.session"]').remove();
    await settle();
    assert.equal($('.dc-run').hidden, false);
    assert.ok($('.dc-run .codicon-play'));
    assert.equal($('.dc-run').title, 'Run FixtureLayoutTest');
    assert.equal($('.dc-debug').title, 'Debug FixtureLayoutTest');
    assert.equal($('.dc-menu-choose').hidden, false);
});

test('target dropdown and separate Run and Debug buttons act independently', (t) => {
    const { $ } = open(t, {
        items:
            title('project', 'demo') +
            launch +
            title('recent0', '<span class="codicon codicon-beaker"></span>Suite') +
            title('recent1', 'Main'),
    });
    assert.ok($('.dc-launch > .dc-run + .dc-debug'));
    assert.equal($('.dc-menu-debug'), null);
    assert.equal($('.dc-menu-run'), null);
    const calls = [];
    for (const id of ['run', 'debug']) {
        $('[id="jetcode.workbench.title.' + id + '"] a').onclick = () => calls.push(id);
    }
    $('.dc-options').click();
    assert.deepEqual(calls, []);
    $('.dc-run').click();
    $('.dc-debug').click();
    assert.deepEqual(calls, ['run', 'debug']);
    assert.equal($('.dc-menu-recent0').textContent, 'Suite');
    assert.ok($('.dc-menu-recent0 .codicon-beaker'));
    assert.ok($('.dc-menu-recent1 .codicon-play-circle'));
    assert.equal($('.dc-menu-recent2').hidden, true);
    let selected = false;
    $('[id="jetcode.workbench.title.recent0"] a').onclick = () => (selected = true);
    $('.dc-launch-menu').hidePopover = () => {};
    $('.dc-menu-recent0').click();
    assert.ok(selected);
});
