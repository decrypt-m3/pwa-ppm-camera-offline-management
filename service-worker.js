/* Offline asset caching. */

<<<<<<< HEAD
<<<<<<< HEAD
const CACHE_NAME = "ppm-no-number-cameras-v21";
=======
const CACHE_NAME = "ppm-camera-v21";
>>>>>>> 2b9b214 (applied crm-based design and Device update alerts)
=======
const CACHE_NAME = "ppm-camera-v22";
>>>>>>> a3eaa3a (Add cleaning analytics, unify management and improve PWA updates)

const APP_FILES = [
    "./",
    "./index.html",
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
    "./js/app.js"
];

self.addEventListener("install", (event) => {
    event.waitUntil(
        caches.open(CACHE_NAME).then((cache) => cache.addAll(APP_FILES.map(url => new Request(url, {cache: "reload"}))))
    );
});

self.addEventListener("activate", (event) => {
    event.waitUntil(
        caches.keys().then((cacheNames) => Promise.all(
            cacheNames
                .filter((name) => name !== CACHE_NAME && (name.startsWith("ppm-camera-") || name.startsWith("ppm-no-number-cameras-")))
                .map((name) => caches.delete(name))
        )).then(() => self.clients.claim())
    );
});

self.addEventListener("fetch", (event) => {
    if (event.request.method !== "GET") return;

    const url = new URL(event.request.url);
    if (url.origin !== self.location.origin || url.pathname.endsWith('/version.json')) return;
    event.respondWith((async () => {
        const cache = await caches.open(CACHE_NAME);
        if (event.request.mode === 'navigate') return (await cache.match('./index.html')) || fetch(event.request);
        return (await cache.match(event.request)) || fetch(event.request);
    })());
});

self.addEventListener("message", event => { if (event.data === "SKIP_WAITING") self.skipWaiting(); });

self.addEventListener('notificationclick', event => {event.notification.close();event.waitUntil((async()=>{const windows=await self.clients.matchAll({type:'window',includeUncontrolled:true});const client=windows.find(c=>c.url.startsWith(self.registration.scope));if(client)return client.focus();return self.clients.openWindow(self.registration.scope);})());});
