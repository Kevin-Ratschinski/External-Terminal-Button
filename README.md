# External Terminal Button

Open an external terminal from the VS Code status bar or by right-clicking a file or folder in the Explorer.

## Features

- One-click access to an external terminal from the status bar
- Open a terminal from the Explorer context menu
- Configurable button text, alignment, and position
- Tooltip shows the directory the terminal will open in
- Works on macOS, Windows, and Linux

## Extension Settings

This extension contributes the following settings:

| Setting                                      | Default                      | Description                                                                                      |
| -------------------------------------------- | ---------------------------- | ------------------------------------------------------------------------------------------------ |
| `externalTerminalButton.alignment`           | `"left"`                     | Status bar button alignment (`"left"` or `"right"`)                                              |
| `externalTerminalButton.priority`            | `0`                          | Status bar button priority (higher = further left)                                               |
| `externalTerminalButton.text`                | `"$(terminal) Ext Terminal"` | Button text (supports [codicons](https://microsoft.github.io/vscode-codicons/dist/codicon.html)) |
| `externalTerminalButton.openInFileDirectory` | `false`                      | Open the terminal in the directory of the currently active file instead of the workspace root    |
| `externalTerminalButton.terminalApp`         | `""`                         | Custom terminal application (e.g., `Ghostty`, `iTerm`, `Warp`, `wt.exe`)                         |

## Usage

Right-click a local folder in the Explorer and select **Open in External Terminal** to open your configured terminal there. Right-click a file to open its parent directory. The Explorer selection takes precedence over the active editor and `openInFileDirectory`.

Click **Ext Terminal** in the status bar to open a terminal at the workspace root. The extension uses VS Code’s external terminal settings unless you specify an application in `externalTerminalButton.terminalApp`.

In a workspace with multiple folders, the button uses the workspace folder containing the active file. If no folder matches, you can choose one when you click the button. Enable `openInFileDirectory` to use the active local file’s parent directory instead, even outside a workspace.

Custom terminals require a local folder. For remote workspaces, leave `terminalApp` empty to use VS Code’s native external terminal command.

## License

[MIT](LICENSE)
