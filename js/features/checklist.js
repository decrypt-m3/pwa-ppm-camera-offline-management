/* CHECKLIST: station selection, camera filtering and selection controls. */
function renderStationDropdown() {
    const app = window.ppmcamera;
    const dropdown = getElement("stationSelect");
    const previousValue = dropdown.value;

    dropdown.innerHTML = '<option value="">Choose a station…</option>' +
        app.stations.map((station) =>
            `<option value="${station.id}">${escapeHtml(station.name)}</option>`
        ).join("");

    if (app.stations.some((station) => station.id === previousValue)) {
        dropdown.value = previousValue;
    }
}

function renderCameraChecklist() {
    const app = window.ppmcamera;
    const stationId = getElement("stationSelect").value;
    const searchText = getElement("cameraSearch").value.trim().toLowerCase();

    const stationCameras = app.cameras.filter(
        (camera) => camera.stationId === stationId
    );

    const visibleCameras = stationCameras.filter(
        (camera) => (camera.cameraNo || camera.name).toLowerCase().includes(searchText) ||
        (camera.description || "").toLowerCase().includes(searchText)
    );

    getElement("cameraCount").textContent = `${stationCameras.length} cameras`;
    getElement("selectedCount").textContent = app.selectedCameraIds.size;
    getElement("reportSummary").textContent = app.selectedCameraIds.size
        ? `${app.selectedCameraIds.size} camera(s) selected`
        : "No cameras selected";

    getElement("cameraGrid").innerHTML = visibleCameras.length
        ? visibleCameras.map((camera) => {
            const isSelected = app.selectedCameraIds.has(camera.id);

            return `
                <label class="camera ${isSelected ? "selected" : ""}">
                    <input type="checkbox"
                        data-camera="${camera.id}"
                        ${isSelected ? "checked" : ""}>
                    <span class="camera-info">
                        <strong>${escapeHtml(camera.cameraNo || camera.name)}</strong>
                        <small>${escapeHtml(camera.description || "")}</small>
                    </span>
                </label>
            `;
        }).join("")
        : '<div class="empty">No cameras found. Choose another station or add cameras under Manage.</div>';

    document.querySelectorAll("[data-camera]").forEach((checkbox) => {
        checkbox.onchange = () => {
            if (checkbox.checked) {
                app.selectedCameraIds.add(checkbox.dataset.camera);
            } else {
                app.selectedCameraIds.delete(checkbox.dataset.camera);
            }

            getElement("reportPanel").classList.add("hidden");
            renderCameraChecklist();
        };
    });
}

function selectAllVisibleCameras() {
    const app = window.ppmcamera;
    const stationId = getElement("stationSelect").value;
    const searchText = getElement("cameraSearch").value.trim().toLowerCase();

    app.cameras
        .filter((camera) =>
            camera.stationId === stationId &&
            (
                (camera.cameraNo || camera.name).toLowerCase().includes(searchText) ||
                (camera.description || "").toLowerCase().includes(searchText)
            )
        )
        .forEach((camera) => app.selectedCameraIds.add(camera.id));

    renderCameraChecklist();
}

function clearCameraSelection() {
    window.ppmcamera.selectedCameraIds.clear();
    renderCameraChecklist();
}
