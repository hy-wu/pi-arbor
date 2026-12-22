# Pi Arbor

Pi 交互式会话树工作台，Electron 和 VS Code 共享 React Flow 前端与 TypeScript 解析器。

- VS Code 安装 VSIX 后执行 **Pi Arbor: Open Session Tree**。远程窗口也使用本机扩展。
- Node 22+，npm ci、npm run build、npm start。Linux 需要可用的 Electron 沙箱。npm test 检查树结构，构建后运行 node_modules/.bin/electron smoke.cjs 验证界面。npm run package 生成 VSIX。
- 顶栏“标准 / 紧凑”切换界面密度。紧凑模式使用方角控件、单行目录和无边框图标节点，悬停查看元信息。阅读区加粗文字沿用正文字号和颜色。默认标准，选择保存到本机 ~/.pi/arbor/density.json，桌面版和 VS Code 重新打开时共享。
- 默认递归读取 ~/.pi/agent/sessions，支持 PI_CODING_AGENT_SESSION_DIR 或 PI_CODING_AGENT_DIR。每次显示一台主机。点击刷新重读。
- 选择分叉与摘要菜单跳转；单击卡片读全文，右上 +/- 展开折叠；拖动画布，滚轮缩放。根会话与派生文件以紫色虚线相连；锚点按共同条目 ID 与内容前缀推断，不区分 fork 和 clone。橙色虚线连接摘要来源。原文件不变。
- 首版按需手动刷新，整库内存加载。工具与元数据保留，图片显示占位。会话内容仅在宿主与本地视图间传递。

## 0.2 远程读取
安装在本机 VS Code，使用本机 SSH 配置。Remote SSH 窗口按首个工作区自动选择 server-a 或 server-wsl。桌面版 npm start -- --server-a 或 --server-wsl，均可在顶部切换。需要免交互 SSH、已知主机密钥及远端 Python 3。浏览使用 SSH 只读压缩传输，单次压缩上限 64 MiB、解压 256 MiB，60 秒超时，不落盘。读取 ~/.pi/agent/sessions；server-wsl 额外读取 ~/.pi/frostpi-wsl/sessions 和 /mnt/c/Users/example-user/.pi/agent/sessions，正文相同的 Windows 副本去重。离线可切回本机。node verify.mjs local server-a server-wsl 校验可用主机。

## 0.3 组织与导航

- 精简视图保留提问、每轮最终回答、分叉前后、派生、摘要、摘要来源与叶节点。节点下方的按钮可展开中间记录。搜索命中时自动展开路径。全部展开恢复完整记录。
- 选择“本机 + server-a”或“全部机器”进行跨主机浏览。目录按 Pi 的 cwd 拆分到 16 层，余下路径合并；分组与排序中可上移任意维度，并分别调整每层和叶子排序。板块或目录位于机器之前时，跨机器同名板块或相同工作路径合组。
- 阅读区顶部输入逗号分隔的板块名，回车保存。一个板块构成一个超会话。画布可筛选板块、拖动节点、从右侧端点拖到另一节点左端点创建有向关联，双击自定义边删除。虚线是项目归属，紫线是派生。双击会话进入树。组织设置写入宿主 ~/.pi/arbor/*.json，两个应用重开时共享，暂无实时合并。同时编辑同一类设置以最后写入为准。
- 每条回答显示已有用量。输入上下文按 input + cacheRead + cacheWrite 估算，分母取当前 models-store.json 的对应 provider/model 窗口；历史限制可能不同。速度估算为 (output−1) / (duration−TTFT 秒)，含推理开销。无数据时省略。费用来自记录中的 cost.total。

## 0.4 Pi RPC（Linux / WSL）
选中一条记录，底部选择方式，默认 Enter 发送，Shift+Enter 或 Ctrl+J 换行。右上角「设置 → 发送方式」可切换为 Ctrl/Cmd+Enter 发送、Enter 换行，选择自动保存。选中会话头时使用文件末条记录。浏览本身不写入；发送会调用真实模型，使用目标项目 cwd、Pi 配置与工具。工作区需要受信任。远程通过 ssh 和 Python 3 启动 Pi，优先使用现有 ~/.local/bin/frostpi-linux-pi。仅支持 Linux Pi 目录及 server-wsl 的 frostpi-wsl 副本，不直接写 Windows 原件。

- Alt+Enter 在空闲时发送，在当前会话有任务时通过 Pi 原生 followUp 队列追加，等待当前回答结束。多个任务时在任务面板点「追加」选择目标。追加沿用目标任务的模型与推理级别。

| 模式 | 会话 | 从哪里继续 |
| --- | --- | --- |
| pi:分支 · 当前会话（/tree） | 原会话 | 选提问时回填原文，从该提问之前重新发问。选回答时从回答后继续 |
| pi:Fork（/fork） | 新会话 | 仅可选用户提问。复制到该提问之前，回填后可以修改再发送 |
| pi:Clone（/clone） | 新会话 | 复制当前活动路径到 Pi 实时末端，选中节点仅决定会话 |
| arbor:Clone（原 Fork） | 新会话 | 复制路径到所选节点，包含该节点 |

快捷命令切换模式，点击发送才执行 RPC。两种 Clone 都可留空直接克隆。Branch 和 Fork 回填用户消息的文本部分，图片不会重新上传。已有手写草稿会保留，可点「回填原提问」。选择工具调用中间节点时仍受模型对工具消息配对的限制。
并行克隆使用 arbor:Clone，按单独一行 --- 分割 2 至 6 个问题，每个一个新会话。多个任务共享项目文件，未隔离工作树。

- 「arbor:总结后分支」自动回到当前路径首条提问之前，生成分支摘要，忽略所选节点，摘要提示词可选。原分支保留在同一会话中。
- 「pi:总结后分支」（/summary）回到所选历史位置并总结离开的分支。「pi:以自定义提示词总结后分支」需要在上框填写额外摘要要求。下框用于后续提问，留空只生成摘要。摘要使用原会话模型；显式模型选择在导航后生效。生成会写入该会话，不能撤销已写入的部分。
- 点击「加载模型 / 命令」后，在模型旁按当前模型支持的等级选择推理级别，或输入 `/thinking high` 后发送。单独输入 `/thinking` 查看选择，`/thinking auto` 恢复沿用 Pi。设置在导航和模型切换后生效，适用于后续提问，分支摘要仍使用原设置。可用等级取决于 Pi 版本和模型。
- 模型与命令从当前宿主的 Pi RPC 加载。/model、/help、/tree、/fork、/clone、/summary、/compact 有客户端处理，其他命令按 get_commands 提供的列表发送。需要终端交互的扩展弹窗会取消，不支持全部 TUI 命令。
- 每次请求独立进程，任务区显示文本增量与工具状态，消息落盘及完成后更新本窗口的图与画布。单次提问默认跟随结果，切走后用定位结果跳回。其他窗口或 CLI 的变化点刷新。停止、关闭窗口或超时会结束本次连接。会话内写入通过 advisory lock 避免与另一 Arbor 任务并发；不要同时从外部 CLI 修改同一文件。
- 本机真实测试 node summary-check.mjs 在 /tmp 创建合成会话，默认跑全部用例，也可用 node summary-check.mjs branch fork clone arborClone 指定用例，会调用模型并产生费用。
- 真实验证脚本 rpc-check.mjs 仅用于独立测试：在 server-a 创建私有 /tmp/pi-arbor-check-随机串/sessions，放入一份具有 system 节点的根会话副本；本地将 PI_ARBOR_CHECK 设为该远程临时目录运行 node rpc-check.mjs。会产生模型费用，禁用工具及自动加载的扩展、技能。不要在正常启动时设置该变量。

## 设置与本机会话目录

右上角「设置」可切换简体中文或 English，选择暗色、亮色或跟随系统，搭配青玉、海蓝、鸢尾、玫瑰、黑白、琥珀六种主题色。黑白主题在亮色下白底黑字，暗色下黑底白字。「画布明暗」默认跟随界面，也可单独选亮色或暗色，同时应用于会话树和超会话画布。两种画布共用界面色盘。可选系统默认、无衬线、衬线、等宽字体，具体字体取决于本机安装情况。阅读字号可单独调整。设置立即生效，保存在 ~/.pi/arbor/，另一个宿主重开后同步。界面语言不改变消息，部分工具、诊断和 Pi 返回的错误保留原文。

「本机 Pi 会话目录」显示实际扫描路径。一般保留自动即可。优先级从高到低为手动选择、PI_CODING_AGENT_SESSION_DIR、PI_CODING_AGENT_DIR 下的 sessions、~/.pi/agent/sessions。若有多个配置目录，可选择存放会话 JSONL 的文件夹，或点击「恢复自动」。选择会影响本机递归读取和新 RPC 的会话根目录，不迁移文件，也不更改 Pi CLI、模型凭据或 SSH 端目录。请避免选择整个主目录。

## 翻译与提示词助手

[实施计划](docs/llm-translation-and-prompt-assistant.md) 按服务配置、单条翻译、草稿校对和自动翻译分阶段说明交互、隐私边界及验收用例。目前尚未接入 API。
