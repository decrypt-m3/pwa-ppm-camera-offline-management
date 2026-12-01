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

function generateCleaningReport() {
    const app = window.ppmcamera;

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

    // Preview the same merged result that Save to history will keep.
    // This is a preview only: existing history is not changed until the user saves.
    const matchingHistory = editing ? [] : app.sessions.filter((session) =>
        session.date === reportDate &&
        sessionOverlapsGroups(session, groups)
    );

    let reportGroups = [];
    matchingHistory.forEach((session) => {
        reportGroups = mergeSessionGroups(reportGroups, getSessionGroups(session));
    });
    reportGroups = mergeSessionGroups(reportGroups, groups);

    const preferredHistory = editing
        ? null
        : matchingHistory[0];

    app.currentReport = {
        // When editing we KEEP the original id, so saving overwrites the old record.
        // For a same-date match, reuse the existing history id for a consistent preview.
        id: editing ? editing.id : (preferredHistory?.id || createId()),
        stationId: reportGroups.length === 1 ? reportGroups[0].stationId : "",
        stationName: reportGroups.map((group) => group.stationName).join(" + "),
        date: reportDate,
        preparedBy: typedName || preferredHistory?.preparedBy || "",
        cameraNames: [...new Set(reportGroups.flatMap((group) => group.cameraNames))],
        stations: reportGroups,
        createdAt: editing
            ? editing.createdAt
            : (preferredHistory?.createdAt || new Date().toISOString())
    };

    if (editing) app.currentReport.updatedAt = new Date().toISOString();

    getElement("reportText").value = formatCleaningReport(app.currentReport);
    getElement("reportPanel").classList.remove("hidden");
    getElement("reportPanel").scrollIntoView({ behavior: "smooth", block: "start" });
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

    // Saving is independent of preview generation: build from the current checklist
    // if no up-to-date report preview exists.
    if (!app.currentReport || getElement("reportPanel").classList.contains("hidden")) {
        const previousReport = app.currentReport;
        generateCleaningReport();
        if (!app.currentReport || app.currentReport === previousReport) return;
    }

    const report = app.currentReport;
    if (!report) return;

    const incomingGroups = getSessionGroups(report);
    const editing = app.editingSession;

    // Other reports on the same date that share a station get merged together.
    // The report being edited is NOT one of them: its new content REPLACES the old copy,
    // otherwise cameras the user unticked would be merged straight back in.
    const sameDateMatches = app.sessions.filter((session) =>
        session.date === report.date &&
        !(editing && session.id === editing.id) &&
        sessionOverlapsGroups(session, incomingGroups)
    );

    if (sameDateMatches.length) {
        const preferred = editing
            ? (app.sessions.find((session) => session.id === editing.id) || report)
            : sameDateMatches[0];

        let mergedGroups = [];
        sameDateMatches.forEach((session) => {
            mergedGroups = mergeSessionGroups(mergedGroups, getSessionGroups(session));
        });
        mergedGroups = mergeSessionGroups(mergedGroups, incomingGroups);

        const mergedSession = {
            ...preferred,
            id: preferred.id,
            stationId: mergedGroups.length === 1 ? mergedGroups[0].stationId : "",
            stationName: mergedGroups.map((group) => group.stationName).join(" + "),
            date: report.date,
            // When editing, an emptied name box really means "no name".
            preparedBy: editing
                ? (report.preparedBy || "")
                : (report.preparedBy || preferred.preparedBy || ""),
            cameraNames: [...new Set(mergedGroups.flatMap((group) => group.cameraNames))],
            stations: mergedGroups,
            createdAt: preferred.createdAt || report.createdAt,
            updatedAt: new Date().toISOString()
        };

        await saveRecord("sessions", mergedSession);

        // Remove any other same-date records that were folded into the preferred one.
        for (const duplicate of sameDateMatches) {
            if (duplicate.id !== preferred.id) {
                await deleteRecord("sessions", duplicate.id);
            }
        }

        app.currentReport = mergedSession;
        if (app.editingSession) {
            exitEditMode();
            await app.refreshData();
            navigateTo("history");
        } else {
            await app.refreshData();
        }
        showToast("Matched history updated. Cameras merged into the existing report.");
        return;
    }

    // No same-date station match: save as a new history record.
    await saveRecord("sessions", report);

    if (app.editingSession) {
        exitEditMode();
        await app.refreshData();
        navigateTo("history");
        showToast("Saved report updated.");
        return;
    }

    await app.refreshData();
    showToast("Cleaning report saved on this device.");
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
