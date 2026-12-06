import * as assert from "node:assert/strict";
import * as vscode from "vscode";
import { RecordedUi, SERVERS, activate, calls, clearCalls, reply } from "./helpers.js";

describe("Add Server", () => {
  let ui: RecordedUi;
  let restoreInputBox: () => void;
  const keyPrompts: string[] = [];

  before(activate);

  beforeEach(() => {
    clearCalls();
    keyPrompts.length = 0;
    reply("server-list", JSON.stringify(SERVERS));
    ui = new RecordedUi().install();

    const original = vscode.window.createInputBox;
    vscode.window.createInputBox = () => {
      const input = original();
      const show = input.show.bind(input);
      input.show = () => {
        keyPrompts.push(input.title ?? "");
        show();
        setTimeout(() => input.hide(), 0);
      };
      return input;
    };
    restoreInputBox = () => {
      vscode.window.createInputBox = original;
    };
  });

  afterEach(() => {
    restoreInputBox();
    ui.dispose();
  });

  it("starts the browser sign-in for the server it just added, with the key box open", async () => {
    ui.inputs.push("https://dev.example.com", "dev");

    await vscode.commands.executeCommand("ricochet.addServer");

    assert.ok(calls().includes("server add dev https://dev.example.com"));
    assert.ok(calls().includes("login --server dev"));
    assert.deepEqual(keyPrompts, ["Login to dev"]);
    assert.deepEqual(ui.shown, []);
  });
});
