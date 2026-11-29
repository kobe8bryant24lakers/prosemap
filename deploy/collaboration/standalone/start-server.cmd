@echo off
setlocal DisableDelayedExpansion
"%~dp0runtime\node.exe" "%~dp0app\server.mjs" %*
exit /b %ERRORLEVEL%
