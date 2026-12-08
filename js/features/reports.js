/* Cleaning report generation and storage. */

function getSessionGroups(session) {
    if (Array.isArray(session.stations) &&
        (session.stations.length || getSessionUnnumbered(session).length)) {
        return session.stations;
    }

    return [{
        stationId: session.stationId || "",
        stationName: session.stationName,
        cameraNames: session.cameraNames
    }];
}
function getSessionUnnumbered(session) {
    return Array.isArray(session.unnumbered) ? session.unnumbered : [];
}
function countSessionCameras(session) {
    return session.cameraNames.length +
        getSessionUnnumbered(session).reduce((sum, row) => sum + row.count, 0);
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

    getSelectedStations().forEach((station) => {
        const names = app.cameras
            .filter((camera) =>
                camera.stationId === station.id &&
                app.selectedCameraIds.has(camera.id)
            )
            .map((camera) => camera.cameraNo || camera.name);
        keep.filter((item) => item.stationId === station.id)
            .forEach((item) => names.push(...item.names));

        if (names.length) {
            groups.push({
                stationId: station.id,
                stationName: station.name,
                cameraNames: [...new Set(names)].sort(
                    (first, second) => first.localeCompare(second, undefined, { numeric: true })
                )
            });
        }
    });
    keep.filter((item) => !app.stations.some((station) => station.id === item.stationId))
        .forEach((item) => groups.push({
            stationId: item.stationId,
            stationName: item.stationName,
            cameraNames: [...item.names]
        }));

    return groups;
}

function generateCleaningReport(showPreview = true, warn = true) {
    const app = window.ppmcamera;
    app.currentReport = null;

    const unnumbered = app.unnumbered.map((row) => ({ location: row.location, count: row.count }));

    const groups = buildReportGroups().filter(group => group.cameraNames.length);
    const typedName = getElement("cleanerName").value.trim();
    if (!groups.length && !unnumbered.some(row => row.count > 0)) {
        if (warn) showAppDialog({title: "No Camera Selected", message: "Select at least one cleaned camera or add cameras without a number.", buttons: [{label: "OK", value: true, className: "primary"}]});
        return;
    }
    if (!typedName) {
        if (warn) showAppDialog({title: "Cleaner Name Required", message: "Enter your name before generating or saving a report.", buttons: [{label: "OK", value: true, className: "primary"}]}).then(() => getElement("cleanerName").focus());
        return;
    }
    const editing = app.editingSession;
    const reportDate = getElement("cleanDate").value || getTodayDate();
    const reportGroups = groups;

    app.currentReport = {
        id: editing ? editing.id : createId(),
        stationId: reportGroups.length === 1 ? reportGroups[0].stationId : "",
        stationName: (reportGroups.length
            ? reportGroups.map((group) => group.stationName)
            : unnumbered.map((row) => row.location)).join(" + "),
        date: reportDate,
        preparedBy: typedName,
        cameraNames: [...new Set(reportGroups.flatMap((group) => group.cameraNames))],
        stations: reportGroups,
        unnumbered,
        createdAt: editing
            ? editing.createdAt
            : new Date().toISOString()
    };

    if (editing) app.currentReport.updatedAt = new Date().toISOString();

    getElement("reportText").value = formatCleaningReport(app.currentReport);
    if (showPreview) {
        getElement("reportPanel").classList.remove("hidden");
        getElement("reportPanel").scrollIntoView({ behavior: "smooth", block: "start" });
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
            "PPM CAMERA CLEANING",
            "",
            `Station: *${session.stationName}*`,
            `Date: ${session.date}`,
            ...(session.preparedBy ? [`Name: ${session.preparedBy}`] : []),
            "",
            "Cleaned Cameras:",
            ...groups[0].cameraNames,
            ...(perGroup[0] ? [noNumberLine(perGroup[0])] : []),
            "",
            `Total Cleaned: ${total} Cameras`
        ].join("\n");
    }
    const lines = [
        "PPM CAMERA CLEANING",
        "",
        `Date: ${session.date}`,
        ...(session.preparedBy ? [`Name: ${session.preparedBy}`] : []),
        ""
    ];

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
            ...separate.map((row) => `*${row.location}*: ${row.count} Camera${row.count === 1 ? "" : "s"}`),
            ...(separate.length > 1 ? [`Subtotal: ${separateTotal} Cameras`] : []),
            ""
        );
    }

    const total = groups.reduce((sum, group, index) => sum + group.cameraNames.length + perGroup[index], 0) +
        separateTotal;
    lines.push(`Total Cleaned: ${total} Cameras${groups.length > 1 ? ` (${groups.length} Stations)` : ""}`);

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
                title: "PPM Camera Cleaning"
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
    return String(group.stationId || group.stationName || "")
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
        if ((!existing.stationName || existing.stationName === "Unknown station") && group.stationName) {
            existing.stationName = group.stationName;
        }
        existing.cameraNames.push(...(group.cameraNames || []));
    });

    return [...merged.values()].map((group) => ({
        ...group,
        cameraNames: [...new Set(group.cameraNames.map(String))].sort(
            (a, b) => a.localeCompare(b, undefined, { numeric: true })
        )
    })).sort((a, b) => a.stationName.localeCompare(b.stationName));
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
    const existingKeys = new Set(
        getSessionGroups(session).flatMap(getStationIdentityKeys)
    );
    const stationOverlap = incomingGroups.some((group) =>
        getStationIdentityKeys(group).some((key) => existingKeys.has(key))
    );
    const existingLocations = new Set(getSessionUnnumbered(session).map((row) => normalizeLocation(row.location)));
    const noNumberOverlap = incomingUnnumbered.some((row) => existingLocations.has(normalizeLocation(row.location)));

    return stationOverlap || noNumberOverlap;
}

async function saveCleaningReport() {
    const app = window.ppmcamera;
    generateCleaningReport(false);
    const report = app.currentReport;
    if (!report) return;

    const editing = app.editingSession;
    const matchingSessions = app.sessions.filter((session) =>
        session.date === report.date &&
        sessionOverlapsGroups(session, getSessionGroups(report), getSessionUnnumbered(report))
    );
    const preferred = editing
        ? app.sessions.find((session) => session.id === editing.id)
        : matchingSessions[0];

    const recordToSave = {
        ...report,
        id: preferred?.id || report.id,
        createdAt: preferred?.createdAt || report.createdAt,
        updatedAt: new Date().toISOString()
    };

    await saveRecord("sessions", recordToSave);
    for (const duplicate of matchingSessions) {
        if (duplicate.id !== recordToSave.id) {
            await deleteRecord("sessions", duplicate.id);
        }
    }

    clearChecklistUndo();
    app.currentReport = recordToSave;
    if (editing) {
        exitEditMode();
        await app.refreshData();
        navigateTo("history");
        showToast("Saved report updated.");
        return;
    }

    await app.refreshData();
    showToast("Cleaning report saved on this device.");
}
function refreshOpenReportPreview() {
    const panel = getElement("reportPanel");
    if (!panel || panel.classList.contains("hidden")) return;

    generateCleaningReport(false, false);
    if (window.ppmcamera.currentReport) {
        getElement("reportText").value = formatCleaningReport(window.ppmcamera.currentReport);
        panel.classList.remove("hidden");
    } else {
        panel.classList.add("hidden");
    }
}
function exitEditMode() {
    const app = window.ppmcamera;

    clearChecklistUndo();
    app.editingSession = null;
    app.currentReport = null;
    app.selectedStationIds.clear();
    app.selectedCameraIds.clear();
    app.unnumbered = [];

    getElement("reportPanel").classList.add("hidden");
    getElement("cleanDate").value = getTodayDate();
    getElement("cleanerName").value = "";
}
