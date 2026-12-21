# PowerShell startup script for TeleCRM Campaign Intelligence Dashboard

Write-Host "==========================================================" -ForegroundColor Cyan
Write-Host "   Starting TeleCRM Campaign Intelligence Platform       " -ForegroundColor Cyan
Write-Host "==========================================================" -ForegroundColor Cyan

# 1. Start Backend in a new window
Write-Host "`n[1/2] Launching FastAPI Backend on http://127.0.0.1:8000..." -ForegroundColor Green
$BackendCmd = @"
cd '$PSScriptRoot\backend'
& 'C:\Users\Deepak Raj\Deep Learning\crm-whatsapp-integration\backend\venv\Scripts\python.exe' -m uvicorn app.main:app --reload --port 8000
"@
Start-Process powershell -ArgumentList "-NoExit", "-Command", $BackendCmd

Start-Sleep -Seconds 2

# 2. Start Frontend in a new window
Write-Host "[2/2] Launching React Vite Frontend on http://localhost:5173..." -ForegroundColor Green
$FrontendCmd = @"
cd '$PSScriptRoot\frontend'
npm run dev
"@
Start-Process powershell -ArgumentList "-NoExit", "-Command", $FrontendCmd

Write-Host "`nReady!" -ForegroundColor Cyan
Write-Host "-> Dashboard UI : http://localhost:5173" -ForegroundColor Yellow
Write-Host "-> Backend API  : http://127.0.0.1:8000/docs" -ForegroundColor Yellow
Write-Host "==========================================================" -ForegroundColor Cyan
