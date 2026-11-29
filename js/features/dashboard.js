/* DASHBOARD: summary cards, station shortcuts and recent activity. */
function renderDashboard() {
    const app = window.ppmcamera;

    getElement("statStations").textContent = app.stations.length;
    getElement("statCameras").textContent = app.cameras.length;

    const cleanedToday = app.sessions
        .filter((session) => session.date === getTodayDate())
        .reduce((total, session) => total + session.cameraNames.length, 0);

    getElement("statToday").textContent = cleanedToday;
    getElement("statReports").textContent = app.sessions.length;

    getElement("stationTiles").innerHTML = app.stations.map((station) => {
        const cameraCount = app.cameras.filter(
            (camera) => camera.stationId === station.id
        ).length;

        return `
            <button class="station-tile" data-station="${station.id}">
                <b>${escapeHtml(station.name)}</b>
                <small>${cameraCount} cameras · Start checklist →</small>
            </button>
        `;
    }).join("") || '<div class="empty">No stations yet. Add one under Manage.</div>';

    document.querySelectorAll("[data-station]").forEach((button) => {
        button.onclick = () => {
            // Start a fresh session with just this station ticked.
            exitEditMode();
            app.selectedStationIds.add(button.dataset.station);
            navigateTo("clean");
        };
    });

    getElement("recent").innerHTML = app.sessions.slice(0, 4).map((session) => `
        <div class="recent-item">
            <div>
                <b>${escapeHtml(session.stationName)}</b>
                <small>${escapeHtml(session.date)} · ${session.cameraNames.map(escapeHtml).join(", ")}</small>
            </div>
            <span class="tag">${session.cameraNames.length} cleaned</span>
        </div>
    `).join("") || '<div class="empty">No cleaning reports saved yet.</div>';
}
