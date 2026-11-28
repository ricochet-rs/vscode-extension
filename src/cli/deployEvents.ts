/**
 * The event stream `ricochet deploy --follow -F json` writes, one JSON object per line.
 *
 * A deploy reports `bundling`, then `uploading` at most once per percent, then the restore's
 * phase and log records until the deployment settles, and ends with `done` or a categorised `error`.
 */

import { CliError, type RunResult } from "./exec.js";

export type DeployEvent =
  | { readonly event: "bundling"; readonly files: number }
  | { readonly event: "uploading"; readonly bytesSent: number; readonly bytesTotal: number }
  | { readonly event: RestorePhase }
  | {
      readonly event: "done";
      readonly id: string | undefined;
      readonly deploymentId: string | undefined;
    }
  | {
      readonly event: "error";
      readonly kind: DeployFailureKind;
      readonly status: number | undefined;
      readonly message: string;
    };

/** `project` is a local problem, `rejected` a 4xx and `server` a 5xx; `auth` and `network` are what they say. */
export type DeployFailureKind = "project" | "auth" | "network" | "rejected" | "server";

const FAILURE_KINDS: readonly string[] = ["project", "auth", "network", "rejected", "server"];

/** The phase a deployment's restore is in, reported by a server that tracks it. */
export type RestorePhase = "queued" | "restoring" | "cancelling";

/** Reads one line of the stream, or undefined for a line that is not a known event. */
export function parseDeployEvent(line: string): DeployEvent | undefined {
  let raw: unknown;
  try {
    raw = JSON.parse(line);
  } catch {
    return undefined;
  }
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
    return undefined;
  }
  const record = raw as Record<string, unknown>;
  switch (record["event"]) {
    case "bundling":
      return typeof record["files"] === "number"
        ? { event: "bundling", files: record["files"] }
        : undefined;
    case "uploading": {
      const sent = record["bytes_sent"];
      const total = record["bytes_total"];
      return typeof sent === "number" && typeof total === "number"
        ? { event: "uploading", bytesSent: sent, bytesTotal: total }
        : undefined;
    }
    case "queued":
    case "restoring":
    case "cancelling":
      return { event: record["event"] };
    case "done":
      return {
        event: "done",
        id: text(record["id"]),
        deploymentId: text(record["deployment_id"]),
      };
    case "error": {
      const kind = record["kind"];
      const status = record["status"];
      return {
        event: "error",
        kind:
          typeof kind === "string" && FAILURE_KINDS.includes(kind)
            ? (kind as DeployFailureKind)
            : "project",
        status: typeof status === "number" ? status : undefined,
        message: text(record["message"]) ?? "The deploy failed.",
      };
    }
    default:
      return undefined;
  }
}

export type DeployProgressEvent = Exclude<DeployEvent, { event: "done" | "error" }>;

/** A deploy that ended in an `error` event, whose message is the CLI's own diagnosis. */
export class DeployError extends CliError {
  readonly kind: DeployFailureKind;
  readonly status: number | undefined;

  constructor(event: Extract<DeployEvent, { event: "error" }>, result: RunResult) {
    super(event.message, result);
    this.name = "DeployError";
    this.kind = event.kind;
    this.status = event.status;
  }

  /** The first line, since the rest is a hint such as which command to run, and the log keeps it. */
  override get summary(): string {
    return this.message.split("\n")[0]?.trim() || this.message;
  }
}

/** Whole percent of the upload sent, from 0 to 100. */
export function uploadPercent(event: { bytesSent: number; bytesTotal: number }): number {
  if (event.bytesTotal <= 0) {
    return 100;
  }
  return Math.min(100, Math.floor((event.bytesSent * 100) / event.bytesTotal));
}

function text(value: unknown): string | undefined {
  return typeof value === "string" ? value : undefined;
}
