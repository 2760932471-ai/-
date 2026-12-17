#!/usr/bin/env bash
# Run in the previous, stopped V0.57.7 application directory. Fetch main
# in the repository first. Read just the chosen commit, never check it out.
set -euo pipefail
umask 077
repo="${MUYAJU_REPOSITORY:-/workspaces/-}"
source_dir="$(cd "${1:-$PWD}" && pwd -P)"
release="$(git -C "$repo" rev-parse --verify 'FETCH_HEAD^{commit}')"
node -e '
 const p=require("node:path").join(process.argv[1],"package.json");
 const app=require("node:fs").existsSync(p)&&require(p);
 if(app.name!=="muyaju-digital-employee"||app.version!=="0.57.7"){
  console.error("请在上次实际启动 V0.57.7 的目录执行。没有覆盖程序或创建新工作空间。");
  process.exit(1);
 }' "$source_dir"
dest=$(mktemp -d "$(dirname "$repo")/muyaju-0578.XXXXXXXX")
printf '新版独立目录为 %s\n' "$dest"
for file in ai-platform-0.57.8.zip chrome-connector-1.14.5.zip SHA256SUMS-0.57.8.txt; do
  git -C "$repo" show "$release:deliverables/$file" > "$dest/$file"
done
cd "$dest"
sha256sum --strict -c SHA256SUMS-0.57.8.txt
unzip -q ai-platform-0.57.8.zip
cd 'AI数字员工协作工作台'
node scripts/copy-muyaju.mjs "$source_dir"
printf '请在当前 Chrome 更新插件到 1.14.5，然后刷新报表页、工作台并确认原慕雅居空间。\n'
printf '下次启动请在独立终端执行以下命令\ncd %q && PORT=3107 DATA_DIR="$PWD/.data" node src/server.js\n' "$PWD"
export PORT=3107 DATA_DIR="$PWD/.data"
exec node src/server.js
