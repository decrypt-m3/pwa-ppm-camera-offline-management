const webpush = require("web-push");
const { PUSH_URL, PUSH_ADMIN_TOKEN, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT } =
    process.env;
(async () => {
    if (
        ![PUSH_URL, PUSH_ADMIN_TOKEN, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT].every(
            Boolean
        )
    ) {
        console.log("Push not configured; skipping.");
        return;
    }
    const base = PUSH_URL.replace(/\/$/, "");
    const headers = { Authorization: `Bearer ${PUSH_ADMIN_TOKEN}` };
    const response = await fetch(base + "/admin/subscriptions", { headers });
    if (!response.ok) throw Error("Subscription retrieval failed: " + response.status);
    const subs = await response.json();
    const version = require("../version.json").version;
    webpush.setVapidDetails(VAPID_SUBJECT, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY);
    let failed = 0;
    for (const sub of subs) {
        try {
            await webpush.sendNotification(sub, JSON.stringify({ version }), { TTL: 86400 });
        } catch (e) {
            if ([404, 410].includes(e.statusCode)) {
                await fetch(base + "/subscribe", {
                    method: "DELETE",
                    headers: { ...headers, "Content-Type": "application/json" },
                    body: JSON.stringify(sub)
                });
            } else {
                failed++;
                console.error("Push failed:", e.statusCode || e.message);
            }
        }
    }
    console.log(`Processed ${subs.length} subscriptions; ${failed} failures`);
    if (failed) process.exitCode = 1;
})().catch((e) => {
    console.error(e.message);
    process.exitCode = 1;
});
