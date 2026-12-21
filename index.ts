// starter-slice1/extensions/subagent-control/index.ts
// Real session-scoped subagent collaboration toggle for Pi 1.10+ on Win11 x64
// Controlled via `/subagent-toggle [on|off|status]` (unique name avoids colliding with pi-subagents's built-in `/subagents`).

import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";

const ENTRY_TYPE = "xh_subagent_toggle";
const SUBAGENT_TOOLS = new Set(["subagent", "spawn_subsession", "subagents", "delegate_subagent"]);

function isSubagentTool(name: string): boolean {
  const n = name.trim().toLowerCase();
  return SUBAGENT_TOOLS.has(n) || n.startsWith("subagent_") || n.endsWith("__subagent");
}

export default function subagentControlExtension(pi: ExtensionAPI) {
  let enabled = true;

  function restore(ctx: ExtensionContext): void {
    enabled = true;
    for (const entry of ctx.sessionManager.getBranch()) {
      if (entry.type === "custom" && entry.customType === ENTRY_TYPE && entry.data && typeof entry.data === "object") {
        const val = (entry.data as { enabled?: unknown }).enabled;
        if (typeof val === "boolean") enabled = val;
      }
    }
    ctx.ui?.setStatus?.("xh_subagents", enabled ? "子智能体: 开启" : "子智能体: 关闭");
  }

  pi.on("session_start", async (_event, ctx) => restore(ctx));
  pi.on("session_tree", async (_event, ctx) => restore(ctx));

  pi.registerCommand("subagent-toggle", {
    description: "开启或关闭当前会话的子智能体协作：/subagent-toggle [on|off|status]",
    handler: async (args, ctx) => {
      const arg = (args ?? "").trim().toLowerCase();
      if (arg === "" || arg === "status") {
        ctx.ui?.setStatus?.("xh_subagents", enabled ? "子智能体: 开启" : "子智能体: 关闭");
        return;
      }
      if (arg === "on" || arg === "enable" || arg === "true" || arg === "1") {
        enabled = true;
        pi.appendEntry(ENTRY_TYPE, { enabled: true, updatedAt: new Date().toISOString() });
        ctx.ui?.setStatus?.("xh_subagents", "子智能体: 开启");
        return;
      }
      if (arg === "off" || arg === "disable" || arg === "false" || arg === "0") {
        enabled = false;
        pi.appendEntry(ENTRY_TYPE, { enabled: false, updatedAt: new Date().toISOString() });
        ctx.ui?.setStatus?.("xh_subagents", "子智能体: 关闭");
        return;
      }
      ctx.ui?.notify?.(`不支持的参数「${arg}」，可选：/subagent-toggle on | off | status`, "warning");
    },
  });

  pi.on("tool_call", async (event) => {
    if (enabled) return undefined;
    const toolName = String(event.toolName ?? "");
    if (!isSubagentTool(toolName)) return undefined;
    return {
      block: true,
      reason:
        "当前会话已由用户关闭【子智能体协作】开关，已拦截子智能体派发。请在当前主会话直接完成任务，或提示用户开启底部模型菜单中的「子智能体协作」。",
    };
  });
}
