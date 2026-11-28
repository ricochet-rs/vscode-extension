import * as assert from "node:assert/strict";
import * as vscode from "vscode";
import {
  RecordedUi,
  SERVERS,
  activate,
  calls,
  clearCalls,
  refreshProjects,
  reply,
  setServer,
} from "./helpers.js";

describe("Show Deployment Log", () => {
  let ui: RecordedUi;

  before(activate);

  beforeEach(async () => {
    await setServer("main");
    await refreshProjects();
    clearCalls();
    reply("server-list", JSON.stringify(SERVERS));
    ui = new RecordedUi().install();
  });

  afterEach(() => ui.dispose());

  it("reads the clicked deployment's logs from the configured server", async () => {
    reply("log", '{"line":"Installed 13 packages","timestamp":null,"stream":"stderr"}');

    await vscode.commands.executeCommand("ricochet.showDeploymentLog", {
      deployment: { id: "01JTESTDEPLOY0000000000000", status: "success", deployedAt: undefined },
    });

    assert.ok(
      calls().includes("-F json --server main log --deployment 01JTESTDEPLOY0000000000000"),
      `stub calls: ${calls().join(" | ")}`,
    );
  });
});
