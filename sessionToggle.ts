// sessionToggle.ts — shared by cua-control and subagent-control, one identical copy each (tools/gateway/sharedCopies.test.mjs checks).
// An on/off switch for a group of tools. What the user picked in a session wins; a session without a choice follows the
// default in ~/.pi/agent/xh-config/<extension>.json ({ "values": { "enabled": bool } }), which the last switch also updates.
// The default is read when it is needed, so an open session and the web page (which reads the same file) always agree.

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";
import { lastSessionRecord, recordBeforeFork } from "./sessionRecord.ts";

export interface SessionToggleSpec {
  /** Folder name of the extension, also the name of its config file. */
  extension: string;
  entryType: string;
  statusKey: string;
  command: string;
  description: string;
  label: string;
  matches: (toolName: string) => boolean;
  blockReason: string;
}

export interface SessionToggleOptions {
  /** Override Pi's config folder (defaults to ~/.pi/agent). */
  agentRoot?: string;
}

/** permission-mode asks on this channel before it shows a confirm dialog, so nobody approves a call that is blocked anyway. */
export const TOOL_GATE_CHANNEL = "xh:tool-gate";

const ON = new Set(["on", "enable", "true", "1"]);
const OFF = new Set(["off", "disable", "false", "0"]);

type Json = Record<string, unknown>;
const isObject = (value: unknown): value is Json => !!value && typeof value === "object" && !Array.isArray(value);
const parseEnabled = (data: Json): boolean | null => (typeof data.enabled === "boolean" ? data.enabled : null);

function readConfig(file: string): Json {
  let text: string;
  try {
    text = fs.readFileSync(file, "utf8").replace(/^\ufeff/, "");
  } catch (err) {
    if ((err as NodeJS.ErrnoException)?.code === "ENOENT") return {};
    throw new Error(`${path.basename(file)} 读不了，没有改动`);
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error(`${path.basename(file)} 格式有错，没有改动`);
  }
  if (!isObject(parsed)) throw new Error(`${path.basename(file)} 最外层不是 { }，没有改动`);
  return parsed;
}

function readDefault(file: string): boolean {
  try {
    const { values } = readConfig(file);
    return isObject(values) ? (parseEnabled(values) ?? true) : true;
  } catch {
    return true;
  }
}

function writeDefault(file: string, enabled: boolean): void {
  if (readDefault(file) === enabled && fs.existsSync(file)) return;
  const config = readConfig(file);
  config.values = { ...(isObject(config.values) ? config.values : {}), enabled };
  config.updatedAt = Date.now();
  const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  try {
    fs.writeFileSync(tmp, JSON.stringify(config, null, 2) + "\n", "utf8");
    fs.renameSync(tmp, file);
  } finally {
    fs.rmSync(tmp, { force: true });
  }
}

export function registerSessionToggle(pi: ExtensionAPI, spec: SessionToggleSpec, options: SessionToggleOptions = {}): void {
  const file = path.join(options.agentRoot ?? path.join(os.homedir(), ".pi", "agent"), "xh-config", `${spec.extension}.json`);
  let chosen: boolean | null = null;
  let sessionId = "";

  const isEnabled = (): boolean => chosen ?? readDefault(file);
  const stateText = (enabled: boolean): string => `${spec.label}: ${enabled ? "开启" : "关闭"}`;
  const showStatus = (ctx: ExtensionContext): void => ctx.ui?.setStatus?.(spec.statusKey, stateText(isEnabled()));

  function remember(enabled: boolean): void {
    chosen = enabled;
    pi.appendEntry(spec.entryType, { enabled, updatedAt: new Date().toISOString() });
  }

  function restore(ctx: ExtensionContext): void {
    sessionId = ctx.sessionManager.getSessionId();
    chosen = lastSessionRecord(ctx, spec.entryType, parseEnabled);
    showStatus(ctx);
  }

  pi.on("session_start", async (event, ctx) => {
    restore(ctx);
    const inherited = recordBeforeFork(event, spec.entryType, parseEnabled);
    if (inherited !== null && inherited !== chosen) {
      remember(inherited);
      showStatus(ctx);
    }
  });
  pi.on("session_tree", async (_event, ctx) => restore(ctx));

  pi.registerCommand(spec.command, {
    description: `${spec.description}：/${spec.command} [on|off|status]`,
    handler: async (args, ctx) => {
      const arg = (args ?? "").trim().toLowerCase();
      if (arg === "" || arg === "status") {
        ctx.ui?.notify?.(`${stateText(isEnabled())}（${chosen === null ? "跟随新会话默认" : "本会话的选择"}）`, "info");
        return;
      }
      if (!ON.has(arg) && !OFF.has(arg)) {
        ctx.ui?.notify?.(`不支持的参数「${arg}」，可选：/${spec.command} on | off | status`, "warning");
        return;
      }
      const enabled = ON.has(arg);
      remember(enabled);
      showStatus(ctx);
      try {
        writeDefault(file, enabled);
      } catch (err) {
        const reason = err instanceof Error ? err.message : String(err);
        ctx.ui?.notify?.(`本会话已切换，但没能存为新会话的默认：${reason}`, "warning");
      }
    },
  });

  pi.on("tool_call", async (event) => {
    if (!spec.matches(String(event.toolName ?? "")) || isEnabled()) return undefined;
    return { block: true, reason: spec.blockReason };
  });

  // The query names its session, so sessions living in one process never answer for each other.
  const unsubscribe = pi.events?.on?.(TOOL_GATE_CHANNEL, (query) => {
    const q = query as { sessionId?: unknown; toolName?: unknown; reason?: string } | null;
    if (!q || q.reason || q.sessionId !== sessionId) return;
    if (spec.matches(String(q.toolName ?? "")) && !isEnabled()) q.reason = spec.blockReason;
  });
  pi.on("session_shutdown", async () => unsubscribe?.());
}
