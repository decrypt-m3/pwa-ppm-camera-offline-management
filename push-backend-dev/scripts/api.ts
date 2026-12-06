import type { SenderConfig } from "./env.js";

const DEVELOPMENT_ORIGIN = "http://localhost:8082";
const REQUEST_TIMEOUT_MS = 15000;

export interface PushSubscription {
  endpoint: string;
  keys: {
    p256dh: string;
    auth: string;
  };
}

function isValidSubscription(value: unknown): value is PushSubscription {
  if (!value || typeof value !== "object") {
    return false;
  }

  const subscription = value as Partial<PushSubscription>;

  if (
    typeof subscription.endpoint !== "string" ||
    typeof subscription.keys?.p256dh !== "string" ||
    typeof subscription.keys?.auth !== "string"
  ) {
    return false;
  }

  try {
    const url = new URL(subscription.endpoint);

    const allowedHost =
      [
        "fcm.googleapis.com",
        "updates.push.services.mozilla.com",
        "web.push.apple.com",
      ].includes(url.hostname) || url.hostname.endsWith(".web.push.apple.com");

    return (
      url.protocol === "https:" &&
      !url.port &&
      !url.username &&
      !url.password &&
      allowedHost &&
      /^[\w-]{80,100}$/.test(subscription.keys.p256dh) &&
      /^[\w-]{20,30}$/.test(subscription.keys.auth)
    );
  } catch {
    return false;
  }
}

async function requestJson(
  config: SenderConfig,
  path: "/config" | "/admin/subscriptions",
  headers: Record<string, string>,
): Promise<unknown> {
  const url = new URL(path, config.workerUrl);

  try {
    const response = await fetch(url, {
      method: "GET",
      headers,
      redirect: "error",
      cache: "no-store",
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });

    if (!response.ok) {
      throw new Error(`${path}: HTTP ${response.status}`);
    }

    try {
      return await response.json();
    } catch {
      throw new Error(`${path}: Invalid JSON response.`);
    }
  } catch (error) {
    if (error instanceof Error && error.name === "TimeoutError") {
      throw new Error(`${path}: Request timed out.`);
    }

    if (error instanceof Error && error.message.startsWith(`${path}:`)) {
      throw error;
    }

    throw new Error(`${path}: Connection failed or redirect blocked.`);
  }
}

export async function verifyDeployedPublicKey(
  config: SenderConfig,
): Promise<void> {
  const data = await requestJson(config, "/config", {
    Origin: DEVELOPMENT_ORIGIN,
  });

  if (
    !data ||
    typeof data !== "object" ||
    !("publicKey" in data) ||
    data.publicKey !== config.vapidPublicKey
  ) {
    throw new Error("Deployed VAPID public key does not match.");
  }
}

export async function getSubscriptions(
  config: SenderConfig,
): Promise<PushSubscription[]> {
  const data = await requestJson(config, "/admin/subscriptions", {
    Authorization: `Bearer ${config.adminToken}`,
  });

  if (!Array.isArray(data)) {
    throw new Error("Invalid subscription response format.");
  }

  if (!data.every(isValidSubscription)) {
    throw new Error("Invalid subscription data received.");
  }

  return data;
}
