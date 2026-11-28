import * as vscode from "vscode";

/**
 * The extension's log channel.
 *
 * `LogOutputChannel` is used rather than a plain output channel so the user's
 * configured log level applies and lines are timestamped by the host.
 */
let channel: vscode.LogOutputChannel | undefined;

export function createLog(): vscode.LogOutputChannel {
  channel = vscode.window.createOutputChannel("Ricochet", { log: true });
  return channel;
}

export function log(): vscode.LogOutputChannel {
  if (channel === undefined) {
    throw new Error("The log channel was used before activation.");
  }
  return channel;
}

/** The output of the last task run the user opened, kept apart from the extension's own log. */
let taskChannel: vscode.OutputChannel | undefined;

export function createTaskOutput(): vscode.OutputChannel {
  taskChannel = vscode.window.createOutputChannel("Ricochet Task Output", "log");
  return taskChannel;
}

export function taskOutput(): vscode.OutputChannel {
  if (taskChannel === undefined) {
    throw new Error("The task output channel was used before activation.");
  }
  return taskChannel;
}

/** The logs of the deployment being made or the last one the user opened, one at a time. */
let deployChannel: vscode.OutputChannel | undefined;

export function createDeployOutput(): vscode.OutputChannel {
  deployChannel = vscode.window.createOutputChannel("Ricochet Deploy", "log");
  return deployChannel;
}

export function deployOutput(): vscode.OutputChannel {
  if (deployChannel === undefined) {
    throw new Error("The deploy output channel was used before activation.");
  }
  return deployChannel;
}

/** `Nov 28, 9:15 AM` in the user's locale, for a header line. */
export function shortDate(value: Date): string {
  return value.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}
