@echo off
chcp 65001 >nul
setlocal EnableDelayedExpansion

rem 스크립트 위치 = 레포 루트
set "ROOT=%~dp0"
if "%ROOT:~-1%"=="\" set "ROOT=%ROOT:~0,-1%"

echo.
echo  ================================================
echo   Datatable Visualizer  Pack Script
echo  ================================================
echo.

rem -- 빌드 결과물 확인 ---------------------------------------------------------
if not exist "%ROOT%\viewer\dist\index.html" (
    echo  [오류] viewer\dist\index.html 가 없습니다.
    echo         먼저 build.bat 을 실행해 빌드하세요.
    echo.
    pause
    exit /b 1
)

rem -- 출력 zip 파일명 (날짜 기반) ----------------------------------------------
for /f %%d in ('powershell -NoProfile -Command "Get-Date -Format yyyyMMdd"') do set "TODAY=%%d"
set "ZIP_NAME=Datatable-Visualizer-%TODAY%.zip"
set "ZIP_PATH=%ROOT%\%ZIP_NAME%"
set "STAGE=%ROOT%\_pack_stage"

rem -- 스테이징 폴더 준비 -------------------------------------------------------
if exist "%STAGE%" rd /s /q "%STAGE%"
mkdir "%STAGE%"

echo  [1/3] 배포 파일 수집 중...

rem viewer
mkdir "%STAGE%\viewer\dist"
copy /y "%ROOT%\viewer\dist\index.html" "%STAGE%\viewer\dist\" >nul

rem config.ini
if exist "%ROOT%\config.ini" (
    copy /y "%ROOT%\config.ini" "%STAGE%\" >nul
) else (
    echo  [경고] config.ini 가 없습니다. 패키지에서 제외됩니다.
)

rem analyzer
if not exist "%ROOT%\analyzer\node_modules\" (
    echo  [오류] analyzer\node_modules 가 없습니다.
    echo         먼저 build.bat 을 실행해 패키지를 설치하세요.
    rd /s /q "%STAGE%"
    pause
    exit /b 1
)
xcopy /e /i /q /y "%ROOT%\analyzer\logics"       "%STAGE%\analyzer\logics\"       >nul
xcopy /e /i /q /y "%ROOT%\analyzer\utils"        "%STAGE%\analyzer\utils\"        >nul
xcopy /e /i /q /y "%ROOT%\analyzer\node_modules" "%STAGE%\analyzer\node_modules\" >nul
copy  /y           "%ROOT%\analyzer\index.js"     "%STAGE%\analyzer\"              >nul
copy  /y           "%ROOT%\analyzer\package.json" "%STAGE%\analyzer\"              >nul

echo  [2/3] 압축 중...

if exist "%ZIP_PATH%" del /q "%ZIP_PATH%"
powershell -NoProfile -Command "Compress-Archive -Path '%STAGE%\*' -DestinationPath '%ZIP_PATH%'"
if errorlevel 1 (
    echo.
    echo  [오류] 압축 실패.
    rd /s /q "%STAGE%"
    pause
    exit /b 1
)

echo  [3/3] 임시 파일 정리 중...
rd /s /q "%STAGE%"

rem -- 완료 ---------------------------------------------------------------------
echo.
echo  ================================================
echo   패키징 완료
echo   결과물: %ZIP_NAME%
echo  ================================================
echo.

pause
exit /b 0
