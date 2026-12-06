import { sendNotification } from "web-push";

import type { SenderConfig } from "./env.js";
import type { PushSubscription } from "./api.js";

const PUSH_TIMEOUT_MS = 15000;
const PUSH_TTL_SECONDS = 300;

export interface UpdatePayload {
  readonly version: string;
}

export interface PushResult {
  readonly success: boolean;
  readonly statusCode: number | null;
  readonly expired: boolean;
  readonly message: string;
}

export function createUpdatePayload(version: string): UpdatePayload {
  const normalizedVersion = version.trim();

  if (!/^v[0-9]+(?:\.[0-9]+)?$/.test(normalizedVersion)) {
    throw new Error("Invalid notification version.");
  }

  return Object.freeze({
    version: normalizedVersion,
  });
}

function getStatusCode(error: unknown): number | null {
  if (
    error &&
    typeof error === "object" &&
    "statusCode" in error &&
    typeof error.statusCode === "number"
  ) {
    return error.statusCode;
  }

  return null;
}

export async function sendUpdateNotification(
  config: SenderConfig,
  subscription: PushSubscription,
  payload: UpdatePayload,
): Promise<PushResult> {
  const validatedPayload = createUpdatePayload(payload.version);

  try {
    const response = await sendNotification(
      subscription,
      JSON.stringify(validatedPayload),
      {
        vapidDetails: {
          subject: config.vapidSubject,
          publicKey: config.vapidPublicKey,
          privateKey: config.vapidPrivateKey,
        },
        TTL: PUSH_TTL_SECONDS,
        urgency: "normal",
        timeout: PUSH_TIMEOUT_MS,
      },
    );

    const success = response.statusCode >= 200 && response.statusCode < 300;

    return {
      success,
      statusCode: response.statusCode,
      expired: false,
      message: success
        ? "Accepted by push service."
        : "Unexpected push service response.",
    };
  } catch (error: unknown) {
    const statusCode = getStatusCode(error);

    const expired = statusCode === 404 || statusCode === 410;

    return {
      success: false,
      statusCode,
      expired,
      message: expired
        ? "Subscription expired or unavailable."
        : statusCode !== null
          ? `Push service returned HTTP ${statusCode}.`
          : "Push delivery request failed.",
    };
  }
}
