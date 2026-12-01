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
    const inventoryVersion = "japs-camera-list-2026-11-30-v5-mxf-dash-cleanup";
    if (localStorage.getItem("ppm_camera_management_inventory_version") === inventoryVersion) {
        return;
    }

    const inventory = window.PPMCAMERA_INVENTORY || [];
    if (!inventory.length) {
        throw new Error("Camera inventory file could not be loaded.");
    }

    // Safe inventory migration: keep existing custom stations, custom cameras,
    // and all cleaning history. Reuse existing base station IDs where possible.
    // Imported cameras are matched by camera number + source, then reassigned
    // to their new station group without replacing their record IDs.
    function getStationGroup(camera) {
        const cameraNo = camera.cameraNo || "";
        const description = camera.description || "";
        const source = camera.source || "";
        if (/^GSF/i.test(cameraNo) || /SHOCK\s*FENCE/i.test(source) ||
            /SHOCK\s*FENCE/i.test(description) || /^[A-Z]SF\d+/i.test(cameraNo)) {
            return "Shock Fence";
        }
        if (/SEA\s*[-]?\s*SIDE|SEASIDE/i.test(description) ||
            /SEA\s*[-]?\s*SIDE|SEASIDE/i.test(source)) {
            return "Seaside";
        }
        return "";
    }

    const existingStations = await getAll("stations");
    const existingCameras = await getAll("cameras");
    const stationByName = new Map(existingStations.map((station) => [station.name, station]));
    const stationEntries = new Map();

    inventory.forEach((camera) => {
        const group = getStationGroup(camera);
        const stationName = group || camera.station;
        if (!stationEntries.has(stationName)) {
            const existing = stationByName.get(stationName);
            stationEntries.set(stationName, existing || {
                id: createId(),
                name: stationName
            });
        }
    });

    for (const station of stationEntries.values()) {
        if (!stationByName.has(station.name)) {
            await saveRecord("stations", station);
            stationByName.set(station.name, station);
        }
    }

    const cameraByInventoryKey = new Map();
    existingCameras.forEach((camera) => {
        const key = `${String(camera.cameraNo || camera.name).replace(/-/g, "")}::${camera.source || ""}`;
        if (!cameraByInventoryKey.has(key)) cameraByInventoryKey.set(key, camera);
    });

    for (const item of inventory) {
        const group = getStationGroup(item);
        const stationName = group || item.station;
        const station = stationEntries.get(stationName);
        const key = `${String(item.cameraNo).replace(/-/g, "")}::${item.source || ""}`;
        const existing = cameraByInventoryKey.get(key);

        const record = {
            ...(existing || { id: createId() }),
            stationId: station.id,
            name: item.cameraNo,
            cameraNo: item.cameraNo,
            description: item.description,
            source: item.source
        };
        await saveRecord("cameras", record);
    }

    // Normalize legacy camera IDs and saved history labels without losing records.
    const currentCameras = await getAll("cameras");
    for (const camera of currentCameras) {
        const normalizedName = String(camera.cameraNo || camera.name || "").replace(/-/g, "");
        if (camera.cameraNo !== normalizedName || camera.name !== normalizedName) {
            camera.cameraNo = normalizedName;
            camera.name = normalizedName;
            await saveRecord("cameras", camera);
        }
    }

    const historySessions = await getAll("sessions");
    for (const session of historySessions) {
        const normalizedNames = (session.cameraNames || []).map((name) => String(name).replace(/-/g, ""));
        if (normalizedNames.some((name, index) => name !== session.cameraNames[index])) {
            session.cameraNames = normalizedNames;
            await saveRecord("sessions", session);
        }
    }

    // Remove obsolete per-station fence groups created by the previous split
    // migration, but only when no camera still references them.
    const allCamerasAfterImport = await getAll("cameras");
    const referencedStationIds = new Set(allCamerasAfterImport.map((camera) => camera.stationId));
    for (const oldStation of existingStations) {
        if (/\\s-\\s(?:Shock Fence|Seaside)$/i.test(oldStation.name) &&
            !referencedStationIds.has(oldStation.id)) {
            await deleteRecord("stations", oldStation.id);
        }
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

// Backup of ONE saved report (used by "Delete" in Cleaning history).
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

    // A single-record backup only adds / updates that record. It never wipes the other history.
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