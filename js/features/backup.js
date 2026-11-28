/* BACKUP AND RESTORE: export/import locally stored application data or cleaning history only. */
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
    if (!confirm("This replaces all current local data. Continue?")) return;

    try {
        const backup = JSON.parse(await selectedFile.text());
        await importDatabase(backup);
        await window.ppmcamera.refreshData();
        showToast("Backup restored.");
    } catch (error) {
        showToast("Could not restore: invalid backup.");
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

async function restoreCleaningHistoryBackup() {
    const fileInput = getElement("importHistoryFile");
    const selectedFile = fileInput.files[0];

    if (!selectedFile) return showToast("Choose a cleaning history backup file first.");
    if (!confirm("This replaces only your saved cleaning history. Stations and cameras stay untouched. Continue?")) return;

    try {
        const backup = JSON.parse(await selectedFile.text());
        await importCleaningHistoryBackup(backup);
        await window.ppmcamera.refreshData();
        showToast("Cleaning history restored.");
    } catch (error) {
        showToast("Could not restore: invalid cleaning history backup.");
    }
}

async function resetApplicationData() {
    const confirmed = confirm(
        "Delete all local stations, cameras and history, then reload sample data?"
    );

    if (!confirmed) return;

    for (const tableName of ["stations", "cameras", "sessions"]) {
        await clearTable(tableName);
    }

    await seedDemoData();
    window.ppmcamera.selectedCameraIds.clear();
    await window.ppmcamera.refreshData();
    showToast("Sample data reloaded.");
}

async function resetCleaningHistoryOnly() {
    if (window.ppmcamera.sessions.length === 0) {
        return showToast("Cleaning history is empty.");
    }

    const confirmed = confirm(
        "Delete ALL saved cleaning history on this device? Stations and cameras will stay untouched."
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