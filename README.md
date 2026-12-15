# 慕雅居工作台 v0.54.0 下载

本分支专供下载。请直接选用下列 ZIP。目录里的旧版源码沿用主分支，使用本页的包即可，无需创建或合并 PR。

- [离线演示和 6 份模拟原表](https://github.com/2760932471-ai/-/raw/refs/heads/downloads/workbench-upgrade-0.54.0/muyaju-demo-0.54.0.zip)　解压并打开「慕雅居选品演示.html」。先读我.txt 内有三分钟演示说明。可在「交叉核对」切换销量冲突和增长转弱。页面展示模拟案例和概念主图，未联网读取商家数据。
- [工作台增量升级包](https://github.com/2760932471-ai/-/raw/refs/heads/downloads/workbench-upgrade-0.54.0/muyaju-upgrade-0.54.0.zip)　适用于 0.52.0、0.52.1 和 0.53.0 至 0.53.9。原工作台可直接运行下方命令。
- [完整工作台](https://github.com/2760932471-ai/-/raw/refs/heads/downloads/workbench-upgrade-0.54.0/ai-platform-0.54.0.zip)　用于独立安装。解压后按包内 README.md 启动。

## 现有 Codespace 升级

等正在运行的任务结束或暂停，在原终端按 Ctrl+C 停止服务。保留原目录、.env 及 DATA_DIR。请先保存本地改动，手动编辑过的自动生成示例页也请另存。使用支持 node:sqlite 的 Node.js 22 或更高版本，在原项目根目录执行下面的命令。

```bash
v=$(node -p "require('./package.json').version") &&
if [ "$v" != 0.54.0 ]; then
  git fetch origin downloads/workbench-upgrade-0.54.0 &&
  dir=$(mktemp -d) &&
  git show FETCH_HEAD:muyaju-upgrade-0.54.0.zip > "$dir/update.zip" &&
  unzip -p "$dir/update.zip" "from-$v.patch" > "$dir/update.patch" &&
  git apply --check "$dir/update.patch" &&
  git apply "$dir/update.patch"
fi && node scripts/backup-reports.mjs && npm run demo:muyaju && npm run start:muyaju
```

命令根据版本安全应用补丁。发生冲突时会中止，请保留现有文件。启动前会在 DATA_DIR/report-backups 下备份和校验已有报表库，重新生成本地模拟演示。后续正常启动用 `npm run start:muyaju`。

看到 0.54.0 后强制刷新工作台，使用原空间。已有 Chrome 插件 1.13.6 的用户无需重装。旧任务按原计划继续，使用新调度时请新建任务或重新规划。在线任务需要已有的模型配置和对应网站授权。保持端口私有。

## SHA-256

```text
2d64a226109bd7a08f1a48d1192eed3b20842464cb75f7e92510141b713b2753  ai-platform-0.54.0.zip
77a4623c758bb4b66d94ff9efb557742df1a6fe8951716b8adb964fc68ba1907  muyaju-demo-0.54.0.zip
5e5bb32f51a7562509fc0dff5937a314b2e6a1ee1c54c64915de5c108dfcdc3d  muyaju-upgrade-0.54.0.zip
```
