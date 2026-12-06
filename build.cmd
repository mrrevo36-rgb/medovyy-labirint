@echo off
rem Сборка статики для Cloudflare Pages.
rem Публикуются только файлы игры: index.html, styles.css, game.js.
setlocal
set "OUT=%~dp0dist"
if exist "%OUT%" rmdir /s /q "%OUT%"
mkdir "%OUT%"
copy /y "%~dp0index.html" "%OUT%\" >nul
copy /y "%~dp0styles.css" "%OUT%\" >nul
copy /y "%~dp0game.js" "%OUT%\" >nul
endlocal
