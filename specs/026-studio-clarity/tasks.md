# 实施与验收清单

## 准备与基线

- [x] T001 对照 specs/026-studio-clarity/spec.md 和 025 约束，完成 sofia-production/DESIGN.md，确认无数据变更。
- [x] T002 在 sofia-production/tests/studio-clarity.mjs 验证 V38 的制作选择、旁白对齐和主分类基线。

## US1　交付方式（P1，首个可用单元）

- [x] T003 [US1] 在 sofia-production/studio/editorial-client.js 和 film-client.js 落实 A1–A2 的单选、费用与互斥授权。
- [x] T004 [US1] 在 sofia-production/studio/discussion-client.js 与 discussion.css 完成 A3 的状态反馈、焦点与已填信息保护。
- [x] T005 [US1] 在 sofia-production/tests/studio-clarity.mjs 核对各模式提交、节流、撤回授权、失败和旧版流程。

## US2　旁白与品牌（P1）

- [x] T006 [P] [US2] 在 sofia-production/studio/film.css 统一操作与下拉高度、品牌链接状态，验证 B1 与 B3。
- [x] T007 [US2] 在 sofia-production/studio/shot-panels.js、film-client.js 减少重复提示，保留授权、状态与许可，验证 B2 与 B3。
- [x] T008 [US2] 在 sofia-production/tests/studio-clarity.mjs 核对预演、试听、取消、下载和改节奏。

## US3　图库浏览（P1）

- [x] T009 [P] [US3] 在 sofia-production/studio/gallery.js、library-config.js 和 router.js 落实 C1 的物品分类与独立筛选，兼容旧参数。
- [x] T010 [US3] 在 sofia-production/studio/try-shot.js、gallery.js 与 gallery.css 处理 C2 的详情、工具与预览。
- [x] T011 [US3] 在 sofia-production/tests/asset-navigation.mjs 覆盖 C1–C3 的互斥计数、组合、旧链接、加载和权限回归。

## 发布

- [x] T012 在 specs/026-studio-clarity/verification.md 记录各组结果及回退方法，核对 sofia-production/shared.sha256，更新两份 README.md，同步 GitHub 与私站。

## 顺序和并行

准备、基线、三个故事和发布依次验收。US1 可先单独核对选择和请求。US2 样式与 US3 分类逻辑可以独立检查。每项验证完成后再合并交付，避免用技术标识替代行为核验。
