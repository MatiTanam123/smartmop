/* Kontrol robot memakai endpoint yang benar-benar tersedia pada Flask backend. */
(function(SM){
  const $=id=>document.getElementById(id);
  // Manual-only robot: automatic spill-following was dropped from scope.
  let activeSession=null;
  async function sendMove(direction){
    return SM.command("move",{direction},"ESP32_MAIN_01");
  }
  document.addEventListener("DOMContentLoaded",()=>{
    if(!$("dpad")) return;
    ["up","left","stop","right","down"].forEach(k=>{const b=document.querySelector(`.dpad .${k}`);if(b)b.innerHTML=SM.icon(k);});
    $("btnStart").innerHTML=SM.icon("play")+"Mulai Mengepel";
    $("btnStop").innerHTML=SM.icon("stop")+"Berhenti";
    if($("icoPump")) $("icoPump").innerHTML=SM.icon("drop")+"Pompa sabun";
    if($("icoMotor")) $("icoMotor").innerHTML=SM.icon("mop")+"Motor pel";
    $("dpad").addEventListener("click",async e=>{
      const b=e.target.closest("button"); if(!b)return;
      try{await sendMove(b.dataset.dir);SM.toast(`Perintah arah ${b.dataset.dir} masuk antrean.`,"success");}
      catch(err){SM.toast(`Perintah gagal: ${err.message}`,"error");}
    });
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
