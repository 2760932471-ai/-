# 工作台 0.55.1 · 天猫原页验证与评价读取

天猫可能在任意页面要求验证，包括已经登录的商品页。新版本会保留任务页面，允许你手动拖动滑块。使用本机 Chrome 时，工作台会在确认原来的商品或搜索结果恢复可读后接着执行。

本分支仅用于下载。请用下面的文件链接，无需合并分支或下载整个仓库。

| 下载 | 用途 |
| --- | --- |
| [Chrome 插件 1.13.7](https://github.com/2760932471-ai/-/raw/refs/heads/downloads/workbench-upgrade-0.55.1/chrome-connector-1.13.7.zip) | 在日常 Chrome 中处理天猫验证和读取买家评价 |
| [工作台升级包 0.55.1](https://github.com/2760932471-ai/-/raw/refs/heads/downloads/workbench-upgrade-0.55.1/muyaju-upgrade-0.55.1.zip) | 已有项目请运行下方命令，命令会自动下载 |
| [完整工作台 0.55.1](https://github.com/2760932471-ai/-/raw/refs/heads/downloads/workbench-upgrade-0.55.1/ai-platform-0.55.1.zip) | 新环境安装 |
| [慕雅居离线演示](https://github.com/2760932471-ai/-/raw/refs/heads/downloads/workbench-upgrade-0.55.1/muyaju-demo-0.55.1.zip) | 内含模拟数据，无需登录 |

## 已有 Codespace 的升级步骤

1. 保存未提交的改动，等正在写入的操作结束，在原终端按 Ctrl+C 停服。保留原项目目录、环境设置和数据目录。
2. 在项目根目录执行下面的命令。支持从 0.52.0、0.52.1、0.53.0 至 0.53.9、0.54.0、0.55.0 升级。已安装 0.55.1 时会跳过打补丁。检测到冲突时停止，请保留现场。
3. 检查终端显示的版本，保持端口私有，刷新工作台，回到原工作空间和原任务。

```bash
v=$(node -p "require('./package.json').version") &&
if [ "$v" != 0.55.1 ]; then
  git fetch origin downloads/workbench-upgrade-0.55.1 &&
  dir=$(mktemp -d) &&
  git show FETCH_HEAD:muyaju-upgrade-0.55.1.zip > "$dir/update.zip" &&
  unzip -p "$dir/update.zip" "from-$v.patch" > "$dir/update.patch" &&
  git apply --check "$dir/update.patch" &&
  git apply "$dir/update.patch"
fi && node scripts/backup-reports.mjs && npm run demo:muyaju && npm run start:muyaju
```

## 继续原任务

- **本机 Chrome**　将插件包解压覆盖原插件目录，在 `chrome://extensions` 重新加载原插件并刷新工作台。首次安装时启用开发者模式，选择「加载已解压的扩展程序」并选中含 `manifest.json` 的目录。
- 在任务中点「接管浏览器 → 用本机 Chrome 继续」。首次使用请确认天猫授权，三站报表授权仍单独保留。也可在「AI 基础能力配置 → 连接器 → 天猫」提前启用。无需本机助手。
- 保持工作台与天猫标签页打开，在天猫标签页自行完成验证。5 分钟内回到原任务，插件核实原页面恢复可读后自动继续。超时可点「用本机 Chrome 继续」。
- **直接在工作台处理**　在接管窗口原页按住滑块拖动。验证通过后点「保存并继续任务」。如果天猫提示错误，可点「重新打开天猫」。不用另找登录入口。

验证结果和评价可见性由天猫决定。请勿把登录凭据、顾客数据、数据库或备份上传到 GitHub。

## 下载文件 SHA-256

```text
4fea0213744e44ce4c0f97463d003499f4a6f6509f6701d93a11f0487d6c5187  chrome-connector-1.13.7.zip
4436e2157728a3e4b8ed29970564544e47aae5b120a1dbee199f9cc1f2c882a0  muyaju-upgrade-0.55.1.zip
f0f3938433729cecd2df5538cd8788ab1134dfd3fedd9e917e8620299ac4cd74  ai-platform-0.55.1.zip
c55bf5adc31a1ebfca671e3cc5d22ac0a4475228a971b7f2670e5d44a92bcbc5  muyaju-demo-0.55.1.zip
```
