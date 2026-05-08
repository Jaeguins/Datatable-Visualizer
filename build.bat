@echo off
chcp 65001 >nul
setlocal EnableDelayedExpansion

rem 스크립트 위치 = 레포 루트
set "ROOT=%~dp0"
if "%ROOT:~-1%"=="\" set "ROOT=%ROOT:~0,-1%"

echo.
echo  ================================================
echo   Datatable Visualizer  Build Script
echo  ================================================
echo.

rem -- Node.js / npm 확인 -------------------------------------------------------
where node >nul 2>&1
if errorlevel 1 (
    echo  [오류] Node.js 가 설치되어 있지 않습니다.
    echo.
    echo         설치 주소: https://nodejs.org  ^(LTS 버전 권장^)
    echo         설치 후 이 스크립트를 다시 실행하세요.
    echo.
    pause
    exit /b 1
)
for /f "tokens=*" %%v in ('node -v 2^>nul') do set "NODE_VER=%%v"

where npm >nul 2>&1
if errorlevel 1 (
    echo  [오류] npm 을 찾을 수 없습니다. Node.js 를 재설치하세요.
    pause
    exit /b 1
)
for /f "tokens=*" %%v in ('npm -v 2^>nul') do set "NPM_VER=%%v"

echo  Node.js  %NODE_VER%
echo  npm      v%NPM_VER%
echo.

rem -- [1/3] viewer 패키지 설치 -------------------------------------------------
cd /d "%ROOT%\viewer"

if not exist "node_modules\" (
    echo  [1/3] viewer 패키지 설치 중...
    call npm install
    if errorlevel 1 (
        echo.
        echo  [오류] viewer 패키지 설치 실패.
        pause ^& exit /b 1
    )
) else (
    echo  [1/3] viewer 패키지 - 이미 설치됨, 건너뜁니다.
)

rem -- [2/3] viewer 빌드 --------------------------------------------------------
echo.
echo  [2/3] viewer 빌드 중...
call npm run build
if errorlevel 1 (
    echo.
    echo  [오류] 빌드 실패. 위 에러 메시지를 확인하세요.
    pause ^& exit /b 1
)

rem -- [3/3] analyzer 패키지 설치 -----------------------------------------------
echo.
cd /d "%ROOT%\analyzer"

if not exist "node_modules\" (
    echo  [3/3] analyzer 패키지 설치 중...
    call npm install
    if errorlevel 1 (
        echo.
        echo  [오류] analyzer 패키지 설치 실패.
        pause ^& exit /b 1
    )
) else (
    echo  [3/3] analyzer 패키지 - 이미 설치됨, 건너뜁니다.
)

rem -- 완료 ---------------------------------------------------------------------
cd /d "%ROOT%"

set "OUTPUT=%ROOT%\viewer\dist\index.html"

echo.
echo  ================================================
echo   빌드 완료
echo   결과물: viewer\dist\index.html
echo  ================================================
echo.

set /p "_OPEN= 기본 브라우저로 바로 열까요? [Y/N]: "
if /i "!_OPEN!"=="Y" (
    start "" "%OUTPUT%"
)

echo.
pause
exit /b 0
