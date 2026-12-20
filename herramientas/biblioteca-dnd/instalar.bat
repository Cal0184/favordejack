@echo off
rem ==========================================================================
rem  Biblioteca D&D 5e - instalador para Windows 10/11
rem  Busca Python 3.11 o superior (o lo instala con winget), crea el entorno
rem  .venv en esta carpeta e instala lo necesario. No toca nada fuera de ella.
rem  Uso: instalar.bat            (pregunta por PDF y traductor)
rem       instalar.bat /todo      (instala todo sin preguntar)
rem       instalar.bat /minimo    (solo lo basico, sin preguntar)
rem ==========================================================================
setlocal
cd /d "%~dp0"
chcp 65001 >nul
set "PYTHONUTF8=1"
set "PIP_DISABLE_PIP_VERSION_CHECK=1"
title Biblioteca D^&D 5e - instalacion

echo ============================================================
echo   Biblioteca D^&D 5e - instalacion
echo ============================================================
echo.

set "MODO=preguntar"
if /i "%~1"=="/todo" set "MODO=todo"
if /i "%~1"=="/minimo" set "MODO=minimo"

set "PY="
call :buscar_python
if defined PY goto :python_listo

echo No encontre Python 3.11 o superior en este PC.
where winget >nul 2>nul
if errorlevel 1 goto :sin_python
echo.
choice /c SN /m "Instalar Python 3.12 ahora con winget (gratis, de python.org)"
if errorlevel 2 goto :sin_python
winget install -e --id Python.Python.3.12 --scope user --accept-package-agreements --accept-source-agreements
call :buscar_python
if not defined PY goto :sin_python

:python_listo
echo Python encontrado:
%PY% --version
echo.

rem --- Entorno .venv (se rehace si quedo roto o es de un Python antiguo) ---
if not exist ".venv\Scripts\python.exe" goto :crear_venv
".venv\Scripts\python.exe" -c "import sys; sys.exit(0 if sys.version_info >= (3, 11) else 1)" >nul 2>nul
if not errorlevel 1 goto :venv_listo
echo El entorno .venv no funciona; lo vuelvo a crear.
rmdir /s /q ".venv"

:crear_venv
echo Creando el entorno de Python en .venv ...
%PY% -m venv .venv
if not exist ".venv\Scripts\python.exe" goto :error_venv

:venv_listo
set "VPY=.venv\Scripts\python.exe"
echo Actualizando pip ...
"%VPY%" -m pip install --upgrade pip >nul 2>nul
echo Instalando lo basico (requests y BeautifulSoup) ...
"%VPY%" -m pip install -r requirements.txt
if errorlevel 1 goto :error_pip

set "PDF=N"
set "ARGOS=N"
if "%MODO%"=="todo" set "PDF=S"
if "%MODO%"=="todo" set "ARGOS=S"
if "%MODO%"=="preguntar" call :preguntas
if "%PDF%"=="S" call :instalar_pdf
if "%ARGOS%"=="S" call :instalar_argos

echo.
"%VPY%" -m biblioteca_dnd preparar
echo.
"%VPY%" -m biblioteca_dnd estado
echo.
echo ============================================================
echo   Listo. Para usar la herramienta abre iniciar.bat
echo   (la guia paso a paso esta en COMO-USAR.md)
echo.
echo   Traductor predeterminado: Ollama. Si aun no lo tienes:
echo     1. Instalalo desde https://ollama.com
echo     2. En una ventana de comandos: ollama pull translategemma:12b
echo ============================================================
echo.
pause
exit /b 0

rem ==========================================================================
:preguntas
echo.
echo  Lectura de PDF con PyMuPDF: reconoce columnas, tablas y encabezados.
echo  Sin ella solo se pueden leer HTML, Markdown y TXT.
choice /c SN /m "Instalar la lectura de PDF"
if not errorlevel 2 set "PDF=S"
echo.
echo  Traductor Argos (opcional): traduce en tu PC sin tarjeta grafica.
echo  El traductor predeterminado es Ollama con translategemma:12b, que traduce
echo  mejor con una tarjeta grafica como la RTX 3060. Si usaras Ollama, responde N.
choice /c SN /m "Instalar el traductor opcional Argos y su modelo"
if not errorlevel 2 set "ARGOS=S"
exit /b 0

:instalar_pdf
echo.
echo Instalando la lectura de PDF (puede tardar unos minutos) ...
"%VPY%" -m pip install -r requirements-pdf.txt
if not errorlevel 1 exit /b 0
echo No se pudo instalar PyMuPDF; instalo la lectura basica de PDF (pypdf).
"%VPY%" -m pip install "pypdf>=4"
exit /b 0

:instalar_argos
echo.
echo Instalando el traductor Argos (CTranslate2 y SentencePiece) ...
"%VPY%" -m pip install -r requirements-argos.txt
if errorlevel 1 goto :argos_fallo
echo Descargando el modelo ingles-espanol ...
"%VPY%" -m biblioteca_dnd modelos instalar
if errorlevel 1 echo No se pudo descargar el modelo ahora. Mas tarde: menu, opcion 8.
exit /b 0
:argos_fallo
echo No se pudo instalar el traductor Argos. Puedes usar Ollama (lee COMO-USAR.md).
exit /b 0

rem --- Busca Python 3.11+ y deja en PY la orden que lo abre ---------------------
:buscar_python
for %%v in (3.13 3.12 3.14 3.11) do if not defined PY call :probar "py" "-%%v"
if not defined PY call :probar "python" ""
for %%v in (313 312 314 311) do if not defined PY if exist "%LocalAppData%\Programs\Python\Python%%v\python.exe" call :probar "%LocalAppData%\Programs\Python\Python%%v\python.exe" ""
for %%v in (313 312 314 311) do if not defined PY if exist "%ProgramFiles%\Python%%v\python.exe" call :probar "%ProgramFiles%\Python%%v\python.exe" ""
exit /b 0

:probar
rem Sin archivos temporales: asi tambien funciona con tildes en el nombre de usuario.
"%~1" %~2 -c "import sys; sys.exit(0 if sys.version_info >= (3, 11) else 1)" >nul 2>nul
if errorlevel 1 exit /b 0
set "PY="%~1" %~2"
exit /b 0

rem --- Errores -----------------------------------------------------------------
:sin_python
echo.
echo Hace falta Python 3.11 o superior (gratis):
echo   1. Descargalo de https://www.python.org/downloads/windows/
echo   2. Al instalarlo marca "Add python.exe to PATH".
echo   3. Vuelve a abrir instalar.bat
echo.
pause
exit /b 1

:error_venv
echo.
echo No pude crear el entorno .venv con %PY%
echo Prueba a mover esta carpeta a una ruta corta (por ejemplo C:\BibliotecaDnD) y repite.
echo.
pause
exit /b 1

:error_pip
echo.
echo No pude instalar los paquetes. Revisa tu conexion a internet y vuelve a abrir instalar.bat
echo.
pause
exit /b 1
