/* Station and camera inventory management. */

function renderStationManager() {
    const app = window.ppmcamera;

    getElement("manageStations").innerHTML = app.stations.map((station) => {
        const stationCameras = app.cameras.filter(
            (camera) => camera.stationId === station.id
        );

        return `
            <details class="station-manage">
                <summary class="station-manage-head">
                    <span class="station-manage-name">${escapeHtml(station.name)}</span>
                    <span class="station-manage-count">${stationCameras.length} cameras</span>
                    <span class="station-manage-chevron" aria-hidden="true">⌄</span>
                </summary>
                <div class="station-manage-content">
                    <div class="station-manage-actions">
                        <button class="smallbtn" data-rename-station="${station.id}">Rename</button>
                        <button class="smallbtn del" data-delete-all-cameras="${station.id}">Delete All Cameras</button>
                        <button class="smallbtn del" data-delete-station="${station.id}">Delete station</button>
                    </div>
                    <div class="camera-chips">
                        ${stationCameras.map((camera) => `
                            <span class="chip">
                                <span>${escapeHtml(camera.cameraNo || camera.name)}${camera.description ? ` — ${escapeHtml(camera.description)}` : ""}</span>
                                <button aria-label="Edit camera description" data-edit-camera-description="${camera.id}">✎</button>
                                <button aria-label="Remove ${escapeHtml(camera.cameraNo || camera.name)}" data-delete-camera="${camera.id}">×</button>
                            </span>
                        `).join("") || '<small class="muted">No cameras yet.</small>'}
                    </div>
                    <div class="add-camera">
                        <input id="new-camera-${station.id}" placeholder="Enter camera name" aria-label="New camera ID">
                        <button class="smallbtn" data-add-camera="${station.id}">＋ Add camera</button>
                    </div>
                </div>
            </details>
        `;
    }).join("") || '<div class="empty">No stations yet. Add your first station above.</div>';

    attachStationManagementEvents();
    applyManageSearch();
}

function applyManageSearch() {
    const input = getElement("manageSearch");
    const query = (input?.value || "").trim().toLowerCase();
    document.querySelectorAll("#manageStations .station-manage").forEach((card) => {
        const matches = !query || card.textContent.toLowerCase().includes(query);
        card.hidden = !matches;
        if (query && matches) card.open = true;
        if (!query) card.open = false;
    });
}

function attachStationManagementEvents() {
    document.querySelectorAll("[data-rename-station]").forEach((button) => {
        button.onclick = async () => {
            const station = window.ppmcamera.stations.find(
                (item) => item.id === button.dataset.renameStation
            );
            const newName = await appPrompt("Enter the new station name:", station.name, "Rename station");

            if (newName && newName.trim()) {
                station.name = newName.trim();
                await saveRecord("stations", station);
                await window.ppmcamera.refreshData();
            }
        };
    });

    document.querySelectorAll("[data-delete-station]").forEach((button) => {
        button.onclick = async () => {
            const stationId = button.dataset.deleteStation;
            const station = window.ppmcamera.stations.find(
                (item) => item.id === stationId
            );

            if (!(await appConfirm(`Delete ${station.name} and its ${window.ppmcamera.cameras.filter(camera => camera.stationId === stationId).length} cameras? Existing history will remain.`, "Delete station?"))) {
                return;
            }

            const stationCameras = window.ppmcamera.cameras.filter(
                (camera) => camera.stationId === stationId
            );

            try {
                await deleteLocationInventory(stationId, true);
            } catch (error) {
                console.error(error);
                return showToast("Could not delete location.");
            }
            await window.ppmcamera.refreshData();
        };
    });

    document.querySelectorAll("[data-delete-all-cameras]").forEach((button) => {
        button.onclick = async () => {
            const app = window.ppmcamera;
            const stationId = button.dataset.deleteAllCameras;
            const station = app.stations.find(item => item.id === stationId);
            if (!station) return;
            const count = app.cameras.filter(camera => camera.stationId === stationId).length;
            if (!count) return showToast("No cameras to delete.");
            if (!(await appConfirm(`Delete all ${count} cameras in ${station.name}? The location and saved history will remain.`, "Delete all cameras?"))) return;
            try {
                await deleteLocationInventory(stationId);
                await app.refreshData();
                showToast("All cameras in this location deleted.");
            } catch (error) {
                console.error(error);
                showToast("Could not delete cameras.");
            }
        };
    });

    document.querySelectorAll("[data-edit-camera-description]").forEach((button) => {
        button.onclick = async () => {
            const app = window.ppmcamera;
            const camera = app.cameras.find(item => item.id === button.dataset.editCameraDescription);
            if (!camera) return;
            const description = await appPrompt("Enter camera description (optional):", camera.description || "", "Edit camera description");
            if (description === null || description === undefined) return;
            await saveRecord("cameras", { ...camera, description: description.trim() });
            await app.refreshData();
            showToast("Camera description updated.");
        };
    });

    document.querySelectorAll("[data-add-camera]").forEach((button) => {
        button.onclick = async () => {
            const stationId = button.dataset.addCamera;
            const input = getElement(`new-camera-${stationId}`);
            const cameraName = input.value.trim();

            if (!cameraName) return showToast("Enter a camera ID.");

            const alreadyExists = window.ppmcamera.cameras.some((camera) =>
                camera.stationId === stationId &&
                (camera.cameraNo || camera.name).toLowerCase() === cameraName.toLowerCase()
            );

            if (alreadyExists) return showToast("That camera already exists in this station.");

            await saveRecord("cameras", {
                id: createId(),
                stationId,
                name: cameraName,
                cameraNo: cameraName,
                description: ""
            });

            await window.ppmcamera.refreshData();
            showToast("Camera added.");
        };
    });

    document.querySelectorAll("[data-delete-camera]").forEach((button) => {
        button.onclick = async () => {
            if (!(await appConfirm("Remove this camera from inventory? Saved history will remain.", "Remove camera?"))) {
                return;
            }

            await deleteRecord("cameras", button.dataset.deleteCamera);
            await window.ppmcamera.refreshData();
        };
    });
}

async function addStation() {
    const input = getElement("newStation");
    const stationName = input.value.trim();

    if (!stationName) return showToast("Enter a station name.");

    const alreadyExists = window.ppmcamera.stations.some(
        (station) => station.name.toLowerCase() === stationName.toLowerCase()
    );

    if (alreadyExists) return showToast("Station already exists.");

    await saveRecord("stations", { id: createId(), name: stationName });
    input.value = "";
    await window.ppmcamera.refreshData();
    showToast("Station added.");
}
