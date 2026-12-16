# 工作台 0.56.1 · 长方案规划与天猫原页续办

在绑定了选品负责人的慕雅居空间，直接说明经营目标。总控先判断希望解决的问题，再结合职责、资料和权限选择主办、咨询或自办。负责人可以自主提出取证方案，提交带原文依据的建议。独立复核核对原始记录，有分歧就说明原因和缺口。

天猫本机续办请同时更新工作台与插件 1.13.9。沿用原有报表库。此分支只用于下载，无需合并分支或下载整个仓库。

| 下载 | 用途 |
| --- | --- |
| [Chrome 插件 1.13.9](https://github.com/2760932471-ai/-/raw/refs/heads/downloads/workbench-upgrade-0.56.1/chrome-connector-1.13.9.zip) | 在日常 Chrome 里继续 1688 查价、天猫验证和报表取数 |
| [工作台升级包 0.56.1](https://github.com/2760932471-ai/-/raw/refs/heads/downloads/workbench-upgrade-0.56.1/muyaju-upgrade-0.56.1.zip) | 已有项目请运行下方命令，命令会自动下载 |
| [完整工作台 0.56.1](https://github.com/2760932471-ai/-/raw/refs/heads/downloads/workbench-upgrade-0.56.1/ai-platform-0.56.1.zip) | 新环境安装 |
| [慕雅居离线演示](https://github.com/2760932471-ai/-/raw/refs/heads/downloads/workbench-upgrade-0.56.1/muyaju-demo-0.56.1.zip) | 内含模拟数据，无需登录 |

## 已有 Codespace 的升级步骤

1. 保存未提交的改动，等正在写入的操作结束，在原终端按 Ctrl+C 停服。保留原项目目录、环境设置和数据目录。
2. 在项目根目录执行下面的命令。支持从 0.52.0、0.52.1、0.53.0 至 0.53.9、0.54.0、0.55.0、0.55.1、0.55.2、0.56.0 升级。已安装 0.56.1 时会跳过打补丁。检测到冲突时停止，请保留现场。
3. 检查终端显示的版本，保持端口私有，刷新工作台，回到原工作空间和原任务。

```bash
v=$(node -p "require('./package.json').version") &&
if [ "$v" != 0.56.1 ]; then
  git fetch origin downloads/workbench-upgrade-0.56.1 &&
  dir=$(mktemp -d) &&
  git show FETCH_HEAD:muyaju-upgrade-0.56.1.zip > "$dir/update.zip" &&
  unzip -p "$dir/update.zip" "from-$v.patch" > "$dir/update.patch" &&
  git apply --check "$dir/update.patch" &&
  git apply "$dir/update.patch"
fi && node scripts/backup-reports.mjs && npm run demo:muyaju && npm run start:muyaju
```

## 原任务怎么继续

- 规划阶段报错，打开「执行步骤」点「重试规划」。本版单独保存完整取证要求并缩短步骤摘要。保存了新设置时，重新规划后使用新设置。
- 天猫暂停，先在天猫原页完成网站要求的验证，保留工作台和天猫标签页，回到本任务。5 分钟内会检查原商品或原搜索结果，未就绪时点「检查原天猫标签页」可查看原页。旧任务在更新后可点「用本机 Chrome 继续」。
- 常规任务的每轮上限控制执行用量。启动步骤、部分决策会计入，模型请求另行记录。在「执行步骤」展开「规划依据与执行设置」可看本轮生效值。提高它无法解除天猫验证或修复无效计划。

## 演示分工

1. 切换到已绑定岗位的工作空间，确认分析模型已连接并通过测试。使用普通新建任务，或在原来没有获得可用来源的任务中重新评估分工。已生成的历史方案不会自动改写。
2. 直接描述经营目标，例如「99–199 元手持花洒，样品间只剩一个位置，该留给谁？」。无需指定调查顺序。要演示本地核查，可以添加离线演示包里的模拟原表并要求只用附件。
3. 在「讨论」中查看交付目标、验收条件和岗位分工。主办意见需要落到本轮原文。独立复核会标出证据不足或反对的理由，最终由总控交付。
4. 需要实时报表时只授权允许查阅的站点。工作台和正在使用的标签页请保持打开。旧版插件需要升级时，将插件包解压覆盖原插件目录，进入 chrome://extensions 重新加载并刷新工作台。

浏览器回归使用本地模拟商家页面和受控模型响应。实际分工、判断和网站访问取决于所接模型、当前业务证据与授权。请勿上传账号凭据、商家数据、数据库或备份到 GitHub。

## 下载文件 SHA-256

```text
82b717572b1492d640a73516a2922dfa54143c062648e87dd6856c3f82204286  chrome-connector-1.13.9.zip
107640fdd7a71667aa8ed71ed062515f1f22abcb86d6e63dc7623c84b32a422a  muyaju-upgrade-0.56.1.zip
d88a7a0748f92d47f60bcd6d9f3301c23add1bfb3d9e83230a6bab1322d29968  ai-platform-0.56.1.zip
4fe3db7b0fb0aa206d815a4b6afdc53f85db3a408b73c4e435223e1a77dffe4b  muyaju-demo-0.56.1.zip
```
