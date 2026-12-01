"""Kirim satu perintah ke firmware uji SmartMop dan baca balasannya.

Contoh:
  python serial_tool.py COM9 --reset --seconds 25      (reset ESP32, baca status boot)
  python serial_tool.py COM9 "maju 2000" --seconds 4
  python serial_tool.py COM9 stop
"""
import argparse
import sys
import time

import serial


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("port")
    ap.add_argument("command", nargs="?", default="")
    ap.add_argument("--seconds", type=float, default=3.0)
    ap.add_argument("--reset", action="store_true", help="reset ESP32 lewat RTS sebelum membaca")
    ap.add_argument("--repeat", type=int, default=1, help="kirim perintah N kali dalam satu sesi port")
    ap.add_argument("--interval", type=float, default=0.8, help="jeda antar pengiriman ulang (detik)")
    args = ap.parse_args()
    # Byte acak saat ESP32 reboot tidak boleh membuat script crash di konsol cp1252.
    sys.stdout.reconfigure(errors="replace")

    ser = serial.Serial()
    ser.port = args.port
    ser.baudrate = 115200
    ser.timeout = 0.1
    # DTR/RTS dilepas sebelum open supaya membuka port tidak me-reset ESP32 atau masuk mode boot.
    ser.dtr = False
    ser.rts = False
    ser.open()
    try:
        if args.reset:
            ser.rts = True   # EN ditarik LOW
            time.sleep(0.2)
            ser.rts = False  # EN dilepas, ESP32 boot normal (IO0 tetap HIGH)
        else:
            time.sleep(0.2)
            ser.reset_input_buffer()
        sent = 0
        next_send = time.time()
        end = time.time() + args.seconds
        while time.time() < end or (args.command and sent < args.repeat):
            if args.command and sent < args.repeat and time.time() >= next_send:
                # Baris kosong dulu: membuang byte sisa di buffer ESP32 (firmware mengabaikan baris kosong).
                ser.write(("\n" + args.command.strip() + "\n").encode())
                ser.flush()
                sent += 1
                next_send = time.time() + args.interval
                end = max(end, time.time() + args.seconds)
            line = ser.readline()
            if line:
                sys.stdout.write(line.decode("utf-8", errors="replace").rstrip("\r\n") + "\n")
                sys.stdout.flush()
    finally:
        ser.close()
    return 0


if __name__ == "__main__":
    sys.exit(main())
