# 用 Spec Kit 开发 AI 数字员工

从源码仓库根目录开启 Codex 会话。项目已包含 Spec Kit 1.5.1 的 9 个技能和[开发章程](../.specify/memory/constitution.md)。
运行工作台、安装插件、给数字员工下达业务任务时，沿用原来的操作即可。

## 从一句话开始

在 Codex 对话中发送下面这段话。直接表达需求也可以，项目开发约定见 [AGENTS.md](../AGENTS.md)。

> $speckit-specify 用户重复运行升级命令时，如果已有唯一可用的新版工作台，显示可复制的重启命令。
> 有多个候选目录时列出路径，让我选择。保留原任务、附件和模型域名，不重复迁移，不自动启动。
> 先给出验收场景，本轮不改代码。

这是练习题。它不代表这个重启功能已经上线。下面是这条需求应当覆盖的情况。

| 前提 | 要看什么 |
| --- | --- |
| 一个有效新版和多个仅解压的空目录 | 重启命令指向含原工作空间数据的那一份，端口和域名授权保持原设置 |
| 两个有效新版 | 显示候选目录，不能只按更新时间选一个 |
| 目录缺少工作空间清单 | 说明缺少什么，不初始化空空间 |
| 只查看重启提示 | 原目录、任务、附件和服务进程保持不变 |

## 如何继续

技能名以 `$` 开头，用在 Codex 对话中。按需逐步调用，每一步都可以核对结果再继续。
想先看一份完整示例，请打开 [001 规格](001-spec-kit/spec.md)、[计划](001-spec-kit/plan.md)、[任务](001-spec-kit/tasks.md)和[验证方法](001-spec-kit/quickstart.md)。

| 阶段 | 在 Codex 中使用 | 预期结果 |
| --- | --- | --- |
| 描述需求 | `$speckit-specify` | 在 `specs/编号-短名/spec.md` 记录目标、范围和验收场景 |
| 消除歧义 | `$speckit-clarify` | 把影响结果的选择补回规格 |
| 规划改动 | `$speckit-plan` | 在 `plan.md` 列出模块、数据兼容性、风险和验证方法 |
| 检查需求 | `$speckit-checklist` | 检查需求遗漏，例如是否明确了无权限和失败场景 |
| 拆分任务 | `$speckit-tasks` | 在 `tasks.md` 按使用场景列出可执行的检查和修改 |
| 交叉核对 | `$speckit-analyze` | 查找规格、计划、任务之间的冲突和漏项 |
| 实施与验证 | `$speckit-implement` | 根据已确定的范围修改代码并运行相关测试 |
| 复核结果 | `$speckit-converge` | 对照规格检查实现，把遗留工作写回任务清单 |
| 修订项目规则 | `$speckit-constitution` | 仅在团队开发规则变化时更新章程 |

## 换会话或工作目录

`.specify/feature.json` 只在本机记录当前规格，不提交。切换 Git 分支不一定会切换规格。
在终端从源码根目录核对当前路径，以下命令不改指针。

```bash
.specify/scripts/bash/check-prerequisites.sh --paths-only --json
```

新检出还没选定规格时，可以直接告诉 Codex “继续 `specs/001-spec-kit`，只核对验收结果”。
并行开发时各用一份工作目录。若设置过 `SPECIFY_FEATURE_DIRECTORY`，开始新需求前先检查它是否仍指向旧目录。

## 本地验证与版本维护

- 在带 Git 元数据的 Linux 源码目录中运行 `python3 specs/check.py`。需要 Git、Bash 和 Python 3.11+。自检只在临时目录演练，不调用模型或访问店铺。
- 只在维护工具版本时需要 Specify CLI。装有 uv 的开发环境可用 `uvx --from specify-cli==1.5.1 specify integration status --json` 检查。首次获取工具需要网络。
- 已有源码无需再次初始化。更新时在独立副本中测试，然后检查受管文件、项目章程和既有规格的差异。不要将个人 `CODEX_HOME`、密钥或本地状态提交到仓库。
- [官方快速入门](https://github.com/github/spec-kit/blob/v1.5.1/docs/quickstart.md) · [发布版本](https://github.com/github/spec-kit/releases/tag/v1.5.1) · [MIT 许可](../.specify/LICENSE)
