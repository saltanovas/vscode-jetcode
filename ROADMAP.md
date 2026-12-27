# JetCode roadmap

## File icons

- [ ] **Recognise extensionless scripts automatically.** A file like `bin/deploy` should show its shell icon in Explorer before you open it, without a manual `files.associations` entry.
  - Use the shebang to identify the interpreter, including forms like `#!/bin/bash` and `#!/usr/bin/env python3`.
  - Respect explicit file associations. Executable permission alone does not identify a script or its language.
  - Avoid scanning the whole workspace. Verify that large folders remain responsive and that binaries and ordinary text files keep their existing icons.
