# JetCode Workbench

JetCode Workbench uses custom CSS and JavaScript to go beyond VS Code’s theme settings. It puts project and Git branch controls in the title bar, simplifies the status bar and redesigns the Command Palette.

![Command Palette showing matching sidebar commands and their keyboard shortcuts](images/palette.png)

## Desktop setup

Requires VS Code 1.150 or later. The layout was tested on **VS Code 1.151.1 on macOS with English labels**. Updates can change the internal markup or labels that the renderer uses.

Keep a local checkout of JetCode. The loader reads the CSS and JavaScript from that checkout.

1. Install JetCode Workbench, JetCode Themes and [Custom CSS and JS Loader](https://marketplace.visualstudio.com/items?itemName=be5invis.vscode-custom-css). The loader modifies your VS Code installation, so only load files you trust.
2. Select **Darcula IntelliJ** and keep the status bar visible.
3. Add these settings to `settings.json`. Adjust the checkout path if needed.

```json
{
    "window.commandCenter": true,
    "debug.toolBarLocation": "commandCenter",
    "vscode_custom_css.imports": [
        "file://${userHome}/p/vscode-jetcode/extensions/workbench/renderer/custom.css",
        "file://${userHome}/p/vscode-jetcode/extensions/workbench/renderer/custom.js"
    ]
}
```

Run **Reload Custom CSS and JS** and restart VS Code. Repeat after changing the renderer or imports. To restore the native interface, disable custom CSS and remove the imports.

## Java controls

Install JetCode IDE, [Red Hat Java](https://marketplace.visualstudio.com/items?itemName=redhat.java) and [Debugger for Java](https://marketplace.visualstudio.com/items?itemName=vscjava.vscode-java-debug). Choose **Select Java Run Target** in the Command Palette. During debugging, VS Code’s native controls replace the launcher.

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
        choose: 'example.chooseTarget'
    });
}
```

Send the full state when the target changes. Include `label`, `run` and `debug`. Optional `choose`, `configure` and `parameters` commands appear under **⋮**. The first available provider wins. Call `provider.update(undefined)` to hide its actions or dispose it to unregister.

See the [renderer guide](renderer/styles/README.md) for build instructions and checks after VS Code updates.
