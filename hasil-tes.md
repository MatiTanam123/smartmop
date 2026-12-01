# Hasil Tes Hardware SmartMop

Tanggal: 29 November 2026, lanjutan 1 Desember 2026 (motor pel dan servo)
Firmware uji: `Firmware_Test_SmartMop_ESP32` (versi `test-1.0.0`, Arduino-ESP32 2.0.17, `espressif32@6.9.0`)
Port: COM9 (29 Nov), COM10 (1 Des) (CH340). Alat Serial: `Firmware_Test_SmartMop_ESP32/serial_tool.py`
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
| L298N | READY | LED menyala, motor pel berputar (1 Des) | GPIO 32→IN3, GPIO 33→IN4 (motor tetap di OUT3/OUT4) |
| Pompa | READY | Tidak dites | – |
| Servo kamera | READY | Berdengung terus (juga saat idle), tidak berputar | Kabel V dipindah dari header shield ke OUT+ LM2596. Belum tuntas (lihat bagian 4) |
| ESP32-CAM | – | Belum dipasang ke rangkaian | – |

## 2. Hasil tiap fungsi

| Fungsi | Hasil | Percobaan | Penyebab | Perbaikan |
|---|---|---|---|---|
| maju | Berhasil | 4 | Di kedua sisi, roda depan dan belakang tidak searah. Hasil pengamatan: hanya kiri-belakang yang maju. Kiri-depan terbalik terhadap kiri-belakang. Kedua roda kanan searah tapi terbalik. | Tukar kabel motor kiri-depan, `rev_kanan = 1` |
| mundur | Berhasil | 2 | Sama dengan maju (hasil percobaan pertama tidak valid) | Sama dengan maju |
| kiri | Berhasil | 2 | Percobaan pertama dilakukan sebelum perbaikan arah | – |
| kanan | Berhasil | 1 | – | – |
| pel_on / pel_off | Berhasil (1 Des) | 2 | Motor pel di OUT3/OUT4, tapi GPIO 32/33 masuk ke IN1/IN2 (yang mengendalikan OUT1/OUT2). Modul tidak punya pin ENA/ENB (enable aktif permanen). | GPIO 32→IN3, GPIO 33→IN4. Firmware tidak diubah |
| servo_step / servo_us | Gagal | 4 (29 Nov) + 4 (1 Des) | Servo SG90/FS90R 360 ditancap ke header G-V-S D13 di shield. Rel V shield tidak diberi daya (jack DC shield kosong), jadi servo tidak dapat tegangan. Setelah V dipindah ke OUT+ LM2596: servo berdengung tapi tidak berputar, termasuk dengan pulsa penuh 1000/2000 µs. Tes daya dari pin VIN/5V shield: tidak ada suara (pin itu juga tidak bertegangan). | V servo ke OUT+ LM2596. Ditambah perintah `servo_us <us> [ms]` untuk kalibrasi |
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
| `API_BASE_URL` | `http://10.152.95.134:5000/api` (1 Des). Hotspot `Coba` memberi IP baru setiap tersambung ulang (sudah berganti 3 kali), jadi cek ulang dengan `ipconfig` sebelum dipakai. | `src/config.h` |
| `API_DEVICE_KEY` | Salin dari `DEVICE_API_KEY` di `backend/.env` (dibuat saat tes, file di-ignore git) | `src/config.h` |
| `platform` | `espressif32@6.9.0`. Tanpa versi, laptop ini memakai platform 8.0.0 yang gagal build (toolchain tidak cocok). Firmware utama memakai `analogWriteResolution(8)` dengan 1 argumen, dan itu hanya cocok dengan core 2.x. | `platformio.ini` |

Catatan: `moveForward()` dan fungsi gerak lain di firmware utama tidak berjalan kalau Wi-Fi tidak tersambung.

## 4. Masalah yang masih terbuka

1. ~~Motor pel tidak berputar.~~ Selesai 1 Des: GPIO dipindah ke IN3/IN4.
2. **Servo berdengung tapi tidak berputar.** Sinyal D13 sudah sampai ke servo. Penyebab tinggal dua: output 5 V LM2596 lemah, atau servo rusak. Langkah berikutnya: ukur tegangan OUT+ LM2596 saat servo diperintah (harus sekitar 5,0 V), atau coba servo pengganti. Pin V di header shield tidak bisa dipakai untuk servo selama jack DC shield kosong.
3. **Backend belum dites.** Isi `DATABASE_URL` di `backend/.env`, jalankan Flask di `0.0.0.0:5000`, izinkan Python di Windows Firewall (jaringan Private), dan pastikan perangkat `ESP32_MAIN_01` ada dan aktif di tabel `devices` (kalau tidak, hasilnya 404). Lalu kirim `status` lewat `serial_tool.py` dan cari `BACKEND=ON`.
4. **Kabel balance BMS** (4,2 V dan 8,4 V ke B1/B2) belum disambung. Jangan cas baterai sebelum disambung.
5. **Sekring** belum ada di jalur 12 V.
6. **Pembagi tegangan baterai** belum tersambung (GPIO 34 terbaca 0,14 V, mengambang). Nilai R1/R2 belum pasti.
7. **Belum ada multimeter.** Tegangan output LM2596 (target 5,0 V) belum terverifikasi.
8. **VIN ESP32 dicabut dari LM2596.** Sambungkan kembali hanya kalau USB tidak dicolok, supaya tidak ada dua sumber 5 V.
9. **Pompa, float switch, dan ESP32-CAM** belum dites.

## 5. Lanjutan 1 Desember 2026 (sesi 2)

**Temuan penting: output LM2596 terukur 10 V, bukan 5 V.** Inilah penyebab servo berdengung tapi tidak berputar (SG90/FS90R maksimal sekitar 6 V). Logika BTS7960, yang tadinya menerima daya dari LM2596, juga sempat menerima 10 V. LM2596 sekarang **dilepas dari semua beban** sampai disetel ulang ke 5,0 V dengan multimeter.

Susunan daya saat tes ini:
- Saklar baterai ON: 12 V ke B+ kedua BTS7960 dan L298N.
- VCC logika BTS7960 dari pin 5V shield. Shield mendapat daya dari USB laptop lewat DevKit, tanpa charger.
- Output LM2596 tidak tersambung ke apa pun.

| Fungsi | Durasi | Hasil |
|---|---|---|
| maju | 5 s | Berhasil, keempat roda maju |
| mundur | 5 s | Berhasil, keempat roda mundur |
| kiri | 2 s | Berhasil, kiri mundur dan kanan maju |
| kanan | 2 s | Berhasil, kiri maju dan kanan mundur |
| pel_on | sekitar 10 s (2 × 5 s) | Berhasil, berputar lalu berhenti sendiri |

Servo:
- Servo sehat: berputar normal di servo tester.
- `servo_cek` membuktikan firmware mengeluarkan pulsa yang benar di pad GPIO13 dan GPIO4 (high 1499 µs, low 18500 µs, 50 Hz).
- DevKit 30 pin terpasang sejajar di shield.
- Tes di header D4 sudah dijalankan, tapi hasilnya belum dilaporkan.

Perintah baru di firmware uji: `servo_us <us> [ms]`, `servo_cek`, `servo_pin 4|13`. Saat boot, servo kembali ke `SERVO_PIN` (13).

Yang masih harus dilakukan:
1. Setel LM2596 ke 5,0 V dengan multimeter **sebelum** menyambungkan lagi beban apa pun (logika BTS, servo, pompa, ESP32-CAM, VIN).
2. Tes ulang servo dengan daya 5 V yang benar.
3. Cek apakah BTS7960 masih normal setelah sempat menerima 10 V. Tes gerak hari ini lancar.

## 6. Pompa (1 Desember 2026, sesi 3)

- **Masalah awal:** pompa menyala sendiri begitu saklar ON, termasuk saat ESP32 hidup dan GPIO23 LOW.
- **Hasil ukur:** gate MOSFET IRLZ44N terbaca 1–3 V, padahal pad GPIO23 terbaca LOW. Pin S header 23 juga bertegangan setengah, ciri titik yang mengambang. Kemungkinan jalur dari header 23 shield ke GPIO23 tidak tersambung, dan resistor pull-down gate belum ada.
- **Perbaikan:** MOSFET diganti modul relay SRD-05VDC dengan jumper **H** (aktif HIGH). DC+ dan DC− relay ke OUT+/OUT− LM2596 (5 V), IN ke GPIO23. Pompa di COM–NO.
- **Hasil:** saat saklar ON, pompa diam. Perintah `pompa 1000` membuat relay klik, pompa menyala, lalu mati sendiri. Firmware tidak perlu diubah, karena logika pompa sudah aktif HIGH.
- **LM2596 sudah disetel ulang ke 4,9–5,1 V** (sebelumnya 10 V).
- **Belum dicek:** continuity header 23 dan 13 shield ke kaki DevKit (tes `pin_all` dihentikan sebelum diukur). Perintah `pin_all 0|1 [detik]` tersedia untuk tes ini, **dan hanya boleh dipakai dengan saklar baterai OFF**.

## 7. Servo (1 Desember 2026, sesi 3)

- Sinyal servo dipindah ke header **4** (`servo_pin 4`, hanya berlaku sampai ESP32 reboot. Default tetap `SERVO_PIN` 13).
- Daya servo dari OUT+ LM2596 terukur sekitar 5 V di kabel merah–coklat servo.
- Saat `pin_all 1`, pin S header 4 dan kabel oranye servo terbaca sekitar 3,3 V, jadi sinyal sampai ke servo.
- Servo tetap diam tanpa suara pada 2000/1000 µs. Servo sehat, karena berputar di servo tester yang memakai sinyal 5 V.
- **Dugaan penyebab:** level sinyal 3,3 V di bawah ambang servo ini (sekitar 70% × 5 V ≈ 3,5 V).
- **Solusi (belum dilakukan):** modul level shifter 3,3→5 V (BSS138), transistor NPN pembalik sinyal (firmware perlu opsi pembalik), atau servo yang menerima 3,3 V.
- Catatan: ESP32 sempat tidak merespons `stop` setelah `pin_all`. Setelah di-reset, normal kembali.
