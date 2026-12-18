#!/usr/bin/env bash
# Run after fetching main. Use the stopped application directory, a path
# argument or a unique previous installation next to the Codespaces repo.
set -euo pipefail
umask 077
source_args=()
from_args=()
authorize=0
keep_hosts=0
for arg in "$@"; do
  case "$arg" in
    --from=0.57.14|--from=0.57.13|--from=0.57.12|--from=0.57.11|--from=0.57.10|--from=0.57.9|--from=0.57.8|--from=0.57.7) from_args+=("$arg") ;;
    --authorize-model) authorize=1 ;;
    --keep-model-hosts) keep_hosts=1 ;;
    -*) echo '升级参数无效。支持 --from=0.57.14、--from=0.57.13、--from=0.57.12、--from=0.57.11、--from=0.57.10、--from=0.57.9、--from=0.57.8、--from=0.57.7、--keep-model-hosts 和 --authorize-model。' >&2; exit 1 ;;
    *) source_args+=("$arg") ;;
  esac
done
if (( ${#source_args[@]} > 1 || ${#from_args[@]} > 1 )); then
  echo '最多指定一个原工作台目录。路径含空格时请用双引号括起来。' >&2
  exit 1
fi
repo="$(cd -- "${MUYAJU_REPOSITORY:-/workspaces/-}" && pwd -P)"
starting_dir=$(pwd -P)
release="$(git -C "$repo" rev-parse --verify 'FETCH_HEAD^{commit}')"
dest=$(mktemp -d "$(dirname "$repo")/muyaju-05715.XXXXXXXX")
printf '正在独立目录校验 V0.57.15 安装包 %s\n' "$dest"
for file in ai-platform-0.57.15.zip chrome-connector-1.14.12.zip SHA256SUMS-0.57.15.txt; do
  git -C "$repo" show "$release:deliverables/$file" > "$dest/$file"
done
cd "$dest"
sha256sum --strict -c SHA256SUMS-0.57.15.txt
unzip -q ai-platform-0.57.15.zip
cd 'AI数字员工协作工作台'
node scripts/copy-muyaju.mjs --discover "$repo" "$starting_dir" "${from_args[@]}" "${source_args[@]}"
printf '请使用 Chrome 插件 1.14.12，已安装该版本无需重装。刷新工作台并确认原慕雅居空间。\n'
restart_env=''
if (( keep_hosts )); then
  # Keep a stalled resolver from preventing startup. The helper verifies all
  # new hosts before making a single atomic change to the copied .env.
  if ! timeout 15s node scripts/authorize-model-host.mjs --keep-model-hosts; then
    echo '未能确认新增域名，先按新副本的 .env 启动。请核对 AGENT_ALLOWED_HOSTS 后重新测试模型连接。' >&2
  fi
  # Both the initial launch and a restart must use the merged file, never
  # an incomplete or malformed override inherited from the terminal.
  unset AGENT_ALLOWED_HOSTS
  restart_env='env -u AGENT_ALLOWED_HOSTS '
  echo '重启命令会让工作台读取新版 .env 的 AGENT_ALLOWED_HOSTS，避免终端变量覆盖。'
fi
printf '下次启动请在独立终端执行以下命令\ncd %q && %sPORT=3107 DATA_DIR="$PWD/.data" node src/server.js\n' "$PWD" "$restart_env"
export PORT=3107 DATA_DIR="$PWD/.data"
if (( authorize )); then
  extra=$(node scripts/authorize-model-host.mjs --for-launch)
  if [[ -n "$extra" ]]; then
    if [[ ! "$extra" =~ ^[a-z0-9.-]+$ ]]; then
      echo '模型域名返回值无效，未启动服务。' >&2
      exit 1
    fi
    export AGENT_ALLOWED_HOSTS="${AGENT_ALLOWED_HOSTS:+$AGENT_ALLOWED_HOSTS,}$extra"
  fi
fi
exec node src/server.js
