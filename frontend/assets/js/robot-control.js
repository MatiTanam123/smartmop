/* Kontrol robot memakai endpoint yang benar-benar tersedia pada Flask backend. */
(function(SM){
  const $=id=>document.getElementById(id);
  // Manual-only robot: automatic spill-following was dropped from scope.
  let activeSession=null;

  // Real-time drive over WebSocket (/api/ws/control). A held button repeats its
  // command every 200 ms; the robot stops by itself ~600 ms after the last one.
  const DRIVE={maju:"forward",mundur:"backward",kiri:"left",kanan:"right",berhenti:"stop"};
  const KEYS={ArrowUp:"forward",ArrowDown:"backward",ArrowLeft:"left",ArrowRight:"right"};
  let ws=null, robotState="", held=null, repeatTimer=null, idleTimer=null, warnedOffline=false;
  function setDriveStatus(text){ const el=$("driveStatus"); if(el) el.textContent=text; }
  function openSocket(){
    if(ws && ws.readyState<=WebSocket.OPEN) return ws;
    ws=new WebSocket(SM.apiBase().replace(/^http/,"ws")+"/ws/control");
    setDriveStatus("Menyambungkan kontrol real-time…");
    ws.onmessage=e=>{
      robotState=e.data;
      setDriveStatus(robotState==="robot:online"?"Kontrol real-time aktif.":"Robot belum tersambung ke kontrol real-time.");
      if(robotState==="robot:offline" && held && !warnedOffline){ warnedOffline=true; SM.toast("Robot belum tersambung. Periksa ESP32 dan Wi-Fi-nya.","error"); }
    };
    ws.onclose=e=>{
      ws=null; robotState="";
      if(e.code===1008) adminOk=false;
      setDriveStatus(e.code===1008?"Login administrator diperlukan untuk menggerakkan robot.":"Kontrol real-time siaga.");
    };
    return ws;
  }
  function send(cmd){
    const s=openSocket();
    if(s.readyState===WebSocket.OPEN) s.send(cmd); else s.addEventListener("open",()=>s.send(cmd),{once:true});
    clearTimeout(idleTimer); idleTimer=setTimeout(()=>{ if(!held) ws?.close(); },20000);  // free the server thread
  }
  function press(cmd,button){
    if(!adminOk){ login(); return; }
    if(cmd==="stop"){ release(); send("stop"); return; }
    if(held===cmd) return;
    release(false);
    held=cmd; warnedOffline=false; button?.classList.add("held");
    send(cmd); repeatTimer=setInterval(()=>send(cmd),200);
  }
  function release(sendStop=true){
    if(!held) return;
    clearInterval(repeatTimer); held=null;
    document.querySelectorAll(".dpad .held").forEach(b=>b.classList.remove("held"));
    if(sendStop) send("stop");
  }
  // Checked up front so the first press does not wait for /auth/me.
  let adminOk=false;
  async function checkAdmin(){
    try{ const r=await fetch(SM.apiBase()+"/auth/me",{credentials:"include",cache:"no-store"}); adminOk=r.ok && !!(await r.json()).authenticated; }
    catch{ adminOk=false; }
  }
  function login(){
    SM.ensureAdmin().then(()=>{ adminOk=true; SM.toast("Tekan lagi tombol arah untuk menggerakkan robot.","success"); })
      .catch(err=>SM.toast(err.message,"error"));
  }
  document.addEventListener("DOMContentLoaded",()=>{
    if(!$("dpad")) return;
    ["up","left","stop","right","down"].forEach(k=>{const b=document.querySelector(`.dpad .${k}`);if(b)b.innerHTML=SM.icon(k);});
    $("btnStart").innerHTML=SM.icon("play")+"Mulai Mengepel";
    $("btnStop").innerHTML=SM.icon("stop")+"Berhenti";
    if($("icoPump")) $("icoPump").innerHTML=SM.icon("drop")+"Pompa sabun";
    if($("icoMotor")) $("icoMotor").innerHTML=SM.icon("mop")+"Motor pel";
    checkAdmin();
    setDriveStatus("Tahan tombol arah (atau tombol panah keyboard) untuk bergerak.");
    const dpad=$("dpad");
    dpad.addEventListener("pointerdown",e=>{
      const b=e.target.closest("button"); if(!b || e.button>0) return;
      e.preventDefault(); b.setPointerCapture(e.pointerId);
      press(DRIVE[b.dataset.dir],b);
    });
    ["pointerup","pointercancel","lostpointercapture"].forEach(t=>dpad.addEventListener(t,()=>release()));
    dpad.addEventListener("contextmenu",e=>e.preventDefault());  // long-press on phones
    // Keyboard activation (Enter/Space on a focused button): a short nudge.
    dpad.addEventListener("click",e=>{
      const b=e.target.closest("button"); if(!b || e.detail!==0) return;
      press(DRIVE[b.dataset.dir],b); setTimeout(()=>release(),300);
    });
    // Arrow keys only on the dedicated page, so they still scroll the dashboard.
    if(document.body.dataset.page==="kontrol-robot") document.addEventListener("keydown",e=>{
      const cmd=KEYS[e.key]; if(!cmd || e.target.closest("input,textarea,select,[contenteditable]")) return;
      e.preventDefault(); if(!e.repeat) press(cmd,document.querySelector(`.dpad [data-dir="${Object.keys(DRIVE).find(k=>DRIVE[k]===cmd)}"]`));
    });
    document.addEventListener("keyup",e=>{ if(KEYS[e.key] && KEYS[e.key]===held) release(); });
    window.addEventListener("blur",()=>release());
    document.addEventListener("visibilitychange",()=>{ if(document.hidden) release(); });
    $("btnStart").addEventListener("click",async()=>{
      try{
        const created=await SM.getData("/cleaning/start",{method:"POST",body:{operation_mode:"manual",device_code:"ESP32_MAIN_01"}});
        activeSession=created.session_id;
        await SM.command("clean_start",{action:"start"},"ESP32_MAIN_01",activeSession);
        SM.toast("Sesi dibuat dan perintah dikirim ke antrean robot.","success");
        SM.addLog("Perintah mulai mengepel dikirim.");
      }catch(err){SM.toast(`Gagal memulai pembersihan: ${err.message}`,"error");}
    });
    $("btnStop").addEventListener("click",async()=>{
      try{
        await SM.command("clean_stop",{action:"stop"},"ESP32_MAIN_01",activeSession);
        activeSession=null; SM.toast("Perintah berhenti dikirim ke robot.","success");
      }catch(err){SM.toast(`Gagal menghentikan robot: ${err.message}`,"error");}
    });
    $("swPump")?.addEventListener("change",async e=>{
      try{await SM.command("pump_set",{on:e.target.checked});SM.toast("Perintah pompa dikirim.");}
      catch(err){e.target.checked=!e.target.checked;SM.toast(err.message,"error");}
    });
    $("swMotor")?.addEventListener("change",async e=>{
      try{await SM.command("mop_motor_set",{on:e.target.checked});SM.toast("Perintah motor pel dikirim.");}
      catch(err){e.target.checked=!e.target.checked;SM.toast(err.message,"error");}
    });
  });
})(window.SM);
