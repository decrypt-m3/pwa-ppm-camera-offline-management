/* Local database and migration routines. */

const DB_NAME = "PPM Camera ManagementDB";
const DB_VERSION = 1;
let database = null;

function openDatabase() {
    return new Promise((resolve, reject) => {
        const request = indexedDB.open(DB_NAME, DB_VERSION);

        request.onupgradeneeded = () => {
            const db = request.result;
            ["stations", "cameras", "sessions"].forEach((tableName) => {
                if (!db.objectStoreNames.contains(tableName)) {
                    db.createObjectStore(tableName, { keyPath: "id" });
                }
            });
        };

        request.onsuccess = () => {
            database = request.result;
            resolve(database);
        };

        request.onerror = () => reject(request.error);
    });
}

function getStore(tableName, mode = "readonly") {
    return database.transaction(tableName, mode).objectStore(tableName);
}

function getAll(tableName) {
    return new Promise((resolve, reject) => {
        const request = getStore(tableName).getAll();
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
    });
}

function saveRecord(tableName, record) {
    return new Promise((resolve, reject) => {
        const request = getStore(tableName, "readwrite").put(record);
        request.onsuccess = () => resolve(record);
        request.onerror = () => reject(request.error);
    });
}

function deleteRecord(tableName, id) {
    return new Promise((resolve, reject) => {
        const request = getStore(tableName, "readwrite").delete(id);
        request.onsuccess = () => resolve();
        request.onerror = () => reject(request.error);
    });
}

function clearTable(tableName) {
    return new Promise((resolve, reject) => {
        const request = getStore(tableName, "readwrite").clear();
        request.onsuccess = () => resolve();
        request.onerror = () => reject(request.error);
    });
}

function createId() {
    return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
}

const INVENTORY_VERSION = "ppm-camera-inventory-v5";
const INVENTORY_MARKER = "ppm_camera_management_inventory_version";

// Only repair the known legacy inventory layout; never deduplicate arbitrary imports.
function repairLegacyCameraDuplicates(stations, cameras, sessions, inventory, marker) {
    if (!marker || !marker.endsWith("-camera-list-2026-11-30-v5-mxf-dash-cleanup")) return [];
    const locationNames = new Map(stations.map(station => [station.id, station.name]));
    const bundled = new Set(inventory.map(item => JSON.stringify([item.station, item.cameraNo])));
    const groups = new Map();
    for (const camera of cameras) {
        const key = JSON.stringify([camera.stationId, camera.cameraNo]);
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(camera);
    }
    const history = JSON.stringify(sessions);
    const removable = [];
    for (const group of groups.values()) {
        if (group.length !== 3) continue;
        const first = group[0];
        if (!bundled.has(JSON.stringify([locationNames.get(first.stationId), first.cameraNo]))) continue;
        if (!group.every(camera =>
            typeof camera.id === "string" &&
            typeof camera.source === "string" && camera.source &&
            typeof camera.description === "string" &&
            camera.name === camera.cameraNo &&
            Object.keys(camera).sort().join(",") === "cameraNo,description,id,name,source,stationId" &&
            camera.source === first.source && camera.description === first.description &&
            !history.includes(JSON.stringify(camera.id))
        )) continue;
        // IndexedDB getAll returns records in primary-key order. Keep the first ID.
        removable.push(...group.slice(1).map(camera => camera.id));
    }
    return removable;
}

async function seedDemoData({ reset = false } = {}) {
    const marker = localStorage.getItem(INVENTORY_MARKER);
    if (!reset && marker === INVENTORY_VERSION) return;

    const inventory = window.PPMCAMERA_INVENTORY || [];
    await new Promise((resolve, reject) => {
        const transaction = database.transaction(["stations", "cameras", "sessions"], "readwrite");
        const stations = transaction.objectStore("stations");
        const cameras = transaction.objectStore("cameras");
        const sessions = transaction.objectStore("sessions");
        let failure;
        transaction.oncomplete = () => resolve();
        transaction.onabort = () => reject(failure || transaction.error || new Error("Inventory transaction aborted."));

        const stationCount = stations.count();
        const cameraCount = cameras.count();
        const sessionCount = sessions.count();
        sessionCount.onsuccess = () => {
            try {
                const existing = Boolean(marker !== null || stationCount.result || cameraCount.result || sessionCount.result);
                if (!reset && existing) {
                    const stationRecords = stations.getAll();
                    const cameraRecords = cameras.getAll();
                    const sessionRecords = sessions.getAll();
                    sessionRecords.onsuccess = () => {
                        try {
                            const removable = repairLegacyCameraDuplicates(
                                stationRecords.result, cameraRecords.result,
                                sessionRecords.result, inventory, marker
                            );
                            for (const id of removable) cameras.delete(id);
                        } catch (error) {
                            failure = error;
                            transaction.abort();
                        }
                    };
                    return;
                }
                if (!inventory.length) throw new Error("Camera inventory file could not be loaded.");
                if (reset) {
                    stations.clear();
                    cameras.clear();
                    sessions.clear();
                }
                const stationIds = new Map();
                const seen = new Set();
                for (const item of inventory) {
                    // Also supports the previous inventory format during development.
                    const name = item.cameraNo;
                    const description = item.description || "";
                    const source = item.source || "";
                    const stationName = /^GSF/i.test(name) || /SHOCK\s*FENCE/i.test(source) ||
                        /SHOCK\s*FENCE/i.test(description) || /^[A-Z]SF\d+/i.test(name)
                        ? "Shock Fence"
                        : /SEA\s*[-]?\s*SIDE|SEASIDE/i.test(description) ||
                          /SEA\s*[-]?\s*SIDE|SEASIDE/i.test(source) ? "Seaside" : item.station;
                    if (!stationIds.has(stationName)) {
                        const id = createId();
                        stationIds.set(stationName, id);
                        stations.add({ id, name: stationName });
                    }
                    const key = JSON.stringify([stationName, name]);
                    if (seen.has(key)) continue;
                    seen.add(key);
                    cameras.add({
                        id: createId(),
                        stationId: stationIds.get(stationName),
                        name,
                        cameraNo: name,
                        description: ""
                    });
                }
            } catch (error) {
                failure = error;
                transaction.abort();
            }
        };
    });
    localStorage.setItem(INVENTORY_MARKER, INVENTORY_VERSION);
}

function deleteLocationInventory(stationId, removeLocation = false) {
    return new Promise((resolve, reject) => {
        const transaction = database.transaction(["stations", "cameras"], "readwrite");
        transaction.oncomplete = () => resolve();
        transaction.onabort = () => reject(transaction.error || new Error("Deletion aborted."));
        const request = transaction.objectStore("cameras").openCursor();
        request.onsuccess = () => {
            const cursor = request.result;
            if (!cursor) {
                if (removeLocation) transaction.objectStore("stations").delete(stationId);
                return;
            }
            if (cursor.value.stationId === stationId) cursor.delete();
            cursor.continue();
        };
    });
}

async function exportDatabase() {
    return {
        version: 1,
        exportedAt: new Date().toISOString(),
        stations: await getAll("stations"),
        cameras: await getAll("cameras"),
        sessions: await getAll("sessions")
    };
}

async function importDatabase(backup) {
    const validBackup =
        backup &&
        Array.isArray(backup.stations) &&
        Array.isArray(backup.cameras) &&
        Array.isArray(backup.sessions);

    if (!validBackup) {
        throw new Error("Invalid PPM Camera Management backup file.");
    }

    for (const tableName of ["stations", "cameras", "sessions"]) {
        await clearTable(tableName);
    }

    for (const station of backup.stations) await saveRecord("stations", station);
    for (const camera of backup.cameras) await saveRecord("cameras", camera);
    for (const session of backup.sessions) await saveRecord("sessions", session);
}

async function exportCleaningHistoryBackup() {
    return {
        version: 1,
        scope: "cleaning_history_only",
        exportedAt: new Date().toISOString(),
        sessions: await getAll("sessions")
    };
}
async function exportSingleCleaningRecordBackup(session) {
    return {
        version: 1,
        scope: "cleaning_record_only",
        exportedAt: new Date().toISOString(),
        sessions: [session]
    };
}

function isValidCleaningSession(session) {
    return Boolean(
        session &&
        typeof session === "object" &&
        typeof session.id === "string" &&
        session.id.trim() &&
        typeof session.stationName === "string" &&
        typeof session.date === "string" &&
        Array.isArray(session.cameraNames)
    );
}

async function importCleaningHistoryBackup(backup) {
    const validHistoryBackup =
        backup &&
        typeof backup === "object" &&
        Array.isArray(backup.sessions) &&
        backup.sessions.every(isValidCleaningSession);

    if (!validHistoryBackup) {
        throw new Error("Invalid cleaning history backup file.");
    }
    if (backup.scope !== "cleaning_record_only") {
        await clearTable("sessions");
    }

    for (const session of backup.sessions) {
        await saveRecord("sessions", {
            ...session,
            cameraNames: session.cameraNames.map((name) => String(name))
        });
    }
}

async function clearCleaningHistory() {
    await clearTable("sessions");
}