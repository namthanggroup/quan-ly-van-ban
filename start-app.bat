@echo off
chcp 65001 >nul
title Nam Thang eOffice - He thong Ban hanh & Ky so Van ban Da cong ty
cd /d "%~dp0"

echo =====================================================================
echo   NAM THANG eOFFICE - TAP DOAN NAM THANG GROUP
echo   He thong Quan ly, Ky so & Ban hanh Van ban Da cong ty
echo =====================================================================
echo.

if not exist "dist\index.html" (
    echo [1/2] Dang dong goi giao dien lan dau...
    call npm.cmd run build
)

echo [Khởi chạy] Dang mo may chu tai: http://localhost:4000
start "" http://localhost:4000
node server/index.js
pause
