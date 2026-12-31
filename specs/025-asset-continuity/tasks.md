# 025　实施与回放

## 基线与共用检查

- [x] T001 为 specs/025-asset-continuity/verification.md 记录旧版路由、选材顺序与播放基线。
- [x] T002 在 sofia-production/tests/asset-continuity.mjs 保存可重复的独立用例，先验证旧版不满足要求。

## US1　配置管理

- [x] T003 [US1] 在 sofia-production/studio/build-patches.mjs 与 library-config.js 复用 workspace.js 的空间检查，支持 A1 的配置与路由。
- [x] T004 [US1] 在 sofia-production/studio/gallery.js、try-shot.js 管理筛选、试镜、只读、跨页和资源回收。验证 A2、A3。
- [x] T005 [US1] 在 sofia-production/studio/film.html、film-client.js 等去除任务中的管理界面，兼容原地址。验证 A1、A2。

## US2　资产使用

- [x] T006 [US2] 在 sofia-production/studio/editorial.js 先复核全三维方案，保护原稿与授权。验证 B1。
- [x] T007 [US2] 在 sofia-production/studio/study.js 与 stills.js 基于原始证据为旧版与新任务匹配可用三维物件。验证 B2、B3、B4。
- [x] T008 [US2] 在 sofia-production/studio/study-stage.js 与 shot-panels.js 使用真实文件、同一播放器和同一导出画布。验证 B2、B3。

## US3　选材结果与边界

- [x] T009 [US3] 在 sofia-production/studio/editorial-client.js、discussion-client.js、discussion.js 统一来源、使用状态和排错。验证 C1、C2。
- [x] T010 [US3] 在 sofia-production/tests/asset-continuity.mjs 等核对跳转、失败、隔离、退回和既有视频任务。验证 C3。

## 交付

- [x] T011 更新 README.md、sofia-production/README.md、sofia-production/shared.sha256 与 specs/025-asset-continuity/verification.md。按原权限部署并核对交付。

顺序为 T001、T002，随后依次执行各故事，最后 T011。各故事均有可单独运行的检查。
