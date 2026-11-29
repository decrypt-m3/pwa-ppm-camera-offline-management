/*
 * SHARED APPLICATION STATE
 * Feature files use this object to access the current data and selection.
 */
window.ppmcamera = {
    stations: [],
    cameras: [],
    sessions: [],

    // Cleaning checklist selection.
    selectedStationIds: new Set(),   // one OR MORE stations (for combined reports)
    selectedCameraIds: new Set(),
    currentReport: null,

    // Set while a saved history record is being edited, otherwise null.
    // Shape: { id, createdAt, keep: [{ stationId, stationName, names: [] }] }
    editingSession: null,

    async refreshData() {
        this.stations = await getAll("stations");
        this.cameras = await getAll("cameras");
        this.sessions = (await getAll("sessions"))
            .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

        renderDashboard();
        renderStationPicker();
        renderStationManager();
        renderHistory();
    }
};
