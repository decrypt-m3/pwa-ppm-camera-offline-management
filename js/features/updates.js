/* Service worker updates: opt-in activation protects unsaved selections. */
async function setupAppUpdates() {
    const bell = getElement('updateBell'), dialog = getElement('updateDialog');
    const status = getElement('updateStatus'), badge = getElement('updateBadge');
    const apply = getElement('applyUpdate'), check = getElement('checkUpdate');
    let registration, applying = false, announced = null;
    const versionInfo = getElement("versionInfo");
    bell.onclick = () => dialog.showModal();
    getElement('closeUpdates').onclick = () => dialog.close();
    getElement('enableAlerts').onclick = async () => {
        if (!('Notification' in window)) { status.textContent = 'Device alerts are not supported here. In-app notifications remain available.'; return; }
        try { const permission = await Notification.requestPermission(); showToast(permission === 'granted' ? 'Device alerts enabled.' : 'Device alerts not enabled.'); } catch { showToast('Device alerts unavailable.'); }
    };
    function available() {
        if (!registration.waiting || !navigator.serviceWorker.controller) return;
        badge.hidden = false; apply.hidden = false;
        status.textContent = 'A new app update is ready. Save your cleaning work before installing.';
        if (announced === registration.waiting) return;
        announced = registration.waiting;
        showToast('App update available. Open Notifications.');
        if ('Notification' in window && Notification.permission === 'granted') {
            registration.showNotification('PPM Camera Management', {body:'An app update is ready. Open the app to install it.',tag:'ppm-update',icon:'./assets/icons/icon-192.png'}).catch(console.warn);
        }
    }
    registration = await navigator.serviceWorker.register('./service-worker.js', {updateViaCache:'none'});
    function watch() { const worker = registration.installing; if (worker) worker.addEventListener('statechange', () => { if (worker.state === 'installed') available(); }); }
    registration.addEventListener('updatefound', watch); watch(); available();
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (applying) location.reload(); });
    apply.onclick = async () => {
        if (!registration.waiting) return;
        if (!await appConfirm('Installing reloads the app. Unsaved checklist selections will be lost. Have you saved your work?', 'Install update?')) return;
        applying = true; apply.disabled = true; registration.waiting.postMessage('SKIP_WAITING');
        setTimeout(()=>{if(applying){apply.disabled=false;status.textContent="If installation is still pending, close other app tabs and reopen.";}},15000);
    };
    async function checkNow(manual = false) {
        if (!navigator.onLine) { if (manual && !registration.waiting) status.textContent = 'Offline. Connect to the internet to check for updates.'; return; }
        try { const response = await fetch("./version.json?t=" + Date.now(), {cache:"no-store"}); if(response.ok){const latest=await response.json();versionInfo.textContent="Installed: v20 · Published: "+latest.version;} } catch {}
        try { await registration.update(); available(); if (manual && !registration.waiting) status.textContent = registration.installing ? 'Checking and preparing update…' : 'No waiting update. If published version differs, retry shortly.'; }
        catch { if (manual && !registration.waiting) status.textContent = 'Could not check for updates. Try again later.'; }
    }
    getElement('repairCache').onclick = async () => {
        if(!navigator.onLine) return showToast('Connect to the internet first.');
        if(!await appConfirm('Repair downloads application files again. Save unsaved work first. Saved records are not deleted.', 'Repair app cache?')) return;
        try {
            const response=await fetch('./version.json?t='+Date.now(),{cache:'no-store'}); if(!response.ok) throw Error('Server unavailable');
            await registration.update();
            if(registration.waiting){applying=true;registration.waiting.postMessage('SKIP_WAITING');return;}
            if(registration.installing){status.textContent='Update preparing. Wait for Install update.';return;}
            // Refill the current cache before reloading; never delete IndexedDB.
            const published=await response.json(); if(published.version !== 'v20'){status.textContent='New version published. Check for updates again shortly.';return;}
            const cache=await caches.open('ppm-camera-v20');
            const keys=await cache.keys();
            if(!keys.length) throw Error('No cached resources');
            await cache.addAll(keys.map(r=>new Request(r,{cache:'reload'})));
            location.reload();
        } catch(e){status.textContent='Repair failed. Existing saved records remain unchanged. Try again online.';}
    };
    check.onclick = () => checkNow(true);
    window.addEventListener('online', () => checkNow());
    document.addEventListener('visibilitychange', () => { if (!document.hidden) checkNow(); });
    setInterval(() => checkNow(), 300000);
    checkNow();
}
