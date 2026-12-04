/* Offline asset caching. */

<<<<<<< HEAD
const CACHE_NAME = "ppm-no-number-cameras-v20";
=======
const CACHE_NAME = "ppm-camera-v21";
>>>>>>> 2b9b214 (applied crm-based design and Device update alerts)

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
    "./js/app.js"
];

self.addEventListener("install", (event) => {
    event.waitUntil(
        caches.open(CACHE_NAME).then((cache) => cache.addAll(APP_FILES))
    );
});

self.addEventListener("activate", (event) => {
    event.waitUntil(
        caches.keys().then((cacheNames) => Promise.all(
            cacheNames
                .filter((name) => name !== CACHE_NAME && (name.startsWith("ppm-camera-") || name.startsWith("ppm-no-number-cameras-")))
                .map((name) => caches.delete(name))
        ))
    );
});

self.addEventListener("fetch", (event) => {
    if (event.request.method !== "GET") return;

    event.respondWith(
        caches.match(event.request).then((cachedResponse) => {
            if (cachedResponse) return cachedResponse;

            return fetch(event.request).then((networkResponse) => {
                const responseCopy = networkResponse.clone();
                caches.open(CACHE_NAME).then((cache) => {
                    cache.put(event.request, responseCopy);
                });
                return networkResponse;
            }).catch(() => caches.match("./index.html"));
        })
    );
});

self.addEventListener("message", event => { if (event.data === "SKIP_WAITING") self.skipWaiting(); });
