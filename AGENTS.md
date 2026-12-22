# Pi Arbor 项目记忆

每次修改项目都在同一次工作中更新本文件，记录行为变化、设计决定、验证范围和遗留问题。开始时先看本文件、README.md 和 git status，按任务读相关模块，保留已有未提交改动。

## 代码入口

- Electron 入口 main.ts、preload.ts，VS Code 入口 extension.ts。两端共用 ui.tsx、composer.tsx 和 ui.css。build.mjs 打包到 dist。
- core.ts 解析会话，remote.ts 加载远端，graph.ts 构建图。parentId 表示上下文父节点，branch_summary.fromId 表示摘要来源。不要把二者混用。
- composer.tsx 管理模式、提问、队列和任务。rpc.ts 启动本机或 SSH 上的 Pi RPC，通过临时扩展 /arbor-position 导航。模型及推理等级切换发生在摘要后。

## 2026-12-22 分支语义

- pi:分支沿用 branch。选择提问会回到该提问之前。pi:总结后分支使用 summary，要求选择历史位置。custom 在 UI 校验非空后映射为 summary，额外要求传给 navigateTree 的 customInstructions。后续提问独立，可留空。
- arbor:总结后分支从 Pi 实时 leafId 沿父链找到首条用户消息，导航到该提问前并总结。选中节点仅决定会话。可填额外要求。两种摘要都在原会话追加原生 branch_summary，保留旧路径。Pi 可能在启动时追加 thinking_level_change，校验来源以 RPC 实时叶为准。
- npm run build 和 npm test 通过。构建后用 Electron 运行 smoke.cjs 测试模拟 IPC、菜单、提示词校验和载荷。无桌面可用 Xvfb。
- node summary-check.mjs 在 /tmp 创建合成会话，使用本机真实 Pi 和模型，会消耗额度。Pi 1.10.0 下 Arbor、Pi 默认和 Pi 自定义三组均通过，验证父节点、来源、摘要内容及自定义标记。未测远端和 VS Code 宿主。rpc-check.mjs 另需隔离的 server-a 环境，不能对日常会话运行。

## 2026-12-22 设置与语言

- appearance.tsx 管理主题、五色盘、字体、阅读字号和本机目录。语言状态放在 App，locale.ts 的 tr 只处理界面字符串，分组和排序沿用原始键。新增控件需要中英文文案。ui.css 用 light-dark、主题变量和 base-select，旧 WebView 保留系统弹出菜单。
- preferences.ts 的 sessionLocation() 由 remote.ts 本机读取与 rpc.ts 本机启动共用。仅由 Electron / VS Code 宿主文件夹选择器写 sessionRoot.json，普通 save 不接受该键。恢复自动后沿用环境变量。不同窗口重开同步。远端和 Pi 可执行文件发现方式不变。
- npm run build、npm test、tsc --noEmit --ignoreConfig --jsx react --module nodenext --target es2022 --skipLibCheck *.ts *.tsx 和 Xvfb Electron smoke.cjs 通过。临时 HOME 测路径优先级及恢复。Electron 用模拟 IPC 验证选择、重置、外观与英文重载，检查了亮色英文截图。未实测系统目录对话框、VS Code、远端和本次路径改动后的真实 RPC。部分错误沿用原文。
- README.md 记录翻译和草稿校对方案，本轮未接 API。界面语言切换不能触发内容外发。

## 2026-12-22 黑白主题、画布明暗与分支命名

- Pi 1.10.0 的 docs/sessions.md 与 docs/extensions.md 区分 /tree、/fork（before）和 /clone（at）。当时的 Fork（at）现已更名为 arbor:Clone，最新行为见下文。
- palette 新增 mono。canvasScheme 独立持久化，默认 inherit，也可 light 或 dark。ui.css 在 .react-flow 上覆盖默认 color-scheme，两个画布同时生效，共用界面色盘。紧凑模式单独设置 ::picker(select) 和 option 的方角与间距。
- 构建、npm test、TypeScript 检查和 Xvfb Electron smoke.cjs 通过。核对了展开的黑白紧凑菜单截图，验证黑白亮暗两档、亮界面暗会话树、恢复跟随、重载保存及暗界面亮超会话画布。未在 VS Code 或旧 WebView 中实测，旧版原生弹窗可能无法自定义圆角。

## 2026-12-22 对齐 Pi 原生语义

- branch 在原文件 navigateTree，提问定位到父节点，回答定位到自身。fork 只接受用户提问，用 before 新建会话。clone 用实时 leafId + at，arborClone 用所选节点 + at，保留原 Fork 行为。并行克隆沿用 arborClone。新会话允许在复制路径末尾新增 model_change / thinking_level_change，仍校验会话 ID 和历史锚点。
- composer.tsx 在 Branch / Fork 下按 Pi extractUserMessageText 拼接回填文本，无图片，保护手写草稿。/tree、/fork、/clone 切换模式，提交时才运行 RPC。两种 Clone 可空输入。
- 真实本机 Pi RPC 隔离测试分批通过 12 例（summary-check.mjs）：提问/回答分支、首次和历史提问 Fork、两种带问题克隆、三种仅复制场景、三种摘要。npm test、构建、类型检查和 Electron 模拟 IPC 回填/编辑/切换/快捷键验证通过。本轮未测 SSH 和 VS Code。

## 2026-12-22 语言助手规划

- 计划已从 README 移到 docs/llm-translation-and-prompt-assistant.md，README 保留入口。按服务配置、单条翻译、提示词助手、会话级自动翻译四阶段实施，列出凭据边界、草稿冲突和验收用例。仅文档变更，已核对链接，尚未实现或调用翻译 API。
