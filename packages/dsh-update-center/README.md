# MindCastle 插件更新中心

在 DeepSeek Harness 的「设置 → 插件更新」中集中检查当前配置的插件。点「更新」可直接安装新版，无需手动卸载。Desktop 和 Web 的插件各自管理，只有当前服务的所有者可以操作。

## 安装

推荐在 DSH 的「发现」中添加 [MindCastle 插件集](https://github.com/MindCastlePlayground/dsh-ability)，搜索「插件更新中心」并安装。以后在「发现」刷新索引即可更新中心本身。更新中心不会在批量操作中替换自己。

也可以从[主仓发布页](https://github.com/MindCastlePlayground/dsh-ability/releases/latest)下载 `dsh-update-center-0.2.1.tgz`，在插件页添加本地安装包，或在安装包目录执行对应命令。使用本地包时，后续从同一发布页下载新版。

```powershell
dsh.cmd plugin --profile desktop add .\dsh-update-center-0.2.1.tgz
```

```sh
dsh plugin --profile web add ./dsh-update-center-0.2.1.tgz
```

只需安装一次更新插件。打开「设置 → 插件更新」，点「检查更新」。勾选「打开此页时检查更新」可在进入页面时自动检查，安装仍由你发起。展开单项可看发布页、下载进度和回退操作。

主仓已从 `dsh-plugins` 更名为 `dsh-ability`。请在「发现」添加新地址。0.2.1 起，更新中心可以识别原仓固定提交的安装，更新时使用新地址，回退时仍使用原版本和原提交。更新中心自身使用旧地址安装时，可用[迁移技能](https://github.com/MindCastlePlayground/dsh-ability/tree/main/skills/dsh-index-migrate)原地换源。

## 预下载和热更新

展开一项点「预下载」，或点「全部预下载」。勾选「检查到更新时预下载」后，检查完成会依次下载可用的正式包。下载可取消，也可以继续。预下载不切换来源、不安装、不改变启用状态。重新检查会校验已有安装包和识别未完成的下载。

- **本地包**。点「立即安装」或「全部更新」直接复用预下载的文件。安装前再次核对摘要和插件清单。插件有额外依赖时，pnpm 可能仍需联网。
- **Git 索引**。预下载取得与索引版本一致的正式发布包。「从 Git 更新」及「全部更新」仍由 DSH 按原仓库和固定提交联网安装。要直接使用已下载文件，展开该项点「用预下载包安装」并确认切换到本地包。今后按本地包更新，可在本次运行内回退到原 Git 提交。
- **运行中更新**。安装和回退都使用 DSH 的热重载。更新中心核对宿主回执，有界面的插件还会核对 DSH 提供的界面文件，必要时触发界面热重载。成功后显示「已热更新」或「已热回退」。停用的插件保持停用。使用自定义 pnpm isolated 布局时，升级可能改变依赖的加载路径。仍在使用旧路径或宿主要求重启时会显示原因，不会自动重启 DSH。

建议先结束正在运行的 ACP 对话、续航任务和 SSE 流。可以在工作期间先下载，等任务结束再安装，避免热重载中断正在处理的请求。

## 支持范围

按[公开索引](https://github.com/MindCastlePlayground/dsh-ability)管理当前配置里已安装的六款插件。

| 插件 | 处理方式 |
| --- | --- |
| [会话工作台](https://github.com/MindCastlePlayground/dsh-session-workbench) | 1.x 跨到 2.x 单独确认，先核对工具名、脚本和白名单 |
| [InkMotion](https://github.com/MindCastlePlayground/dsh-ink-motion) | 支持从 `dsh-display` 切换，沿用 `dsh-display.v1` 偏好 |
| [AAA](https://github.com/MindCastlePlayground/aaa-dsh-releases) | 先结束 ACP 对话。已启用的 0.8.0 及更早版本单独确认，更新时暂时停用 |
| [续航](https://github.com/MindCastlePlayground/dsh-long-turn) | 从 `dsh-persistent-mode` 切换前先结束任务并备份，需自行将自定义配置迁到 `longturn` |
| [Stop That Shit](https://github.com/MindCastlePlayground/dsh-stop-that-shit) | 支持索引和带 `-hub.N` 的正式包 |
| [SSE Agent](https://github.com/MindCastlePlayground/dsh-sse-agent) | 只更新 DSH 插件，外部接入工具另行管理 |

- 本地 `.tgz` 使用对应 GitHub Release。支持仅下载、取消和续传，安装前核对 SHA-256、大小、包名、版本和 DSH 清单。GitHub API 限流时从同仓发布页读取安装包摘要。
- 固定 Git 提交的安装使用同一索引仓、同一包目录的新提交。检查时核对索引和目标提交的清单，安装后核对版本、来源与启用状态。无需把本地包先换成 Git。
- 「全部更新」按顺序处理，保留停用状态。改名、需单独确认和缺少原安装包的项目不参加。开发链接、其他仓库和无法确认的来源保持原状。
- 旧包改名时先停旧包再启新包，旧包仍保留。回退时停新包并恢复旧包。两个包都已安装时，可在插件页切换，避免同时启用。
- 更新使用 DSH 的安装服务，不主动删除配置。宿主会更新依赖清单、锁文件和必要的启用记录。插件自身可能迁移数据，跨大版本前请备份重要设置和数据。

## 回退与网络

更新后展开该项，可在本次 DSH 运行期间回退上一版。Git 回退需要原提交可访问。本地包会在当前配置目录的 `dsh-update-center/updates` 下保留安装文件和可验证的旧包，请保留正在使用的文件。原包丢失时需要单独确认，无法提供该次本地包回退。回退只改变版本或启用状态，不能撤销插件已执行的数据迁移。

检查索引、读取发布信息和下载附件时沿用会话工作台的 HTTP(S) 代理顺序。依次尝试 `DSWB_UPDATE_PROXY`、`HTTPS_PROXY`、`ALL_PROXY`、`HTTP_PROXY` 和 Windows 静态系统代理。支持 `NO_PROXY` 和系统绕过列表，每次跳转重新选路。HTTP(S) 代理连接失败会尝试下一个已配置代理。没有适用代理或命中绕过规则时直连。仅支持 HTTP(S) 代理，不解析 PAC。

「网络诊断」显示代理来源、TCP 连通性和 GitHub 响应，不显示代理地址、口令或令牌。可选的 `GITHUB_TOKEN` 仅发给 GitHub API。Git 安装和依赖下载由 DSH 调用 Git 与 pnpm，使用宿主的网络设置。若检查成功而 Git 安装失败，请核对宿主进程的 `HTTPS_PROXY` 和 Git 配置。更新插件不会改写全局代理。

## 开发

源码可直接加载，运行 `npm test` 做本地测试，运行 `npm pack` 生成安装包。安装包不含测试或外部运行依赖。

实现参考 MIT 许可的[会话工作台 2.3.4](https://github.com/MindCastlePlayground/dsh-session-workbench/tree/v2.3.4/src/updater)和 [InkMotion 0.6.0](https://github.com/MindCastlePlayground/dsh-ink-motion/tree/v0.6.0/src/updater)，沿用代理、附件校验和热重载处理方式。原作者声明见 [LICENSE](LICENSE)。

[DSH 发现页](https://github.com/deepseek-ai/deepseek-harness/blob/master/docs/user/guide/plugin-market.md)按安装来源匹配更新。[dsh-plugin-management 1.2.1](https://github.com/YUYUY9527/dsh-plugin-management)（MIT）使用 pnpm 的过期检查和更新，跳过本地文件与链接。[dsh-plugin-console](https://github.com/AlexYin-Tongji/dsh-plugin-console)（MIT）侧重 Web 管理。本插件针对固定提交和本地发布包分别更新，并处理上述改名和旧版启停要求。
