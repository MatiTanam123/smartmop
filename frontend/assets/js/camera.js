
/*
 * SMARTMOP - camera.js
 *
 * ESP32-CAM -> WiFi -> Website
 * Live MJPEG streaming + hasil inferensi YOLO dari Flask latest-frame API.
 */

(function (SM) {
  "use strict";

  const $ = (id) => document.getElementById(id);

  // =====================================
  // CONFIGURATION
  // =====================================

  const CONFIG = {
    deviceCode: "ESP32_CAM_01",

    // Fallback IP jika cameraIP belum diisi
    defaultCameraIP: "192.168.1.100",

    streamPath: "/stream",

    reconnectDelay: 3000,

    reconnectMax: 10000
  };

  let reconnectTimer = null;
  let retryDelay = CONFIG.reconnectDelay;

  let connected = false;
  let started = false;

  let streamUrl = "";
  let detectionPoll = null;

  // =====================================
  // SETTINGS
  // =====================================

  function getCameraIP() {

    const settings = SM.settings
      ? SM.settings()
      : {};

    return String(
      settings.cameraIP ||
      CONFIG.defaultCameraIP
    ).trim();
  }

  function buildStreamUrl() {

    const ip = getCameraIP();

    if (/^https?:\/\//i.test(ip)) {

      const url = new URL(ip);

      if (!url.pathname || url.pathname === "/") {
        url.pathname = CONFIG.streamPath;
      }

      return url.href;
    }

    return `http://${ip.replace(/\/+$/, "")}${CONFIG.streamPath}`;
  }

  // =====================================
  // UI HELPERS
  // =====================================

  function setText(id, value) {

    const el = $(id);

    if (el) {
      el.textContent = value;
    }
  }

  function setStatus(status, message) {

    setText("camInfo", message);

    setText(
      "cameraStatus",
      status === "online"
        ? "Online"
        : status === "offline"
        ? "Offline"
        : "Menghubungkan..."
    );

    const el = $("cameraStatus");

    if (el) {

      el.classList.remove(
        "online",
        "offline",
        "loading"
      );

      el.classList.add(status);
    }

    if (document.body?.dataset.page === "live-camera") SM.setOnline?.(status === "online");
  }

  // =====================================
  // CAMERA ELEMENT
  // =====================================

  function getCameraElement() {

    const feed = $("mainFeed");

    if (!feed) return null;

    let img = $("cameraLiveStream");

    if (!img) {

      img = document.createElement("img");

      img.id = "cameraLiveStream";

      img.className = "stream";

      img.alt = "SMARTMOP Live Camera";

      img.style.width = "100%";

      img.style.height = "100%";

      img.style.objectFit = "contain";

      img.style.display = "block";

      img.crossOrigin = "anonymous";

      feed.prepend(img);
    }

    return img;
  }

  // =====================================
  // PLACEHOLDER
  // =====================================

  function showPlaceholder(message) {

    const feed = $("mainFeed");

    if (!feed) return;

    let placeholder = $("cameraPlaceholder");

    if (!placeholder) {

      placeholder = document.createElement("div");

      placeholder.id = "cameraPlaceholder";

      placeholder.className = "camera-placeholder";

      feed.appendChild(placeholder);
    }

    placeholder.textContent = message;

    placeholder.hidden = false;
  }

  function hidePlaceholder() {

    const el = $("cameraPlaceholder");

    if (el) {
      el.hidden = true;
    }
  }

  // =====================================
  // DETECTION UI
  // =====================================

  function resetDetection() {

    setText(
      "cameraDetection",
      "Menunggu hasil YOLO dari backend"
    );

    setText(
      "cameraConfidence",
      "-"
    );

    setText(
      "cameraInference",
      "-"
    );

    setText(
      "cameraModel",
      "Menunggu model YOLO"
    );

    setText(
      "cameraCapturedAt",
      "-"
    );

    setText(
      "cameraResult",
      "Live camera aktif. Menunggu hasil inferensi dari Flask."
    );

    const result = $("cameraResult");

    if (result) {

      result.classList.remove(
        "detected",
        "clear"
      );
    }
  }

  // =====================================
  // STREAM CONNECTION
  // =====================================

  function connectCamera() {

    if (reconnectTimer) {

      clearTimeout(reconnectTimer);

      reconnectTimer = null;
    }

    const img = getCameraElement();

    if (!img) {

      console.error(
        "Element #mainFeed tidak ditemukan."
      );

      return;
    }

    streamUrl = buildStreamUrl();

    connected = false;

    setStatus(
      "loading",
      "Menghubungkan ke ESP32-CAM..."
    );

    showPlaceholder(
      "Menghubungkan ke Live Camera..."
    );

    // Event saat browser menerima frame pertama
    img.onload = function () {

      connected = true;

      retryDelay = CONFIG.reconnectDelay;

      hidePlaceholder();
      if ($("cameraSnapshot")) $("cameraSnapshot").hidden = true;

      setStatus(
        "online",
        "Live Camera ESP32-CAM berhasil terhubung."
      );

      console.log(
        "SMARTMOP Camera Connected:",
        streamUrl
      );
    };

    img.onerror = function () {

      connected = false;

      setStatus(
        "offline",
        "Gagal menghubungkan Live Camera ESP32-CAM."
      );

      showPlaceholder(
        "Kamera offline. Mencoba menghubungkan kembali..."
      );

      scheduleReconnect();

    };

    // Tambahkan parameter agar browser tidak memakai cache
    img.src =
      streamUrl +
      "?t=" +
      Date.now();
  }

  // =====================================
  // AUTO RECONNECT
  // =====================================

  function scheduleReconnect() {

    if (reconnectTimer || document.hidden) {
      return;
    }

    reconnectTimer = setTimeout(() => {

      reconnectTimer = null;

      connectCamera();

      retryDelay = Math.min(
        retryDelay * 1.5,
        CONFIG.reconnectMax
      );

    }, retryDelay);
  }

  // =====================================
  // TAKE PHOTO
  // =====================================

  function takePhoto() {

    const img = $("cameraLiveStream");

    if (!connected || !img) {

      SM.toast?.(
        "Kamera belum terhubung.",
        "warn"
      );

      return;
    }

    try {

      const canvas = document.createElement("canvas");

      canvas.width = img.naturalWidth;

      canvas.height = img.naturalHeight;

      const ctx = canvas.getContext("2d");

      ctx.drawImage(
        img,
        0,
        0,
        canvas.width,
        canvas.height
      );

      const link = document.createElement("a");

      link.download =
        `smartmop-${Date.now()}.jpg`;

      link.href = canvas.toDataURL("image/jpeg", 0.9);

      link.click();

      SM.toast?.(
        "Foto berhasil disimpan.",
        "success"
      );

    } catch (error) {

      console.error("Photo error:", error);

      SM.toast?.(
        "Tidak dapat mengambil foto. Periksa akses CORS kamera.",
        "error"
      );
    }
  }


  // Without a live MJPEG stream, show the last frame YOLO analysed so its boxes have something to sit on.
  function renderSnapshot(frame) {
    const feed = $("mainFeed");
    if (!feed) return;
    let snap = $("cameraSnapshot");
    if (connected || !frame.image_url) { if (snap) snap.hidden = true; return; }
    if (!snap) {
      snap = document.createElement("img");
      snap.id = "cameraSnapshot";
      snap.className = "camera-snapshot";
      snap.alt = "Frame terakhir yang dianalisis YOLO";
      feed.appendChild(snap);
    }
    if (snap.dataset.frame !== String(frame.frame_id)) {
      snap.src = frame.image_url;
      snap.dataset.frame = String(frame.frame_id);
    }
    snap.hidden = false;
  }

  function renderBoundingBoxes(frame) {
    const feed = $("mainFeed");
    if (!feed) return;
    let overlay = $("cameraBoxOverlay");
    if (!overlay) {
      overlay = document.createElement("div");
      overlay.id = "cameraBoxOverlay";
      overlay.style.cssText = "position:absolute;inset:0;pointer-events:none;overflow:hidden";
      feed.appendChild(overlay);
    }
    overlay.innerHTML = "";
    if (!frame.show_bbox) return;
    (Array.isArray(frame.detections) ? frame.detections : []).forEach(d => {
      const x = Math.max(0, Math.min(1, Number(d.bbox_x || 0)));
      const y = Math.max(0, Math.min(1, Number(d.bbox_y || 0)));
      const w = Math.max(0, Math.min(1 - x, Number(d.bbox_width || 0)));
      const h = Math.max(0, Math.min(1 - y, Number(d.bbox_height || 0)));
      if (!w || !h) return;
      const box = document.createElement("div");
      box.className = "camera-box";
      box.style.cssText = `position:absolute;left:${x*100}%;top:${y*100}%;width:${w*100}%;height:${h*100}%;border:2px solid #22c55e;box-sizing:border-box`;
      const label = document.createElement("span");
      label.textContent = `${d.class_name || "object"} ${(Number(d.confidence || 0)*100).toFixed(0)}%`;
      label.style.cssText = "position:absolute;left:-2px;top:-22px;background:#15803d;color:white;font:12px system-ui;padding:2px 5px;white-space:nowrap";
      box.appendChild(label);
      overlay.appendChild(box);
    });
  }

  async function loadLatestDetection() {
    try {
      const frame = await SM.getData("/camera/latest-frame?device_code=" + encodeURIComponent(CONFIG.deviceCode));
      const result = $("cameraResult");
      const list = $("detList");
      if (!frame) {
        if (result) result.textContent = "Belum ada frame yang diproses YOLO dari ESP32-CAM.";
        return;
      }
      const detections = Array.isArray(frame.detections) ? frame.detections : [];
      renderSnapshot(frame);
      renderBoundingBoxes(frame);
      const spill = detections.length > 0;
      const best = detections[0] || null;
      const confidence = best ? Math.round(Number(best.confidence || 0) * 100) : 0;
      if (result) {
        result.textContent = spill
          ? `Terdeteksi: ${best.class_name} (${confidence}%). Model ${frame.model_name || "YOLO"} · ${frame.inference_ms ?? "-"} ms.`
          : `Tidak ditemukan tumpahan pada frame terakhir. Model ${frame.model_name || "YOLO"} · ${frame.inference_ms ?? "-"} ms.`;
        result.className = spill ? "detected" : "clear";
      }
      if (list && document.body?.dataset.page === "live-camera") {
        list.innerHTML = detections.length ? detections.map(d => {
          const pct = Math.round(Number(d.confidence || 0) * 100);
          return `<article class="det"><div><h3>${String(d.class_name || "Deteksi").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]))}</h3><span class="pct">${pct}%</span><time>${SM.formatTime(d.detected_at)}</time></div><span class="badge ${d.decision_status === "accepted" ? "success" : "neutral"}">${d.decision_status === "accepted" ? "Diterima" : "Di bawah ambang"}</span></article>`;
        }).join("") : `<p class="empty">Tidak ada tumpahan pada frame terakhir · ${SM.formatTime(frame.captured_at)}</p>`;
      }
      setText("camInfo", `Frame YOLO terakhir: ${SM.formatTime(frame.captured_at)} · ${frame.model_name || "YOLO"} · ${frame.inference_ms ?? "-"} ms`);
      const stamp = document.querySelector("[data-stamp]");
      if (stamp) stamp.textContent = `AI frame: ${SM.formatTime(frame.captured_at)}`;
    } catch (error) {
      // Keep live stream independent from the AI result API; show explicit API state.
      const result = $("cameraResult");
      if (result) result.textContent = `Belum dapat mengambil hasil YOLO: ${error.message}`;
    }
  }

  // =====================================
  // BUTTONS
  // =====================================

  function setupButtons() {

    if ($("icoPhoto")) {
      $("icoPhoto").innerHTML = SM.icon("camera");
    }

    if ($("icoRec")) {
      $("icoRec").innerHTML = SM.icon("video");
    }

    if ($("icoFull")) {
      $("icoFull").innerHTML = SM.icon("expand");
    }

    $("btnPhoto")?.addEventListener(
      "click",
      takePhoto
    );

    // Recording belum diimplementasikan
    const recordButton = $("btnRec");

    if (recordButton) {

      recordButton.disabled = true;

      recordButton.title =
        "Fitur rekam video belum tersedia.";

      setText(
        "recLabel",
        "Rekam belum tersedia"
      );
    }

    $("btnHD")?.addEventListener(
      "click",
      () => {

        SM.toast?.(
          "Resolusi diatur melalui config.h ESP32-CAM.",
          "info"
        );
      }
    );

    $("btnFull")?.addEventListener(
      "click",
      () => {

        const feed = $("mainFeed");

        if (!feed) return;

        if (document.fullscreenElement) {

          document.exitFullscreen?.();

        } else {

          feed.requestFullscreen?.();
        }
      }
    );
  }

  // =====================================
  // START CAMERA
  // =====================================

  function start() {

    if (started || !$("mainFeed")) {
      return;
    }

    started = true;

    setupButtons();

    resetDetection();

    connectCamera();
    loadLatestDetection();
    detectionPoll = setInterval(loadLatestDetection, 3000);

    console.log(
      "SMARTMOP Live Camera initialized."
    );
  }

  // =====================================
  // PAGE VISIBILITY
  // =====================================

  document.addEventListener(
    "visibilitychange",
    () => {

      if (document.hidden) {

        if (reconnectTimer) {
          clearTimeout(reconnectTimer);
          reconnectTimer = null;
        }

        return;
      }

      if (!connected) {
        connectCamera();
      }
    }
  );

  // =====================================
  // CLEANUP
  // =====================================

  window.addEventListener(
    "beforeunload",
    () => {

      if (reconnectTimer) {
        clearTimeout(reconnectTimer);
      }
      if (detectionPoll) clearInterval(detectionPoll);

      const img = $("cameraLiveStream");

      if (img) {
        img.src = "";
      }
    }
  );

  document.addEventListener(
    "DOMContentLoaded",
    start
  );

})(window.SM);
