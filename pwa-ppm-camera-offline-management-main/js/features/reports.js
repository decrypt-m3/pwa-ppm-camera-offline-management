/* REPORTS: build WhatsApp text, copy, share and save the session. */

/*
 * A saved session can be:
 *  - OLD style:  { stationName, cameraNames }                (one station)
 *  - NEW style:  { stationName, cameraNames, stations: [ {stationId, stationName, cameraNames}, ... ] }
 * This helper always gives back a list of station "groups", so the rest
 * of the code does not care which style it is looking at.
 */
function getSessionGroups(session) {
    if (Array.isArray(session.stations) && session.stations.length) {
        return session.stations;
    }

    return [{
        stationId: session.stationId || "",
        stationName: session.stationName,
        cameraNames: session.cameraNames
    }];
}

// Builds one group per ticked station from the current checklist selection.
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

        // Camera names from the old record that no longer exist in the inventory.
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

    // Stations in the old record that have since been deleted: keep them as they were.
    keep.filter((item) => !app.stations.some((station) => station.id === item.stationId))
        .forEach((item) => groups.push({
            stationId: item.stationId,
            stationName: item.stationName,
            cameraNames: [...item.names]
        }));

    return groups;
}

function generateCleaningReport(showPreview = true) {
    const app = window.ppmcamera;
    app.currentReport = null;

    if (getSelectedStations().length === 0) {
        return showToast("Please choose at least one station.");
    }

    const groups = buildReportGroups();
    if (groups.length === 0) {
        return showToast("Select at least one cleaned camera.");
    }

    const editing = app.editingSession;
    const reportDate = getElement("cleanDate").value || getTodayDate();
    const typedName = getElement("cleanerName").value.trim();

    // The checklist is the source of truth. Do not merge previously saved cameras
    // into this draft: an unchecked camera must stay removed from the report.
    const reportGroups = groups;

    app.currentReport = {
        // When editing we KEEP the original id, so saving overwrites the old record.
        // For a same-date match, reuse the existing history id for a consistent preview.
        id: editing ? editing.id : createId(),
        stationId: reportGroups.length === 1 ? reportGroups[0].stationId : "",
        stationName: reportGroups.map((group) => group.stationName).join(" + "),
        date: reportDate,
        preparedBy: typedName,
        cameraNames: [...new Set(reportGroups.flatMap((group) => group.cameraNames))],
        stations: reportGroups,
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

    // One station: same layout as before.
    if (groups.length === 1) {
        return [
            "DEWA CAMERA CLEANING",
            "",
            `Station: ${session.stationName}`,
            `Date: ${session.date}`,
            ...(session.preparedBy ? [`Name: ${session.preparedBy}`] : []),
            "",
            "Cleaned Cameras:",
            ...session.cameraNames,
            "",
            `Total Cleaned: ${session.cameraNames.length} Cameras`
        ].join("\n");
    }

    // Two or more stations: one block per station, then a grand total.
    const lines = [
        "DEWA CAMERA CLEANING",
        "",
        `Date: ${session.date}`,
        ...(session.preparedBy ? [`Name: ${session.preparedBy}`] : []),
        ""
    ];

    groups.forEach((group) => {
        lines.push(
            `Station: ${group.stationName}`,
            "Cleaned Cameras:",
            ...group.cameraNames,
            `Subtotal: ${group.cameraNames.length} Cameras`,
            ""
        );
    });

    const total = groups.reduce((sum, group) => sum + group.cameraNames.length, 0);
    lines.push(`Total Cleaned: ${total} Cameras (${groups.length} Stations)`);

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

function sessionOverlapsGroups(session, incomingGroups) {
    const existingKeys = new Set(
        getSessionGroups(session).flatMap(getStationIdentityKeys)
    );
    return incomingGroups.some((group) =>
        getStationIdentityKeys(group).some((key) => existingKeys.has(key))
    );
}

async function saveCleaningReport() {
    const app = window.ppmcamera;

    // Always build from the latest live checklist state at the moment Save is pressed.
    generateCleaningReport(false);
    const report = app.currentReport;
    if (!report) return;

    const editing = app.editingSession;
    const matchingSessions = app.sessions.filter((session) =>
        session.date === report.date && sessionOverlapsGroups(session, getSessionGroups(report))
    );

    // Editing replaces the original record. A new save for the same date/station
    // also replaces the matching record instead of merging old, unchecked cameras back in.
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

    // Remove duplicate same-date records that would otherwise reintroduce stale cameras.
    for (const duplicate of matchingSessions) {
        if (duplicate.id !== recordToSave.id) {
            await deleteRecord("sessions", duplicate.id);
        }
    }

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

// Keep an already-open report preview synchronized with every checklist change.
function refreshOpenReportPreview() {
    const panel = getElement("reportPanel");
    if (!panel || panel.classList.contains("hidden")) return;

    generateCleaningReport(false);
    if (window.ppmcamera.currentReport) {
        getElement("reportText").value = formatCleaningReport(window.ppmcamera.currentReport);
        panel.classList.remove("hidden");
    } else {
        panel.classList.add("hidden");
    }
}

// Leave "edit saved report" mode and go back to a blank checklist.
function exitEditMode() {
    const app = window.ppmcamera;

    app.editingSession = null;
    app.currentReport = null;
    app.selectedStationIds.clear();
    app.selectedCameraIds.clear();

    getElement("reportPanel").classList.add("hidden");
    getElement("cleanDate").value = getTodayDate();
    getElement("cleanerName").value = "";
}
