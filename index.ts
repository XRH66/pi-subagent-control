// starter-slice1/extensions/subagent-control/index.ts
// Subagent collaboration switch for Pi 1.10+ on Win11 x64: `/subagent-toggle [on|off|status]`, no LLM token cost.
// Also `/subagent-stop <run-id> [child-id]` (stopRun.ts), which the web page uses to stop one running subagent.
// The command name avoids colliding with pi-subagents's built-in `/subagents`.

import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { registerSessionToggle, type SessionToggleOptions } from "./sessionToggle.ts";
import { registerStopCommand } from "./stopRun.ts";

// spawn_session, spawn_subsession and dispatch_relay hand work to another session, which is the same thing to the user.
const SUBAGENT_TOOLS = new Set(["subagent", "subagents", "delegate_subagent", "spawn_subsession", "spawn_session", "dispatch_relay"]);

export function isSubagentTool(name: string): boolean {
  const n = name.trim().toLowerCase();
  return SUBAGENT_TOOLS.has(n) || n.startsWith("subagent_") || n.endsWith("__subagent");
}

export default function subagentControlExtension(pi: ExtensionAPI, options?: SessionToggleOptions) {
  registerStopCommand(pi);
  registerSessionToggle(
    pi,
    {
      extension: "subagent-control",
      entryType: "xh_subagent_toggle",
      statusKey: "xh_subagents",
      command: "subagent-toggle",
      description: "开启或关闭子智能体协作（含派出新会话），同时作为新会话的默认",
      label: "子智能体协作",
      matches: isSubagentTool,
      blockReason:
        "用户已关闭【子智能体协作】开关，已拦截派出子智能体或新会话。请在当前会话直接完成任务，或提示用户开启底部模型菜单中的「子智能体协作」。",
    },
    options,
  );
}
