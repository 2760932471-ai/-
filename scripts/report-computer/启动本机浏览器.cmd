@echo off
chcp 65001 >nul
setlocal
cd /d "%~dp0"
if not exist "scripts\local-browser.mjs" (
  echo 请先把下载包完整解压到一个文件夹。
  pause
  exit /b 1
)
where node >nul 2>&1
if errorlevel 1 (
  echo 请从 https://nodejs.org/ 安装 Node.js 22 或更新版本，随后重新打开此文件。
  pause
  exit /b 1
)
node scripts/local-browser.mjs %*
if errorlevel 1 pause
