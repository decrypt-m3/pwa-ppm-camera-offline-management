export interface Env {
    SUBSCRIPTIONS: KVNamespace;
    VAPID_PUBLIC_KEY: string;
    ADMIN_TOKEN: string;
}
export interface Subscription {
    endpoint: string;
    keys: { p256dh: string; auth: string };
}
