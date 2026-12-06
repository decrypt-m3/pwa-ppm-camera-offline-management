import { createHash } from "node:crypto";

import type { PushSubscription } from "./api.js";

export interface NotificationTarget {
  readonly fingerprint: string;
  readonly provider: string;
  readonly subscription: PushSubscription;
}

export function createFingerprint(endpoint: string): string {
  return createHash("sha256").update(endpoint, "utf8").digest("hex");
}

export function createTargets(
  subscriptions: readonly PushSubscription[],
): NotificationTarget[] {
  const targets = subscriptions.map((subscription) => ({
    fingerprint: createFingerprint(subscription.endpoint),
    provider: new URL(subscription.endpoint).hostname,
    subscription,
  }));

  const fingerprints = new Set<string>();

  for (const target of targets) {
    if (fingerprints.has(target.fingerprint)) {
      throw new Error("Duplicate subscription fingerprint detected.");
    }

    fingerprints.add(target.fingerprint);
  }

  return targets;
}

export function validateFingerprint(value: string): string {
  const fingerprint = value.trim().toLowerCase();

  if (!/^[a-f0-9]{64}$/.test(fingerprint)) {
    throw new Error(
      "Invalid target fingerprint. Expected 64 hexadecimal characters.",
    );
  }

  return fingerprint;
}

export function findTarget(
  targets: readonly NotificationTarget[],
  fingerprint: string,
): NotificationTarget {
  const validatedFingerprint = validateFingerprint(fingerprint);

  const matches = targets.filter(
    (target) => target.fingerprint === validatedFingerprint,
  );

  if (matches.length !== 1) {
    throw new Error(
      "Target fingerprint does not identify exactly one development subscription.",
    );
  }

  return matches[0];
}
