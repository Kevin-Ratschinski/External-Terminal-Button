import * as vscode from "vscode";
import * as path from "node:path";
import { spawn, type ChildProcess } from "node:child_process";

const OPEN_EXTERNAL_TERMINAL_COMMAND = "externalTerminalButton.openExternalTerminal";
const OPEN_FROM_EXPLORER_COMMAND = "externalTerminalButton.openFromExplorer";
const OPEN_NATIVE_CONSOLE_COMMAND = "workbench.action.terminal.openNativeConsole";
const STATUS_BAR_NAME = "Open External Terminal";
const CONFIG_SECTION = "externalTerminalButton";

type TerminalTarget =
  | { kind: "native"; dir?: string }
  | { kind: "directory"; dir: string; app: string }
  | { kind: "pick"; app: string }
  | { kind: "warning"; message: string };

export function resolveTarget(
  terminalApp: string,
  openInFileDirectory: boolean,
  file: vscode.Uri | undefined,
  folders: readonly vscode.WorkspaceFolder[],
  activeFolder: vscode.WorkspaceFolder | undefined,
): TerminalTarget {
  const app = terminalApp.trim();
  if (openInFileDirectory && file?.scheme === "file") {
    return { kind: "directory", dir: path.dirname(file.fsPath), app };
  }
  if (!folders.length) {
    return app ? { kind: "warning", message: "No workspace folder open" } : { kind: "native" };
  }
  const folder = folders.length === 1 ? folders[0] : activeFolder;
  if (!folder || (!app && folders.length > 1 && folder.uri.scheme !== "file")) {
    return { kind: "pick", app };
  }
  if (folder.uri.scheme !== "file") {
    return app ? { kind: "warning", message: "Custom terminals require a local workspace folder" } : { kind: "native" };
  }
  const dir = folder.uri.fsPath;
  // The native command always prompts in multi-root workspaces.
  return !app && folders.length === 1 ? { kind: "native", dir } : { kind: "directory", dir, app };
}

function getTarget(): TerminalTarget {
  const config = getConfig();
  const file = vscode.window.activeTextEditor?.document.uri;
  return resolveTarget(
    config.get<string>("terminalApp", ""),
    config.get<boolean>("openInFileDirectory", false),
    file,
    vscode.workspace.workspaceFolders ?? [],
    file && vscode.workspace.getWorkspaceFolder(file),
  );
}

function getDefaultTerminalApp(): string {
  const platform = process.platform;
  const externalConfig = vscode.workspace.getConfiguration("terminal.external");

  if (platform === "darwin") {
    return externalConfig.get<string>("osxExec", "Terminal.app");
  } else if (platform === "win32") {
    return externalConfig.get<string>("windowsExec", "C:\\Windows\\System32\\cmd.exe");
  } else {
    return externalConfig.get<string>("linuxExec", "xterm");
  }
}

export function getSpawnArgs(platform: NodeJS.Platform, terminalApp: string, dir: string): string[] {
  // Windows Terminal ignores the spawning process's working directory;
  // the starting directory must be passed via -d (see microsoft/vscode#90734)
  if (platform === "win32" && path.win32.basename(terminalApp.toLowerCase(), ".exe") === "wt") {
    return ["-d", dir];
  }
  return [];
}

export function monitorLaunch(child: ChildProcess, launcher: boolean, report: (message: string) => void): void {
  let stderr = "";
  let failed = false;
  child.stderr?.setEncoding("utf8").on("data", (chunk: string) => {
    stderr = (stderr + chunk).slice(-4096);
  });
  child.once("error", (err) => {
    failed = true;
    report(err.message);
  });
  const onClose = (code: number | null) => {
    if (!failed && code) {
      const detail = stderr.trim();
      report(`exit code ${code}${detail ? `: ${detail}` : ""}`);
    }
  };
  child.once("close", onClose);
  if (!launcher) {
    // A terminal session may exit with a non-zero status long after startup.
    setTimeout(() => child.off("close", onClose), 5000).unref();
  }
  child.unref();
}

function openTerminalAtDirectory(dir: string, app: string): void {
  const terminalApp = app || getDefaultTerminalApp();
  const report = (message: string) => {
    vscode.window.showErrorMessage(`Failed to open terminal "${terminalApp}": ${message}`);
  };
  try {
    const launcher = process.platform === "darwin";
    const child = launcher
      ? spawn("open", ["-a", terminalApp, dir], { detached: true, stdio: ["ignore", "ignore", "pipe"] })
      : spawn(terminalApp, getSpawnArgs(process.platform, terminalApp, dir), { cwd: dir, detached: true, stdio: "ignore" });
    monitorLaunch(child, launcher, report);
  } catch (error) {
    report(error instanceof Error ? error.message : String(error));
  }
}

const actions = {
  pick: () => vscode.window.showWorkspaceFolderPick({ placeHolder: "Choose a folder for the external terminal" }),
  native: () => vscode.commands.executeCommand<void>(OPEN_NATIVE_CONSOLE_COMMAND),
  open: openTerminalAtDirectory,
  warn: (message: string) => { vscode.window.showWarningMessage(message); },
};

export async function executeTarget(target: TerminalTarget, api = actions): Promise<void> {
  if (target.kind === "pick") {
    if (!target.app) {
      await api.native();
      return;
    }
    const folder = await api.pick();
    if (!folder) {
      return;
    }
    if (folder.uri.scheme !== "file") {
      api.warn("Choose a local workspace folder for the external terminal");
      return;
    }
    api.open(folder.uri.fsPath, target.app);
  } else if (target.kind === "native") {
    await api.native();
  } else if (target.kind === "warning") {
    api.warn(target.message);
  } else {
    api.open(target.dir, target.app);
  }
}

export async function openExternalTerminal(): Promise<void> {
  await executeTarget(getTarget());
}

export async function resolveExplorerTarget(resource: vscode.Uri | undefined, terminalApp: string): Promise<TerminalTarget> {
  if (resource?.scheme !== "file") {
    return { kind: "warning", message: "Select a local file or folder in the Explorer" };
  }
  try {
    const { type } = await vscode.workspace.fs.stat(resource);
    const dir = (type & vscode.FileType.Directory) ? resource.fsPath : path.dirname(resource.fsPath);
    return { kind: "directory", dir, app: terminalApp.trim() };
  } catch {
    return { kind: "warning", message: `Cannot access the selected path: ${resource.fsPath}` };
  }
}

export function buildTooltip(target = getTarget()): vscode.MarkdownString {
  const tooltip = new vscode.MarkdownString();
  tooltip.appendMarkdown("**Open External Terminal**");
  if (target.kind === "pick") {
    tooltip.appendMarkdown("\n\nChoose a workspace folder…");
  } else if (target.kind === "warning") {
    tooltip.appendMarkdown("\n\n").appendText(target.message);
  } else if (target.dir) {
    tooltip.appendMarkdown("\n\n").appendText(target.dir);
  }
  return tooltip;
}

function getConfig(): vscode.WorkspaceConfiguration {
  return vscode.workspace.getConfiguration(CONFIG_SECTION);
}

function createStatusBarItem(): vscode.StatusBarItem {
  const config = getConfig();
  const alignment = config.get<string>("alignment") === "right" ? vscode.StatusBarAlignment.Right : vscode.StatusBarAlignment.Left;
  const priority = config.get<number>("priority", 0);
  const configuredText = config.get<string>("text", "$(terminal) Ext Terminal");
  const text = configuredText.trim() ? configuredText : "$(terminal) Ext Terminal";

  const terminalItem = vscode.window.createStatusBarItem(alignment, priority);
  terminalItem.name = STATUS_BAR_NAME;
  terminalItem.text = text;
  terminalItem.tooltip = buildTooltip();
  terminalItem.command = OPEN_EXTERNAL_TERMINAL_COMMAND;

  return terminalItem;
}

export function activate(context: vscode.ExtensionContext): void {
  const openTerminalCommand = vscode.commands.registerCommand(OPEN_EXTERNAL_TERMINAL_COMMAND, openExternalTerminal);
  const explorerCommand = vscode.commands.registerCommand(OPEN_FROM_EXPLORER_COMMAND, async (resource?: vscode.Uri) => {
    const app = getConfig().get<string>("terminalApp", "");
    await executeTarget(await resolveExplorerTarget(resource, app));
  });
  let terminalItem = createStatusBarItem();
  terminalItem.show();

  const configListener = vscode.workspace.onDidChangeConfiguration((e) => {
    if (e.affectsConfiguration(CONFIG_SECTION)) {
      terminalItem.dispose();
      terminalItem = createStatusBarItem();
      terminalItem.show();
    }
  });

  const refreshTooltip = () => {
    terminalItem.tooltip = buildTooltip();
  };
  const activeEditorListener = vscode.window.onDidChangeActiveTextEditor(refreshTooltip);
  const workspaceFoldersListener = vscode.workspace.onDidChangeWorkspaceFolders(refreshTooltip);

  context.subscriptions.push(openTerminalCommand, explorerCommand, configListener, activeEditorListener, workspaceFoldersListener, {
    dispose: () => terminalItem.dispose(),
  });
}

export function deactivate(): void {}
