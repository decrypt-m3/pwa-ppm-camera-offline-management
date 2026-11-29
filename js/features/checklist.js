/* CHECKLIST: multi-station selection, camera filtering and selection controls. */

// Returns the station objects the user has ticked, in the normal station order.
function getSelectedStations() {
    const app = window.ppmcamera;
    return app.stations.filter((station) => app.selectedStationIds.has(station.id));
}

// One shared search rule, used by both the grid and "Select all".
function cameraMatchesSearch(camera, searchText) {
    return (camera.cameraNo || camera.name).toLowerCase().includes(searchText) ||
        (camera.description || "").toLowerCase().includes(searchText);
}

function renderStationPicker() {
    const app = window.ppmcamera;

    // Forget stations that were deleted from the inventory.
    const existingIds = new Set(app.stations.map((station) => station.id));
    app.selectedStationIds.forEach((id) => {
        if (!existingIds.has(id)) app.selectedStationIds.delete(id);
    });

    getElement("stationPicker").innerHTML = app.stations.map((station) => {
        const isSelected = app.selectedStationIds.has(station.id);

        return `
            <button type="button"
                class="station-chip ${isSelected ? "selected" : ""}"
                data-pick-station="${station.id}"
                aria-pressed="${isSelected}">
                ${isSelected ? "✓ " : ""}${escapeHtml(station.name)}
            </button>
        `;
    }).join("") || '<div class="empty">No stations yet. Add one under Manage.</div>';

    document.querySelectorAll("[data-pick-station]").forEach((button) => {
        button.onclick = () => toggleStation(button.dataset.pickStation);
    });
}

function toggleStation(stationId) {
    const app = window.ppmcamera;

    if (app.selectedStationIds.has(stationId)) {
        app.selectedStationIds.delete(stationId);

        // Un-ticking a station also un-ticks its cameras.
        app.cameras
            .filter((camera) => camera.stationId === stationId)
            .forEach((camera) => app.selectedCameraIds.delete(camera.id));
    } else {
        app.selectedStationIds.add(stationId);
    }

    getElement("reportPanel").classList.add("hidden");
    renderStationPicker();
    renderCameraChecklist();
}

function renderEditBanner() {
    const app = window.ppmcamera;
    const editing = app.editingSession;

    getElement("editBanner").classList.toggle("hidden", !editing);
    if (editing) {
        getElement("editBannerText").textContent =
            "Change the stations or cameras, then use Save to history to update this report.";
    }
}

function renderCameraChecklist() {
    const app = window.ppmcamera;
    const selectedStations = getSelectedStations();
    const searchText = getElement("cameraSearch").value.trim().toLowerCase();
    const showGroupTitles = selectedStations.length > 1;

    let totalCameras = 0;
    let selectedCount = 0;
    let visibleCount = 0;
    let gridHtml = "";

    selectedStations.forEach((station) => {
        const stationCameras = app.cameras.filter(
            (camera) => camera.stationId === station.id
        );
        const visibleCameras = stationCameras.filter(
            (camera) => cameraMatchesSearch(camera, searchText)
        );

        totalCameras += stationCameras.length;
        selectedCount += stationCameras.filter(
            (camera) => app.selectedCameraIds.has(camera.id)
        ).length;
        visibleCount += visibleCameras.length;

        // With 2+ stations, show a heading before each station's cameras.
        if (showGroupTitles && visibleCameras.length) {
            gridHtml += `
                <div class="camera-group-title">
                    ${escapeHtml(station.name)}
                    <small>${stationCameras.length} cameras</small>
                </div>
            `;
        }

        gridHtml += visibleCameras.map((camera) => {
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
        }).join("");
    });

    const stationText = selectedStations.length > 1 ? ` in ${selectedStations.length} stations` : "";
    getElement("cameraCount").textContent = `${totalCameras} cameras${stationText}`;
    getElement("selectedCount").textContent = selectedCount;
    getElement("reportSummary").textContent = selectedCount
        ? `${selectedCount} camera(s) selected${stationText}`
        : "No cameras selected";

    if (!selectedStations.length) {
        getElement("cameraGrid").innerHTML =
            '<div class="empty">Choose one or more stations to see their cameras.</div>';
    } else if (!visibleCount) {
        getElement("cameraGrid").innerHTML =
            '<div class="empty">No cameras found. Try another search or add cameras under Manage.</div>';
    } else {
        getElement("cameraGrid").innerHTML = gridHtml;
    }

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

    renderEditBanner();
}

function selectAllVisibleCameras() {
    const app = window.ppmcamera;
    const searchText = getElement("cameraSearch").value.trim().toLowerCase();

    getSelectedStations().forEach((station) => {
        app.cameras
            .filter((camera) =>
                camera.stationId === station.id &&
                cameraMatchesSearch(camera, searchText)
            )
            .forEach((camera) => app.selectedCameraIds.add(camera.id));
    });

    getElement("reportPanel").classList.add("hidden");
    renderCameraChecklist();
}

function clearCameraSelection() {
    window.ppmcamera.selectedCameraIds.clear();
    getElement("reportPanel").classList.add("hidden");
    renderCameraChecklist();
}
