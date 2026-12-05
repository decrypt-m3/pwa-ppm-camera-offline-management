import type { Subscription } from "./types";
export function validEndpoint(endpoint: unknown): endpoint is string {
    if (typeof endpoint !== "string") return false;
    try {
        const url = new URL(endpoint);
        return url.protocol === "https:" && !url.port && !url.username && !url.password &&
            (["fcm.googleapis.com", "updates.push.services.mozilla.com", "web.push.apple.com"].includes(url.hostname) ||
             url.hostname.endsWith(".web.push.apple.com"));
    } catch { return false; }
}
export function validSubscription(value: unknown): value is Subscription {
    if (!value || typeof value !== "object") return false;
    const s = value as Partial<Subscription>;
    return validEndpoint(s.endpoint) && typeof s.keys?.p256dh === "string" &&
        /^[\w-]{80,100}$/.test(s.keys.p256dh) && typeof s.keys?.auth === "string" &&
        /^[\w-]{20,30}$/.test(s.keys.auth);
}
export async function subscriptionKey(endpoint: string): Promise<string> {
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(endpoint));
    return "sub:" + Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, "0")).join("");
}
