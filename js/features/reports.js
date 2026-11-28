/* REPORTS: build WhatsApp text, copy, share and save the session. */
function generateCleaningReport() {
    const app = window.ppmcamera;
    const station = app.stations.find(
        (item) => item.id === getElement("stationSelect").value
    );

    if (!station) return showToast("Please choose a station.");
    if (app.selectedCameraIds.size === 0) {
        return showToast("Select at least one cleaned camera.");
    }

    const cameraNames = app.cameras
        .filter((camera) => app.selectedCameraIds.has(camera.id))
        .map((camera) => camera.cameraNo || camera.name)
        .sort((first, second) => first.localeCompare(second, undefined, { numeric: true }));

    const reportDate = getElement("cleanDate").value || getTodayDate();

    app.currentReport = {
        id: createId(),
        stationId: station.id,
        stationName: station.name,
        date: reportDate,
        cameraNames,
        createdAt: new Date().toISOString()
    };

    getElement("reportText").value = formatCleaningReport(app.currentReport);
    getElement("reportPanel").classList.remove("hidden");
    getElement("reportPanel").scrollIntoView({ behavior: "smooth", block: "start" });
}

function formatCleaningReport(session) {
    return [
        "DEWA CAMERA CLEANING",
        "",
        `Station: ${session.stationName}`,
        `Date: ${session.date}`,
        "",
        "Cleaned Cameras:",
        ...session.cameraNames,
        "",
        `Total Cleaned: ${session.cameraNames.length} Cameras`
    ].join("\n");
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

    if (navigator.share) {
        try {
            await navigator.share({
                text: report,
                title: "DEWA Camera Cleaning"
            });
            return;
        } catch (error) {
            if (error.name === "AbortError") return;
        }
    }

    const whatsappUrl = `https://wa.me/?text=${encodeURIComponent(report)}`;
    window.open(whatsappUrl, "_blank", "noopener");
}

async function saveCleaningReport() {
    const report = window.ppmcamera.currentReport;
    if (!report) return;

    await saveRecord("sessions", report);
    await window.ppmcamera.refreshData();
    showToast("Cleaning report saved on this device.");
}
