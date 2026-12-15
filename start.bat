@echo off
cd /d "%~dp0"
title Destruction Prototype - local server
set "NODE=node"
where node >nul 2>nul
if not errorlevel 1 goto run
set "NODE=%USERPROFILE%\.local\node\node.exe"
if exist "%NODE%" goto run
set "NODE=%ProgramFiles%\nodejs\node.exe"
if exist "%NODE%" goto run
echo Node.js was not found. Please install Node.js from https://nodejs.org and run this again.
pause
exit /b 1
:run
echo Starting prototype... keep this window open while playing. Close it to stop.
"%NODE%" server.mjs --open
pause
