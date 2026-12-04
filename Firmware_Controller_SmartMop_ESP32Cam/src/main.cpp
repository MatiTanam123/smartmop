#include <Arduino.h>
#include <WiFi.h>
#include <WiFiClientSecure.h>
#include <HTTPClient.h>
#include <ArduinoJson.h>
#include <cstring>
#include <cstdlib>
#include <esp_camera.h>
#include <esp_http_server.h>
#include "config.h"
#include "camera_pins.h"

static httpd_handle_t streamServer = nullptr;
static uint32_t lastUploadAt = 0;
static uint32_t lastHeartbeatAt = 0;
static uint32_t lastSettingsAt = 0;
static uint32_t lastWifiAttemptAt = 0;
static uint32_t uploadIntervalMs = UPLOAD_INTERVAL_MS;

static const char *STREAM_TYPE = "multipart/x-mixed-replace;boundary=frame";
static const char *STREAM_BOUNDARY = "\r\n--frame\r\n";
static const char *STREAM_PART = "Content-Type: image/jpeg\r\nContent-Length: %u\r\n\r\n";

static bool initCamera() {
    if (!psramFound()) {
        Serial.println("ERROR: PSRAM tidak ditemukan. Gunakan AI Thinker ESP32-CAM dengan PSRAM.");
        return false;
    }
    camera_config_t cfg = {};
    cfg.ledc_channel = LEDC_CHANNEL_0;
    cfg.ledc_timer = LEDC_TIMER_0;
    cfg.pin_d0 = Y2_GPIO_NUM; cfg.pin_d1 = Y3_GPIO_NUM;
    cfg.pin_d2 = Y4_GPIO_NUM; cfg.pin_d3 = Y5_GPIO_NUM;
    cfg.pin_d4 = Y6_GPIO_NUM; cfg.pin_d5 = Y7_GPIO_NUM;
    cfg.pin_d6 = Y8_GPIO_NUM; cfg.pin_d7 = Y9_GPIO_NUM;
    cfg.pin_xclk = XCLK_GPIO_NUM; cfg.pin_pclk = PCLK_GPIO_NUM;
    cfg.pin_vsync = VSYNC_GPIO_NUM; cfg.pin_href = HREF_GPIO_NUM;
    cfg.pin_sccb_sda = SIOD_GPIO_NUM; cfg.pin_sccb_scl = SIOC_GPIO_NUM;
    cfg.pin_pwdn = PWDN_GPIO_NUM; cfg.pin_reset = RESET_GPIO_NUM;
    cfg.xclk_freq_hz = 20000000;
    cfg.pixel_format = PIXFORMAT_JPEG;
    cfg.frame_size = CAMERA_FRAME_SIZE;
    cfg.jpeg_quality = CAMERA_JPEG_QUALITY;
    cfg.fb_count = CAMERA_FB_COUNT;
    cfg.grab_mode = CAMERA_GRAB_LATEST;
    cfg.fb_location = CAMERA_FB_IN_PSRAM;
    esp_err_t err = esp_camera_init(&cfg);
    if (err != ESP_OK) {
        Serial.printf("Inisialisasi kamera gagal: 0x%x\n", err);
        return false;
    }
    sensor_t *sensor = esp_camera_sensor_get();
    if (sensor) sensor->set_vflip(sensor, 0);
    return true;
}

static esp_err_t streamHandler(httpd_req_t *req) {
    esp_err_t result = httpd_resp_set_type(req, STREAM_TYPE);
    if (result != ESP_OK) return result;
    httpd_resp_set_hdr(req, "Access-Control-Allow-Origin", "*");
    httpd_resp_set_hdr(req, "Cache-Control", "no-store, no-cache, must-revalidate");
    char header[80];
    while (true) {
        camera_fb_t *fb = esp_camera_fb_get();
        if (!fb) return ESP_FAIL;
        result = httpd_resp_send_chunk(req, STREAM_BOUNDARY, strlen(STREAM_BOUNDARY));
        if (result == ESP_OK) {
            const size_t headerLen = snprintf(header, sizeof(header), STREAM_PART, fb->len);
            result = httpd_resp_send_chunk(req, header, headerLen);
        }
        if (result == ESP_OK) result = httpd_resp_send_chunk(req, reinterpret_cast<const char *>(fb->buf), fb->len);
        esp_camera_fb_return(fb);
        if (result != ESP_OK) break;
        vTaskDelay(pdMS_TO_TICKS(30));
    }
    return result;
}

static void startStreamServer() {
    httpd_config_t cfg = HTTPD_DEFAULT_CONFIG();
    cfg.server_port = STREAM_PORT;
    cfg.ctrl_port = 32768;
    cfg.max_uri_handlers = 2;
    if (httpd_start(&streamServer, &cfg) != ESP_OK) {
        Serial.println("Gagal memulai server stream.");
        return;
    }
    httpd_uri_t streamUri = {};
    streamUri.uri = "/stream";
    streamUri.method = HTTP_GET;
    streamUri.handler = streamHandler;
    httpd_register_uri_handler(streamServer, &streamUri);
    Serial.printf("MJPEG stream: http://%s/stream\n", WiFi.localIP().toString().c_str());
}

static WiFiClientSecure secureClient;

static bool postHeartbeat() {
    if (WiFi.status() != WL_CONNECTED) return false;
    HTTPClient http;
    http.setTimeout(HTTP_TIMEOUT_MS);
    if (!http.begin(secureClient, String(API_BASE_URL) + "/device/heartbeat")) return false;
    http.addHeader("Content-Type", "application/json");
    http.addHeader("X-Device-Key", API_DEVICE_KEY);
    String body = "{\"device_code\":\"" DEVICE_CODE "\",\"firmware_version\":\"" FIRMWARE_VERSION "\",\"ip_address\":\"" + WiFi.localIP().toString() + "\",\"wifi_rssi\":" + String(WiFi.RSSI()) + "}";
    int code = http.POST(body);
    http.end();
    Serial.printf("Heartbeat kamera HTTP %d\n", code);
    return code >= 200 && code < 300;
}

static bool uploadFrame() {
    if (WiFi.status() != WL_CONNECTED) return false;
    camera_fb_t *fb = esp_camera_fb_get();
    if (!fb) { Serial.println("Gagal mengambil frame untuk upload."); return false; }

    const String boundary = "----SmartMopBoundary7MA4YWxkTrZu0gW";
    String head = "--" + boundary + "\r\nContent-Disposition: form-data; name=\"device_code\"\r\n\r\n" DEVICE_CODE "\r\n";
    head += "--" + boundary + "\r\nContent-Disposition: form-data; name=\"image\"; filename=\"frame.jpg\"\r\nContent-Type: image/jpeg\r\n\r\n";
    const String tail = "\r\n--" + boundary + "--\r\n";
    const size_t total = head.length() + fb->len + tail.length();
    uint8_t *payload = static_cast<uint8_t *>(ps_malloc(total));
    if (!payload) {
        esp_camera_fb_return(fb);
        Serial.println("PSRAM tidak cukup untuk buffer upload.");
        return false;
    }
    size_t offset = 0;
    memcpy(payload + offset, head.c_str(), head.length()); offset += head.length();
    memcpy(payload + offset, fb->buf, fb->len); offset += fb->len;
    memcpy(payload + offset, tail.c_str(), tail.length());
    esp_camera_fb_return(fb);

    HTTPClient http;
    http.setTimeout(HTTP_TIMEOUT_MS);
    bool started = http.begin(secureClient, String(API_BASE_URL) + "/camera/upload");
    if (!started) { free(payload); return false; }
    http.addHeader("Content-Type", "multipart/form-data; boundary=" + boundary);
    http.addHeader("X-Device-Key", API_DEVICE_KEY);
    int code = http.POST(payload, total);
    String response = code > 0 ? http.getString() : "";
    http.end();
    free(payload);
    Serial.printf("Upload frame %u bytes, HTTP %d\n", (unsigned)total, code);
    if (code < 200 || code >= 300) Serial.println(response);
    return code >= 200 && code < 300;
}

static void syncCameraSettings() {
    if (WiFi.status() != WL_CONNECTED) return;
    HTTPClient http;
    http.setTimeout(HTTP_TIMEOUT_MS);
    if (!http.begin(secureClient, String(API_BASE_URL) + "/settings")) return;
    http.addHeader("X-Device-Key", API_DEVICE_KEY);
    int code = http.GET();
    if (code >= 200 && code < 300) {
        JsonDocument doc;
        if (deserializeJson(doc, http.getString()) == DeserializationError::Ok) {
            int seconds = doc["data"]["camera_interval_seconds"] | 3;
            seconds = constrain(seconds, 1, 60);
            uploadIntervalMs = (uint32_t)seconds * 1000UL;
            Serial.printf("Interval upload kamera: %d detik\n", seconds);
        }
    } else {
        Serial.printf("Gagal sinkron pengaturan kamera, HTTP %d\n", code);
    }
    http.end();
}

static void maintainWiFi() {
    if (WiFi.status() == WL_CONNECTED) return;
    if (millis() - lastWifiAttemptAt < 5000) return;
    lastWifiAttemptAt = millis();
    Serial.println("Wi-Fi terputus, mencoba menyambung kembali...");
    WiFi.reconnect();
}

void setup() {
    Serial.begin(SERIAL_BAUDRATE);
    delay(500);
    Serial.println("\nSMARTMOP ESP32-CAM - STREAM + YOLO UPLOAD");
    if (!initCamera()) while (true) delay(1000);
    secureClient.setInsecure();  // HTTPS tanpa verifikasi sertifikat (proyek kuliah)
    WiFi.mode(WIFI_STA);
    WiFi.setSleep(false);
    WiFi.begin(WIFI_SSID, WIFI_PASSWORD);
    Serial.print("Menghubungkan Wi-Fi");
    uint32_t start = millis();
    while (WiFi.status() != WL_CONNECTED && millis() - start < 25000) {
        delay(500); Serial.print(".");
    }
    Serial.println();
    if (WiFi.status() == WL_CONNECTED) {
        Serial.printf("Wi-Fi OK: %s\n", WiFi.localIP().toString().c_str());
        startStreamServer();
        syncCameraSettings();
        postHeartbeat();
    } else {
        Serial.println("Wi-Fi belum tersambung; firmware akan mencoba ulang.");
    }
}

void loop() {
    maintainWiFi();
    if (WiFi.status() == WL_CONNECTED) {
        const uint32_t now = millis();
        if (streamServer == nullptr) startStreamServer();
        if (now - lastSettingsAt >= 30000) {
            lastSettingsAt = now;
            syncCameraSettings();
        }
        if (now - lastHeartbeatAt >= HEARTBEAT_INTERVAL_MS) {
            lastHeartbeatAt = now;
            postHeartbeat();
        }
        if (now - lastUploadAt >= uploadIntervalMs) {
            lastUploadAt = now;
            uploadFrame();
        }
    }
    delay(10);
}
