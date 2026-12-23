/* Offline asset caching. */

const CACHE_NAME = "ppm-camera-v35.3.19";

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
    "./js/features/history-migration.js",
    "./js/features/history.js",
    "./js/features/quick-merge.js",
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
    "./css/pages/calendar.css",
    "./js/features/calendar.js",
    "./css/components/autocomplete.css",
    "./js/features/camera-search.js",
    "./js/app.js"
];

async function broadcast(data) {
    const clients = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    for (const client of clients) client.postMessage(data);
}
let progress = {
    type: "PPM_PROGRESS",
    done: 0,
    total: APP_FILES.length,
    startedAt: Date.now(),
    version: "v35.3.19"
};
self.addEventListener("install", (event) => {
    event.waitUntil(
        (async () => {
            const cache = await caches.open(CACHE_NAME);
            try {
                await broadcast(progress);
                for (let i = 0; i < APP_FILES.length; i += 4) {
                    await Promise.all(
                        APP_FILES.slice(i, i + 4).map(async (url) => {
                            const request = new Request(new URL(url, self.registration.scope), {
                                cache: "reload"
                            });
                            const response = await fetch(request);
                            if (!response.ok) throw Error("Asset download failed: " + url);
                            await cache.put(request, response);
                            progress = { ...progress, done: progress.done + 1 };
                            await broadcast(progress);
                        })
                    );
                }
            } catch (error) {
                await broadcast({ type: "PPM_UPDATE_ERROR", version: "v35.3.19" });
                throw error;
            }
        })()
    );
});

self.addEventListener("activate", (event) => {
    event.waitUntil(self.clients.claim());
    // Retain previous caches during takeover to avoid blocking activation.
});

self.addEventListener("fetch", (event) => {
    if (event.request.method !== "GET") return;

    const url = new URL(event.request.url);
    if (url.origin !== self.location.origin || url.pathname.endsWith("/version.json")) return;
    event.respondWith(
        (async () => {
            const cache = await caches.open(CACHE_NAME);
            if (event.request.mode === "navigate")
                return (await cache.match("./index.html")) || fetch(event.request);
            return (await cache.match(event.request)) || fetch(event.request);
        })()
    );
});

self.addEventListener("message", (event) => {
    if (event.data === "SKIP_WAITING") event.waitUntil(self.skipWaiting());
    if (event.data === "PPM_GET_PROGRESS") event.source?.postMessage(progress);
});

self.addEventListener("notificationclick", (event) => {
    event.notification.close();
    event.waitUntil(
        (async () => {
            const windows = await self.clients.matchAll({
                type: "window",
                includeUncontrolled: true
            });
            const client = windows.find((c) => c.url.startsWith(self.registration.scope));
            if (client) {
                await client.focus();
                client.postMessage("PPM_CHECK_UPDATE");
                return;
            }
            return self.clients.openWindow(new URL("?update=1", self.registration.scope).href);
        })()
    );
});

self.addEventListener("push", (event) => {
    let payload = {};
    try {
        payload = event.data?.json() || {};
    } catch {}
    const version =
        typeof payload.version === "string" && /^v[0-9]+(\.[0-9]+)*$/.test(payload.version)
            ? payload.version
            : "";
    event.waitUntil(
        Promise.all([
            self.registration.showNotification(
                "PPM update available" + (version ? " · " + version : ""),
                {
                    body: "Tap to open PPM and check for the update.",
                    tag: "ppm-update",
                    renotify: true,
                    icon: new URL("assets/icons/icon-192.png", self.registration.scope).href
                }
            ),
            self.registration
                .update()
                .catch((error) => console.warn("Background update check:", error))
        ])
    );
});
