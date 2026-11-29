# Hasil Tes Hardware SmartMop

Tanggal: 29 November 2026
Firmware uji: `Firmware_Test_SmartMop_ESP32` (versi `test-1.0.0`, Arduino-ESP32 2.0.17, `espressif32@6.9.0`)
Port: COM9 (CH340). Alat Serial: `Firmware_Test_SmartMop_ESP32/serial_tool.py`
Kondisi tes: roda diganjal, ESP32 mendapat daya dari USB (kabel VIN ke LM2596 dicabut), saklar baterai ON.

## 1. Status komponen

| Komponen | Status firmware | Kondisi nyata | Perbaikan |
|---|---|---|---|
| ESP32 DevKit | ON | LED power menyala | Kabel VIN ke LM2596 dicabut supaya tidak ada dua sumber 5 V |
| Wi-Fi | ON (SSID `Coba`, IP 10.109.64.148, RSSI −43 s/d −57) | – | – |
| Backend | OFF (http=−1) | Flask belum jalan | Belum. Dilewati (lihat bagian 4) |
| Baterai (GPIO 34) | v=0,71 (adc 0,142 V) | Pembagi tegangan kemungkinan belum tersambung (pin mengambang) | Belum. Hanya ditampilkan, tanpa pengaman |
| Float switch (GPIO 35) | AVAILABLE (pin35=LOW) | Belum dites angkat-turun | – |
| LM2596 | – | LED menyala | Tegangan output belum diukur (tidak ada multimeter) |
| BTS7960 kiri | READY | Modul tanpa LED. Motor berputar | Kabel motor kiri-depan ditukar (M+/M−) |
| BTS7960 kanan | READY | Modul tanpa LED. Motor berputar | `MOTOR_KANAN_REVERSE_DIR = 1` |
| L298N | READY | LED menyala, motor pel tidak berputar | Belum. Dilewati (lihat bagian 4) |
| Pompa | READY | Tidak dites | – |
| Servo kamera | READY | Diam saat idle. Tidak berputar saat diperintah | Belum. Dilewati (lihat bagian 4) |
| ESP32-CAM | – | Belum dipasang ke rangkaian | – |

## 2. Hasil tiap fungsi

| Fungsi | Hasil | Percobaan | Penyebab | Perbaikan |
|---|---|---|---|---|
| maju | Berhasil | 4 | Di kedua sisi, roda depan dan belakang tidak searah. Hasil pengamatan: hanya kiri-belakang yang maju. Kiri-depan terbalik terhadap kiri-belakang. Kedua roda kanan searah tapi terbalik. | Tukar kabel motor kiri-depan, `rev_kanan = 1` |
| mundur | Berhasil | 2 | Sama dengan maju (hasil percobaan pertama tidak valid) | Sama dengan maju |
| kiri | Berhasil | 2 | Percobaan pertama dilakukan sebelum perbaikan arah | – |
| kanan | Berhasil | 1 | – | – |
| pel_on / pel_off | Gagal (dilewati) | 1 | Motor pel di OUT3/OUT4, tapi GPIO 32/33 masuk ke IN1/IN2 (yang mengendalikan OUT1/OUT2). Modul tidak punya pin ENA/ENB (enable aktif permanen). | Belum dilakukan |
| servo_step | Gagal (dilewati) | 4 | Belum diketahui. Kabel sinyal di D13, merah di OUT+ LM2596, GND bersama (dicek visual). Tidak ada gerakan atau suara. | Belum dilakukan |
| pompa | Tidak dites | 0 | – | – |
| float switch | Tidak dites | 0 | – | – |

Semua aktuator dimatikan (`stop`) setelah tiap tes. Firmware uji membatasi roda dan pel maksimal 5000 ms per perintah, dan pompa maksimal 1000 ms per pulsa.

## 3. Nilai untuk firmware utama (`Firmware_Controller_SmartMop_ESP32`)

Sudah dipindahkan atas persetujuan pengguna (29 November 2026). Firmware utama berhasil build, tapi belum di-upload. Tidak ada commit. `src/config.h` diberi `git update-index --skip-worktree` supaya password dan kunci tidak ikut ter-commit (batalkan dengan `--no-skip-worktree`).

| Nilai | Isi | Lokasi di firmware utama |
|---|---|---|
| `MOTOR_KIRI_REVERSE_DIR` | `0` (arah kiri dibetulkan lewat tukar kabel) | `src/main.cpp` baris 20 |
| `MOTOR_KANAN_REVERSE_DIR` | `1` | `src/main.cpp` baris 21 |
| `WIFI_SSID` / `WIFI_PASSWORD` | Sama dengan `Firmware_Test_SmartMop_ESP32/src/config.h` | `src/config.h` |
| `API_BASE_URL` | `http://10.109.64.134:5000/api`. IP laptop dari DHCP bisa berubah, jadi cek ulang dengan `ipconfig`. | `src/config.h` |
| `API_DEVICE_KEY` | Salin dari `DEVICE_API_KEY` di `backend/.env` (dibuat saat tes, file di-ignore git) | `src/config.h` |
| `platform` | `espressif32@6.9.0`. Tanpa versi, laptop ini memakai platform 8.0.0 yang gagal build (toolchain tidak cocok). Firmware utama memakai `analogWriteResolution(8)` dengan 1 argumen, dan itu hanya cocok dengan core 2.x. | `platformio.ini` |

Catatan: `moveForward()` dan fungsi gerak lain di firmware utama tidak berjalan kalau Wi-Fi tidak tersambung.

## 4. Masalah yang masih terbuka

1. **Motor pel tidak berputar.** Pilih salah satu (saklar OFF saat memindah): pindahkan kabel motor dari OUT3/OUT4 ke OUT1/OUT2, atau pindahkan GPIO 32→IN3 dan GPIO 33→IN4. Firmware tidak perlu diubah. Setelah itu tes ulang `pel_on 2000`.
2. **Servo tidak bergerak.** Langkah berikutnya: cek sambungan kabel dupont dengan kabel lain, uji servo dengan servo cadangan atau tester servo, ukur 5 V di kabel merah servo saat ada multimeter. Ada juga opsi tes sinyal: sambung sementara D13 ke D4, lalu firmware membaca pulsanya.
3. **Backend belum dites.** Isi `DATABASE_URL` di `backend/.env`, jalankan Flask di `0.0.0.0:5000`, izinkan Python di Windows Firewall (jaringan Private), dan pastikan perangkat `ESP32_MAIN_01` ada dan aktif di tabel `devices` (kalau tidak, hasilnya 404). Lalu kirim `status` lewat `serial_tool.py` dan cari `BACKEND=ON`.
4. **Kabel balance BMS** (4,2 V dan 8,4 V ke B1/B2) belum disambung. Jangan cas baterai sebelum disambung.
5. **Sekring** belum ada di jalur 12 V.
6. **Pembagi tegangan baterai** belum tersambung (GPIO 34 terbaca 0,14 V, mengambang). Nilai R1/R2 belum pasti.
7. **Belum ada multimeter.** Tegangan output LM2596 (target 5,0 V) belum terverifikasi.
8. **VIN ESP32 dicabut dari LM2596.** Sambungkan kembali hanya kalau USB tidak dicolok, supaya tidak ada dua sumber 5 V.
9. **Pompa, float switch, dan ESP32-CAM** belum dites.
