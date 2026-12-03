@echo off
cd /d "%~dp0..\..\apps\ml"
py -m uvicorn main:app --host 0.0.0.0 --port 8000 --reload