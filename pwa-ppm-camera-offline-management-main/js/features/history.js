/* HISTORY: filter, copy, edit and delete locally saved cleaning sessions. */

// Dates are saved as "YYYY-MM-DD", so plain text comparison sorts them correctly.
function sessionIsInDateRange(session, fromDate, toDate) {
    if (fromDate && session.date < fromDate) return false;
    if (toDate && session.date > toDate) return false;
    return true;
}

// Shows "M: DP01, DP02" per station for combined reports, or just the list for one station.
function describeSessionCameras(session) {
    const groups = getSessionGroups(session);

    if (groups.length === 1) {
        return escapeHtml(groups[0].cameraNames.join(", "));
    }

    return groups.map((group) =>
        `<span class="history-group"><b>${escapeHtml(group.stationName)}:</b> ${escapeHtml(group.cameraNames.join(", "))}</span>`
    ).join("");
}

function renderHistory() {
    const app = window.ppmcamera;
    const searchText = (getElement("historySearch")?.value || "").toLowerCase();
    let fromDate = getElement("historyFrom")?.value || "";
    let toDate = getElement("historyTo")?.value || "";

    // If the user picked the dates the wrong way round, swap them.
    if (fromDate && toDate && fromDate > toDate) {
        [fromDate, toDate] = [toDate, fromDate];
    }

    const matchingSessions = app.sessions.filter((session) => {
        const searchableText = `${session.stationName} ${session.preparedBy || ""} ${session.cameraNames.join(" ")}`;

        return searchableText.toLowerCase().includes(searchText) &&
            sessionIsInDateRange(session, fromDate, toDate);
    });

    getElement("historyCount").textContent =
        `Showing ${matchingSessions.length} of ${app.sessions.length} saved reports`;

    getElement("historyList").innerHTML = matchingSessions.map((session) => `
        <div class="history-item">
            <div>
                <b>${escapeHtml(session.stationName)} · ${escapeHtml(session.date)}</b>
                ${session.preparedBy ? `<small>Prepared by: ${escapeHtml(session.preparedBy)}</small>` : ""}
                <small>${describeSessionCameras(session)}</small>
            </div>
            <div>
                <span class="tag">${session.cameraNames.length} cameras</span>
                <button class="smallbtn" data-copy-session="${session.id}">Copy</button>
                <button class="smallbtn" data-edit-session="${session.id}">Edit</button>
                <button class="smallbtn del history-delete" data-delete-session="${session.id}" type="button">Delete</button>
            </div>
        </div>
    `).join("") || '<div class="empty">No matching cleaning history.</div>';

    document.querySelectorAll("[data-copy-session]").forEach((button) => {
        button.onclick = async () => {
            const session = app.sessions.find(
                (item) => item.id === button.dataset.copySession
            );

            await copyText(formatCleaningReport(session));
            showToast("Saved report copied.");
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
    getElement("historyFrom").value = "";
    getElement("historyTo").value = "";
    renderHistory();
}

/*
 * EDIT: load a saved report back into the Cleaning checklist.
 * Stations are matched by id first, then by name (ids can change if the
 * inventory was re-imported). Camera names that are no longer in the
 * inventory are remembered in "keep" so editing never silently loses them.
 */
function startEditingSession(sessionId) {
    const app = window.ppmcamera;
    const session = app.sessions.find((item) => item.id === sessionId);
    if (!session) return;

    app.selectedStationIds.clear();
    app.selectedCameraIds.clear();

    const keep = [];

    getSessionGroups(session).forEach((group) => {
        const station =
            app.stations.find((item) => item.id === group.stationId) ||
            app.stations.find((item) => item.name.toLowerCase() === group.stationName.toLowerCase());

        // Station no longer exists: keep this group exactly as it was saved.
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
            const camera = app.cameras.find((item) =>
                item.stationId === station.id && (item.cameraNo || item.name) === name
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
    getElement("cleanerName").value = session.preparedBy || "";
    getElement("cameraSearch").value = "";
    getElement("reportPanel").classList.add("hidden");

    navigateTo("clean");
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
