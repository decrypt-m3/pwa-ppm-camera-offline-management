/* Service worker updates: opt-in activation protects unsaved selections. */
async function setupAppUpdates() {
    const bell = getElement('updateBell'), dialog = getElement('updateDialog');
    const status = getElement('updateStatus'), badge = getElement('updateBadge');
    const apply = getElement('applyUpdate'), check = getElement('checkUpdate');
    let registration, applying = false, announced = null, latestVersion = null, checking = false;
    const strip=getElement('updateProgress'), bar=getElement('updateProgressBar'), progressText=getElement('updateProgressText');
    const offer=getElement('updateOffer');
    const ring=getElement("bellProgress");
    const timing=getElement('updateTiming'), files=getElement('updateFiles'), completed=getElement('updateCompleted');
    let started=0, sample=null, phase='idle', targetVersion=null;
    const timingKey='ppm-update-timing';
    function duration(ms) { const sec=Math.max(0,Math.round(ms/1000)); return Math.floor(sec/60)+' min '+(sec%60)+' sec'; }
    function persistTiming() { try { localStorage.setItem(timingKey,JSON.stringify({started, targetVersion, activating:applying})); } catch {} }
    try { const previous=JSON.parse(localStorage.getItem(timingKey)||'null'); if(previous?.activating && previous.targetVersion==='v35.1' && previous.started){ completed.textContent='Updated to v35.1 · Completed in '+duration(Date.now()-previous.started); completed.hidden=false; localStorage.removeItem(timingKey); } } catch {} 
    function refreshTiming() {
        if(!started || phase==='idle') return;
        const elapsed=Date.now()-started;
        let text='Elapsed: '+duration(elapsed);
        if(phase==='download' && sample?.done>0 && sample.done<sample.total) {
            const remaining=(sample.total-sample.done)*(sample.received-started)/sample.done;
            text+=' · Est. '+duration(Math.max(0,remaining-(Date.now()-sample.received)))+' remaining';
        } else if(phase==='activate') text+=' · Waiting for browser';
        else if(phase==='ready') text='Download completed in '+duration(sample ? sample.received-started : elapsed);
        timing.textContent=text;
    }
    setInterval(refreshTiming,1000);
    function paintProgress(message, percent, ready=false) {
        if(!started) started=Date.now();
        phase=ready?'ready':message.startsWith('Activating')?'activate':message.startsWith('Downloading')?'download':'prepare';
        refreshTiming();
        strip.hidden=false; bar.hidden=false; progressText.textContent=message; ring.hidden=ready; ring.classList.toggle("spinning",percent==null); ring.style.setProperty("--progress",(percent??25)+"%"); bell.setAttribute("aria-label", "Notifications · "+message);
        if (percent == null) bar.removeAttribute('value'); else bar.value=percent;
    }
    function showOffer() {
        if (offer.open || (!registration.waiting && !registration.installing && (!latestVersion || latestVersion==='v35.1'))) return;
        getElement('updateOfferText').textContent='A new version '+(latestVersion && latestVersion!=='v35.1'?latestVersion+' ':'')+'is available. Continue working while it downloads. Restart only after saving your work.';
        if (!document.querySelector('dialog[open]')) offer.showModal();
        else showToast('Update available. Open Notifications to install.');
    }
    getElement('updateLater').onclick=()=>offer.close();
    getElement('updateAccept').onclick=()=>{offer.close(); if(registration.waiting) apply.click(); else {paintProgress('Preparing update…',null);checkNow(true);}};

    const versionInfo = getElement("versionInfo");
    function refreshPermission() { return 'Notification' in window ? Notification.permission : 'unsupported'; }
    async function sendDeviceAlert() {
        if (localStorage.getItem('ppm-push-opt-out')==='1' || refreshPermission() !== 'granted' || !registration?.active) return false;
        try {
            await registration.showNotification('PPM Camera Management update', {body:'A new app version is ready.',tag:'ppm-update',renotify:true,icon:new URL('./assets/icons/icon-192.png',registration.scope).href,data:{url:registration.scope}});
            return true;
        } catch(error) { console.warn('Update alert:',error); return false; }
    }
    let notifiedWorker = null, notifying = false;
    async function notifyWaiting() {
        const worker = registration && registration.waiting;
        if (!worker || notifiedWorker === worker || notifying || refreshPermission() !== 'granted') return;
        notifying = true;
        try { if (await sendDeviceAlert()) notifiedWorker = worker; } finally { notifying = false; }
    }
    bell.onclick = () => { refreshPermission(); dialog.showModal(); verifyOffline(); };
    getElement('closeUpdates').onclick = () => dialog.close();
    dialog.addEventListener('click', e => { if(e.target !== dialog) return; const r=dialog.getBoundingClientRect(); if(e.clientX<r.left || e.clientX>r.right || e.clientY<r.top || e.clientY>r.bottom) dialog.close(); });
    refreshPermission();
    function available() {
        if (!registration.waiting || !navigator.serviceWorker.controller) return;
        badge.hidden = false; apply.hidden = false;
        paintProgress("Ready to install",100,true);
        status.textContent = 'Save your work before restarting.';
        if (announced !== registration.waiting) {
            announced = registration.waiting;
            showToast('App update available. Open Notifications.');
        }
        notifyWaiting();
    }
    registration = await navigator.serviceWorker.register('./service-worker.js', {updateViaCache:'none'});
    setupBackgroundPush(registration, dialog);
    const offlinePanel = document.createElement("div");
    offlinePanel.className = "update-section";
    offlinePanel.innerHTML = '<strong>Offline files</strong><p role="status" id="offlineStatus">Checking…</p><progress id="offlineProgress" max="100" hidden></progress><p class="update-timing" id="offlineVerified"></p><p class="update-timing" id="offlineRepair"></p><div class="offline-actions"><button type="button" class="soft" id="verifyOfflineFiles">Verify</button><button type="button" class="soft" id="copyOfflineDiagnostics">Diagnostics</button></div>';
    versionInfo.closest(".update-section").before(offlinePanel);
    const offlineStatus = getElement("offlineStatus");
    const offlineProgress = getElement("offlineProgress");
    const offlineVerified = getElement("offlineVerified");
    const offlineRepair = getElement("offlineRepair");
    let lastStatus = null, lastRepair = null, verificationTimer;
    try { lastRepair = JSON.parse(localStorage.getItem("ppm-last-repair-v35.1") || "null"); } catch {}
    function paintLastRepair() {
        if (lastRepair) offlineRepair.textContent = "Last repair: " + lastRepair.recovered + "/" + lastRepair.missing + " files · " + (lastRepair.durationMs / 1000).toFixed(2) + " sec";
    }
    paintLastRepair();
    function verifyOffline(repair = navigator.onLine) {
        const worker = navigator.serviceWorker.controller;
        clearTimeout(verificationTimer);
        offlineProgress.hidden = true;
        if (!worker || worker !== registration.active) {
            offlineStatus.textContent = "Offline readiness not verified yet.";
            return;
        }
        offlineStatus.textContent = "Checking offline files…";
        worker.postMessage(repair ? "PPM_REPAIR_OFFLINE" : "PPM_VERIFY_OFFLINE");
        verificationTimer = setTimeout(() => {
            offlineStatus.textContent = "Verification pending · Retry if needed";
        }, 30000);
    }
    getElement("verifyOfflineFiles").onclick = () => verifyOffline();
    getElement("copyOfflineDiagnostics").onclick = async () => {
        const report = JSON.stringify({installed:"v35.1", published:latestVersion, online:navigator.onLine, status:offlineStatus.textContent, verification:lastStatus, lastRepair}, null, 2);
        try { await navigator.clipboard.writeText(report); showToast("Diagnostics copied."); }
        catch { showToast("Could not copy diagnostics."); }
    };
    navigator.serviceWorker.addEventListener("message", event => {
        if (event.source !== registration.active) return;
        const data = event.data;
        if (data?.type === "PPM_REPAIR_PROGRESS") {
            offlineStatus.textContent = "Repairing · " + data.recovered + "/" + data.missing + " files";
            offlineProgress.hidden = false;
            offlineProgress.value = Math.floor(100 * data.recovered / data.missing);
            return;
        }
        if (data?.type !== "PPM_OFFLINE_STATUS") return;
        clearTimeout(verificationTimer);
        lastStatus = data;
        const {done, total} = data;
        offlineProgress.hidden = true;
        offlineStatus.textContent = done === total
            ? "Offline ready · " + done + "/" + total
            : "Offline files incomplete · " + done + "/" + total;
        offlineVerified.textContent = "Last verified: " + new Date(data.verifiedAt || Date.now()).toLocaleTimeString();
        if (data.repair) {
            lastRepair = data.repair;
            try { localStorage.setItem("ppm-last-repair-v35.1", JSON.stringify(lastRepair)); } catch {}
            paintLastRepair();
        }
    });
    navigator.serviceWorker.addEventListener("controllerchange", () => verifyOffline());
    window.addEventListener("online", () => verifyOffline());
    document.addEventListener("visibilitychange", () => { if (!document.hidden) verifyOffline(); });
    verifyOffline();
    navigator.serviceWorker.addEventListener("message", e => {
        if(e.data === "PPM_CHECK_UPDATE") {
            if (e.source !== registration.active) return;
            checkNow(true).then(showOffer);
            return;
        }
        if(e.source !== registration.installing && e.source !== registration.waiting) return;
        if(e.data?.type==='PPM_PROGRESS' && e.data.total>0 && !registration.waiting) {
            targetVersion=e.data.version || latestVersion;
            if(e.data.startedAt && e.data.startedAt<=Date.now()) started=e.data.startedAt;
            sample={done:e.data.done,total:e.data.total,received:Date.now()};
            files.textContent=sample.done+' of '+sample.total+' files downloaded';
            persistTiming();
            const percent=Math.floor(100*e.data.done/e.data.total);
            paintProgress('Downloading update · '+percent+'%',percent);
        }
        if(e.data?.type==='PPM_UPDATE_ERROR') {paintProgress('Download interrupted. Retry when online.',null);ring.hidden=true;bar.hidden=true;}
    });
    function watch() {
        const worker=registration.installing;
        if(!worker)return;
        started=Date.now(); sample=null; files.textContent=''; completed.hidden=true;
        paintProgress('Preparing update…',null);
        worker.addEventListener('statechange',()=>{
            if(worker.state==='installed') available();
            if(worker.state==='redundant' && !registration.waiting) {paintProgress('Update interrupted. Check again when online.',null);ring.hidden=true;bar.hidden=true;}
            if(worker.state==='activated' && !applying) {strip.hidden=true;ring.hidden=true;bell.setAttribute('aria-label','Notifications');}
        });
        worker.postMessage('PPM_GET_PROGRESS');
    }
    registration.addEventListener('updatefound', watch); watch(); available();
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (applying) location.reload(); });
    apply.onclick = async () => {
        if (!registration.waiting) return;
        if (!await appConfirm('Installing reloads the app. Unsaved checklist selections will be lost. Have you saved your work?', 'Install update?')) return;
        if (!registration.waiting) return;
        applying = true; targetVersion=targetVersion || latestVersion; persistTiming(); apply.disabled = true; paintProgress('Activating update…',null); const worker=registration.waiting; worker.addEventListener('statechange',()=>{if(applying && worker.state==='activated' && navigator.serviceWorker.controller===worker) location.reload();}); worker.postMessage('SKIP_WAITING');
        setTimeout(()=>{if(applying){apply.disabled=false;status.textContent="If installation is still pending, close other app tabs and reopen.";}},15000);
    };
    async function checkNow(manual = false) {
        if (!navigator.onLine) { if (manual && !registration.waiting) status.textContent = 'Offline. Connect to the internet to check for updates.'; return; }
        if(checking) return; checking=true;
        try { const response = await fetch("./version.json?t=" + Date.now(), {cache:"no-store"}); if(response.ok){const latest=await response.json();latestVersion=latest.version;versionInfo.textContent="Installed: v35.1 · Published: "+latest.version;} } catch {}
        try { await registration.update(); available(); if (manual && !registration.waiting) status.textContent = registration.installing ? 'Checking and preparing update…' : 'No update ready yet.'; }
        catch { if (manual && !registration.waiting) status.textContent = 'Could not check for updates. Try again later.'; } finally { checking=false; }
    }
    getElement('repairCache').onclick = async () => {
        const repairStatus = getElement('repairStatus');
        if(!navigator.onLine) return showToast('Connect to the internet first.');
        if(!await appConfirm('Repair downloads application files again. Save unsaved work first. Saved records are not deleted.', 'Repair app cache?')) return;
        try {
            const response=await fetch('./version.json?t='+Date.now(),{cache:'no-store'}); if(!response.ok) throw Error('Server unavailable');
            await registration.update();
            if(registration.waiting){applying=true;targetVersion=targetVersion || latestVersion;persistTiming();registration.waiting.postMessage('SKIP_WAITING');return;}
            if(registration.installing){repairStatus.textContent='Update preparing. Wait for Install update.';return;}
            const published = await response.json();
            if (published.version !== "v35.1") {
                repairStatus.textContent = "New version published. Check for updates.";
                return;
            }
            verifyOffline(true);
            repairStatus.textContent = "Repair requested. See offline readiness above.";
        } catch(e){repairStatus.textContent='Repair failed. Existing saved records remain unchanged. Try again online.';}
    };
    check.onclick = () => checkNow(true);
    window.addEventListener('online', () => checkNow());
    document.addEventListener('visibilitychange', () => { if (!document.hidden) { refreshPermission(); checkNow(); } });
    setInterval(() => checkNow(), 300000);
    const launch=new URL(location.href);
    if(launch.searchParams.has('update')) {
        launch.searchParams.delete('update'); history.replaceState(history.state,'',launch.href);
        checkNow(true).then(showOffer);
    } else checkNow();
}
