# 慕雅居工作台 v0.55.0 下载

本分支专供下载。请直接选用下列 ZIP。目录里的旧版源码沿用主分支，使用本页的包即可，无需创建或合并 PR。

- [离线演示和 6 份模拟原表](https://github.com/2760932471-ai/-/raw/refs/heads/downloads/workbench-upgrade-0.55.0/muyaju-demo-0.55.0.zip)　解压并打开「慕雅居选品演示.html」。先读我.txt 内有三分钟演示说明。点「交叉核对」切换销量冲突与增长转弱。再点「总控协作」，展示试跑上架、再次交办、清单缺失和主动观察。页面展示模拟案例和概念主图，未联网读取商家数据。
- [工作台增量升级包](https://github.com/2760932471-ai/-/raw/refs/heads/downloads/workbench-upgrade-0.55.0/muyaju-upgrade-0.55.0.zip)　适用于 0.52.0、0.52.1、0.53.0 至 0.53.9、0.54.0。原工作台可直接运行下方命令。
- [完整工作台](https://github.com/2760932471-ai/-/raw/refs/heads/downloads/workbench-upgrade-0.55.0/ai-platform-0.55.0.zip)　用于独立安装。解压后按包内 README.md 启动。

## 现有 Codespace 升级

等正在运行的任务结束或暂停，在原终端按 Ctrl+C 停止服务。保留原目录、.env 及 DATA_DIR。请先保存本地改动，手动编辑过的自动生成示例页也请另存。使用支持 node:sqlite 的 Node.js 22 或更高版本，在原项目根目录执行下面的命令。

```bash
v=$(node -p "require('./package.json').version") &&
if [ "$v" != 0.55.0 ]; then
  git fetch origin downloads/workbench-upgrade-0.55.0 &&
  dir=$(mktemp -d) &&
  git show FETCH_HEAD:muyaju-upgrade-0.55.0.zip > "$dir/update.zip" &&
  unzip -p "$dir/update.zip" "from-$v.patch" > "$dir/update.patch" &&
  git apply --check "$dir/update.patch" &&
  git apply "$dir/update.patch"
fi && node scripts/backup-reports.mjs && npm run demo:muyaju && npm run start:muyaju
```

命令根据版本安全应用补丁。发生冲突时会中止，请保留现有文件。启动前会在 DATA_DIR/report-backups 下备份和校验已有报表库，重新生成本地模拟演示。后续正常启动用 `npm run start:muyaju`。

看到 0.55.0 后强制刷新工作台，使用原空间。已有 Chrome 插件 1.13.6 的用户无需重装。旧任务按原计划继续，使用新调度时请新建任务或重新规划。在线任务需要已有的模型配置和对应网站授权。保持端口私有。

## 本次更新

- 总控可提出新分析岗位和技能，先在本轮试跑。独立复核需要逐项核对异议，判断本轮证据是否足够，并单独决定是否可以上架。未解决的分歧要列出缺口。上架仅限本空间的只读分析。
- 「任务流 → 总控执行设置」可关闭自动上架，或给复核指定另一条已测试的模型连接。保持默认设置时，复核与分析可以使用同一个模型，分别请求。
- 「运营工作台 → 总控发现」可以指定观察方向。默认暂停。「只观察」记录线索，「自动立项」复查后可创建待确认的建议。没有授权的店铺操作不会执行。

## SHA-256

```text
d242d9b071cd4357285750c83f89766239b361e404d2780298426d26bbd73136  ai-platform-0.55.0.zip
aace302964d2a5710349894bbaf02e41cc5e37604622f02a1d8d1be1c3a7dcb1  muyaju-demo-0.55.0.zip
ff005e7ec26d2afb374fdc4394782f9139363f2ac3ceaa836a03e3876b5b25b2  muyaju-upgrade-0.55.0.zip
```
