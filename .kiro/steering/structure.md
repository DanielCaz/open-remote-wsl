# Project Structure

```
src/
  extension.ts           # activate/deactivate: wires logger, resolver, tree view, commands (Windows only)
  authResolver.ts        # RemoteWSLResolver, REMOTE_WSL_AUTHORITY ('wsl'); resolves the remote authority
  serverSetup.ts         # Installs and starts the VS Code server in the distro (script generation, download, parse output)
  serverConfig.ts        # getVSCodeServerConfig(): reads version/commit/quality/server names from the host's product.json
  commands.ts            # Command handlers, e.g. promptOpenRemoteWSLWindow
  distroTreeView.ts      # "WSL Targets" TreeDataProvider (distros and recent folders)
  remoteLocationHistory.ts  # Persists recent remote folders in extension storage
  wsl/
    wslManager.ts        # Wraps wsl.exe: list installed/online distros, set default, delete, exec commands in a distro
    wslTerminal.ts       # Terminal helper for WSL
  common/                # Small shared utilities: async, disposable, event, files, logger, platform, ports
resources/               # Extension icon
docs/images/             # README images
out/                     # Build output (git-ignored)
package.json             # Extension manifest: commands, menus, views, configuration, activation events
scripts/verify-bundle.cjs  # Smoke test: loads out/extension.js under Node with a stubbed vscode module
vscode*.d.ts             # Generated VS Code typings (git-ignored)
```

## Conventions

- All command IDs use the `openremotewsl.` prefix. Tree-view commands use `openremotewsl.explorer.*`. Contributed commands use the category `Remote-WSL`.
- Adding a command means updating two places: `contributes.commands` in `package.json` and `registerCommand` in `src/extension.ts`. Do not add `onCommand:` or `onView:` activation events; VS Code generates them from `contributes`. `activationEvents` holds only `onResolveRemoteAuthority:wsl`, which VS Code cannot infer. Hide internal commands from the palette with a `"when": "false"` entry in `menus.commandPalette`.
- Gate UI contributions with `"when": "(isWindows && !isWeb)"`.
- Push every disposable into `context.subscriptions`. Classes that own resources extend the abstract `Disposable` in `common/disposable.ts` (use `_register`), as `DistroTreeDataProvider` does.
- Log through the shared `Log` instance (`common/logger.ts`), not `console`. It backs the `Remote-WSL: Show Log` command.
- Keep `wsl.exe` interaction inside `wsl/wslManager.ts`, and server install logic inside `serverSetup.ts`.
- Use relative imports and `import * as vscode from 'vscode'`.
