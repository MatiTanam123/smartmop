// Firmware UJI SmartMop (ESP32 DevKit).
// Hanya untuk tes hardware lewat Serial 115200. Bukan firmware utama.
// Tidak ada pengaman baterai: bacaan baterai hanya ditampilkan.
// Pengaman dasar: setiap aktuator berhenti otomatis berbasis millis(), dan perintah "stop".

#include <Arduino.h>
#include <WiFi.h>
#include <HTTPClient.h>
#include <ArduinoJson.h>
#include "driver/gpio.h"
#include "soc/io_mux_reg.h"

#include "config.h"

// ------------------------------------------------------------
// Status runtime
// ------------------------------------------------------------
bool revKiri = MOTOR_KIRI_REVERSE_DIR;
bool revKanan = MOTOR_KANAN_REVERSE_DIR;

// active = false berarti aktuator itu mati.
struct Timer {
    bool active = false;
    uint32_t startedAt = 0;
    uint32_t durationMs = 0;
};
Timer rodaTimer, pelTimer, pompaTimer, servoTimer;

String lineBuffer;
uint8_t servoPin = SERVO_PIN;  // bisa dipindah dengan perintah servo_pin

// ------------------------------------------------------------
// Aktuator
// ------------------------------------------------------------
void startTimer(Timer &t, uint32_t ms) {
    t.active = true;
    t.startedAt = millis();
    t.durationMs = ms;
}

void setSide(uint8_t rpwm, uint8_t lpwm, uint8_t ren, uint8_t len, bool forward, bool reversed) {
    if (reversed) forward = !forward;
    digitalWrite(ren, HIGH);
    digitalWrite(len, HIGH);
    analogWrite(rpwm, forward ? MOTOR_SPEED_PWM : 0);
    analogWrite(lpwm, forward ? 0 : MOTOR_SPEED_PWM);
}

void stopSide(uint8_t rpwm, uint8_t lpwm, uint8_t ren, uint8_t len) {
    analogWrite(rpwm, 0);
    analogWrite(lpwm, 0);
    digitalWrite(ren, LOW);
    digitalWrite(len, LOW);
}

void driveWheels(bool kiriMaju, bool kananMaju) {
    setSide(MOTOR_KIRI_RPWM, MOTOR_KIRI_LPWM, MOTOR_KIRI_REN, MOTOR_KIRI_LEN, kiriMaju, revKiri);
    setSide(MOTOR_KANAN_RPWM, MOTOR_KANAN_LPWM, MOTOR_KANAN_REN, MOTOR_KANAN_LEN, kananMaju, revKanan);
}

void stopWheels() {
    stopSide(MOTOR_KIRI_RPWM, MOTOR_KIRI_LPWM, MOTOR_KIRI_REN, MOTOR_KIRI_LEN);
    stopSide(MOTOR_KANAN_RPWM, MOTOR_KANAN_LPWM, MOTOR_KANAN_REN, MOTOR_KANAN_LEN);
    rodaTimer.active = false;
}

void pelOff() {
    digitalWrite(MOTOR_PEL_IN1, LOW);
    digitalWrite(MOTOR_PEL_IN2, LOW);
    pelTimer.active = false;
}

void pompaOff() {
    digitalWrite(POMPA_PIN, LOW);
    pompaTimer.active = false;
}

uint32_t servoDuty(uint32_t us) {
    // 16-bit, periode 20000 us pada 50 Hz.
    return (us * ((1UL << SERVO_RESOLUTION) - 1)) / 20000UL;
}

void servoWriteUs(uint32_t us) {
    ledcWrite(SERVO_LEDC_CHANNEL, servoDuty(us));
}

void servoStop() {
    servoWriteUs(SERVO_STOP_US);
    servoTimer.active = false;
}

void stopAll() {
    stopWheels();
    pelOff();
    pompaOff();
    servoStop();
}

// Tes sambungan: semua pin output dibuat level statis supaya bisa diukur multimeter
// di sisi komponen. Hanya aman dengan saklar baterai OFF.
const uint8_t TEST_PINS[] = {MOTOR_KIRI_RPWM, MOTOR_KIRI_LPWM, MOTOR_KIRI_REN, MOTOR_KIRI_LEN,
                             MOTOR_KANAN_RPWM, MOTOR_KANAN_LPWM, MOTOR_KANAN_REN, MOTOR_KANAN_LEN,
                             MOTOR_PEL_IN1, MOTOR_PEL_IN2, POMPA_PIN, SERVO_PIN, 4};  // 4 = header servo alternatif
Timer pinTimer;

void pinAllSet(bool level) {
    stopAll();
    for (uint8_t p : TEST_PINS) {
        ledcDetachPin(p);  // lepas PWM/servo dari pin supaya digitalWrite berlaku
        pinMode(p, OUTPUT);
        digitalWrite(p, level ? HIGH : LOW);
    }
}

void pinAllRestore() {
    for (uint8_t p : TEST_PINS) digitalWrite(p, LOW);
    stopWheels();  // analogWrite memasang ulang PWM roda
    pelOff();
    pompaOff();
    ledcAttachPin(servoPin, SERVO_LEDC_CHANNEL);
    servoStop();
    pinTimer.active = false;
}

// Dipanggil tiap loop(): matikan aktuator yang waktunya habis.
void checkTimer(Timer &t, void (*off)(), const char *name) {
    if (t.active && millis() - t.startedAt >= t.durationMs) {
        off();
        Serial.printf("[AUTO] %s berhenti setelah %lu ms\n", name, (unsigned long)t.durationMs);
    }
}

// ------------------------------------------------------------
// Status
// ------------------------------------------------------------
int backendHeartbeat() {
    if (WiFi.status() != WL_CONNECTED) return -100;  // tidak dicoba

    JsonDocument doc;
    doc["device_code"] = DEVICE_CODE;
    doc["firmware_version"] = FIRMWARE_VERSION;
    doc["ip_address"] = WiFi.localIP().toString();
    doc["wifi_rssi"] = WiFi.RSSI();
    String body;
    serializeJson(doc, body);

    WiFiClient client;
    HTTPClient http;
    http.setTimeout(HTTP_TIMEOUT_MS);
    if (!http.begin(client, String(API_BASE_URL) + "/device/heartbeat")) return -1;
    http.addHeader("Content-Type", "application/json");
    http.addHeader("X-Device-Key", API_DEVICE_KEY);
    int code = http.POST(body);
    if (code > 0) {
        String resp = http.getString();
        resp.replace("\n", " ");
        Serial.printf("[INFO] backend balas: %s\n", resp.substring(0, 200).c_str());
    }
    http.end();
    return code;
}

void printStatus() {
    Serial.println("[STATUS] ESP32=ON");

    if (WiFi.status() == WL_CONNECTED) {
        Serial.printf("[STATUS] WIFI=ON ip=%s rssi=%d ssid=%s\n",
                      WiFi.localIP().toString().c_str(), WiFi.RSSI(), WIFI_SSID);
    } else {
        Serial.printf("[STATUS] WIFI=OFF ssid=%s status=%d\n", WIFI_SSID, (int)WiFi.status());
    }

    int code = backendHeartbeat();
    const char *state;
    const char *note;
    if (code == -100)               { state = "SKIP"; note = "wifi belum tersambung"; }
    else if (code == 200 || code == 201) { state = "ON"; note = "ok"; }
    else if (code == 401)           { state = "ERR"; note = "kunci X-Device-Key salah"; }
    else if (code == 503)           { state = "ERR"; note = "DEVICE_API_KEY di backend/.env kosong"; }
    else if (code == 404)           { state = "ERR"; note = "device_code tidak ada di database"; }
    else if (code == 500)           { state = "ERR"; note = "error server (cek DATABASE_URL / log Flask)"; }
    else if (code < 0)              { state = "OFF"; note = "laptop tidak terjangkau (Flask mati / firewall / beda jaringan)"; }
    else                            { state = "ERR"; note = "kode lain"; }
    Serial.printf("[STATUS] BACKEND=%s http=%d url=%s (%s)\n", state, code, API_BASE_URL, note);

    uint32_t mvSum = 0;
    for (int i = 0; i < 10; i++) mvSum += analogReadMilliVolts(SENSOR_BATERAI_PIN);
    float adcV = mvSum / 10.0f / 1000.0f;
    float battV = adcV * (BATTERY_R1 + BATTERY_R2) / BATTERY_R2 * BATTERY_CALIBRATION;
    Serial.printf("[STATUS] BATTERY=READ v=%.2f adc=%.3f%s\n", battV, adcV,
                  adcV < 0.1f ? " (sensor belum tersambung?)" : "");

    int soap = digitalRead(SENSOR_SABUN_PIN);
    Serial.printf("[STATUS] SOAP=%s pin35=%s\n", soap == LOW ? "AVAILABLE" : "EMPTY",
                  soap == LOW ? "LOW" : "HIGH");

    Serial.printf("[STATUS] BTS_KIRI=READY rev=%d\n", revKiri);
    Serial.printf("[STATUS] BTS_KANAN=READY rev=%d\n", revKanan);
    Serial.println("[STATUS] L298N=READY");
    // Baca balik level pad GPIO23 untuk dibandingkan dengan ukuran multimeter di gate MOSFET.
    PIN_INPUT_ENABLE(GPIO_PIN_MUX_REG[POMPA_PIN]);
    Serial.printf("[STATUS] POMPA=READY pin23=%s active=%d\n",
                  digitalRead(POMPA_PIN) ? "HIGH" : "LOW", pompaTimer.active);
    Serial.println("[STATUS] SERVO=READY");
    Serial.println("[STATUS] END");
}

// ------------------------------------------------------------
// Perintah Serial
// ------------------------------------------------------------
// Ambil durasi dari argumen. Kosong = default. Di atas max = dipotong ke max.
bool parseMs(const String &arg, uint32_t def, uint32_t maxMs, uint32_t &out) {
    if (arg.length() == 0) { out = def; return true; }
    for (size_t i = 0; i < arg.length(); i++) if (!isDigit(arg[i])) return false;
    long v = arg.toInt();
    if (v <= 0) return false;
    out = (uint32_t)v > maxMs ? maxMs : (uint32_t)v;
    return true;
}

void handleCommand(String line) {
    line.trim();
    line.toLowerCase();
    if (line.length() == 0) return;

    int sp = line.indexOf(' ');
    String cmd = sp < 0 ? line : line.substring(0, sp);
    String rest = sp < 0 ? "" : line.substring(sp + 1);
    rest.trim();
    uint32_t ms;

    if (cmd == "stop") {
        if (pinTimer.active) pinAllRestore();
        stopAll();
        Serial.println("[OK] stop: semua aktuator mati");
    } else if (cmd == "status") {
        stopAll();  // HTTP bisa memblokir sampai 5 s, jadi aktuator dimatikan dulu.
        Serial.println("[OK] status (aktuator dimatikan dulu)");
        printStatus();
    } else if (cmd == "maju" || cmd == "mundur" || cmd == "kiri" || cmd == "kanan") {
        if (!parseMs(rest, DEFAULT_MOVE_MS, MAX_MOVE_MS, ms)) { Serial.println("[ERR] durasi tidak valid"); return; }
        bool kiriMaju = (cmd == "maju" || cmd == "kanan");
        bool kananMaju = (cmd == "maju" || cmd == "kiri");
        driveWheels(kiriMaju, kananMaju);
        startTimer(rodaTimer, ms);
        Serial.printf("[OK] %s %lu ms (kiri=%s kanan=%s rev_kiri=%d rev_kanan=%d)\n", cmd.c_str(),
                      (unsigned long)ms, kiriMaju ? "maju" : "mundur", kananMaju ? "maju" : "mundur",
                      revKiri, revKanan);
    } else if (cmd == "pel_on") {
        if (!parseMs(rest, DEFAULT_MOVE_MS, MAX_MOVE_MS, ms)) { Serial.println("[ERR] durasi tidak valid"); return; }
        digitalWrite(MOTOR_PEL_IN1, HIGH);
        digitalWrite(MOTOR_PEL_IN2, LOW);
        startTimer(pelTimer, ms);
        Serial.printf("[OK] pel_on %lu ms\n", (unsigned long)ms);
    } else if (cmd == "pel_off") {
        pelOff();
        Serial.println("[OK] pel_off");
    } else if (cmd == "pompa") {
        if (!parseMs(rest, DEFAULT_PUMP_MS, MAX_PUMP_MS, ms)) { Serial.println("[ERR] durasi tidak valid"); return; }
        digitalWrite(POMPA_PIN, HIGH);
        startTimer(pompaTimer, ms);
        Serial.printf("[OK] pompa %lu ms\n", (unsigned long)ms);
    } else if (cmd == "servo_step") {
        int sp2 = rest.indexOf(' ');
        String dir = sp2 < 0 ? rest : rest.substring(0, sp2);
        String msArg = sp2 < 0 ? "" : rest.substring(sp2 + 1);
        msArg.trim();
        if (dir.length() == 0) dir = "cw";
        if (dir != "cw" && dir != "ccw") { Serial.println("[ERR] arah harus cw atau ccw"); return; }
        if (!parseMs(msArg, DEFAULT_SERVO_MS, MAX_SERVO_MS, ms)) { Serial.println("[ERR] durasi tidak valid"); return; }
        servoWriteUs(dir == "cw" ? SERVO_CW_US : SERVO_CCW_US);
        startTimer(servoTimer, ms);
        Serial.printf("[OK] servo_step %s %lu ms\n", dir.c_str(), (unsigned long)ms);
    } else if (cmd == "servo_us") {
        // Kalibrasi servo: lebar pulsa bebas (500-2500 us), berhenti otomatis.
        int sp2 = rest.indexOf(' ');
        String usArg = sp2 < 0 ? rest : rest.substring(0, sp2);
        String msArg = sp2 < 0 ? "" : rest.substring(sp2 + 1);
        msArg.trim();
        long us = usArg.toInt();
        if (us < 500 || us > 2500) { Serial.println("[ERR] us harus 500-2500"); return; }
        if (!parseMs(msArg, DEFAULT_SERVO_MS, MAX_SERVO_MS, ms)) { Serial.println("[ERR] durasi tidak valid"); return; }
        servoWriteUs((uint32_t)us);
        startTimer(servoTimer, ms);
        Serial.printf("[OK] servo_us %ld us %lu ms\n", us, (unsigned long)ms);
    } else if (cmd == "servo_cek") {
        // Ukur pulsa di pad GPIO13 sendiri. Input buffer diaktifkan tanpa mengubah routing LEDC.
        PIN_INPUT_ENABLE(GPIO_PIN_MUX_REG[servoPin]);
        for (int i = 0; i < 5; i++) {
            unsigned long hi = pulseIn(servoPin, HIGH, 50000);
            unsigned long lo = pulseIn(servoPin, LOW, 50000);
            Serial.printf("[INFO] servo_cek high=%lu us low=%lu us\n", hi, lo);
        }
        Serial.println("[OK] servo_cek (harapan saat diam: high~1500, low~18500)");
    } else if (cmd == "servo_pin") {
        // Pindah sinyal servo untuk tes header shield. Hanya pin bebas: 4 atau 13.
        long p = rest.toInt();
        if (p != 4 && p != 13) { Serial.println("[ERR] servo_pin hanya 4 atau 13"); return; }
        servoStop();
        ledcDetachPin(servoPin);
        pinMode(servoPin, INPUT);
        servoPin = (uint8_t)p;
        ledcAttachPin(servoPin, SERVO_LEDC_CHANNEL);
        servoStop();
        Serial.printf("[OK] servo_pin=%d\n", servoPin);
    } else if (cmd == "pin_all") {
        int sp2 = rest.indexOf(' ');
        String lv = sp2 < 0 ? rest : rest.substring(0, sp2);
        String sArg = sp2 < 0 ? "" : rest.substring(sp2 + 1);
        sArg.trim();
        if (lv != "0" && lv != "1") { Serial.println("[ERR] pin_all 0|1 [detik]"); return; }
        uint32_t sec;
        if (!parseMs(sArg, 60, 120, sec)) { Serial.println("[ERR] detik tidak valid"); return; }
        pinAllSet(lv == "1");
        startTimer(pinTimer, sec * 1000UL);
        Serial.printf("[OK] pin_all=%s selama %lu s (25,26,18,19,27,14,21,22,32,33,23,13,4)\n",
                      lv.c_str(), (unsigned long)sec);
    } else if (cmd == "rev_kiri") {
        stopWheels();
        revKiri = !revKiri;
        Serial.printf("[OK] rev_kiri=%d (roda dihentikan)\n", revKiri);
    } else if (cmd == "rev_kanan") {
        stopWheels();
        revKanan = !revKanan;
        Serial.printf("[OK] rev_kanan=%d (roda dihentikan)\n", revKanan);
    } else {
        Serial.printf("[ERR] perintah tidak dikenal: %s\n", cmd.c_str());
        Serial.println("[INFO] perintah: status, maju/mundur/kiri/kanan [ms], pel_on [ms], pel_off, "
                       "pompa [ms], servo_step [cw|ccw] [ms], servo_us <us> [ms], servo_cek, servo_pin 4|13, stop, rev_kiri, rev_kanan");
    }
}

// ------------------------------------------------------------
// Setup dan loop
// ------------------------------------------------------------
void setup() {
    // Matikan semua output sedini mungkin.
    const uint8_t outPins[] = {MOTOR_KIRI_REN, MOTOR_KIRI_LEN, MOTOR_KANAN_REN, MOTOR_KANAN_LEN,
                               MOTOR_PEL_IN1, MOTOR_PEL_IN2, POMPA_PIN};
    for (uint8_t p : outPins) {
        digitalWrite(p, LOW);
        pinMode(p, OUTPUT);
    }

    Serial.begin(115200);
    delay(200);
    Serial.println();
    Serial.println("[BOOT] SmartMop firmware uji " FIRMWARE_VERSION);

    // Servo di kanal 0 (timer 0). analogWrite core 2.x memakai kanal 15 ke bawah, jadi tidak bentrok.
    if (ledcSetup(SERVO_LEDC_CHANNEL, SERVO_FREQUENCY, SERVO_RESOLUTION) == 0) {
        Serial.println("[ERR] servo LEDC gagal dipasang");
    }
    ledcAttachPin(servoPin, SERVO_LEDC_CHANNEL);
    servoStop();

    analogWriteResolution(MOTOR_PWM_RESOLUTION);
    analogWriteFrequency(MOTOR_PWM_FREQUENCY);
    stopWheels();  // analogWrite(...,0) memasang keempat pin PWM di 20 kHz
    pelOff();
    pompaOff();

    analogReadResolution(12);
    pinMode(SENSOR_BATERAI_PIN, INPUT);
    pinMode(SENSOR_SABUN_PIN, INPUT);  // GPIO35 tidak punya pull-up internal

    WiFi.mode(WIFI_STA);
    WiFi.begin(WIFI_SSID, WIFI_PASSWORD);
    Serial.printf("[INFO] menyambung Wi-Fi %s ...\n", WIFI_SSID);
    uint32_t t0 = millis();
    while (WiFi.status() != WL_CONNECTED && millis() - t0 < WIFI_CONNECT_TIMEOUT_MS) {
        delay(100);  // aman: semua aktuator masih mati di sini
    }

    printStatus();
    Serial.println("[READY] ketik perintah");
}

void loop() {
    checkTimer(rodaTimer, stopWheels, "roda");
    checkTimer(pelTimer, pelOff, "pel");
    checkTimer(pompaTimer, pompaOff, "pompa");
    checkTimer(servoTimer, servoStop, "servo");
    checkTimer(pinTimer, pinAllRestore, "pin_all");

    while (Serial.available()) {
        char c = Serial.read();
        if (c == '\n' || c == '\r') {
            if (lineBuffer.length()) handleCommand(lineBuffer);
            lineBuffer = "";
        } else if (lineBuffer.length() < 64) {
            lineBuffer += c;
        }
    }
}
