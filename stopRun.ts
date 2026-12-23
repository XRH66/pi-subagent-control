// stopRun.ts — `/subagent-stop <run-id> [child-id]`: stop one running subagent, no LLM token cost.
// pi-subagents ships `/subagents-stop`, but that writes a "Running subagent..." message into the conversation on every call
// and answers "done" even for an unknown id, so this asks its extension RPC instead and reports what really happened.

import { randomUUID } from "node:crypto";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";

const REQUEST = "subagents:rpc:v1:request";
const REPLY_PREFIX = "subagents:rpc:v1:reply:";
const REPLY_TIMEOUT_MS = 10_000;
const ID_PATTERN = /^[A-Za-z0-9_.:-]{1,256}$/;

type Reply = { success?: boolean; error?: { code?: string; message?: string } };
type Events = { on(channel: string, handler: (data: unknown) => void): unknown; emit(channel: string, data: unknown): void };

/** null: pi-subagents did not answer (not installed, or still loading). */
function call(events: Events, method: "stop" | "interrupt", params: Record<string, string>, timeoutMs: number): Promise<Reply | null> {
  return new Promise((resolve) => {
    const requestId = `xh-${randomUUID()}`;
    let unsubscribe: unknown;
    const finish = (reply: Reply | null): void => {
      clearTimeout(timer);
      if (typeof unsubscribe === "function") unsubscribe();
      resolve(reply);
    };
    const timer = setTimeout(() => finish(null), timeoutMs);
    unsubscribe = events.on(REPLY_PREFIX + requestId, (data) => finish(data && typeof data === "object" ? (data as Reply) : {}));
    events.emit(REQUEST, { version: 1, requestId, method, params, source: { extension: "subagent-control" } });
  });
}

/** Returns the reason in Chinese when nothing was stopped, null when the stop was accepted. */
export async function stopSubagentRun(events: Events, id: string, childId?: string, timeoutMs = REPLY_TIMEOUT_MS): Promise<string | null> {
  let reply = await call(events, "stop", childId === undefined ? { id } : { id, childId }, timeoutMs);
  // `stop` only knows runs with their own process. One that runs inside the current turn has none and is ended by `interrupt`.
  if (reply?.success !== true && reply?.error?.code === "not_found" && childId === undefined) reply = await call(events, "interrupt", { id }, timeoutMs);
  if (reply === null) return "子智能体插件没有回应";
  return reply.success === true ? null : "它可能已经结束，或不属于这个会话";
}

/** Run ids a finished `subagent` call reports: its own, and its children's when it ran a workflow. */
function reportedRunIds(details: unknown): string[] {
  const { runId, workflowChildren } = (details ?? {}) as { runId?: unknown; workflowChildren?: { children?: Array<{ runId?: unknown }> } };
  const children = Array.isArray(workflowChildren?.children) ? workflowChildren.children.map((child) => child?.runId) : [];
  return [runId, ...children].filter((value): value is string => typeof value === "string");
}

export function registerStopCommand(pi: ExtensionAPI): void {
  const stoppedByUser = new Set<string>();

  pi.registerCommand("subagent-stop", {
    description: "停止一个正在运行的子智能体：/subagent-stop <运行编号> [子项编号]",
    handler: async (args, ctx) => {
      const [id, childId, ...extra] = (args ?? "").trim().split(/\s+/).filter(Boolean);
      if (!id || extra.length > 0 || !ID_PATTERN.test(id) || (childId !== undefined && !ID_PATTERN.test(childId))) {
        ctx.ui?.notify?.("用法：/subagent-stop <运行编号> [子项编号]", "warning");
        return;
      }
      // Marked before asking: the call this run belongs to can return before the reply gets here.
      if (childId === undefined) stoppedByUser.add(id);
      const reason = await stopSubagentRun(pi.events as Events, id, childId);
      if (reason === null) return;
      stoppedByUser.delete(id);
      ctx.ui?.notify?.(`子智能体没有停下：${reason}`, "error");
    },
  });

  // Without this the model reads "paused after interrupt" as a fault and spends turns investigating or retrying.
  pi.on("tool_result", async (event) => {
    if (event.toolName !== "subagent" || stoppedByUser.size === 0) return undefined;
    const stopped = reportedRunIds(event.details).filter((id) => stoppedByUser.delete(id));
    if (stopped.length === 0) return undefined;
    const note = `【用户在界面上停掉了子智能体 ${stopped.join("、")}】这不是故障：不要排查、重试或恢复它。用已有的结果继续，或说明还差什么并等用户决定。`;
    return { content: [...event.content, { type: "text" as const, text: note }] };
  });
}
