import * as vscode from "vscode";
import * as path from "node:path";
import { spawn, type StdioOptions } from "node:child_process";

const OPEN_EXTERNAL_TERMINAL_COMMAND = "externalTerminalButton.openExternalTerminal";
const OPEN_NATIVE_CONSOLE_COMMAND = "workbench.action.terminal.openNativeConsole";
const STATUS_BAR_NAME = "Open External Terminal";
const CONFIG_SECTION = "externalTerminalButton";

function getTargetDirectory(): string | undefined {
  const config = getConfig();
  const openInFileDirectory = config.get<boolean>("openInFileDirectory", false);

  if (openInFileDirectory) {
    const activeEditor = vscode.window.activeTextEditor;
    if (activeEditor && activeEditor.document.uri.scheme === "file") {
      return path.dirname(activeEditor.document.uri.fsPath);
    }
  }

  return undefined;
}

function getCustomTerminalApp(): string {
  return getConfig().get<string>("terminalApp", "").trim();
}

function getTerminalApp(): string {
  const customTerminal = getCustomTerminalApp();

  if (customTerminal) {
    return customTerminal;
  }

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
  if (platform === "win32" && path.win32.basename(terminalApp, ".exe").toLowerCase() === "wt") {
    return ["-d", dir];
  }
  return [];
}

function openTerminalAtDirectory(dir: string): void {
  const platform = process.platform;
  const terminalApp = getTerminalApp();
  const stdio: StdioOptions = ["ignore", "ignore", "pipe"];

  const child =
    platform === "darwin"
      ? spawn("open", ["-a", terminalApp, dir], { detached: true, stdio })
      : spawn(terminalApp, getSpawnArgs(platform, terminalApp, dir), { cwd: dir, detached: true, stdio });

  let stderr = "";
  child.stderr?.on("data", (chunk: Buffer) => {
    stderr += chunk.toString();
  });
  child.on("error", (err) => {
    vscode.window.showErrorMessage(`Failed to open terminal "${terminalApp}": ${err.message}`);
  });
  child.on("exit", (code) => {
    if (code) {
      const detail = stderr.trim();
      vscode.window.showErrorMessage(`Failed to open terminal "${terminalApp}" (exit code ${code})${detail ? `: ${detail}` : ""}`);
    }
  });
  child.unref();
}

export async function openExternalTerminal(): Promise<void> {
  const customTerminal = getCustomTerminalApp();
  const targetDir = getTargetDirectory();

  // Use custom terminal logic if a custom terminal is configured
  if (customTerminal) {
    const dir = targetDir ?? getWorkspaceRoot();
    if (dir) {
      openTerminalAtDirectory(dir);
    } else {
      vscode.window.showWarningMessage("No workspace folder open");
    }
  } else if (targetDir) {
    // Use custom directory with VS Code's default terminal settings
    openTerminalAtDirectory(targetDir);
  } else {
    // Fallback to VS Code's native command
    await vscode.commands.executeCommand(OPEN_NATIVE_CONSOLE_COMMAND);
  }
}

function getWorkspaceRoot(): string | undefined {
  const workspaceFolders = vscode.workspace.workspaceFolders;
  if (workspaceFolders && workspaceFolders.length > 0) {
    return workspaceFolders[0].uri.fsPath;
  }
  return undefined;
}

function getEffectiveDirectory(): string | undefined {
  return getTargetDirectory() ?? getWorkspaceRoot();
}

function buildTooltip(): vscode.MarkdownString {
  const tooltip = new vscode.MarkdownString();
  tooltip.appendMarkdown("**Open External Terminal**");
  const dir = getEffectiveDirectory();
  if (dir) {
    tooltip.appendMarkdown(`\n\n\`${dir.replace(/`/g, "\\`")}\``);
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

  context.subscriptions.push(openTerminalCommand, configListener, activeEditorListener, workspaceFoldersListener, { dispose: () => terminalItem.dispose() });
}

export function deactivate(): void {}
