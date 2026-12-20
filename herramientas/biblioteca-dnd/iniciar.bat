@echo off
rem ==========================================================================
rem  Biblioteca D&D 5e - abre el menu (doble clic) o ejecuta una orden:
rem    iniciar.bat procesar | traducir | exportar | todo | estado | indexar
rem    iniciar.bat --help    (todas las ordenes y opciones)
rem ==========================================================================
setlocal
cd /d "%~dp0"
chcp 65001 >nul
set "PYTHONUTF8=1"
set "PYTHONIOENCODING=utf-8"
title Biblioteca D^&D 5e

if exist ".venv\Scripts\python.exe" goto :ejecutar
echo Falta instalar la herramienta: abre primero instalar.bat
echo.
pause
exit /b 1

:ejecutar
".venv\Scripts\python.exe" -m biblioteca_dnd %*
set "CODIGO=%ERRORLEVEL%"
if "%CODIGO%"=="0" exit /b 0
echo.
echo Termino con errores (codigo %CODIGO%). Mira los mensajes de arriba y la carpeta "registros".
echo.
pause
exit /b %CODIGO%
