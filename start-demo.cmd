@echo off
setlocal
cd /d "%~dp0"
echo AI Task Management - DeepSeek Harness local demo
if not exist "node_modules\yaml\package.json" (
  call npm.cmd ci --ignore-scripts --no-audit --no-fund
  if errorlevel 1 goto failure
)
call npm.cmd run setup:deepseek
if errorlevel 1 goto failure
if exist "%LOCALAPPDATA%\Programs\DeepSeek Harness\DeepSeek Harness.exe" start "" "%LOCALAPPDATA%\Programs\DeepSeek Harness\DeepSeek Harness.exe"
echo.
echo Select the Task harness preset in DeepSeek.
echo Keep this window open for the operator review page:
echo http://127.0.0.1:4317/
echo.
call npm.cmd run demo:review
if errorlevel 1 goto failure
exit /b 0
:failure
echo.
echo Setup or review could not start. Read the error above.
echo If port 4317 is already in use, keep the existing review window open.
pause
exit /b 1
