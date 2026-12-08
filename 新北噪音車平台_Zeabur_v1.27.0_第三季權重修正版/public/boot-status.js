// Keep startup failures visible without placing text behind the map.
(() => {
  const status=document.getElementById('startupStatus');
  const message=document.getElementById('startupMessage');
  const retry=document.getElementById('startupRetry');
  let complete=false;
  function fail(text){
    if(complete)return;
    status.hidden=false;status.dataset.state='error';message.textContent=text;
    retry.hidden=false;
  }
  retry.onclick=()=>window.location.reload();
  window.addEventListener('error',event=>{
    if(!complete&&event.error)fail('地圖尚未完成載入，請按「重新載入」。若仍無法顯示，請確認已使用完整封包。');
  });
  const timer=setTimeout(()=>fail('地圖載入時間較長，請檢查頁面是否完整下載，或按「重新載入」。'),15000);
  window.ntpcBoot={ready(warnings=[]){
    complete=true;clearTimeout(timer);document.documentElement.dataset.appReady='true';
    if(warnings.length){status.hidden=false;status.dataset.state='warning';message.textContent=[...new Set(warnings)].join(' ');retry.hidden=true;}
    else status.hidden=true;
  }};
})();
