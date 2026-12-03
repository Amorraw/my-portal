@echo off
rem Opens a terminal for My Portal with the repo's own Node 24 (.tools\node) first on PATH.
rem Your system Node (used by Course Library) is left unchanged.
set "PORTAL=%~dp0..\.."
if not exist "%PORTAL%\.tools\node\node.exe" (
  echo Portable Node not found in .tools\node. See README.md, "Getting started".
  exit /b 1
)
set "PATH=%PORTAL%\.tools\node;%PATH%"
cd /d "%PORTAL%"
echo My Portal shell - Node:
node -v
cmd /k
