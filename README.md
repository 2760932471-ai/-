# 慕雅居工作台 0.56.3 · 边界 BI 上新监控与分站补证

回到原任务，继续核对已授权的报表。某个来源缺少有效数据时，总控根据可用的原始记录给出有限分析，说明哪些问题还没有答案。

| 下载 | 用途 |
| --- | --- |
| [Chrome 插件 1.13.11](https://github.com/2760932471-ai/-/raw/refs/heads/downloads/workbench-upgrade-0.56.3/chrome-connector-1.13.11.zip) | 支持在已授权的边界 BI 工作台识别「上新监控」入口 |
| [工作台升级包 0.56.3](https://github.com/2760932471-ai/-/raw/refs/heads/downloads/workbench-upgrade-0.56.3/muyaju-upgrade-0.56.3.zip) | 已有项目运行下方命令即可自动下载 |

## 已有 Codespace 的升级步骤

本分支仅供下载，无需合并分支。升级使用原项目目录、原工作空间及原报表库。

1. 保存未提交的改动，待正在写入的操作结束，在旧服务终端按 Ctrl+C 停服。保留原目录、环境设置和数据目录。
2. 在项目根目录运行以下整段命令。支持从 0.52.0、0.52.1、0.53.0 至 0.53.9、0.54.0、0.55.0 至 0.55.2、0.56.0 至 0.56.2 升级。已安装 0.56.3 时自动跳过补丁，仍会校验报表备份并启动工作台。若提示冲突，请保留原文件，避免强制覆盖。

```bash
v=$(node -p "require('./package.json').version") &&
if [ "$v" != 0.56.3 ]; then
  git fetch origin downloads/workbench-upgrade-0.56.3 &&
  dir=$(mktemp -d) &&
  git show FETCH_HEAD:muyaju-upgrade-0.56.3.zip > "$dir/update.zip" &&
  unzip -p "$dir/update.zip" "from-$v.patch" > "$dir/update.patch" &&
  git apply --check "$dir/update.patch" &&
  git apply "$dir/update.patch"
fi && node scripts/backup-reports.mjs && npm run start:muyaju
```

3. 确认启动信息中的总控版本为 0.56.3，保持端口私有。将插件 1.13.11 解压覆盖原插件目录，进入 `chrome://extensions` 点击「重新加载」，刷新工作台。

## 继续原任务

1. 在原工作空间打开任务，进入「执行步骤」，点「从此步继续」。保留工作台与相关报表标签页。进入「讨论」查看各站的已读和已保存行数。只有原始记录与任务范围、当前授权匹配时才能复用。
2. 调查竞店上新时，插件可识别边界 BI 工作台中的「上新监控」。进入后应核对上架时间、商品规格和价格。若网站要求登录、验证或授权，请在原页自行处理。
3. 一个站点无法回答问题时，总控可在本次任务允许的其他来源中补证。用户限定了网站或日期范围时，仍按原要求核对。仅有读取计数、未保留原文或超出目标范围的记录不能支持业务结论。
4. 有阶段报告时，点「查看阶段报告」核对来源、可用样本和未解决的问题。搜索热度只能说明需求线索，竞店上新只能说明供应动向。判断具体款式是否值得打样，仍需核对目标价格带内的同款成交及规格归属。

请勿把账号、排错记录、数据库、备份或客户资料提交到 GitHub。

## 下载文件 SHA-256

```text
1112723d982bab0392cbeb87dff6130aae3f3e6f617c478f91346f292d89c93b  chrome-connector-1.13.11.zip
a58a8f7d0dab902ffb5ad0afb2f19cbd3c68b776f66b0324a74df32bfbbb6779  muyaju-upgrade-0.56.3.zip
```
