# Pi Arbor

Pi 交互式会话树工作台，Electron 和 VS Code 共享 React Flow 前端与 TypeScript 解析器。

- VS Code 安装 VSIX 后执行 **Pi Arbor: Open Session Tree**。远程窗口也使用本机扩展。
- Node 22+，npm ci、npm run build、npm start。Linux 需要可用的 Electron 沙箱。npm test 检查树结构，构建后运行 node_modules/.bin/electron smoke.cjs 验证界面。npm run package 生成 VSIX。
- 默认递归读取 ~/.pi/agent/sessions，支持 PI_CODING_AGENT_SESSION_DIR 或 PI_CODING_AGENT_DIR。每次显示一台主机。点击刷新重读。
- 选择分叉与摘要菜单跳转；单击卡片读全文，右上 +/- 展开折叠；拖动画布，滚轮缩放。根会话与派生文件以紫色虚线相连；锚点按共同条目 ID 与内容前缀推断，不区分 fork 和 clone。橙色虚线连接摘要来源。原文件不变。
- 首版按需手动刷新，整库内存加载。工具与元数据保留，图片显示占位。会话内容仅在宿主与本地视图间传递。

## 0.2 远程读取
安装在本机 VS Code，使用本机 SSH 配置。Remote SSH 窗口按首个工作区自动选择 server-a 或 server-wsl。桌面版 npm start -- --server-a 或 --server-wsl，均可在顶部切换。需要免交互 SSH、已知主机密钥及远端 Python 3。浏览使用 SSH 只读压缩传输，单次压缩上限 64 MiB、解压 256 MiB，60 秒超时，不落盘。读取 ~/.pi/agent/sessions；server-wsl 额外读取 ~/.pi/frostpi-wsl/sessions 和 /mnt/c/Users/example-user/.pi/agent/sessions，正文相同的 Windows 副本去重。离线可切回本机。node verify.mjs local server-a server-wsl 校验可用主机。

## 0.3 组织与导航

- 精简视图保留提问、分叉前后、派生、摘要、摘要来源与叶节点。节点下方的按钮可展开中间记录。搜索命中时自动展开路径。全部展开恢复完整记录。
- 选择“本机 + server-a”或“全部机器”进行跨主机浏览。目录按 Pi 的 cwd 拆分到 16 层，余下路径合并；分组与排序中可上移任意维度，并分别调整每层和叶子排序。板块或目录位于机器之前时，跨机器同名板块或相同工作路径合组。
- 阅读区顶部输入逗号分隔的板块名，回车保存。一个板块构成一个超会话。画布可筛选板块、拖动节点、从右侧端点拖到另一节点左端点创建有向关联，双击自定义边删除。虚线是项目归属，紫线是派生。双击会话进入树。组织设置写入宿主 ~/.pi/arbor/*.json，两个应用重开时共享，暂无实时合并。同时编辑同一类设置以最后写入为准。
- 每条回答显示已有用量。输入上下文按 input + cacheRead + cacheWrite 估算，分母取当前 models-store.json 的对应 provider/model 窗口；历史限制可能不同。速度估算为 (output−1) / (duration−TTFT 秒)，含推理开销。无数据时省略。费用来自记录中的 cost.total。

## 0.4 Pi RPC（Linux / WSL）
选中一条记录，底部选择方式，Ctrl+Enter 发送。选中会话头时使用文件末条记录。浏览本身不写入；发送会调用真实模型，使用目标项目 cwd、Pi 配置与工具。工作区需要受信任。远程通过 ssh 和 Python 3 启动 Pi，优先使用现有 ~/.local/bin/frostpi-linux-pi。仅支持 Linux Pi 目录及 server-wsl 的 frostpi-wsl 副本，不直接写 Windows 原件。

- 会话内续问使用 Pi navigateTree，选中历史用户消息时从该次提问之前重问，选择回答则从该位置继续。选择工具调用中间节点时，仍受模型对工具消息配对的限制。
- Fork 使用 Pi fork(position: at)，复制到所选节点（含该节点），验证位置后发送。并行模式按单独一行 --- 分割 2 至 6 个问题，每个一个新会话。多个任务共享项目文件，未隔离工作树。
- 总结模式从文件当前末端回到所选历史位置，调用原生分支摘要，可留空问题。摘要使用原会话模型；显式模型选择在导航后生效。生成会写入该会话，不能撤销已写入的部分。
- 模型与命令从当前宿主的 Pi RPC 加载。/model、/help、/tree、/fork、/summary、/compact 有客户端处理，其他命令按 get_commands 提供的列表发送。需要终端交互的扩展弹窗会取消，不支持全部 TUI 命令。
- 每次请求独立进程，任务区显示文本增量与工具状态，消息落盘及完成后更新本窗口的图与画布。单次提问默认跟随结果，切走后用定位结果跳回。其他窗口或 CLI 的变化点刷新。停止、关闭窗口或超时会结束本次连接。会话内写入通过 advisory lock 避免与另一 Arbor 任务并发；不要同时从外部 CLI 修改同一文件。
- 真实验证脚本 rpc-check.mjs 仅用于独立测试：在 server-a 创建私有 /tmp/pi-arbor-check-随机串/sessions，放入一份具有 system 节点的根会话副本；本地将 PI_ARBOR_CHECK 设为该远程临时目录运行 node rpc-check.mjs。会产生模型费用，禁用工具及自动加载的扩展、技能。不要在正常启动时设置该变量。
