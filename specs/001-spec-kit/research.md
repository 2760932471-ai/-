# 001 · 选择依据

- **集成方式**　[官方快速入门](https://github.com/github/spec-kit/blob/v1.5.1/docs/quickstart.md)的默认示例使用 Copilot。本仓库由 Codex 维护，选择 `codex` 的 `--skills` 模式。9 个技能随源码分发，各开发者不必把个人 Codex 配置放进仓库。
- **版本**　固定官方 `specify-cli==1.5.1`。初始化使用同版内置素材。保留安装清单，方便检查上游文件是否被意外改写。将来升级先在独立工作树比较差异。
- **现有仓库**　`scripts/pack-platform.py` 会递归收录 `scripts/`、`docs/` 和 `test/`。开发自检和示例放在根目录 `specs/`，保持部署包独立。根 README 使用指向 GitHub 的开发指南链接，兼顾解压后阅读。
- **分支**　使用默认本地规格指针，不安装额外的 Git 扩展。开发者可以沿用已有分支命名，切分支时需另外核实当前规格。
