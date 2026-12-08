/* Cleaning checklist interactions. */


const checklistUndoStack = [];
function updateChecklistUndoButton() {
    const button = getElement("undoSelection");
    if (button) button.disabled = !checklistUndoStack.length;
}
function clearChecklistUndo() {
    checklistUndoStack.length = 0;
    updateChecklistUndoButton();
}
function rememberChecklistSelection() {
    const app = window.ppmcamera;
    checklistUndoStack.push({
        editingId: app.editingSession?.id || null,
        stations: [...app.selectedStationIds],
        cameras: [...app.selectedCameraIds],
        unnumbered: app.unnumbered.map(row => ({...row})),
        keep: app.editingSession ? JSON.parse(JSON.stringify(app.editingSession.keep)) : null
    });
    if (checklistUndoStack.length > 20) checklistUndoStack.shift();
    updateChecklistUndoButton();
}
function undoChecklistSelection() {
    const app = window.ppmcamera;
    const snapshot = checklistUndoStack.pop();
    if (!snapshot) return;
    if (snapshot.editingId !== (app.editingSession?.id || null)) {
        clearChecklistUndo();
        return;
    }
    const validStations = new Set(app.stations.map(row => row.id));
    const validCameras = new Set(app.cameras.map(row => row.id));
    app.selectedStationIds.clear();
    snapshot.stations.filter(id => validStations.has(id)).forEach(id => app.selectedStationIds.add(id));
    app.selectedCameraIds.clear();
    snapshot.cameras.filter(id => validCameras.has(id)).forEach(id => app.selectedCameraIds.add(id));
    app.unnumbered = snapshot.unnumbered;
    if (app.editingSession) app.editingSession.keep = snapshot.keep;
    renderStationPicker();
    renderCameraChecklist();
    refreshOpenReportPreview();
    updateChecklistUndoButton();
}

const CAMERA_ROWS_PER_COLUMN = 5;
const NO_NUMBER_LOCATIONS = [
    "Seaside", "Seaside Road", "MxF", "Shock Fence", "Front Fence", "Desal",
    "DFO", "MFO", "Parking", "G station Canteen", "Accommodation", "Main Road",
    "Security/Main Gate", "CCR", "Store", "Workshop", "NGPRS", "Scrap Yard"
];
const OTHER_LOCATION_VALUE = "__other__";   // the "type it manually" choice

let checklistSignature = "";   // detects when the list itself changed (search / stations) so we can jump back to the start
function getSelectedStations() {
    const app = window.ppmcamera;
    return app.stations.filter((station) => app.selectedStationIds.has(station.id));
}
function cameraMatchesSearch(camera, searchText) {
    return (camera.cameraNo || camera.name).toLowerCase().includes(searchText) ||
        (camera.description || "").toLowerCase().includes(searchText);
}

function renderStationPicker() {
    const app = window.ppmcamera;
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
                <span>${isSelected ? "☑" : "☐"} ${escapeHtml(station.name)}</span><small>${app.cameras.filter(camera => camera.stationId === station.id).length} cameras</small>
            </button>
        `;
    }).join("") || '<div class="empty">No stations yet. Add one under Manage.</div>';

    document.querySelectorAll("[data-pick-station]").forEach((button) => {
        button.onclick = () => toggleStation(button.dataset.pickStation);
    });
}

function toggleStation(stationId) {
    const app = window.ppmcamera;

    rememberChecklistSelection();
    if (app.selectedStationIds.has(stationId)) {
        app.selectedStationIds.delete(stationId);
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
    const grid = getElement("cameraGrid");
    const signature = blocks.map((block) => block.station.id + ":" + block.items.map((item) => item.camera.id).join(",")).join("|");
    const keepScroll = signature === checklistSignature ? grid.scrollTop : 0;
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
    const noNumberTotal = getNoNumberTotal();
    const allSelected = selectedCount + noNumberTotal;
    getElement("selectedCount").textContent = allSelected;
    getElement("reportSummary").textContent = allSelected
        ? `${allSelected} camera(s) selected${stationText}${noNumberTotal ? ` (${noNumberTotal} without number)` : ""}`
        : "No cameras selected";

    const carousel = getElement("cameraCarousel");

    if (!selectedStations.length) {
        grid.innerHTML = '<div class="empty">Choose one or more stations to see their cameras.</div>';
    } else if (!visibleTotal) {
        grid.innerHTML = '<div class="empty">No cameras found. Try another search or add cameras under Manage.</div>';
    } else {
        grid.innerHTML = blocks.map(({ station, items }) => `
            <section class="camera-block">
                <div class="camera-group-title">${escapeHtml(station.name)}<small>${items.length} cameras</small></div>
                <div class="camera-columns" style="--rows:${Math.min(CAMERA_ROWS_PER_COLUMN, items.length)}">
                    ${items.map(cameraHtml).join("")}
                </div>
            </section>
        `).join("");
    }
    grid.scrollTop = keepScroll;

    const pager = getElement("cameraPager");
    if (pager) {
        pager.innerHTML = visibleTotal
            ? `<span>${visibleTotal} cameras <small>· scroll vertically</small></span>`
            : "";
    }
    carousel.classList.toggle("has-cameras", visibleTotal > 0);
    updateCameraArrows();

    document.querySelectorAll("[data-camera]").forEach((checkbox) => {
        checkbox.onchange = () => {
            rememberChecklistSelection();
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
            rememberChecklistSelection();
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

    renderSelectedEditCameras();
    renderNoNumberList();
    renderEditBanner();
}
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
    const teamDialog = getElement("myTeamDialog");
    getElement("openMyTeam").addEventListener("click", () => {
        getElement("teamDate").value = getElement("cleanDate").value || getTodayDate();
        if (!teamDialog.open) teamDialog.showModal();
    });
    getElement("closeMyTeam").addEventListener("click", () => teamDialog.close());
    teamDialog.addEventListener("click", event => {
        if (event.target === teamDialog) teamDialog.close();
    });
    getElement("cameraPrev").addEventListener("click", () => scrollCameraRow(-1));
    getElement("cameraNext").addEventListener("click", () => scrollCameraRow(1));
    getElement("cameraGrid").addEventListener("scroll", updateCameraArrows, { passive: true });
    window.addEventListener("resize", updateCameraArrows);
}

function selectAllVisibleCameras() {
    const app = window.ppmcamera;
    const searchText = getElement("cameraSearch").value.trim().toLowerCase();

    const hasNew = app.cameras.some(camera => app.selectedStationIds.has(camera.stationId) && cameraMatchesSearch(camera, searchText) && !app.selectedCameraIds.has(camera.id));
    if (!hasNew) return;
    rememberChecklistSelection();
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
    if (!window.ppmcamera.selectedCameraIds.size && !window.ppmcamera.unnumbered.length) return;
    rememberChecklistSelection();
    window.ppmcamera.selectedCameraIds.clear();
    window.ppmcamera.unnumbered = [];
    renderCameraChecklist();
    refreshOpenReportPreview();
}


function normalizeLocation(name) {
    return String(name || "").trim().toLowerCase().replace(/\s+/g, " ");
}

function getNoNumberTotal() {
    return window.ppmcamera.unnumbered.reduce((sum, row) => sum + row.count, 0);
}

function addNoNumberCameras(location, count) {
    const app = window.ppmcamera;
    const cleanName = String(location || "").trim().replace(/\s+/g, " ");
    const amount = Math.floor(Number(count));

    if (!cleanName) return showToast("Choose a location or type one.");
    if (!amount || amount < 1) return showToast("Enter how many cameras (1 or more).");

    const existing = app.unnumbered.find(
        (row) => normalizeLocation(row.location) === normalizeLocation(cleanName)
    );
    if (existing?.count === 999) return;
    rememberChecklistSelection();
    if (existing) existing.count = Math.min(999, existing.count + amount);   // merge
    else app.unnumbered.push({ location: cleanName, count: Math.min(999, amount) });

    renderCameraChecklist();
    refreshOpenReportPreview();
}

function changeNoNumberCount(location, change) {
    const app = window.ppmcamera;
    const row = app.unnumbered.find(
        (item) => normalizeLocation(item.location) === normalizeLocation(location)
    );
    if (!row || (row.count === 999 && change > 0)) return;
    rememberChecklistSelection();

    row.count = Math.min(999, row.count + change);
    if (row.count < 1) {
        app.unnumbered = app.unnumbered.filter((item) => item !== row);
    }
    renderCameraChecklist();
    refreshOpenReportPreview();
}

function renderNoNumberList() {
    const app = window.ppmcamera;
    const list = getElement("noNumList");
    if (!list) return;

    list.innerHTML = app.unnumbered.map((row) => `
        <div class="nonumber-row">
            <span><b>${escapeHtml(row.location)}</b> · ${row.count} camera${row.count === 1 ? "" : "s"}</span>
            <span class="nonumber-row-actions">
                <button type="button" class="smallbtn" data-nonum-minus="${escapeHtml(row.location)}" aria-label="One less">−</button>
                <button type="button" class="smallbtn" data-nonum-plus="${escapeHtml(row.location)}" aria-label="One more">+</button>
                <button type="button" class="smallbtn del" data-nonum-remove="${escapeHtml(row.location)}" aria-label="Remove">×</button>
            </span>
        </div>
    `).join("");

    list.querySelectorAll("[data-nonum-minus]").forEach((button) => {
        button.onclick = () => changeNoNumberCount(button.dataset.nonumMinus, -1);
    });
    list.querySelectorAll("[data-nonum-plus]").forEach((button) => {
        button.onclick = () => changeNoNumberCount(button.dataset.nonumPlus, 1);
    });
    list.querySelectorAll("[data-nonum-remove]").forEach((button) => {
        button.onclick = () => changeNoNumberCount(button.dataset.nonumRemove, -999);
    });
}

function setupNoNumberCameras() {
    const select = getElement("noNumLocation");
    const customWrap = getElement("noNumCustomWrap");
    const customInput = getElement("noNumCustom");
    const countInput = getElement("noNumCount");

    select.innerHTML =
        '<option value="">Choose a location…</option>' +
        NO_NUMBER_LOCATIONS.map((name) => `<option value="${escapeHtml(name)}">${escapeHtml(name)}</option>`).join("") +
        `<option value="${OTHER_LOCATION_VALUE}">Other (type manually)…</option>`;
    select.addEventListener("change", () => {
        const isOther = select.value === OTHER_LOCATION_VALUE;
        customWrap.classList.toggle("hidden", !isOther);
        if (isOther) customInput.focus();
    });

    getElement("noNumMinus").addEventListener("click", () => {
        countInput.value = Math.max(1, (Number(countInput.value) || 1) - 1);
    });
    getElement("noNumPlus").addEventListener("click", () => {
        countInput.value = Math.min(999, (Number(countInput.value) || 0) + 1);
    });

    getElement("noNumAdd").addEventListener("click", () => {
        const location = select.value === OTHER_LOCATION_VALUE ? customInput.value : select.value;
        addNoNumberCameras(location, countInput.value);
        countInput.value = 1;
        customInput.value = "";
    });
}

function renderSelectedEditCameras() {
    const app = window.ppmcamera, section = getElement("editSelected"), list = getElement("editSelectedList");
    section.classList.toggle("hidden", !app.editingSession);
    if (!app.editingSession) { list.innerHTML = ""; return; }
    const rows = [];
    for (const camera of app.cameras) {
        if (!app.selectedCameraIds.has(camera.id)) continue;
        const station = app.stations.find(s => s.id === camera.stationId);
        rows.push({name: camera.cameraNo || camera.name, station: station?.name || "", remove: () => app.selectedCameraIds.delete(camera.id)});
    }
    for (const entry of app.editingSession.keep) {
        for (const name of entry.names) rows.push({name, station: entry.stationName, remove: () => {
            entry.names = entry.names.filter(n => n !== name);
            entry.removed = [...new Set([...(entry.removed || []), name])];
        }});
    }
    const offsets = new Map([...list.querySelectorAll(".edit-station-scroll")].map(el => [el.dataset.station, el.scrollLeft]));
    const verticalOffset = list.scrollTop;
    const groups = new Map();
    rows.forEach((row, index) => {
        if (!groups.has(row.station)) groups.set(row.station, []);
        groups.get(row.station).push({...row, index});
    });
    getElement("editSelectedCount").textContent = `(${rows.length})`;
    list.innerHTML = [...groups].map(([station, cameras]) => `<section class="edit-station-row"><div class="edit-station-heading"><strong>${escapeHtml(station)}</strong><small>${cameras.length} selected</small></div><div class="edit-station-scroll" data-station="${escapeHtml(station)}" tabindex="0" aria-label="Selected cameras in ${escapeHtml(station)}">${cameras.map(r => `<button type="button" class="edit-camera-chip" data-remove-selected="${r.index}" aria-label="Remove ${escapeHtml(r.station + ' ' + r.name)}"><strong>${escapeHtml(r.name)}</strong><span aria-hidden="true">×</span></button>`).join("")}</div></section>`).join("") || '<span class="muted">No numbered cameras selected.</span>';
    list.querySelectorAll(".edit-station-scroll").forEach(el => { el.scrollLeft = offsets.get(el.dataset.station) || 0; });
    list.scrollTop = verticalOffset;
    list.querySelectorAll("[data-remove-selected]").forEach(button => button.onclick = () => {
        rememberChecklistSelection();
        rows[Number(button.dataset.removeSelected)].remove();
        renderCameraChecklist();
        refreshOpenReportPreview();
    });
}
