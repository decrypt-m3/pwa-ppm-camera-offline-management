/* One-time, recoverable consolidation of legacy daily reports. */
const historyMigrationKey = "ppm-history-migration-v35.3.17";
const historyRecoveryKey = "ppm-history-recovery-v35.3.17";

function planHistoryMigration(snapshot) {
    const dates = new Map();
    for (const row of snapshot) {
        if (!dates.has(row.date)) dates.set(row.date, []);
        dates.get(row.date).push(row);
    }
    const changes = [];
    const review = [];
    for (const [date, rows] of dates) {
        if (rows.length < 2) continue;
        const counts = new Map();
        let unsafe = !/^\d{4}-\d{2}-\d{2}$/.test(date);
        for (const row of rows) {
            if (!isValidCleaningSession(row)) unsafe = true;
            for (const group of getSessionGroups(row)) {
                if (
                    !normalizeStationKey(group) ||
                    !Array.isArray(group.cameraNames) ||
                    group.cameraNames.some((name) => typeof name !== "string" || !name.trim())
                )
                    unsafe = true;
            }
            for (const item of getSessionUnnumbered(row)) {
                const key = normalizeLocation(item.location);
                if (!key || !Number.isSafeInteger(item.count) || item.count < 1 || counts.has(key))
                    unsafe = true;
                counts.set(key, { ...item });
            }
        }
        if (unsafe) {
            review.push(date);
            continue;
        }
        const stations = mergeSessionGroups([], rows.flatMap(getSessionGroups));
        const unnumbered = [...counts.values()];
        const target = rows[0];
        const record = {
            ...target,
            stations,
            unnumbered,
            stationId: stations.length === 1 ? stations[0].stationId : "",
            stationName: (stations.length
                ? stations.map((g) => g.stationName)
                : unnumbered.map((r) => r.location)
            ).join(" + "),
            cameraNames: [...new Set(stations.flatMap((g) => g.cameraNames))],
            preparedBy: [...new Set(rows.map((r) => r.preparedBy).filter(Boolean))].join(", "),
            updatedAt: new Date().toISOString()
        };
        changes.push({
            record,
            ids: rows.map((r) => r.id),
            removed:
                rows.reduce((n, r) => n + countSessionCameras(r), 0) - countSessionCameras(record)
        });
    }
    return { changes, review };
}

function commitHistoryMigration(snapshot, changes) {
    return new Promise((resolve, reject) => {
        const tx = database.transaction("sessions", "readwrite");
        const store = tx.objectStore("sessions");
        tx.oncomplete = resolve;
        tx.onabort = () => reject(tx.error || new Error("History changed; migration aborted."));
        const request = store.getAll();
        request.onsuccess = () => {
            if (JSON.stringify(request.result) !== JSON.stringify(snapshot)) {
                tx.abort();
                return;
            }
            try {
                for (const { record, ids } of changes) {
                    store.put(record);
                    for (const id of ids) if (id !== record.id) store.delete(id);
                }
            } catch (error) {
                tx.abort();
            }
        };
    });
}

function downloadMigrationRecovery() {
    const raw = localStorage.getItem(historyRecoveryKey);
    if (!raw) return showToast("No migration recovery backup available.");
    const url = URL.createObjectURL(new Blob([raw], { type: "application/json" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "PPM_Pre_Migration_History.json";
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function runHistoryMigration() {
    try {
        if (localStorage.getItem(historyMigrationKey)) return;
        const snapshot = await getAll("sessions");
        const { changes, review } = planHistoryMigration(snapshot);
        if (changes.length) {
            const raw = JSON.stringify({
                version: 1,
                scope: "cleaning_history_only",
                exportedAt: new Date().toISOString(),
                sessions: snapshot
            });
            // Never overwrite a prior recovery snapshot, including after an interrupted run.
            const previous = localStorage.getItem(historyRecoveryKey);
            if (previous) {
                if (JSON.stringify(JSON.parse(previous).sessions) !== JSON.stringify(snapshot))
                    throw new Error("Existing recovery snapshot differs; use manual merge.");
            } else localStorage.setItem(historyRecoveryKey, raw);
            if (!localStorage.getItem(historyRecoveryKey))
                throw new Error("Recovery backup unavailable.");
            await commitHistoryMigration(snapshot, changes);
        }
        localStorage.setItem(historyMigrationKey, "complete");
        if (changes.length || review.length) {
            const result = await showAppDialog({
                title: "History optimization",
                message: `Dates consolidated: ${changes.length}\nDuplicate numbered cameras removed: ${changes.reduce((n, c) => n + c.removed, 0)}\nDates requiring manual review: ${review.length}\n${review.join(", ")}\n${changes.length ? "Recovery backup saved on this device." : "No automatic changes required."}`,
                buttons: changes.length
                    ? [
                          { label: "Download backup", value: "download" },
                          { label: "Done", value: "done" }
                      ]
                    : [{ label: "Done", value: "done" }]
            });
            if (result?.value === "download") downloadMigrationRecovery();
        }
    } catch (error) {
        console.error("History migration:", error);
        showToast("Automatic history merge could not finish. Use manual Merge after backing up.");
    }
}
