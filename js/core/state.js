/* Application state. */

window.ppmcamera = {
    stations: [],
    cameras: [],
    sessions: [],
    selectedStationIds: new Set(), // one OR MORE stations (for combined reports)
    selectedCameraIds: new Set(),
    unnumbered: [],
    currentReport: null,
    editingSession: null,

    async refreshData() {
        this.stations = await getAll("stations");
        this.cameras = await getAll("cameras");
        this.sessions = (await getAll("sessions")).sort((a, b) =>
            b.createdAt.localeCompare(a.createdAt)
        );

        renderDashboard();
        renderStationPicker();
        renderStationManager();
        renderHistory();
        renderAnalytics();
    }
};
