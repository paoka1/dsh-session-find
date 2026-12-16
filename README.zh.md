# DeepSeek Harness 会话内查找

[![CI](https://github.com/paoka1/dsh-session-find/actions/workflows/ci.yml/badge.svg)](https://github.com/paoka1/dsh-session-find/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

[English](README.md) | 简体中文

在 DeepSeek Harness（DSH）当前会话中按 <kbd>Ctrl</kbd>+<kbd>F</kbd>（macOS 为 <kbd>Command</kbd>+<kbd>F</kbd>）查找文本。插件会打开一个紧凑的查找栏，统计匹配数量，并支持在匹配的用户消息与助手消息之间切换和跳转。

这是整体计划的第一步：先交付聚焦当前会话的查找，同时把搜索核心设计成可扩展的框架。高级过滤和全局搜索记录在[路线图](docs/ROADMAP.md)中。

## 功能

- **当前会话搜索**：搜索当前会话中已加载的用户消息和助手消息正文。
- **查找栏**：输入后跳到第一个匹配；用 <kbd>Enter</kbd> / <kbd>Shift</kbd>+<kbd>Enter</kbd>、上一个/下一个按钮或 <kbd>Esc</kbd> 导航和关闭。
- **按需展开的结果下拉框**：结果默认收起，查找栏保持紧凑。按下匹配计数按钮后，在可滚动的下拉框中查看全部匹配；该窗口最多占视口高度的 42%，不会铺满屏幕，再次按下即可收起。
- **结果条目**：显示角色、上下文片段和高亮匹配；点击结果可跳到对应消息。
- **消息内高亮**：使用 CSS Custom Highlight API 标记当前匹配，不改写 Chat 的 DOM。
- **标题栏按钮**：会话标题栏右侧也提供搜索图标，打开同一个查找栏。
- **跟随主题**：浅色模式下查找栏为白色；深色模式跟随 DSH 的浅色/深色设置自动切换，并使用匹配的深色表面和强调色。
- **中英双语界面**：跟随 DSH 当前语言显示英文或简体中文。
- **不访问网络**：无第三方依赖、无遥测、无后台请求，也不保存查询文本。

## 环境要求

- DeepSeek Harness `0.3.0-rc.2` 或兼容的 `0.3.x` 版本。
- 内置的 Web/Desktop Client UI。插件面向 Web Client，使用 DSH 标准的 Slot 和 Shortcut 服务。

## 安装

插件尚未发布到 npm，目前从代码目录安装：

1. 克隆本仓库，或下载为文件夹。
2. 在 DSH Desktop 打开 **插件 → 添加插件**（英文界面：**Plugins → Add plugin**），选择仓库文件夹。
3. 打开任意会话。标题栏会出现搜索按钮，按 <kbd>Ctrl</kbd>+<kbd>F</kbd>（macOS 为 <kbd>Command</kbd>+<kbd>F</kbd>）即可打开查找栏。

插件没有配置项。关闭或移除插件时，按钮和快捷键会一并移除。

## 使用

1. 打开会话，按 <kbd>Ctrl</kbd>+<kbd>F</kbd> / <kbd>Command</kbd>+<kbd>F</kbd>，或点击标题栏的放大镜按钮。
2. 输入要查找的字面文本，默认不区分大小写，匹配计数会实时更新。
3. 按 <kbd>Enter</kbd>、<kbd>↓</kbd> 或下一个按钮跳到下一个匹配；按 <kbd>Shift</kbd>+<kbd>Enter</kbd>、<kbd>↑</kbd> 或上一个按钮回到上一个。
4. 按下带下拉箭头的计数按钮，在可滚动的下拉框中展开全部匹配；再次按下即可收起。下拉框限制在固定比例的窗口内，不会铺满整个屏幕。
5. 点击下拉框中的结果条目可跳转到对应消息。
6. 按 <kbd>Esc</kbd> 或关闭按钮收起查找栏；即使焦点已经移到会话里，<kbd>Esc</kbd> 也能关闭查找栏。查找栏打开时再次按 <kbd>Ctrl</kbd>+<kbd>F</kbd> 会把焦点放回输入框。

在代码预览内，<kbd>Ctrl</kbd>+<kbd>F</kbd> 仍保留原有的 **在文件中查找** 行为；在终端内则交给终端处理。

在 Desktop 应用中，查找栏优先定位拥有当前焦点输入的会话；焦点不在任何会话内时，定位最近显示且标题栏仍可见的会话；若没有这样的会话，则不拦截快捷键。

在浏览器标签页中打开 Web 版时，只有焦点位于会话内容区（消息或输入框区域）、查找栏内或会话标题栏的搜索按钮上时，插件才会接管 <kbd>Ctrl</kbd>+<kbd>F</kbd>；焦点在其他位置时保留浏览器自带的页面查找，避免冲突。此时可以从标题栏的搜索按钮打开会话查找。

## 范围与限制

当前版本一次只查找一个会话，并且只查已加载会话正文：

- 可检索用户消息和助手消息正文；运行中插入的消息按用户消息处理。
- 暂不检索思维链、工具名称、工具参数、工具结果、系统提示和命令输出，这些属于后续计划。
- 目前只支持不区分大小写的字面匹配。正则表达式、区分大小写、全词匹配和内容范围开关属于后续计划。
- 只搜索当前已加载的历史窗口。若还有更早的消息未加载，页脚会给出提示；加载更早的消息后可再次搜索。
- 跳转依赖 Chat 视图。如果当前处于 Trajectory 等其他会话视图，请切回 Chat 查看目标消息；无法显示目标消息时，查找栏会给出提示。
- 匹配数量和片段基于保存的消息文本，因此会包含 Markdown 标记，与渲染后的文字可能不同。消息内高亮是尽力而为；即使高亮没能对齐，消息仍会滚动到可见位置。
- <kbd>Ctrl</kbd>+<kbd>F</kbd> 是固定的 DSH 快捷键动作（不可在界面里重新绑定），这样才能与代码预览中按上下文生效的查找快捷键共存。快捷键会出现在 DSH 的快捷键列表中。

## 隐私

当前会话搜索完全在浏览器内针对 DSH 已加载的会话窗口运行，不增加 Host 调用、模型请求、会话事件、分析上报或持久化存储。后续 Host 支撑的全局搜索会在路线图中单独设计。

## 开发

需要 Node.js 20 或更高版本，运行时和开发时都没有第三方依赖。

```sh
npm test          # 运行 Node 测试
npm run build     # 从 src/ 重新生成并更新 client.js
npm run check     # 校验 client.js 是否为最新且语法有效
```

`client.js` 由 `src/client/index.js` 经 `scripts/build-client.mjs` 中一个零依赖的小型打包器生成。修改 Client 源码后请提交重新生成的 `client.js`。源码约定和测试要求见 [CONTRIBUTING.md](CONTRIBUTING.md)。

## 目录结构

| 路径 | 作用 |
| --- | --- |
| `index.js` | Host 入口；v0.1 为空，为后续 Host 支撑的搜索预留。 |
| `client.js` | 生成后的浏览器包，由 DSH Client 模块加载器加载。 |
| `src/core/search.js` | 与框架无关的字面匹配、片段生成和单次出现定位。 |
| `src/core/documents.js` | 从组装好的 Chat 快照中提取可搜索正文。 |
| `src/client/` | 查找栏 UI、每会话 host store、快捷键路由、高亮、样式和文案。 |
| `test/` | 匹配器、文档提取和生成插件注册的 Node 测试。 |
| `docs/ARCHITECTURE.md` | 数据流、扩展点和设计决策。 |
| `docs/ROADMAP.md` | 高级选项和全局搜索计划。 |

## 许可证

[MIT](LICENSE) © 2026 dsh-session-find contributors
