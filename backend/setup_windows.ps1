$ErrorActionPreference = "Stop"

Write-Host "=== SMARTMOP Backend Setup (Windows) ===" -ForegroundColor Cyan

if (-not (Test-Path ".venv")) {
    py -3.12 -m venv .venv
}

& ".\.venv\Scripts\python.exe" -m pip install --upgrade pip
& ".\.venv\Scripts\python.exe" -m pip install -r requirements.txt

if (-not (Test-Path ".env")) {
    Copy-Item ".env.example" ".env"
    Write-Host "File .env dibuat dari .env.example. Isi DATABASE_URL dan secret sebelum menjalankan server." -ForegroundColor Yellow
} else {
    Write-Host "File .env sudah ada; tidak ditimpa." -ForegroundColor Green
}

Write-Host "Memeriksa import Ultralytics..." -ForegroundColor Cyan
& ".\.venv\Scripts\python.exe" -c "from ultralytics import YOLO; print('Ultralytics OK')"

Write-Host "Memeriksa file model..." -ForegroundColor Cyan
if (Test-Path "ml\models\best.pt") {
    Get-Item "ml\models\best.pt" | Select-Object Name,Length
} else {
    throw "Model ml\models\best.pt tidak ditemukan."
}

Write-Host "Setup dependensi selesai. Edit .env, lalu jalankan: .\.venv\Scripts\python.exe run.py" -ForegroundColor Green
