# Product

Open Remote - WSL (`open-remote-wsl`, publisher `DaniDanDev`, so the extension ID is `danidandev.open-remote-wsl`) is a VS Code / VSCodium extension that opens folders in Windows Subsystem for Linux (WSL) distros. It is an open-source alternative to Microsoft's closed-source Remote - WSL, and a fork of `jeanp413/open-remote-wsl`.

- Targets Windows 10 (21H1+) and Windows 11 with WSL 2. The extension does nothing on other platforms (`activate` returns early when not Windows).
- Registers a remote authority resolver for `wsl+<distro>`, then downloads and starts the VS Code server inside the chosen distro.
- Needs `wget` or `curl` inside the distro.
- Uses proposed VS Code APIs (`resolvers`, `contribViewsRemote`). Users must enable the extension in `argv.json` via `enable-proposed-api` in every editor. VSCodium pre-enables these APIs only for the upstream ID `jeanp413.open-remote-wsl`, so it needs the entry too.
- Server download URL: the `remote.WSL.serverDownloadUrlTemplate` setting, then the editor's `product.json` `serverDownloadUrlTemplate`, then a VSCodium GitHub releases URL. Kiro and VSCodium ship a template. VS Code does not, so VS Code users must set the setting.
- UI: "Remote-WSL" commands in the command palette and remote indicator menu, plus a "WSL Targets" tree view that lists distros and recent folders.
- Setting: `remote.WSL.serverDownloadUrlTemplate` customizes where the server is downloaded from (variables: `${quality}`, `${version}`, `${commit}`, `${os}`, `${arch}`, `${release}`).
