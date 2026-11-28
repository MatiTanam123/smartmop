# SMARTMOP ESP32-CAM

Firmware untuk board AI Thinker ESP32-CAM dengan PSRAM. Menyediakan MJPEG `/stream` dan mengirim frame JPEG ke backend agar model `best.pt` dijalankan oleh Flask.

## Konfigurasi

Edit `src/config.h`:
- Wi-Fi SSID/password.
- `API_BASE_URL`, contoh `http://192.168.1.10:5000/api`.
- `API_DEVICE_KEY`, harus sama dengan `DEVICE_API_KEY` backend.

## Alur

1. Kamera boot dan menginisialisasi sensor OV2640/PSRAM.
2. Stream MJPEG tersedia pada `http://IP_KAMERA/stream`.
3. Heartbeat dikirim ke `/api/device/heartbeat`.
4. Firmware membaca `camera_interval_seconds` dari `/api/settings`.
5. JPEG dikirim sebagai multipart field `image` ke `/api/camera/upload`.
6. Flask memproses frame dengan `backend/ml/models/best.pt`, menyimpan `camera_frames` dan `detections`.
7. Website membaca hasil dari `/api/camera/latest-frame`.

## Upload firmware

Pilih environment `esp32cam` di PlatformIO. Hubungkan USB-to-TTL dengan catu 5V stabil sesuai modul, GPIO0 ke GND saat flashing, lalu lepaskan GPIO0 dari GND dan reset untuk boot normal. Pastikan PSRAM terdeteksi.

Jangan menjalankan kamera dari sumber daya yang tidak stabil. Upload JPEG memerlukan PSRAM yang cukup; backend membatasi ukuran file sesuai `MAX_UPLOAD_MB`.
