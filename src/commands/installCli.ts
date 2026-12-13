import * as vscode from "vscode";
import { platform } from "node:os";
import type { CliNotFoundError } from "../cli/binary.js";
import { installCommand } from "../cli/install.js";

/** Runs the official installer in a terminal, so the user sees every step it takes. */
export function installCli(): void {
  const { shell, command } = installCommand(platform());
  const terminal = vscode.window.createTerminal({
    name: "Install ricochet CLI",
    ...(shell === undefined ? {} : { shellPath: shell }),
  });
  terminal.show();
  terminal.sendText(command);
}

/** Tells the user the CLI is missing and offers to install it or point the setting at it. */
export async function showCliNotFound(error: CliNotFoundError): Promise<void> {
  const choice = await vscode.window.showErrorMessage(error.message, "Install", "Open Settings");
  if (choice === "Install") {
    installCli();
  } else if (choice === "Open Settings") {
    await vscode.commands.executeCommand("workbench.action.openSettings", "ricochet.cli.path");
  }
}
