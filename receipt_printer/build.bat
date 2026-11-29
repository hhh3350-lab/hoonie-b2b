@echo off
chcp 65001 >nul
setlocal enabledelayedexpansion
cd /d "%~dp0"
echo ==== 훈이네 영수증 자동인쇄기 빌드 ====

rem --- Python 찾기: PATH의 python -> py 런처 -> 기본 설치 폴더 순서 ---
set "PY="
python -c "import sys" >nul 2>nul && set "PY=python"
if not defined PY ( py -3 -c "import sys" >nul 2>nul && set "PY=py -3" )
if not defined PY (
  for /d %%D in ("%LocalAppData%\Programs\Python\Python3*" "%ProgramFiles%\Python3*" "C:\Python3*") do (
    if exist "%%~D\python.exe" set "PY="%%~D\python.exe""
  )
)
if not defined PY (
  echo.
  echo [오류] Python을 찾을 수 없습니다.
  echo   1^) https://www.python.org/downloads/ 에서 설치 파일을 받아 실행
  echo   2^) 첫 화면 맨 아래 "Add python.exe to PATH" 체크 후 Install Now
  echo   3^) 설치가 끝나면 이 build.bat를 다시 실행
  echo.
  pause
  exit /b 1
)
echo 사용할 Python: %PY%
%PY% --version

%PY% -m pip install --upgrade pip
%PY% -m pip install -r requirements.txt
if errorlevel 1 (
  echo [오류] 패키지 설치 실패 - 인터넷 연결을 확인하세요.
  pause
  exit /b 1
)

%PY% -m PyInstaller --noconfirm --clean --onefile --noconsole ^
  --name HunsReceiptPrinter ^
  --hidden-import serial.tools.list_ports ^
  receipt_printer.py
if errorlevel 1 (
  echo [오류] 빌드 실패
  pause
  exit /b 1
)

echo.
echo 완료: dist\HunsReceiptPrinter.exe
explorer dist
pause
