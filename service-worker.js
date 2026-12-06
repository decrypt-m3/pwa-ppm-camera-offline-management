/* Offline asset caching. */

const CACHE_NAME = "ppm-camera-v35.2";

const APP_FILES = [
    "./",
    "./manifest.json",
    "./css/base/reset.css",
    "./css/base/variables.css",
    "./css/layout.css",
    "./css/components/forms.css",
    "./css/components/buttons.css",
    "./css/components/cards.css",
    "./css/pages/dashboard.css",
    "./css/pages/checklist.css",
    "./css/pages/history.css",
    "./css/pages/manage.css",
    "./css/simple-ui.css",
    "./css/mobile-refresh.css",
    "./css/app-dialogs.css",
    "./js/data/camera-inventory.js",
    "./js/core/database.js",
    "./js/core/state.js",
    "./js/core/ui.js",
    "./js/core/dialogs.js",
    "./js/features/dashboard.js",
    "./js/features/checklist.js",
    "./js/features/reports.js",
    "./js/features/history.js",
    "./js/features/manage.js",
    "./js/features/backup.js",
    "./js/features/scroll.js",
    "./css/redesign.css",
    "./js/features/updates.js",
    "./js/features/analytics.js",
    "./assets/icons/icon-192.png",
    "./assets/icons/icon-512.png",
    "./js/features/push.js",
    "./js/features/swipe.js",
    "./js/app.js"
];

const ROOT = new URL("./", self.registration.scope).href;
const REQUIRED = APP_FILES.map(path => new URL(path, ROOT).href);
let repairTask;

async function inspectCache() {
    const cache = await caches.open(CACHE_NAME);
    const missing = [];
    for (const url of REQUIRED) {
        const response = await cache.match(url);
        if (!response || !response.ok || response.redirected) missing.push(url);
    }
    return {type:"PPM_OFFLINE_STATUS", done:REQUIRED.length-missing.length, total:REQUIRED.length, missing, verifiedAt:Date.now()};
}

async function repairCache() {
    if (repairTask) return repairTask;
    repairTask = (async () => {
        const initial = await inspectCache();
        if (!initial.missing.length) return initial;
        const startedAt = Date.now();
        let recovered = 0;
        const report = () => broadcast({type:"PPM_REPAIR_PROGRESS", missing:initial.missing.length, recovered, done:initial.done+recovered, total:initial.total});
        await report();
        const version = await fetch(new URL("version.json", ROOT), {cache:"no-store"});
        if (!version.ok || (await version.json()).version !== "v35.2") return initial;
        const cache = await caches.open(CACHE_NAME);
        for (const url of initial.missing) {
            try {
                const response = await fetch(url, {cache:"reload"});
                if (response.ok && !response.redirected) {
                    await cache.put(url, response);
                    recovered++;
                }
                await report();
            } catch {}
        }
        return {...await inspectCache(), repair:{missing:initial.missing.length, recovered, durationMs:Date.now()-startedAt}};
    })().finally(() => { repairTask = null; });
    return repairTask;
}

async function broadcast(data) {
    const clients = await self.clients.matchAll({type:'window', includeUncontrolled:true});
    for (const client of clients) {
        if (client.url.startsWith(self.registration.scope)) client.postMessage(data);
    }
}
let progress = {type:'PPM_PROGRESS', done:0, total:APP_FILES.length, startedAt:Date.now(), version:'v35.2'};
self.addEventListener("install", event => {
    event.waitUntil((async () => {
        const cache = await caches.open(CACHE_NAME);
        try {
            await broadcast(progress);
            for (let i=0; i<APP_FILES.length; i+=4) {
                await Promise.all(APP_FILES.slice(i,i+4).map(async url => {
                    const request = new Request(new URL(url,self.registration.scope), {cache:'reload'});
                    const response = await fetch(request);
                    if (!response.ok) throw Error('Asset download failed: '+url);
                    if (url === "./" && response.redirected) throw Error("App root must not redirect");
                    await cache.put(request,response);
                    progress = {...progress,done:progress.done+1};
                    await broadcast(progress);
                }));
            }
        } catch (error) {
            await broadcast({type:'PPM_UPDATE_ERROR',version:'v35.2'});
            throw error;
        }
    })());
});

self.addEventListener("activate", (event) => {
    event.waitUntil(self.clients.claim());
    // Retain previous caches during takeover to avoid blocking activation.

});

self.addEventListener("fetch", (event) => {
    if (event.request.method !== "GET") return;

    const url = new URL(event.request.url);
    if (!url.href.startsWith(ROOT) || url.pathname.endsWith('/version.json')) return;
    if (event.request.mode !== 'navigate' && !REQUIRED.includes(url.href)) return;
    if (event.request.mode === 'navigate' && ![new URL(ROOT).pathname, new URL('index.html', ROOT).pathname].includes(url.pathname)) return;
    event.respondWith((async () => {
        const cache = await caches.open(CACHE_NAME);
        if (event.request.mode === 'navigate') {
            const root = new URL("./", self.registration.scope);
            const cached = await cache.match(root.href);
            if (cached?.ok && !cached.redirected) return cached;
            try {
                return await fetch(event.request);
            } catch {
                return new Response("App unavailable offline. Connect and reopen PPM.", {
                    status: 503,
                    headers: { "Content-Type": "text/plain; charset=utf-8" }
                });
            }
        }
        return (await cache.match(event.request)) || fetch(event.request);
    })());
});

self.addEventListener("message", event => {
    if (event.data === "SKIP_WAITING") event.waitUntil(self.skipWaiting());
    if (event.data === "PPM_GET_PROGRESS") event.source?.postMessage(progress);
    if (event.data === "PPM_VERIFY_OFFLINE" || event.data === "PPM_REPAIR_OFFLINE") {
        event.waitUntil((async () => {
            let result;
            try {
                result = event.data === "PPM_REPAIR_OFFLINE" ? await repairCache() : await inspectCache();
            } catch {
                result = await inspectCache();
            }
            event.source?.postMessage(result);
        })());
    }
});

self.addEventListener('notificationclick', event => {event.notification.close();event.waitUntil((async()=>{const windows=await self.clients.matchAll({type:'window',includeUncontrolled:true});const client=windows.find(c=>c.url.startsWith(self.registration.scope));if(client){await client.focus();client.postMessage("PPM_CHECK_UPDATE");return;}return self.clients.openWindow(new URL("?update=1",self.registration.scope).href);})());});

self.addEventListener('push', event => {
 let payload={};try{payload=event.data.json();}catch{}
 const version=typeof payload.version==='string' && /^v[0-9]+(?:\.[0-9]+)?$/.test(payload.version)?payload.version:'';
 event.waitUntil(self.registration.showNotification('PPM update available'+(version?' · '+version:''),{body:'Tap to open PPM and check for the update.',tag:'ppm-update',renotify:true,icon:new URL('assets/icons/icon-192.png',self.registration.scope).href}));
});
