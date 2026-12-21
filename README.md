# pi-subagent-control

> 按会话开关子代理协作。
>
> Session-scoped on/off switch for pi-subagents.

## 功能

- `/subagent-toggle [on | off | status]`：打开或关闭本会话的子代理工具，不消耗模型 token。
- 命令名特意避开 `pi-subagents` 自带的 `/subagents`。
- 开关状态写进会话记录，恢复会话时自动还原。

## 安装

```bash
pi install git:github.com/XRH66/pi-subagent-control
```

需要 Pi（`@earendil-works/pi-coding-agent`）1.10 或更高版本。在 Windows 11 x64 上开发与测试。
需要已安装 `pi-subagents`。

## 许可证

[MIT](LICENSE) © 2026 XRH66
