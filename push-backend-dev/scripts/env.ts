import { createECDH } from "node:crypto";

const DEVELOPMENT_WORKER_ORIGIN =
  "https://ppm-push-dev.renren-mark1218.workers.dev";

export interface SenderConfig {
  readonly workerUrl: string;
  readonly adminToken: string;
  readonly vapidPublicKey: string;
  readonly vapidPrivateKey: string;
  readonly vapidSubject: string;
}

function requireEnv(name: string): string {
  const value = process.env[name]?.trim();

  if (!value) {
    throw new Error(`Missing environment variable: ${name}`);
  }

  return value;
}

function validateWorkerUrl(value: string): string {
  let url: URL;

  try {
    url = new URL(value);
  } catch {
    throw new Error("Invalid development Worker URL.");
  }

  if (
    url.origin !== DEVELOPMENT_WORKER_ORIGIN ||
    url.username ||
    url.password ||
    url.pathname !== "/" ||
    url.search ||
    url.hash
  ) {
    throw new Error("Only the approved development Worker is allowed.");
  }

  return url.origin;
}

function validateVapidKeys(publicKey: string, privateKey: string): void {
  const publicBytes = Buffer.from(publicKey, "base64url");
  const privateBytes = Buffer.from(privateKey, "base64url");

  if (
    publicBytes.length !== 65 ||
    privateBytes.length !== 32 ||
    publicBytes.toString("base64url") !== publicKey ||
    privateBytes.toString("base64url") !== privateKey
  ) {
    throw new Error("Invalid VAPID key format.");
  }

  const ecdh = createECDH("prime256v1");

  try {
    ecdh.setPrivateKey(privateBytes);
  } catch {
    throw new Error("Invalid VAPID private key.");
  }

  if (!ecdh.getPublicKey().equals(publicBytes)) {
    throw new Error("VAPID key pair does not match.");
  }
}

function validateVapidSubject(value: string): string {
  let url: URL;

  try {
    url = new URL(value);
  } catch {
    throw new Error("Invalid VAPID subject.");
  }

  const validEmail =
    url.protocol === "mailto:" &&
    /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(url.pathname);

  const validHttps =
    url.protocol === "https:" &&
    Boolean(url.hostname) &&
    !url.username &&
    !url.password;

  if (!validEmail && !validHttps) {
    throw new Error("VAPID subject must be a mailto or HTTPS URL.");
  }

  return value;
}

export function loadConfig(): SenderConfig {
  const workerUrl = validateWorkerUrl(requireEnv("DEV_WORKER_URL"));

  const adminToken = requireEnv("ADMIN_TOKEN");
  const vapidPublicKey = requireEnv("VAPID_PUBLIC_KEY");
  const vapidPrivateKey = requireEnv("VAPID_PRIVATE_KEY");

  const vapidSubject = validateVapidSubject(requireEnv("VAPID_SUBJECT"));

  validateVapidKeys(vapidPublicKey, vapidPrivateKey);

  return Object.freeze({
    workerUrl,
    adminToken,
    vapidPublicKey,
    vapidPrivateKey,
    vapidSubject,
  });
}
