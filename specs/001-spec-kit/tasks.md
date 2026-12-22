# 001 · 任务与验收

[规格](spec.md) · [计划](plan.md) · [复核操作](quickstart.md)

## 项目接入

- [x] T001 [US1] FR-01 在独立工作树配置 Codex 技能与 Bash 模板，核对 `.specify/integration.json` 及官方许可证。
- [x] T002 [US1] FR-01 检查 `.agents/skills/` 的 9 个技能均被 Codex 识别，官方受管文件没有缺失或改写。
- [x] T003 [US1] FR-02 在 `.specify/memory/constitution.md` 中记录原数据、分站取证、断点恢复、原图读取和费用边界。
- [x] T004 [US1] FR-02 从 `README.md` 和 `AGENTS.md` 进入 `specs/README.md`，验证本示例的文档链接和前置条件。

## 隔离和回归

- [x] T005 [US2] FR-03 运行 `specs/check.py`，验证有本地指针和无本地指针时的隔离行为。
- [x] T006 [US2] FR-01、FR-03 在临时副本中验证缺少技能、未选择规格时的错误信息。
- [x] T007 [US3] FR-04 比对运行目录与接入前版本，校验 `deliverables/SHA256SUMS-0.57.15.txt` 和插件读取脚本。

## 验证记录 · 2026-12-22

- 在干净的临时检出目录中，Codex 识别并启用 9 个仓库技能。`specify integration status --json` 报告 22 份受管文件无缺失、无改写。
- `python3 specs/check.py` 在有无本地指针的情况下均通过。移走一个技能后，自检按预期报出该文件。没有指针时，前置检查按预期停止。示例规格、计划与任务能相互定位。
- `node --test test/muyaju-copy.test.js` 的 21 项迁移测试和 `npm run check:recovery` 均通过。插件读取脚本和两个压缩包校验通过，应用与插件源码未改动。
- 验证使用本地技能枚举、合成数据和临时文件，未调用模型、登录商家账号或操作正在运行的 Codespace。
