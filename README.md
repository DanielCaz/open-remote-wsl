# Open Remote - WSL

[![Latest release](https://img.shields.io/github/v/release/DanielCaz/open-remote-wsl)](https://github.com/DanielCaz/open-remote-wsl/releases/latest)
[![CI](https://github.com/DanielCaz/open-remote-wsl/actions/workflows/ci.yml/badge.svg)](https://github.com/DanielCaz/open-remote-wsl/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE.txt)

Open any folder in the Windows Subsystem for Linux (WSL) from Kiro, VSCodium, VS Code or another editor based on VS Code. It is an open-source alternative to Microsoft's Remote - WSL extension.

![Open Remote WSL](https://raw.githubusercontent.com/DanielCaz/open-remote-wsl/main/docs/images/open-remote-wsl.gif)

## Features

- Connect a window to any installed WSL distro. The editor runs on Windows, while your files, terminals, tools and extensions run inside Linux.
- Browse distros and recently opened folders in the **WSL Targets** view of the Remote Explorer.
- Install new distros, set the default distro, and delete distros from the same view.
- Use ports opened inside the distro from Windows, for example a development server on `localhost:3000`.
- Download the server from a URL you choose, such as an internal mirror.

## Requirements

- Windows 11, or Windows 10 version 21H1 (May 2021 Update) or later
- WSL 2 with at least one installed distro
- `bash` and either `wget` or `curl` inside the distro
- A distro on x86_64, arm64 or armv7
- An editor based on VS Code 1.145 or later

The extension does nothing on macOS or Linux.

## Getting started

### 1. Install the extension

Download `open-remote-wsl-<version>.vsix` from the [latest release](https://github.com/DanielCaz/open-remote-wsl/releases/latest). Then run the **Extensions: Install from VSIX...** command and select the file.

You can also install it from a terminal:

```sh
kiro --install-extension open-remote-wsl-0.1.0.vsix
```

Replace `kiro` with `codium` or `code` for your editor.

### 2. Enable the proposed APIs

The extension uses proposed VS Code APIs, which editors turn off by default. To allow them:

1. Run the **Preferences: Configure Runtime Arguments** command. It opens `argv.json`.
2. Add the extension ID to `enable-proposed-api`:

   ```jsonc
   {
     // ...
     "enable-proposed-api": ["DaniDanDev.open-remote-wsl"],
   }
   ```

3. Restart the editor.

> [!NOTE]
> VSCodium enables these APIs only for the upstream extension, `jeanp413.open-remote-wsl`. You need this step in VSCodium as well.

### 3. Connect to a distro

Do one of the following:

- Click the remote indicator in the bottom-left corner of the status bar, then choose **Connect to WSL** or **Connect to WSL using Distro...**.
- Run **Remote-WSL: Connect to WSL** from the command palette.
- Open the Remote Explorer, find the distro under **WSL Targets** and click **Connect in New Window**.

On the first connection, the extension downloads the server into the distro, so it takes longer. Later connections reuse that server until your editor updates.

After connecting, open a folder with **File: Open Folder...** and pick a Linux path such as `~/projects/my-app`.

### VS Code users

VS Code doesn't tell extensions where to download its server from. Without the setting below, the extension tries a VSCodium download URL and the connection fails. Add this to your user settings:

```json
{
  "remote.WSL.serverDownloadUrlTemplate": "https://update.code.visualstudio.com/commit:${commit}/server-linux-${arch}/${quality}"
}
```

Kiro and VSCodium don't need this setting.

## Usage

### Commands

| Command                                                      | Description                                          |
| ------------------------------------------------------------ | ---------------------------------------------------- |
| **Remote-WSL: Connect to WSL**                               | Connect the current window to the default distro.    |
| **Remote-WSL: Connect to WSL in New Window**                 | Open a new window connected to the default distro.   |
| **Remote-WSL: Connect to WSL using Distro...**               | Pick a distro and connect the current window to it.  |
| **Remote-WSL: Connect to WSL using Distro in New Window...** | Pick a distro and open a new window connected to it. |
| **Remote-WSL: Show Log**                                     | Show the extension's log.                            |

### WSL Targets view

Open the Remote Explorer from the activity bar and select **WSL Targets**. The view lists every installed distro and marks the default one. Folders you opened in a distro appear under it.

- **Distro:** connect in the current or a new window, set it as the default distro, or delete it.
- **Folder:** open it in the current or a new window, or remove it from the recent list.
- **View title bar:** **Add a Distro** lists the distros available online and installs the one you pick in a terminal. **Refresh** reloads the list.

> [!WARNING]
> **Delete Distro** runs `wsl.exe --unregister`. This removes the distro and all of its files permanently. The extension asks for confirmation first.

## Settings

| Setting                                | Description                                          |
| -------------------------------------- | ---------------------------------------------------- |
| `remote.WSL.serverDownloadUrlTemplate` | URL the server is downloaded from inside the distro. |

The template can use these variables:

| Variable     | Value                                                         |
| ------------ | ------------------------------------------------------------- |
| `${version}` | VS Code version the editor is based on, for example `1.145.0` |
| `${commit}`  | Editor release commit                                         |
| `${quality}` | `stable` or `insider`                                         |
| `${os}`      | `linux`                                                       |
| `${arch}`    | `x64`, `arm64` or `armhf`                                     |
| `${release}` | VSCodium release number. Empty in other editors.              |

When the setting is empty, the extension uses the editor's own template from its `product.json`. Kiro and VSCodium include one. If neither is set, it falls back to the VSCodium GitHub releases.

## How it works

When you connect, the extension runs a bash script in the distro through `wsl.exe`. The script:

1. Downloads the server matching your editor's commit into `~/<server folder>/bin/<commit>`, for example `~/.kiro-server` or `~/.vscodium-server`. It skips this step when that version is already there.
2. Starts the server on `127.0.0.1` with a random port and a random connection token, with telemetry turned off.
3. Reports the port back to the editor, which connects to it.

The server shuts down on its own after the last window disconnects. Old server versions stay on disk. You can delete folders under `bin/` that don't match your current editor's commit.

## Troubleshooting

Run **Remote-WSL: Show Log** first. It records every `wsl.exe` command and the output of the setup script.

- **Commands fail with "command not found", or the connection never starts:** the proposed APIs probably aren't enabled. Check that `argv.json` lists `DaniDanDev.open-remote-wsl`, then restart the editor fully. Closing the window isn't enough.
- **"Error downloading server":** the distro can't reach the download URL. Check the distro's network and proxy settings. In VS Code, set `remote.WSL.serverDownloadUrlTemplate` as shown in [VS Code users](#vs-code-users).
- **"Error no tool to download server binary":** install `wget` or `curl` in the distro, for example `sudo apt install wget`.
- **"Error server did not start successfully":** the server log is at `~/<server folder>/.<commit>.log` in the distro. Deleting `~/<server folder>/bin/<commit>` forces a fresh download on the next connection.
- **A distro doesn't appear:** run `wsl --list --verbose` in PowerShell to check that Windows sees it, then click **Refresh** in the WSL Targets view.

Report bugs on the [issue tracker](https://github.com/DanielCaz/open-remote-wsl/issues). Attach the log output.

## Building from source

You need [Node.js](https://nodejs.org/) 24 (the version in `.node-version`), [Bun](https://bun.sh/) 1.4 or later, and npm on your `PATH`.

```sh
git clone https://github.com/DanielCaz/open-remote-wsl.git
cd open-remote-wsl
bun install          # also downloads the VS Code API typings
bun run build        # bundle into out/extension.js
bun run package      # create the .vsix
```

Before you open a pull request, run the same checks as CI:

```sh
bun run format:check
bun run typecheck
bun run lint
bun run package
bun run verify:bundle
```

To debug, open the folder in your editor on Windows and press <kbd>F5</kbd>. This starts an Extension Development Host and rebuilds on every change.

## Credits

This is a fork of [jeanp413/open-remote-wsl](https://github.com/jeanp413/open-remote-wsl) by [@jeanp413](https://github.com/jeanp413).

## License

[MIT](LICENSE.txt)
