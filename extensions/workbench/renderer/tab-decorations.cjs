// Compatibility with VS Code 1.151. Tab labels expose "problem" for both
// severities. Only the generated decoration class distinguishes errors.
const gitStates = [
    '',
    'modified/M',
    'untracked/U',
    'added/A',
    'renamed/R',
    'deleted/D',
    'stageModified/M',
    'stageDeleted/D',
    'ignored/undefined',
    'conflicting/C',
];
const counts = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '9+'];

function decorationClass(git, severity, count) {
    // The order and initial value must match the workbench decoration service.
    const parts = [];
    if (severity) parts.push(`list.${severity}Foreground/${count}`);
    if (git) {
        const [state, badge] = git.split('/');
        parts.push(`gitDecoration.${state}ResourceForeground/${badge}`);
    }
    let hash = 149417;
    for (const char of parts.join(',')) hash = (31 * hash + char.charCodeAt(0)) | 0;
    return '.monaco-decoration-itemColor-' + hash.toString(36);
}

function variants(git, severity) {
    return counts.map((count) => decorationClass(git, severity, count));
}

module.exports = {
    // Everything VS Code can generate for Git and problem decorations. compat.js reports others.
    known: gitStates
        .flatMap((state) => [
            ...(state ? [decorationClass(state)] : []),
            ...variants(state, 'error'),
            ...variants(state, 'warning'),
        ])
        .map((selector) => selector.slice(1)),
    modified: gitStates
        .filter((state) => state.endsWith('/M'))
        .flatMap((state) => [
            decorationClass(state),
            ...variants(state, 'error'),
            ...variants(state, 'warning'),
        ]),
    errors: gitStates.flatMap((state) => variants(state, 'error')),
};
