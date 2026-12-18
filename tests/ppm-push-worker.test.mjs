import assert from "node:assert/strict";
import { test } from "node:test";
import worker from "../push-backend/worker.mjs";

const origin = "https://decrypt-m3.github.io";
const base = "https://worker.example.test";
const keys = { p256dh: "A".repeat(87), auth: "B".repeat(22) };

function fixture() {
    const entries = new Map();
    const env = {
        ADMIN_TOKEN: "test-token",
        VAPID_PUBLIC_KEY: "test-public-key",
        SUBSCRIPTIONS: {
            put: async (key, value) => entries.set(key, value),
            delete: async (key) => entries.delete(key),
            list: async () => ({
                keys: [...entries.keys()].map((name) => ({ name })),
                list_complete: true
            }),
            get: async (key) => JSON.parse(entries.get(key))
        }
    };
    const request = (path, method = "GET", body, headers = { Origin: origin }) =>
        worker.fetch(
            new Request(base + path, {
                method,
                headers,
                ...(body === undefined ? {} : { body: JSON.stringify(body) })
            }),
            env
        );
    return { entries, request };
}

const endpoints = [
    ["https://fcm.googleapis.com/test", true],
    ["https://updates.push.services.mozilla.com/test", true],
    ["https://web.push.apple.com/test", true],
    ["https://example.web.push.apple.com/test", true],
    ["https://wns2-pn1p.notify.windows.com/test", true],
    ["https://notify.windows.com.evil.example/test", false],
    ["https://evil-notify.windows.com/test", false],
    ["https://windows.com/test", false],
    ["http://wns2-pn1p.notify.windows.com/test", false],
    ["https://wns2-pn1p.notify.windows.com:8080/test", false],
    ["https://user@wns2-pn1p.notify.windows.com/test", false]
];

for (const [endpoint, allowed] of endpoints) {
    test("subscription validation: " + endpoint, async () => {
        const { entries, request } = fixture();
        const res = await request("/subscribe", "POST", { endpoint, keys });
        assert.equal(res.status, allowed ? 200 : 400);
        assert.equal(entries.size, allowed ? 1 : 0);
        if (allowed) assert.deepEqual(JSON.parse([...entries.values()][0]), { endpoint, keys });
        else assert.equal((await res.json()).error, "Unsupported push endpoint");
    });
}

test("Edge subscription can be registered twice without duplicates and deleted", async () => {
    const { entries, request } = fixture();
    const sub = { endpoint: "https://wns2-pn1p.notify.windows.com/test", keys };
    assert.equal((await request("/subscribe", "POST", sub)).status, 200);
    assert.equal((await request("/subscribe", "POST", sub)).status, 200);
    assert.equal(entries.size, 1);
    assert.equal((await request("/subscribe", "DELETE", sub)).status, 200);
    assert.equal(entries.size, 0);
});

test("invalid subscription keys are rejected", async () => {
    const { entries, request } = fixture();
    const res = await request("/subscribe", "POST", {
        endpoint: "https://wns2-pn1p.notify.windows.com/test",
        keys: { p256dh: "short", auth: "short" }
    });
    assert.equal(res.status, 400);
    assert.equal((await res.json()).error, "Invalid subscription keys");
    assert.equal(entries.size, 0);
});

test("origin and admin authorization guards remain enforced", async () => {
    const { entries, request } = fixture();
    const sub = { endpoint: "https://wns2-pn1p.notify.windows.com/test", keys };
    assert.equal(
        (await request("/subscribe", "POST", sub, { Origin: "https://untrusted.example" })).status,
        403
    );
    assert.equal((await request("/admin/subscriptions")).status, 401);
    assert.equal((await request("/subscribe", "POST", sub)).status, 200);
    const res = await request("/admin/subscriptions", "GET", undefined, {
        Authorization: "Bearer test-token"
    });
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), [sub]);
    assert.equal(entries.size, 1);
});

test("config returns only the public key", async () => {
    const { request } = fixture();
    const response = await request("/config");
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { publicKey: "test-public-key" });
});
