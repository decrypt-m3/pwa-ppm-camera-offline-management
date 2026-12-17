// Only push subscriptions are sent to the Worker; cleaning records remain local.
const PPM_PUSH_URL = "https://ppm-push-service.renren-mark1218.workers.dev";
function setupBackgroundPush(registration, dialog) {
    const status = getElement("pushStatus"),
        enable = getElement("enablePush"),
        disable = getElement("disablePush");
    const banner = getElement("notificationBanner"),
        bannerText = getElement("notificationBannerText"),
        bannerButton = getElement("bannerEnable");
    const supported = !!(registration.pushManager && "Notification" in window);
    const preference = "ppm-push-opt-out";
    let optedOut = localStorage.getItem(preference) === "1",
        busy = false,
        registered = false;
    const confirmedKey = "ppm-push-confirmed-endpoint";
    function paint(message, active = false) {
        status.textContent = active
            ? "Enabled"
            : !supported
              ? "Unavailable"
              : Notification.permission === "denied"
                ? "Blocked in settings"
                : optedOut
                  ? "Disabled"
                  : message.startsWith("Connect")
                    ? "Internet required"
                    : message.startsWith("Notifications not ready")
                      ? "Retry needed"
                      : "Off";
        status.title = message;
        status.setAttribute("aria-label", message);
        banner.hidden = active || !supported || optedOut;
        bannerText.textContent = message;
        enable.hidden = active || !supported;
        disable.hidden = !active;
        enable.disabled = disable.disabled = busy;
        bannerButton.disabled = false;
        enable.textContent = supported && Notification.permission === "denied" ? "Help" : "Enable";
        bannerButton.textContent =
            supported && Notification.permission === "denied"
                ? "Notification settings help"
                : "Enable notifications";
    }
    async function request(path, options) {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 10000);
        try {
            const r = await fetch(PPM_PUSH_URL + path, { ...options, signal: controller.signal });
            if (!r.ok) throw Error("Push service returned " + r.status);
            return await r.json();
        } finally {
            clearTimeout(timer);
        }
    }
    async function send(sub, method) {
        return request("/subscribe", {
            method,
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(sub)
        });
    }
    async function sync(interactive = false) {
        if (busy) return;
        if (!supported) {
            paint("Notifications are not supported in this browser mode.");
            return;
        }
        if (interactive) {
            optedOut = false;
            localStorage.removeItem(preference);
        }
        if (optedOut) {
            paint("Notifications disabled.");
            return;
        }
        busy = true;
        try {
            if (interactive && Notification.permission === "default")
                await Notification.requestPermission();
            if (Notification.permission === "denied") {
                registered = false;
                paint(
                    "Notifications blocked. Open your browser or device notification settings and allow notifications for PPM."
                );
                return;
            }
            if (Notification.permission !== "granted") {
                paint("Receive app updates even when the app is closed.");
                return;
            }
            let sub = await registration.pushManager.getSubscription();
            registered = !!(sub && localStorage.getItem(confirmedKey) === sub.endpoint);
            if (registered) paint("Notifications enabled.", true);
            if (!navigator.onLine) {
                paint(
                    registered && sub
                        ? "Notifications enabled."
                        : "Connect to the internet to finish enabling notifications.",
                    !!(registered && sub)
                );
                return;
            }
            if (!sub) {
                const { publicKey } = await request("/config");
                if (!publicKey) throw Error("Missing public key");
                const b64 = publicKey.replace(/-/g, "+").replace(/_/g, "/");
                const key = Uint8Array.from(
                    atob(b64.padEnd(Math.ceil(b64.length / 4) * 4, "=")),
                    (c) => c.charCodeAt(0)
                );
                sub = await registration.pushManager.subscribe({
                    userVisibleOnly: true,
                    applicationServerKey: key
                });
            }
            await send(sub, "POST");
            localStorage.setItem(confirmedKey, sub.endpoint);
            registered = true;
            paint("Notifications enabled. You will receive app update alerts.", true);
        } catch (e) {
            paint(
                registered
                    ? "Notifications enabled. Will retry connection automatically."
                    : "Notifications not ready. Tap Enable to retry, or reconnect to the internet.",
                registered
            );
            console.warn("Push registration:", e);
        } finally {
            busy = false;
            enable.disabled = disable.disabled = bannerButton.disabled = false;
        }
    }
    enable.onclick = () => sync(true);
    bannerButton.onclick = () => {
        if (!dialog.open) dialog.showModal();
        if (!busy) sync(true);
        else status.textContent = "Checking notifications… Please wait.";
    };
    disable.onclick = async () => {
        if (busy) return;
        busy = true;
        try {
            const sub = await registration.pushManager.getSubscription();
            if (sub) {
                await sub.unsubscribe();
                try {
                    await send(sub, "DELETE");
                } catch (e) {
                    console.warn("Remote subscription cleanup:", e);
                }
            }
            optedOut = true;
            localStorage.removeItem(confirmedKey);
            localStorage.setItem(preference, "1");
            registered = false;
            paint("Notifications disabled.");
        } catch (e) {
            paint("Could not disable notifications. Please retry.", registered);
        } finally {
            busy = false;
            enable.disabled = disable.disabled = bannerButton.disabled = false;
        }
    };
    window.addEventListener("online", () => sync());
    document.addEventListener("visibilitychange", () => {
        if (!document.hidden) sync();
    });
    sync();
}
