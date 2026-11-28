/**
 * Command registration.
 *
 * Commands are thin: they resolve the target, call the client, and report. Anything worth
 * testing lives in the layers below.
 */

import * as vscode from "vscode";
import { basename, join, relative, sep } from "node:path";
import { RicochetClient, type LogOptions, type Server } from "../cli/client.js";
import { CancelledError, CliError } from "../cli/exec.js";
import { describeTaskRun } from "../cli/taskRun.js";
import { formatLogRecord } from "../cli/logRecords.js";
import { CliNotFoundError } from "../cli/binary.js";
import { clientOptions, serverUrl } from "../config.js";
import { deploy } from "./deploy.js";
import { credentialsUrl, deploymentUrl, itemKind, itemUrl } from "../project/config.js";
import {
  CONFIG_FILENAME,
  displayPath,
  type Project,
  type Workspace,
} from "../project/workspace.js";
import type { BundleView } from "../views/bundleView.js";
import type { DeploymentItem, DeploymentsView } from "../views/deploymentsView.js";
import type { ServerItem, ServersView } from "../views/serversView.js";
import { deployOutput, log, shortDate, taskOutput } from "../ui/log.js";
import {
  ACCESS_TYPES,
  CONTENT_TYPES,
  CONTENT_TYPE_LABELS,
  CONTENT_TYPE_NAMES,
  LOCKFILE_COMMANDS,
  PACKAGE_FILE_FOR,
} from "../toml/schema.js";
import { TomlDocument } from "../toml/document.js";
import { canBeEntrypoint } from "../toml/validate.js";

export interface Views {
  readonly bundle: BundleView;
  readonly deployments: DeploymentsView;
  readonly servers: ServersView;
}

export function registerCommands(
  context: vscode.ExtensionContext,
  workspace: Workspace,
  views: Views,
): void {
  const register = (id: string, handler: (...args: never[]) => unknown): void => {
    context.subscriptions.push(vscode.commands.registerCommand(id, handler));
  };

  register("ricochet.deploy", () => guard(() => deploy(workspace)));
  register("ricochet.refresh", async () => {
    await workspace.refresh();
    views.bundle.refresh();
    views.deployments.refresh();
    views.servers.refresh();
  });
  register("ricochet.showLog", () => log().show());
  register("ricochet.openConfig", async () => {
    const project = workspace.activeProject;
    if (project !== undefined) {
      await vscode.window.showTextDocument(project.uri);
    }
  });
  register("ricochet.createConfig", () => guard(() => createConfig(workspace)));
  register("ricochet.changeContentType", () => guard(() => changeContentType(workspace)));
  register("ricochet.changeEntrypoint", () => guard(() => changeEntrypoint(workspace)));
  register("ricochet.copyLockfileCommand", async () => {
    const packages = workspace.activeProject?.config.packages;
    const hint = packages === undefined ? undefined : LOCKFILE_COMMANDS[packages];
    if (hint === undefined) {
      return;
    }
    await vscode.env.clipboard.writeText(hint.command);
    void vscode.window.showInformationMessage(
      `Copied \`${hint.command}\`. Run it in ${hint.where} to create ${packages}.`,
    );
  });
  register("ricochet.selectProject", () => selectProject(workspace));
  register("ricochet.invokeTask", () => guard(() => invokeTask(workspace)));
  register("ricochet.openInBrowser", () => guard(() => openInBrowser(workspace)));
  register("ricochet.openDeployment", (item: DeploymentItem) =>
    guard(() => openDeployment(workspace, item)),
  );
  register("ricochet.showDeploymentLog", (item: DeploymentItem) =>
    guard(() => showDeploymentLog(workspace, item)),
  );
  register("ricochet.addServer", () => guard(() => addServer(views)));
  register("ricochet.login", (item?: ServerItem) => guard(() => login(views, item)));
  register("ricochet.setDefaultServer", (item: ServerItem) =>
    guard(() => setDefaultServer(views, item)),
  );
  register("ricochet.forgetServer", (item: ServerItem) => guard(() => forgetServer(views, item)));
  register("ricochet.logout", (item: ServerItem) => guard(() => logout(views, item)));
}

async function changeContentType(workspace: Workspace): Promise<void> {
  const project = workspace.activeProject;
  if (project === undefined) {
    return;
  }
  const current = project.config.contentType;
  const languages = [
    ["r", "R"],
    ["julia", "Julia"],
    ["python", "Python"],
  ] as const;
  const items = languages.flatMap(([language, heading]) =>
    [false, true].flatMap((task): Array<vscode.QuickPickItem & { type?: string }> => [
      { label: `${heading} ${task ? "tasks" : "apps"}`, kind: vscode.QuickPickItemKind.Separator },
      ...CONTENT_TYPE_NAMES.filter(
        (type) => CONTENT_TYPES[type]?.language === language && CONTENT_TYPES[type]?.task === task,
      )
        .map((type) => ({
          label: CONTENT_TYPE_LABELS[type] ?? type,
          description: type === current ? `${type} · current` : type,
          type,
        }))
        .sort((a, b) => a.label.localeCompare(b.label)),
    ]),
  );
  const picked = await vscode.window.showQuickPick(items, { title: "Content type" });
  if (picked?.type === undefined || picked.type === current) {
    return;
  }

  const changes: Array<[string, string]> = [["content.content_type", picked.type]];
  const language = CONTENT_TYPES[picked.type]?.language;
  if (language !== undefined && language !== project.config.language) {
    changes.push(["language.name", language], ["language.packages", PACKAGE_FILE_FOR[language]]);
  }
  await setValues(workspace, project, changes);
}

/** Offers the project's files that the content type accepts as its entrypoint, top-level ones first. */
async function changeEntrypoint(workspace: Workspace): Promise<void> {
  const project = workspace.activeProject;
  if (project === undefined) {
    return;
  }
  const { contentType, entrypoint: current } = project.config;
  const spec = contentType === undefined ? undefined : CONTENT_TYPES[contentType];
  if (spec === undefined) {
    void vscode.window.showWarningMessage("Set the content type before the entrypoint.");
    return;
  }
  const files = await vscode.workspace.findFiles(
    new vscode.RelativePattern(project.directory, "**/*"),
    "**/{.*,node_modules,renv,venv,__pycache__}/**",
  );
  const paths = files
    .map((uri) => relative(project.directory, uri.fsPath).split(sep).join("/"))
    .filter((path) => canBeEntrypoint(spec, path))
    .sort((a, b) => a.split("/").length - b.split("/").length || a.localeCompare(b));
  if (paths.length === 0) {
    void vscode.window.showWarningMessage(
      `No file in ${displayPath(project.directory)} can be the entrypoint of \`${contentType}\`.`,
    );
    return;
  }
  const picked = await vscode.window.showQuickPick(
    paths.map((path) => ({ label: path, description: path === current ? "current" : "" })),
    { title: "Entrypoint" },
  );
  if (picked === undefined || picked.label === current) {
    return;
  }
  await setValues(workspace, project, [["content.entrypoint", picked.label]]);
}

/** Replaces each value in `_ricochet.toml`, leaving the rest of the file as written. */
async function setValues(
  workspace: Workspace,
  project: Project,
  changes: ReadonlyArray<[string, string]>,
): Promise<void> {
  let text = new TextDecoder().decode(await vscode.workspace.fs.readFile(project.uri));
  for (const [path, value] of changes) {
    const entry = TomlDocument.parse(text).entry(path);
    if (entry === undefined) {
      void vscode.window.showWarningMessage(`_ricochet.toml has no \`${path}\` to change.`);
      return;
    }
    text =
      text.slice(0, entry.valueSpan.start) +
      JSON.stringify(value) +
      text.slice(entry.valueSpan.end);
  }
  await vscode.workspace.fs.writeFile(project.uri, new TextEncoder().encode(text));
  await workspace.refresh();
}

async function invokeTask(workspace: Workspace): Promise<void> {
  const project = workspace.activeProject;
  if (project === undefined || project.config.id === undefined) {
    void vscode.window.showWarningMessage("Deploy this item before running it.");
    return;
  }
  if (itemKind(project.config) !== "task") {
    void vscode.window.showWarningMessage(
      `\`${project.config.contentType ?? "This item"}\` is served rather than invoked.`,
    );
    return;
  }

  const id = project.config.id;
  const name = project.config.name ?? "Task";
  const client = RicochetClient.create(clientOptions(project.uri));
  const output = taskOutput();
  output.clear();
  output.appendLine(`Running ${name}, ${shortDate(new Date())}`);
  output.show(true);
  const run = await vscode.window.withProgress(
    {
      location: vscode.ProgressLocation.Notification,
      title: `Running ${name}`,
      cancellable: true,
    },
    async (_progress, token) => {
      const controller = new AbortController();
      token.onCancellationRequested(() => controller.abort());
      try {
        return await client.runTask(id, {
          cwd: project.directory,
          signal: controller.signal,
          onRecord: (record) => output.appendLine(formatLogRecord(record, { stream: false })),
        });
      } catch (error) {
        if (error instanceof CancelledError) {
          return undefined;
        }
        output.appendLine(
          "The run could not be followed to its end. The Ricochet log has the details.",
        );
        throw error;
      }
    },
  );
  if (run === undefined) {
    output.appendLine("Stopped following the run. It continues on the server.");
    void vscode.window.showInformationMessage(
      `Stopped waiting for ${name}. The run continues on the server.`,
    );
    return;
  }

  const outcome = describeTaskRun(name, run);
  output.appendLine(`Run ${run.id}: ${outcome.message}`);
  log().info(`Task run ${run.id}: ${run.status}`);
  const url = await serverUrl(project.uri);
  const openable = url !== undefined ? ["Open in Browser"] : [];
  const show =
    outcome.level === "error"
      ? vscode.window.showErrorMessage
      : outcome.level === "warning"
        ? vscode.window.showWarningMessage
        : vscode.window.showInformationMessage;
  const action = await show(outcome.message, "Show Output", ...openable);
  if (action === "Show Output") {
    output.show();
  }
  if (action === "Open in Browser" && url !== undefined) {
    const target = itemUrl(url, project.config);
    if (target !== undefined) {
      await vscode.env.openExternal(vscode.Uri.parse(target));
    }
  }
}

/** Replays a deployment's logs into the deploy channel, replacing whatever it showed. */
async function showDeploymentLog(workspace: Workspace, item: DeploymentItem): Promise<void> {
  const project = workspace.activeProject;
  if (project === undefined) {
    return;
  }
  const { deployment } = item;
  const name = project.config.name ?? project.label;
  const when = deployment.deployedAt === undefined ? "" : `, ${shortDate(deployment.deployedAt)}`;
  const client = RicochetClient.create(clientOptions(project.uri));
  await replayLog({
    output: deployOutput(),
    header: `${name}, deployment ${deployment.id}${when}`,
    title: `Loading the logs of deployment ${deployment.id}`,
    empty: "This deployment has no logs.",
    read: (options) => client.deploymentLog(deployment.id, options),
  });
}

interface Replay {
  readonly output: vscode.OutputChannel;
  readonly header: string;
  readonly title: string;
  readonly empty: string;
  readonly read: (options: LogOptions) => Promise<void>;
}

async function replayLog({ output, header, title, empty, read }: Replay): Promise<void> {
  output.clear();
  output.appendLine(header);
  output.show(true);
  let lines = 0;
  const finished = await vscode.window.withProgress(
    { location: vscode.ProgressLocation.Notification, title, cancellable: true },
    async (_progress, token) => {
      const controller = new AbortController();
      token.onCancellationRequested(() => controller.abort());
      try {
        await read({
          signal: controller.signal,
          onRecord: (record) => {
            output.appendLine(formatLogRecord(record, { stream: false }));
            lines += 1;
          },
        });
        return true;
      } catch (error) {
        if (error instanceof CancelledError) {
          return false;
        }
        throw error;
      }
    },
  );
  if (!finished) {
    output.appendLine("Stopped loading the output.");
  } else if (lines === 0) {
    output.appendLine(empty);
  }
}

async function openInBrowser(workspace: Workspace): Promise<void> {
  const project = workspace.activeProject;
  if (project === undefined || project.config.id === undefined) {
    void vscode.window.showWarningMessage("This item has no content ID yet. Deploy it first.");
    return;
  }
  const url = await serverUrl(project.uri);
  if (url === undefined) {
    void vscode.window.showWarningMessage(
      "No server URL is known. Set `ricochet.server`, or set a default server.",
    );
    return;
  }
  const target = itemUrl(url, project.config);
  if (target !== undefined) {
    await vscode.env.openExternal(vscode.Uri.parse(target));
  }
}

async function openDeployment(workspace: Workspace, item: DeploymentItem): Promise<void> {
  const project = workspace.activeProject;
  const url = project === undefined ? undefined : await serverUrl(project.uri);
  if (url === undefined) {
    void vscode.window.showWarningMessage(
      "No server URL is known. Set `ricochet.server`, or set a default server.",
    );
    return;
  }
  await vscode.env.openExternal(vscode.Uri.parse(deploymentUrl(url, item.deployment.id)));
}

async function selectProject(workspace: Workspace): Promise<void> {
  const picks = workspace.all.map((project) => ({
    label: project.label,
    description: displayPath(project.directory),
    project,
  }));
  const chosen = await vscode.window.showQuickPick(picks, { title: "Select the active project" });
  if (chosen !== undefined) {
    workspace.setActive(chosen.project.uri);
  }
}

/** Writes `_ricochet.toml` with `ricochet init`, offering the entrypoints `ricochet detect` finds. */
async function createConfig(workspace: Workspace): Promise<void> {
  const folder = vscode.workspace.workspaceFolders?.[0];
  if (folder === undefined) {
    void vscode.window.showWarningMessage("Open a folder first.");
    return;
  }
  const directory = folder.uri.fsPath;
  const target = vscode.Uri.file(join(directory, CONFIG_FILENAME));
  try {
    await vscode.workspace.fs.stat(target);
    void vscode.window.showWarningMessage(`${CONFIG_FILENAME} already exists.`);
    await vscode.window.showTextDocument(target);
    return;
  } catch {
    // Not existing is the expected path.
  }

  const client = RicochetClient.create(clientOptions(folder.uri));
  const candidates = await vscode.window.withProgress(
    { location: vscode.ProgressLocation.Window, title: "Looking for deployable content" },
    () => client.detect(directory),
  );
  if (candidates.length === 0) {
    void vscode.window.showWarningMessage(
      `No deployable content was found in ${folder.name}. Add an entrypoint, such as \`app.R\`, \`app.py\` or \`report.qmd\`, and try again.`,
    );
    return;
  }

  const title = `Create ${CONFIG_FILENAME}`;
  const entry = await vscode.window.showQuickPick(
    candidates.map((candidate) => ({
      label: candidate.path,
      description: candidate.contentType,
      candidate,
    })),
    { title, placeHolder: "Entrypoint to deploy" },
  );
  if (entry === undefined) {
    return;
  }
  const name = await vscode.window.showInputBox({
    title,
    prompt: "Item name",
    value: basename(directory),
    validateInput: (value) => (value.trim().length > 0 ? undefined : "A name is required"),
  });
  if (name === undefined) {
    return;
  }
  const access = await vscode.window.showQuickPick([...ACCESS_TYPES], {
    title,
    placeHolder: "Who can open the item",
  });
  if (access === undefined) {
    return;
  }

  await vscode.window.withProgress(
    { location: vscode.ProgressLocation.Window, title: `Writing ${CONFIG_FILENAME}` },
    () =>
      client.init(directory, {
        contentType: entry.candidate.contentType,
        entrypoint: entry.candidate.path,
        name: name.trim(),
        accessType: access,
      }),
  );
  await workspace.refresh();
  await vscode.window.showTextDocument(target);
}

async function addServer(views: Views): Promise<void> {
  const url = await vscode.window.showInputBox({
    title: "Add a Ricochet server",
    prompt: "Server URL",
    placeHolder: "https://ricochet.example.com",
    validateInput: (value) =>
      /^https?:\/\/\S+$/.test(value.trim())
        ? undefined
        : "The URL must start with http:// or https://",
  });
  if (url === undefined) {
    return;
  }
  const name = await vscode.window.showInputBox({
    title: "Add a Ricochet server",
    prompt: "Profile name",
    value: defaultProfileName(url),
    validateInput: (value) => (value.trim().length > 0 ? undefined : "A profile name is required"),
  });
  if (name === undefined) {
    return;
  }
  await RicochetClient.create(clientOptions()).addServer(name.trim(), url.trim());
  views.servers.refresh();
  void vscode.window.showInformationMessage(`Added \`${name.trim()}\`. Sign in to deploy to it.`);
}

/** What the key prompt resolves with when the browser sign-in finished instead. */
const SIGNED_IN = Symbol("signed in");

/**
 * Sign in through the browser, with the paste-a-key box open the whole time.
 *
 * The CLI cannot tell when the browser never calls back, so the box lets you paste a key at
 * any point. In a remote window only the box is shown, since the CLI's `localhost` callback
 * is on the wrong machine there.
 */
async function login(views: Views, item?: ServerItem): Promise<void> {
  const client = RicochetClient.create(clientOptions());
  const target = item?.server ?? (await deployTarget(client)) ?? (await pickServer(client));
  if (target === undefined) {
    return;
  }
  const controller = new AbortController();
  const browser =
    vscode.env.remoteName === undefined
      ? client.loginInBrowser(target.name, { signal: controller.signal })
      : undefined;
  const answer = await promptForKey(target, browser);
  controller.abort();
  if (answer === undefined) {
    return;
  }
  if (answer !== SIGNED_IN) {
    await client.loginWithKey(target.name, answer);
  }
  views.servers.refresh();
  void vscode.window.showInformationMessage(`Signed in to \`${target.name}\`.`);
}

/**
 * Asks for an API key while `browser` runs, resolving `SIGNED_IN` when it finishes first and
 * undefined when the box is dismissed. A failed browser sign-in leaves the box open with its error.
 */
async function promptForKey(
  target: { name: string; url: string },
  browser?: Promise<void>,
): Promise<string | typeof SIGNED_IN | undefined> {
  const page = credentialsUrl(target.url);
  const openPage: vscode.QuickInputButton = {
    iconPath: new vscode.ThemeIcon("link-external"),
    tooltip: "Open the page that creates an API key",
  };
  const input = vscode.window.createInputBox();
  input.title = `Login to ${target.name}`;
  input.prompt =
    browser !== undefined
      ? `Finish signing in in your browser, or paste an API key from ${page ?? target.url}.`
      : page === undefined
        ? `Paste an API key from ${target.url}`
        : `Paste an API key from ${page}. The button above opens that page.`;
  input.password = true;
  input.placeholder = "rico_...";
  input.ignoreFocusOut = true;
  input.buttons = page === undefined ? [] : [openPage];

  return new Promise<string | typeof SIGNED_IN | undefined>((resolve) => {
    let answer: string | typeof SIGNED_IN | undefined;
    let closed = false;
    browser?.then(
      () => {
        if (!closed) {
          answer = SIGNED_IN;
          input.hide();
        }
      },
      (error: unknown) => {
        if (closed || error instanceof CancelledError) {
          return;
        }
        const reason =
          error instanceof CliError
            ? error.summary.replace(/^Error:\s*/, "")
            : error instanceof Error
              ? error.message
              : String(error);
        input.validationMessage = `Browser sign-in failed: ${reason} Paste an API key instead.`;
      },
    );
    input.onDidTriggerButton(() => {
      if (page !== undefined) {
        void vscode.env.openExternal(vscode.Uri.parse(page));
      }
    });
    input.onDidChangeValue((value) => {
      input.validationMessage = value.trim().length > 0 ? undefined : "A key is required";
    });
    input.onDidAccept(() => {
      if (input.value.trim().length === 0) {
        input.validationMessage = "A key is required";
        return;
      }
      answer = input.value.trim();
      input.hide();
    });
    input.onDidHide(() => {
      closed = true;
      input.dispose();
      resolve(answer);
    });
    input.show();
  });
}

async function setDefaultServer(views: Views, item: ServerItem): Promise<void> {
  await RicochetClient.create(clientOptions()).setDefaultServer(item.server.name);
  views.servers.refresh();
}

async function forgetServer(views: Views, item: ServerItem): Promise<void> {
  const answer = await vscode.window.showWarningMessage(
    `Forget ${item.server.name}?`,
    { modal: true, detail: `This removes ${item.server.url} and its stored key from the CLI.` },
    "Forget",
  );
  if (answer !== "Forget") {
    return;
  }
  await RicochetClient.create(clientOptions()).removeServer(item.server.name);
  views.servers.refresh();
}

async function logout(views: Views, item: ServerItem): Promise<void> {
  await RicochetClient.create(clientOptions()).logout(item.server.name);
  views.servers.refresh();
  void vscode.window.showInformationMessage(`Signed out of ${item.server.name}.`);
}

/** The server commands go to: the `ricochet.server` profile or URL, else the CLI's default. */
async function deployTarget(client: RicochetClient): Promise<Server | undefined> {
  const setting = vscode.workspace.getConfiguration("ricochet").get<string>("server", "").trim();
  const bare = (url: string): string => url.replace(/\/+$/, "");
  const servers = await client.servers();
  return setting.length === 0
    ? servers.find((server) => server.isDefault)
    : servers.find((server) => server.name === setting || bare(server.url) === bare(setting));
}

async function pickServer(
  client: RicochetClient,
): Promise<{ name: string; url: string } | undefined> {
  const servers = await client.servers();
  if (servers.length === 0) {
    void vscode.window.showWarningMessage("Add a server first.");
    return undefined;
  }
  const chosen = await vscode.window.showQuickPick(
    servers.map((server) => ({ label: server.name, description: server.url, server })),
    { title: "Select a server" },
  );
  return chosen?.server;
}

function defaultProfileName(url: string): string {
  try {
    return new URL(url).hostname.split(".")[0] ?? "ricochet";
  } catch {
    return "ricochet";
  }
}

/** Turns the errors every command shares into one notification path. */
async function guard(action: () => Promise<void>): Promise<void> {
  try {
    await action();
  } catch (error) {
    if (error instanceof CliNotFoundError) {
      const choice = await vscode.window.showErrorMessage(error.message, "Open Settings");
      if (choice === "Open Settings") {
        await vscode.commands.executeCommand("workbench.action.openSettings", "ricochet.cli.path");
      }
      return;
    }
    const message =
      error instanceof CliError
        ? error.summary
        : error instanceof Error
          ? error.message
          : String(error);
    log().error(message);
    const choice = await vscode.window.showErrorMessage(message, "Show Log");
    if (choice === "Show Log") {
      log().show();
    }
  }
}
