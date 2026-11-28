# SMARTMOP — Panduan Setup Versi Revisi

## 1. Admin key itu apa?

`ADMIN_API_KEY` adalah secret server untuk mengizinkan request tulis dari alat tepercaya (misalnya Postman/curl). Key ini **tidak boleh** ditaruh di `frontend/assets/js/api.js`, HTML, localStorage, atau dikirim ke browser. Siapa pun yang membuka DevTools dapat membaca secret yang ditanam di JavaScript.

Untuk website, versi ini menggunakan login administrator berbasis `ADMIN_USERNAME` dan `ADMIN_PASSWORD`. Backend memverifikasi login di `POST /api/auth/login`, lalu memberikan session cookie Flask yang `HttpOnly`. Browser hanya menyimpan cookie yang dikelola browser; password dan `ADMIN_API_KEY` tidak disimpan dalam JavaScript. Endpoint tulis memerlukan session admin atau `X-Admin-Key` dari trusted tooling.

### Membuat secret

Linux/macOS/Git Bash:

```bash
python -c "import secrets; print(secrets.token_urlsafe(48))"
```

Windows PowerShell:

```powershell
python -c "import secrets; print(secrets.token_urlsafe(48))"
```

Salin hasil berbeda untuk `FLASK_SECRET_KEY`, `DEVICE_API_KEY`, dan `ADMIN_API_KEY`. Buat `ADMIN_PASSWORD` unik minimal 12 karakter. Jangan memakai contoh placeholder.

## 2. Menyiapkan backend

1. Masuk ke folder `backend`.
2. Salin `.env.example` menjadi `.env`.
3. Isi `DATABASE_URL`, `FLASK_SECRET_KEY`, `DEVICE_API_KEY`, `ADMIN_API_KEY`, `ADMIN_USERNAME`, dan `ADMIN_PASSWORD`.
4. Pastikan `ML_MODEL_PATH=ml/models/best.pt`. File model yang sudah ada dipertahankan; tidak perlu melatih ulang.
5. Jalankan backend dari folder `backend` menggunakan `.venv\Scripts\python.exe run.py`.
6. Jalankan `python run.py`.
7. Buka `http://127.0.0.1:5000/`. Flask menyajikan frontend dan API pada origin yang sama.

## 3. Database Supabase

Jalankan `backend/database/schema.sql` di SQL Editor Supabase. Script membuat tabel inti, tabel `app_settings`, tabel `camera_frames`, view status perangkat, serta kolom `soap_available`. Untuk database lama, jalankan migrasi secara berurutan sesuai kebutuhan; `003_soap_available.sql` menambahkan kolom status float switch. Setelah itu jalankan `backend/database/verify.sql`.

Pastikan dua perangkat berikut terdaftar/aktif (schema melakukan seed):

- `ESP32_MAIN_01` — `esp32_controller`
- `ESP32_CAM_01` — `esp32_cam`

Jangan membuat tabel baru dengan nama berbeda. Nama kolom API harus mengikuti `schema.sql`.

## 4. Menyiapkan firmware ESP32 DevKit

Buka `Firmware_Controller_SmartMop_ESP32` di VS Code + PlatformIO. Edit `src/config.h`:

- `WIFI_SSID` dan `WIFI_PASSWORD`: Wi-Fi yang sama dengan server lokal.
- `API_BASE_URL`: contoh `http://192.168.1.10:5000/api` (alamat IP komputer yang menjalankan Flask, bukan 127.0.0.1).
- `API_DEVICE_KEY`: harus sama persis dengan `DEVICE_API_KEY` backend.

Build lalu upload ke ESP32 DevKit. Buka Serial Monitor 115200. Pastikan heartbeat, telemetri, command polling, dan ACK mendapat respons HTTP sukses.

## 5. Menyiapkan firmware ESP32-CAM

Buka `Firmware_Controller_SmartMop_ESP32Cam` di PlatformIO. Edit `src/config.h` dengan Wi-Fi, URL Flask yang sama, dan `API_DEVICE_KEY` yang sama. Board harus AI Thinker ESP32-CAM dengan PSRAM. Build/upload menggunakan USB-to-TTL 5V yang sesuai; GPIO0 ke GND hanya saat flashing, lalu lepaskan untuk boot normal.

Firmware kamera menyediakan:

- MJPEG stream lokal: `http://IP_ESP32_CAM/stream`.
- Heartbeat kamera ke `/api/device/heartbeat`.
- Upload JPEG setiap 3 detik ke `/api/camera/upload` dengan header `X-Device-Key`.
- Backend menjalankan `best.pt`, lalu menyimpan frame dan hasil deteksi ke `camera_frames` dan `detections`.

Di Pengaturan website, isi IP kamera agar live stream dapat dibuka. Hasil AI di halaman Live Camera diambil dari `/api/camera/latest-frame`, bukan dari label simulasi.

## 6. Admin website

Ketika pertama kali melakukan aksi tulis (ubah mode, kirim perintah, mulai/berhenti cleaning, menyimpan pengaturan), browser meminta username dan password administrator. Login berlaku melalui session cookie. Jangan menaruh `ADMIN_API_KEY` di frontend. Untuk keluar, panggil `SM.logoutAdmin()` dari console atau hapus cookie situs melalui pengaturan browser.

## 7. Catatan keselamatan dan kalibrasi hardware

- Uji roda dengan robot diangkat dari lantai terlebih dahulu. Pastikan arah maju/mundur/kiri/kanan sesuai pemasangan motor. Jika terbalik, ubah `MOTOR_KIRI_REVERSE_DIR` atau `MOTOR_KANAN_REVERSE_DIR` di `main.cpp`.
- Pastikan driver BTS7960, catu motor, GND bersama, sekering, dan rating arus sesuai motor. Jangan memberi daya motor dari pin 5V ESP32.
- Float switch hanya memberi status `soap_available` (tersedia/habis), bukan persentase. Dashboard menampilkan status boolean dan tidak mengarang persentase.
- Tegangan baterai 3S memakai pembagi resistor pada konfigurasi firmware. Kalibrasikan `BATTERY_CALIBRATION` menggunakan multimeter sebelum mengandalkan persentase.
- Firmware controller menghentikan aktuator jika Wi-Fi/backend hilang. Uji emergency stop dan timeout tanpa roda menyentuh lantai.
- Kamera mengirim gambar ke Flask melalui HTTP. Gunakan jaringan LAN tepercaya; jangan expose endpoint HTTP perangkat ke internet publik tanpa TLS/VPN.
- Deteksi YOLO belum menjadi navigasi otonom. Tidak ada sensor jarak/obstacle avoidance atau koordinat posisi pada hardware yang diberikan, sehingga backend tidak menggerakkan robot maju secara otomatis hanya berdasarkan gambar. Gerakan otomatis tanpa navigasi dan sensor keselamatan tidak boleh diaktifkan.

## Perbaikan berdasarkan log Windows 28 November 2026

Log `No module named 'ultralytics'` berarti dependency belum terpasang pada Python yang menjalankan Flask. Dari folder `backend`, jalankan `powershell -ExecutionPolicy Bypass -File .\setup_windows.ps1`, atau aktifkan `.venv` lalu `python -m pip install -r requirements.txt`. Setelah itu verifikasi dengan `python -c "from ultralytics import YOLO; print('Ultralytics OK')"`.

Log `failed to resolve host 'YOUR_HOST'` berarti `DATABASE_URL` masih memakai nilai contoh. Buka `backend/.env`, ambil URI PostgreSQL dari Supabase → Project Settings → Database → Connection string, lalu ganti hostname, username, dan password sesuai proyek. Untuk jaringan lokal IPv4, gunakan Session pooler jika direct connection tidak dapat di-resolve/diakses. Jangan mengirimkan password database atau isi `.env` ke chat.

Model `backend/ml/models/best.pt` sudah ada di ZIP. Jangan mengunduh model lain atau mengganti bobot tersebut.


## Jika dashboard menampilkan `127.0.0.1:undefined`

Versi frontend ini otomatis memakai port `5000` jika nilai port di browser kosong atau tidak valid. Setelah memperbarui file, lakukan hard refresh dengan `Ctrl+Shift+R`. Jika perlu, buka Pengaturan dan isi Host API `127.0.0.1`, Port API `5000`, Prefix `/api`, kemudian simpan. Pastikan Flask berjalan pada port `5000`.
