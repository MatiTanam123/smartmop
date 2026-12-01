/* SmartMop API client - diselaraskan dengan Flask backend */
window.SM = window.SM || {};
(function (SM) {
  const KEY = "smartmop.settings";
  SM.defaults = {
    namaRobot:"SmartMop-01", kecepatan:"Sedang",
    waktuPemotretan:"3", confidence:"0.65", pengulangan:"2", volumeSabun:"Sedang",
    ukuranModel:"640", bbox:true, simpanGambar:true, batasBaterai:"20",
    stopBaterai:true, notifWeb:true, notifSuara:true,
    notifBrowser:false, notifSpill:true, notifSelesai:true, notifError:true,
    notifBattery:true,
    ssid:"", serverIP:"", apiPort:"5000", apiPath:"/api", cameraIP:"", controllerIP:""
  };

  SM.settings = () => {
    try { return Object.assign({}, SM.defaults, JSON.parse(localStorage.getItem(KEY) || "{}")); }
    catch (_) { return Object.assign({}, SM.defaults); }
  };
  SM.saveSettings = (s) => localStorage.setItem(KEY, JSON.stringify(s));
  SM.apiBase = () => {
    const s = SM.settings();
    const prefix = (s.apiPath || "/api").trim().replace(/^\/*/, "/").replace(/\/+$/, "");
    const configured = String(s.serverIP || "").trim();
    const localHost = ["localhost", "127.0.0.1", ""].includes(location.hostname);

    // Recommended for Railway: save the complete HTTPS origin in Pengaturan,
    // for example https://smartmop-api.up.railway.app
    if (/^https?:\/\//i.test(configured)) {
      const parsed = new URL(configured);
      return `${parsed.origin}${prefix}`;
    }

    // Same-origin production: Flask serves the frontend and API on the same host/port.
    // Also when Flask serves this page locally: localhost vs 127.0.0.1 is cross-origin and breaks cookies/CORS.
    if (!configured && (!localHost || location.port === String(s.apiPort || "5000"))) return `${location.origin}${prefix}`;

    // Local development with a separate static server, or an explicitly configured host.
    const host = configured || "127.0.0.1";
    const protocol = location.protocol === "https:" && !localHost ? "https:" : "http:";
    // LocalStorage lama dapat berisi string "undefined" dari form versi sebelumnya.
    // Jangan pernah membentuk URL dengan port invalid; gunakan port Flask default.
    let port = String(s.apiPort ?? "5000").trim();
    if (!/^\d{1,5}$/.test(port) || Number(port) < 1 || Number(port) > 65535) {
      port = "5000";
    }
    const needsPort = !configured.includes(":") && port &&
      !((protocol === "https:" && port === "443") || (protocol === "http:" && port === "80"));
    return `${protocol}//${host}${needsPort ? `:${port}` : ""}${prefix}`;
  };
  SM.unwrap = (payload) => payload && Object.prototype.hasOwnProperty.call(payload, "data") ? payload.data : payload;

  let adminLoginPromise = null;
  SM.ensureAdmin = async () => {
    const status = await fetch(SM.apiBase() + "/auth/me", {credentials:"include", cache:"no-store"});
    const info = await status.json().catch(() => ({}));
    if (status.ok && info.authenticated) return true;
    if (adminLoginPromise) return adminLoginPromise;
    adminLoginPromise = (async () => {
      const credentials = await new Promise((resolve, reject) => {
        const dialog = document.createElement("dialog");
        dialog.style.cssText = "border:0;border-radius:16px;padding:24px;width:min(92vw,390px);box-shadow:0 20px 60px #0005;color:#172033";
        dialog.innerHTML = `<form id="smAdminLogin" style="display:grid;gap:12px;font:14px system-ui"><h2 style="margin:0">Login Administrator</h2><label>Username<input name="username" autocomplete="username" required style="display:block;box-sizing:border-box;width:100%;padding:11px;margin-top:5px;border:1px solid #cbd5e1;border-radius:8px"></label><label>Password<input name="password" type="password" autocomplete="current-password" required style="display:block;box-sizing:border-box;width:100%;padding:11px;margin-top:5px;border:1px solid #cbd5e1;border-radius:8px"></label><div style="display:flex;justify-content:flex-end;gap:8px"><button type="button" data-cancel style="padding:9px 14px">Batal</button><button type="submit" style="padding:9px 14px;background:#172033;color:white;border:0;border-radius:8px">Masuk</button></div></form>`;
        document.body.appendChild(dialog);
        const form = dialog.querySelector("form");
        const cleanup = () => { dialog.close(); dialog.remove(); };
        dialog.querySelector("[data-cancel]").addEventListener("click", () => { cleanup(); reject(new Error("Login dibatalkan.")); });
        form.addEventListener("submit", event => {
          event.preventDefault();
          const values = new FormData(form);
          const data = {username:String(values.get("username") || ""), password:String(values.get("password") || "")};
          cleanup(); resolve(data);
        });
        dialog.addEventListener("cancel", event => { event.preventDefault(); cleanup(); reject(new Error("Login dibatalkan.")); }, {once:true});
        dialog.showModal();
        form.querySelector("input[name=username]").focus();
      });
      const response = await fetch(SM.apiBase() + "/auth/login", {
        method:"POST", credentials:"include",
        headers:{"Content-Type":"application/json", "Accept":"application/json"},
        body:JSON.stringify(credentials), cache:"no-store"
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok || payload.success !== true) throw new Error(payload.message || "Login administrator gagal.");
      SM.toast("Login administrator berhasil.", "success");
      return true;
    })();
    try { return await adminLoginPromise; }
    finally { adminLoginPromise = null; }
  };

  SM.api = async (path, opt = {}) => {
    const method = String(opt.method || "GET").toUpperCase();
    const isWrite = !["GET", "HEAD", "OPTIONS"].includes(method);
    if (isWrite && !path.startsWith("/auth/")) await SM.ensureAdmin();
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), opt.timeout || 8000);
    let response;
    try {
      response = await fetch(SM.apiBase() + path, {
        method,
        credentials:"include",
        headers: Object.assign({ "Accept":"application/json" }, opt.body ? {"Content-Type":"application/json"} : {}, opt.headers || {}),
        body: opt.body === undefined ? undefined : JSON.stringify(opt.body),
        signal: controller.signal,
        cache: "no-store"
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok || payload.success === false) {
        const err = new Error(payload.message || `HTTP ${response.status}`);
        err.status = response.status; err.payload = payload; throw err;
      }
      SM.demo = false;
      SM.lastApiError = null;
      return payload;
    } catch (err) {
      SM.demo = true;
      SM.lastApiError = err;
      throw err;
    } finally { clearTimeout(timeout); }
  };
  SM.getData = async (path, opt) => SM.unwrap(await SM.api(path, opt));
  SM.command = (command_type, command_payload = {}, device_code = "ESP32_MAIN_01", session_id = null) =>
    SM.getData("/commands", {method:"POST", body:{device_code, session_id, command_type, command_payload}});
  SM.logoutAdmin = async () => SM.api("/auth/logout", {method:"POST", body:{}});

  const pad = n => String(n).padStart(2,"0");
  SM.formatTime = value => {
    if (!value) return "--:--:--";
    const d = new Date(value);
    return Number.isNaN(d.getTime()) ? String(value) : d.toLocaleTimeString("id-ID");
  };
  SM.formatDate = value => {
    if (!value) return "-";
    const d = new Date(value);
    return Number.isNaN(d.getTime()) ? String(value) : d.toLocaleDateString("id-ID");
  };
  SM.toast = (message, type="") => {
    let box = document.getElementById("toasts");
    if (!box) { box=document.createElement("div"); box.id="toasts"; box.className="toasts"; document.body.appendChild(box); }
    const item=document.createElement("div"); item.className=`toast ${type}`; item.textContent=message; box.appendChild(item);
    setTimeout(()=>item.remove(),4500);
  };
  SM.addLog = (message, type="info") => {
    document.dispatchEvent(new CustomEvent("sm:log-local",{detail:{message,type,created_at:new Date().toISOString()}}));
  };
  SM.setOnline = on => {
    const el=document.getElementById("onlineState");
    if (!el) return;
    el.classList.toggle("off",!on);
    if (el.lastElementChild) el.lastElementChild.textContent=on?"Online":"Offline";
  };
  SM.icon = SM.icon || (name => name);
  // Do not synthesize spill/mop images. Only actual image_url values are rendered.
  SM.feed = (_kind, _label="", size="") => `<div class="feed-placeholder ${size}">Gambar belum tersedia dari backend.</div>`;
})(window.SM);
