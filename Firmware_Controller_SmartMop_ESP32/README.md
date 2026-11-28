# SMARTMOP ESP32 DevKit Controller

Firmware PlatformIO untuk controller robot. Buka folder ini sebagai project PlatformIO.

## Konfigurasi

Edit `src/config.h` sebelum upload:
- `WIFI_SSID`, `WIFI_PASSWORD`: jaringan lokal yang dapat menjangkau Flask.
- `API_BASE_URL`: alamat komputer/server Flask di LAN, misalnya `http://192.168.1.10:5000/api`. Jangan gunakan `localhost` atau `127.0.0.1` pada firmware.
- `API_DEVICE_KEY`: harus sama dengan `DEVICE_API_KEY` pada backend dan firmware kamera.

## Fitur firmware

- Heartbeat controller, telemetri baterai, status float switch sabun, dan RSSI.
- Polling command dan ACK command ke backend.
- Gerak maju, mundur, belok kiri/kanan (differential drive), dan stop.
- Motor pel, pompa sabun, timer aktuator, fail-safe saat jaringan/backend hilang.
- Sinkronisasi mode, kecepatan, durasi pel, jumlah pengulangan, volume pompa, dan ambang baterai dari tabel settings.

## Pin utama

| Fungsi | GPIO |
|---|---:|
| BTS7960 kiri RPWM/LPWM/REN/LEN | 25 / 26 / 18 / 19 |
| BTS7960 kanan RPWM/LPWM/REN/LEN | 27 / 14 / 21 / 22 |
| Driver H-bridge motor pel IN1/IN2 | 32 / 33 |
| Relay/MOSFET pompa | 23 |
| ADC baterai | 34 |
| Float switch sabun | 35 |

GPIO35 memerlukan pull-up eksternal 10k ke 3.3V. Gunakan driver/relay yang sesuai dan ground bersama. Jangan menghubungkan motor/pompa langsung ke GPIO. Pastikan pembagi tegangan baterai tidak pernah memberi tegangan lebih dari batas ADC.

## Uji pertama

Angkat roda robot dari lantai, upload firmware, buka Serial Monitor 115200, lalu uji arah satu per satu dengan durasi pendek. Jika arah motor terbalik, ubah `MOTOR_KIRI_REVERSE_DIR` atau `MOTOR_KANAN_REVERSE_DIR` di `src/main.cpp`.
