# pi-subagent-control

> 按会话开关子代理协作。
>
> Session-scoped on/off switch for pi-subagents.

## 功能

- `/subagent-toggle [on | off | status]`：打开或关闭子代理工具（含派出新会话的 `spawn_session`、`dispatch_relay`），不消耗模型 token。
- 命令名特意避开 `pi-subagents` 自带的 `/subagents`。
- 开关状态写进会话记录，恢复会话、回到更早的消息、分叉时都保持。
- 最后一次切换同时存为新会话的默认，没单独选过的会话跟着默认走。

## 安装

```bash
pi install git:github.com/XRH66/pi-subagent-control
```

更新：`pi update git:github.com/XRH66/pi-subagent-control`。改动见 [CHANGELOG.md](CHANGELOG.md)。

需要 Pi（`@earendil-works/pi-coding-agent`）1.10 或更高版本。在 Windows 11 x64 上开发与测试。
需要已安装 `pi-subagents`。

## 许可证

[MIT](LICENSE) © 2026 XRH66
