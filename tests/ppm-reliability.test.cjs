const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { test } = require("node:test");

// Small IDB test double: staged writes are applied only at transaction completion.
// Real-browser regression testing is still required before deployment.
function mockDatabase() {
    const data = new Map(["stations", "cameras", "sessions"].map((name) => [name, new Map()]));
    return {
        transaction(names, mode) {
            const tables = Array.isArray(names) ? names : [names];
            const staged = new Map(tables.map((name) => [name, new Map(data.get(name))]));
            let aborted = false;
            const tx = {
                objectStore(name) {
                    return {
                        put(record) {
                            const clone = structuredClone(record);
                            staged.get(name).set(clone.id, clone);
                            return {};
                        },
                        delete(id) {
                            staged.get(name).delete(id);
                            return {};
                        },
                        clear() {
                            staged.get(name).clear();
                            return {};
                        },
                        getAll() {
                            const request = {};
                            queueMicrotask(() => {
                                request.result = [...staged.get(name).values()].map((value) =>
                                    structuredClone(value)
                                );
                                request.onsuccess?.();
                            });
                            return request;
                        }
                    };
                },
                abort() {
                    aborted = true;
                    queueMicrotask(() => tx.onabort?.());
                }
            };
            setImmediate(() => {
                if (aborted) return;
                if (mode === "readwrite") for (const [name, rows] of staged) data.set(name, rows);
                tx.oncomplete?.();
            });
            return tx;
        }
    };
}
function source(file) {
    return fs.readFileSync(path.join(__dirname, "..", file), "utf8");
}
test("database validation, safe replacement and empty inventory detection", async () => {
    const data = mockDatabase(),
        markers = new Map();
    const storage = {
        getItem: (key) => markers.get(key) ?? null,
        setItem: (key, val) => markers.set(key, val)
    };
    const inventory = [
        { station: "TEST", cameraNo: "T-01", description: "Test", source: "Test" },
        { station: "TEST", cameraNo: "T02", description: "Test", source: "Test" }
    ];
    const context = vm.createContext({
        mock: data,
        window: { PPMCAMERA_INVENTORY: inventory },
        localStorage: storage,
        console
    });
    vm.runInContext(source("js/core/database.js") + "\ndatabase=mock;", context);
    const run = (expression) => vm.runInContext(expression, context);
    assert.equal(await run("seedDemoData()"), "new-local-inventory");
    const session = { id: "s1", stationName: "TEST", date: "2026-12-17", cameraNames: ["T01"] };
    context.session = session;
    await run('saveRecord("sessions",session)');
    const good = await run("exportDatabase()");
    context.good = good;
    assert.equal(good.cameras.length, 2);
    assert.equal(good.sessions.length, 1);
    await assert.rejects(run("importDatabase({stations:[],cameras:[],sessions:[]})"));
    await assert.rejects(run("importCleaningHistoryBackup({sessions:[]})"));
    await assert.rejects(
        run('importDatabase({...good,cameras:[{...good.cameras[0],stationId:"bogus"}]})')
    );
    await assert.rejects(
        run("importDatabase({...good,sessions:[{...session,uncloneable:()=>{}}]})")
    );
    for (const name of ["stations", "cameras", "sessions"]) {
        assert.equal(
            JSON.stringify(await run('getAll("' + name + '")')),
            JSON.stringify(good[name])
        );
    }
    await run(
        'importCleaningHistoryBackup({scope:"cleaning_record_only",sessions:[{...session,id:"s2"}]})'
    );
    assert.equal((await run('getAll("sessions")')).length, 2);
    await run('importCleaningHistoryBackup({scope:"cleaning_history_only",sessions:[session]})');
    assert.equal((await run('getAll("sessions")')).length, 1);
    await run('clearTable("cameras")');
    await run('clearTable("stations")');
    assert.equal(await run("seedDemoData()"), "missing-inventory");
    assert.equal((await run('getAll("sessions")')).length, 1);
    await run("importDatabase(good)");
    assert.equal((await run('getAll("cameras")')).length, 2);
    context.window.PPMCAMERA_INVENTORY = [];
    await assert.rejects(run("seedDemoData({reset:true})"));
    assert.equal((await run('getAll("sessions")')).length, 1);
    context.window.PPMCAMERA_INVENTORY = inventory;
    await run("seedDemoData({reset:true})");
    assert.equal((await run('getAll("cameras")')).length, 2);
    assert.equal((await run('getAll("sessions")')).length, 0);
});
test("push update includes dotted version and does not fail notification on update error", async () => {
    const handlers = {},
        titles = [];
    let checks = 0;
    const context = vm.createContext({
        URL,
        console: { warn() {} },
        self: {
            registration: {
                scope: "https://example.test/",
                showNotification: async (title) => titles.push(title),
                update: async () => {
                    checks++;
                    throw Error("offline");
                }
            },
            addEventListener: (type, callback) => (handlers[type] = callback)
        }
    });
    vm.runInContext(source("service-worker.js"), context);
    for (const version of ["v35", "v35.3.19", "invalid"]) {
        let wait;
        handlers.push({
            data: { json: () => ({ version }) },
            waitUntil: (promise) => (wait = promise)
        });
        await wait;
    }
    assert.equal(checks, 3);
    assert.deepEqual(titles, [
        "PPM update available · v35",
        "PPM update available · v35.3.19",
        "PPM update available"
    ]);
});
