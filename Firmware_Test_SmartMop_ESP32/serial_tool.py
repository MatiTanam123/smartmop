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
    args = ap.parse_args()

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
        if args.command:
            ser.write((args.command.strip() + "\n").encode())
            ser.flush()
        end = time.time() + args.seconds
        while time.time() < end:
            line = ser.readline()
            if line:
                sys.stdout.write(line.decode("utf-8", errors="replace").rstrip("\r\n") + "\n")
                sys.stdout.flush()
    finally:
        ser.close()
    return 0


if __name__ == "__main__":
    sys.exit(main())
