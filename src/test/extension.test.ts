import * as assert from "assert";
import * as vscode from "vscode";
import { getSpawnArgs } from "../extension";

suite("Extension Test Suite", () => {
  test("Extension should be present", () => {
    const ext = vscode.extensions.getExtension("kratschinski.external-terminal-button");
    assert.ok(ext, "Extension should be registered");
  });

  test("Command should be registered", async () => {
    const commands = await vscode.commands.getCommands(true);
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
    assert.strictEqual(config.get("alignment"), "left");
    assert.strictEqual(config.get("priority"), 0);
    assert.strictEqual(config.get("text"), "$(terminal) Ext Terminal");
    assert.strictEqual(config.get("openInFileDirectory"), false);
  });

  test("getSpawnArgs passes -d for Windows Terminal on Windows", () => {
    assert.deepStrictEqual(getSpawnArgs("win32", "wt.exe", "C:\\repo"), ["-d", "C:\\repo"]);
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
