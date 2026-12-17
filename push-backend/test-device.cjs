// Manual one-device delivery test. Dry-run unless --send is explicitly supplied.
// Keep all secrets local. Never print subscription endpoint or encryption keys.
const { createHash } = require("node:crypto");

function endpointHash(endpoint) {
    return createHash("sha256").update(endpoint, "utf8").digest("hex");
}

function selectSubscription(subscriptions, hash) {
    if (!/^[a-f0-9]{64}$/i.test(hash || "")) {
        throw new Error("A full SHA-256 endpoint hash is required.");
    }
    if (!Array.isArray(subscriptions)) {
        throw new Error("Invalid subscription list.");
    }
    const matches = subscriptions.filter(
        (sub) =>
            typeof sub?.endpoint === "string" && endpointHash(sub.endpoint) === hash.toLowerCase()
    );
    if (matches.length !== 1) throw new Error("Expected exactly one matching subscription.");
    return matches[0];
}

async function main() {
    const {
        PUSH_URL,
        PUSH_ADMIN_TOKEN,
        VAPID_PUBLIC_KEY,
        VAPID_PRIVATE_KEY,
        VAPID_SUBJECT,
        PPM_TEST_ENDPOINT_HASH
    } = process.env;
    const send = process.argv.includes("--send");
    if (!PUSH_URL || !PUSH_ADMIN_TOKEN)
        throw new Error("Configure PUSH_URL and PUSH_ADMIN_TOKEN locally.");
    if (!/^[a-f0-9]{64}$/i.test(PPM_TEST_ENDPOINT_HASH || "")) {
        throw new Error("Set PPM_TEST_ENDPOINT_HASH to the SHA-256 hash from the target browser.");
    }
    const workerUrl = new URL(PUSH_URL);
    if (workerUrl.protocol !== "https:" || workerUrl.username || workerUrl.password)
        throw new Error("Invalid Worker URL.");
    const response = await fetch(new URL("/admin/subscriptions", workerUrl), {
        headers: { Authorization: "Bearer " + PUSH_ADMIN_TOKEN },
        redirect: "error"
    });
    if (!response.ok) throw new Error("Subscription lookup failed: HTTP " + response.status);
    const sub = selectSubscription(await response.json(), PPM_TEST_ENDPOINT_HASH);
    console.log("Exactly one registered device matched. Provider:", new URL(sub.endpoint).hostname);
    if (!send) {
        console.log("Dry run only: no notification sent. Repeat with --send to test this device.");
        return;
    }
    if (![VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT].every(Boolean)) {
        throw new Error(
            "Configure the existing VAPID variables locally; do not generate replacement keys."
        );
    }
    const webpush = require("web-push");
    webpush.setVapidDetails(VAPID_SUBJECT, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY);
    // Existing deployed PPM workers display an update notification for all pushes.
    // This test sends only to the hash-selected device and does not publish a new release.
    let result;
    try {
        result = await webpush.sendNotification(sub, JSON.stringify({ type: "test" }), { TTL: 60 });
    } catch (error) {
        throw new Error(
            "Push provider rejected the test: " +
                (error.statusCode ? "HTTP " + error.statusCode : "delivery request failed")
        );
    }
    console.log("Push provider accepted the request: HTTP " + result.statusCode);
    console.log("Confirm the notification actually appears on your target device.");
}

module.exports = { endpointHash, selectSubscription };
if (require.main === module)
    main().catch((error) => {
        console.error("Test stopped:", error.message);
        process.exitCode = 1;
    });
