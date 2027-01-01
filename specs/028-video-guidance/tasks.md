# P26　任务与验收

路径一律相对仓库根目录。需求见 [规格](spec.md)，设计见 [计划](plan.md)。

## 准备

- [x] T001 核对当前分支和线上版，隔离目录读取用户报告，按章程在 specs/028-video-guidance 写场景与计划。
- [x] T002 复查 sofia-production/studio/research.js、shot-library.js、editorial.js 的选材、选稿与复验路径，保存可复现条件到 research.md。

## US1　从委托到实际产品

- [x] T003 [US1] 在 sofia-production/tests/video-guidance.mjs 先以 A1–A4 复现匹配、串选、个人产品和摘要问题。
- [x] T004 [US1] 在 sofia-production/studio/research.js、shot-library.js 核对目录、相似名、完整品名、显式和矛盾选择，包含收据校验。
- [x] T005 [US1] 在 sofia-production/studio/screenproof.js、editorial.js 过滤脚本选材，补全只有系列名时的观察依据，覆盖重写。
- [x] T006 [US1] 在 sofia-production/studio/shot-director.js 验证实际主体与配件，覆盖重编和最终复验。

## US2　避坑题材

- [x] T007 [US2] 在 sofia-production/tests/video-guidance.mjs 为 B1–B4 增加同题选稿、手选和自动重排回归。
- [x] T008 [US2] 在 sofia-production/studio/registry.js、editorial.js 把推荐、六步功能和画面边界传给写稿、重排与分镜。
- [x] T009 [US2] 在 sofia-production/studio/screenproof.js、editorial.js 核对具体原话、因果和可拍依据，防止只报标签。通过真实制作流程验证。

## US3　无需重填的纠正入口

- [x] T010 [US3] 在 sofia-production/tests/video-guidance.mjs 验证 C1–C3 对旧任务的解释、无副作用接续和费用边界。
- [x] T011 [US3] 在 sofia-production/studio/service.js、editorial-client.js、discussion-client.js、film-client.js 显示写稿前匹配和实际选择，保留旧稿、复用委托并核对界面。

## 复核与发布

- [ ] T012 对照 sofia-production/shared.sha256、独立构建、线上旧版、临时交付及其他空间运行回归，在 specs/028-video-guidance/verification.md 写验收边界。
- [ ] T013 更新 README.md、sofia-production/README.md，核对原私站、GitHub 和 deliverables 的增量与回退。

## 执行顺序

先复现再改动。US2 依赖产品范围，US3 使用前两项的结果。每个场景均有独立用例。最后检查错误数据、其他空间、历史版本、手工偏好与权限。
