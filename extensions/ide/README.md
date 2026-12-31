# JetCode IDE

JetCode IDE gives VS Code’s language and Git tools a JetBrains-style look and feel. It shows usage counts and Git blame beside your code, puts a Run shortcut in the Java gutter and remembers your run target across tabs.

![Java run target menu in JetCode Workbench, with inline usage counts and a Run shortcut beside main](images/run.png)

## Requirements

Open a trusted workspace in VS Code 1.150 or later.

| Feature                        | Requires                                                                                                                                                                               |
| ------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Usage counts                   | A language extension that provides document symbols and references                                                                                                                     |
| History, comparisons and blame | Git and VS Code’s built-in Git extension                                                                                                                                               |
| Java navigation                | [Red Hat Java](https://marketplace.visualstudio.com/items?itemName=redhat.java)                                                                                                        |
| Java Run and Debug             | [Red Hat Java](https://marketplace.visualstudio.com/items?itemName=redhat.java) and [Debugger for Java](https://marketplace.visualstudio.com/items?itemName=vscjava.vscode-java-debug) |
| Java tests                     | [Test Runner for Java](https://marketplace.visualstudio.com/items?itemName=vscjava.vscode-java-test)                                                                                   |

For Java references and implementations, use Standard mode or wait for Hybrid mode to finish importing. Project detection does not start a Java language server.

## Usage counts and Git

- Hover the end of a declaration or Cmd/Ctrl-click its count to see references.
- Cached counts stay visible while scrolling. New searches wait until scrolling stops and pause while a Java file has unsaved changes.
- Saving a source file refreshes visible counts across the workspace. Switching branches clears cached counts when VS Code’s Git extension is active.
- Use **Refresh Usage Counts** if the language server was still indexing.
- Use the editor’s Git menu to navigate changes, open Timeline or compare revisions.
- To use JetCode inline blame, turn off `git.blame.editorDecoration.enabled`. Hover the line ending for the commit summary and select **Changed files** to browse the whole commit.

Settings under `jetcode.ide.usages` control which symbols to count and how to display them. For large projects, keep `maxConcurrentRequests` at 1. Adding `{implementations}` to the format requires an extra lookup per supported symbol.

## Java actions

Enable `editor.codeLens` for **Run**, **Debug**, **Go to super declaration** and **Peek implementations**. The green gutter triangle needs the Workbench renderer and a visible English **Run** link from Debugger for Java. Shift-click bypasses the shortcut. Breakpoints take priority.

Use **Select Java Run Target** to choose a main class or launch configuration. JetCode remembers it across tabs and restarts for that workspace. **Run Java Target with Parameters** supplies arguments for one run.

With JetCode Workbench, use the **⌄** dropdown in the title bar to change targets. The dropdown keeps up to five targets in this window. Select one, then click Run or choose Debug. Older JUnit runs are available when VS Code can identify a single class or method. Other test selections use the native last-run action. The same commands are available in the Command Palette.
