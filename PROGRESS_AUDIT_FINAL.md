# SMARTMOP — Laporan Audit dan Progress Revisi

Tanggal: 28 November 2026

## Ringkasan

Proyek direvisi dengan mempertahankan bagian yang sudah memiliki kontrak dan implementasi yang benar. Model `backend/ml/models/best.pt` dipertahankan tanpa perubahan (44,052,249 bytes). Skema PostgreSQL yang digunakan backend diselaraskan dengan firmware dan frontend. Tidak ada data contoh yang dipakai sebagai pengganti data perangkat.

## Status pemeriksaan kode

| Modul | Status | Bukti / hasil pemeriksaan |
|---|---|---|
| Model YOLO `best.pt` | SELESAI | File model tersedia pada path yang dipakai konfigurasi backend; file tidak diganti |
| Backend Flask API | SELESAI | Route device, telemetry, commands, cleaning, settings, dashboard, logs, detections, camera dan auth tersedia |
| Autentikasi perangkat | SELESAI | `X-Device-Key` dipakai controller dan kamera; backend membandingkan secret secara constant-time |
| Login administrator website | SELESAI | Login server-side menghasilkan HttpOnly session cookie; admin key tidak ditanam di JavaScript |
| Admin API key | SELESAI | Hanya untuk trusted tooling/Postman/curl; website memakai login session |
| Frontend disajikan Flask | SELESAI | `/`, `/assets/...`, dan `/pages/...` melayani file frontend |
| Frontend API client | SELESAI | Mengirim cookie session dan mengautentikasi aksi tulis sebelum request |
| Dashboard baterai | SELESAI | Menggunakan telemetri baterai aktual |
| Dashboard level sabun | SELESAI | Menggunakan `soap_available` dari float switch; tidak menampilkan persentase palsu |
| Pengaturan kamera | SELESAI DI KODE | Interval upload ESP32-CAM membaca `camera_interval_seconds` dari `/api/settings` |
| Pengaturan controller | SELESAI DI KODE | Controller membaca mode, kecepatan, durasi pel, pengulangan, volume pompa, dan ambang baterai dari API |
| Pengaturan model | SELESAI DI KODE | Inferensi membaca `app_settings.image_size`; `save_detection_images` mengatur penyimpanan file gambar |
| Kamera MJPEG | SELESAI DI KODE | Endpoint `/stream` tetap tersedia pada ESP32-CAM |
| Upload kamera ke Flask | SELESAI DI KODE | Firmware kamera mengirim multipart JPEG ke `/api/camera/upload` |
| Inferensi YOLO | SELESAI DI KODE | Backend memanggil model yang sudah tersedia dan menyimpan frame/detection |
| Tampilan hasil AI | SELESAI DI KODE | Halaman Live Camera polling `/api/camera/latest-frame` |
| Firmware controller | SELESAI DI KODE | Wi-Fi, heartbeat, telemetry, polling command, ACK, safety timeout, motor roda, motor pel, pompa, sinkronisasi mode/kecepatan/durasi/repeat/volume sabun dan ambang baterai |
| Gerak kiri/kanan | SELESAI DI KODE | Implementasi differential turn pada dua driver BTS7960 |
| Schema Supabase | SELESAI DI FILE | Schema memuat 11 tabel yang dibutuhkan, view status, dan `soap_available` |
| Python syntax | LULUS | `python -m compileall -q backend` |
| JavaScript syntax | LULUS | `node --check` pada seluruh file JavaScript frontend |

## Pemetaan kontrak data

| Alur | Endpoint / tabel | Field penting |
|---|---|---|
| Controller → heartbeat | `POST /api/device/heartbeat` → `devices`, `device_heartbeats` | `device_code`, `firmware_version`, `ip_address`, `wifi_rssi` |
| Controller → sensor | `POST /api/device/telemetry` → `device_telemetry` | `battery_voltage`, `battery_percent`, `soap_available`, `wifi_rssi` |
| Controller ← perintah | `GET /api/commands/pending` → `robot_commands` | `command_id`, `session_id`, `command_type`, `command_payload` |
| Controller → ACK | `POST /api/commands/{id}/ack` → `robot_commands` | `command_status`, `response_payload.device_code` |
| ESP32-CAM → heartbeat | `POST /api/device/heartbeat` → `devices`, `device_heartbeats` | `ESP32_CAM_01`, `firmware_version`, `ip_address`, `wifi_rssi` |
| ESP32-CAM → image | `POST /api/camera/upload` → `camera_frames`, `detections` | multipart field `image`, form `device_code` |
| Frontend → dashboard | `GET /api/dashboard` | `devices`, `latest_telemetry`, session counters |
| Frontend → latest AI | `GET /api/camera/latest-frame` | `image_url`, `has_spill`, `detections`, `model_name`, `inference_ms` |
| Frontend → control | `POST /api/commands`, `POST /api/cleaning/start` | command and session payload |
| Frontend → settings | `GET/PUT /api/settings`, `/api/app-settings`, `/api/notifications/settings` | field allowlist in `settings_routes.py` |

## Tabel database yang digunakan

`devices`, `device_heartbeats`, `robot_settings`, `notification_settings`, `detections`, `cleaning_sessions`, `robot_commands`, `activity_logs`, `device_telemetry`, `app_settings`, `camera_frames`.

`device_telemetry.soap_available` sudah ada pada `schema.sql` dan migrasi `003_soap_available.sql`. Jalankan schema/migrasi di Supabase agar database aktif benar-benar sama dengan file proyek.

## Yang harus dilakukan pada perangkat sebelum dapat dinyatakan lulus uji lapangan

| Pengujian fisik | Kriteria lulus |
|---|---|
| Upload firmware ESP32 DevKit | Build dan upload sukses; Serial Monitor menunjukkan koneksi Wi-Fi dan HTTP 2xx |
| Upload firmware ESP32-CAM | PSRAM terdeteksi; stream `/stream` tampil; upload frame mendapat HTTP 201 |
| YOLO di server | `/api/health/model` sukses dan response upload menunjukkan frame diproses |
| Database aktif | `verify.sql` sukses; dua device enabled; telemetri/frame/detection bertambah |
| Motor | Arah maju, mundur, kiri, kanan, stop benar saat roda terangkat |
| Pompa dan motor pel | Relay/driver sesuai wiring, timer mematikan aktuator |
| Fail-safe | Putuskan Wi-Fi/backend; aktuator harus berhenti |
| Login admin | Tanpa login endpoint tulis 401; setelah login website dapat membuat command |

## Batasan yang tidak boleh disamarkan

Pemeriksaan dilakukan secara statis pada file ZIP. Lingkungan audit tidak memiliki Flask/Psycopg/Ultralytics terpasang dan PlatformIO tidak tersedia, sehingga aplikasi tidak dapat dijalankan terhadap Supabase dan firmware tidak dapat di-build di lingkungan ini. Karena itu status kode bukan bukti perangkat fisik telah lulus. Setelah konfigurasi `.env`, Wi-Fi, board, driver, dan database dilakukan, jalankan seluruh kriteria uji lapangan di atas.

**Catatan keselamatan:** model dapat mendeteksi tumpahan, tetapi hardware yang diberikan belum memiliki sensor jarak/obstacle avoidance atau sistem lokalisasi. Karena itu tidak dibuat gerakan maju otomatis berbasis gambar saja. Mode automatic saat ini mengatur operasi dan konfirmasi deteksi; navigasi otonom memerlukan sensor dan algoritma navigasi yang belum ada di daftar hardware.

## Tambahan audit berdasarkan log pengguna (28 November 2026, 10:48–10:49)

Dua penyebab startup/runtime error berhasil diidentifikasi:

1. `ModuleNotFoundError: No module named 'ultralytics'`: dependency belum terpasang pada interpreter Python 3.12 yang dipakai untuk menjalankan `run.py`. `backend/requirements.txt` sudah mencantumkan `ultralytics`; gunakan virtual environment proyek dan jalankan `python -m pip install -r requirements.txt`. Ditambahkan `backend/setup_windows.ps1` untuk mengotomatisasi setup ini dan memverifikasi import Ultralytics serta keberadaan bobot.
2. `failed to resolve host 'YOUR_HOST'`: `DATABASE_URL` yang dibaca backend masih memakai hostname contoh. Ini bukan kerusakan query atau tabel; `.env` lokal belum diisi dengan URI PostgreSQL Supabase yang sebenarnya. `database/connection.py` sekarang mendeteksi placeholder dan memberi pesan konfigurasi yang lebih jelas sebelum mencoba koneksi.

Model `backend/ml/models/best.pt` ada di paket ZIP (44,052,249 bytes) dan dipertahankan. Log `ultralytics` menunjukkan runtime belum bisa mengimpor library, bukan bukti bobot model rusak.

### Status verifikasi setelah penyesuaian

| Pemeriksaan | Hasil |
|---|---|
| Python compile untuk `connection.py`, `app.py`, `run.py` | LULUS |
| `requirements.txt` memuat `ultralytics` | LULUS |
| File `best.pt` tersedia di path konfigurasi | LULUS |
| Script setup Windows tersedia | LULUS |
| Placeholder database ditolak dengan instruksi yang jelas | LULUS (pemeriksaan kode) |
| Import Ultralytics pada PC pengguna | BELUM DIVERIFIKASI; harus dijalankan setelah setup |
| Koneksi ke Supabase aktif | BELUM DIVERIFIKASI; memerlukan DATABASE_URL asli pengguna |

Tidak ada kredensial Supabase yang ditebak atau dimasukkan ke paket. File `backend/.env` sengaja tidak disertakan karena berisi rahasia; pengguna harus mengisi sendiri dari Supabase Dashboard.


## Temuan screenshot dashboard 28 November 2026

- Error `Failed to parse URL from http://127.0.0.1:undefined/api/dashboard` disebabkan nilai `apiPort` invalid pada localStorage browser (kemungkinan string `undefined`).
- `frontend/assets/js/api.js` diperkuat: nilai port kosong/tidak numerik/di luar 1–65535 sekarang fallback ke port Flask `5000`, sehingga URL tidak lagi dibentuk dengan `:undefined`.
- Setelah mengganti file, lakukan hard refresh browser (Ctrl+Shift+R). Jika masih tersimpan konfigurasi lama, buka Pengaturan dan set Host API `127.0.0.1`, Port API `5000`, Prefix `/api`, lalu simpan.
- Ini memperbaiki pembentukan URL frontend. Koneksi Supabase tetap harus lolos `/api/health/database`; YOLO harus lolos `/api/health/model`; ESP32-CAM harus aktif untuk menghasilkan frame kamera.
