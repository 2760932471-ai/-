# P25 实施与验收清单

## 基线

- [x] T001 核对工作区、私站版本与共享清单 sofia-production/shared.sha256，记录旧提示与评分反例到 specs/027-video-direction/research.md。
- [x] T002 完成 specs/027-video-direction/spec.md、plan.md、data-model.md、contracts/direction.md 与 checklists/requirements.md，核对空间隔离、已批准稿和费用边界。

## US1　选题与编剧（P1，最小可用范围）

- [x] T003 [US1] 在 sofia-production/tests/video-direction.mjs 先固定 A1–A3 的提示语、循环、不同目的、旧格式与不可拍反例。
- [x] T004 [US1] 在 sofia-production/studio/screenproof.js 做独立观众意图、引文与内容进展校对，保持事实门槛。
- [x] T005 [US1] 更新 sofia-production/studio/editorial.js 所有写稿与重排路径，按可用性与内容选择，并用本版材料构建策划。
- [x] T006 [US1] 在 sofia-production/studio/editorial-client.js 展示本版创作思路和原入口，验证旧稿与手动审稿。

## US2　导演（P1）

- [x] T007 [US2] 在 sofia-production/tests/video-direction.mjs 添加 B1–B3 的重复机位、刻意对照、动作和手动修改检查。
- [x] T008 [US2] 让 sofia-production/studio/editorial.js 把策划与可见依据交给分镜，按本版原文映射镜头。
- [x] T009 [US2] 复用 sofia-production/studio/shot-director.js 的重绑与取景能力，在副本中改善构图，重验实际镜头与摘要，展示实际处理。

## US3　复核与返工（P1）

- [x] T010 [P] [US3] 在 sofia-production/tests/voice.mjs 先写 C2 的正常静态、瞬时空白、持续异常、取消与读取失败测试。
- [x] T011 [US3] 在 sofia-production/studio/voice-film.js 对站内实际画面抽查、原位重绘与重验，保持原片校验。
- [x] T012 [US3] 在 sofia-production/tests/video-direction.mjs 核实 C1、C3 自动切换、费用边界、旧版读取和确认稿保护。

## 发布

- [ ] T013 更新 sofia-production/shared.sha256 并核对构建、完整回归、旧版兼容与画面对照，填入 specs/027-video-direction/verification.md。
- [ ] T014 更新 README.md、sofia-production/README.md、sofia-production/DESIGN.md 与回退说明，核对原站权限、发布与资源。
- [ ] T015 校验 deliverables/ 内可共享增量，推送 GitHub 并核对远端。

## 视觉导演的补充验收（发布前）

- [x] T016 [US2] 在 sofia-production/tests/direction-stage.mjs 以不同尺寸、镜次、动作和用户禁用条件验证 B4、B5，包含步幅、脚底接地与取景范围。
- [x] T017 [US2] 在 sofia-production/studio/shot-library.js、editorial.js、service.js 选择可用的站内示意，在 sofia-production/studio/shot-preview.js 中基于模型实际范围布光与试走，预演、合成共用画面，旧版与渲染协议不变。
- [ ] T018 [US2] 在 sofia-production/studio/shot-panels.js 标注适用范围，记录实际镜头与不同产品的验证结果到 specs/027-video-direction/verification.md。

## 创作复核

- [ ] T019 [US1] 在 sofia-production/tests/video-direction.mjs 验证不同目的的首稿与重排、检验词与同题选择，更新 studio/screenproof.js 和 studio/editorial.js，消除与委托相冲突的通用要求。
- [ ] T020 [US2] 以构建后的 studio.js 与真实镜头索引验收重点镜头链接、合并拆分、旧版本、不可用选项和文本转义，复查展示的画面信息。
- [ ] T021 [US3] 核对实际三维模型的走位、渲染遮挡、固定机位和本机抽样。复查在模板之外仍能工作，记录证据和已知范围。

- [ ] T022 [US2] 在 sofia-production/tests/video-direction.mjs 补目录基础模型遗漏口播部件对照，在 studio/shot-director.js、studio/shot-library.js 按本镜资产和已登记关系复核。避免添加产品分支。
- [ ] T023 [US2] 在 sofia-production/tests/direction-stage.mjs 核对三维试走的可见范围，调整 studio/shot-library.js 的取景与 studio/shot-preview.js 的视觉层级，输出独立的姿态对照。

- [ ] T024 [US1] 在 sofia-production/tests/video-direction.mjs 增加向往、选购、一般介绍、负面指令与混合委托的同题对照。核查 studio/editorial.js 中首稿、修稿、重排提示及 studio/screenproof.js 选稿，完善 studio/editorial-client.js 中的创作说明。
- [ ] T025 [US2] 在 sofia-production/tests/direction-stage.mjs 和 tests/video-direction.mjs 验证整组补件排除、可选机位试验失败、授权声明不变。更新 studio/shot-library.js 和 studio/editorial.js。
- [ ] T026 [US3] 使用 V39 构造已完成预演和待审稿任务，用本版分别回放、确认，核对脚本、原回执和记录。覆盖所有可试走模型的三个运镜选择。

- [ ] T027 [US3] 在 sofia-production/tests/voice.mjs 和 tests/video-direction.mjs 对照新旧导出与预演提示。在 studio/editorial.js 播放副本、studio/voice-film.js 新站内导出中简化重复片头、进度和断行。用实际画布和离线渲染再看一轮。

## 顺序和并行

先规格和失败用例，按 US1、US2、US3 验收。T010 可独立执行。涉及发布的工作需先通过回归。每个用户故事的验收可按 quickstart.md 单独进入。
