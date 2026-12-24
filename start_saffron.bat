@echo off
title SAFFRON QR Menu & Waiter Panel Server
cd /d "%~dp0"
echo.
echo ============================================
echo   SAFFRON QR-Menyu va Ofitsiant Paneli
echo ============================================
echo   Menyu:  http://localhost:8095/?stol=07
echo   Panel:  http://localhost:8095/panel.html
echo ============================================
echo.
python server.py
pause
