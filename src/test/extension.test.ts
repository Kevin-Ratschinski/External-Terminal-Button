import * as assert from "assert";
import * as vscode from "vscode";
import { ChildProcess } from "node:child_process";
import { PassThrough } from "node:stream";
import { buildTooltip, executeTarget, getSpawnArgs, monitorLaunch, resolveExplorerTarget, resolveTarget } from "../extension";

suite("Extension Test Suite", () => {
  test("Extension should be present", () => {
    const ext = vscode.extensions.getExtension("kratschinski.external-terminal-button");
    assert.ok(ext, "Extension should be registered");
  });

  test("Command should be registered", async () => {
    const commands = await vscode.commands.getCommands(true);
    assert.ok(commands.includes("externalTerminalButton.openFromExplorer"));
    assert.ok(commands.includes("externalTerminalButton.openExternalTerminal"), "Command externalTerminalButton.openExternalTerminal should be registered");
  });

  test("Extension should activate", async () => {
    const ext = vscode.extensions.getExtension("kratschinski.external-terminal-button");
    assert.ok(ext, "Extension should be registered");
    await ext!.activate();
    assert.strictEqual(ext!.isActive, true, "Extension should be active after activation");
  });

  test("Default configuration values should be set", () => {
    const config = vscode.workspace.getConfiguration("externalTerminalButton");
    assert.strictEqual(config.get("terminalApp"), "");
    assert.strictEqual(config.get("alignment"), "left");
    assert.strictEqual(config.get("priority"), 0);
    assert.strictEqual(config.get("text"), "$(terminal) Ext Terminal");
    assert.strictEqual(config.get("openInFileDirectory"), false);
  });

  test("getSpawnArgs passes -d for Windows Terminal on Windows", () => {
    for (const app of ["wt.exe", "WT.EXE", "C:\\Apps\\Wt.Exe"]) {
      assert.deepStrictEqual(getSpawnArgs("win32", app, "C:\\repo"), ["-d", "C:\\repo"]);
    }
    assert.deepStrictEqual(getSpawnArgs("win32", "wt", "C:\\repo"), ["-d", "C:\\repo"]);
    assert.deepStrictEqual(getSpawnArgs("win32", "C:\\Users\\me\\AppData\\Local\\Microsoft\\WindowsApps\\wt.exe", "C:\\repo"), ["-d", "C:\\repo"]);
  });

  test("getSpawnArgs returns no args for other terminals and platforms", () => {
    assert.deepStrictEqual(getSpawnArgs("win32", "C:\\Windows\\System32\\cmd.exe", "C:\\repo"), []);
    assert.deepStrictEqual(getSpawnArgs("win32", "C:\\Program Files\\Git\\git-bash.exe", "C:\\repo"), []);
    assert.deepStrictEqual(getSpawnArgs("darwin", "wt.exe", "/repo"), []);
    assert.deepStrictEqual(getSpawnArgs("linux", "wt", "/repo"), []);
  });
});

suite("Terminal targets", () => {
  const first = { name: "one", index: 0, uri: vscode.Uri.file("/one") };
  const second = { name: "two", index: 1, uri: vscode.Uri.file("/two") };
  const folders = [first, second];
  const file = vscode.Uri.joinPath(second.uri, "src", "test.ts");

  function capture(selection?: vscode.WorkspaceFolder) {
    const calls: string[] = [];
    return {
      calls,
      pick: async () => { calls.push("pick"); return selection; },
      native: async () => { calls.push("native"); },
      open: (dir: string, app: string) => { calls.push(`open ${dir}:${app}`); },
      warn: () => { calls.push("warn"); },
    };
  }

  test("Explorer opens the selected folder with the custom terminal", async () => {
    const api = capture();
    await executeTarget(await resolveExplorerTarget(vscode.Uri.file(__dirname), "  app  "), api);
    assert.deepStrictEqual(api.calls, [`open ${vscode.Uri.file(__dirname).fsPath}:app`]);
  });

  test("Explorer opens a file's parent with the default terminal", async () => {
    const api = capture();
    await executeTarget(await resolveExplorerTarget(vscode.Uri.file(__filename), ""), api);
    assert.deepStrictEqual(api.calls, [`open ${vscode.Uri.file(__dirname).fsPath}:`]);
  });

  test("Invalid Explorer selections do not launch a terminal", async () => {
    const missing = vscode.Uri.joinPath(vscode.Uri.file(__dirname), "missing-file-for-test");
    for (const resource of [undefined, missing, vscode.Uri.parse("vscode-remote://example/project")]) {
      const api = capture();
      await executeTarget(await resolveExplorerTarget(resource, "app"), api);
      assert.deepStrictEqual(api.calls, ["warn"]);
    }
  });

  test("Active workspace root matches tooltip for default and custom terminals", async () => {
    for (const app of ["", "  wt.exe  "]) {
      const target = resolveTarget(app, false, file, folders, second);
      const api = capture();
      await executeTarget(target, api);
      assert.deepStrictEqual(api.calls, [`open ${second.uri.fsPath}:${app.trim()}`]);
      assert.ok(buildTooltip(target).value.includes(new vscode.MarkdownString().appendText(second.uri.fsPath).value));
    }
  });

  test("File directory takes precedence even outside a workspace", async () => {
    for (const roots of [folders, []]) {
      const api = capture();
      await executeTarget(resolveTarget("", true, file, roots, roots[1]), api);
      assert.deepStrictEqual(api.calls, [`open ${vscode.Uri.joinPath(second.uri, "src").fsPath}:`]);
    }
  });

  test("Unassigned file prompts and respects selection or cancellation", async () => {
    const target = resolveTarget("app", false, vscode.Uri.file("/other/a"), folders, undefined);
    assert.ok(buildTooltip(target).value.includes("Choose a workspace folder"));
    const api = capture(second);
    await executeTarget(target, api);
    assert.deepStrictEqual(api.calls, ["pick", `open ${second.uri.fsPath}:app`]);
    const cancelled = capture();
    await executeTarget(target, cancelled);
    assert.deepStrictEqual(cancelled.calls, ["pick"]);
  });

  test("Default terminal uses the native folder picker without an active file", async () => {
    const target = resolveTarget("", false, undefined, folders, undefined);
    const api = capture();
    await executeTarget(target, api);
    assert.deepStrictEqual(api.calls, ["native"]);
    assert.ok(buildTooltip(target).value.includes("Choose a workspace folder"));
  });

  test("Blank app uses native command with one or zero folders", async () => {
    for (const roots of [[first], []]) {
      const api = capture();
      await executeTarget(resolveTarget("  ", true, undefined, roots, undefined), api);
      assert.deepStrictEqual(api.calls, ["native"]);
    }
  });

  test("Custom terminal requires a local directory", async () => {
    const remote = { ...first, uri: vscode.Uri.parse("vscode-remote://example/project") };
    for (const roots of [[], [remote]]) {
      const api = capture();
      await executeTarget(resolveTarget("app", true, remote.uri, roots, undefined), api);
      assert.deepStrictEqual(api.calls, ["warn"]);
    }
  });
});

suite("Terminal launch", () => {
  test("Spawn failure is reported once", () => {
    const child = new ChildProcess();
    const errors: string[] = [];
    monitorLaunch(child, false, message => errors.push(message));
    child.emit("error", new Error("ENOENT"));
    child.emit("close", -2);
    assert.deepStrictEqual(errors, ["ENOENT"]);
  });

  test("Launcher diagnostics are bounded and include the last output", () => {
    const child = new ChildProcess();
    const stderr = new PassThrough();
    Object.defineProperty(child, "stderr", { value: stderr });
    const errors: string[] = [];
    monitorLaunch(child, true, message => errors.push(message));
    stderr.write("a".repeat(8192));
    child.emit("exit", 1);
    stderr.end("last");
    child.emit("close", 1);
    assert.deepStrictEqual(errors, ["exit code 1: " + "a".repeat(4092) + "last"]);
  });
});
