// Only push subscriptions are sent to the Worker; cleaning records remain local.
const PPM_PUSH_URL = 'https://ppm-push-service.renren-mark1218.workers.dev';
function setupBackgroundPush(registration) {
 const status=getElement('pushStatus'), enable=getElement('enablePush'), disable=getElement('disablePush');
 const banner=getElement('notificationBanner'), bannerText=getElement('notificationBannerText'), bannerButton=getElement('bannerEnable');
 const supported=!!(registration.pushManager && 'Notification' in window);
 const preference='ppm-push-opt-out';
 let optedOut=localStorage.getItem(preference)==='1', busy=false, registered=false;
 function paint(message, active=false) {
   status.textContent=message; banner.hidden=active||!supported||optedOut;
   bannerText.textContent=message; enable.hidden=active||!supported; disable.hidden=!active&&!busy&&optedOut;
   disable.hidden=optedOut||!supported; enable.disabled=disable.disabled=bannerButton.disabled=busy;
   enable.textContent=bannerButton.textContent= supported&&Notification.permission==='denied'?'Notification settings help':'Enable notifications';
 }
 async function request(path,options){const r=await fetch(PPM_PUSH_URL+path,options);if(!r.ok)throw Error('Push service returned '+r.status);return r.json();}
 async function send(sub,method){return request('/subscribe',{method,headers:{'Content-Type':'application/json'},body:JSON.stringify(sub)});}
 async function sync(interactive=false){
   if(busy)return;
   if(!supported){paint('Notifications are not supported in this browser mode.');return;}
   if(interactive){optedOut=false;localStorage.removeItem(preference);}
   if(optedOut){paint('Notifications disabled.');return;}
   busy=true;
   try{
     if(interactive&&Notification.permission==='default')await Notification.requestPermission();
     if(Notification.permission==='denied'){registered=false;paint('Notifications blocked. Open your browser or device notification settings and allow notifications for PPM.');return;}
     if(Notification.permission!=='granted'){paint('Receive app updates even when the app is closed.');return;}
     let sub=await registration.pushManager.getSubscription();
     if(!navigator.onLine){paint(registered&&sub?'Notifications enabled.':'Connect to the internet to finish enabling notifications.',!!(registered&&sub));return;}
     if(!sub){const {publicKey}=await request('/config');if(!publicKey)throw Error('Missing public key');const b64=publicKey.replace(/-/g,'+').replace(/_/g,'/');const key=Uint8Array.from(atob(b64.padEnd(Math.ceil(b64.length/4)*4,'=')),c=>c.charCodeAt(0));sub=await registration.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:key});}
     await send(sub,'POST');registered=true;paint('Notifications enabled. You will receive app update alerts.',true);
   }catch(e){registered=false;paint('Notifications not ready. Tap Enable to retry, or reconnect to the internet.');console.warn('Push registration:',e);}
   finally{busy=false;enable.disabled=disable.disabled=bannerButton.disabled=false;}
 }
 enable.onclick=bannerButton.onclick=()=>sync(true);
 disable.onclick=async()=>{if(busy)return;busy=true;try{const sub=await registration.pushManager.getSubscription();if(sub){await sub.unsubscribe();try{await send(sub,'DELETE');}catch(e){console.warn('Remote subscription cleanup:',e);}}optedOut=true;localStorage.setItem(preference,'1');registered=false;paint('Notifications disabled.');}catch(e){paint('Could not disable notifications. Please retry.',registered);}finally{busy=false;enable.disabled=disable.disabled=bannerButton.disabled=false;}};
 window.addEventListener('online',()=>sync());
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)sync();});
 sync();
}
