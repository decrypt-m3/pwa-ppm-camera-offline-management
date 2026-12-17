/* Backup and restore operations. */

async function downloadBackup() {
    const backup = await exportDatabase();
    const file = new Blob([JSON.stringify(backup, null, 2)], {
        type: "application/json"
    });

    const downloadLink = document.createElement("a");
    downloadLink.href = URL.createObjectURL(file);
    downloadLink.download = `PPM_Camera_Backup-${getTodayDate()}.json`;
    downloadLink.click();

    URL.revokeObjectURL(downloadLink.href);
}

async function restoreBackup() {
    const fileInput = getElement("importFile");
    const selectedFile = fileInput.files[0];

    if (!selectedFile) return showToast("Choose a backup file first.");
    if (
        !(await appConfirm(
            "This replaces all current local data. Continue?",
            "Restore full backup?"
        ))
    )
        return;

    try {
        const backup = JSON.parse(await selectedFile.text());
        await importDatabase(backup);
        await window.ppmcamera.refreshData();
        showToast("Backup restored.");
    } catch (error) {
        showToast(
            "Restore failed. Empty or invalid backups are not accepted; existing records were not replaced by a partial import."
        );
    }
}

async function downloadCleaningHistoryBackup() {
    const historyBackup = await exportCleaningHistoryBackup();
    const file = new Blob([JSON.stringify(historyBackup, null, 2)], {
        type: "application/json"
    });

    const downloadLink = document.createElement("a");
    downloadLink.href = URL.createObjectURL(file);
    downloadLink.download = `PPM_Cleaning_History_Backup-${getTodayDate()}.json`;
    downloadLink.click();

    URL.revokeObjectURL(downloadLink.href);
    showToast("Cleaning history backup downloaded.");
}
async function downloadSingleCleaningRecordBackup(session) {
    const recordBackup = await exportSingleCleaningRecordBackup(session);
    const file = new Blob([JSON.stringify(recordBackup, null, 2)], {
        type: "application/json"
    });

    const safeStation = String(session.stationName || "station")
        .replace(/[^a-z0-9]+/gi, "-")
        .replace(/^-|-$/g, "");
    const downloadLink = document.createElement("a");
    downloadLink.href = URL.createObjectURL(file);
    downloadLink.download = `PPM_Cleaning_Record_${safeStation}_${session.date}.json`;
    downloadLink.click();

    URL.revokeObjectURL(downloadLink.href);
    showToast("Backup of this record downloaded.");
}

async function restoreCleaningHistoryBackup() {
    const fileInput = getElement("importHistoryFile");
    const selectedFile = fileInput.files[0];

    if (!selectedFile) return showToast("Choose a cleaning history backup file first.");
    try {
        const backup = JSON.parse(await selectedFile.text());
        const isSingleRecord = backup && backup.scope === "cleaning_record_only";

        const confirmed = await appConfirm(
            isSingleRecord
                ? "This file holds one saved report. It will be added back to your history and nothing else is changed. Continue?"
                : "This replaces only your saved cleaning history. Stations and cameras stay untouched. Continue?",
            isSingleRecord ? "Restore this report?" : "Restore cleaning history?"
        );
        if (!confirmed) return;

        await importCleaningHistoryBackup(backup);
        await window.ppmcamera.refreshData();
        showToast("Cleaning history restored.");
    } catch (error) {
        showToast(
            "History restore failed. Empty or invalid backups are not accepted; no partial import was committed."
        );
    }
}

async function resetApplicationData() {
    const confirmed = await appConfirm(
        "Delete all local stations, cameras and history, then reload sample data?",
        "Reset application data?"
    );

    if (!confirmed) return;

    try {
        await seedDemoData({ reset: true });
        window.ppmcamera.selectedCameraIds.clear();
        await window.ppmcamera.refreshData();
        showToast("Sample data reloaded.");
    } catch (error) {
        console.error("Reset failed:", error);
        showToast("Reset could not finish. Check saved records before retrying.");
    }
}

async function resetCleaningHistoryOnly() {
    if (window.ppmcamera.sessions.length === 0) {
        return showToast("Cleaning history is empty.");
    }

    const confirmed = await appConfirm(
        "Delete ALL saved cleaning history on this device? Stations and cameras will stay untouched.",
        "Clear cleaning history?"
    );

    if (!confirmed) return;

    try {
        await clearCleaningHistory();
        window.ppmcamera.currentReport = null;
        await window.ppmcamera.refreshData();
        showToast("Cleaning history cleared.");
    } catch (error) {
        console.error("Failed to reset cleaning history:", error);
        showToast("Could not reset cleaning history.");
    }
}
