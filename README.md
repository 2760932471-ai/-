# 工作台 0.55.2 · 选品协商与 1688 原页验证

输入「99–199 元手持花洒，近期哪些产品方向值得打样。」总控先查看本工作空间的技能、已有证据和可用来源。已绑定选品负责人、模型可用时先征询岗位建议。可查看选了哪些方法、查哪些报表和所缺证据。不会为回答打样方向而默认安排采购查价。

本分支仅用于下载。请用下面的文件链接，无需合并分支或下载整个仓库。

| 下载 | 用途 |
| --- | --- |
| [Chrome 插件 1.13.8](https://github.com/2760932471-ai/-/raw/refs/heads/downloads/workbench-upgrade-0.55.2/chrome-connector-1.13.8.zip) | 在日常 Chrome 里继续 1688 查价、天猫验证和报表取数 |
| [工作台升级包 0.55.2](https://github.com/2760932471-ai/-/raw/refs/heads/downloads/workbench-upgrade-0.55.2/muyaju-upgrade-0.55.2.zip) | 已有项目请运行下方命令，命令会自动下载 |
| [完整工作台 0.55.2](https://github.com/2760932471-ai/-/raw/refs/heads/downloads/workbench-upgrade-0.55.2/ai-platform-0.55.2.zip) | 新环境安装 |
| [慕雅居离线演示](https://github.com/2760932471-ai/-/raw/refs/heads/downloads/workbench-upgrade-0.55.2/muyaju-demo-0.55.2.zip) | 内含模拟数据，无需登录 |

## 已有 Codespace 的升级步骤

1. 保存未提交的改动，等正在写入的操作结束，在原终端按 Ctrl+C 停服。保留原项目目录、环境设置和数据目录。
2. 在项目根目录执行下面的命令。支持从 0.52.0、0.52.1、0.53.0 至 0.53.9、0.54.0、0.55.0、0.55.1 升级。已安装 0.55.2 时会跳过打补丁。检测到冲突时停止，请保留现场。
3. 检查终端显示的版本，保持端口私有，刷新工作台，回到原工作空间和原任务。

```bash
v=$(node -p "require('./package.json').version") &&
if [ "$v" != 0.55.2 ]; then
  git fetch origin downloads/workbench-upgrade-0.55.2 &&
  dir=$(mktemp -d) &&
  git show FETCH_HEAD:muyaju-upgrade-0.55.2.zip > "$dir/update.zip" &&
  unzip -p "$dir/update.zip" "from-$v.patch" > "$dir/update.patch" &&
  git apply --check "$dir/update.patch" &&
  git apply "$dir/update.patch"
fi && node scripts/backup-reports.mjs && npm run demo:muyaju && npm run start:muyaju
```

## 继续原任务

- **原选品任务**　如果提示没有适用网站或没有采购品类，回到「慕雅居」原任务点「重新评估分工与来源」或回复「继续」。已完成的历史成果保留，无需初始化报表库。执行中的任务不会自动换方案。请查看「讨论」中的可选技能、可选来源、负责人提议和已采用的方案。
- **Chrome**　把上方插件包解压覆盖原插件目录，进入 `chrome://extensions` 重新加载原插件并刷新工作台。首次安装请启用开发者模式，选择「加载已解压的扩展程序」并选含 `manifest.json` 的目录。无需安装本机助手。
- **1688**　明确委托查价的任务如果卡在验证或未授权的跳转，可以点「接管浏览器 → 用本机 Chrome 继续」，确认工作空间，在 1688 原页自行完成验证。保留工作台和该搜索标签页，回到任务查看报价进度。点「查看原搜索页」可回到原标签页。
- **以后优先用本机**　在「AI 基础能力配置 → 连接器 → 1688」点「用本机 Chrome」。天猫、1688 和三站报表分开授权。切换只适用于该浏览器和工作空间的后续任务。服务器和本机登录状态各自保留。
- **服务器接管**　在已有网页上验证即可，完成后点「保存并继续任务」。服务器没有可用画面时，重新打开网站或改用本机。普通网站链接只供查看，不会把本机登录状态交给服务器。

网站决定验证结果和内容是否可见。不要将账号凭据、报表、数据库或备份上传到 GitHub。离线演示包使用模拟数据。

## 下载文件 SHA-256

```text
7c1757cb38bdb7ef0f39edc24c5119dc64c5a5cdfc96db32cc7e83a3be063e5f  chrome-connector-1.13.8.zip
71892883ffa0a13401b339f9987e2799441d4752ffad3258859816f72141da1a  muyaju-upgrade-0.55.2.zip
466d32eaf8e242e8aa06727b5863f85619c88a21f6bea307c422278c72f9d03e  ai-platform-0.55.2.zip
19782357672a8e2bbb90050201ee80f3de8fb2ab86aaeeff7a6edb245e47afc9  muyaju-demo-0.55.2.zip
```
