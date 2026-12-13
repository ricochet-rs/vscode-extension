import * as assert from "node:assert/strict";
import { existsSync, mkdtempSync } from "node:fs";
import { platform, tmpdir } from "node:os";
import { join } from "node:path";
import * as vscode from "vscode";
import { installCommand } from "../../../src/cli/install.js";
import { RecordedUi, activate } from "./helpers.js";

describe("Install the ricochet CLI", () => {
  let ui: RecordedUi;

  before(activate);

  beforeEach(() => {
    ui = new RecordedUi().install();
  });

  afterEach(() => ui.dispose());

  it("runs the official installer in a terminal it shows", async () => {
    await vscode.commands.executeCommand("ricochet.installCli");

    const { shell, command } = installCommand(platform());
    assert.equal(ui.terminals.length, 1);
    const [terminal] = ui.terminals;
    assert.equal(terminal?.options.shellPath, shell);
    assert.equal(terminal?.shown, true);
    assert.deepEqual(terminal?.sent, [command]);
  });

  describe("when no CLI can be found", () => {
    const saved = { PATH: process.env.PATH, HOME: process.env.HOME };
    let cliPath: string | undefined;

    beforeEach(async () => {
      const config = vscode.workspace.getConfiguration("ricochet");
      cliPath = config.get<string>("cli.path");
      await config.update("cli.path", "", vscode.ConfigurationTarget.Global);
      process.env.PATH = "";
      process.env.HOME = mkdtempSync(join(tmpdir(), "no-cli-"));
    });

    afterEach(async () => {
      process.env.PATH = saved.PATH;
      process.env.HOME = saved.HOME;
      await vscode.workspace
        .getConfiguration("ricochet")
        .update("cli.path", cliPath, vscode.ConfigurationTarget.Global);
    });

    it("offers Install and Open Settings", async function () {
      if (
        ["/usr/local/bin", "/opt/homebrew/bin"].some((dir) => existsSync(join(dir, "ricochet")))
      ) {
        this.skip();
      }

      await vscode.commands.executeCommand("ricochet.openInBrowser");

      assert.deepEqual(ui.shown, [
        {
          level: "error",
          message:
            "Could not find the `ricochet` executable. Install it, or set `ricochet.cli.path` to its location.",
          items: ["Install", "Open Settings"],
          duringProgress: false,
        },
      ]);
    });
  });
});
