# 001 · 如何复核接入

在含 `.git` 的源码根目录执行。使用 Linux、Git、Bash 4+ 和 Python 3.11+。以下自检无需登录或联网。

```bash
python3 specs/check.py
python3 scripts/pack-browser.py --check-reader
(cd deliverables && sha256sum -c SHA256SUMS-0.57.15.txt)
```

应看到 9 个技能通过检查，读取脚本无差异，两个发布包均为 `OK`。
自检在临时目录用“重复升级时提示重启，保留原任务”生成示例目录和模板，验证严格前置条件。
它不会真正执行升级，也不会判断模型生成的设计是否合理。

在包含本次接入的干净检出中，检查本示例的文件关系。

```bash
SPECIFY_FEATURE_DIRECTORY=specs/001-spec-kit \
  .specify/scripts/bash/check-prerequisites.sh --json --require-spec --require-tasks --include-tasks
```

确认输出路径指向 `specs/001-spec-kit` 且列表含 `tasks.md`。此命令可更新本地指针，在另一项工作中请勿直接切换。
在支持项目技能的 Codex 中从仓库根目录打开新会话，输入 `$speckit-` 查看技能列表。
安装了指定版本 CLI 的维护者还可用 `specify integration status --json` 检查 `status` 为 `ok`，缺失和改写的受管文件数均为零。

要检验失败路径，在临时副本中移走一个技能后运行自检，确认退出码非零并指明缺失文件。
在没有指针、没有指定目录的干净检出中执行 `check-prerequisites.sh`，应要求选择规格，不会自动挑选历史任务。
