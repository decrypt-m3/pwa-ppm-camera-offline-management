import { parseArgs } from "node:util";

import { loadConfig } from "./env.js";

import { verifyDeployedPublicKey, getSubscriptions } from "./api.js";

import { createUpdatePayload, sendUpdateNotification } from "./push.js";

import { createTargets, validateFingerprint, findTarget } from "./targets.js";

async function main(): Promise<void> {
  const [mode, ...args] = process.argv.slice(2);

  if (mode !== "list" && mode !== "dry" && mode !== "send") {
    throw new Error("Invalid execution mode. Use list, dry, or send.");
  }

  const { values } = parseArgs({
    args,
    options: {
      version: {
        type: "string",
      },
      target: {
        type: "string",
      },
    },
    strict: true,
    allowPositionals: false,
  });

  if (
    mode === "list" &&
    (values.version !== undefined || values.target !== undefined)
  ) {
    throw new Error("List mode does not accept version or target arguments.");
  }

  if (mode !== "list" && !values.version) {
    throw new Error("Required argument: --version");
  }

  if (mode === "send" && !values.target) {
    throw new Error(
      "Actual delivery requires an explicit --target fingerprint.",
    );
  }

  const fingerprint =
    values.target !== undefined
      ? validateFingerprint(values.target)
      : undefined;

  const payload = values.version
    ? createUpdatePayload(values.version)
    : undefined;

  const config = loadConfig();

  console.log("\nPPM Development Notification Sender");
  console.log("-----------------------------------");

  console.log(
    "Mode:",
    mode === "send"
      ? "ACTUAL DELIVERY"
      : mode === "list"
        ? "LIST TARGETS"
        : "DRY RUN",
  );

  console.log("Worker:", config.workerUrl);
  console.log("Configuration: VALID");

  await verifyDeployedPublicKey(config);

  console.log("Deployed VAPID key: MATCH");

  const subscriptions = await getSubscriptions(config);

  const targets = createTargets(subscriptions);

  console.log("Registered subscriptions:", targets.length);

  if (mode === "list") {
    console.table(
      targets.map(({ fingerprint, provider }) => ({
        fingerprint,
        provider,
      })),
    );

    console.log("Notifications sent: 0");
    return;
  }

  if (!payload) {
    throw new Error("Notification payload is missing.");
  }

  console.log("Version:", payload.version);
  console.log("Payload:", JSON.stringify(payload));

  const selectedTarget = fingerprint
    ? findTarget(targets, fingerprint)
    : undefined;

  if (selectedTarget) {
    console.log("Selected fingerprint:", selectedTarget.fingerprint);

    console.log("Selected provider:", selectedTarget.provider);

    console.log("Selected subscriptions: 1");
  } else {
    console.log("Selected subscriptions: 0");
  }

  if (mode === "dry") {
    console.log("\nDry run completed.");
    console.log("Notifications sent: 0");
    return;
  }

  if (!selectedTarget) {
    throw new Error("No valid development subscription selected.");
  }

  console.log("\nSending development notification...");

  const result = await sendUpdateNotification(
    config,
    selectedTarget.subscription,
    payload,
  );

  console.log("HTTP status:", result.statusCode ?? "Unavailable");

  console.log("Result:", result.message);

  console.log("Accepted by push service:", result.success ? 1 : 0);

  console.log("Failed:", result.success ? 0 : 1);

  console.log("Expired subscriptions:", result.expired ? 1 : 0);

  if (!result.success) {
    process.exitCode = 1;
  }
}

main().catch((error: unknown) => {
  const message =
    error instanceof Error ? error.message : "Unexpected sender error.";

  console.error("\nSender stopped:", message);

  process.exitCode = 1;
});
