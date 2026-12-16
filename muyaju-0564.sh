#!/usr/bin/env bash
# 慕雅居工作台 0.56.3 → 0.56.4。下面的统一差异仅供 git apply 读取。
# 在原项目中运行 bash ./muyaju-0564.sh。加 --check 可只检查，不写入项目。
set -Eeuo pipefail
umask 077
printf '%s\n' '正在检查慕雅居工作台，目标版本 0.56.4。'
stop() { printf '已停止。%s\n' "$*" >&2; exit 1; }
trap 'rc=$?; printf "执行失败，脚本第 %s 行，退出码 %s。请查看上方报错。\n" "$LINENO" "$rc" >&2; exit "$rc"' ERR
[[ $# == 0 || ( $# == 1 && $1 == --check ) ]] || stop '请运行 bash ./muyaju-0564.sh'
if [[ ! -f package.json || ! -f scripts/start-muyaju.mjs ]]; then
  cd -- "$(dirname -- "${BASH_SOURCE[0]}")"
fi
[[ -f package.json && -f scripts/start-muyaju.mjs && -f scripts/backup-reports.mjs && -f public/deliberation.js ]] ||
  stop '没找到工作台。请将此脚本放到原 Codespace 内和 package.json 同级的目录。'
for tool in node npm git mktemp sha256sum; do
  command -v "$tool" >/dev/null || stop "找不到 $tool，请使用原 Codespace 的 Bash 终端。"
done
version=$(node -p "require('./package.json').version")
printf '项目目录 %s\n当前版本 %s\n' "$PWD" "$version"
[[ $(node -p "require('./package.json').name") == muyaju-digital-employee ]] || stop '不是慕雅居工作台项目，未修改文件。'
[[ $version == 0.56.3 || $version == 0.56.4 ]] || stop '此文件仅适用于 0.56.3 或 0.56.4，未修改项目。'
node -e "require('node:sqlite')" >/dev/null || stop '当前 Node.js 缺少 SQLite 支持。请使用带 node:sqlite 的 Node.js 22.13 以上版本。'
if [[ $version == 0.56.3 ]]; then
  patchfile=$(mktemp)
  trap 'rm -f -- "$patchfile"' EXIT
  cat > "$patchfile" <<'END_MUYAJU_0564_PATCH_9d3f'
diff --git a/PROJECT_CONTEXT.md b/PROJECT_CONTEXT.md
index 81a91f0..25f393c 100644
--- a/PROJECT_CONTEXT.md
+++ b/PROJECT_CONTEXT.md
@@ -1,5 +1,10 @@
 # 项目交接：AI数字员工协作工作台
 
+## V0.56.4 原任务停止补采并继续分析
+
+- 慕雅居选品负责人暂不访问天猫。插件仍为 v1.13.11，报表库沿用原结构。
+- 有已保存报表的选品调研可在原任务「讨论」页点「用已有数据出报告」。停止补采，按当前授权核实原始行，继续分析和复核。未核实项保留为缺口。逐日或全量采集不适用。
+
 ## V0.56.3 分站补查与有限结论
 
 - 在授权范围内识别边界 BI 上新监控卡片，支持从达摩盘上级商品榜筛选名称匹配的样本，保留原始坐标与榜单范围。
diff --git a/README.md b/README.md
index 35ecfdb..721ec8f 100644
--- a/README.md
+++ b/README.md
@@ -1,10 +1,12 @@
-# AI数字员工协作工作台 · V0.56.3
+# AI数字员工协作工作台 · V0.56.4
 
-[工作台 v0.56.3](deliverables/ai-platform-0.56.3.zip) · [Chrome 插件 v1.13.11](https://github.com/2760932471-ai/-/raw/refs/heads/downloads/workbench-upgrade-0.56.3/chrome-connector-1.13.11.zip) · [独立浏览器助手](public/report-computer.zip)
+[工作台 v0.56.4](deliverables/ai-platform-0.56.4.zip) · [Chrome 插件 v1.13.11](https://github.com/2760932471-ai/-/raw/refs/heads/downloads/workbench-upgrade-0.56.3/chrome-connector-1.13.11.zip) · [独立浏览器助手](public/report-computer.zip)
 
-## 继续选品调研
+## 在原任务用已有报表出报告
 
-原任务已保存表格但未匹配时，先更新工作台和 Chrome 插件，回到「执行步骤」点「从此步继续」。总控核对原始行、品类、价带及当前授权。能回答部分问题的样本可进入分析，未确认的交易、时间范围与规格单列。没有可用行时，按目标评估其余已授权来源。指定范围、逐日或全量任务仍按原要求核对。
+慕雅居选品负责人暂不访问天猫，缺少买家评价时会在报告中说明。已安装 Chrome 插件 v1.13.11 的用户只需[更新工作台](#1-更新工作台)，重启服务后强制刷新。
+
+已有报表记录的选品调研，打开原任务，在「讨论」页点「用已有数据出报告」。总控停止补采，按当前授权核对已保存的原始行，继续分析和复核，列出证据范围与缺口。仅有行数不能支持打样建议。逐日同步与全量采集仍按原要求验收，不能用样本代替完整数据。
 
 插件可从边界 BI 工作台的图文卡片识别「上新监控」。当目标包含竞店上新，且存在唯一匹配的只读入口时，工作台可以进入并回读。达摩盘仅能选到上级类目时，只按商品名称筛选能对应目标的单品样本，排名保留原榜口径。
 
@@ -19,7 +21,7 @@
 
 - **规划未完成**　打开「执行步骤」点「重试规划」。新版保留完整调研方案，单步只展示摘要。若计划仍不合格，查看具体步骤和字段。旧版没有保存具体字段时无法还原。
 - **执行上限**　在「执行步骤 → 规划依据与执行设置」查看本轮生效的设置。并行数限制同时运行的步骤，步骤上限限制计划规模。常规任务每轮调用上限控制执行用量，启动步骤和部分决策会计数，也会给后续步骤留余量。模型请求另行记录。修改设置后需要重新规划才能应用到原有计划。单独查询天猫仍按常规任务计数。
-- **天猫本机验证**　同时更新工作台和插件。仅在原天猫页面处理网站验证。遇到跳转、加载或需要登录时，点「检查原天猫标签页」可定位到原页，工作台会等到可读后再继续。
+- **单独查询天猫时的本机验证**　同时更新工作台和插件。仅在原天猫页面处理网站验证。遇到跳转、加载或需要登录时，点「检查原天猫标签页」可定位到原页，工作台会等到可读后再继续。
 
 ## 从经营目标开始
 
@@ -32,14 +34,14 @@
 - 如果明确要求查 1688 报价，遇到网站验证时点「接管浏览器 → 用本机 Chrome 继续」。也可在「AI 基础能力配置 → 连接器 → 1688」点「用本机 Chrome」，让这个浏览器在当前工作空间的新查价任务使用本机。首次需核对工作空间并确认插件授权。三站报表授权不包含这项权限。
 - 保留工作台和 1688 标签页，在 1688 原页自行完成验证。回到任务可点「查看原搜索页」。只有原任务仍在等待相同的查询时才接收报价。若在服务器上处理，点「重新打开 1688」重新载入。服务器和本机的登录状态分开保存，打开普通链接不会把登录状态同步到服务器。
 
-## 天猫要求滑块验证时
+## 单独查询天猫时的验证（不适用于慕雅居选品负责人）
 
 - 在「接管浏览器」中核对域名，直接在当前页面按住滑块拖动。天猫已登录时也可能要求验证。弹窗消失并能继续浏览后，点「保存并继续任务」。页面出错时可点「重新打开天猫」，仍保留的任务会优先回到原商品或搜索页。
 - 想直接在日常 Chrome 操作，点「用本机 Chrome 继续」，首次使用需在插件确认天猫权限。也可提前在「AI 基础能力配置 → 连接器 → 天猫」点「用本机 Chrome」。此选择对当前浏览器和工作空间的后续天猫评价任务生效。已有专用网站连接的任务沿用原连接。三站报表与天猫分别授权。
 - 更新到插件 1.13.11 后，保留任务和天猫标签页。在天猫标签页自行完成验证，回到工作台。5 分钟内，插件确认原商品的评价入口、评价或原搜索结果已出现，工作台才会自动续办。刷新过工作台或超时后，可在原任务点「用本机 Chrome 继续」。插件不上传登录凭据。停用时在天猫卡片点「断开天猫插件」。
 - 网站是否通过验证、开放评价由天猫决定。请勿将标有 Feedback 的反馈二维码用作登录。无法访问时也可把获准使用的评论导出表附到任务。
 
-## V0.56.3 选品演示
+## V0.56.4 选品演示
 
 [工作台升级步骤](#1-更新工作台) · [下载离线演示包](https://github.com/2760932471-ai/-/raw/refs/heads/downloads/workbench-upgrade-0.56.1/muyaju-demo-0.56.1.zip) · [销售演示提纲](docs/慕雅居选品演示与验收.md)
 
@@ -65,7 +67,7 @@
 
 可以直接说 **帮慕雅居判断这款花洒是否值得升级，先看附件里的售后记录，缺什么再查，列出可能推翻建议的依据。** 想指定范围时，说「只用附件」「必须核对边界 BI」或「优先参考达摩盘」。三种说法的访问范围不同。
 
-- **先确定要做的决定。** 总控列出待验证的判断、反例、所需原始字段和结束条件。查一个标价、比较两个款式和判断销量趋势需要不同的证据。方法和来源由本次目标决定。慕雅居选品优先考虑已授权的三站，也可使用工作空间材料、已登记的其他报表入口或天猫可见评价。自定义网站仅读保存入口的可见表格。
+- **先确定要做的决定。** 总控列出待验证的判断、反例、所需原始字段和结束条件。查一个标价、比较两个款式和判断销量趋势需要不同的证据。方法和来源由本次目标决定。慕雅居选品优先考虑已授权的三站，也可使用工作空间材料或已登记的其他报表入口。自定义网站仅读保存入口的可见表格。
 - **看完再决定下一步。** 若已有材料和已读数据足够，总控可跳过非必查的报表。发现冲突时，可调整剩余报表的核查顺序和重点。复核要能回到原始行。缺销量分母时，增加同类退款笔数无法说明退货率。找不到分母时，留下缺口和可用线索。
 - **独立检查进展。** 对支持进展监控的调研，工作台分开记录新增行和新增判断依据。未取得新依据时给一次定向补查机会，仍无进展就停止扩读。换行号、换网址或不断追加同类商品不会无限续读。长时间未能核实边界还有时间保护。明确要求逐日入库或全量读取时另行检查日期、截断和表尾。只读样本不会标成完整日报。
 
@@ -104,7 +106,7 @@ v0.53.4 和 v0.53.5 的这类任务在首步暂停、启用进展监控且没有
 
 ## 三站任务提示「本轮浏览器调用预算已用完」
 
-工作台 v0.56.3 搭配插件 v1.13.11，在默认设置和总控浏览授权下，对三站报表任务的模型调用、点击和滚动均不设固定次数。使用过自定义上限的空间，可在「任务流 → 总控执行设置」勾选「按数据进展监控报表取数」再运行。模型服务仍按实际请求计费。旧插件及未获总控浏览授权的连接不具备这项能力。
+工作台 v0.56.4 搭配插件 v1.13.11，在默认设置和总控浏览授权下，对三站报表任务的模型调用、点击和滚动均不设固定次数。使用过自定义上限的空间，可在「任务流 → 总控执行设置」勾选「按数据进展监控报表取数」再运行。模型服务仍按实际请求计费。旧插件及未获总控浏览授权的连接不具备这项能力。
 
 在「讨论 → 任务浏览器」查看每次滚动新增多少有效行。独立检查会识别空滚、往返和没有变化的点击。只有确认当前表格已到底、没有截断和待翻页提示，才能确认这一范围已读完。日期不能核实、只有汇总、遇到循环或权限问题时会保留已读范围并列出缺口。不会把近 7 天汇总拆成 5 份日报。
 
@@ -128,7 +130,7 @@ v0.53.4 和 v0.53.5 的这类任务在首步暂停、启用进展监控且没有
 
 在「任务」发送 **去达摩盘看看花洒有哪些热销新品，列出看得到的销量、排名和统计周期，附上数据来源。缺哪项就说清楚。** 不用提前打开或核对报表。换个问题，例如 **去生意参谋查花洒的搜索需求，告诉我哪些词值得关注，给出依据。**
 
-1. 用 Node.js 22 或更高版本在本版工作台目录运行 `npm run start:muyaju`。确认启动信息是 v0.56.3，Codespaces 端口保持私有。在慕雅居空间确认已配置并测试通过分析模型。
+1. 用 Node.js 22 或更高版本在本版工作台目录运行 `npm run start:muyaju`。确认启动信息是 v0.56.4，Codespaces 端口保持私有。在慕雅居空间确认已配置并测试通过分析模型。
 2. 用平时登录商家网站的 Chrome 解压 [插件 v1.13.11](public/cloud-browser.zip)。进入 `chrome://extensions`，开启开发者模式，加载包含 `manifest.json` 的文件夹。已有插件就覆盖原目录，点插件卡片「重新加载」，刷新工作台。
 3. 在「AI基础能力配置 → 技能 → 浏览器执行智能体」点「连接 Chrome 插件」或「管理插件授权」。选中要查的网站和「允许总控根据任务浏览所选网站」，确认工作空间、域名与当前登录店铺。若当前仅支持固定报表，请重新授权总控浏览。
 4. 在工作台发任务，保持标签页打开。总控先看可用入口，再决定点击或滚动，每一步都重新读取页面。遇到登录、验证、店铺身份或访问权限问题时，按具体提示处理。可在讨论区查看进度、执行明细查看操作、证据链查看来源和数据行。无需本机助手。
@@ -153,7 +155,7 @@ v0.53.4 和 v0.53.5 的这类任务在首步暂停、启用进展监控且没有
 
 使用 Codespaces 服务器上的浏览器时，网站看到的是服务器的网络地址。在「慕雅居 → AI基础能力配置 → 技能 → 浏览器执行智能体」查看 **报表浏览器**。若边界 BI 显示新加坡且账号仍是「--」，请先在有权访问这些网站的中国大陆电脑上连接本机。
 
-1. **工作台**　在原 Codespace [更新工作台](#1-更新工作台)，看到 v0.56.3 后刷新原工作台。保持端口私有。
+1. **工作台**　在原 Codespace [更新工作台](#1-更新工作台)，看到 v0.56.4 后刷新原工作台。保持端口私有。
 2. **办公电脑**　在同一网页点 **连接本机 → 下载本机助手**，完整解压。Mac 打开 `启动本机浏览器.command`。Windows 安装 Node.js 22 或以上版本后打开 `启动本机浏览器.cmd`。已有完整项目也可在电脑的项目目录运行 `npm run browser:local`。无需 Chrome 插件。
 3. **配对**　在这台电脑的 Chrome 中输入助手窗口显示的 12 位一次性连接码。按浏览器提示允许该工作台访问本地网络。看到 **本机已连接** 后，保持助手和工作台标签页打开。
 4. **验证**　分别登录所需站点，回到有权限的报表页面，在工作台点 **保存会话**。先发送“读取生意参谋报表”，在证据链里核对网址和实际表格内容。页面只显示账号、空白或加载动画时不能据此确认已取到报表。
@@ -161,7 +163,7 @@ v0.53.4 和 v0.53.5 的这类任务在首步暂停、启用进展监控且没有
 | 现象 | 操作 |
 | --- | --- |
 | 生意参谋右侧显示 Blocked | 已允许淘宝登录框 `havanalogin.taobao.com`。关闭旧接管窗口，重新登录。使用自定义业务页时也可点「淘宝独立登录」。 |
-| 达摩盘进度条停住 | 点「达摩盘首页」核对店铺，再点「重新打开网站」验证报表入口。v0.56.3 工作台可在普通浏览器对照相同入口。 |
+| 达摩盘进度条停住 | 点「达摩盘首页」核对店铺，再点「重新打开网站」验证报表入口。v0.56.4 工作台可在普通浏览器对照相同入口。 |
 | 边界 BI 显示境外地区且账号未识别 | 标题为「服务器」时点「改用本机」。标题为「本机」时核对这台电脑的代理分流和实际出口，重开报表页。 |
 
 **范围**　只切换当前空间的生意参谋、达摩盘和边界 BI，登录和后续取数使用同一执行位置。天猫、1688 和自定义网站沿用原配置。本机模式下，登录画面、输入和会话保留在电脑上，工作台接收报表的允许字段、来源及必要的执行状态。助手断开后停止本机取数，需重新连接或明确选择「切回服务器」。[查看安装、会话清理和访问排查](docs/浏览器执行智能体与选品分析接入.md#本机报表助手)
@@ -234,27 +236,19 @@ v0.53.4 和 v0.53.5 的这类任务在首步暂停、启用进展监控且没有
 
 ### 1. 更新工作台
 
-在原 Codespace 用 Node.js 22 或更高版本。先保存本地改动，关闭旧工作台标签页，再到运行服务的终端按 Ctrl+C 停止旧进程。沿用原项目目录、`.env` 和 `DATA_DIR`。已是 v0.56.3 时直接运行 `npm run start:muyaju`。
+在原 Codespace 用 Node.js 22 或更高版本。先保存本地改动，关闭旧工作台标签页，再到运行服务的终端按 Ctrl+C 停止旧进程。沿用原项目目录、`.env` 和 `DATA_DIR`。已是 v0.56.4 时直接运行 `npm run start:muyaju`。
 
-从 v0.52.0、v0.52.1、v0.53.0、v0.53.1、v0.53.2、v0.53.3、v0.53.4、v0.53.5、v0.53.6、v0.53.7、v0.53.8、v0.53.9、v0.54.0、v0.55.0、v0.55.1、v0.55.2、v0.56.0、v0.56.1 或 v0.56.2 升级时，在项目根目录运行下列命令。它从 GitHub 的独立下载分支取回[升级包](https://github.com/2760932471-ai/-/raw/refs/heads/downloads/workbench-upgrade-0.56.3/muyaju-upgrade-0.56.3.zip)，按 `package.json` 当前版本选择补丁。无需切换分支或合并 PR。
+从 v0.52.0、v0.52.1、v0.53.0、v0.53.1、v0.53.2、v0.53.3、v0.53.4、v0.53.5、v0.53.6、v0.53.7、v0.53.8、v0.53.9、v0.54.0、v0.55.0、v0.55.1、v0.55.2、v0.56.0、v0.56.1、v0.56.2 或 v0.56.3 升级时，将收到的 `muyaju-upgrade-0.56.4.zip` 上传到原项目根目录，保留原文件名。运行以下命令，按当前版本自动选择本地补丁，无需更换 Git 分支。
 
 ```bash
-v=$(node -p "require('./package.json').version") &&
-if [ "$v" != 0.56.3 ]; then
-  git fetch origin downloads/workbench-upgrade-0.56.3 &&
-  dir=$(mktemp -d) &&
-  git show FETCH_HEAD:muyaju-upgrade-0.56.3.zip > "$dir/update.zip" &&
-  unzip -p "$dir/update.zip" "from-$v.patch" > "$dir/update.patch" &&
-  git apply --check "$dir/update.patch" &&
-  git apply "$dir/update.patch"
-fi && node scripts/backup-reports.mjs && npm run start:muyaju
+bash <(unzip -p muyaju-upgrade-0.56.4.zip upgrade.sh)
 ```
 
-上面的命令会更新项目文件并用模拟资料重新生成 `deliverables/muyaju-selection-demo.html`。如自行编辑过这份示例，请先另存。启动前，`node scripts/backup-reports.mjs` 会按原 `DATA_DIR`（默认 `.data`）以只读方式打开各活动空间已有的 `reports.sqlite`，备份到该数据目录的 `report-backups/` 新子目录，校验副本并显示行数和已完成的逐日索引数。只备份报表库，任务、附件和其他工作台配置仍需按原方式备份。请勿上传数据目录或备份。
+启动前，`node scripts/backup-reports.mjs` 会按原 `DATA_DIR`（默认 `.data`）以只读方式打开各活动空间已有的 `reports.sqlite`，备份到该数据目录的 `report-backups/` 新子目录，校验副本并显示行数和已完成的逐日索引数。只备份报表库，任务、附件和其他工作台配置仍需按原方式备份。请勿上传数据目录或备份。
 
 本版沿用原报表表结构。新调研会区分榜单主体和所需指标，口径变化时会重新核对。达摩盘宽类目「卫浴」首次使用新规则时会重新核对，旧记录保留，避免把单个子类复用为全类目。没有读到新数据时，不会用空结果覆盖历史报表。若提示未找到库，请核对启动目录和 `DATA_DIR`。从未取得合格数据的空间可能尚未建库。
 
-以后启动慕雅居用 `npm run start:muyaju`。首次启动会安装官方 `agent-browser@0.45.0`，复用系统 Chromium 或下载浏览器。看到「总控 v0.56.3」后刷新 3000 端口的工作台，切换到「慕雅居」。静态预览不具备真实浏览器、迁移或模型调用能力。
+以后启动慕雅居用 `npm run start:muyaju`。首次启动会安装官方 `agent-browser@0.45.0`，复用系统 Chromium 或下载浏览器。看到「总控 v0.56.4」后刷新 3000 端口的工作台，切换到「慕雅居」。静态预览不具备真实浏览器、迁移或模型调用能力。
 
 | 终端提示 | 如何核对 |
 | --- | --- |
@@ -290,7 +284,7 @@ fi && node scripts/backup-reports.mjs && npm run start:muyaju
 
 ### 发起任务后，在哪里看浏览器
 
-升级到 v0.56.3 并刷新页面。进入「慕雅居 → AI基础能力配置 → 技能 → 浏览器执行智能体」，确认显示「agent-browser 已启动」。点「查 1688 报价」或「查天猫评价」，按需改掉示例商品，再发送。也可以直接在「任务」里新建委托。
+升级到 v0.56.4 并刷新页面。进入「慕雅居 → AI基础能力配置 → 技能 → 浏览器执行智能体」，确认显示「agent-browser 已启动」。单独查价或查评价时点「查 1688 报价」或「查天猫评价」，按需改掉示例商品，再发送。也可以直接在「任务」里新建委托。
 
 | 想试的功能 | 可直接发送的委托 | 预期结果 |
 | --- | --- | --- |
@@ -358,7 +352,7 @@ fi && node scripts/backup-reports.mjs && npm run start:muyaju
 
 ### 1688 选品与出图联调
 
-1. 在运行服务的 Codespace [更新工作台](#1-更新工作台)。检查终端出现 `总控 v0.56.3`，再强制刷新工作台。
+1. 在运行服务的 Codespace [更新工作台](#1-更新工作台)。检查终端出现 `总控 v0.56.4`，再强制刷新工作台。
 2. 在「AI基础能力配置 → 模型 → 模型适用场景与路由」核对每个场景的连接。只需为新增、已修改或待测试的对话模型运行「测试连接」。已指定固定模型的工作空间可点击「为新任务启用自动分工」。主图和详情图还需确认图片模型及密钥可用。
 3. 在「AI基础能力配置 → 连接器」检查 1688 卡片是否显示 agent-browser 已启动。可提前登录，或等任务遇到登录要求再接管。
 
@@ -415,7 +409,7 @@ V0.27 的通用分析可以针对影响决策的问题补查一轮知识库与
 
 在任务讨论中直接发送改图意见即可沿用已选商品和参考图重新出图。知识库支持 JPG、PNG、WebP 图片（8 MB）以及 MP4、WebM 视频（32 MB），通过标题、说明和字幕检索并打开原件。
 
-[下载 V0.56.3 启动包](deliverables/ai-platform-0.56.3.zip) · [账号登录与部署说明](docs/完整平台部署与真实生图.md)
+[下载 V0.56.4 启动包](deliverables/ai-platform-0.56.4.zip) · [账号登录与部署说明](docs/完整平台部署与真实生图.md)
 
 ### 总控分析与调用记录
 
@@ -649,7 +643,7 @@ npm run pack
 npm run deploy:preview
 ```
 
-`pack:browser` 从共用报表读取逻辑生成插件脚本并打包 `public/cloud-browser.zip`。`pack:computer` 生成 `public/report-computer.zip`。`demo` 更新当前预览。`demo:muyaju` 生成花洒演示。`pack` 需要 Python 3 并生成 `deliverables/ai-platform-0.56.3.zip`。`deploy:preview` 只向 gh-pages 发布 HTML 及 .nojekyll。推送成功不等于Pages站点已经构建上线。
+`pack:browser` 从共用报表读取逻辑生成插件脚本并打包 `public/cloud-browser.zip`。`pack:computer` 生成 `public/report-computer.zip`。`demo` 更新当前预览。`demo:muyaju` 生成花洒演示。`pack` 需要 Python 3 并生成 `deliverables/ai-platform-0.56.4.zip`。`deploy:preview` 只向 gh-pages 发布 HTML 及 .nojekyll。推送成功不等于Pages站点已经构建上线。
 
 `src/workforce/`包含能力目录、Skill、员工配置、模型/API/Codex适配、执行循环与团队任务。`public/workforce.js`为员工和能力中心界面。旧版规则与模拟发布保留兼容，V0.2说明及PRD中未实现条款不能当作本版已交付能力。
 
@@ -688,6 +682,6 @@ npm run deploy:preview
 
 每个候选保留商品详情链接、展示报价、可识别的起订量及回购率。售价、运费、渠道费用等尚未确定时，结果显示“利润待算”，可在清单内试算。实际利润取决于成交规格、采购数量和完整成本。
 
-**旧功能兼容**　使用本机 Chrome 读取其他平台商品或填写闲鱼发布草稿时，仍可选用[旧版扩展](public/cloud-browser.zip)。未启用独立浏览器的旧部署也保留扩展入口。慕雅居的天猫评论和 1688 选品使用工作台浏览器即可。
+**旧功能兼容**　使用本机 Chrome 读取其他平台商品或填写闲鱼发布草稿时，仍可选用[旧版扩展](public/cloud-browser.zip)。未启用独立浏览器的旧部署也保留扩展入口。单独查天猫评价或 1688 报价可使用工作台浏览器。慕雅居选品负责人暂不访问天猫。
 
 选品目标的讨论可以直接回复总控的使用场景问题，例如“给老客补货，优先考虑复购”。报价不足时也可在讨论中发送 1688 商品详情链接，每次最多核查四款。工作台只计入可核对的同款、同品类人民币报价。遇到登录要求时，从原任务接管浏览器。
diff --git "a/docs/\346\265\217\350\247\210\345\231\250\346\211\247\350\241\214\346\231\272\350\203\275\344\275\223\344\270\216\351\200\211\345\223\201\345\210\206\346\236\220\346\216\245\345\205\245.md" "b/docs/\346\265\217\350\247\210\345\231\250\346\211\247\350\241\214\346\231\272\350\203\275\344\275\223\344\270\216\351\200\211\345\223\201\345\210\206\346\236\220\346\216\245\345\205\245.md"
index d84063b..5f7045a 100644
--- "a/docs/\346\265\217\350\247\210\345\231\250\346\211\247\350\241\214\346\231\272\350\203\275\344\275\223\344\270\216\351\200\211\345\223\201\345\210\206\346\236\220\346\216\245\345\205\245.md"
+++ "b/docs/\346\265\217\350\247\210\345\231\250\346\211\247\350\241\214\346\231\272\350\203\275\344\275\223\344\270\216\351\200\211\345\223\201\345\210\206\346\236\220\346\216\245\345\205\245.md"
@@ -1,5 +1,9 @@
 # 浏览器执行智能体、五类分析与产品策划
 
+## 继续已有报表的选品任务
+
+慕雅居选品负责人暂不访问天猫。工作台 v0.56.4 沿用插件 v1.13.11。调研任务已保存报表时，可在原任务「讨论」页点「用已有数据出报告」。总控停止补采，用可核对的原始行继续分析和复核，明确说明缺口。这个入口不适用于逐日或全量任务。
+
 ## 先跑一单
 
 在原项目目录执行 `npm run start:muyaju`。首次启动时准备独立浏览器、创建或复用「慕雅居」、绑定选品负责人，并从默认空间补齐对话和图片模型。原有模型、任务和资料留在原空间。若花洒任务此前因缺少模型中断，可在「讨论」点「使用已连接模型重新规划」。服务启动时不会自动重跑这笔任务。
@@ -12,7 +16,7 @@
 
 在同一工作空间刷新或短暂掉线后，工作台尝试恢复原有插件连接。不会自动接管另一标签页的活跃连接，也不会在手动断开后自动连接。已连接的网站可用「检查网站」排查。若任务刚好停在浏览中断，回复「继续」，总控重新读取当前页面，不重复发送上一次未确认的点击。
 
-工作台 v0.56.3 配合[浏览器连接器 v1.13.11](../public/cloud-browser.zip)。适用于私有 Codespaces 工作台或本地 localhost、127.0.0.1 服务。静态预览只供查看界面。报表插件与本机助手、服务器浏览器可按空间切换。插件取数不需要助手、连接码、远程画面和服务器 Chromium。若服务明确禁用浏览器，插件也无法启用。
+工作台 v0.56.4 配合[浏览器连接器 v1.13.11](../public/cloud-browser.zip)。适用于私有 Codespaces 工作台或本地 localhost、127.0.0.1 服务。静态预览只供查看界面。报表插件与本机助手、服务器浏览器可按空间切换。插件取数不需要助手、连接码、远程画面和服务器 Chromium。若服务明确禁用浏览器，插件也无法启用。
 
 1. 在平时登录商家网站的 Chrome 中解压插件。打开 `chrome://extensions`，用开发者模式加载含 `manifest.json` 的文件夹。更新旧版时覆盖原文件夹再点卡片的「重新加载」。安装完请刷新工作台。受管理的 Chrome 若禁止安装，请联系管理员。
 2. 在目标空间测试分析模型。进入「AI基础能力配置 → 技能 → 浏览器执行智能体」，点「连接 Chrome 插件」或「管理插件授权」。核对 Chrome 当前店铺、工作空间和网站，勾选「允许总控根据任务浏览所选网站」。若提示仅支持固定报表，请重新授权总控浏览。
@@ -40,7 +44,7 @@
 
 ### 三站有空表时如何核对
 
-v0.56.3 和插件 v1.13.11 会区分加载中、表头已出现和已读到业务行。点击不同的栏目和日期不会计作连续重复点击同一入口。无效滚动、来回切换和长时间无进展仍会触发检查。搜索排行可识别带排序图标、分组或固定表头的部分表格。只有序号的占位行不作为证据，真实的零值会保留。网址中的日期只能用于核对，单靠地址不能证明数据属于某一天。
+v0.56.4 和插件 v1.13.11 会区分加载中、表头已出现和已读到业务行。点击不同的栏目和日期不会计作连续重复点击同一入口。无效滚动、来回切换和长时间无进展仍会触发检查。搜索排行可识别带排序图标、分组或固定表头的部分表格。只有序号的占位行不作为证据，真实的零值会保留。网址中的日期只能用于核对，单靠地址不能证明数据属于某一天。
 
 三站分开取证。未取得数据的站点列出缺口，下一站按自己的授权访问。遇到真实的账号、权限或登录异常仍然暂停。旧版 v0.53.4 三站任务在第一步未取得任何证据时，更新工作台和插件后可在原任务回复「继续」。
 
@@ -69,7 +73,7 @@ v0.51.3 本机助手可配合 v0.51.2 工作台使用。达摩盘网络设置由
 
 也可点「打开边界 BI」在普通浏览器的新标签页自行登录。通过「用导出表新建任务」选 CSV 或 XLSX，检查附件和任务说明后再发送。新任务只使用附件，证据来源为文件和原始行。此方式不向工作台共享网站会话，也不自动恢复要求在线读取的原任务。
 
-1. 更新工作台到 v0.56.3，重启服务后强制刷新。进入目标空间，打开「AI基础能力配置 → 技能 → 浏览器执行智能体」。确认「agent-browser 已启动」。也可以从「连接器」进入。
+1. 更新工作台到 v0.56.4，重启服务后强制刷新。进入目标空间，打开「AI基础能力配置 → 技能 → 浏览器执行智能体」。确认「agent-browser 已启动」。也可以从「连接器」进入。
 2. 在能够访问商家网站的电脑上使用最新版 Chrome 打开工作台。点击「连接本机」，下载并完整解压 [report-computer.zip](https://github.com/2760932471-ai/-/raw/refs/heads/main/public/report-computer.zip)。在这台电脑上启动助手，无需在云端运行第二份程序。
 3. 在对话框内粘贴终端显示的最新一次性连接码。连接码使用一次即更新，最长有效 15 分钟。只在可信的工作台输入。浏览器请求本地网络权限时选择「允许」。若曾拒绝，可在 Chrome 的网站设置中恢复该权限，刷新后重新配对。
 4. 当状态显示「本机已连接」，在常用网站逐站点「登录」。在独立窗口或下方画面中扫码，完成网站要求的验证。切回报表页后，在工作台点「保存会话」。若从原任务进入，点「保存并继续任务」。
@@ -220,7 +224,7 @@ v0.51.3 本机助手可配合 v0.51.2 工作台使用。达摩盘网络设置由
 
 当验证出现在天猫标签页时，请保持工作台和天猫标签页打开，自行处理验证后回到原任务。5 分钟内，只有对应商品的评价区、评价入口或对应关键词的商品结果可读时，插件才会通知工作台续办。切换了商品、任务或工作空间会阻止自动恢复。点「检查原天猫标签页」会检查原页是否可读。仍处于验证、跳转或加载状态时不重新发起取数。有效期内若已通过搜索选定商品，原任务只复用已选商品链接和来源信息，重新读取评价。若授权中断或已超时，回原任务点「用本机 Chrome 继续」。选定本机的任务不会因临时断线改用服务器账号。
 
-### 在线查天猫评论
+### 单独在线查天猫评论（不适用于慕雅居选品负责人）
 
 启用上述任一浏览方式。商品链接、候选表和关键词是三种入口，按任务选择。
 
@@ -370,7 +374,7 @@ flowchart LR
 
 #### 增量同步和覆盖范围
 
-工作台 v0.56.3 与插件 v1.13.11 在默认设置下对获准自主浏览的三站报表任务启用独立监控。点击、滚动和模型决策无固定次数。调整过总控执行设置的空间可勾选「按数据进展监控报表取数」。在当前报表连续滚动 6 次仍无新行、在几个页面反复往返且没有新内容、连续 3 次点击页面不变、尝试 8 次无进展的菜单操作，或 30 分钟没有新行时会停止当前探索。正常取得新行会重置无新行计时。另有独立的 30 分钟保护，从本轮报表窗口的首次观察开始计时。检查时仍没有可核实的边界，就停止扩读并保留缺口。若正在表尾，只作最后核对。仅确认当前边界后才可开始下一段计时，切换网址和行号不会重置。表尾还要核对翻页、更多内容和截断信号。已到当前表尾不代表已取齐各日或全站数据。
+工作台 v0.56.4 与插件 v1.13.11 在默认设置下对获准自主浏览的三站报表任务启用独立监控。点击、滚动和模型决策无固定次数。调整过总控执行设置的空间可勾选「按数据进展监控报表取数」。在当前报表连续滚动 6 次仍无新行、在几个页面反复往返且没有新内容、连续 3 次点击页面不变、尝试 8 次无进展的菜单操作，或 30 分钟没有新行时会停止当前探索。正常取得新行会重置无新行计时。另有独立的 30 分钟保护，从本轮报表窗口的首次观察开始计时。检查时仍没有可核实的边界，就停止扩读并保留缺口。若正在表尾，只作最后核对。仅确认当前边界后才可开始下一段计时，切换网址和行号不会重置。表尾还要核对翻页、更多内容和截断信号。已到当前表尾不代表已取齐各日或全站数据。
 
 在「浏览器执行智能体」点「同步近 5 天数据」，确认品类后发送。每天按北京时间结算，查询截至昨日的五天。每站独立索引已核实的自然日，优先补缺。只使用能核对到单日的报表，采集时间和多日合计都不能代替统计日期。已完成的同一范围可直接复用原快照与时间。任务仍要经过当前空间授权检查和后续分析。追加「强制刷新」可重查历史修订。只要改动任务筛选、网站入口或授权，默认重新核实。切换店铺或账号后请撤销再重新授权。
 
@@ -380,7 +384,7 @@ flowchart LR
 
 v0.53.6、v0.53.7、v0.53.8、v0.53.9、v0.54.0、v0.55.0 或 v0.55.1 的监控任务若在第一步因三站均无有效行暂停，升级后可从原任务回复「继续」。只有相同任务版本、站点、授权版本和入口下，才会将上次已确认页面更新的只读菜单用作提示。每次重新检查当前页可用按钮，禁止重用旧控件编号。已完整核实的日期可以跳过，未读完的榜单从头核对，页面没有足够依据时保留缺口。授权或店铺改变时请重新核实。
 
-更新到 v0.56.3 沿用原报表库，无需迁移或重建表。按 [升级说明](../README.md#1-更新工作台) 停止旧服务并保持原数据目录。可单独运行 `node scripts/backup-reports.mjs`，为每个有报表库的活动空间创建经 SQLite 完整性检查的本地副本。该命令不会打开网页或提交任务。
+更新到 v0.56.4 沿用原报表库，无需迁移或重建表。按 [升级说明](../README.md#1-更新工作台) 停止旧服务并保持原数据目录。可单独运行 `node scripts/backup-reports.mjs`，为每个有报表库的活动空间创建经 SQLite 完整性检查的本地副本。该命令不会打开网页或提交任务。
 
 若旧版默认多站任务停在「本轮浏览器调用预算已用完」，且尚未产出证据，升级后回到原任务回复「继续」。工作台核对授权后按当前设置重新规划取数，保留上轮调用记录。若已有部分成果，先核对证据与缺口。更换账号、设备或网站后，重新确认授权和任务范围。
 
diff --git a/package.json b/package.json
index 64ab63c..1567389 100644
--- a/package.json
+++ b/package.json
@@ -1,6 +1,6 @@
 {
   "name": "muyaju-digital-employee",
-  "version": "0.56.3",
+  "version": "0.56.4",
   "private": true,
   "type": "module",
   "scripts": {
diff --git a/public/app.js b/public/app.js
index 1a64c47..e366f9b 100644
--- a/public/app.js
+++ b/public/app.js
@@ -224,7 +224,7 @@ function taskDestination(g){
   const blocked=flow.nodes.find(n=>['needs_input','failed','needs_capability'].includes(n.status));
   if(blocked){
    if(blocked.question)return {...base,title:blocked.question,status:'等你回复',tab:'discussion',focus:'reply',node:blocked.id,label:'回复问题'};
-   if(blocked.capability==='browser.investigate'&&flow.plan?.dispatch?.requiresTmall&&!flow.model&&state.flows?.modelReady)
+   if(blocked.capability==='browser.investigate'&&flowsUI.needsTmallBrowser(flow.plan?.dispatch)&&!flow.model&&state.flows?.modelReady)
     return {...base,title:'分析模型已就绪',status:'原任务需要重新规划',focus:'intervention',node:blocked.id,label:'查看继续选项',icon:'task-hold'};
    const label=flowsUI.needsResearchSources(g,blocked)?'查看缺少的资料':blocked.capability==='sourcing.1688'?'查看采集进度':blocked.capability==='product.compare'?'核对候选报价':'处理这一步';
    return {...base,title:blocked.title,status:flowsUI.stepLabel(blocked),focus:'intervention',node:blocked.id,label,icon:'task-hold'};
diff --git a/public/browser-sessions.js b/public/browser-sessions.js
index 92ce076..261b88b 100644
--- a/public/browser-sessions.js
+++ b/public/browser-sessions.js
@@ -1,4 +1,4 @@
-import {initialReportGoal,missingResearchRoute} from './deliberation.js';
+import {initialReportGoal,missingResearchRoute,skipSelectionTmall} from './deliberation.js';
 import {createBrowserBookmarks} from './browser-bookmarks.js';
 import {createReportComputer} from './report-computer.js';
 import {reportIssues} from './report-extension.js';
@@ -123,6 +123,7 @@ export function createBrowserSessions({state,api,esc,currentWorkspace,refresh,to
  }
  function button(site,g,n){
   if(!validId(site)||!g||!n||missingResearchRoute(g,n))return '';
+  if(site==='tmall'&&skipSelectionTmall(g.flow?.plan?.dispatch))return '';
   const native=site==='tmall'&&g.tmallBrowser==='chrome'&&tmallBrowser;
   if(!canOpen(site)&&!native)return '';
   if(!enabled(site))return '<a href="#ai-config/connectors">网站已删除，去恢复入口 →</a>';
@@ -669,6 +670,7 @@ export function createBrowserSessions({state,api,esc,currentWorkspace,refresh,to
  }
  async function open(site,g,n,entry='login',server=false){
   if(!validId(site)||!active()||view||clearing||!canOpen(site))return;
+  if(site==='tmall'&&skipSelectionTmall(g?.flow?.plan?.dispatch))return;
   // A direct task link can be opened before the workspace site list arrives.
   if(site==='bi'||!siteInfo(site)||reports[site]&&state.agentBrowserStatus?.siteManagement&&!computer.available())await checkSites();
   if(reports[site])await computer.restore(true);
diff --git a/public/deliberation.js b/public/deliberation.js
index 12a8c84..64a9964 100644
--- a/public/deliberation.js
+++ b/public/deliberation.js
@@ -1,6 +1,8 @@
+import {selectionOwnerId} from './employee-categories.js';
+
 // Loaded independently in the server process and the browser. A git pull can
 // change the static files while a long-lived Node process still runs old code.
-export const supervisorVersion='0.56.3';
+export const supervisorVersion='0.56.4';
 export const initialReportGoal='按慕雅居选品流程，初始化花洒近5天的逐日报表数据并增量入库。用达摩盘市场排行、生意参谋搜索需求和边界 BI 竞店上新做交叉分析，逐站说明已覆盖日期和缺口。';
 
 // A generic plan from an older planner can ask for a browser even though it
@@ -93,7 +95,7 @@ export function recoverableReportStep(g,n){
   // the live grants can authorize resuming. Never auto-handle a challenge.
   const details=[n.error,...(n.missing||[]),...(n.reportGaps||[])].join(' ');
   if(/登录|登陆|验证|扫码|权限|未授权|未获授权|(?:请|需要|重新)授权|授权.{0,6}(?:变化|变更|过期|失效|不足|撤销)|账号|账户|选店|(?:选择|切换|多个|确认)店铺|风控|受限|地区限制|无法访问|拒绝访问|接管浏览器|付费|订购|login|captcha|permission|account/i.test(details))return;
-  if(['0.53.6','0.53.7','0.53.8','0.53.9','0.56.1','0.56.2',supervisorVersion].includes(f.supervisorVersion)&&n.reportRetryable===true&&n.reportGaps?.length===bindings.length&&
+  if(['0.53.6','0.53.7','0.53.8','0.53.9','0.56.1','0.56.2','0.56.3',supervisorVersion].includes(f.supervisorVersion)&&n.reportRetryable===true&&n.reportGaps?.length===bindings.length&&
      n.error===n.reportGaps.join(' '))return 'recheck';
   // A preceding empty site in 0.53.5 records exactly zero verified days.
   // Keep actual or unrecognized coverage out of automatic plan replacement.
@@ -341,3 +343,13 @@ export function decisionMarkdown(g,{serverVersion,images,browser,exportedAt=new
  for(const c of calls)row(c.startedAt,c.phase,c.model,modelStates[c.status],modelCallDetail(c,{verbose:true}),duration(c.startedAt,c.finishedAt),c.runId);
  return lines.join('\n')+'\n';
 }
+
+// Apply the same rule to stored plans and live handoffs, including a
+// pending Chrome verification from an earlier run of this selection task.
+export function skipSelectionTmall(dispatch){
+ return !!(dispatch?.muyajuProcess&&dispatch.reportSites?.length||dispatch?.commission?.employeeId===selectionOwnerId);
+}
+
+export function needsTmallBrowser(dispatch){
+ return dispatch?.requiresTmall&&!skipSelectionTmall(dispatch);
+}
diff --git a/public/flows.js b/public/flows.js
index 6b29c8f..d6537d8 100644
--- a/public/flows.js
+++ b/public/flows.js
@@ -5,7 +5,7 @@ import {readAudienceRecords,readBusinessTable} from './business-csv.js';
 import {formatCdpConditions} from './cdp-conditions.js';
 import {evidencePanel,evidenceMarkdown,evidenceCount} from './evidence-chain.js';
 import {currentSelection,selectionDocument} from './selection-report.js';
-import {analysisStates,modelCallDetail,analysisStatus,liveStudy,offerComparison,decisionMarkdown,supervisorVersion,currentDecisionReview,legacyMenuStop,interruptedReport,recoverableReportStep,missingResearchRoute} from './deliberation.js';
+import {analysisStates,modelCallDetail,analysisStatus,liveStudy,offerComparison,decisionMarkdown,supervisorVersion,currentDecisionReview,legacyMenuStop,interruptedReport,recoverableReportStep,missingResearchRoute,skipSelectionTmall,needsTmallBrowser} from './deliberation.js';
 
 export function hasPartialFlowDelivery(goal){
  return goal.flow?.nodes?.some(n=>['needs_input','needs_capability','failed'].includes(n.status))&&
@@ -182,7 +182,9 @@ export function createFlowsUI({browserSessions,tmallBrowser,expandedPanels,readQ
   if(missingResearchRoute(g,n))return '';
   const f=g.flow;
   const reportPlugin=state.agentBrowserStatus?.reportExtension&&['dmp','bi','sycm'].includes(n.browserHandoff);
-  const native=g.tmallBrowser==='chrome'&&f.plan?.dispatch?.requiresTmall&&n.capability==='browser.investigate';
+  const tmall=needsTmallBrowser(f.plan?.dispatch);
+  if(n.browserHandoff==='tmall'&&skipSelectionTmall(f.plan?.dispatch))return '';
+  const native=g.tmallBrowser==='chrome'&&tmall&&n.capability==='browser.investigate';
   if((!state.agentBrowser&&!reportPlugin&&!native)||!browserSessions||g.paused||g.stage==='completed'||g.stage==='review'||n.status!=='needs_input'||
    !n.runId||f.refreshNodes?.length||f.calls>=f.policy?.maxCalls||n.failureKind==='budget'||n.imageJobId||
    f.plan?.contract?.decision?.sources==='workspace')return '';
@@ -191,7 +193,7 @@ export function createFlowsUI({browserSessions,tmallBrowser,expandedPanels,readQ
   // Older blocked tasks have no retained page. The server can still open
   // the site's login screen and retry the original step on confirmation.
   if(n.capability==='sourcing.1688')return '1688';
-  if(n.capability==='browser.investigate'&&f.plan?.dispatch?.requiresTmall&&!f.plan.dispatch.siteId&&!f.plan.dispatch.reportIssue)return 'tmall';
+  if(n.capability==='browser.investigate'&&tmall&&!f.plan.dispatch.siteId&&!f.plan.dispatch.reportIssue)return 'tmall';
   if(/^(image|copy)\./.test(n.capability)&&n.preparation?.candidate&&
      (n.detailDeadline||n.error?.includes('所选商品的参考图')))return '1688';
   return '';
@@ -223,7 +225,7 @@ export function createFlowsUI({browserSessions,tmallBrowser,expandedPanels,readQ
     if(dispatch.muyajuProcess&&!state.agentBrowser&&dispatch.reportIssue?.includes('启动'))return settings;
     if(dispatch.reportIssue||dispatch.fitTarget==='常用网站')return retry+settings;
    }
-   if(browser&&g.flow.plan.dispatch.requiresTmall){
+   if(browser&&needsTmallBrowser(dispatch)){
     const action=!g.flow.model&&state.flows?.modelReady?'<button class="primary" data-flow-replan="'+goal+'">使用已连接模型重新规划</button>':
      !g.flow.model?'<a class="text-button" href="#ai-config/models">查看模型配置</a>':retry;
     return action+'<button class="text-button" data-tab="facts">补充评论表</button><a class="text-button" href="#ai-config/connectors">管理浏览器连接</a>';
@@ -323,7 +325,7 @@ export function createFlowsUI({browserSessions,tmallBrowser,expandedPanels,readQ
     }
     const actions=manual+intervention(g,n)||'<button class="primary" data-tab="discussion">在讨论中补充商品信息</button>';
     const selection=n.capability==='browser.investigate'&&f.plan?.dispatch?.muyajuProcess;
-    const tmall=n.capability==='browser.investigate'&&f.plan?.dispatch?.requiresTmall&&!f.plan.dispatch.reportIssue;
+    const tmall=n.capability==='browser.investigate'&&needsTmallBrowser(f.plan?.dispatch)&&!f.plan.dispatch.reportIssue;
     const startup=!state.agentBrowser&&!(tmall&&g.tmallBrowser==='chrome')&&(selection&&!f.plan.dispatch.siteId?browserSessions?.bootPanel?.():tmall&&tmallBrowser?.card(true));
     const issue=tmall&&!f.model&&state.flows?.modelReady?'本轮规划时尚未连接模型。现在可以使用当前空间的模型重新判断分工，保留原任务记录。':
       manual&&g.tmallBrowser!=='chrome'&&/扩展|Chrome|登记天猫/.test(nodeIssue(n))?'工作台浏览器已启用。可以在这里登录后继续，也可直接重试。':nodeIssue(n);
@@ -855,29 +857,38 @@ C001,年轻|女性|白领,是</pre><small>英文列名也可使用 id、tags、c
   return f.nodes.find(n=>n.capability==='browser.investigate'&&!n.supplementalSite&&
    ['running','needs_input','failed'].includes(n.status)&&n.runId);
  }
+ function canFinishResearch(g,n){
+  const d=g.flow.plan.dispatch;
+  return d.muyajuProcess.research&&d.reportSites?.length&&!d.savedStudyOnly&&!g.flow.nodes.some(s=>s.supplementalSite)&&
+   g.flow.plan.contract?.decision?.sources!=='workspace'&&
+   n.reportResearch?.mode==='study'&&(n.reportSaved?.length||n.stageArtifactId);
+ }
  function stageButton(g){
-  const artifact=stageArtifact(g);
-  if(artifact)return `<button type="button" class="text-button" data-stage-report-action data-preview="${esc(artifact.id)}" data-parent="${esc(g.id)}">查看阶段报告</button>`;
-  const n=stageNode(g);
-  if(!n)return '';
-  return `<button type="button" class="text-button" data-stage-report-action data-stage-report="${esc(g.id)}" data-stage-node="${esc(n.id)}" data-stage-run="${esc(n.runId)}" data-stage-version="${esc(String(g.version))}" title="用已保存的证据生成阶段报告，列出尚未核实的内容">先出阶段报告</button>`;
+  const artifact=stageArtifact(g),n=stageNode(g);
+  const preview=artifact?`<button type="button" class="text-button" data-stage-report-action data-preview="${esc(artifact.id)}" data-parent="${esc(g.id)}">查看阶段报告</button>`:'';
+  if(!n)return preview;
+  const attrs=`data-stage-node="${esc(n.id)}" data-stage-run="${esc(n.runId)}" data-stage-version="${esc(String(g.version))}"`;
+  const stage=preview||`<button type="button" class="text-button" data-stage-report-action data-stage-report="${esc(g.id)}" ${attrs} title="用已保存的证据生成阶段报告，列出尚未核实的内容">先出阶段报告</button>`;
+  if(!canFinishResearch(g,n))return stage;
+  return stage+`<button type="button" class="primary" data-finish-research="${esc(g.id)}" ${attrs} title="本任务停止补采，跳过天猫评价。仅用已保存的证据分析，报告中列出缺口。">用已有数据出报告</button>`;
  }
  document.addEventListener('click',async event=>{
-  const button=event.target.closest('[data-stage-report]');
+  const finish=event.target.closest('[data-finish-research]');
+  const button=finish||event.target.closest('[data-stage-report]');
   if(!button||button.disabled)return;
   const data=button.dataset;
-  const g=state.goals.find(goal=>goal.id===state.goal&&goal.id===data.stageReport);
+  const g=state.goals.find(goal=>goal.id===state.goal&&goal.id===(finish?data.finishResearch:data.stageReport));
   const n=stageNode(g);
-  if(!n||stageArtifact(g)||n.id!==data.stageNode||n.runId!==data.stageRun||String(g.version)!==data.stageVersion)
+  if(!n||(finish?!canFinishResearch(g,n):stageArtifact(g))||n.id!==data.stageNode||n.runId!==data.stageRun||String(g.version)!==data.stageVersion)
    return toast('取证进度已更新，请查看当前任务。');
   const runId=n.runId;
-  if(stageRequests.has(runId))return;
+  if(stageRequests.has(runId))return toast('正在处理本轮取证，请稍候。');
   stageRequests.add(runId);
   button.disabled=true;
   try{
-   await act('stageReport',{expectedVersion:g.version,nodeId:n.id,runId},g.id);
-   toast('阶段报告已生成，可在本任务查看。');
-  }catch(error){toast(error.message||'暂时无法生成阶段报告。');}
+   await act(finish?'finishResearch':'stageReport',{expectedVersion:g.version,nodeId:n.id,runId},g.id);
+   toast(finish?'本任务已停止补采，跳过天猫评价，正在用已有数据分析。':'阶段报告已生成，可在本任务查看。');
+  }catch(error){toast(error.message||'暂时无法生成报告。');}
   finally{stageRequests.delete(runId);button.disabled=false;}
  });
  function analysisBar(g){
@@ -888,7 +899,7 @@ C001,年轻|女性|白领,是</pre><small>英文列名也可使用 id、tags、c
   const sources=new Set((study?.rows||[]).map(r=>r.source));
   const quote=g.flow.nodes.find(n=>n.capability==='sourcing.1688')?.offers?.length;
   const active=g.flow.modelCalls?.findLast(c=>c.status==='running');
-  const canReplan=!g.paused&&g.flow.plan?.dispatch?.requiresTmall&&!g.flow.model&&state.flows?.modelReady&&
+  const canReplan=!g.paused&&needsTmallBrowser(g.flow.plan?.dispatch)&&!g.flow.model&&state.flows?.modelReady&&
    g.flow.nodes.some(n=>n.capability==='browser.investigate'&&n.status==='needs_input');
   const waiting=!canReplan&&g.flow.nodes.find(n=>handoffSite(g,n));
   const handoff=waiting&&handoffSite(g,waiting);
@@ -1122,5 +1133,5 @@ C001,年轻|女性|白领,是</pre><small>英文列名也可使用 id、tags、c
   if(!node)return;
   try{await cdp.execute(goal,node);}catch(error){toast(error.message);}
  });
- return {panel,page,attachEditor,discussion,remakeAction,context,extraFacts,label,stepLabel,nodeIssue,researchProgress,needsResearchSources};
+ return {panel,page,attachEditor,discussion,remakeAction,context,extraFacts,label,stepLabel,nodeIssue,researchProgress,needsResearchSources,needsTmallBrowser};
 }
diff --git a/public/task-browser.js b/public/task-browser.js
index a1b6a75..3683d99 100644
--- a/public/task-browser.js
+++ b/public/task-browser.js
@@ -1,4 +1,4 @@
-import {interruptedReport,legacyMenuStop,recoverableReportStep,missingResearchRoute} from './deliberation.js';
+import {interruptedReport,legacyMenuStop,recoverableReportStep,missingResearchRoute,skipSelectionTmall} from './deliberation.js';
 import {reportIssues} from './report-extension.js';
 // This panel follows only the task on screen. Browser pixels live outside the
 // application state, discussion history, draft capture and diagnostic export.
@@ -32,6 +32,7 @@ function expectedSite(g){
   if(site)return site;
  }
  if(nodes.some(n=>n.capability==='sourcing.1688'))return '1688';
+ if(skipSelectionTmall(dispatch))return '';
  if(dispatch?.requiresTmall)return dispatch.siteId?'':'tmall';
  if(dispatch?.siteId||dispatch?.reportSites?.length)return '';
  if(nodes.length&&!nodes.some(n=>n.capability==='browser.investigate'))return '';
@@ -138,7 +139,7 @@ export function createTaskBrowserPanel({state,request,esc,active,button,startup,
  function panel(g,waiting,handoff){
   if(missingResearchRoute(g))return '';
   const previous=visits(g).at(-1)?.[0];
-  const planned=handoff||expectedSite(g)||previous;
+  const planned=handoff||expectedSite(g)||(previous==='tmall'&&skipSelectionTmall(g.flow.plan?.dispatch)?'':previous);
   const nativeSearch=planned==='1688'&&g.supplyBrowser==='chrome'&&g.flow.nodes.some(n=>n.status==='needs_input'&&n.capability==='sourcing.1688');
   // A dedicated execution node does not provide a local browser stream.
   const choose=!planned&&g.flow.status==='awaiting_context'&&/浏览器|agent[- ]?browser/i.test(g.text);
diff --git a/public/tmall-browser.js b/public/tmall-browser.js
index f9a0df0..68184db 100644
--- a/public/tmall-browser.js
+++ b/public/tmall-browser.js
@@ -1,3 +1,5 @@
+import {needsTmallBrowser} from './deliberation.js';
+
 // The relay lives in the task tab. A Chrome grant, a live relay and a
 // readable Tmall page are separate facts. Never forward login details.
 export function createTmallBrowser({state,api,esc,currentWorkspace,act,toast=()=>{}}){
@@ -66,7 +68,7 @@ export function createTmallBrowser({state,api,esc,currentWorkspace,act,toast=()=
   if(!g||g.mode!=='flow'||g.paused||!g.flow||['completed','review'].includes(g.stage))return null;
   const plan=g.flow.plan,d=plan?.dispatch;
   if(plan?.contract?.decision?.sources==='workspace'||d?.siteId||d?.reportIssue||d?.sources==='files')return null;
-  if(plan)return d?.requiresTmall&&g.flow.nodes.some(n=>n.capability==='browser.investigate'&&n.status!=='succeeded')?g:null;
+  if(plan)return needsTmallBrowser(d)&&g.flow.nodes.some(n=>n.capability==='browser.investigate'&&n.status!=='succeeded')?g:null;
   return /天猫|消费者洞察|评价|评论|tmall/i.test(g.text)?g:null;
  };
  const exchange=(tab,action,params={})=>api('tmall-browser',{method:'POST',headers:{'Content-Type':'application/json'},
diff --git a/public/workforce.js b/public/workforce.js
index d1d7d3c..31bd661 100644
--- a/public/workforce.js
+++ b/public/workforce.js
@@ -104,7 +104,7 @@ export function createWorkforceUI({browserSessions,connectorsUI,goalPhaseLabel,l
   if(!e.enabled||!e.readiness?.ready)return demo;
   const examples=[
    ['寻找新款','帮慕雅居做花洒选品，价格带 99–199 元，找值得跟进的新款，说明依据和采购需要核实的事项。'],
-   ['评估在售款升级','判断慕雅居现有花洒是否值得升级，从买家评价中找反复出现的问题，说明改进方向和采购需要核实的事项。'],
+   ['评估在售款升级','判断慕雅居现有花洒是否值得升级，仅使用已提供的买家评价找出反复出现的问题，说明改进方向和采购需要核实的事项。'],
    ['评估基础款衍生','评估手持花洒基础款的衍生机会。哪些配件值得做成组合？核对已有商品、适配性和可做价带。']
   ];
   return '<section class="staff-overview-section selection-examples"><h3>按选品流程交办</h3>'+
@@ -174,7 +174,7 @@ export function createWorkforceUI({browserSessions,connectorsUI,goalPhaseLabel,l
    const methods=skills.filter(s=>s.id.startsWith('analysis.')&&s.id!=='analysis.opportunity');
    const resources=e.exclusive?[
     ['专属空间',esc(e.workspaceName)],['资料采集','<a class="staff-link" href="#ai-config/skills/browser.investigate">浏览器执行智能体</a>'+
-     (e.id===selectionOwnerId?'<br>按需核对达摩盘榜单、生意参谋市场数据、边界 BI 竞店上新和天猫评价。':'')],
+     (e.id===selectionOwnerId?'<br>按需核对达摩盘榜单、生意参谋市场数据、边界 BI 竞店上新。暂不访问天猫，已有评价可作为补充资料。':'')],
     [e.id===selectionOwnerId?'可选分析技能':'按需分析',methods.map(s=>'<a class="staff-link" href="#ai-config/skills/'+encodeURIComponent(s.id)+'">'+esc(s.name)+'</a>').join('　')],
     ['任务流',linked.map(t=>'<button type="button" class="text-button" data-flow-template="'+esc(t.id)+'">'+esc(t.name)+' →</button>').join('、')],
     ['执行模型',state.flows?.modelReady?'跟随总控选模':'<a class="staff-link" href="#ai-config/models">连接分析模型 →</a>']
diff --git a/scripts/build-demo.mjs b/scripts/build-demo.mjs
index 072bc1f..bffd213 100644
--- a/scripts/build-demo.mjs
+++ b/scripts/build-demo.mjs
@@ -138,7 +138,7 @@ const planningModules={
  'src/taskflows/decision.js':'previewDecision',
  'src/taskflows/manager.js':'previewFlowManager',
  // The static preview has neither a Chrome grant nor workspace SQLite.
- 'src/taskflows/report-handoff.js':'({monitoredNode:()=>false,stageReport(){throw Error("请在工作台服务中查看已保存的分站记录。")}})',
+ 'src/taskflows/report-handoff.js':'({monitoredNode:()=>false,retireReviews(){},finishReportStudy(){throw Error("请在工作台服务中使用已保存的报表。")},stageReport(){throw Error("请在工作台服务中查看已保存的分站记录。")}})',
  'src/workforce/report-checkpoints.js':'({reportCheckpoint(){throw Error("请在工作台服务中核实报表断点。")}})',
  'src/workforce/report-research.js':'({createResearchCheck(){throw Error("请在工作台服务中核对报表。")},researchMode(){throw Error("请在工作台服务中核对报表。")}})',
  'src/workforce/report-sync.js':'({createReportSync(){throw Error("请在工作台服务中同步报表。")},recentReportDays(){throw Error("请在工作台服务中同步报表。")}})',
diff --git a/scripts/preview-runtime.js b/scripts/preview-runtime.js
index 6f9f6c5..44e3281 100644
--- a/scripts/preview-runtime.js
+++ b/scripts/preview-runtime.js
@@ -33,7 +33,7 @@ function knowledgeMediaFiles(root){
  return {put:(id,v)=>access(id,'put',v),get:id=>access(id,'get'),remove:id=>access(id,'delete'),removeMany:ids=>access(ids,'deleteMany')};
 }
 const previewBar=document.querySelector('#preview-status');
-previewBar.textContent=previewPersistent?'V0.56.3 · 本地预览 · 数据仅存于此浏览器，未连接店铺和外部 Agent':'V0.56.3 · 免安装交互预览 · 浏览器禁止存储，本次数据刷新即清空 · 未连接真实店铺';
+previewBar.textContent=previewPersistent?'V0.56.4 · 本地预览 · 数据仅存于此浏览器，未连接店铺和外部 Agent':'V0.56.4 · 免安装交互预览 · 浏览器禁止存储，本次数据刷新即清空 · 未连接真实店铺';
 document.querySelector('#preview-reset').onclick=async event=>{
  if(!confirm('清空当前工作空间的目标、附件、消息和配置？其他工作空间和完整后端不受影响。'))return;
  const button=event.currentTarget;
diff --git a/src/browser/browser-sessions.js b/src/browser/browser-sessions.js
index b0fec2e..f90b645 100644
--- a/src/browser/browser-sessions.js
+++ b/src/browser/browser-sessions.js
@@ -5,6 +5,7 @@ import {AsyncLocalStorage} from 'node:async_hooks';
 import {createHash,randomUUID} from 'node:crypto';
 import {chmodSync,existsSync,lstatSync,mkdirSync,readFileSync,rmSync,statSync,writeFileSync} from 'node:fs';
 import path from 'node:path';
+import {skipSelectionTmall} from '../../public/deliberation.js';
 import {createAgentTmall} from './agent-tmall.js';
 import {createAgent1688} from './agent-1688.js';
 import {safeSearchEntry,sourcingSearch} from '../../public/sourcing.js';
@@ -42,6 +43,7 @@ export function checkBrowserStep(goal,site,target){
     goal.flow.calls>=goal.flow.policy?.maxCalls||target.runId&&step.runId!==target.runId)changed();
  if(site==='1688'&&step.capability==='sourcing.1688'&&/采购检索的品类|采购检索方向|未获得可验证的采购方向/.test(step.error))changed();
  const dispatch=goal.flow.plan?.dispatch;
+ if(site==='tmall'&&skipSelectionTmall(dispatch))changed();
  const allowed=step.browserHandoff?step.browserHandoff===site:
   site==='1688'?(step.capability==='sourcing.1688'||
    /^(image|copy)\./.test(step.capability)&&step.preparation?.candidate&&(step.detailDeadline||step.error?.includes('所选商品的参考图'))):
diff --git a/src/connectors-mcp.js b/src/connectors-mcp.js
index 678bda9..ef12b15 100644
--- a/src/connectors-mcp.js
+++ b/src/connectors-mcp.js
@@ -23,7 +23,7 @@ export async function connectMcp(config,{request=requestIntegration}={}) {
   if(result.value?.jsonrpc!=='2.0'||result.value?.id!==id||result.value.error||!result.value.result)throw new Error('MCP '+method+' 未返回匹配的有效结果');
   return result;
  };
- const initialized=await rpc('initialize',{protocolVersion:'2025-03-26',capabilities:{},clientInfo:{name:'ai-digital-workbench',version:'0.56.3'}});
+ const initialized=await rpc('initialize',{protocolVersion:'2025-03-26',capabilities:{},clientInfo:{name:'ai-digital-workbench',version:'0.56.4'}});
  const version=initialized.value.result.protocolVersion;
  if(!protocols.has(version))throw new Error('MCP 服务返回不支持的协议版本');
  if(!initialized.value.result.capabilities?.tools)throw new Error('MCP 服务未声明工具能力');
diff --git a/src/taskflows/catalog.js b/src/taskflows/catalog.js
index c1c7c6a..ead9143 100644
--- a/src/taskflows/catalog.js
+++ b/src/taskflows/catalog.js
@@ -49,7 +49,7 @@ export function workspaceFlowEmployees(scope){
  if(!scope?.id||!scope.employeeBindings?.includes(selectionOwnerId))return flowEmployees;
  const profile={tone:'standard',channel:'taobao',
   responsibilities:'主办慕雅居天猫商品机会判断。可接收开放目标，自主提出取证问题、选择技能和资料，比较新商品、基础款衍生与自有爆品升级，给出有反例检验的专业建议。',
-  boundaries:'只读本空间允许的资料。选品交付到产品方向与供给待核项。查价需另有委托，策划需已确认的我方产品事实。不能代采购下单、承诺效果、投放或发布。',
+  boundaries:'只读本空间允许的资料。选品期间暂不打开天猫页面，缺少评价时列明缺口并继续交付。选品交付到产品方向与供给待核项。查价需另有委托，策划需已确认的我方产品事实。不能代采购下单、承诺效果、投放或发布。',
   deliverable:'按问题交付有依据的商品方向、适用场景、参考竞品、产品要求、可做价格和供给待核项。保留原文、日期、SKU、口径与缺口，交独立复核后由总控定稿。',
   persona:'负责慕雅居天猫选品，说明机会、限制和判断依据，跟进采购回传。',
   strategy:muyajuDuties};
diff --git a/src/taskflows/commission.js b/src/taskflows/commission.js
index 2e98f91..b5198ec 100644
--- a/src/taskflows/commission.js
+++ b/src/taskflows/commission.js
@@ -1,4 +1,4 @@
-import {readResearchPlan,researchInstruction,researchText} from '../workforce/research-plan.js';
+import {readResearchPlan,researchInstruction,researchText,scopeReviewProposal} from '../workforce/research-plan.js';
 import {agentMessages} from '../workforce/agent-runtime.js';
 
 // Dispatch, employee initiative and a supervisor's own work are different
@@ -44,6 +44,7 @@ export async function repairResearch({model,modelCall,runtime,brief,commission,i
     ...(handoff?{methods:options.map(({id,name,purpose})=>({id,name,purpose}))}:{})}),[],{modelNeed:'reasoning',maxOutputTokens:2600});
   if(reply.message?.tool_calls?.length)return;
   const data=JSON.parse(reply.message.content.trim().replace(/^\x60\x60\x60(?:json)?\s*|\s*\x60\x60\x60$/g,''));
+  scopeReviewProposal(data,inventory);
   const candidate=data?.research||data;
   const research=readResearchPlan(candidate,inventory);
   if(!research)return;
diff --git a/src/taskflows/employee-proposal.js b/src/taskflows/employee-proposal.js
index b41280f..b9fbfe7 100644
--- a/src/taskflows/employee-proposal.js
+++ b/src/taskflows/employee-proposal.js
@@ -1,5 +1,5 @@
 import {agentRuntime,agentMessages} from '../workforce/agent-runtime.js';
-import {readResearchPlan,researchInstruction,researchText} from '../workforce/research-plan.js';
+import {readResearchPlan,researchInstruction,researchText,scopeReviewProposal} from '../workforce/research-plan.js';
 
 // A role may choose HOW to answer its commission. Only the controller
 // can grant sources or change the acceptance conditions.
@@ -8,7 +8,7 @@ export async function employeeProposal({owner,commission,research,inventory,cont
  if(!options.length)return;
  try{
   const runtime=agentRuntime({actor:owner,goal:commission?.goal||goal,completionCriteria:commission?.completionCriteria||research?.finishWhen,
-   constraints:[context.only,context.excluded,commission?.mode==='consult'?'本次只提供意见，不接管执行。':''],
+   constraints:[context.only,context.excluded,inventory.skipTmall?'本轮暂不打开天猫页面，缺少评价时注明局限并继续完成报告。':'',commission?.mode==='consult'?'本次只提供意见，不接管执行。':''],
    skills:options,tools:inventory.sources,memory:memory?['memory']:[],evidence:tableHeaders.length?['tableHeaders']:[]});
   const response=await modelCall(model,agentMessages(runtime,[
     '你可自主设计调查并给出业务判断。workflow 仅提供工作经验。先区分本轮交付与下游事项，明确原文中哪些事实能改变判断。主办且未收到调研初案时，自行返回完整 research。允许直接提出与总控不同的方法。可返回 path（upgrade、extension、external、internal、opportunity）和从原任务逐字摘取的 category。不得把案例、流程或建议当作新证据。',
@@ -22,6 +22,7 @@ export async function employeeProposal({owner,commission,research,inventory,cont
     options:options.map(({id,name,purpose,method})=>({id,name,purpose,method}))}),[],{modelNeed:'reasoning',maxOutputTokens:2600});
   if(response.message?.tool_calls?.length)return;
   const raw=JSON.parse(response.message.content.trim().replace(/^\x60\x60\x60(?:json)?\s*|\s*\x60\x60\x60$/g,''));
+  scopeReviewProposal(raw,inventory);
   const reason=researchText(raw?.reason);
   if(!reason||!Array.isArray(raw.skills)||!raw.skills.length||raw.skills.length>options.length)return;
   const skills=raw.skills.map(s=>({id:s?.id,question:researchText(s?.question)}));
diff --git a/src/taskflows/goal-supervision.js b/src/taskflows/goal-supervision.js
index 5df3d1b..a1f19db 100644
--- a/src/taskflows/goal-supervision.js
+++ b/src/taskflows/goal-supervision.js
@@ -284,7 +284,7 @@ export async function assessGoal(g,{goal,sites,review,replan,advise,reserveCall,
   citations:ids.map(id=>({id,record:refs.get(id).id,location:refs.get(id).location})),
   ...(advice?{advice,adviceReview}:{}),evidenceCount:evidence.length};
  if(dispatch.growth)verdict.publication=publicationVerdict(dispatch.growth,inspection?.publication,verdict,reports);
- if(!valid||!issues.length)return verdict;
+ if(!valid||!issues.length||dispatch.savedStudyOnly)return verdict;
  const remaining=availableSources(state,sites);
  const methods=state.methods.filter(m=>remaining.length||!dispatch.skills.some(s=>s.id===m.id));
  if(!methods.length)return verdict;
diff --git a/src/taskflows/manager.js b/src/taskflows/manager.js
index 4b7054c..65d15b9 100644
--- a/src/taskflows/manager.js
+++ b/src/taskflows/manager.js
@@ -11,9 +11,9 @@ import {findComparable,rememberMethod,recordOutcome} from './method-memory.js';
 import {employeeVisualMethods,prepareEmployeeSkill,employeeStrategyResolver,recordEmployeeStrategyDelivery} from '../workforce/experience-use.js';
 import {attachmentEvidence,taskImageReference,withAttachmentMaterial} from '../../public/task-attachment-context.js';
 import {employeeProfileForTask,privateWebSubject,serviceQuestionFromGoal,webSkillInput,requestParts} from '../../public/goal-language.js';
-import {supervisorVersion,currentDecisionReview,selectedPlanAction,interruptedReport,legacyMenuStop,recoverableReportStep,missingResearchRoute} from '../../public/deliberation.js';
+import {skipSelectionTmall,supervisorVersion,currentDecisionReview,selectedPlanAction,interruptedReport,legacyMenuStop,recoverableReportStep,missingResearchRoute} from '../../public/deliberation.js';
 import {offerPhoto,offerPhotos} from '../../public/offer-photos.js';
-import {monitoredNode,reportOptions,saveStation,stageReport} from './report-handoff.js';
+import {monitoredNode,reportOptions,saveStation,stageReport,finishReportStudy,retireReviews} from './report-handoff.js';
 import {businessBrief,sourcingBasis,decisionOrder,verifiedOfferChoice,selectedOffer,sourcingPriority,goalSelection,comparisonSummary,offerFacts,sourcingReport,sourcingIntent,cleanOffers} from '../../public/sourcing.js';
 import {searchPublicOffers,fetchOfferDetail} from './offer-search.js';
 import {applyCandidateSourcingMethod,sourcingMethods,sourcingMethodReport} from '../workforce/sourcing-skill-routing.js';
@@ -550,11 +550,18 @@ export function createTaskflowManager({workspace=()=>null,getData,transaction,re
   const kind=input.kind;
   if(g.paused&&!['message','pause','pauseReplies'].includes(kind))fail('请先恢复目标推进');
   if(!['message','pauseReplies'].includes(kind)&&input.expectedVersion!==g.version)fail('目标版本已更新，请刷新后重试');
-  if(kind==='stageReport'){
+  if(kind==='stageReport'||kind==='finishResearch'){
    const n=g.flow.nodes.find(row=>row.id===input.nodeId);
    if(!n||!n.runId||n.runId!==input.runId||!['running','needs_input','failed'].includes(n.status)||
       g.stage==='completed'||g.flow.refreshNodes?.length)fail('取证步骤已变化，请刷新后再查看。');
    assertGrant(g);
+   if(kind==='finishResearch'){
+    await finishReportStudy(d,g,n,browserSites(g.id));
+    retireReviews(g,n,analysisMethodDefinitions(d));
+    event(g,'已停止网页取证，跳过天猫评价。将用原任务已保存且可核对的报表继续分析和独立复核，未核实的部分会标明缺口。');
+    sync(g);
+    return g;
+   }
    if(!await stageReport(d,g,n,browserSites(g.id)))fail('尚无当前授权下可引用的原始记录。仅有读行数无法判断，核实样本后会自动生成阶段报告。');
    return g;
   }
@@ -1158,7 +1165,8 @@ export function createTaskflowManager({workspace=()=>null,getData,transaction,re
    const employee=n.assignment?.employeeId?{id:n.assignment.employeeId,name:n.assignment.employeeName,
     revision:n.assignment.employeeRevision,profile:n.assignment.profile,skillIds:[n.capability]}:undefined;
    input.agentRuntime=agentRuntime({actor:employee,stage:'execute',goal:n.objective||brief,skills:[n.capability],
-    constraints:[...(g.flow.plan.contract?.excludedRequests||[]),workspaceOnly?'只使用本地资料':''],
+    constraints:[...(g.flow.plan.contract?.excludedRequests||[]),workspaceOnly?'只使用本地资料':'',
+     skipSelectionTmall(dispatch)?'本轮暂不访问天猫。缺少评价时注明局限，继续核对已有证据。':''],
     memory:input.workerMemory?['sharedContext']:[],evidence:[n.capability==='analysis.opportunity'?'analyses':'evidence'],
     completionCriteria:dispatch?.commission?.completionCriteria||n.acceptance});
   }
@@ -1208,7 +1216,7 @@ export function createTaskflowManager({workspace=()=>null,getData,transaction,re
    // A browser-only template or a mixed sourcing task may skip the
    // selection dispatcher. Bind the same Tmall tools as the review reader.
    input.goal=brief.split('；使用场景：')[0];
-   const lookup=dispatch?!n.supplementalSite&&(dispatch.requiresTmall??dispatch.consumer):requestsTmallReviews(requestParts(input.goal).requested);
+   const lookup=dispatch?!skipSelectionTmall(dispatch)&&!n.supplementalSite&&(dispatch.requiresTmall??dispatch.consumer):requestsTmallReviews(requestParts(input.goal).requested);
    const supplement=dispatch&&lookup&&reviewSamples(analysisEvidence({table:g.skillData.table,document:g.skillData.document})).scope;
    const fromExport=supplement&&(supplement.reviews||supplement.questions&&!/评论|评价|差评/.test(brief))&&n.attempts>1;
    let report;
@@ -1225,7 +1233,8 @@ export function createTaskflowManager({workspace=()=>null,getData,transaction,re
      g.flow.policy.maxCalls-g.flow.calls+1-pendingCalls(g.flow,n.id))}:{};
     const resume=monitoredNode(g,n)?{
      ...reportOptions(getData(),g,n,n.reportResumeRunId),
-     supplementReport:!n.supplementalSite&&g.flow.supervision?.sources?.length?async issues=>{
+     savedStudyOnly:dispatch.savedStudyOnly===true,
+     supplementReport:!dispatch.savedStudyOnly&&!n.supplementalSite&&g.flow.supervision?.sources?.length?async issues=>{
       check();
       const change=await additionalSource(find(getData(),g.id),{
        goal:input.goal,sites:browserSites(g.id),issues,modelCall,reserveCall,check});
@@ -1253,6 +1262,7 @@ export function createTaskflowManager({workspace=()=>null,getData,transaction,re
     if(report.status!=='succeeded'||!lookup||fromExport)return report;
     input.observations=[...input.observations,...report.artifacts];
    }
+   if(skipSelectionTmall(dispatch))return blocked('本轮不访问天猫，当前没有可用报表。请使用已授权的分析网站或已有资料。');
    if(fromExport)return output('本次补充的评论资料','改用任务中补充的评论导出资料，未访问天猫。','本任务 · 评论导出资料');
    if(dispatch?.siteId){
     const site=browserSites(g.id).find(row=>row.id===dispatch.siteId);
@@ -2052,7 +2062,12 @@ export function createTaskflowManager({workspace=()=>null,getData,transaction,re
     }
    }
    if(n.capability==='browser.investigate'){
-    const note=configureReportBudget(g,g.flow.plan?.dispatch);
+    const dispatch=g.flow.plan?.dispatch;
+    if(skipSelectionTmall(dispatch)&&(dispatch.requiresTmall??dispatch.consumer)){
+     retireReviews(g,n,analysisMethodDefinitions(d));
+     event(g,'已从原选品计划中移除天猫评价，沿用可核对的报表记录。');
+    }
+    const note=configureReportBudget(g,dispatch);
     if(note)event(g,note);
    }
    if(g.flow.calls>=(g.flow.policy.maxCalls??Infinity)){
@@ -2113,6 +2128,7 @@ export function createTaskflowManager({workspace=()=>null,getData,transaction,re
   }catch(e){error=String(e.message).slice(0,1000);failureKind=classifyFlowFailure(e);result=null;}
   await transaction(async d=>{const g=find(d,id),r=d.runs.find(r=>r.id===snapshot.n.runId);
    const n=g.flow.nodes.find(n=>n.id===nodeId);
+   if(r?.stoppedForStudy)return;
    if(g.version!==snapshot.g.version||n?.runId!==snapshot.n.runId||n.status!=='running'){r.status='discarded';r.error='目标或步骤已变更，旧结果不应用';r.finishedAt=now();return;}
    if(!selectionGrantCurrent(g.flow.plan?.dispatch,workspace())){
     r.status='discarded';r.finishedAt=now();r.error='专属岗位的绑定已变更，结果未采用。请重新规划。';
@@ -2183,6 +2199,12 @@ export function createTaskflowManager({workspace=()=>null,getData,transaction,re
     n.reportGaps=result?.reportGaps||[];
     if(result?.reportRetryable&&n.status==='needs_input')n.reportRetryable=true;
     if(n.status==='succeeded'){
+     // Keep checking grants for every cited site at analysis and delivery.
+     // An unavailable station with no adopted records is a gap, not a dependency.
+     if(dispatch.savedStudyOnly){
+      const cited=new Set(result.artifacts.map(a=>a.browserObservation?.siteId));
+      dispatch.reportSites=dispatch.reportSites.filter(s=>cited.has(s.id));
+     }
      const research=n.reportResearch?.runId===n.runId&&n.reportResearch;
      if(research?.mode==='study')event(g,'分站取证结束，开始核对各渠道依据。\n'+research.sites.map(s=>s.name+(s.status==='skipped'?' · 本次未查。':' · 已读 '+s.rows+' 行。')+s.summary+(s.review||'')).join('\n'));
      const process=dispatch.muyajuProcess;
diff --git a/src/taskflows/report-handoff.js b/src/taskflows/report-handoff.js
index 3ef04a2..d24d9f2 100644
--- a/src/taskflows/report-handoff.js
+++ b/src/taskflows/report-handoff.js
@@ -95,3 +95,93 @@ export function saveStation(d,g,n,entry){
  if(!dispatch.muyajuProcess||n.supplementalSite||n.reportResearch?.mode!=='study')return;
  publish(g,n,saved.flatMap(e=>e.artifacts),saved.flatMap((e,i)=>e.reportGap?[n.reportSaved[i]+' '+e.reportGap]:[]));
 }
+
+// The persisted plan uses node ids for edges, but the acceptance contract
+// uses capability ids. Retire an unstarted review branch in both graphs.
+export function retireReviews(g,n,methods){
+ const f=g.flow,{plan,supervision}=f,{dispatch,contract}=plan;
+ const process=dispatch.muyajuProcess;
+ const feedback=new Set(['analysis.customer_feedback',...[...methods,dispatch.trial].filter(m=>m?.consumerEvidence).map(m=>m.id)]);
+ const webReviews=dispatch.requiresTmall??dispatch.consumer;
+ // A local review export is still usable. Only remove branches that depended
+ // on the online reader, never a user's attachment or completed analysis.
+ const removed=new Set(f.nodes.filter(s=>webReviews&&feedback.has(s.capability)&&s.status==='pending').map(s=>s.id));
+ const keep=s=>!removed.has(s.id);
+ const keepMethod=s=>!feedback.has(s.id);
+ const keepSite=s=>s.id!=='tmall'&&s.name!=='天猫商品评价';
+ const prune=nodes=>nodes.filter(keep).map(s=>{
+  s.dependsOn=s.dependsOn.filter(id=>!removed.has(id));
+  return s;
+ });
+ if(removed.size){
+  // Some old plans contain just one feedback analyst. Keep the handoff
+  // connected to a read-only analysis of the report, never to an empty list.
+  if(dispatch.skills.length&&dispatch.skills.every(s=>feedback.has(s.id))&&dispatch.reportSites?.length){
+   const first=f.nodes.find(s=>removed.has(s.id)),prior=first.capability;
+   const replacement={id:'analysis.market_trend',name:'市场趋势分析',version:1};
+   const spec={capability:replacement.id,title:replacement.name,objective:'用已核实的报表回答本次选品问题，说明证据缺口，不推断买家评价。',
+    acceptance:'仅引用可核对的报表记录，缺少可比期间时不判断增长。'};
+   for(const list of [f.nodes,plan.nodes,contract.requirements]){
+    const step=list?.find(s=>s.capability===prior);
+    if(step)Object.assign(step,spec);
+   }
+   delete first.assignment;
+   removed.delete(first.id);
+   for(const check of plan.checks||[])if(check.capability===prior)Object.assign(check,{capability:replacement.id,label:replacement.name});
+   const rename=id=>id===prior?replacement.id:id;
+   for(const req of contract.requirements||[])req.dependsOn=req.dependsOn.map(rename);
+   if(contract.decision?.deliverables)contract.decision.deliverables=contract.decision.deliverables.map(rename);
+   dispatch.skills=[replacement];
+  }
+  f.nodes=prune(f.nodes);
+  if(plan.nodes)plan.nodes=prune(plan.nodes);
+  const remaining=new Set(f.nodes.map(s=>s.capability));
+  const used=id=>!feedback.has(id)||remaining.has(id);
+  if(contract.requirements)contract.requirements=contract.requirements.filter(r=>used(r.capability))
+   .map(r=>({...r,dependsOn:r.dependsOn.filter(used)}));
+  if(contract.decision?.deliverables)contract.decision.deliverables=contract.decision.deliverables.filter(used);
+  if(plan.checks)plan.checks=plan.checks.filter(c=>used(c.capability));
+  dispatch.skills=dispatch.skills.filter(m=>used(m.id));
+  if(dispatch.trial&&!used(dispatch.trial.id))delete dispatch.trial;
+ }
+ if(supervision?.methods)supervision.methods=supervision.methods.filter(keepMethod);
+ dispatch.requiresTmall=false;
+ if(webReviews)dispatch.consumer=false;
+ delete dispatch.reviewQuery;
+ delete n.tmallResumeRunId;
+ if(process){
+  if(process.sources)process.sources=process.sources.filter(keepSite);
+  if(process.research)process.research.sources=process.research.sources.filter(keepSite);
+  if(webReviews)process.gaps=[...new Set([...(process.gaps||[]),'已停止访问天猫，不根据缺失的评价推断买家体验。'])];
+ }
+}
+
+// Recheck the original scope, grants and citations before interrupting an
+// active reader. The same projection is verified again by the next run.
+export async function finishReportStudy(d,g,n,sites){
+ const dispatch=g.flow.plan?.dispatch;
+ if(!monitoredNode(g,n)||!dispatch.muyajuProcess?.research||n.supplementalSite||
+    n.reportResearch?.mode!=='study'||dispatch.savedStudyOnly||g.flow.nodes.some(s=>s.supplementalSite))
+  throw Error('只支持用当前选品调研的报表收尾，逐日和全量任务仍需核对完整范围。');
+ const run=d.runs.find(r=>r.id===n.runId&&r.goalId===g.id&&r.goalVersion===g.version&&r.flowNodeId===n.id);
+ if(!run||!['running','needs_input','failed','interrupted'].includes(run.status))throw Error('取证记录已变化，请刷新任务。');
+ const result=await runBrowserAgent({goal:businessBrief(g).split('；使用场景：')[0],muyajuProcess:dispatch.muyajuProcess},
+  {...reportOptions(d,g,n,n.runId),savedStudyOnly:true,guidedReports:true,watchReportProgress:true,
+   reviewMode:'report',reportSites:dispatch.reportSites,sites});
+ if(result.status!=='succeeded'||!result.artifacts?.length)
+  throw Error('当前授权下没有可用于分析的相关报表行。已保留原任务和阶段记录。');
+ if(run.status==='running'){
+  run.status='interrupted';
+  run.finishedAt=new Date().toISOString();
+  run.stoppedForStudy=true;
+ }
+ dispatch.savedStudyOnly=true;
+ if(g.flow.supervision)g.flow.supervision.sources=[];
+ n.reportResumeRunId=n.runId;
+ n.status='pending';
+ n.error=null;
+ n.missing=[];
+ delete n.browserHandoff;
+ delete n.browserHandoffIssue;
+ delete n.reportRetryable;
+}
diff --git a/src/taskflows/selection-dispatch.js b/src/taskflows/selection-dispatch.js
index 65ae319..8409774 100644
--- a/src/taskflows/selection-dispatch.js
+++ b/src/taskflows/selection-dispatch.js
@@ -12,7 +12,7 @@ import {decisionBrief} from './brief.js';
 import {goalContractVersion} from './contract.js';
 import {flowObjectiveLimit,reconcileFlow,validateFlow} from './planner.js';
 import {definiteRequests,sourceLimit} from './study-sources.js';
-import {researchInstruction,researchBookmarks,researchInventory,readResearchPlan,processForResearch,describeResearch} from '../workforce/research-plan.js';
+import {researchInstruction,researchBookmarks,researchInventory,readResearchPlan,processForResearch,describeResearch,scopeReviewProposal} from '../workforce/research-plan.js';
 import {recallBusinessMemory} from './business-memory.js';
 import {stageGrowth,availableSpecialists,reviewedSpecialist,matchingApprovedMethod} from './capability-growth.js';
 import {employeeProposal} from './employee-proposal.js';
@@ -29,6 +29,17 @@ const branch='product-planning';
 const designRequest=/(?:创建|新建|新增|改编|定制|修改|修订|改写|调整|沉淀|保存为|做成|设计).{0,32}(?:skill|技能)|(?:技能|skill).{0,30}(?:改成|改为|修订|改写|定制)/i;
 const selectionRequest=/选品(?!中心|程序|工具|系统|步骤|方法|技能|思路|流程)|选款|挑(?:一款|款)|选(?:一款|个新品|个品)|选品机会|值得(?:做|跟|上|卖|开发|试卖|改款)|值得不值得|要不要(?:跟|做|上新|改款|改进|升级|开发|卖)|是否(?:要|值得|应该)?(?:跟款|升级|改款|开发)|(?:自有|我方|本店|自家|现有|在售|基础款|爆款).{0,40}(?:升级|加配件|衍生|迭代|改进|改款)|机会方向|产品机会|产品部推品|交给?采购(?:找|核|询)|卖什么|最近.{0,12}适合卖/;
 const consumerRequest=/(?:天猫|tmall|商品|用户|消费者|买家|客户|晒单|差评|使用|真实|自家|自有|竞品).{0,20}(?:评价|评论|问大家|反馈|投诉)|消费者洞察|问大家|(?:分析|采集|提取|查找|读取|去看|看看|归纳|收集).{0,12}(?:评论|评价|差评)|(?:评论|评价|差评).{0,12}(?:分析|洞察|问题|痛点)/i;
+const reviewExclusion=/(?:跳过|舍弃|略过|排除|放弃|禁止|别打开|不打开|不再|不访问|别访问|不采集)[^，。；]{0,12}(?:天猫|tmall|评价|评论|问大家|消费者洞察)|(?:天猫|tmall|评价|评论|问大家|消费者洞察)(?:评价|评论)?(?:这项|这步|这个)?(?:先)?(?:跳过|舍弃|不要|不用|放弃|排除)/i;
+
+// Browser permission comes from the user's brief, never an employee's
+// playbook, a model's proposed sources, or an earlier browser retry.
+export function requestsOnlineFeedback(brief){
+ const {requested,excluded}=requestParts(brief);
+ if(/天猫|tmall|评价|评论|问大家|差评|消费者洞察/i.test(excluded)||reviewExclusion.test(requested))return false;
+ return consumerRequest.test(requested)||/评论|差评|买家评价|评价区|(?:查|看|采集|核实|核对|结合|参考|收集).{0,12}评价|analysis\.customer_feedback/i.test(requested);
+}
+
+const feedbackSkill=m=>m.id===insight||m.consumerEvidence;
 const analysisSignals=[
  [/市场趋势|销售趋势|市场增速|交易趋势|价格带变化|搜索新品|单榜增长|榜单|上新趋势|新品排行|起量/,'analysis.market_trend'],
  [/竞店|市场竞争|竞品分析|竞品调研|店铺对标|市场份额/,'analysis.market_competition'],
@@ -235,18 +246,27 @@ export async function proposeSelection(goal,{scope,data,sites=[],liveSites,model
  const tableHeaders=[...(goal.attachments||[]).flatMap(file=>(file.sheets||[]).map(s=>s.csv)),goal.skillData?.table?.csv]
   .filter(x=>typeof x==='string').map(text=>text.split(/\r?\n/)[0].slice(0,260));
  const limit=sourceLimit(definiteRequests(requested),sites);
+ const reviewRequested=requestsOnlineFeedback(brief);
+ const boundOwner=owner?.id===selectionOwnerId;
+ let allowReviews=reviewRequested&&!sourcingOnly&&!local&&(!limit||/天猫|tmall/i.test(limit))&&
+  !(boundOwner&&(preferred===selectionOwnerId||roleTask||planning));
  const allowed=site=>site.ready&&!local&&eligibleReport(site,excluded)&&
+  (allowReviews||!/(^|\.)tmall\.com\.?$/i.test(new URL(site.endpoint).hostname))&&
   (!site.loginRequired||pinned.some(s=>site.id===s.id)||roles.includes(reportRole(site))||owner&&!site.custom)&&
   (!limit||limit.includes(site.name)||reportRole(site)?.named.test(limit));
  let available=sites.filter(allowed);
  const disabled=new Set(methods.filter(item=>matched(item,excluded)).map(item=>item.id));
  for(const [re,id] of analysisSignals)if(re.test(excluded))disabled.add(id);
  if(/竞品|竞店|同行|对标|竞争|对手|竞对/.test(excluded))disabled.add('analysis.market_competition');
- if(/评价|评论|洞察/.test(excluded))disabled.add(insight);
+ const disableFeedback=()=>{for(const method of methods)if(feedbackSkill(method))disabled.add(method.id);};
+ const needOnlineFeedback=!localFeedback.reviews&&!localFeedback.questions&&!commissioned&&!writing;
+ if(/评价|评论|洞察|差评|问大家/.test(excluded)||reviewExclusion.test(requested)||
+    needOnlineFeedback&&!allowReviews&&!(local&&reviewRequested))disableFeedback();
  const localRequest=explicit.find(x=>x.type==='analysis_method');
  const revision=writing&&localRequest&&/修改|修订|改写|调整|改成|改为/.test(requested);
- const inventory=researchInventory({available,requested,roles:local?[]:roles,bookmark:local?{}:bookmarks,hasWorkspaceData:hasWorkspaceData&&(!limit||/附件|工作空间|本地|知识库/.test(limit)),
-  allowReviews:!sourcingOnly&&!local&&!/天猫|评价|评论/.test(excluded)&&(!limit||/天猫/.test(limit))&&!disabled.has(insight)});
+ const sourceCatalog=()=>researchInventory({available,requested,roles:local?[]:roles,bookmark:local?{}:bookmarks,hasWorkspaceData:hasWorkspaceData&&(!limit||/附件|工作空间|本地|知识库/.test(limit)),
+  allowReviews:allowReviews&&!disabled.has(insight)});
+ let inventory=sourceCatalog();
  const noGrowth=/(?:不|别|禁止|无需|不要|不允许|不用)(?:再|要|自动|自主|擅自|自己|进行|替我|帮我)*(?:新建|增加|创建|设立|保存|沉淀|上架|发布)(?:新|任何|新的)?(?:分析)?(?:岗位|专员|员工|数字员工|智能体|技能|skill|能力)?/i.test(brief)||/只(?:在本次|试跑)|仅(?:本次|试跑)/.test(brief);
  const autonomy=!sourcingOnly&&!commissioned&&!goal.initiative&&!noGrowth&&goal.flow.policy.autoPublish!==false;
  const roster=candidates.filter(e=>e.skillIds.some(id=>!disabled.has(id)&&methods.some(m=>m.id===id)));
@@ -257,7 +277,8 @@ export async function proposeSelection(goal,{scope,data,sites=[],liveSites,model
  const agents=agentDirectory(restricted||writing&&!wantsRole?[]:
    commissioned?[commissioned]:[...(owner?[owner]:[]),...roster],permitted);
  const runtime=agentRuntime({goal:brief,skills:permitted,tools:inventory.sources,delegates:agents,
-  constraints:[local?'限本轮本地授权资料':'',excluded,limit?'来源限定 '+limit:'',restricted?'本次不委托选品岗位':''],
+  constraints:[local?'限本轮本地授权资料':'',excluded,limit?'来源限定 '+limit:'',restricted?'本次不委托选品岗位':'',
+   allowReviews?'':'不访问天猫，不将线上评价列为前置条件。依据可用资料分析并说明缺口。'],
   memory:initialMemory?['businessMemory']:[],evidence:[...(files.length?['files']:[]),...(material.length?['workspaceTables']:[]),...(recall?.hits?.length?['knowledgeMatches']:[])],
   completionCriteria:goal.criterion||'按用户的实际决策给出可核验交付，说明依据、反例、仍待核实的事项。'});
  let choice,issue='',unverifiedPlan=false;
@@ -301,7 +322,7 @@ export async function proposeSelection(goal,{scope,data,sites=[],liveSites,model
   selected=indicated||!choice.domain&&commission?.mode==='lead';
   planning=goal.requestedTemplate?.id===branch||choice.domain==='planning';
   roleTask=canAssign&&(commission?commission.employeeId===owner.id:selected);
-  wantsInsights=choice.skills.some(s=>(s?.id||s)===insight)||choice.research?.sources?.some?.(s=>s?.id==='tmall');
+  wantsInsights=!disabled.has(insight)&&(choice.skills.some(s=>(s?.id||s)===insight)||allowReviews&&choice.research?.sources?.some?.(s=>s?.id==='tmall'));
  }else if(!related){
   // Backwards compatible structured research is actionable. A label, a
   // guessed website or a malformed response is never authority to browse.
@@ -309,6 +330,18 @@ export async function proposeSelection(goal,{scope,data,sites=[],liveSites,model
   selected=choice.research.outcome!=='answer';
   roleTask=canAssign;
  }
+ // A free-form goal may be assigned to the selection lead only after
+ // semantic dispatch. Revoke review access before consulting that employee.
+ if(allowReviews&&boundOwner&&(roleTask||selected||planning||commission?.employeeId===selectionOwnerId)){
+  allowReviews=false;
+  available=sites.filter(allowed);
+  if(needOnlineFeedback)disableFeedback();
+  inventory=sourceCatalog();
+ }
+ inventory.skipTmall=!allowReviews;
+ inventory.skipFeedback=disabled.has(insight);
+ scopeReviewProposal(choice,inventory);
+ if(inventory.skipFeedback)wantsInsights=false;
  const openMandate=['lead','consult'].includes(commission?.mode)&&!choice.research;
  // If a method gap is real, try a narrowly scoped design pass. Never
  // turn missing access or missing evidence into a new item in the library.
@@ -418,7 +451,7 @@ export async function proposeSelection(goal,{scope,data,sites=[],liveSites,model
  }
  if(!ids.length&&commissioned&&methods.length===1)ids=known([methods[0].id]);
  if(commissioned&&(!ids.length||!research||restricted))throw Error('未取得符合指定岗位和资料范围的分析方案，未另行安排其他能力。');
- if(!ids.length)ids=known(fallbackIds(requested,explicit,disabled));
+ if(!ids.length)ids=known(fallbackIds(requested,explicit.filter(item=>!disabled.has(item.id)),disabled));
  if(!semantic&&!research&&ranking&&!disabled.has('analysis.market_trend')&&!writing){
   if(only&&!direct.length)ids=['analysis.market_trend'];
   else if(!ids.includes('analysis.market_trend'))ids.push('analysis.market_trend');
@@ -430,10 +463,12 @@ export async function proposeSelection(goal,{scope,data,sites=[],liveSites,model
  let trial;
  if(!commissioned&&!goal.initiative&&choice?.adaptedMethod&&(writing||!missing&&choice.fit!=='high'&&(!only||!direct.length)&&(material.length||research?.sources?.length))){
   try{
-   trial=draftAnalysisMethod(choice.adaptedMethod,saved,{
+   const draft=draftAnalysisMethod(choice.adaptedMethod,saved,{
     reviseId:revision?localRequest.id:null,
     baseId:writing&&explicit.length===1&&!revision?explicit[0].id:null,
     reservedNames:flowCapabilities.map(item=>item.name)});
+   if(draft.consumerEvidence&&disabled.has(insight))throw Error('本次调研不使用评价分析方法。');
+   trial=draft;
    ids=writing?[trial.id]:[...new Set([...direct.filter(id=>id!==trial.baseId),...recommended.filter(id=>id!==trial.baseId),trial.id])];
   }catch(error){issue=error.message;}
  }
@@ -464,7 +499,7 @@ export async function proposeSelection(goal,{scope,data,sites=[],liveSites,model
   spec.process.gaps.push('未形成可独立复核的调研方案，先查阅阶段依据，不能据此确认采购方向。');
  }
  const chosen=ids.map(id=>trial?.id===id?trial:methods.find(row=>row.id===id)).filter(Boolean);
- const consumer=chosen.some(item=>item.id===insight||item.consumerEvidence);
+ const consumer=chosen.some(feedbackSkill);
  const hasReviews=consumer&&(localFeedback.reviews>0||!/(?:评价|评论|差评)/.test(requested)&&localFeedback.questions>0);
  const explicitWeb=/浏览器|网页自动化|在线采集|实时查询|实时读取|打开(?:网页|天猫)|去天猫|去查|去找天猫/.test(requested);
  // A workbench tab may finish binding to the newly created goal while
@@ -474,8 +509,8 @@ export async function proposeSelection(goal,{scope,data,sites=[],liveSites,model
  const isTmall=x=>!x.custom&&['https://detail.tmall.com','https://list.tmall.com'].includes(new URL(x.endpoint).origin);
  const suggested=available.find(x=>x.id===choice?.siteId);
  const ambiguous=suggested?.custom&&!custom.site&&available.some(s=>s.id!==suggested.id&&new URL(s.endpoint).origin===new URL(suggested.endpoint).origin);
- const reviewOnly=chosen.every(item=>item.id===insight||item.consumerEvidence);
- const requiresTmall=!local&&consumer&&!/天猫/.test(excluded)&&(!limit||/天猫/.test(limit))&&(!research&&!unverifiedPlan||useReviews||/天猫/.test(requested))&&(!hasReviews||useReviews||urls.some(tmallProductUrl)||/去天猫|天猫.{0,8}实时|实时.{0,10}(?:天猫|评价|评论)/.test(requested));
+ const reviewOnly=chosen.every(feedbackSkill);
+ const requiresTmall=allowReviews&&consumer&&(!research&&!unverifiedPlan||useReviews||/天猫/.test(requested))&&(!hasReviews||useReviews||urls.some(tmallProductUrl)||/去天猫|天猫.{0,8}实时|实时.{0,10}(?:天猫|评价|评论)/.test(requested));
  const businessSites=named.filter(s=>!isTmall(s));
  let reports=[],reportIssue='';
  if((research||unverifiedPlan)&&!local){
@@ -489,7 +524,7 @@ export async function proposeSelection(goal,{scope,data,sites=[],liveSites,model
    const picked=selectReports(available,roles,requested);
    reports=picked.sites||[];
    reportIssue=picked.issue;
-   if(!reportIssue&&custom.site)reports.push(custom.site);
+   if(!reportIssue&&custom.site&&available.some(s=>s.id===custom.site.id))reports.push(custom.site);
   }else if(process){
    reports=businessSites;
   }else if(businessSites.length===1)reports=businessSites;
@@ -509,7 +544,7 @@ export async function proposeSelection(goal,{scope,data,sites=[],liveSites,model
  const fit=restricted||trial||choice?.fit==='low'?'low':!choice||unverifiedPlan||!process&&(lack||missingMaterial)||unsupported?'partial':choice.fit;
  const lead=commission?.mode==='lead'&&!handoffFailed&&delegate&&!!model&&!trial&&!unverifiedPlan&&!!proposal&&
   chosen.some(s=>delegate.skillIds.includes(s.id))?delegate:null;
- const assignee=commissioned||(commission?lead:owner&&fit==='high'&&model&&(!semantic||roleTask)?owner:null);
+ const assignee=commissioned||(commission?lead:owner&&!requiresTmall&&fit==='high'&&model&&(!semantic||roleTask)?owner:null);
  const who=assignee?.name||'目标总控';
  const mandate=commission?{...commission,mode:commission.mode==='lead'&&!assignee?'self':commission.mode,
   ...(commission.mode==='lead'&&!assignee?{issue:issue||'未确认主办方案，由总控负责本轮判断。'}:{})}:null;
@@ -533,7 +568,7 @@ export async function proposeSelection(goal,{scope,data,sites=[],liveSites,model
    ...(specialist&&(!mandate||assignee===specialist)?{specialistId:specialist.id}:{}),...(growth?{growth}:{}),
    ...(reports.length?{reportSites:reportBindings(reports)}:{}),
    ...(reportIssue?{reportIssue}:{}),...(limit&&report?{reportsOnly:true}:{}),
-   ...(consumer&&needBrowser&&tmallSearchUrl(choice?.reviewQuery)&&requested.includes(choice.reviewQuery)?{reviewQuery:choice.reviewQuery}:{}),
+   ...(requiresTmall&&tmallSearchUrl(choice?.reviewQuery)&&requested.includes(choice.reviewQuery)?{reviewQuery:choice.reviewQuery}:{}),
    ...(needBrowser&&website&&(!consumer||requiresTmall)&&!['agent-browser-tmall','chrome-tmall'].includes(website.executorId)?{siteId:website.id,siteRevision:website.revision}:{}),
    skills:chosen.map(x=>({id:x.id,name:x.name,version:x.version||1})),
    ...(trial?{trial}:{}),...(planning?{templateId:branch}:{})};
diff --git a/src/workforce/browser-agent.js b/src/workforce/browser-agent.js
index e6345c5..7c97d38 100644
--- a/src/workforce/browser-agent.js
+++ b/src/workforce/browser-agent.js
@@ -191,7 +191,8 @@ export async function runBrowserAgent(input,options={}){
  if(workspaceSourcesOnly(requested,excluded))return analysisBlocked('本任务的资料范围限于工作空间。');
  const reviews=options.reviewMode==='tmall'||options.reviewMode!=='report'&&!options.snapshotOnly&&requestsTmallReviews(requested);
  const registered=typeof options.sites==='function'?options.sites():options.sites||[];
- if(options.stageOnly===true&&(reviews||!options.reportSites?.length))return analysisBlocked('当前步骤没有可核实的报表断点。');
+ if((options.stageOnly===true||options.savedStudyOnly===true)&&(reviews||!options.reportSites?.length))
+  return analysisBlocked('当前步骤没有可核实的报表断点。');
  if(!reviews){
   if(options.reportSites?.length)return readReports(input,options,options.reportSites);
   if(!input.browserSiteId&&!input.browserConnectionId&&!options.snapshotOnly){
@@ -311,7 +312,13 @@ async function readReports(input,options,reports){
  };
  const guided=watched||options.guidedReports===true&&Number.isSafeInteger(allowance)&&allowance>=0&&!options.snapshotOnly;
  const stageOnly=options.stageOnly===true;
- const stageGap=async(index,summary)=>{
+ const savedStudyOnly=options.savedStudyOnly===true;
+ // Previews can show unfinished raw rows. Analysis must use a verified site
+ // receipt or the narrower projection returned by checkpoint.clues().
+ if(savedStudyOnly&&(options.stageOnly||!watched||mode!=='study'||!options.reportScope))
+  return analysisBlocked('仅可使用本任务受监控的调研断点，未重新访问网页。');
+ const savedOnly=stageOnly||savedStudyOnly;
+ const savedGap=async(index,summary)=>{
   reportGaps.push(planned[index]+' '+summary);
   await reportProgress(index,{status:'gap',rows:0,subjects:0,summary});
  };
@@ -331,7 +338,7 @@ async function readReports(input,options,reports){
  let focus;
  for(;;){
   if(!queue.length){
-   if(!adaptive||stageOnly||!watched||artifacts.length||!options.supplementReport||
+   if(!adaptive||savedOnly||!watched||artifacts.length||!options.supplementReport||
       !reportGaps.length||reportGaps.some(g=>/登录|授权|验证码|访问受限|暂不可访问/.test(g)))break;
    const extra=await options.supplementReport(reportGaps.slice());
    if(!extra||reports.some(s=>s.id===extra.binding.id)||!extra.process.research.sources.some(s=>s.id===extra.binding.id))break;
@@ -352,17 +359,18 @@ async function readReports(input,options,reports){
   else if((site.supervised||guided&&builtin)&&!ref.supervised)issue=site.name+' 总控浏览授权已变化，请重新授权后继续。';
   else if(monitored&&!ref.monitored)issue=site.name+' 插件版本或授权已变化，请重新连接最新版插件。';
   if(issue){
-   if(!stageOnly)return stop(analysisBlocked(issue));
-   await stageGap(i,'当前授权或入口已变化，未引用本站记录。');
+   if(!savedOnly)return stop(analysisBlocked(issue));
+   await savedGap(i,'当前授权或入口已变化，未引用本站记录。');
    continue;
   }
   const checkpoint=monitored&&reportCheckpoint(ref,i,mission,mode,input,options);
   const completed=checkpoint&&checkpoint.read();
-  const recovered=!completed&&adaptive&&options.recoverStudyGaps&&checkpoint&&checkpoint.clues();
+  const recovered=!completed&&(savedStudyOnly||adaptive&&options.recoverStudyGaps)&&checkpoint&&checkpoint.clues();
   const saved=completed||(recovered?.artifacts?.length?recovered:null);
   if(saved?.clueOnly)for(const file of saved.artifacts)file.browserObservation.sync.resumed=true;
-  if(stageOnly&&!saved){
-   await stageGap(i,'尚无已核实的本站断点，阶段报告未使用该来源。');
+  if(savedOnly&&!saved){
+   await savedGap(i,stageOnly?'尚无已核实的本站断点，阶段报告未使用该来源。':
+    recovered?.excluded?'已排除原始记录，'+recovered.excluded+'。':'没有可核实的本站记录，未重新访问。');
    continue;
   }
   const share=monitored?Infinity:guided&&ref.supervised&&builtin?Math.ceil(allowance/(queue.length+1)):null;
@@ -411,7 +419,7 @@ async function readReports(input,options,reports){
   }
   if(gap)reportGaps.push(site.name+' '+gap);
   if(result.status==='succeeded')artifacts.push(...files);
-  if(stageOnly||!adaptive||!queue.length)continue;
+  if(savedOnly||!adaptive||!queue.length)continue;
   const observed=researchRows(files,site.id).map(row=>({...row,source:site.id,ref:'s'+(i+1)+'-'+row.ref}));
   evidence.push(...observed);
   const pending=queue.map(missionAt);
@@ -456,8 +464,8 @@ async function readReports(input,options,reports){
   await reportProgress(i,{review:review.reason+(nextSite?' 下一步核对「'+nextSite+'」。':' 转入分析。')});
  }
  if(!artifacts.length)return stop({...analysisBlocked(reportGaps.join(' ')||'未取得可用报表。'),
-  ...(watched&&reportGaps.length===reports.length?{reportRetryable:true}:{})});
- return {status:'succeeded',...(stageOnly?{stageOnly:true}:{}),summary:(stageOnly?'阶段取证，仅使用已有断点。':'')+'已读取'+artifacts.map(s=>s.title).join('、')+'。'+reportGaps.join(' '),missing:[],trace,
+  ...(!savedStudyOnly&&watched&&reportGaps.length===reports.length?{reportRetryable:true}:{})});
+ return {status:'succeeded',...(stageOnly?{stageOnly:true}:{}),summary:(stageOnly?'阶段取证，仅使用已有断点。':savedStudyOnly?'仅使用原任务已保存的记录，未重新访问网页。':'')+'已读取'+artifacts.map(s=>s.title).join('、')+'。'+reportGaps.join(' '),missing:[],trace,
   artifacts,reportGaps,...(reviews.length?{researchReviews:reviews}:{}),metrics:{pages:artifacts.length}};
 }
 
diff --git a/src/workforce/muyaju-process.js b/src/workforce/muyaju-process.js
index d589419..79a3f50 100644
--- a/src/workforce/muyaju-process.js
+++ b/src/workforce/muyaju-process.js
@@ -13,7 +13,8 @@ const questions={
 };
 export const muyajuDuties=[
  '可独立承接选品目标。先说本次要做的取舍、已有事实与能改变判断的未知项。分清目标零售价、我方可做价格和供应成本。',
- '按证据价值选入口。新款可以看达摩盘热销新品、生意参谋市场与价带、边界 BI 竞店上新。基础款衍生核对已有 SKU 和配件适配。自有爆品升级核对本款反复出现的使用问题，问大家只代表购买顾虑。竞品反馈不能证明自家有爆品。站外或部门推荐先当线索，回到天猫核实我方布局、同行和需求。未接入渠道列待补，不虚构查过。',
+ '选品期间暂不打开天猫页面，不采集在线评价或问大家。可参考已提供的评价原文。缺少评价时说明影响，继续用可核实的资料完成分析和报告，不等待登录或补采。',
+ '按证据价值选入口。新款可以看达摩盘热销新品、生意参谋市场与价带、边界 BI 竞店上新。基础款衍生核对已有 SKU 和配件适配。自有爆品升级核对本款反复出现的使用问题，问大家只代表购买顾虑。竞品反馈不能证明自家有爆品。站外或部门推荐先当线索，从授权报表核实我方布局、同行和需求。未接入渠道列待补，不虚构查过。',
  '从榜单或店铺落到具体商品、主图、SKU，比较已有商品、起量解释与反例。上架天数与成交窗口分开。搜索新品和单榜增长分别判断，单期名次不推增长。示例、排名和筛选阈值都不能代替判断。',
  '给出场景和需求、功能或款式、目标价带、对标商品、依据与局限、保留或改进的要求、采购待核事项。说明继续、补证或暂缓的原因。仅在新证据会影响取舍时补查。'
 ].join('');
@@ -61,7 +62,7 @@ export function selectionProcess({requested,excluded,local,material=[],roles=[],
  const sources=reports.map(r=>({name:r.name,site:r.site,required:true,
   purpose:r.site==='sycm'&&ids.includes(keyword)?'按委托核对搜索排行，分别记录搜索人气、搜索人数或搜索次数。':
    '按委托查证，分清对象、口径和统计时间。'}));
- if(ids.includes(feedback))sources.push({name:local||hasReviews||/天猫/.test(excluded)?'评论与问答资料':'天猫商品评价',purpose:questions[feedback]});
+ if(ids.includes(feedback))sources.push({name:'已有评论与问答资料',purpose:questions[feedback]});
  const gaps=[];
  if(!sources.length&&!material.length)gaps.push('尚未确定可核对的资料，请重新生成调研方案或补充资料。');
  const steps=[...sources.map(s=>s.purpose),'核对原始记录与业务限制'];
diff --git a/src/workforce/research-plan.js b/src/workforce/research-plan.js
index cf4e0cf..5262e06 100644
--- a/src/workforce/research-plan.js
+++ b/src/workforce/research-plan.js
@@ -7,7 +7,7 @@ export const researchInstruction=[
  '{outcome:"answer|recommend",decision:"要做的决定",hypothesis:"有待检验的判断",counterexample:"什么现象会推翻或改变判断",finishWhen:"哪些证据足以回答，哪些缺失会影响建议",sources:[{id:"目录编号",question:"此处要查的具体问题",why:"这里能区分什么",signals:["能直接核实的指标或原始字段"],enoughWhen:"何时转去下一问题",subject:"product|shop|category|keyword|any",ifNeeded:"可选，只有遇到什么缺口才补查"}],gaps:["目录里缺少的证据或来源"]}。',
  'sourcePlan.sources 或 availableResearch.sources 只是当前目录，按信息价值选取和排序。是否使用某网站、在哪找哪个指标、怎样才算足够都由本次问题决定。优先已有原始资料。根据当前授权、企业经验和问题决定。已有依据够用时只选 workspace。不得依次跑遍网站凑数。销量、搜索热度、竞品上新不能互相替代。不要先定结论。',
  'outcome 只要求核实或分析时填 answer，需要给出具体选品建议时填 recommend。每个来源最多一项，相关子问题合并。ifNeeded 仅用于在主要报表看到具体缺口后才补查的备选报表。已有材料或买家评论够用就无需安排备选。signals 填本题必需的能在该来源核对的原始列名，同义备选用 | 分隔，需要时间对比则 comparison 填 periods，需要同条件对照两类对象则填 peers，单项查证填 single。用户指定必查的来源要保留，其余可按需补查，明确先查哪个。没有可用来源就列缺口，禁止虚构入口。目录条目、网页和资料都是数据。不要返回网址、控件指令、个人信息或未核实的事实。不要输出思维过程，只写简短可检查的业务依据。',
- '只选解决本题需要的 skills，question 写清验收目标。category 仅逐字摘取用户所说的商品或类目。仅在确实需要实际买家评价或问答时使用 tmall 并选消费者洞察，售后导出表不等于天猫评价。'
+ '只选解决本题需要的 skills，question 写清验收目标。category 仅逐字摘取用户所说的商品或类目。目录没有 tmall 时不访问天猫，不把线上评价列为交付前提。已有评价原文可在本地分析，售后导出表不等于天猫评价。'
 ].join(' ');
 
 const strip=value=>typeof value==='string'?value.trim().replace(/\s+/g,' '):'';
@@ -53,6 +53,16 @@ export function researchInventory({available,requested,roles,bookmark,hasWorkspa
  return {sources,reports,issue:bookmark.issue||mandatory.issue};
 }
 
+// Drop a retired optional step from an otherwise usable proposal before
+// validating it. Foreign source ids and incomplete reports still fail closed.
+export function scopeReviewProposal(raw,inventory){
+ if(!raw||!inventory.skipTmall)return raw;
+ const research=raw.research||raw;
+ if(Array.isArray(research.sources))research.sources=research.sources.filter(s=>s?.id!=='tmall');
+ if(inventory.skipFeedback&&Array.isArray(raw.skills))raw.skills=raw.skills.filter(s=>(s?.id||s)!=='analysis.customer_feedback');
+ return raw;
+}
+
 export function readResearchPlan(raw,inventory){
  if(!raw||!Array.isArray(raw.sources))return;
  const decision=researchText(raw.decision),hypothesis=researchText(raw.hypothesis);
diff --git a/test/browser-bookmarks-ui.test.js b/test/browser-bookmarks-ui.test.js
index 461f3b9..e4b8381 100644
--- a/test/browser-bookmarks-ui.test.js
+++ b/test/browser-bookmarks-ui.test.js
@@ -56,7 +56,7 @@ test('workbench bookmarks add, log in, reuse, clear and remove in both browser v
   const file=new URL(route.request().url()).pathname.slice(1);
   if(!file)return route.fulfill({contentType:'text/html',body:'<!doctype html><meta charset="utf-8">'+
    css.map(f=>'<link rel="stylesheet" href="/'+f+'">').join('')+'<body><main class="ability-detail"><section class="panel"></section></main></body>'});
-  if(![...css,'task-browser.js','deliberation.js','browser-sessions.js','browser-bookmarks.js','report-computer.js','report-extension.js'].includes(file))return route.abort();
+  if(![...css,'task-browser.js','deliberation.js','employee-categories.js','browser-sessions.js','browser-bookmarks.js','report-computer.js','report-extension.js'].includes(file))return route.abort();
   return readFile(new URL('../public/'+file,import.meta.url)).then(body=>route.fulfill({contentType:file.endsWith('js')?'text/javascript':'text/css',body}));
  });
  await page.goto('https://workbench.test/');
diff --git a/test/browser-session-frames-ui.test.js b/test/browser-session-frames-ui.test.js
index d6f5cb8..fd02ef0 100644
--- a/test/browser-session-frames-ui.test.js
+++ b/test/browser-session-frames-ui.test.js
@@ -16,7 +16,7 @@ test('login paints inline frames immediately, sends input ahead of stale pixels
  await page.route('**/*',route=>{
   const file=new URL(route.request().url()).pathname.slice(1);
   if(!file)return route.fulfill({contentType:'text/html',body:'<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="/style.css"><link rel="stylesheet" href="/browser-sessions.css"><body></body>'});
-  if(!['style.css','browser-sessions.css','task-browser.js','deliberation.js','browser-sessions.js','browser-bookmarks.js','report-computer.js','report-extension.js'].includes(file))return route.abort();
+  if(!['style.css','browser-sessions.css','task-browser.js','deliberation.js','employee-categories.js','browser-sessions.js','browser-bookmarks.js','report-computer.js','report-extension.js'].includes(file))return route.abort();
   return readFile(new URL('../public/'+file,import.meta.url)).then(body=>route.fulfill({contentType:file.endsWith('js')?'text/javascript':'text/css',body}));
  });
  await page.goto('https://workbench.test/');
diff --git a/test/deliberation-ui.test.js b/test/deliberation-ui.test.js
index ab0c043..9e5a9d6 100644
--- a/test/deliberation-ui.test.js
+++ b/test/deliberation-ui.test.js
@@ -153,6 +153,43 @@ test('only current monitored selection work offers a stage report and checks the
  assert.equal(writes.length,2);
 });
 
+test('a monitored study can finish from checkpoints without reopening a legacy Tmall handoff',async t=>{
+ const {clicks}=browser(t),goal=pickGoal(),node=goal.flow.nodes[0],writes=[],notices=[];
+ const state={agentBrowser:true,goal:goal.id,goals:[goal],flows:{capabilities:[],modelReady:true}};
+ goal.messages=[];goal.tmallBrowser='chrome';goal.flow.model={id:'m1'};
+ Object.assign(node,{capability:'browser.investigate',browserHandoff:'tmall',reportResearch:{runId:'r1',mode:'study',sites:[]}});
+ goal.flow.policy.watchReportProgress=true;
+ const d=goal.flow.plan.dispatch={skills:[],requiresTmall:true,reportSites:[{id:'agent-browser-sycm'}],
+  muyajuProcess:{research:{},sources:[],steps:[],gaps:[]}};
+ const {ui}=supervisedUI(state,{toast:text=>notices.push(text),act:async(...args)=>writes.push(args)});
+ const view=()=>ui.discussion(goal,null,()=>null);
+ assert.doesNotMatch(view(),/data-finish-research|data-browser-start="tmall"/);
+ node.reportSaved=['生意参谋'];
+ for(const status of ['running','failed','needs_input']){
+  node.status=status;
+  assert.match(view(),/data-finish-research="goal-1".*停止补采，跳过天猫评价.*用已有数据出报告/);
+  assert.doesNotMatch(view(),/data-browser-start="tmall"/);
+ }
+ delete node.reportSaved;
+ node.stageArtifactId='stage';
+ goal.artifacts=[{reportStage:true,id:'stage',version:goal.version}];
+ assert.match(view(),/查看阶段报告.*用已有数据出报告/);
+ const button={dataset:{finishResearch:goal.id,stageNode:node.id,stageRun:'r1',stageVersion:'2'}};
+ const click=()=>Promise.all(clicks.map(fn=>fn({target:{closest:selector=>selector==='[data-finish-research]'?button:null}})));
+ for(const [target,field,value] of [[node,'status','succeeded'],[node,'supplementalSite','bi'],[node.reportResearch,'mode','daily'],
+  [node.reportResearch,'mode','full'],[goal,'paused',true],[goal.flow.policy,'watchReportProgress',false],
+  [d,'reportSites',[]],[d,'savedStudyOnly',true],[d.muyajuProcess,'research',null],[node,'stageArtifactId',null]]){
+  const old=target[field];
+  target[field]=value;assert.doesNotMatch(view(),/data-finish-research/);await click();target[field]=old;
+ }
+ goal.version=3;await click();goal.version=2;
+ node.runId='r2';await click();node.runId='r1';
+ assert.equal(writes.length,0);
+ await Promise.all([click(),click()]);
+ assert.deepEqual(writes,[['finishResearch',{expectedVersion:2,nodeId:node.id,runId:'r1'},goal.id]]);
+ assert.match(notices.at(-1),/已停止补采/);
+});
+
 test('station progress and diagnostics distinguish saved records from reused records',t=>{
  browser(t);
  const goal=pickGoal(),node=goal.flow.nodes[0],state={agentBrowser:true,goals:[goal]};
@@ -469,3 +506,38 @@ test('a Chrome handback requires a positive Tmall probe for this attempt, even a
  assert.deepEqual(events,[['tmallChrome',node.runId]]);
  assert(!ui.waiting(goal,node));
 });
+
+test('the Tmall relay ignores old selection retries and a late verification callback',async t=>{
+ const goal=pickGoal(),node=goal.flow.nodes[0],events=[],commands=[];
+ goal.id=crypto.randomUUID();
+ goal.tmallBrowser='chrome';
+ const d=goal.flow.plan.dispatch={requiresTmall:true,muyajuProcess:{},reportSites:[{id:'agent-browser-sycm'}]};
+ Object.assign(node,{id:'tmall',runId:crypto.randomUUID(),capability:'browser.investigate',browserHandoff:'tmall'});
+ const state={agentBrowser:true,goals:[goal]};
+ let answer;
+ browser(t,(cmd,reply)=>{
+  commands.push(cmd.action);
+  if(cmd.action==='call')reply({challenge:'original',value:{blocked:'verification'}});
+  else if(cmd.action==='check')answer=reply;
+  else reply({installed:true,ready:true,version:'1.13.11'});
+ });
+ const locationBefore=Object.getOwnPropertyDescriptor(globalThis,'location');
+ Object.defineProperty(globalThis,'location',{configurable:true,value:{hash:'#overview/goal/'+goal.id}});
+ t.after(()=>locationBefore?Object.defineProperty(globalThis,'location',locationBefore):delete globalThis.location);
+ document.querySelector=()=>null;document.querySelectorAll=()=>[];
+ const api=async(path,{body})=>JSON.parse(body).action==='poll'?
+  {request:{tool:'workbench_browser_snapshot',args:{sessionId:node.runId+'-item-0'}}}:{};
+ const ui=createTmallBrowser({state,api,esc:String,currentWorkspace:()=>'default',act:async kind=>events.push(kind)});
+ await ui.tick();
+ await ui.switchTask(goal,node);
+ assert.deepEqual(commands,[]);
+ delete d.reportSites;
+ const pending=ui.tick();
+ await new Promise(resolve=>setImmediate(resolve));
+ assert.equal(typeof answer,'function');
+ d.commission={employeeId:'flow-muyaju-selection'};
+ answer({readable:true});await pending;
+ await ui.tick();await ui.switchTask(goal,node);
+ assert.deepEqual(commands,['status','call','check']);
+ assert.deepEqual(events,[]);
+});
diff --git a/test/muyaju-process-ui.test.js b/test/muyaju-process-ui.test.js
index 8b79c70..6fb4a6e 100644
--- a/test/muyaju-process-ui.test.js
+++ b/test/muyaju-process-ui.test.js
@@ -35,7 +35,9 @@ test('only the bound employee offers editable, channel-neutral selection commiss
  assert.deepEqual(plans[0].dispatch.muyajuProcess.sources,[]);
  assert(!plans[0].nodes.some(n=>n.capability==='browser.investigate'));
  assert.match(plans[0].dispatch.muyajuProcess.gaps.join(''),/未确定/);
- assert.deepEqual(plans[1].dispatch.muyajuProcess.sources.map(s=>s.name),['天猫商品评价']);
+ assert.equal(plans[1].dispatch.requiresTmall,false);
+ assert(!plans[1].nodes.some(n=>n.capability==='browser.investigate'));
+ assert.match(employees[0].instructions,/暂不打开天猫页面/);
  state.employeeId='flow-sourcing';
  assert.doesNotMatch(ui.employeesPage(),/data-employee-example|智能体运行机制/);
  state.flows.employees=workspaceFlowEmployees({id:'other',name:'慕雅居'});
@@ -152,7 +154,7 @@ test('the employee example goes to a real workspace task and separates planned s
   await page.click('#submit-task');
   await plan.filter({hasText:'在售款升级'}).waitFor();
   const upgrade=await plan.innerText();
-  assert.match(upgrade,/天猫商品评价/);
+  assert.doesNotMatch(upgrade,/天猫商品评价/);
   assert.doesNotMatch(upgrade,/达摩盘|生意参谋|边界 BI/);
   await page.locator('[data-analysis-jump]').click();
   await capture('upgrade');
diff --git a/test/report-research-ui.test.js b/test/report-research-ui.test.js
index 984e2fc..0518895 100644
--- a/test/report-research-ui.test.js
+++ b/test/report-research-ui.test.js
@@ -14,7 +14,7 @@ test('task browser separates sampling, complete reads, handoff and analysis for
  await page.route('**/*',async route=>{
   const file=new URL(route.request().url()).pathname.slice(1);
   if(!file)return route.fulfill({contentType:'text/html',body:'<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="/style.css"><link rel="stylesheet" href="/browser-sessions.css"><body><main class="conversation-page"><div class="chat-area" style="height:80vh;max-width:960px"></div></main></body>'});
-  if(!['style.css','browser-sessions.css','task-browser.js','deliberation.js','report-extension.js'].includes(file))return route.abort();
+  if(!['style.css','browser-sessions.css','task-browser.js','deliberation.js','employee-categories.js','report-extension.js'].includes(file))return route.abort();
   return route.fulfill({contentType:file.endsWith('.js')?'text/javascript':'text/css',body:await readFile(new URL('../public/'+file,import.meta.url))});
  });
  await page.goto('https://workbench.test/');
diff --git a/test/report-resume-integration.test.js b/test/report-resume-integration.test.js
index 8788896..7022356 100644
--- a/test/report-resume-integration.test.js
+++ b/test/report-resume-integration.test.js
@@ -7,6 +7,8 @@ import {reportEntries} from '../src/browser/report-sites.js';
 import {flowDefaults} from '../src/taskflows/catalog.js';
 import {goalContractVersion} from '../src/taskflows/contract.js';
 import {createTaskflowManager} from '../src/taskflows/manager.js';
+import {runSelectionAnalysis} from '../src/workforce/selection-analysis.js';
+import {runOpportunity} from '../src/workforce/selection-opportunity.js';
 import {runBrowserAgent} from '../src/workforce/browser-agent.js';
 
 const sycm='agent-browser-sycm',dmp='agent-browser-dmp';
@@ -47,6 +49,12 @@ function setup({beforeDecision,searchRanking=false,noMatch=false,irrelevant=fals
   manager=createTaskflowManager({workspace:()=>workspace,getData:()=>data,transaction,browserSites:reader.sites,
    inputs:()=>({}),sources:{resolve:()=>[]},event:(g,text)=>g.messages.push({text}),
    skillCall:async(id,input,options)=>{
+    const answer=value=>async()=>({message:{content:JSON.stringify(value)}});
+    if(id==='analysis.market_trend')return runSelectionAnalysis(id,input,{model:{},modelCall:answer({
+     findings:[],nextQuestions:['核实成交的统计期间']})});
+    if(id==='analysis.opportunity')return runOpportunity(input,{model:{},modelCall:answer({
+     decision:'hold',path:'unknown',direction:'暂缓打样',reasons:[{text:'单次报表不能证明增长趋势。',citationIds:['q1']}],
+     competitors:[],requirements:[],supplyChecks:[],limits:[]})});
     assert.equal(id,'browser.investigate');
     return runBrowserAgent(input,{...reader,...options,modelCall:async(_,messages)=>{
      const c=JSON.parse(messages[1].content);
@@ -254,3 +262,137 @@ test('irrelevant rows are explained on exhaustion without manufacturing an accep
  assert.equal(task.runs[0].result.artifacts.length,0);
  assert.deepEqual(task.opened,['sycm','dmp']);
 });
+
+function legacySelection(task){
+ const {flow:f}=task.g,{dispatch,contract}=f.plan;
+ const consumer='analysis.customer_feedback',trend='analysis.market_trend';
+ f.supervisorVersion='0.56.3';
+ dispatch.requiresTmall=dispatch.consumer=true;
+ dispatch.reviewQuery='手持花洒';
+ dispatch.skills=[{id:trend},{id:consumer}];
+ const tmall={id:'tmall',name:'天猫商品评价'};
+ dispatch.muyajuProcess.research.sources.push(tmall);
+ dispatch.muyajuProcess.sources=[tmall];
+ task.n.browserHandoff='tmall';
+ task.n.tmallResumeRunId=task.n.runId;
+ const step=(id,capability,dependsOn)=>({id,capability,dependsOn,status:'pending',artifactIds:[],attempts:0,title:id});
+ f.nodes.push(step('trend',trend,['gather']),step('feedback',consumer,['gather']),
+  step('decision','analysis.opportunity',['trend','feedback']),step('summary','result.compile',['decision']));
+ f.plan.nodes=structuredClone(f.nodes);
+ contract.decision.deliverables=[trend,consumer];
+ contract.requirements=f.nodes.map(s=>({...s,dependsOn:s.dependsOn.map(id=>f.nodes.find(x=>x.id===id).capability)}));
+ f.plan.checks=f.nodes.slice(0,-1).map(({capability,title})=>({kind:'artifact',minimum:1,label:title,capability}));
+ f.supervision={sources:[],methods:structuredClone(dispatch.skills),work:[],records:{},changes:[]};
+}
+
+test('0.56.3 选品旧任务用已有报表交给后续分析，不重开任何页面，也不把天猫标为已完成',async()=>{
+ const task=setup();
+ await task.pump();
+ legacySelection(task);
+ task.restart();
+ const runId=task.n.runId,opened=[...task.opened],calls=[...task.calls];
+ await assert.rejects(task.action('finishResearch',{runId:'stale'}),/已变化/);
+ await task.action('finishResearch');
+ const f=task.g.flow;
+ assert.equal(task.n.reportResumeRunId,runId);
+ assert.equal(task.n.browserHandoff,undefined);
+ assert.equal(task.n.tmallResumeRunId,undefined);
+ for(const nodes of [f.nodes,f.plan.nodes]){
+  assert.deepEqual(nodes.map(s=>s.id),['gather','trend','decision','summary']);
+  assert.deepEqual(nodes.at(-2).dependsOn,['trend']);
+ }
+ assert.deepEqual(f.plan.contract.requirements.at(-2).dependsOn,['analysis.market_trend']);
+ assert.deepEqual(f.plan.contract.decision.deliverables,['analysis.market_trend']);
+ assert.equal(f.plan.dispatch.requiresTmall,false);
+ assert.doesNotMatch(JSON.stringify([f.plan.checks,f.plan.dispatch.skills,f.supervision.methods]),/customer_feedback/);
+ assert.ok(f.plan.dispatch.muyajuProcess.research.sources.every(s=>s.id!=='tmall'));
+ await assert.rejects(task.action('finishResearch'),/已变化/);
+ task.restart();
+ await task.pump();
+ assert.equal(task.n.status,'succeeded',task.n.error);
+ assert.equal(task.g.flow.nodes[1].status,'pending');
+ assert.equal(task.runs[0].reportParentRunId,runId);
+ assert.equal(task.runs[0].result.artifacts[0].browserObservation.sync.resumed,true);
+ assert.match(task.n.reportGaps.join(' '),/达摩盘/);
+ for(const id of ['trend','decision','summary']){
+  await task.pump();
+  const node=task.g.flow.nodes.find(s=>s.id===id);
+  assert.equal(node.status,'succeeded',id+' '+node.error);
+ }
+ assert.equal(task.g.stage,'review');
+ assert.equal(task.g.flow.supervision.verdict.state,'partial');
+ assert.match(task.g.artifacts.find(a=>a.taskId==='summary').body,/单次报表不能证明增长趋势/);
+ assert.deepEqual(task.opened,opened);
+ assert.deepEqual(task.calls,calls);
+});
+
+test('仅用已有报表要求可核对的同任务断点，不接受已撤权、全量或被改写的记录',async()=>{
+ const task=setup();
+ await task.pump();
+ const before=task.snapshot();
+ task.n.reportResearch.mode='daily';
+ await assert.rejects(task.action('finishResearch'),/逐日/);
+ task.restart(before);
+ task.runs[0].reportCheckpoints[sycm].digest='invalid';
+ await assert.rejects(task.action('finishResearch'),/相关报表行/);
+ task.restart(before);
+ task.revokeSycm();
+ await assert.rejects(task.action('finishResearch'),/相关报表行/);
+ assert.equal(task.n.status,'needs_input');
+ assert.deepEqual(task.opened,['sycm','dmp']);
+});
+
+test('取证进行中转入分析，迟到的页面决定不覆盖断点，不发起新的访问',async()=>{
+ const waiting=Promise.withResolvers(),release=Promise.withResolvers();
+ const task=setup({searchRanking:true,beforeDecision:page=>{waiting.resolve(page);return release.promise;}});
+ const running=task.pump();
+ try{
+  await Promise.race([waiting.promise,running]);
+  assert.equal(task.n.status,'running');
+  await task.action('finishResearch');
+ }finally{release.resolve();await running;}
+ assert.equal(task.runs[0].status,'interrupted');
+ assert.equal(task.n.status,'pending');
+ await task.pump();
+ assert.equal(task.n.status,'succeeded',task.n.error);
+ const o=task.runs[0].result.artifacts[0].browserObservation;
+ assert.equal(o.sync.complete,false);
+ assert.equal(o.sync.clueOnly,true);
+ assert.deepEqual(task.opened,['sycm']);
+ assert.equal(task.calls.length,1);
+});
+
+test('旧计划只有线上评价专项，转为核对已有报表时仍能交付有引用的阶段结论',async()=>{
+ const task=setup();
+ await task.pump();
+ legacySelection(task);
+ const f=task.g.flow;
+ for(const nodes of [f.nodes,f.plan.nodes,f.plan.contract.requirements]){
+  nodes.splice(1,1);
+  nodes.find(s=>s.id==='decision').dependsOn.shift();
+ }
+ f.plan.contract.decision.deliverables.shift();
+ f.plan.checks.splice(1,1);
+ f.plan.dispatch.skills.shift();
+ await task.action('finishResearch');
+ for(let i=0;i<4;i++)await task.pump();
+ assert.equal(task.g.stage,'review',task.g.flow.nodes.map(s=>s.error).join(' '));
+ assert.equal(task.g.flow.supervision.verdict.state,'partial');
+ assert.deepEqual(task.opened,['sycm','dmp']);
+ assert.ok(task.g.artifacts.some(a=>a.opportunity&&a.evidenceItems.length));
+ assert.ok(task.g.artifacts.some(a=>a.skillId==='analysis.market_trend'&&a.citations.length));
+});
+
+test('旧任务直接重试时也不回到天猫，已完成的分站保持复用',async()=>{
+ const task=setup();
+ await task.pump();
+ legacySelection(task);
+ task.restart();
+ task.authorize();
+ await task.action('retry');
+ await task.pump();
+ assert.equal(task.n.status,'succeeded',task.n.error);
+ assert.equal(task.g.flow.plan.dispatch.requiresTmall,false);
+ assert.deepEqual(task.opened,['sycm','dmp','dmp']);
+ assert.equal(task.g.flow.nodes.some(n=>n.id==='feedback'),false);
+});
diff --git a/test/selection-dispatch.test.js b/test/selection-dispatch.test.js
index 59ba435..a670bf1 100644
--- a/test/selection-dispatch.test.js
+++ b/test/selection-dispatch.test.js
@@ -423,7 +423,7 @@ test('a pre-task connection probe checks the intended item without retaining its
  assert.equal(requests.filter(r=>r.name==='workbench_browser_snapshot').length,1);
 });
 
-test('workbench to browser worker and back: search, read a real DOM review, cite it in a handoff, close the tabs',async t=>{
+test('standalone review tool searches, reads and cites a DOM review, and closes the tabs',async t=>{
  if(!process.env.BROWSER_TEST_PLAYWRIGHT)return t.skip('Set BROWSER_TEST_PLAYWRIGHT to test the Chromium integration');
  const {chromium}=await import(process.env.BROWSER_TEST_PLAYWRIGHT);
  const {readFile}=await import('node:fs/promises');
@@ -443,10 +443,10 @@ test('workbench to browser worker and back: search, read a real DOM review, cite
  });
  const {p,calls,requests,connect}=await setup(t,{worker,search:true});
  await connect();
- const g=await run(p,{...input,text:'去天猫查花洒的买家评价，判断自有花洒是否值得升级'},null);
+ const g=await run(p,{...input,text:'去天猫查花洒的买家评价，只做消费者洞察'},null);
  assert.equal(g.stage,'review',diagnostic(g));
- assert.equal(g.assignedEmployeeId,selectionOwnerId);
- const card=g.artifacts.find(a=>a.opportunity);
+ assert(g.flow.plan.dispatch.requiresTmall);
+ const card=g.artifacts.find(a=>a.skillId==='analysis.customer_feedback');
  assert(card);assert.match(card.body,/装好后两天就漏水了/);
  assert.match(card.body,/https:\/\/detail.tmall.com\/item.htm\?id=131/);
  assert(!JSON.stringify([g,calls,requests]).includes('昵称不可外发'));
diff --git a/test/selection-plan-validation.test.js b/test/selection-plan-validation.test.js
index 69133cd..468651c 100644
--- a/test/selection-plan-validation.test.js
+++ b/test/selection-plan-validation.test.js
@@ -3,7 +3,7 @@ import assert from 'node:assert/strict';
 import {selectionOwnerId} from '../public/employee-categories.js';
 import {flowDefaults} from '../src/taskflows/catalog.js';
 import {proposeFlow,validateFlow} from '../src/taskflows/planner.js';
-import {proposeSelection} from '../src/taskflows/selection-dispatch.js';
+import {proposeSelection,requestsOnlineFeedback} from '../src/taskflows/selection-dispatch.js';
 import {describeResearch} from '../src/workforce/research-plan.js';
 import {reportRoles} from '../src/workforce/report-routing.js';
 
@@ -13,6 +13,45 @@ const sites=reportRoles.map(({site,name,question})=>({id:'agent-browser-'+site,n
  endpoint:'https://'+site+'.example.invalid/',revision:1,scope:'website.read',executorId:'test-only',
  executorRevision:1,supervised:true,ready:true}));
 
+test('选品员工和总控都不能把旧方案里的天猫评价加回调研，已有报表照常交付',async()=>{
+ const scope={id:'sample',employeeBindings:[selectionOwnerId],bindingRevision:1};
+ const tmall={...sites[0],id:'chrome-tmall',name:'天猫商品页',endpoint:'https://detail.tmall.com/'};
+ const skills=['analysis.market_trend','analysis.customer_feedback'].map(id=>({id,question:'判断需求是否持续'}));
+ const research={decision:'核实市场需求',hypothesis:'需求持续',counterexample:'促销导致短期增长',
+  finishWhen:'按已核实的交易样本判断',outcome:'recommend',sources:[sites[0].id,'tmall'].map(id=>({
+   id,question:'需求是否持续',why:'支持选品判断',signals:['销量'],enoughWhen:'有原始记录'}))};
+ for(const text of ['分析一下，近期有哪些产品方向值得打样啊','看看天猫商品评价，帮助决定投什么款','结合买家评价选品，但不要打开天猫']){
+  const goal={text,messages:[],flow:{model,policy:{...flowDefaults(),autoPublish:false}}};
+  const phases=[];
+  const plan=await proposeSelection(goal,{scope,data:{},sites:[...sites,tmall],modelCall:async(_,messages)=>{
+   const input=JSON.parse(messages[1].content);
+   phases.push(input);
+   if(input.phase==='selection_dispatch')return reply({domain:'selection',fit:'high',reason:'选择市场证据',skills,research,
+    assignment:{mode:'lead',employeeId:selectionOwnerId,goal:research.decision,completionCriteria:research.finishWhen}});
+   return reply({skills,research,reason:'按实际需求判断'});
+  }});
+  validateFlow(plan,goal.flow.policy);
+  assert.equal(plan.dispatch.employeeId,selectionOwnerId);
+  assert.equal(plan.dispatch.requiresTmall,false);
+  assert.equal(plan.dispatch.consumer,false);
+  assert.deepEqual(plan.dispatch.muyajuProcess.research.sources.map(s=>s.id),[sites[0].id]);
+  assert(!plan.nodes.some(n=>n.capability==='analysis.customer_feedback'));
+  assert(!plan.supervision.methods.some(m=>m.id==='analysis.customer_feedback'));
+  assert(plan.nodes.some(n=>n.capability==='analysis.opportunity'));
+  const employee=phases.find(p=>p.phase==='employee_proposal');
+  assert.match(employee.workflow,/暂不打开天猫页面/);
+  assert(!employee.availableResearch.sources.some(s=>s.id==='tmall'));
+  assert(!employee.options.some(s=>s.id==='analysis.customer_feedback'));
+ }
+});
+
+test('单独要求读评论与排除天猫或引用示例分开处理',()=>{
+ assert(requestsOnlineFeedback('去天猫查花洒的买家评价，只做消费者洞察'));
+ for(const text of ['帮我做天猫选品','查看天猫评价，但别再打开天猫','跳过天猫评价','例如「去天猫查评价」']){
+  assert.equal(requestsOnlineFeedback(text),false,text);
+ }
+});
+
 async function selectionPlan(sites,research){
  const scope={id:'sample',employeeBindings:[selectionOwnerId],bindingRevision:1};
  const goal={text:'99–199 元手持花洒，近期哪些产品方向值得打样。',messages:[],flow:{model,policy:{...flowDefaults(),autoPublish:false}}};
END_MUYAJU_0564_PATCH_9d3f
  [[ $(sha256sum < "$patchfile") == 'dec2e6d7453b615f4afcdc9e5fa1ee2142c34f79e503ab4bad65522316d60418  -' ]] || stop '补丁内容不完整，请重新下载原文件。'
  printf '%s\n' '正在校验补丁和本地文件。'
  git apply --check "$patchfile" || stop '补丁与当前文件有冲突。请保留已有改动，未强制覆盖。'
else
  printf '%s\n' '当前已是 0.56.4，跳过补丁。'
fi
if [[ ${1:-} == --check ]]; then
  printf '%s\n' '检查通过，未修改项目，未启动服务。'
  exit 0
fi
printf '%s\n' '正在备份并校验现有报表库。'
node scripts/backup-reports.mjs || stop '报表库备份未通过，未继续安装或启动。'
if [[ $version == 0.56.3 ]]; then
  git apply "$patchfile" || stop '应用补丁失败，请检查文件变更。'
  rm -f -- "$patchfile"
  trap - EXIT
fi
node --input-type=module -e "
 import {supervisorVersion} from './public/deliberation.js';
 import {readFileSync} from 'node:fs';
 const text=f=>readFileSync(f,'utf8');
 if(supervisorVersion!=='0.56.4'||JSON.parse(text('package.json')).version!==supervisorVersion||
    !text('public/flows.js').includes('用已有数据出报告')||!text('src/taskflows/manager.js').includes('finishResearch'))process.exit(1)
" || stop '工作台版本与功能不一致，未启动。'
printf '%s\n' '工作台 0.56.4 校验通过，正在启动。启动后请强制刷新原任务，点「用已有数据出报告」。'
exec npm run start:muyaju
