/* CHECKLIST: multi-station selection, camera filtering and selection controls. */

// The checklist is one endless row that scrolls sideways (swipe on phones, arrow buttons on desktop).
// Cameras are stacked in short columns; the row keeps going to the right until every camera is shown.
const CAMERA_ROWS_PER_COLUMN = 5;
let checklistSignature = "";   // detects when the list itself changed (search / stations) so we can jump back to the start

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

    renderStationPicker();
    renderCameraChecklist();
    refreshOpenReportPreview();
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
    const searchText = getElement("cameraSearch").value.trim().toLowerCase();

    // A camera search can locate its station even when no station was picked first.
    // Add every station containing a matching camera to the active checklist.
    if (searchText) {
        const matchedStationIds = new Set(app.cameras
            .filter((camera) => cameraMatchesSearch(camera, searchText))
            .map((camera) => camera.stationId));
        matchedStationIds.forEach((stationId) => app.selectedStationIds.add(stationId));
        if (matchedStationIds.size) renderStationPicker();
    }

    const selectedStations = getSelectedStations();
    const showGroupTitles = selectedStations.length > 1;
    const editingKeep = app.editingSession ? app.editingSession.keep : [];

    let totalCameras = 0;
    let selectedCount = 0;
    const blocks = [];          // one block per station: { station, items: [{ camera, kept }] }
    let visibleTotal = 0;

    selectedStations.forEach((station) => {
        const stationCameras = app.cameras.filter((camera) => camera.stationId === station.id);
        const items = stationCameras
            .filter((camera) => cameraMatchesSearch(camera, searchText))
            .map((camera) => ({ camera, kept: null }));

        totalCameras += stationCameras.length;
        selectedCount += stationCameras.filter((camera) => app.selectedCameraIds.has(camera.id)).length;

        // While editing, cameras saved in the old report but missing from the inventory are
        // listed too, so they can be unticked (and therefore removed) like any other camera.
        editingKeep.filter((entry) => entry.stationId === station.id).forEach((entry) => {
            const stillIn = new Set(entry.names);
            [...entry.names, ...(entry.removed || [])].forEach((name) => {
                const fake = { id: `kept:${station.id}:${name}`, cameraNo: name, description: "Saved in this report" };
                if (!cameraMatchesSearch(fake, searchText)) return;
                items.push({ camera: fake, kept: { entry, name, checked: stillIn.has(name) } });
                totalCameras += 1;
                if (stillIn.has(name)) selectedCount += 1;
            });
        });

        if (items.length) {
            blocks.push({ station, items });
            visibleTotal += items.length;
        }
    });

    // Only jump back to the start when the list itself changed, not when a box is ticked.
    const grid = getElement("cameraGrid");
    const signature = blocks.map((block) => block.station.id + ":" + block.items.map((item) => item.camera.id).join(",")).join("|");
    const keepScroll = signature === checklistSignature ? grid.scrollLeft : 0;
    checklistSignature = signature;

    const cameraHtml = ({ camera, kept }) => {
        const isSelected = kept ? kept.checked : app.selectedCameraIds.has(camera.id);
        const dataAttr = kept
            ? `data-kept-station="${escapeHtml(kept.entry.stationId)}" data-kept-name="${escapeHtml(encodeURIComponent(kept.name))}"`
            : `data-camera="${camera.id}"`;
        return `
            <label class="camera ${isSelected ? "selected" : ""}">
                <input type="checkbox" ${dataAttr} ${isSelected ? "checked" : ""}>
                <span class="camera-info">
                    <strong>${escapeHtml(camera.cameraNo || camera.name)}</strong>
                    <small>${escapeHtml(camera.description || "")}</small>
                </span>
            </label>
        `;
    };

    const stationText = selectedStations.length > 1 ? ` in ${selectedStations.length} stations` : "";
    getElement("cameraCount").textContent = `${totalCameras} cameras${stationText}`;
    getElement("selectedCount").textContent = selectedCount;
    getElement("reportSummary").textContent = selectedCount
        ? `${selectedCount} camera(s) selected${stationText}`
        : "No cameras selected";

    const carousel = getElement("cameraCarousel");

    if (!selectedStations.length) {
        grid.innerHTML = '<div class="empty">Choose one or more stations to see their cameras.</div>';
    } else if (!visibleTotal) {
        grid.innerHTML = '<div class="empty">No cameras found. Try another search or add cameras under Manage.</div>';
    } else {
        grid.innerHTML = blocks.map(({ station, items }) => `
            <section class="camera-block">
                ${showGroupTitles ? `<div class="camera-group-title">${escapeHtml(station.name)}<small>${items.length} cameras</small></div>` : ""}
                <div class="camera-columns" style="--rows:${Math.min(CAMERA_ROWS_PER_COLUMN, items.length)}">
                    ${items.map(cameraHtml).join("")}
                </div>
            </section>
        `).join("");
    }
    grid.scrollLeft = keepScroll;

    const pager = getElement("cameraPager");
    if (pager) {
        pager.innerHTML = visibleTotal
            ? `<span>${visibleTotal} cameras <small>· swipe left / right or use the side arrows</small></span>`
            : "";
    }
    carousel.classList.toggle("has-cameras", visibleTotal > 0);
    updateCameraArrows();

    document.querySelectorAll("[data-camera]").forEach((checkbox) => {
        checkbox.onchange = () => {
            if (checkbox.checked) app.selectedCameraIds.add(checkbox.dataset.camera);
            else app.selectedCameraIds.delete(checkbox.dataset.camera);
            renderCameraChecklist();
            refreshOpenReportPreview();
        };
    });

    document.querySelectorAll("[data-kept-name]").forEach((checkbox) => {
        checkbox.onchange = () => {
            const name = decodeURIComponent(checkbox.dataset.keptName);
            const entry = (app.editingSession?.keep || []).find((item) => item.stationId === checkbox.dataset.keptStation);
            if (!entry) return;
            entry.removed = entry.removed || [];
            if (checkbox.checked) {
                entry.removed = entry.removed.filter((item) => item !== name);
                if (!entry.names.includes(name)) entry.names.push(name);
            } else {
                entry.names = entry.names.filter((item) => item !== name);
                if (!entry.removed.includes(name)) entry.removed.push(name);
            }
            renderCameraChecklist();
            refreshOpenReportPreview();
        };
    });

    renderEditBanner();
}

// ---- Side arrows for the endless sideways list ----
function scrollCameraRow(direction) {
    const grid = getElement("cameraGrid");
    grid.scrollBy({ left: direction * Math.max(160, grid.clientWidth * 0.8), behavior: "smooth" });
}

function updateCameraArrows() {
    const grid = getElement("cameraGrid");
    const previous = getElement("cameraPrev");
    const next = getElement("cameraNext");
    if (!grid || !previous || !next) return;

    const maxScroll = grid.scrollWidth - grid.clientWidth;
    previous.disabled = grid.scrollLeft <= 2;
    next.disabled = grid.scrollLeft >= maxScroll - 2;
}

function setupCameraCarousel() {
    getElement("cameraPrev").addEventListener("click", () => scrollCameraRow(-1));
    getElement("cameraNext").addEventListener("click", () => scrollCameraRow(1));
    getElement("cameraGrid").addEventListener("scroll", updateCameraArrows, { passive: true });
    window.addEventListener("resize", updateCameraArrows);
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

    renderCameraChecklist();
    refreshOpenReportPreview();
}

function clearCameraSelection() {
    window.ppmcamera.selectedCameraIds.clear();
    renderCameraChecklist();
    refreshOpenReportPreview();
}
