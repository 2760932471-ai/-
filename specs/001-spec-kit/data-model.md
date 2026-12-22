# 001 · 开发文件的作用范围

| 文件 | 归属 | 更新方式 |
| --- | --- | --- |
| `.specify/memory/constitution.md` | 项目共享 | 约束变化时记录版本和日期 |
| `specs/<编号>-<短名>/` | 每项变更一份 | `spec.md` 写场景，`plan.md` 列设计，`tasks.md` 按验证结果更新勾选 |
| `.specify/feature.json` | 单个工作副本，Git 忽略 | `feature_directory` 指向当前规格。显式指定的 `SPECIFY_FEATURE_DIRECTORY` 优先，部分脚本会将它写回本地指针 |
| `.specify/integrations/*.manifest.json` | 项目共享 | 官方初始化或升级生成，记录受管文件路径和 SHA-256 |

这些文件不读取工作空间数据库，不保存任务附件、凭据或客户身份。仓库中的需求编号与工作台里的任务 ID 相互独立。
