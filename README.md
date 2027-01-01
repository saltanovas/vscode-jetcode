# JetCode

JetCode brings a JetBrains-inspired interface, Java navigation and Git tools to VS Code. Install the **JetCode** extension pack (`jetcode.pack`) or choose individual extensions.

![JetCode in VS Code with the Orchard project, Git branch, Java run target and Darcula IntelliJ editor](extensions/jetcode/images/workbench.png)

| Extension                         | What it adds                                                                                |
| --------------------------------- | ------------------------------------------------------------------------------------------- |
| [Themes](extensions/themes)       | A collection of JetBrains-inspired colour themes. Currently includes Darcula IntelliJ only. |
| [Icons](extensions/icons)         | File, folder and workbench icons                                                            |
| [Workbench](extensions/workbench) | Custom CSS and JavaScript for a JetBrains-style title bar, status bar and Command Palette   |
| [IDE](extensions/ide)             | Inline usage counts, Git blame and Java run targets that persist across tabs                |

## Install locally

JetCode requires VS Code 1.150 or later. The custom layout was tested on VS Code 1.151.1 on macOS. VS Code updates can change the interface that the CSS and JavaScript rely on.

Use Node.js 24 and npm. With `code` on your PATH, run this command from the repository root.

```sh
make install
```

This installs or updates all four extensions, then prints what to reload in VS Code. Without Make, run `npm ci` and `npm run install:local`. It skips the pack, which resolves its extensions through the Marketplace. To install just one, run `npm run package` and choose its VSIX from `artifacts/` using **Extensions: Install from VSIX**.

If upgrading from older IDs, disable the previous extensions and change IDE settings and keybindings to use the `jetcode.ide.` prefix.

## Set up VS Code

| Preference         | Selection        |
| ------------------ | ---------------- |
| Color Theme        | Darcula IntelliJ |
| File Icon Theme    | JetCode Files    |
| Product Icon Theme | JetCode Icons    |

For layout changes beyond VS Code’s theme settings, install [Custom CSS and JS Loader](https://marketplace.visualstudio.com/items?itemName=be5invis.vscode-custom-css) and follow the [Workbench setup](extensions/workbench/README.md). For Java support, see the [IDE requirements](extensions/ide/README.md).

## Development

Run `npm run build` and `npm test` from the repository root. Add `-w extensions/ide` to target one workspace. See the [icon build instructions](extensions/icons/README.md) and [renderer guide](extensions/workbench/renderer/styles/README.md) for generated assets.

See the [roadmap](ROADMAP.md) for planned improvements.
