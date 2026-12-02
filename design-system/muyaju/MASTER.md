# AI数字员工协作工作台 · 设计规范

本文件是生产前端的唯一设计规范。全局布局与基础页面以 `mas-controls-v8/workbench-design.pdf` 为底稿。策略审核与逐文件验收沿用 `mas-aligned-v10/本轮调整原型.pdf` 的重叠页面。连接器目录、接入选择及配置抽屉以 `mas-connectors-v11/connectors-design.pdf` 为准。组件采用 Enterprise Web Design v4 的 TDesign 颜色、排版及交互规则。

## 来源和技术约束

- TDesign 桌面端视觉规范：用户提供的基础视觉 PDF（8 页）与 Select PDF（1 页）。官方项目入口：https://github.com/Tencent/tdesign 。
- 选择器状态参照 https://tdesign.tencent.com/vue-next/components/select 。当前项目没有安装 TDesign React / Vue，采用原生 HTML、CSS、JavaScript 实现同样的组件规则；不声称使用了组件库。
- 业务布局采用原型的白卡轻阴影、浅灰画布、白表头和淡分隔线。左栏随视口变化，761–1120px 为 180px，1121–1649px 为 216px，从 1650px 起为 238px，手机使用抽屉。
- 样式职责：`public/style.css` 是语义 Token 和通用组件的唯一来源；`shell.css` 负责导航和页面布局；`employees.css` 负责员工、运营审核、效果分析；`connectors.css` 只负责连接器局部。不得另加平行全局主题。

## 语义 Token

| 用途 | 值 |
|---|---|
| 正文 `--ink` | `#20232B` |
| 次要正文 `--muted` | `#535D6D` |
| 辅助正文 `--secondary-text` | `#646D7B` |
| 画布 `--canvas` | `#F3F3F4` |
| 卡片 `--surface` | `#FFFFFF` |
| 一级导航 `--sidebar` | `#F2F5FA` |
| 分隔线 `--line` | `#F0F1F3` |
| 输入边界 `--input-line` | `#DCDDE1` |
| 主操作 `--primary` | `#0052D9` |
| 主操作 hover `--primary-hover` | `#003CAB` |
| 选中背景 `--tint` | `#F2F3FF` |
| 成功 / 告警 / 错误 | `#006C45` / `#954500` / `#AD352F` |

功能色由 TDesign 色阶映射，浅线比原组件边界更淡是用户指定；输入框、聚焦态和错误态仍保持可见边界。卡片用 `0 2px 5px rgba(32,35,43,.025), 0 8px 24px rgba(32,35,43,.045)`，这是批准的项目轻阴影。弹出菜单、对话框分别使用 TDesign shadow-2 / shadow-3。禁止把每段文字都包进卡片。

## 字体、尺寸和间距

UI 使用 `system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC","Microsoft YaHei",sans-serif`，不下载额外字体。代码输入使用 `ui-monospace,SFMono-Regular,Consolas,monospace`。

页面标题 28/36px、分区标题 16/24px、正文 14/22px、注释 12/20px。手机页面标题 23/36px。常规字重 400、强调 500、标题 600。数字采用 tabular-nums。间距使用 4/8/12/16/24/32px，桌面内容横向 32px；主卡片圆角 10px，控件 6px，浮层 8–12px。桌面操作 36px、输入与选择器 40px；触屏主要操作至少 44px。

## 页面结构

- 一级导航：任务、数字员工、任务流、知识库、AI基础能力配置、执行明细、运营工作台。最近任务和工作空间切换 / 创建保留在侧栏。手机用同侧导航抽屉，不把七个入口挤进底栏。
- 页面标题和页内 tabs 用白底；下方浅灰画布容纳一个主要白卡。列表白表头，行间使用 `--line`；不使用外层重描边，也不把表头涂灰。
- 数字员工的岗位员工与代码实现同属数字员工；岗位列表、可复用任务流、知识库与运营审核使用真实数据表格。
- 运营审核采用主列表与应用级右侧详情抽屉，避免在白卡中再嵌入一整套“审核队列”页面。编辑后采纳、拒绝、停用、存入知识库在对应状态可用。
- 连接器接入方式只有 MCP 与 HTTP API。业务能力不作为协议分类；状态来自当前保存版本的实际检测结果。
- 讨论中人类偏右、AI 偏左，保持适度距离；气泡明确、引用为图标加文字，处理过程可展开。输入框保留模型、附件与发送控件。
- 交付文件逐份验收，通过、待修改与历史版本有文字状态；文件验收不伪装成总任务完成。

## 组件契约

| 组件 | 结构和行为 |
|---|---|
| 按钮 | `.primary/.secondary/.text-button/.icon-btn`；同层同尺寸；加载或禁用不重复提交；图标按钮具有可访问名称。 |
| 输入 | 可见标签、白底、细中性描边；hover / focus / disabled / error 独立；错误靠近字段，保留已填值。 |
| Select | 保留真实 `select` 的表单值和校验，`selects.js` 增强为 combobox。白色浮层、浅品牌色选中、勾选标志；不使用整行高饱和蓝底。支持 optgroup、长值、省略、禁用与空态；超过 8 项出现搜索。原生 multiple / 列表选择保留原交互。 |
| Select 键盘 | Tab、方向键、Home / End、Enter / Space、Esc、首字检索；关闭回到触发控件，搜索为空不改变当前值；弹窗中菜单处于同一顶层。 |
| 表格 | 白表头、浅行线、可读标题和说明、状态附文字；窄屏表格在局部滚动，页面本身不横向溢出。 |
| Dialog / Drawer | 对话框居中，详细审核为页面级右抽屉；关闭按钮可读，Esc 可关闭，操作结果保留真实后端错误。 |
| 更多菜单 | 使用顶层 popover，避免最后一行被表格容器裁剪；支持 Esc 与方向键。 |

## 验收原则

使用实际业务页面检查 1440px 桌面和 390px 手机。检查长中文、空列表、未连接状态、禁用态、输入错误、选择器搜索、键盘焦点与视口边缘浮层。所有示例数据要明确标记，不能把未连接工具或生成截图当作实际执行成功。功能状态由业务 API 决定，CSS 只负责呈现。
