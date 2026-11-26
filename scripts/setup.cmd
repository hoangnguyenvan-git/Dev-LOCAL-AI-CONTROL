@echo off
setlocal EnableExtensions

set "GIT_BASH="

for /f "delims=" %%I in ('where bash.exe 2^>nul') do (
    if not defined GIT_BASH (
        echo %%I | findstr /i "System32" >nul
        if errorlevel 1 set "GIT_BASH=%%I"
    )
)

if not defined GIT_BASH if exist "%ProgramFiles%\Git\bin\bash.exe" set "GIT_BASH=%ProgramFiles%\Git\bin\bash.exe"
if not defined GIT_BASH if exist "%ProgramFiles(x86)%\Git\bin\bash.exe" set "GIT_BASH=%ProgramFiles(x86)%\Git\bin\bash.exe"
if not defined GIT_BASH if exist "%LOCALAPPDATA%\Programs\Git\bin\bash.exe" set "GIT_BASH=%LOCALAPPDATA%\Programs\Git\bin\bash.exe"

if not defined GIT_BASH (
    for /d %%D in ("%ProgramFiles%\Microsoft Visual Studio\2022\*") do (
        if not defined GIT_BASH if exist "%%~D\Common7\IDE\CommonExtensions\Microsoft\TeamFoundation\Team Explorer\Git\bin\bash.exe" (
            set "GIT_BASH=%%~D\Common7\IDE\CommonExtensions\Microsoft\TeamFoundation\Team Explorer\Git\bin\bash.exe"
        )
    )
)

if not defined GIT_BASH (
    for /d %%D in ("%LOCALAPPDATA%\GitHubDesktop\app-*") do (
        if not defined GIT_BASH if exist "%%~D\resources\app\git\bin\bash.exe" (
            set "GIT_BASH=%%~D\resources\app\git\bin\bash.exe"
        )
    )
)

if not defined GIT_BASH (
    echo [LOI] Khong tim thay Git Bash ^(bash.exe^). Vui long cai Git for Windows.
    exit /b 1
)

"%GIT_BASH%" "%~dp0setup.sh" %*
exit /b %errorlevel%
