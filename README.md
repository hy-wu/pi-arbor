# Pi Arbor

只读 Pi 会话树阅读器，Electron 和 VS Code 共享 React Flow 前端与 TypeScript 解析器。

- VS Code 安装 VSIX 后执行 **Pi Arbor: Open Session Tree**。远程窗口也使用本机扩展。
- Node 22+，npm ci、npm run build、npm start。Linux 需要可用的 Electron 沙箱。npm test 检查树结构，构建后运行 node_modules/.bin/electron smoke.cjs 验证界面。npm run package 生成 VSIX。
- 默认递归读取 ~/.pi/agent/sessions，支持 PI_CODING_AGENT_SESSION_DIR 或 PI_CODING_AGENT_DIR。每次显示一台主机。点击刷新重读。
- 选择分叉与摘要菜单跳转；单击卡片读全文，右上 +/- 展开折叠；拖动画布，滚轮缩放。根会话与派生文件以紫色虚线相连；锚点按共同条目 ID 与内容前缀推断，不区分 fork 和 clone。橙色虚线连接摘要来源。原文件不变。
- 首版按需手动刷新，整库内存加载。工具与元数据保留，图片显示占位。会话内容仅在宿主与本地视图间传递。

## 0.2 远程读取
安装在本机 VS Code，使用本机 SSH 配置。Remote SSH 窗口按首个工作区自动选择 server-a 或 server-wsl。桌面版 npm start -- --server-a 或 --server-wsl，均可在顶部切换。需要免交互 SSH、已知主机密钥及远端 Python 3。SSH 只读压缩传输，单次压缩上限 64 MiB、解压 256 MiB，60 秒超时，不落盘。读取 ~/.pi/agent/sessions；server-wsl 额外读取 ~/.pi/frostpi-wsl/sessions 和 /mnt/c/Users/example-user/.pi/agent/sessions，正文相同的 Windows 副本去重。离线可切回本机。node verify.mjs local server-a server-wsl 校验可用主机。

## 0.3 组织与导航

- 精简视图保留提问、分叉前后、派生、摘要、摘要来源与叶节点。节点下方的按钮可展开中间记录。搜索命中时自动展开路径。全部展开恢复完整记录。
- 选择“本机 + server-a”或“全部机器”进行跨主机浏览。目录按 Pi 的 cwd 拆分到 16 层，余下路径合并；分组与排序中可上移任意维度，并分别调整每层和叶子排序。板块或目录位于机器之前时，跨机器同名板块或相同工作路径合组。
- 阅读区顶部输入逗号分隔的板块名，回车保存。一个板块构成一个超会话。画布可筛选板块、拖动节点、从右侧端点拖到另一节点左端点创建有向关联，双击自定义边删除。虚线是项目归属，紫线是派生。双击会话进入树。组织设置写入宿主 ~/.pi/arbor/*.json，两个应用重开时共享，暂无实时合并。同时编辑同一类设置以最后写入为准。
- 每条回答显示已有用量。输入上下文按 input + cacheRead + cacheWrite 估算，分母取当前 models-store.json 的对应 provider/model 窗口；历史限制可能不同。速度估算为 (output−1) / (duration−TTFT 秒)，含推理开销。无数据时省略。费用来自记录中的 cost.total。
