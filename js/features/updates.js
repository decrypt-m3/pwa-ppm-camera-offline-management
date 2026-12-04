/* Service worker updates: opt-in activation protects unsaved selections. */
async function setupAppUpdates() {
    const bell = getElement('updateBell'), dialog = getElement('updateDialog');
    const status = getElement('updateStatus'), badge = getElement('updateBadge');
    const apply = getElement('applyUpdate'), check = getElement('checkUpdate');
    let registration, applying = false, announced = null;
    const versionInfo = getElement("versionInfo");
    const permissionLabel = getElement('alertPermission'), alertResult = getElement('alertResult');
    function refreshPermission() {
        const permission = 'Notification' in window ? Notification.permission : 'unsupported';
        permissionLabel.textContent = 'Device notifications: ' + ({granted:'Allowed',denied:'Blocked — enable in browser/device settings',default:'Not yet allowed',unsupported:'Not supported in this browser mode'}[permission] || permission);
        return permission;
    }
    async function sendDeviceAlert(test = false) {
        if (refreshPermission() !== 'granted') return false;
        try {
            if (!registration || !registration.active) throw Error('Service worker not active. Reopen the app and retry.');
            await registration.showNotification(test ? 'PPM notification test' : 'PPM Camera Management update', {
                body: test ? 'Device notifications are working for PPM Camera Management.' : 'A new app version is ready. Open the app to install it.',
                tag: test ? 'ppm-test' : 'ppm-update', icon: new URL('./assets/icons/icon-192.png', registration.scope).href,
                data: {url: registration.scope}
            });
            alertResult.textContent = test ? 'Test submitted. Check your device notification panel.' : 'Update alert submitted to your device.';
            return true;
        } catch (error) {
            alertResult.textContent = 'Device notification failed: ' + (error.message || String(error));
            return false;
        }
    }
    let notifiedWorker = null, notifying = false;
    async function notifyWaiting() {
        const worker = registration && registration.waiting;
        if (!worker || notifiedWorker === worker || notifying || refreshPermission() !== 'granted') return;
        notifying = true;
        try { if (await sendDeviceAlert()) notifiedWorker = worker; } finally { notifying = false; }
    }
    bell.onclick = () => { refreshPermission(); dialog.showModal(); };
    getElement('closeUpdates').onclick = () => dialog.close();
    getElement('enableAlerts').onclick = async () => {
        if (!('Notification' in window)) { refreshPermission(); return; }
        try {
            const permission = await Notification.requestPermission();
            refreshPermission();
            if (permission === 'granted') {
                if (registration && registration.waiting) await notifyWaiting();
                else await sendDeviceAlert(true);
            } else alertResult.textContent = 'Permission not granted. Check browser and operating system settings.';
        } catch (error) { alertResult.textContent = 'Permission request failed: ' + error.message; }
    };
    getElement('testAlerts').onclick = async () => {
        if (refreshPermission() !== 'granted') { alertResult.textContent = 'Enable device alerts first.'; return; }
        await sendDeviceAlert(true);
    };
    refreshPermission();
    function available() {
        if (!registration.waiting || !navigator.serviceWorker.controller) return;
        badge.hidden = false; apply.hidden = false;
        status.textContent = 'A new app update is ready. Save your cleaning work before installing.';
        if (announced !== registration.waiting) {
            announced = registration.waiting;
            showToast('App update available. Open Notifications.');
        }
        notifyWaiting();
    }
    registration = await navigator.serviceWorker.register('./service-worker.js', {updateViaCache:'none'});
    setupBackgroundPush(registration);
    navigator.serviceWorker.addEventListener("message", e => { if(e.data === "PPM_CHECK_UPDATE") checkNow(true); });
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
        try { const response = await fetch("./version.json?t=" + Date.now(), {cache:"no-store"}); if(response.ok){const latest=await response.json();versionInfo.textContent="Installed: v25 · Published: "+latest.version;} } catch {}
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
            const published=await response.json(); if(published.version !== 'v25'){status.textContent='New version published. Check for updates again shortly.';return;}
            const cache=await caches.open('ppm-camera-v25');
            const keys=await cache.keys();
            if(!keys.length) throw Error('No cached resources');
            await cache.addAll(keys.map(r=>new Request(r,{cache:'reload'})));
            location.reload();
        } catch(e){status.textContent='Repair failed. Existing saved records remain unchanged. Try again online.';}
    };
    check.onclick = () => checkNow(true);
    window.addEventListener('online', () => checkNow());
    document.addEventListener('visibilitychange', () => { if (!document.hidden) { refreshPermission(); checkNow(); } });
    setInterval(() => checkNow(), 300000);
    checkNow();
}
