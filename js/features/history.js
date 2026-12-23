/* Cleaning history operations. */

function sessionIsInDateRange(session, fromDate, toDate) {
    if (fromDate && session.date < fromDate) return false;
    if (toDate && session.date > toDate) return false;
    return true;
}
function describeSessionCameras(session) {
    const groups = getSessionGroups(session);
    const noNumber = getSessionUnnumbered(session);

    const numberedHtml = groups
        .map(
            (group) =>
                `<div class="history-group"><div class="history-station-heading"><b>${escapeHtml(group.stationName)}</b><small>${group.cameraNames.length} cameras</small></div><div>${escapeHtml(group.cameraNames.join(", "))}</div></div>`
        )
        .join("");

    const noNumberHtml = noNumber.length
        ? `<div class="history-group"><div class="history-station-heading"><b>No number</b></div><div>${noNumber.map((row) => escapeHtml(`${row.location} ×${row.count}`)).join(", ")}</div></div>`
        : "";

    return numberedHtml + noNumberHtml;
}

function renderHistory() {
    const app = window.ppmcamera;
    const searchText = (getElement("historySearch")?.value || "").toLowerCase();
    const today = getTodayDate();
    const fromInput = getElement("historyFrom");
    const toInput = getElement("historyTo");
    if (fromInput && !fromInput.value) fromInput.value = today;
    if (toInput && !toInput.value) toInput.value = today;
    let fromDate = fromInput?.value || today;
    let toDate = toInput?.value || today;
    if (fromDate && toDate && fromDate > toDate) {
        [fromDate, toDate] = [toDate, fromDate];
    }

    const matchingSessions = app.sessions
        .filter((session) => {
            const searchableText = `${session.stationName} ${session.preparedBy || ""} ${session.cameraNames.join(" ")} ${getSessionUnnumbered(
                session
            )
                .map((row) => row.location)
                .join(" ")}`;
            return (
                searchableText.toLowerCase().includes(searchText) &&
                sessionIsInDateRange(session, fromDate, toDate)
            );
        })
        .sort(
            (a, b) =>
                String(b.date).localeCompare(String(a.date)) ||
                String(b.createdAt || "").localeCompare(String(a.createdAt || ""))
        );

    getElement("historyCount").textContent =
        `Showing ${matchingSessions.length} of ${app.sessions.length} saved reports`;
    const sessionsByDate = new Map();
    matchingSessions.forEach((session) => {
        if (!sessionsByDate.has(session.date)) sessionsByDate.set(session.date, []);
        sessionsByDate.get(session.date).push(session);
    });

    getElement("historyList").innerHTML =
        [...sessionsByDate.entries()]
            .map(
                ([date, sessions]) => `
        <section class="history-date-group">
            <h3 class="history-date-heading">${escapeHtml(date)}</h3>
            ${app.sessions.filter((row) => row.date === date).length > 1 ? `<button class="primary legacy-merge-button" type="button" data-consolidate-date="${escapeHtml(date)}">Merge ${app.sessions.filter((row) => row.date === date).length} saved reports</button>` : ""}
            <div class="history-date-records">
                ${sessions
                    .map(
                        (session) => `
                    <div class="history-item">
                        <div class="history-details">
                            <b>${escapeHtml(session.stationName)}</b>
                            ${session.preparedBy ? `<small>Prepared by: ${escapeHtml(session.preparedBy)}</small>` : ""}
                            <div class="history-camera-list" tabindex="0" aria-label="Saved cameras">${describeSessionCameras(session)}</div>
                        </div>
                        <div class="history-actions">
                            <span class="tag">${countSessionCameras(session)} cameras</span>
                            <button class="smallbtn" data-copy-cameras="${session.id}" type="button">Copy cameras</button>
                            <button class="smallbtn" data-copy-session="${session.id}" type="button">Copy</button>
                            <button class="smallbtn" data-whatsapp-session="${escapeHtml(session.id)}" type="button">Send to WhatsApp</button>
                            <button class="smallbtn" data-edit-session="${session.id}" type="button">Edit</button>
                            <button class="smallbtn del history-delete" data-delete-session="${session.id}" type="button">Delete</button>
                        </div>
                    </div>
                `
                    )
                    .join("")}
            </div>
        </section>
    `
            )
            .join("") || '<div class="empty">No matching cleaning history.</div>';

    if (localStorage.getItem(historyRecoveryKey)) {
        const recovery = document.createElement("button");
        recovery.type = "button";
        recovery.className = "smallbtn";
        recovery.textContent = "Download pre-merge recovery backup";
        recovery.onclick = downloadMigrationRecovery;
        getElement("historyList").prepend(recovery);
    }
    document
        .querySelectorAll("[data-consolidate-date]")
        .forEach(
            (button) =>
                (button.onclick = () => consolidateHistoryDate(button.dataset.consolidateDate))
        );
    document.querySelectorAll("[data-copy-cameras]").forEach((button) => {
        button.onclick = async () => {
            const session = app.sessions.find((item) => item.id === button.dataset.copyCameras);
            if (!session) return;
            await copyText(
                getSessionGroups(session)
                    .flatMap((group) => group.cameraNames)
                    .join("\n")
            );
            showToast("Camera list copied.");
        };
    });
    document.querySelectorAll("[data-copy-session]").forEach((button) => {
        button.onclick = async () => {
            const session = app.sessions.find((item) => item.id === button.dataset.copySession);
            if (!session) return;
            await copyText(formatCleaningReport(session));
            showToast("Saved report copied.");
        };
    });

    document.querySelectorAll("[data-whatsapp-session]").forEach((button) => {
        button.onclick = () => {
            const session = app.sessions.find((item) => item.id === button.dataset.whatsappSession);
            if (!session) return;
            window.open("https://wa.me/?text=" + encodeURIComponent(formatCleaningReport(session)), "_blank", "noopener,noreferrer");
        };
    });

    document.querySelectorAll("[data-edit-session]").forEach((button) => {
        button.onclick = () => startEditingSession(button.dataset.editSession);
    });

    document.querySelectorAll("[data-delete-session]").forEach((button) => {
        button.onclick = () => deleteSession(button.dataset.deleteSession);
    });
}

function clearHistoryFilters() {
    getElement("historySearch").value = "";
    const today = getTodayDate();
    getElement("historyFrom").value = today;
    getElement("historyTo").value = today;
    renderHistory();
}

async function startEditingSession(sessionId) {
    const app = window.ppmcamera;
    const session = app.sessions.find((item) => item.id === sessionId);
    if (!session || reportSaveInProgress) return;
    if (app.sessions.filter((row) => row.date === session.date).length > 1) {
        await consolidateHistoryDate(session.date);
        return;
    }
    if (
        (app.editingSession || app.selectedCameraIds.size || app.unnumbered.length) &&
        !(await appConfirm("Replace the current unsaved checklist?", "Open saved report?"))
    )
        return;

    app.selectedStationIds.clear();
    app.selectedCameraIds.clear();
    app.unnumbered = getSessionUnnumbered(session).map((row) => ({
        location: row.location,
        count: row.count
    }));

    const keep = [];

    getSessionGroups(session).forEach((group) => {
        const station =
            app.stations.find((item) => item.id === group.stationId) ||
            app.stations.find(
                (item) => item.name.toLowerCase() === group.stationName.toLowerCase()
            );
        if (!station) {
            keep.push({
                stationId: group.stationId,
                stationName: group.stationName,
                names: [...group.cameraNames]
            });
            return;
        }

        app.selectedStationIds.add(station.id);
        const missingNames = [];

        group.cameraNames.forEach((name) => {
            const camera = app.cameras.find(
                (item) => item.stationId === station.id && (item.cameraNo || item.name) === name
            );

            if (camera) {
                app.selectedCameraIds.add(camera.id);
            } else {
                missingNames.push(name);
            }
        });

        if (missingNames.length) {
            keep.push({ stationId: station.id, stationName: station.name, names: missingNames });
        }
    });

    app.editingSession = { id: session.id, createdAt: session.createdAt, keep };
    app.currentReport = null;

    getElement("cleanDate").value = session.date;

    resetCameraSearch();
    getElement("reportPanel").classList.add("hidden");

    navigateTo("clean");
    updateChecklistClock();
    requestAnimationFrame(() =>
        requestAnimationFrame(() =>
            getElement("editBanner").scrollIntoView({ behavior: "smooth", block: "start" })
        )
    );
}

async function deleteSession(sessionId) {
    const session = window.ppmcamera.sessions.find((item) => item.id === sessionId);
    if (!session) return;

    const backupFirst = await appYesNo(
        "Would you like to download a backup of just this report before deleting it?",
        "Back up this report first?"
    );
    if (backupFirst === null) return;

    if (backupFirst) {
        try {
            await downloadSingleCleaningRecordBackup(session);
        } catch (error) {
            console.error("History backup failed:", error);
            showToast("Backup failed. The report was not deleted.");
            return;
        }
    }

    const confirmDelete = await appConfirm(
        backupFirst
            ? "Do you want to proceed with deleting this specific history record? This cannot be undone."
            : "Are you sure you want to proceed with deleting this specific history record without a backup? This cannot be undone.",
        "Delete history record?"
    );
    if (!confirmDelete) return;

    await deleteRecord("sessions", sessionId);
    await window.ppmcamera.refreshData();
    showToast("Saved report deleted.");
}

async function copyText(text) {
    try {
        await navigator.clipboard.writeText(text);
    } catch (error) {
        const temporaryInput = document.createElement("textarea");
        temporaryInput.value = text;
        document.body.appendChild(temporaryInput);
        temporaryInput.select();
        document.execCommand("copy");
        temporaryInput.remove();
    }
}
