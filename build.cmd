@echo off
rem Сборка статики для Cloudflare Pages.
rem Публикуются только файлы игр: index.html, pacman.html, memory.html, стили и скрипты.
setlocal
set "OUT=%~dp0dist"
if exist "%OUT%" rmdir /s /q "%OUT%"
mkdir "%OUT%"
copy /y "%~dp0index.html" "%OUT%\" >nul
copy /y "%~dp0pacman.html" "%OUT%\" >nul
copy /y "%~dp0memory.html" "%OUT%\" >nul
copy /y "%~dp0styles.css" "%OUT%\" >nul
copy /y "%~dp0hub.css" "%OUT%\" >nul
copy /y "%~dp0memory.css" "%OUT%\" >nul
copy /y "%~dp0game.js" "%OUT%\" >nul
copy /y "%~dp0memory.js" "%OUT%\" >nul
endlocal
