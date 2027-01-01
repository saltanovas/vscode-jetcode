# JetCode Workbench renderer

Follow the [desktop setup](../../README.md) before editing the renderer.

## Build and reload

From `extensions/workbench`, run `npm run build` and `npm test`. Commit `renderer/custom.css` and `renderer/custom.js` with their sources. For live development, disable `jetcode.workbench.manageRenderer` and point the loader imports at the checkout’s `renderer/custom.css` and `renderer/custom.js`. Run **Reload Custom CSS and JS** and restart VS Code after rebuilding. Re-enable automatic management and restart VS Code to return to the installed bundle.

The build embeds the Latin variable font from `@fontsource-variable/geist` 6.0.1. Keep the [font licence](../fonts/Geist-OFL.txt) with the font. Other scripts fall back to the system UI font.

## Source files

| Source                                                        | Responsibility                                                                           |
| ------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| Theme JSON                                                    | Native workbench colours and syntax highlighting                                         |
| `tokens.css`                                                  | Shared type, spacing, radii, dividers and shadows                                        |
| `workbench.css`, `navigation.css`, `popups.css`, `motion.css` | Shared surfaces, controls and motion preferences                                         |
| `titlebar`, `statusbar`, `palette`, `gutter`                  | Each has a stylesheet and an optional renderer script                                    |
| `preferences.css`                                             | Settings and extension details outside README webviews                                   |
| `notifications.css`                                           | Toast styling and the notification centre                                                |
| `editor.css`, `git.css`, `tabs.css`                           | Editor details, source control and tab indicators                                        |
| `completion.css`, `completion-icons.css`, `dotcmd.css`        | Suggestion layout, icons and optional dotcmd rows                                        |
| `../../theme.json`                                            | The theme label and workbench class, used by the extension, the builder and every script |
| `../scripts/tree-icons.js`                                    | Keeps icon colours in selected extension tree rows                                       |
| `../scripts/compat.js`                                        | Reports VS Code markup that went missing                                                 |
| `../build.cjs`, `../tab-decorations.cjs`                      | Module order, theme scope, embedded assets and VS Code decoration compatibility          |

Prefer native settings and theme colours. Keep CSS selectors local to each component. Avoid layout reads during typing and observers that watch the entire editor.

The builder inlines `url("icons/name.svg")` references. The SVGs are from JetBrains intellij-community, platform/icons/src/expui/nodes and codeInsight, with some combined marks. Copyright 2000–2024 JetBrains s.r.o. and contributors, Apache License 2.0. Preserve attribution when redistributing. Product icon font sources live in `extensions/icons` at the repository root.

## Integration notes

- **Theme** — Keep `theme.json` aligned with the theme manifest. The Java gutter shortcut works across themes.
- **Title bar** — Project and launch controls mirror status items. The branch returns to the status bar in narrow windows. Keep both bars independent at startup.
- **Status bar** — The renderer hides zero problem counts, LF and UTF-8. Use **Change File Encoding** or **Change End of Line Sequence** to change hidden defaults.
- **Quick Access** — English placeholders identify picker modes. CSS scales Monaco’s 22px rows to 26px. The footer reads accessibility metadata. VS Code handles search and selection.
- **Gutter** — Only forward a plain left-click to one visible Java Run link above the glyph. Leave breakpoints, diff editors and ambiguous targets to VS Code.
- **Completions** — Dotcmd marks headings, commands and fixes with U+2062, U+2063 and U+2064. Edit `extras/suggest-widget.css` in the sibling `vscode-dotcmd` checkout, then run `npm run sync:dotcmd` from `extensions/workbench`.
- **Notifications** — Keep native list sizing and positioning for both toasts and the notification centre. Auto heights can collapse the viewport before VS Code mounts its rows.
- **Tree icons** — VS Code recolours icons in a selected extension tree row with a rule in its bundled stylesheet and with rules each list generates. The renderer excludes the theme from the first at startup and from the others when a tree gets focus. Other themes keep the native behaviour.
- **Tabs** — The build recreates VS Code’s generated decoration classes. Check Git and problem indicators after updates.

## Checks after VS Code updates

Reapply the loader and check **Help → Toggle Developer Tools → Console** for `[jetcode.workbench]` warnings.

1. Switch away from Darcula and back. Check for duplicate controls. Disable the loader and verify native commands and diagnostics.
2. Disable JetCode IDE. Check Open Recent and branch switching. Resize the sidebar and narrow the window.
3. Try Cmd+P, Cmd+Shift+P, `@` and `#`. Check long paths, scrolling, empty results and the last result.
4. Open dotfiles and confirm Java stays inactive. In a Java project, switch to Markdown and check the Run menu and native debug controls.
5. Check a Java main method, an override and a breakpoint. Disable Dotcmd and verify normal completions.
6. Check toasts with one line, several lines, buttons and progress. Open the notification centre and scroll it.
7. Check tabs with unsaved edits, Git changes, errors and warnings. Review commit history and diff colours.
8. Click a row with coloured icons in an extension tree view. The icon before the label and the action buttons keep their colours.
