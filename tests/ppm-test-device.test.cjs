const assert = require("node:assert/strict");
const { test } = require("node:test");
const { endpointHash, selectSubscription } = require("../push-backend/test-device.cjs");

const edge = { endpoint: "https://wns2-pn1p.notify.windows.com/synthetic" };
const firefox = { endpoint: "https://updates.push.services.mozilla.com/synthetic" };

test("manual push test selects exactly the browser identified by full hash", () => {
    assert.equal(selectSubscription([edge, firefox], endpointHash(edge.endpoint)), edge);
    assert.equal(selectSubscription([edge, firefox], endpointHash(firefox.endpoint)), firefox);
});

test("manual push test fails closed for missing, invalid, unregistered or duplicate targets", () => {
    assert.throws(() => selectSubscription([edge], undefined));
    assert.throws(() => selectSubscription([edge], "short"));
    assert.throws(() => selectSubscription([edge], endpointHash(firefox.endpoint)));
    assert.throws(() => selectSubscription([edge, edge], endpointHash(edge.endpoint)));
});
