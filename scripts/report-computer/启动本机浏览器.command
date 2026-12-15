#!/bin/bash
set -euo pipefail
umask 077
stage='检查解压目录'
finish_launcher() {
  result=$?
  trap - EXIT
  if [[ "$result" -ne 0 ]]; then
    printf '\n%s\n' "启动未完成，停在「$stage」，退出码 $result。"
    printf '%s\n' '请保留上方的错误文字。不要提供连接码、密码或验证码。'
    if [[ -t 0 ]]; then
      printf '%s' '按回车关闭此窗口…'
      read -r _reply || true
    fi
  fi
  exit "$result"
}
trap finish_launcher EXIT
printf '\n%s\n' '正在启动本机报表浏览器助手…'
cd "$(dirname "$0")"
if [[ ! -f scripts/local-browser.mjs && -f ../../scripts/local-browser.mjs ]]; then
  cd ../..
fi
if [[ ! -f scripts/local-browser.mjs ]]; then
  printf '%s\n' '请将下载包完整解压后再启动。'
  exit 1
fi
if [[ "$(uname -s)" == "Darwin" ]]; then
  export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
fi
stage='检查 Node.js 和 npm'
ready_node() {
  command -v node >/dev/null && command -v npm >/dev/null &&
    node -e 'process.exit(Number(process.versions.node.split(".")[0]) >= 22 ? 0 : 1)'
}
if ! ready_node; then
  case "$(uname -s)-$(uname -m)" in
    Darwin-arm64) arch=arm64; digest=3c50870c74752340f1413be9b5005f1b1d71dbbe8e1a890a9425568614a75b5b ;;
    Darwin-x86_64) arch=x64; digest=c31d8e8e0312aa534472f9bbc08745cc00df11ec32038a29a52c34a486478741 ;;
    *) printf '%s\n' '请先安装 Node.js 22 或更新版本及 npm，再运行此文件。'; exit 1 ;;
  esac
  runtime="node-v22.24.0-darwin-$arch"
  stage='准备 Node.js 22'
  if [[ ! -x ".$runtime/bin/node" ]]; then
    printf '%s\n' '首次启动，正在从 nodejs.org 下载 Node.js 22 到助手目录。不会更改系统安装。'
    temp="$(mktemp -d ./.install-XXXXXXXX)"
    archive="$temp/$runtime.tar.gz"
    if ! curl --proto '=https' --proto-redir '=https' -fL --retry 2 --connect-timeout 16 --max-time 240 -o "$archive" "https://nodejs.org/dist/v22.24.0/$runtime.tar.gz"; then
      printf '%s\n' '下载未完成。可以从 https://nodejs.org/ 安装 Node.js 22 或更新版本后再试。'
      exit 1
    fi
    if [[ "$(shasum -a 256 "$archive" | awk '{print $1}')" != "$digest" ]]; then
      printf '%s\n' 'Node.js 文件校验失败，已停止。请检查网络并重新下载。'
      exit 1
    fi
    stage='解压 Node.js 22'
    tar -xzf "$archive" -C "$temp"
    mv "$temp/$runtime" ".$runtime"
    unlink "$archive"
    rmdir "$temp"
  fi
  export PATH="$PWD/.$runtime/bin:$PATH"
fi
if ! ready_node; then
  printf '%s\n' 'Node.js 或 npm 仍无法运行。请从 https://nodejs.org/ 安装 Node.js 22 或更新版本后重试。'
  exit 1
fi
stage='启动助手和浏览器'
printf '%s\n' '启动成功后会显示连接码。回工作台连接本机，再点击网站的「登录」打开浏览器。'
node scripts/local-browser.mjs "$@" &
helper_pid=$!
stop_helper() {
  trap - INT TERM
  kill -TERM "$helper_pid" 2>/dev/null || true
  wait "$helper_pid" 2>/dev/null || true
  exit 0
}
trap stop_helper INT TERM
wait "$helper_pid"
