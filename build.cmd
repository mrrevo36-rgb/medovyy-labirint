@echo off
rem Сборка статики для Cloudflare Pages.
rem Публикуются только файлы игр: хаб, игры, страница метрик, стили и скрипты.
setlocal
set "OUT=%~dp0dist"
if exist "%OUT%" rmdir /s /q "%OUT%"
mkdir "%OUT%"
copy /y "%~dp0index.html" "%OUT%\" >nul
copy /y "%~dp0pacman.html" "%OUT%\" >nul
copy /y "%~dp0memory.html" "%OUT%\" >nul
copy /y "%~dp0catcher.html" "%OUT%\" >nul
copy /y "%~dp0metrics.html" "%OUT%\" >nul
copy /y "%~dp0news.html" "%OUT%\" >nul
copy /y "%~dp0styles.css" "%OUT%\" >nul
copy /y "%~dp0hub.css" "%OUT%\" >nul
copy /y "%~dp0memory.css" "%OUT%\" >nul
copy /y "%~dp0catcher.css" "%OUT%\" >nul
copy /y "%~dp0metrics.css" "%OUT%\" >nul
copy /y "%~dp0game.js" "%OUT%\" >nul
copy /y "%~dp0memory.js" "%OUT%\" >nul
copy /y "%~dp0catcher.js" "%OUT%\" >nul
copy /y "%~dp0metrics.js" "%OUT%\" >nul
copy /y "%~dp0news.js" "%OUT%\" >nul
copy /y "%~dp0news.css" "%OUT%\" >nul
copy /y "%~dp0manifest.webmanifest" "%OUT%\" >nul
copy /y "%~dp0sw.js" "%OUT%\" >nul
mkdir "%OUT%\icons" 2>nul
copy /y "%~dp0icons\icon-192.png" "%OUT%\icons\" >nul
copy /y "%~dp0icons\icon-512.png" "%OUT%\icons\" >nul
endlocal
