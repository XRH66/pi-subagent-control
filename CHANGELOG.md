# 更新记录

## [1.1.0] - 2026-12-22

- 回到更早的消息或从那里分叉后，沿用本会话最后一次的选择，不再悄悄恢复默认。
- 最后一次切换同时存为新会话的默认（`~/.pi/agent/xh-config/subagent-control.json`）；没单独选过的会话跟着默认走。
- 关闭后同时拦下 `spawn_session` 和 `dispatch_relay`。
- `/subagent-toggle status` 用通知显示当前状态。

## [1.0.0] - 2026-12-20

- 首次公开发布。
