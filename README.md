# 慕雅居工作台 0.56.2 · 分站保存和断点继续

在原任务继续，按批保存可核对的报表行。已核实的来源可复用，读取中的样本会标明缺口，不会替代独立复核。

| 下载 | 用途 |
| --- | --- |
| [Chrome 插件 1.13.10](https://github.com/2760932471-ai/-/raw/refs/heads/downloads/workbench-upgrade-0.56.2/chrome-connector-1.13.10.zip) | 更新已授权报表的浏览操作，识别普通新手引导 |
| [工作台升级包 0.56.2](https://github.com/2760932471-ai/-/raw/refs/heads/downloads/workbench-upgrade-0.56.2/muyaju-upgrade-0.56.2.zip) | 已有项目运行下方命令即可自动下载 |
| [完整工作台 0.56.2](https://github.com/2760932471-ai/-/raw/refs/heads/downloads/workbench-upgrade-0.56.2/ai-platform-0.56.2.zip) | 供新环境安装 |

## 已有 Codespace 的升级步骤

本分支仅供下载，无需合并分支。升级使用原项目目录、原工作空间及原报表库。

1. 保存未提交的改动，待正在写入的操作结束，在旧服务终端按 Ctrl+C 停服。保留原目录、环境设置和数据目录。
2. 在项目根目录运行以下整段命令。支持从 0.52.0、0.52.1、0.53.0 至 0.53.9、0.54.0、0.55.0 至 0.55.2、0.56.0 及 0.56.1 升级。已安装 0.56.2 时自动跳过补丁，仍会校验报表备份并启动工作台。若提示冲突，请保留原文件，避免强制覆盖。

```bash
v=$(node -p "require('./package.json').version") &&
if [ "$v" != 0.56.2 ]; then
  git fetch origin downloads/workbench-upgrade-0.56.2 &&
  dir=$(mktemp -d) &&
  git show FETCH_HEAD:muyaju-upgrade-0.56.2.zip > "$dir/update.zip" &&
  unzip -p "$dir/update.zip" "from-$v.patch" > "$dir/update.patch" &&
  git apply --check "$dir/update.patch" &&
  git apply "$dir/update.patch"
fi && node scripts/backup-reports.mjs && npm run start:muyaju
```

3. 确认启动信息中的总控版本为 0.56.2，保持端口私有。将插件 1.13.10 解压覆盖原插件目录，进入 `chrome://extensions` 点击「重新加载」，刷新工作台。

## 正式任务怎么继续

- 回到原空间和原任务，在「执行步骤」点「从此步继续」，「讨论」显示每站的已读和已保存行数。可用时点「查看阶段报告」。同一任务中符合复用条件的已保存结果可继续使用。变更授权、日期范围或品类后需重新核实。历史任务若只留下行数，没有保存可用的明细，仍需补采。
- 保留工作台和相关报表标签页。插件可关闭识别出的普通引导。登录、验证、授权或敏感确认请在网站原页自行处理，完成后回到原任务。
- 报告中的阶段判断只覆盖已核实的资料。证据之间有矛盾时应先核对统计周期、商品规格及指标口径。样本不足时保留缺口，避免将局部信号外推为长期趋势。

请勿把账号、排错记录、数据库、备份或客户资料提交到 GitHub。

## 下载文件 SHA-256

```text
752e849dea54149e33517811bd8b94b2822c86e2f42e5e72a682df4985ef393c  chrome-connector-1.13.10.zip
fe22041fbba04895ef5f6e4a55b9afde49b24d73edda225023b2ce8a8865a3e1  muyaju-upgrade-0.56.2.zip
f87964f078f824042018a387710b762bbc48c0b775faa5d5790bff4584c29552  ai-platform-0.56.2.zip
```
