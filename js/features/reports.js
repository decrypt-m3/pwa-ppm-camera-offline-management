/* Cleaning report generation and storage. */

function getSessionGroups(session) {
    if (
        Array.isArray(session.stations) &&
        (session.stations.length || getSessionUnnumbered(session).length)
    ) {
        return session.stations;
    }

    return [
        {
            stationId: session.stationId || "",
            stationName: session.stationName,
            cameraNames: session.cameraNames
        }
    ];
}
function getSessionUnnumbered(session) {
    return Array.isArray(session.unnumbered) ? session.unnumbered : [];
}
function countSessionCameras(session) {
    return (
        getSessionGroups(session).reduce((sum, group) => sum + group.cameraNames.length, 0) +
        getSessionUnnumbered(session).reduce((sum, row) => sum + row.count, 0)
    );
}
function splitUnnumbered(groups, unnumbered) {
    const perGroup = groups.map(() => 0);
    const separate = [];

    unnumbered.forEach((row) => {
        const index = groups.findIndex(
            (group) => normalizeLocation(group.stationName) === normalizeLocation(row.location)
        );
        if (index >= 0) perGroup[index] += row.count;
        else separate.push(row);
    });

    return { perGroup, separate };
}
function buildReportGroups() {
    const app = window.ppmcamera;
    const keep = app.editingSession ? app.editingSession.keep : [];
    const groups = [];

    app.stations.forEach((station) => {
        const names = app.cameras
            .filter(
                (camera) => camera.stationId === station.id && app.selectedCameraIds.has(camera.id)
            )
            .map((camera) => camera.cameraNo || camera.name);
        keep.filter((item) => item.stationId === station.id).forEach((item) =>
            names.push(...item.names)
        );

        if (names.length) {
            groups.push({
                stationId: station.id,
                stationName: station.name,
                cameraNames: [...new Set(names)].sort((first, second) =>
                    first.localeCompare(second, undefined, { numeric: true })
                )
            });
        }
    });
    keep.filter((item) => !app.stations.some((station) => station.id === item.stationId)).forEach(
        (item) =>
            groups.push({
                stationId: item.stationId,
                stationName: item.stationName,
                cameraNames: [...item.names]
            })
    );

    return groups;
}

function generateCleaningReport(showPreview = true, refreshPreview = false, scope = "all") {
    const app = window.ppmcamera;
    app.currentReport = null;

    const unnumbered = (scope === "numbered" ? [] : app.unnumbered).map((row) => ({
        location: row.location,
        count: row.count
    }));

    const groups = scope === "unnumbered" ? [] : buildReportGroups();
    // Preview only: an empty draft can display today's saved history.
    // Never use this fallback in saveCleaningReport or history editing.
    if (
        (showPreview || refreshPreview) &&
        !app.editingSession &&
        !groups.length &&
        !unnumbered.length
    ) {
        if (quickEdit || quickBusy) return showToast("Apply or cancel quick edit first.");
        const date = getElement("cleanDate").value || getTodayDate();
        const sessions = app.sessions.filter((session) => session.date === date);
        if (!sessions.length) {
            getElement("reportText").value = "";
            getElement("reportPanel").classList.add("hidden");
            return showToast("No saved cleaning history for this date.");
        }
        const stations = mergeSessionGroups([], sessions.flatMap(getSessionGroups));
        const counts = new Map();
        for (const row of sessions.flatMap(getSessionUnnumbered)) {
            const key = normalizeLocation(row.location);
            const previous = counts.get(key);
            counts.set(key, {
                location: previous?.location || row.location,
                count: (previous?.count || 0) + row.count
            });
        }
        const names = [
            ...new Set(sessions.map((session) => (session.preparedBy || "").trim()).filter(Boolean))
        ];
        app.currentReport = {
            date,
            stationName: stations.map((group) => group.stationName).join(" + "),
            stations,
            unnumbered: [...counts.values()],
            preparedBy: names.join(", ")
        };
        getElement("reportText").value = formatCleaningReport(app.currentReport);
        const panel = getElement("reportPanel");
        panel.classList.remove("hidden");
        if (showPreview) panel.scrollIntoView({ behavior: "smooth", block: "start" });
        return;
    }
    if (groups.length === 0 && getSelectedStations().length === 0 && unnumbered.length === 0) {
        return showToast("Please choose at least one station.");
    }

    if (groups.length === 0 && unnumbered.length === 0) {
        return showToast("Select at least one cleaned camera.");
    }

    const editing = app.editingSession;
    const reportDate = getElement("cleanDate").value || getTodayDate();
    const typedName = app.sessions.find((row) => row.id === editing?.id)?.preparedBy || "";
    const reportGroups = groups;

    app.currentReport = {
        id: editing ? editing.id : createId(),
        stationId: reportGroups.length === 1 ? reportGroups[0].stationId : "",
        stationName: (reportGroups.length
            ? reportGroups.map((group) => group.stationName)
            : unnumbered.map((row) => row.location)
        ).join(" + "),
        date: reportDate,
        preparedBy: typedName,
        cameraNames: [...new Set(reportGroups.flatMap((group) => group.cameraNames))],
        stations: reportGroups,
        unnumbered,
        createdAt: editing ? editing.createdAt : new Date().toISOString()
    };

    if (editing) app.currentReport.updatedAt = new Date().toISOString();

    getElement("reportText").value = formatCleaningReport(app.currentReport);
    if (showPreview) {
        getElement("reportPanel").classList.remove("hidden");
        getElement("reportPanel").scrollIntoView({
            behavior: "smooth",
            block: "start"
        });
    } else {
        getElement("reportPanel").classList.add("hidden");
    }
}

function formatCleaningReport(session) {
    const groups = getSessionGroups(session);
    const { perGroup, separate } = splitUnnumbered(groups, getSessionUnnumbered(session));
    const noNumberLine = (count) => `Cameras without number: ${count}`;
    const separateTotal = separate.reduce((sum, row) => sum + row.count, 0);
    if (groups.length === 1 && separate.length === 0) {
        const total = groups[0].cameraNames.length + perGroup[0];
        return [
            "DEWA CAMERA CLEANING",
            "",
            `Station: *${session.stationName}*`,
            `Date: ${session.date}`,

            "",
            "Cleaned Cameras:",
            ...groups[0].cameraNames,
            ...(perGroup[0] ? [noNumberLine(perGroup[0])] : []),
            "",
            `Total Cleaned: ${total} Cameras`
        ].join("\n");
    }
    const lines = ["DEWA CAMERA CLEANING", "", `Date: ${session.date}`, ""];

    groups.forEach((group, index) => {
        lines.push(
            `Station: *${group.stationName}*`,
            "Cleaned Cameras:",
            ...group.cameraNames,
            ...(perGroup[index] ? [noNumberLine(perGroup[index])] : []),
            `Subtotal: ${group.cameraNames.length + perGroup[index]} Cameras`,
            ""
        );
    });

    if (separate.length) {
        lines.push(
            "Cameras without number:",
            ...separate.map(
                (row) => `*${row.location}*: ${row.count} Camera${row.count === 1 ? "" : "s"}`
            ),
            ...(separate.length > 1 ? [`Subtotal: ${separateTotal} Cameras`] : []),
            ""
        );
    }

    const total =
        groups.reduce((sum, group, index) => sum + group.cameraNames.length + perGroup[index], 0) +
        separateTotal;
    lines.push(
        `Total Cleaned: ${total} Cameras${groups.length > 1 ? ` (${groups.length} Stations)` : ""}`
    );

    return lines.join("\n");
}

async function copyCleaningReport() {
    const report = getElement("reportText").value;

    try {
        await navigator.clipboard.writeText(report);
        showToast("Report copied. Paste it into WhatsApp.");
    } catch (error) {
        getElement("reportText").select();
        document.execCommand("copy");
        showToast("Report copied. Paste it into WhatsApp.");
    }
}

async function shareCleaningReport() {
    const report = getElement("reportText").value;
    try {
        if (navigator.share) {
            await navigator.share({
                text: report,
                title: "DEWA Camera Cleaning"
            });
        } else {
            const whatsappUrl = `https://wa.me/?text=${encodeURIComponent(report)}`;
            window.open(whatsappUrl, "_blank", "noopener");
        }
    } catch (error) {
        if (error.name !== "AbortError") {
            const whatsappUrl = `https://wa.me/?text=${encodeURIComponent(report)}`;
            window.open(whatsappUrl, "_blank", "noopener");
        }
    }
}

function closeCleaningReport() {
    getElement("reportPanel").classList.add("hidden");
}

function normalizeStationKey(group) {
    return String(group.stationName || group.stationId || "")
        .trim()
        .toLowerCase()
        .replace(/\s+/g, " ");
}

function mergeSessionGroups(targetGroups, incomingGroups) {
    const merged = new Map();

    [...targetGroups, ...incomingGroups].forEach((group) => {
        const key = normalizeStationKey(group);
        if (!key) return;

        if (!merged.has(key)) {
            merged.set(key, {
                stationId: group.stationId || "",
                stationName: group.stationName || "Unknown station",
                cameraNames: []
            });
        }

        const existing = merged.get(key);
        if (!existing.stationId && group.stationId) existing.stationId = group.stationId;
        if (
            (!existing.stationName || existing.stationName === "Unknown station") &&
            group.stationName
        ) {
            existing.stationName = group.stationName;
        }
        existing.cameraNames.push(...(group.cameraNames || []));
    });

    return [...merged.values()]
        .map((group) => ({
            ...group,
            cameraNames: [
                ...new Map(
                    group.cameraNames.map((name) => [
                        String(name).trim().toUpperCase(),
                        String(name).trim()
                    ])
                ).values()
            ].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
        }))
        .sort((a, b) => a.stationName.localeCompare(b.stationName));
}

function getStationIdentityKeys(group) {
    const keys = [];
    if (group.stationId) keys.push(`id:${String(group.stationId).trim().toLowerCase()}`);
    if (group.stationName) {
        keys.push(`name:${String(group.stationName).trim().toLowerCase().replace(/\s+/g, " ")}`);
    }
    return keys;
}

function sessionOverlapsGroups(session, incomingGroups, incomingUnnumbered = []) {
    const existingKeys = new Set(getSessionGroups(session).flatMap(getStationIdentityKeys));
    const stationOverlap = incomingGroups.some((group) =>
        getStationIdentityKeys(group).some((key) => existingKeys.has(key))
    );
    const existingLocations = new Set(
        [
            ...getSessionGroups(session).map((group) => normalizeLocation(group.stationName)),
            ...getSessionUnnumbered(session).map((row) => normalizeLocation(row.location))
        ].filter(Boolean)
    );
    const incomingLocations = [
        ...incomingGroups.map((group) => normalizeLocation(group.stationName)),
        ...incomingUnnumbered.map((row) => normalizeLocation(row.location))
    ];
    return stationOverlap || incomingLocations.some((key) => key && existingLocations.has(key));
}
function saveMergedSession(record, duplicateIds, snapshot) {
    return new Promise((resolve, reject) => {
        const transaction = database.transaction("sessions", "readwrite");
        const store = transaction.objectStore("sessions");
        transaction.oncomplete = () => resolve(record);
        transaction.onabort = () =>
            reject(
                transaction.error ||
                    new Error("History changed or save aborted. Retry after refreshing.")
            );
        const request = store.getAll();
        request.onsuccess = () => {
            if (JSON.stringify(request.result) !== JSON.stringify(snapshot)) {
                transaction.abort();
                return;
            }
            try {
                store.put(record);
                for (const id of duplicateIds) {
                    if (id !== record.id) store.delete(id);
                }
            } catch (error) {
                transaction.abort();
            }
        };
    });
}

let reportSaveInProgress = false;

async function saveCleaningReport(scope = "all") {
    if (!["all", "numbered", "unnumbered"].includes(scope)) scope = "all";
    if (quickEdit || quickBusy) return showToast("Apply or cancel quick edit first.");
    if (reportSaveInProgress) return;
    reportSaveInProgress = true;
    try {
        const app = window.ppmcamera;
        if (app.editingSession) scope = "all";
        generateCleaningReport(false, false, scope);
        const report = app.currentReport;
        if (!report) return;
        const editing = app.editingSession;
        const sessions = await getAll("sessions");
        const matchingSessions = editing
            ? []
            : sessions.filter((session) => session.date === report.date);
        const preferred = editing
            ? sessions.find((session) => session.id === editing.id)
            : matchingSessions[0];
        if (editing && !preferred) {
            showToast("Original report not found.");
            return;
        }
        if (editing) {
            const loaded = app.sessions.find((session) => session.id === editing.id);
            if (JSON.stringify(loaded) !== JSON.stringify(preferred)) {
                showToast("Report changed. Reopen it before editing.");
                return;
            }
        }
        const hidden = getSessionGroups(report).filter(
            (group) => !app.selectedStationIds.has(group.stationId)
        );
        if (
            hidden.length &&
            !(await appConfirm(
                `These hidden locations are included in the save:\n${hidden.map((group) => `${group.stationName}: ${group.cameraNames.length} cameras`).join("\n")}`,
                "Include hidden cameras?"
            ))
        )
            return;
        if (editing) {
            const incoming = getSessionGroups(report);
            const removed = getSessionGroups(preferred).flatMap((group) => {
                const keys = getStationIdentityKeys(group);
                const names = new Set(
                    incoming
                        .filter((row) =>
                            getStationIdentityKeys(row).some((key) => keys.includes(key))
                        )
                        .flatMap((row) => row.cameraNames)
                );
                return group.cameraNames
                    .filter((name) => !names.has(name))
                    .map((name) => `${group.stationName}: ${name}`);
            });
            const reduced = getSessionUnnumbered(preferred).filter(
                (row) =>
                    getSessionUnnumbered(report)
                        .filter(
                            (item) =>
                                normalizeLocation(item.location) === normalizeLocation(row.location)
                        )
                        .reduce((sum, item) => sum + item.count, 0) < row.count
            );
            if (
                (removed.length || reduced.length) &&
                !(await appConfirm(
                    `${removed.length} saved numbered cameras would be removed${reduced.length ? `; ${reduced.length} unnumbered location counts would decrease` : ""}.\n${removed.slice(0, 12).join("\n")}${removed.length > 12 ? "\n…" : ""}\nContinue with permanent changes to this report?`,
                    "Warning: saved history will decrease"
                ))
            )
                return;
        }
        if (
            !(await appConfirm(
                editing
                    ? `Original: ${countSessionCameras(preferred)} cameras\nUpdated: ${countSessionCameras(report)} cameras\nSave these changes?`
                    : matchingSessions.length
                      ? "Merge into the saved report for this date?"
                      : "Save cleaning report to history?",
                editing ? "Save changes to history?" : "Confirm save"
            ))
        )
            return;
        let groups = getSessionGroups(report);
        let unnumbered = getSessionUnnumbered(report);
        if (matchingSessions.length) {
            groups = mergeSessionGroups(matchingSessions.flatMap(getSessionGroups), groups);
            const existingCounts = await reviewDailyCounts(matchingSessions);
            if (!existingCounts) return;
            const counts = new Map(
                existingCounts.map((row) => [normalizeLocation(row.location), row])
            );
            for (const row of unnumbered) {
                const key = normalizeLocation(row.location);
                const previous = counts.get(key);
                if (!previous) counts.set(key, { ...row });
                else if (
                    window.confirm(
                        `${row.location}: ${previous.count} unnumbered cameras already saved. Add ${row.count} additional cameras?\nOK = Add; Cancel = Do not add.`
                    )
                )
                    previous.count += row.count;
                else if (!window.confirm("Keep the previous unnumbered count and continue saving?"))
                    return;
            }
            unnumbered = [...counts.values()];
        }
        const record = {
            ...report,
            id: preferred?.id || report.id,
            stationId: groups.length === 1 ? groups[0].stationId : "",
            stationName: (groups.length
                ? groups.map((group) => group.stationName)
                : unnumbered.map((row) => row.location)
            ).join(" + "),
            preparedBy: editing
                ? report.preparedBy
                : report.preparedBy || preferred?.preparedBy || "",
            cameraNames: [...new Set(groups.flatMap((group) => group.cameraNames))],
            stations: groups,
            unnumbered,
            createdAt: preferred?.createdAt || report.createdAt,
            updatedAt: new Date().toISOString()
        };
        await saveMergedSession(
            record,
            matchingSessions.map((session) => session.id),
            sessions
        );
        app.currentReport = record;
        clearChecklistUndo();
        getElement("reportText").value = formatCleaningReport(record);
        if (editing) {
            exitEditMode();
            await app.refreshData();
            navigateTo("history");
            showToast("Saved report updated.");
            return;
        }
        await app.refreshData();
        if (scope !== "unnumbered") app.selectedCameraIds.clear();
        if (scope !== "numbered") app.unnumbered = [];
        renderNoNumberList();
        renderCameraChecklist();
        const choice = await showAppDialog({
            title: "Saved to History",
            message: "View your saved report in History.",
            buttons: [
                { label: "View History", value: "history", className: "soft" },
                { label: "Continue Cleaning", value: "continue", className: "primary" }
            ]
        });
        if (choice?.value === "history") navigateTo("history");
    } catch (error) {
        console.error("Cleaning report save failed:", error);
        showToast("Unable to complete report saving. Check history before retrying.");
    } finally {
        reportSaveInProgress = false;
    }
}
function refreshOpenReportPreview() {
    const panel = getElement("reportPanel");
    if (!panel || panel.classList.contains("hidden")) return;

    generateCleaningReport(false, true);
    if (window.ppmcamera.currentReport) {
        getElement("reportText").value = formatCleaningReport(window.ppmcamera.currentReport);
        panel.classList.remove("hidden");
    } else {
        panel.classList.add("hidden");
    }
}
function exitEditMode() {
    clearChecklistUndo();
    const app = window.ppmcamera;

    app.editingSession = null;
    app.currentReport = null;
    app.selectedStationIds.clear();
    app.selectedCameraIds.clear();
    app.unnumbered = [];

    getElement("reportPanel").classList.add("hidden");
    getElement("cleanDate").value = getTodayDate();
}

// Overlapping unnumbered totals cannot be deduplicated by name alone.
async function reviewDailyCounts(sessions) {
    const counts = new Map();
    for (const row of sessions.flatMap(getSessionUnnumbered)) {
        const key = normalizeLocation(row.location);
        const previous = counts.get(key);
        if (!previous) {
            counts.set(key, { ...row });
            continue;
        }
        const choice = await showAppDialog({
            title: "Review overlapping counts",
            message: `${row.location}: ${previous.count} and ${row.count} cameras. Choose only after checking whether they overlap.`,
            buttons: [
                { label: "Cancel", value: "cancel" },
                { label: "Keep larger count", value: "max" },
                { label: "Add both counts", value: "add" }
            ]
        });
        if (!choice || choice.value === "cancel") return null;
        previous.count =
            choice.value === "add"
                ? previous.count + row.count
                : Math.max(previous.count, row.count);
    }
    return [...counts.values()];
}
async function consolidateHistoryDate(date) {
    if (reportSaveInProgress || window.ppmcamera.editingSession)
        return showToast("Finish the current edit first.");
    reportSaveInProgress = true;
    try {
        const snapshot = await getAll("sessions");
        const rows = snapshot.filter((row) => row.date === date);
        if (rows.length < 2) return;
        const groups = mergeSessionGroups([], rows.flatMap(getSessionGroups));
        const unnumbered = await reviewDailyCounts(rows);
        if (!unnumbered) return;
        const target = rows[0];
        const record = {
            ...target,
            stations: groups,
            unnumbered,
            stationId: groups.length === 1 ? groups[0].stationId : "",
            stationName: (groups.length
                ? groups.map((g) => g.stationName)
                : unnumbered.map((r) => r.location)
            ).join(" + "),
            cameraNames: [...new Set(groups.flatMap((g) => g.cameraNames))],
            updatedAt: new Date().toISOString()
        };
        if (
            !(await appConfirm(
                `Merge ${rows.length} reports into one for ${date}? New total: ${countSessionCameras(record)} cameras. Export a history backup before continuing.`,
                "Consolidate daily reports?"
            ))
        )
            return;
        await saveMergedSession(
            record,
            rows.map((r) => r.id),
            snapshot
        );
        await window.ppmcamera.refreshData();
        showToast("Daily reports consolidated.");
    } catch (error) {
        console.error(error);
        showToast("Consolidation failed. Refresh and retry.");
    } finally {
        reportSaveInProgress = false;
    }
}
