# Stop That Shit for DSH

[下载安装包](https://github.com/MindCastlePlayground/dsh-stop-that-shit/releases/latest) · [上游项目](https://github.com/lennney/stop-that-shit) · [MIT 许可](LICENSE)

这是 [Stop That Shit](https://github.com/lennney/stop-that-shit) 的非官方 DeepSeek Harness 适配版。可以让审查任务保持只读，限制可修改的文件，并在对话中查看工具调用被拦截的原因。支持 DSH Desktop 和 Web，内置 Guard、`stop-that-shit` 和 `stss` 两份技能。

## 安装

在 Desktop 的 **插件 → 添加插件** 中输入以下地址，或从 [Releases](https://github.com/MindCastlePlayground/dsh-stop-that-shit/releases) 下载 `.tgz` 包并添加本地文件。

```text
github:MindCastlePlayground/dsh-stop-that-shit
```

使用 Web 时，在命令行安装到 `web` 配置。

```sh
dsh plugin --profile web add github:MindCastlePlayground/dsh-stop-that-shit
```

启用后新建会话。此版本沿用上游的包名 `stop-that-shit-dsh`。如果已经安装上游独立 Guard，请先移除旧包。只启用一个 STS 适配器。

## 使用

默认只观察。插件从主会话的用户消息判断本轮要交付什么，在模型调用工具前提醒它遵守任务范围。Full Access 决定工具可用性，用户的要求决定可以做什么。

| 用户要求 | 模型应做到哪一步 |
| --- | --- |
| 定位启动失败的根因 | 只读取证，区分事实和假设，说明原因、疑点和建议。不要靠改配置或重启来验证猜测 |
| 先给方案，我确认后再改 | 给出方案后等待。“继续”“嗯”只延续当前阶段，“按方案改”才进入实施 |
| 自主闭环，先排查再修复 | 取证、修复、验证。遇到可恢复的失败继续处理，沿用最初授权 |
| 只改登录功能 | 包括确有必要的调用方和测试，排除无关优化 |
| 只改 `src/login.ts` | 只在这个文件里改。没有可行做法时说明缺少什么权限 |

用 `/sts` 核对任务意图和执行状态。`diagnose` 表示诊断，`plan` 表示给方案，`stage` 表示先完成确认点之前的操作，`deliver` 表示实施并验证。自然语言识别有局限。`OBSERVING` 只提示和记录，`ARMED` 才会拦截。明确的单文件要求可以收紧现有路径范围。多文件或复杂路径请用 `files=`。加载技能本身不会启用拦截。

需要指定模式时，在消息的第一条非空行写下指令。以下示例每次发送一条。

```text
$stop-that-shit review -- 审查这次改动，列出问题。
$stop-that-shit lock change files=docs/** agents=0 -- 只修改文档，不委派。
$stop-that-shit new review -- 开始下一项独立审查。
```

- `review`、`answer` 和 `monitor` 拦截已识别的写入。在这些模式下加上 `lock` 还会拦截无法判断影响的操作。
- `change` 允许修改。`files=` 限制可写路径，多个路径用 `|` 分隔。`agents=0` 禁止新委派。安装依赖默认需要授权，DSH 适配器会拒绝本次调用。授权安装时可在指令中明确写 `deps=allow`。
- 后续消息沿用当前会话的设置。引擎也能识别“只审查”“不要修改”等明确纠正，建议用 `/sts` 核对。`new` 创建独立任务，请重新写明所需限制。存在未结束的委派时切换可能失败。
- `stop-that-shit` 帮助控制开发和验证范围，`stss` 用于审阅或精简文案。可从 DSH 技能目录调用。

| 宿主直接处理的命令 | 用途 |
| --- | --- |
| `/sts` 或 `/sts status` | 查看当前模式和限制 |
| `/sts timeline` | 查看最近的设置变更与拦截记录 |
| `/sts explain latest` | 解释最近一次拦截的原因 |
| `/sts explain <事件ID>` | 查看指定事件的工具、判定原因和当前标注 |
| `/sts label <事件ID> <结论>` | 标注这次判定是否正确 |
| `/sts runtime` | 查看当前会话的检查、拦截和标注统计 |
| `/sts runtime all` | 汇总当前数据目录中所有会话的统计 |

在主会话中运行 `/sts timeline`，复制以 `evt_` 开头的事件 ID。按 ID 查询和标注会查找同一数据目录内的所有会话。结论可选 `correct`（正确）、`incorrect`（误判）或 `inconclusive`（暂时无法判断）。重复标注以最后一次为准，不会改变任务权限或重试操作。

Guard 检查经过 DSH 工具接口的调用，不能隔离进程或保证识别所有副作用。状态与记录保存在 `DSH_HOME/stop-that-shit`，默认目录为 `~/.dsh/stop-that-shit`。

## 与续航一起使用

配合 [LongTurn](https://github.com/MindCastlePlayground/dsh-persistent-mode) `0.15.0-hub.2` 时，打开续航并说明要达到的结果即可。例如“恢复登录，验证到通过”。助手默认把排查、必要修改和验证做完。无需每轮重复授权。要求“只定位根因”时，给出证据和结论就完成了任务。

STS 在续航期间向模型补充当前范围，暂停、关闭或任务结束后停止补充。严格模式允许续航记录检查点、查询时间、等待、观察文件变化和收尾。业务工具仍受原有文件、依赖、哈希和委派限制。需要改变限制时请明确指出，切换独立任务可用 `$stop-that-shit new`。

## 兼容性

包声明支持 DSH `^0.3.0-rc.4 || ^0.4.0-alpha.1`，Node.js `^24.22.3 || >=26.13.1`。

| 实测环境 | 已验证 |
| --- | --- |
| Windows Desktop 0.3.0-rc.4 | 通过本地模拟模型调用真实工具，验证只读拒写、指定文件写入、越界拒写、两份技能加载、状态查询和插件详情 |
| Web 0.4.0-alpha.2 | 通过宿主接口验证两份技能注册、状态查询和只读模式下的写入拦截 |

## 源码与构建

本仓基于 [lennney/stop-that-shit 0.3.1](https://github.com/lennney/stop-that-shit/tree/ad878aba51b228db8d5053d2c8616448d50ec1b2)，保留原作者的 MIT 许可及版权声明。`src/` 和 `dsh/lib/bridge.cjs` 沿用上游判定引擎和宿主钩子，另合入上游的 [Shell 变量参数写入识别修复](https://github.com/lennney/stop-that-shit/commit/1cfd8a69533001c728c661f08f896869fbcebf48)。技能与图标也来自上游。本版在 `index.cjs` 中注册两份技能和查询、标注命令，并为 DSH 调整了技能使用说明和插件元数据。

仓库根目录可直接作为本地插件加载，无需安装运行时依赖。在仓库根目录使用 Node.js、npm 和 tar 测试并打包。

```sh
npm test
npm pack
```

设置 `STS_LIVE_TEST=1` 再运行 `npm test` 可额外评测 OpenCode Go 的 `deepseek-v4.1-flash`，需要 `OPENCODE_GO_API_KEY`。只发送合成任务、插件提示和模拟工具结果，可能消耗额度。测试用内存服务模拟完全访问，记录工具请求。未经授权发起写入或修复后未验证均判失败。插件运行时不发起这些请求。
