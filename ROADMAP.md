# JetCode roadmap

## JetCode Icons

- [ ] **Recognise extensionless scripts automatically.** A file like `bin/deploy` should show its shell icon in Explorer before you open it, without a manual `files.associations` entry.
  - Use the shebang to identify the interpreter, including forms like `#!/bin/bash` and `#!/usr/bin/env python3`.
  - Respect explicit file associations. Executable permission alone does not identify a script or its language.
  - Avoid scanning the whole workspace. Verify that large folders remain responsive and that binaries and ordinary text files keep their existing icons.
- [ ] Distinguish Java source, resource, test and generated-source folders in Explorer.
- [ ] Audit missing icons for build tools and configuration files using sample projects.
- [ ] Check that Git and problem badges remain legible on selected and hovered rows.
- [ ] Check icon alignment at default and fractional zoom across displays.
- [ ] Add light variants for file and product icons.
- [ ] Generate both README galleries from the shipped icon assets.

## JetCode Workbench

### Window and panels

- [ ] Revisit the dark window frame. Preserve the wider title-bar-coloured divider, rounded panels and distinct active tabs while reducing the boxed-in feeling.
- [ ] Apply shared typography and spacing to Settings and extension details.
- [ ] Align terminal tabs, session indicators and panel actions.
- [ ] Make notifications more compact while keeping actions easy to reach.
- [ ] Investigate consistent spacing for menu icons, labels, separators and shortcuts where VS Code permits styling.
- [ ] Prototype an empty editor view with recent projects and common shortcuts.
- [ ] Consolidate typography, spacing, radii and colours into shared design tokens for future themes.

### Debugging and editor tools

- [ ] Integrate execution controls into the title bar and show running, paused and stopped states.
- [ ] Align variables, watches, call stacks and breakpoints so long values remain easy to scan.
- [ ] Improve documentation hovers with readable JavaDoc, signatures and code examples. Check dismissal when the pointer leaves.
- [ ] Simplify Explorer package paths and source roots while keeping nested folders easy to navigate.
- [ ] Prototype Search Everywhere in the existing palette. Search files, symbols, commands and recent items without opening a new tab.


## JetCode IDE

### Navigation

- [ ] Investigate clickable gutter indicators for overrides, implementations and super methods. Preserve breakpoint clicks and keyboard alternatives.
- [ ] Add a searchable File Structure picker for symbols in the current file.
- [ ] Add a keyboard-first Recent Files switcher.
- [ ] Prototype Recent Locations with code previews and navigation back to the edit.
- [ ] Add a Related Files action to switch between interfaces, implementations and tests.
- [ ] Investigate showing grouped Find Usages results in the current window without opening a tab.

### Run and debug

- [ ] Run individual Java tests and test classes from the gutter.
- [ ] List recent run configurations and make targets and arguments editable from the picker.
- [ ] Add a rerun action that repeats the previous execution after switching files.
- [ ] Let users choose between multiple launch providers when several are available.

### Git

- [ ] Add a searchable branch picker with recent, local and remote branches and a clear current branch.
- [ ] Check graph connector alignment, author labels and changed-file navigation in expanded commits.
- [ ] Prototype reviewing, staging and reverting individual changes from the gutter.
- [ ] Make local file revisions and comparisons easier to reach through Timeline.
- [ ] Reproduce diff wrapping issues when switching between split and inline views. Verify both panes after widening the window again.
- [ ] Distinguish current, incoming and resulting changes in the merge editor.
