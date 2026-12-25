@echo off
cd /d "%~dp0"
where py >nul 2>nul && (py baixar_dados.py) || (python baixar_dados.py)
pause
