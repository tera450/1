# AGENTS.md

## Cursor Cloud specific instructions

This repository is a skeleton project intended for **Microsoft Dynamics 365 Business Central AL** extension development. As of this writing, the `main` branch contains only a `.gitignore` file — no source code, dependencies, or build configuration exist yet.

### Repository state

- **`.gitignore`**: Covers AL-specific artifacts (`.alpackages/`, `.alcache/`, `.snapshots/`, `*.app`, `rad.json`, `*.g.xlf`, `TestResults.xml`).
- **No package manager or dependency files** (`package.json`, `app.json`, `requirements.txt`, etc.) are present.
- **No build, lint, or test commands** are available.
- A separate branch (`cursor/hitomi-la-6b98`) contains a standalone JavaScript userscript unrelated to the AL project skeleton.

### When AL development begins

Once AL source code is added, the typical development setup will involve:

1. An `app.json` manifest defining the AL extension metadata and dependencies.
2. A `.vscode/launch.json` for deploying to a Business Central sandbox.
3. A Business Central Docker container (`mcr.microsoft.com/businesscentral`) as the local development/test server.
4. The AL Language VS Code extension for compilation and publishing.

Until source code and configuration are added, there is nothing to build, lint, test, or run.
