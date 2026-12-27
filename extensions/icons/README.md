# JetCode Icons

VS Code has separate settings for file icons and interface controls. Changing one leaves the other unchanged.

| Preference | Theme | Icons |
| --- | --- | --- |
| File Icon Theme | JetCode Files | Files and folders |
| Product Icon Theme | JetCode Icons | Navigation, Git, testing and debugging |

Explorer uses the shell icon for files it recognises as `shellscript`. For unopened scripts without an extension, you may need a filename pattern in `files.associations`.

## Rebuild the product icons

Edit the drawings and aliases in `build.py`, then run these commands from `extensions/icons`.

```sh
uv run --python 3.12 build.py
uv run --python 3.12 build.py --check
```

Reload the VS Code window after rebuilding.
