# MindCastle · DSH 插件集

在 DeepSeek Harness 的「发现」中搜索和安装插件。复制下面的索引地址即可订阅。

```text
https://raw.githubusercontent.com/MindCastlePlayground/dsh-ability/main/index.json
```

1. 打开 **插件 → 实验性插件**，启用 **自定义插件索引**。
2. 进入 **发现 → 添加索引源**，粘贴上面的地址，点击 **添加**。已有其他索引时，从左上角的索引菜单进入 **管理索引源**。
3. 选中 **MindCastle 插件集**，搜索插件或按分类浏览。点击 **安装**，核对仓库、提交和目录后确认。

索引保存在当前配置中。Web 和 Desktop 分开使用时，各添加一次。支持 Git 索引的版本也可直接填写 [本仓库地址](https://github.com/MindCastlePlayground/dsh-ability)，默认分支的索引文件是 `index.json`。两种方式任选一种。

## 已订阅旧仓库的用户

主仓已由 `dsh-plugins` 更名为 `dsh-ability`。请在「发现」添加上方新地址。已有插件无需卸载。更新中心 0.2.1 起识别旧仓的固定 Git 安装，更新时改用新地址。若想立即换源，或更新中心本身仍来自旧仓，可用下方迁移技能保留原版本和提交。

## 已经装过本地包，怎样从「发现」更新？

添加索引后，原先用 `.tgz` 安装的插件可能只显示「有新版本」。DSH 要求现有安装和更新目标来自同一 Git 仓库、同一子目录，并固定到具体提交。

可以让宿主外的 Agent 使用 [DSH 插件索引迁移技能](skills/dsh-index-migrate/SKILL.md)。将 [整个技能目录](skills/dsh-index-migrate) 放入 Agent 的技能目录，保留其中的 `scripts`。也可以直接把下面的请求交给能读取 GitHub 仓库和本机文件的 Agent。

> 请使用 https://github.com/MindCastlePlayground/dsh-ability/tree/main/skills/dsh-index-migrate 检查我的 DSH Desktop。只预览哪些插件可以保留配置、同版本切换到 Git 索引，列出需要升级或改名的插件，先不要修改。

技能默认只读。确认迁移范围后，Agent 会先备份并隔离演练，再通过 DSH CLI 原地替换同名依赖。已改名插件需要单独切换。最新版显示「已安装」是正常的。

## 插件

点击插件名查看用法。版本链接指向原始发行页，可下载 `.tgz`，在 **插件 → 添加插件** 中选择本地文件安装。

| 插件 | 用途 | 版本 |
| --- | --- | --- |
| [插件更新中心](packages/dsh-update-center/README.md) | 批量检查、预下载、热更新与回退插件 | [0.2.0](https://github.com/MindCastlePlayground/dsh-ability/releases/tag/v0.2.0) |
| [会话工作台](packages/dsh-session-workbench/README.md) | 搜索历史对话、管理项目、跨会话交接任务 | [2.3.5](https://github.com/MindCastlePlayground/dsh-session-workbench/releases/tag/v2.3.5) |
| [InkMotion](packages/dsh-inkmotion/README.md) | 切换开屏和会话动效，使用 Inkline Duo 彩色等宽字体 | [0.6.1](https://github.com/MindCastlePlayground/dsh-ink-motion/releases/tag/v0.6.1) |
| [续航 · LongTurn](packages/dsh-longturn/README.md) | 在同一轮执行长任务，中途调整要求、复核结果或恢复监控 | [0.15.0-hub.3](https://github.com/MindCastlePlayground/dsh-long-turn/releases/tag/v0.15.0-hub.3) |
| [Stop That Shit](packages/stop-that-shit-dsh/README.md) | 约束工具的写入范围，用 `/sts` 查看拦截原因 | [0.3.1-hub.3](https://github.com/MindCastlePlayground/dsh-stop-that-shit/releases/tag/v0.3.1-hub.3) |
| [SSE Agent](packages/dsh-sse-agent/README.md) | 把流式 Agent 接入 DSH 的会话、模式和模型菜单 | [0.5.1](https://github.com/MindCastlePlayground/dsh-sse-agent/releases/tag/v0.5.1) |
| [AAA · ACP 接入](packages/dsh-acp-bridge/README.md) | 在设置中连接本机 ACP 程序，在对话中切换后端 | [0.10.0](https://github.com/MindCastlePlayground/aaa-dsh-releases/releases/tag/v0.10.0) |

### 从旧版切换

- **InkMotion 和续航** 先停用对应的旧包 `dsh-display` 或 `dsh-persistent-mode`，再从「发现」安装新包。InkMotion 会保留已有的动效和字体设置。
- **会话工作台** 已整合会话管理和搜索。使用旧版独立插件时，请先停用它们。
- **AAA** 请等正在进行的 ACP 对话结束。从 0.8.0 或更早版本升级时，先停用旧版再安装。

## 安装来源

这是第三方索引。插件以本机用户的权限运行，安装前请确认信任来源。每个版本都指向本仓库的一个固定 Git 提交和 `packages/<包名>` 目录。安装需要能访问 GitHub，工作台还会安装 Mermaid 依赖。

安装目录取自各项目公开发行的文件，保留随包说明和许可。工作台和 InkMotion 使用包内已构建的文件，安装副本移除了发布前的 `prepack` 命令。SSE Agent 的命令行入口保留可执行权限。原始压缩包可从上表的发行页获取。

[查看索引文件](index.json) · [DSH 插件索引使用说明](https://github.com/deepseek-ai/deepseek-harness/blob/master/docs/user/guide/plugin-market.zh.md)
