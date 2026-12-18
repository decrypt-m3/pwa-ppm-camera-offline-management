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

// Resolve writes only after the transaction has committed, not merely after a put.
function runWriteTransaction(tableNames, write) {
    return new Promise((resolve, reject) => {
        const tx = database.transaction(tableNames, "readwrite");
        let writeError;
        tx.oncomplete = () => resolve();
        tx.onabort = () =>
            reject(writeError || tx.error || new Error("Database transaction aborted."));
        try {
            write(tx);
        } catch (error) {
            writeError = error;
            tx.abort();
        }
    });
}

async function saveRecord(tableName, record) {
    await runWriteTransaction([tableName], (tx) => tx.objectStore(tableName).put(record));
    return record;
}

function deleteRecord(tableName, id) {
    return runWriteTransaction([tableName], (tx) => tx.objectStore(tableName).delete(id));
}

function clearTable(tableName) {
    return runWriteTransaction([tableName], (tx) => tx.objectStore(tableName).clear());
}

// All clears and puts belong to one transaction. Any failed write rolls back all of them.
function writeBackupAtomically(tables, replace = true) {
    return runWriteTransaction(Object.keys(tables), (tx) => {
        for (const [tableName, records] of Object.entries(tables)) {
            const store = tx.objectStore(tableName);
            if (replace) store.clear();
            for (const record of records) store.put(record);
        }
    });
}

function createId() {
    return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
}

async function seedDemoData({ reset = false } = {}) {
    const inventoryVersion = "japs-camera-list-2026-11-30-v5-mxf-dash-cleanup";
    const inventoryKey = "ppm_camera_management_inventory_version";
    const storedVersion = localStorage.getItem(inventoryKey);
    const existingStations = await getAll("stations");
    const existingCameras = await getAll("cameras");

    // A previous seed marker does not prove the records still exist.
    if (!reset && storedVersion && (!existingStations.length || !existingCameras.length)) {
        return "missing-inventory";
    }
    if (!reset && storedVersion === inventoryVersion) return "unchanged";

    const inventory = window.PPMCAMERA_INVENTORY || [];
    if (!inventory.length) {
        throw new Error("Camera inventory file could not be loaded.");
    }
    function getStationGroup(camera) {
        const cameraNo = camera.cameraNo || "";
        const description = camera.description || "";
        const source = camera.source || "";
        if (
            /^GSF/i.test(cameraNo) ||
            /SHOCK\s*FENCE/i.test(source) ||
            /SHOCK\s*FENCE/i.test(description) ||
            /^[A-Z]SF\d+/i.test(cameraNo)
        ) {
            return "Shock Fence";
        }
        if (
            /SEA\s*[-]?\s*SIDE|SEASIDE/i.test(description) ||
            /SEA\s*[-]?\s*SIDE|SEASIDE/i.test(source)
        ) {
            return "Seaside";
        }
        return "";
    }

    if (reset) {
        const stationMap = new Map();
        const cameras = inventory.map((item) => {
            const stationName = getStationGroup(item) || item.station;
            if (!stationMap.has(stationName)) {
                stationMap.set(stationName, { id: createId(), name: stationName });
            }
            const station = stationMap.get(stationName);
            const name = String(item.cameraNo).replace(/-/g, "");
            return {
                id: createId(),
                stationId: station.id,
                name,
                cameraNo: name,
                description: item.description,
                source: item.source
            };
        });
        await writeBackupAtomically({ stations: [...stationMap.values()], cameras, sessions: [] });
        try {
            localStorage.setItem(inventoryKey, inventoryVersion);
        } catch (error) {
            console.warn("Inventory marker could not be saved:", error);
        }
        return "reset";
    }

    const stationByName = new Map(existingStations.map((station) => [station.name, station]));
    const stationEntries = new Map();

    inventory.forEach((camera) => {
        const group = getStationGroup(camera);
        const stationName = group || camera.station;
        if (!stationEntries.has(stationName)) {
            const existing = stationByName.get(stationName);
            stationEntries.set(
                stationName,
                existing || {
                    id: createId(),
                    name: stationName
                }
            );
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
        const normalizedNames = (session.cameraNames || []).map((name) =>
            String(name).replace(/-/g, "")
        );
        if (normalizedNames.some((name, index) => name !== session.cameraNames[index])) {
            session.cameraNames = normalizedNames;
            await saveRecord("sessions", session);
        }
    }
    const allCamerasAfterImport = await getAll("cameras");
    const referencedStationIds = new Set(allCamerasAfterImport.map((camera) => camera.stationId));
    for (const oldStation of existingStations) {
        if (
            /\\s-\\s(?:Shock Fence|Seaside)$/i.test(oldStation.name) &&
            !referencedStationIds.has(oldStation.id)
        ) {
            await deleteRecord("stations", oldStation.id);
        }
    }

    localStorage.setItem(inventoryKey, inventoryVersion);
    return !storedVersion &&
        !existingStations.length &&
        !existingCameras.length &&
        !historySessions.length
        ? "new-local-inventory"
        : "seeded";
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

function validUniqueIds(records) {
    return (
        Array.isArray(records) &&
        records.every((record) => record && typeof record.id === "string" && record.id.trim()) &&
        new Set(records.map((record) => record.id)).size === records.length
    );
}

async function importDatabase(backup) {
    const validBackup =
        backup &&
        validUniqueIds(backup.stations) &&
        backup.stations.length > 0 &&
        validUniqueIds(backup.cameras) &&
        backup.cameras.length > 0 &&
        validUniqueIds(backup.sessions) &&
        backup.stations.every(
            (station) => typeof station.name === "string" && station.name.trim()
        ) &&
        backup.sessions.every(isValidCleaningSession);

    if (!validBackup) throw new Error("Invalid or empty PPM full backup.");
    const stationIds = new Set(backup.stations.map((station) => station.id));
    if (
        !backup.cameras.every(
            (camera) =>
                typeof (camera.cameraNo || camera.name) === "string" &&
                (camera.cameraNo || camera.name).trim() &&
                stationIds.has(camera.stationId)
        )
    )
        throw new Error("Invalid camera or station relationship in backup.");

    await writeBackupAtomically({
        stations: backup.stations,
        cameras: backup.cameras,
        sessions: backup.sessions
    });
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
        validUniqueIds(backup.sessions) &&
        backup.sessions.length > 0 &&
        backup.sessions.every(isValidCleaningSession);
    if (!validHistoryBackup) throw new Error("Invalid or empty cleaning history backup.");
    if (backup.scope === "cleaning_record_only" && backup.sessions.length !== 1) {
        throw new Error("Invalid single-report backup.");
    }
    const sessions = backup.sessions.map((session) => ({
        ...session,
        cameraNames: session.cameraNames.map((name) => String(name))
    }));
    await writeBackupAtomically({ sessions }, backup.scope !== "cleaning_record_only");
}

async function clearCleaningHistory() {
    await clearTable("sessions");
}
