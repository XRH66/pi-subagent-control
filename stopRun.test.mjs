// starter-slice1/extensions/subagent-control/stopRun.test.mjs
// /subagent-stop 对着假的 pi-subagents 接口跑。Run: node --test starter-slice1/extensions/subagent-control/stopRun.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { registerStopCommand, stopSubagentRun } from "./stopRun.ts";

/** answers: 方法名 -> 回复；没列出的方法不回应。 */
function setup(answers) {
  const bus = new EventEmitter();
  const events = { on: (name, fn) => { bus.on(name, fn); return () => bus.off(name, fn); }, emit: (name, data) => bus.emit(name, data) };
  const calls = [];
  events.on("subagents:rpc:v1:request", async (request) => {
    calls.push([request.method, request.params]);
    if (answers[request.method]) events.emit("subagents:rpc:v1:reply:" + request.requestId, answers[request.method]);
  });
  const handlers = new Map();
  let command;
  registerStopCommand({ events, registerCommand: (_name, spec) => { command = spec; }, on: (name, fn) => handlers.set(name, fn) });
  const notices = [];
  return {
    bus, events, calls, notices,
    stop: (args) => command.handler(args, { ui: { notify: (message, level) => notices.push([message, level]) } }),
    result: (details, toolName = "subagent") => handlers.get("tool_result")({ toolName, details, content: [{ type: "text", text: "原文" }] }),
  };
}
const OK = { success: true };
const fail = (code) => ({ success: false, error: { code, message: "english" } });

test("有自己进程的运行直接停，成功时不打扰", async () => {
  const s = setup({ stop: OK });
  await s.stop("run-1 a");
  assert.deepEqual(s.calls, [["stop", { id: "run-1", childId: "a" }]]);
  assert.deepEqual(s.notices, []);
});

test("跑在这一轮里的没有自己的进程，改用中断", async () => {
  const s = setup({ stop: fail("not_found"), interrupt: OK });
  await s.stop("run-1");
  assert.deepEqual(s.calls.map(([method]) => method), ["stop", "interrupt"]);
  assert.deepEqual(s.notices, []);
});

test("停子项失败时不会退成停整个运行", async () => {
  const s = setup({ stop: fail("not_found"), interrupt: OK });
  await s.stop("run-1 a");
  assert.deepEqual(s.calls.map(([method]) => method), ["stop"]);
  assert.equal(s.notices.length, 1);
});

test("没停下要用中文说出来，不漏英文原文", async () => {
  const s = setup({ stop: fail("invalid_state") });
  await s.stop("run-1");
  assert.deepEqual(s.notices, [["子智能体没有停下：它可能已经结束，或不属于这个会话", "error"]]);
});

test("插件没有回应时按时放弃，并且不留监听", async () => {
  const s = setup({});
  assert.equal(await stopSubagentRun(s.events, "run-1", undefined, 20), "子智能体插件没有回应");
  assert.deepEqual(s.bus.eventNames(), ["subagents:rpc:v1:request"]);
});

test("编号不合规就不发请求", async () => {
  const s = setup({ stop: OK });
  for (const args of ["", "a b c", "../x", "a|b"]) await s.stop(args);
  assert.deepEqual(s.calls, []);
  assert.equal(s.notices.length, 4);
});

test("用户停掉的，结果里告诉模型不用排查；别的结果不动", async () => {
  const s = setup({ stop: OK });
  await s.stop("child-2");
  assert.equal(await s.result({ runId: "other" }), undefined);
  assert.equal(await s.result({ runId: "child-2" }, "bash"), undefined);
  const changed = await s.result({ runId: "flow", workflowChildren: { children: [{ runId: "child-1" }, { runId: "child-2" }] } });
  assert.equal(changed.content[0].text, "原文");
  assert.match(changed.content[1].text, /用户在界面上停掉了子智能体 child-2/);
  assert.equal(await s.result({ runId: "child-2" }), undefined, "只说一次");
});

test("没停下的不会被说成用户停的", async () => {
  const s = setup({ stop: fail("invalid_state") });
  await s.stop("run-1");
  assert.equal(await s.result({ runId: "run-1" }), undefined);
});
