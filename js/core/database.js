/*
 * DATABASE MODULE
 * All records are stored in this browser/device using IndexedDB.
 * No cloud database or network synchronization is used.
 */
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

async function seedDemoData() {
    const inventoryVersion = "japs-camera-list-2026-11-28-v2";
    if (localStorage.getItem("ppm_camera_management_inventory_version") === inventoryVersion) {
        return;
    }

    const inventory = window.PPMCAMERA_INVENTORY || [];
    if (!inventory.length) {
        throw new Error("Camera inventory file could not be loaded.");
    }

    /*
     * First-time inventory update:
     * Replace the old demonstration/custom station and camera list with the
     * supplied JAPS list. Cleaning history is kept on this device.
     */
    await clearTable("cameras");
    await clearTable("stations");

    const stationMap = new Map();
    const stationNames = [...new Set(inventory.map((camera) => camera.station))]
        .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));

    for (const stationName of stationNames) {
        const stationId = createId();
        stationMap.set(stationName, stationId);
        await saveRecord("stations", {
            id: stationId,
            name: stationName
        });
    }

    for (const camera of inventory) {
        await saveRecord("cameras", {
            id: createId(),
            stationId: stationMap.get(camera.station),
            name: camera.cameraNo,
            cameraNo: camera.cameraNo,
            description: camera.description,
            source: camera.source
        });
    }

    localStorage.setItem("ppm_camera_management_inventory_version", inventoryVersion);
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

    await clearTable("sessions");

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