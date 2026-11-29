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

    app.currentReport = {
        // When editing we KEEP the original id, so saving overwrites the old record.
        id: editing ? editing.id : createId(),
        stationId: groups.length === 1 ? groups[0].stationId : "",
        stationName: groups.map((group) => group.stationName).join(" + "),
        date: reportDate,
        preparedBy: getElement("cleanerName").value.trim(),
        cameraNames: groups.flatMap((group) => group.cameraNames),
        stations: groups,
        createdAt: editing ? editing.createdAt : new Date().toISOString()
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

async function saveCleaningReport() {
    const app = window.ppmcamera;

    // Saving is independent of preview generation: build the report directly
    // from the current checklist selection when the user taps Save to history.
    if (!app.currentReport || getElement("reportPanel").classList.contains("hidden")) {
        const previousReport = app.currentReport;
        generateCleaningReport();
        if (!app.currentReport || app.currentReport === previousReport) return;
    }

    const report = app.currentReport;
    if (!report) return;

    const wasEditing = Boolean(app.editingSession);

    // saveRecord uses IndexedDB put(): same id = overwrite, new id = add.
    await saveRecord("sessions", report);

    if (wasEditing) {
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
