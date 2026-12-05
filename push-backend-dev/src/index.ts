import type { Env, Subscription } from "./types";
import { allowedOrigin, responseHeaders } from "./cors";
import { validEndpoint, validSubscription, subscriptionKey } from "./subscriptions";

export default {
    async fetch(request: Request, env: Env): Promise<Response> {
        const headers = responseHeaders(request);
        const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers });
        const path = new URL(request.url).pathname;
        const admin = Boolean(env.ADMIN_TOKEN && request.headers.get("Authorization") === "Bearer " + env.ADMIN_TOKEN);
        if (request.method === "OPTIONS") return new Response(null, { status: allowedOrigin(request) ? 204 : 403, headers });
        try {
            if (path === "/admin/subscriptions" && request.method === "GET") {
                if (!admin) return reply({}, 401);
                const subscriptions: Subscription[] = [];
                let cursor: string | undefined;
                do {
                    const page = await env.SUBSCRIPTIONS.list({ prefix: "sub:", cursor });
                    for (const key of page.keys) {
                        const item = await env.SUBSCRIPTIONS.get<Subscription>(key.name, "json");
                        if (validSubscription(item)) subscriptions.push(item);
                    }
                    cursor = page.list_complete ? undefined : page.cursor;
                } while (cursor);
                return reply(subscriptions);
            }
            if (!allowedOrigin(request)) return reply({}, 403);
            if (path === "/config" && request.method === "GET") {
                return env.VAPID_PUBLIC_KEY ? reply({ publicKey: env.VAPID_PUBLIC_KEY }) : reply({}, 503);
            }
            if (path !== "/subscribe" || !["POST", "DELETE"].includes(request.method)) return reply({}, 404);
            const raw = await request.text();
            if (raw.length > 8192) return reply({}, 413);
            let data: unknown;
            try { data = JSON.parse(raw); } catch { return reply({}, 400); }
            if (!data || typeof data !== "object" || !("endpoint" in data) || !validEndpoint(data.endpoint)) return reply({}, 400);
            const key = await subscriptionKey(data.endpoint);
            if (request.method === "DELETE") await env.SUBSCRIPTIONS.delete(key);
            else {
                if (!validSubscription(data)) return reply({}, 400);
                await env.SUBSCRIPTIONS.put(key, JSON.stringify({ endpoint: data.endpoint, keys: data.keys }));
            }
            return reply({ ok: true });
        } catch { return reply({ error: "Development storage unavailable" }, 503); }
    }
};
