/* Station and camera inventory management. */

function renderStationManager() {
    const app = window.ppmcamera;

    getElement("manageStations").innerHTML =
        app.stations
            .map((station) => {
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
                        <button class="smallbtn del" data-delete-station="${station.id}">Delete station</button>
                    </div>
                    <div class="camera-chips">
                        ${
                            stationCameras
                                .map(
                                    (camera) => `
                            <span class="chip">
                                <span>${escapeHtml(camera.cameraNo || camera.name)}</span>
                                <button aria-label="Remove ${escapeHtml(camera.cameraNo || camera.name)}" data-delete-camera="${camera.id}">×</button>
                            </span>
                        `
                                )
                                .join("") || '<small class="muted">No cameras yet.</small>'
                        }
                    </div>
                    <div class="add-camera">
                        <input id="new-camera-${station.id}" placeholder="Camera ID (e.g. DF01)" aria-label="New camera ID">
                        <button class="smallbtn" data-add-camera="${station.id}">＋ Add camera</button>
                    </div>
                </div>
            </details>
        `;
            })
            .join("") || '<div class="empty">No stations yet. Add your first station above.</div>';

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
            const newName = await appPrompt(
                "Enter the new station name:",
                station.name,
                "Rename station"
            );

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
            const station = window.ppmcamera.stations.find((item) => item.id === stationId);

            if (
                !(await appConfirm(
                    `Delete ${station.name} and its cameras? Existing history will remain.`,
                    "Delete station?"
                ))
            ) {
                return;
            }

            const stationCameras = window.ppmcamera.cameras.filter(
                (camera) => camera.stationId === stationId
            );

            for (const camera of stationCameras) {
                await deleteRecord("cameras", camera.id);
            }

            await deleteRecord("stations", stationId);
            await window.ppmcamera.refreshData();
        };
    });

    document.querySelectorAll("[data-add-camera]").forEach((button) => {
        button.onclick = async () => {
            const stationId = button.dataset.addCamera;
            const input = getElement(`new-camera-${stationId}`);
            const cameraName = input.value.trim();

            if (!cameraName) return showToast("Enter a camera ID.");

            const alreadyExists = window.ppmcamera.cameras.some(
                (camera) =>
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
            if (
                !(await appConfirm(
                    "Remove this camera from inventory? Saved history will remain.",
                    "Remove camera?"
                ))
            ) {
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
