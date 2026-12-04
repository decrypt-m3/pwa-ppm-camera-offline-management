// Set to your deployed HTTPS Worker URL before publishing.
const PPM_PUSH_URL = 'https://ppm-push-service.renren-mark1218.workers.dev';
function setupBackgroundPush(registration) {
 const status=getElement('pushStatus'), enable=getElement('enablePush'), disable=getElement('disablePush');
 const supported=!!(registration.pushManager && 'Notification' in window);
 async function refresh(){const sub=supported?await registration.pushManager.getSubscription():null;status.textContent=!PPM_PUSH_URL?'Background push not configured by administrator.':!supported?'Background push unavailable in this browser.':sub?'Browser subscription exists; use Enable to register or retry.':'Background push not enabled.';enable.disabled=!PPM_PUSH_URL||!supported;disable.disabled=!sub;}
 async function request(path,options){const r=await fetch(PPM_PUSH_URL.replace(/\/$/,'')+path,options);if(!r.ok)throw Error('Push service returned '+r.status);return r.json();}
 enable.onclick=async()=>{try{if(await Notification.requestPermission()!=='granted')throw Error('Permission not granted');const {publicKey}=await request('/config');if(!publicKey)throw Error('Missing public key');const b64=publicKey.replace(/-/g,'+').replace(/_/g,'/');const key=Uint8Array.from(atob(b64.padEnd(Math.ceil(b64.length/4)*4,'=')),c=>c.charCodeAt(0));let sub=await registration.pushManager.getSubscription();if(!sub)sub=await registration.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:key});await request('/subscribe',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(sub)});await refresh();status.textContent='Background update alerts registered.';}catch(e){status.textContent='Could not enable background alerts: '+e.message;}};
 disable.onclick=async()=>{try{const sub=await registration.pushManager.getSubscription();if(sub){await sub.unsubscribe();if(PPM_PUSH_URL)await request('/subscribe',{method:'DELETE',headers:{'Content-Type':'application/json'},body:JSON.stringify(sub)});}await refresh();}catch(e){status.textContent='Disable result: '+e.message;}};
 refresh().catch(e=>status.textContent=e.message);
}
