# JetCode Icons

Choose either icon theme independently in VS Code’s Preferences.

| Theme                                   | Preview                                                                         |
| --------------------------------------- | ------------------------------------------------------------------------------- |
| **JetCode Files**<br>File Icon Theme    | ![Folder, language, web and project file icons](images/files.png)               |
| **JetCode Icons**<br>Product Icon Theme | ![Workspace, navigation, Git, debugging and diagnostic icons](images/icons.png) |

Explorer uses the shell icon for files it recognises as `shellscript`. For unopened scripts without an extension, you may need a filename pattern in `files.associations`.

## Rebuild the product icons

Edit the drawings and aliases in `build.py`, then run these commands from `extensions/icons`.

```sh
uv run --python 3.12 build.py
uv run --python 3.12 build.py --check
```

Reload the VS Code window after rebuilding.
