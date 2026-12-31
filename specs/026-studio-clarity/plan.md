# P24　制作选项、旁白与三维资产库

分支 main · 2026-12-31 · [规格 026](spec.md)

## 概要

优先解决任务提交时不清楚交付物的问题。随后统一有声预演操作栏和品牌链接状态，最后调整资产查找、试镜与资料下载的层次。保留已有内容和授权路径。

## 技术背景

沿用 Worker 打包的原生 JavaScript、CSS、配置页组件与影子树。无新增生产依赖。使用 Node 24、临时存储、合成委托、现有交互测试和样式检查。复用 81 件重建模型、4 个补件和当前身份的自建资产，按目录数据计算分类。过滤无需请求模型，首次打开不读取三维网格。

## 章程检查

立项与设计结束时均通过。先在 V38 记录可复现差异，再按验收场景测试。无数据迁移、费用扩大、跨空间读写或真实渲染。以原私站可见范围发布，保留 V38 作为恢复点。

## 项目结构

- [调研](research.md)、[数据](data-model.md)、[交互约定](contracts/ui.md)、[使用验证](quickstart.md)、[设计规则](../../sofia-production/DESIGN.md)和[任务](tasks.md)与本规格一起维护。
- `sofia-production/studio` 为两份源码共享的前端。`film-client.js` 与 `editorial-client.js` 负责制作方式，`shot-panels.js`、`film.css` 和 `discussion.css` 管理预演。`gallery.js`、`gallery.css`、`library-config.js` 和 `try-shot.js` 负责图库与镜头预览。
- 回归用例在 `sofia-production/tests` 及私站构建的对应目录。保持原离线包与云端读写契约。

## 风险与控制

互斥项切换可能留下授权，按钮排列可能受全局边距影响，旧地址可能与新筛选冲突。通过请求体核对、同组等高验证、历史链接回放和离线版测试分别覆盖。浏览器未实际观察时在验收中逐项列明。
