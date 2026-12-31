# JetCode Workbench

JetCode Workbench uses custom CSS and JavaScript to go beyond VS Code’s theme settings. It puts project and Git branch controls in the title bar, simplifies the status bar and redesigns the Command Palette.

![Command Palette showing matching sidebar commands and their keyboard shortcuts](images/palette.png)

## Desktop setup

Requires VS Code 1.150 or later. The layout was tested on **VS Code 1.151.1 on macOS with English labels**. Updates can change the internal markup or labels that the renderer uses.

Workbench ships its CSS, JavaScript and embedded assets in the extension.

1. Install JetCode Workbench, JetCode Themes and [Custom CSS and JS Loader](https://marketplace.visualstudio.com/items?itemName=be5invis.vscode-custom-css) locally.
2. Select **Darcula IntelliJ**. Enable **Window: Command Center** and set **Debug: Tool Bar Location** to `commandCenter`.
3. Restart VS Code. Workbench copies its bundled files to `~/.local/share/jetcode/renderer/` and registers them in your user settings.
4. Review `vscode_custom_css.imports`, run **Reload Custom CSS and JS** and restart VS Code. The loader modifies VS Code itself, so only load files you trust.

Repeat step 4 when Workbench reports a renderer update. To manage imports yourself, turn off `jetcode.workbench.manageRenderer`. To restore the native layout, turn off that setting, remove the two JetCode imports and reload the loader.

## Java controls

Install JetCode IDE, [Red Hat Java](https://marketplace.visualstudio.com/items?itemName=redhat.java) and [Debugger for Java](https://marketplace.visualstudio.com/items?itemName=vscjava.vscode-java-debug). Choose **Select Java Run Target** in the Command Palette. During a run, click the active session name to switch sessions. Stop and Restart apply to the focused session. Click the target name to choose another configuration, then click **Run** or **Debug** beside it.

## Launch provider API

Register your commands in the same extension host and keep them available in the Command Palette. To show them in the title bar, connect to Workbench when available.

```js
const extension = vscode.extensions.getExtension('jetcode.workbench');
const api = await extension?.activate();
if (api?.registerLaunchProvider) {
    const provider = api.registerLaunchProvider(context.extension.id);
    context.subscriptions.push(provider);
    provider.update({
        label: 'Run Example',
        run: 'example.run',
        debug: 'example.debug',
        choose: 'example.chooseTarget',
    });
}
```

Send the full state when the target changes. Include `label`, `run` and `debug`. Optional `choose`, `configure` and `parameters` commands appear under the **⌄** dropdown. The first available provider wins. Call `provider.update(undefined)` to hide its actions or dispose it to unregister.

See the [renderer guide](renderer/styles/README.md) for build instructions and checks after VS Code updates.
