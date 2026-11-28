/*
 * SHARED APPLICATION STATE
 * Feature files use this object to access the current data and selection.
 */
window.ppmcamera = {
    stations: [],
    cameras: [],
    sessions: [],
    selectedCameraIds: new Set(),
    currentReport: null,

    async refreshData() {
        this.stations = await getAll("stations");
        this.cameras = await getAll("cameras");
        this.sessions = (await getAll("sessions"))
            .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

        renderDashboard();
        renderStationDropdown();
        renderStationManager();
        renderHistory();
    }
};
