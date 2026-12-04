/* Service worker updates: opt-in activation protects unsaved selections. */
async function setupAppUpdates() {
    const bell = getElement('updateBell'), dialog = getElement('updateDialog');
    const status = getElement('updateStatus'), badge = getElement('updateBadge');
    const apply = getElement('applyUpdate'), check = getElement('checkUpdate');
    let registration, applying = false, announced = null;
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
    };
    async function checkNow(manual = false) {
        if (!navigator.onLine) { if (manual && !registration.waiting) status.textContent = 'Offline. Connect to the internet to check for updates.'; return; }
        try { await registration.update(); available(); if (manual && !registration.waiting) status.textContent = registration.installing ? 'Checking and preparing update…' : 'No updates available.'; }
        catch { if (manual && !registration.waiting) status.textContent = 'Could not check for updates. Try again later.'; }
    }
    check.onclick = () => checkNow(true);
    window.addEventListener('online', () => checkNow());
    document.addEventListener('visibilitychange', () => { if (!document.hidden) checkNow(); });
    setInterval(() => checkNow(), 300000);
    checkNow();
}
