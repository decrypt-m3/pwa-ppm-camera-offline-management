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
        unnumbered: app.unnumbered.map((row) => ({ ...row })),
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
    const validStations = new Set(app.stations.map((row) => row.id));
    const validCameras = new Set(app.cameras.map((row) => row.id));
    app.selectedStationIds.clear();
    snapshot.stations
        .filter((id) => validStations.has(id))
        .forEach((id) => app.selectedStationIds.add(id));
    app.selectedCameraIds.clear();
    snapshot.cameras
        .filter((id) => validCameras.has(id))
        .forEach((id) => app.selectedCameraIds.add(id));
    app.unnumbered = snapshot.unnumbered;
    if (app.editingSession) app.editingSession.keep = snapshot.keep;
    renderStationPicker();
    renderCameraChecklist();
    refreshOpenReportPreview();
    updateChecklistUndoButton();
}

const CAMERA_ROWS_PER_COLUMN = 5;
const NO_NUMBER_LOCATIONS = [
    "Seaside",
    "Seaside Road",
    "MxF",
    "Shock Fence",
    "Front Fence",
    "Desal",
    "DFO",
    "MFO",
    "Parking",
    "G station Canteen",
    "Accommodation",
    "Main Road",
    "Security/Main Gate",
    "CCR",
    "Store",
    "Workshop",
    "NGPRS",
    "Scrap Yard"
];
const OTHER_LOCATION_VALUE = "__other__"; // the "type it manually" choice

let checklistSignature = ""; // detects when the list itself changed (search / stations) so we can jump back to the start
function getSelectedStations() {
    const app = window.ppmcamera;
    return app.stations.filter((station) => app.selectedStationIds.has(station.id));
}
function cameraMatchesSearch(camera, searchText) {
    return (
        (camera.cameraNo || camera.name).toLowerCase().includes(searchText) ||
        (camera.description || "").toLowerCase().includes(searchText)
    );
}

// Saved checks are derived from history, never inserted into the unsaved draft.
function savedChecklistIds(app = window.ppmcamera) {
    const ids = new Set();
    if (app.editingSession) return ids;
    const date = getElement("cleanDate").value || getTodayDate();
    const groups = app.sessions.filter((s) => s.date === date).flatMap(getSessionGroups);
    for (const station of app.stations) {
        const keys = getStationIdentityKeys({ stationId: station.id, stationName: station.name });
        const names = new Set(
            groups
                .filter((g) => getStationIdentityKeys(g).some((k) => keys.includes(k)))
                .flatMap((g) => g.cameraNames || [])
        );
        for (const c of app.cameras)
            if (c.stationId === station.id && names.has(c.cameraNo || c.name)) ids.add(c.id);
    }
    return ids;
}

function renderStationPicker() {
    const picker = getElement("stationPicker");
    const previousScrollLeft = picker.scrollLeft;
    const app = window.ppmcamera;
    const existingIds = new Set(app.stations.map((station) => station.id));
    app.selectedStationIds.forEach((id) => {
        if (!existingIds.has(id)) app.selectedStationIds.delete(id);
    });

    getElement("stationPicker").innerHTML =
        app.stations
            .map((station) => {
                const isSelected = app.selectedStationIds.has(station.id);

                return `
            <button type="button"
                class="station-chip ${isSelected ? "selected" : ""}"
                data-pick-station="${station.id}"
                aria-pressed="${isSelected}">
                <span>${isSelected ? "☑" : "☐"} ${escapeHtml(station.name)}</span><small>${app.cameras.filter((camera) => camera.stationId === station.id).length} cameras</small>
            </button>
        `;
            })
            .join("") || '<div class="empty">No locations yet. Add one under Manage.</div>';

    picker.scrollLeft = previousScrollLeft;
    bindFeatureArrow(picker, getElement("locationNext"));
    document.querySelectorAll("[data-pick-station]").forEach((button) => {
        button.onclick = () => toggleStation(button.dataset.pickStation);
    });
}

async function toggleStation(stationId) {
    const app = window.ppmcamera;

    if (app.selectedStationIds.has(stationId)) {
        const station = app.stations.find((row) => row.id === stationId);
        const checked =
            app.cameras.filter(
                (camera) => camera.stationId === stationId && app.selectedCameraIds.has(camera.id)
            ).length +
            (app.editingSession?.keep || [])
                .filter((row) => row.stationId === stationId)
                .reduce((sum, row) => sum + row.names.length, 0);
        const date = getElement("cleanDate").value || getTodayDate();
        const saved = new Set(
            app.sessions
                .filter((session) => session.date === date)
                .flatMap((session) => getSessionGroups(session))
                .filter((group) =>
                    getStationIdentityKeys(group).some((key) =>
                        getStationIdentityKeys({ stationId, stationName: station?.name }).includes(
                            key
                        )
                    )
                )
                .flatMap((group) => group.cameraNames)
        ).size;
        if (checked || saved) {
            const result = await showAppDialog({
                title: `Unselect ${station?.name || "location"}?`,
                message: `${checked} checked cameras; ${saved} cameras already in history for ${date}. Unselecting only hides the location. Checked cameras remain included when saving. Existing history is not deleted.`,
                buttons: [
                    { label: "Cancel", value: false },
                    { label: "Unselect location", value: true, className: "primary" }
                ]
            });
            if (!result?.value) return;
        }
        rememberChecklistSelection();
        app.selectedStationIds.delete(stationId);
    } else {
        rememberChecklistSelection();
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

// Prefer the longest matching location name (e.g. MxF before M).
function searchScopeIds(stations, query, all) {
    if (!query || all) return new Set(stations.map((s) => s.id));
    const matches = stations.filter((s) => query.startsWith(s.name.trim().toLowerCase()));
    const longest = Math.max(0, ...matches.map((s) => s.name.trim().length));
    return new Set(matches.filter((s) => s.name.trim().length === longest).map((s) => s.id));
}
function currentSearchScope(app, query) {
    const scope = searchScopeIds(app.stations, query, getElement("searchAllLocations").checked);
    if (!query || getElement("searchAllLocations").checked) return scope;
    const exact = app.cameras.filter((c) => (c.cameraNo || c.name).toLowerCase() === query);
    if (exact.length) return new Set(exact.map((c) => c.stationId));
    if (!app.cameras.some((c) => scope.has(c.stationId) && cameraMatchesSearch(c, query)))
        return new Set(
            app.cameras.filter((c) => cameraMatchesSearch(c, query)).map((c) => c.stationId)
        );
    return scope;
}
function selectSearchLocations() {
    const app = window.ppmcamera;
    const query = getElement("cameraSearch").value.trim().toLowerCase();
    if (!query && !getElement("searchAllLocations").checked) return;
    const scope = currentSearchScope(app, query);
    scope.forEach((id) => app.selectedStationIds.add(id));
    renderStationPicker();
}

function renderCameraChecklist() {
    const app = window.ppmcamera;
    const searchText = getElement("cameraSearch").value.trim().toLowerCase();
    const savedIds = savedChecklistIds(app);
    const actions = getElement("quickEditActions");
    getElement("quickEditHome").append(actions);
    renderQuickEdit();

    const scope = currentSearchScope(app, searchText);
    const selectedStations = getSelectedStations().filter((s) => scope.has(s.id));
    const showGroupTitles = selectedStations.length > 1;
    const editingKeep = app.editingSession ? app.editingSession.keep : [];

    let totalCameras = 0;
    let selectedCount = 0;
    const blocks = []; // one block per station: { station, items: [{ camera, kept }] }
    let visibleTotal = 0;

    selectedStations.forEach((station) => {
        const stationCameras = app.cameras.filter((camera) => camera.stationId === station.id);
        const items = stationCameras
            .filter((camera) => cameraMatchesSearch(camera, searchText))
            .map((camera) => ({ camera, kept: null }));

        totalCameras += stationCameras.length;
        selectedCount += stationCameras.filter(
            (camera) => app.selectedCameraIds.has(camera.id) || savedIds.has(camera.id)
        ).length;
        editingKeep
            .filter((entry) => entry.stationId === station.id)
            .forEach((entry) => {
                const stillIn = new Set(entry.names);
                [...entry.names, ...(entry.removed || [])].forEach((name) => {
                    const fake = {
                        id: `kept:${station.id}:${name}`,
                        cameraNo: name,
                        description: "Saved in this report"
                    };
                    if (!cameraMatchesSearch(fake, searchText)) return;
                    items.push({
                        camera: fake,
                        kept: { entry, name, checked: stillIn.has(name) }
                    });
                    totalCameras += 1;
                    if (stillIn.has(name)) selectedCount += 1;
                });
            });

        if (items.length) {
            blocks.push({ station, items });
            visibleTotal += items.length;
        }
    });
    const savedNoNumber = new Map();
    if (!app.editingSession) {
        const date = getElement("cleanDate").value || getTodayDate();
        for (const row of app.sessions
            .filter((s) => s.date === date)
            .flatMap(getSessionUnnumbered)) {
            const key = normalizeLocation(row.location);
            savedNoNumber.set(key, (savedNoNumber.get(key) || 0) + row.count);
        }
    }
    const grid = getElement("cameraGrid");

    const signature = blocks
        .map(
            (block) => block.station.id + ":" + block.items.map((item) => item.camera.id).join(",")
        )
        .join("|");

    const sameResults = signature === checklistSignature;
    const keepScroll = sameResults ? grid.scrollTop : 0;

    const horizontalOffsets = new Map();

    if (sameResults) {
        grid.querySelectorAll(".camera-block").forEach((block) => {
            const columns = block.querySelector(".camera-columns");

            if (columns) {
                horizontalOffsets.set(block.dataset.station, columns.scrollLeft);
            }
        });
    }

    checklistSignature = signature;
    //   const grid = getElement("cameraGrid");
    //   const signature = blocks
    //     .map(
    //       (block) =>
    //         block.station.id +
    //         ":" +
    //         block.items.map((item) => item.camera.id).join(","),
    //     )
    //     .join("|");
    //   const keepScroll = signature === checklistSignature ? grid.scrollTop : 0;
    //   checklistSignature = signature;

    const cameraHtml = ({ camera, kept }) => {
        const saved = !kept && savedIds.has(camera.id);
        const isSelected = kept
            ? kept.checked
            : (saved && !quickRemoved.has(camera.id)) || app.selectedCameraIds.has(camera.id);
        const dataAttr = kept
            ? `data-kept-station="${escapeHtml(kept.entry.stationId)}" data-kept-name="${escapeHtml(encodeURIComponent(kept.name))}"`
            : `data-camera="${camera.id}"`;
        return `
            <label class="camera ${isSelected ? "selected" : ""} ${saved ? "saved-camera" : isSelected && !app.editingSession ? "draft-camera" : ""}">
                <input type="checkbox" ${dataAttr} ${isSelected ? "checked" : ""} ${saved && !quickEdit ? 'disabled aria-label="Saved today"' : ""}>
                <span class="camera-info">
                    <strong>${escapeHtml(camera.cameraNo || camera.name)}</strong>
                    <small>${escapeHtml(camera.description || "")}</small>
                </span>
            </label>
        `;
    };

    const stationText =
        selectedStations.length > 1 ? ` in ${selectedStations.length} locations` : "";
    getElement("cameraCount").textContent = `${totalCameras} cameras${stationText}`;
    const noNumberTotal = getNoNumberTotal();
    const hiddenCount =
        app.cameras.filter(
            (camera) =>
                !app.selectedStationIds.has(camera.stationId) &&
                app.selectedCameraIds.has(camera.id)
        ).length +
        editingKeep
            .filter((row) => !app.selectedStationIds.has(row.stationId))
            .reduce((sum, row) => sum + row.names.length, 0);
    const allSelected = selectedCount + noNumberTotal + hiddenCount;
    const draftCount =
        app.cameras.filter((c) => app.selectedCameraIds.has(c.id) && !savedIds.has(c.id)).length +
        noNumberTotal;
    getElement("selectedCount").textContent = allSelected;
    getElement("reportSummary").textContent = !app.editingSession
        ? `${draftCount} new · ${app.cameras.filter((c) => app.selectedStationIds.has(c.stationId) && savedIds.has(c.id)).length} saved${hiddenCount ? ` · ${hiddenCount} hidden` : ""}`
        : allSelected
          ? `${allSelected} camera(s) selected${stationText}${hiddenCount ? ` (${hiddenCount} hidden, included in save)` : ""}${noNumberTotal ? ` (${noNumberTotal} without number)` : ""}`
          : "No cameras selected";

    const carousel = getElement("cameraCarousel");

    if (!selectedStations.length) {
        grid.innerHTML = '<div class="empty">Select locations to view cameras.</div>';
    } else if (!visibleTotal) {
        grid.innerHTML =
            '<div class="empty">No cameras found. Try another search or add cameras under Manage.</div>';
    } else {
        grid.innerHTML = blocks
            .map(
                ({ station, items }) => `
            <!-- <section class="camera-block"> -->
                <section class="camera-block" data-station="${escapeHtml(station.id)}">
                <div class="camera-group-title">${escapeHtml(station.name)}<small>${items.length} cameras <button type="button" class="feature-next" aria-label="Scroll cameras right">›</button></small>${savedNoNumber.get(normalizeLocation(station.name)) ? `<small class="saved-count">No number: ${savedNoNumber.get(normalizeLocation(station.name))} saved</small>` : ""}<button type="button" class="quick-edit-start" ${quickEdit || app.editingSession ? "hidden" : ""}>Edit</button></div>
                <div class="camera-columns" style="--rows:${Math.min(CAMERA_ROWS_PER_COLUMN, items.length)}">
                    ${items.map(cameraHtml).join("")}
                </div>
            </section>
        `
            )
            .join("");
    }
    grid.querySelectorAll(".quick-edit-start").forEach((button) => {
        button.onclick = startQuickEdit;
    });
    if (quickEdit) {
        const headers = [...grid.querySelectorAll(".camera-block")];
        const target = headers.find((b) => b.dataset.station === quickStation) || headers[0];
        if (target) target.querySelector(".camera-group-title").append(actions);
    }
    renderQuickEdit();
    grid.scrollTop = keepScroll;

    grid.querySelectorAll(".camera-block").forEach((block) => {
        const columns = block.querySelector(".camera-columns");

        if (columns) {
            columns.scrollLeft = horizontalOffsets.get(block.dataset.station) || 0;
            const arrow = block.querySelector(".feature-next");
            bindFeatureArrow(columns, arrow);
        }
    });

    const pager = getElement("cameraPager");
    if (pager) {
        pager.innerHTML = visibleTotal
            ? `<span>${visibleTotal} cameras <small>· Swipe horizontally</small></span>`
            : "";
    }
    carousel.classList.toggle("has-cameras", visibleTotal > 0);
    updateCameraArrows();

    document.querySelectorAll("[data-camera]").forEach((checkbox) => {
        checkbox.onchange = () => {
            if (quickEdit && savedIds.has(checkbox.dataset.camera)) {
                if (checkbox.checked) quickRemoved.delete(checkbox.dataset.camera);
                else quickRemoved.add(checkbox.dataset.camera);
                renderCameraChecklist();
                return;
            }
            rememberChecklistSelection();
            if (checkbox.checked) {
                app.selectedCameraIds.add(checkbox.dataset.camera);
                getElement("cameraSearch").dispatchEvent(new Event("camera-search-selected"));
            } else {
                app.selectedCameraIds.delete(checkbox.dataset.camera);
            }
            renderCameraChecklist();
            refreshOpenReportPreview();
        };
    });

    document.querySelectorAll("[data-kept-name]").forEach((checkbox) => {
        checkbox.onchange = () => {
            const name = decodeURIComponent(checkbox.dataset.keptName);
            const entry = (app.editingSession?.keep || []).find(
                (item) => item.stationId === checkbox.dataset.keptStation
            );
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
    grid.scrollBy({
        left: direction * Math.max(160, grid.clientWidth * 0.8),
        behavior: "smooth"
    });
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

function bindFeatureArrow(scroller, arrow) {
    if (!arrow) return;
    const update = () => {
        arrow.hidden = scroller.scrollLeft + scroller.clientWidth >= scroller.scrollWidth - 2;
    };
    scroller.onscroll = update;
    arrow.onclick = () =>
        scroller.scrollBy({ left: Math.max(120, scroller.clientWidth * 0.8), behavior: "smooth" });
    requestAnimationFrame(update);
}
function setupCameraCarousel() {
    bindFeatureArrow(getElement("stationPicker"), getElement("locationNext"));
    getElement("cameraPrev").addEventListener("click", () => scrollCameraRow(-1));
    getElement("cameraNext").addEventListener("click", () => scrollCameraRow(1));
    getElement("cameraGrid").addEventListener("scroll", updateCameraArrows, {
        passive: true
    });
    window.addEventListener("resize", updateCameraArrows);
}

function selectAllVisibleCameras() {
    const app = window.ppmcamera;
    const searchText = getElement("cameraSearch").value.trim().toLowerCase();

    const savedIds = savedChecklistIds(app);
    const scope = currentSearchScope(app, searchText);
    const hasNew = app.cameras.some(
        (camera) =>
            app.selectedStationIds.has(camera.stationId) &&
            scope.has(camera.stationId) &&
            cameraMatchesSearch(camera, searchText) &&
            !app.selectedCameraIds.has(camera.id) &&
            !savedIds.has(camera.id)
    );
    if (!hasNew) return;
    rememberChecklistSelection();
    getSelectedStations()
        .filter((s) => scope.has(s.id))
        .forEach((station) => {
            app.cameras
                .filter(
                    (camera) =>
                        camera.stationId === station.id && cameraMatchesSearch(camera, searchText)
                )
                .forEach((camera) => {
                    if (!savedIds.has(camera.id)) app.selectedCameraIds.add(camera.id);
                });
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
    return String(name || "")
        .trim()
        .toLowerCase()
        .replace(/\s+/g, " ");
}

function getNoNumberTotal() {
    return window.ppmcamera.unnumbered.reduce((sum, row) => sum + row.count, 0);
}

function addNoNumberCameras(location, count) {
    const app = window.ppmcamera;
    const cleanName = String(location || "")
        .trim()
        .replace(/\s+/g, " ");
    const amount = Math.floor(Number(count));

    if (!cleanName) return showToast("Choose a location or type one.");
    if (!amount || amount < 1) return showToast("Enter how many cameras (1 or more).");

    const existing = app.unnumbered.find(
        (row) => normalizeLocation(row.location) === normalizeLocation(cleanName)
    );
    if (existing?.count === 999) return;
    rememberChecklistSelection();
    if (existing)
        existing.count = Math.min(999, existing.count + amount); // merge
    else app.unnumbered.push({ location: cleanName, count: Math.min(999, amount) });

    renderCameraChecklist();
    refreshOpenReportPreview();
}

let noNumberConfirmPending = false;
async function changeNoNumberCount(location, change) {
    const app = window.ppmcamera;
    const row = app.unnumbered.find(
        (item) => normalizeLocation(item.location) === normalizeLocation(location)
    );
    if (noNumberConfirmPending || !row || (row.count === 999 && change > 0)) return;
    if (row.count + change <= 0) {
        noNumberConfirmPending = true;
        try {
            if (
                !(await appConfirm(
                    `Remove ${row.location} from this ${app.editingSession ? "edited report" : "unsaved draft"}? ${app.editingSession ? "History changes only when you save." : "Previously saved counts remain unchanged."}`,
                    "Remove count?"
                ))
            )
                return;
        } finally {
            noNumberConfirmPending = false;
        }
    }
    if (!app.unnumbered.includes(row)) return;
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

    const saved = new Map();
    if (!app.editingSession) {
        const date = getElement("cleanDate").value || getTodayDate();
        for (const row of app.sessions
            .filter((s) => s.date === date)
            .flatMap(getSessionUnnumbered)) {
            const key = normalizeLocation(row.location);
            saved.set(key, {
                location: row.location,
                count: (saved.get(key)?.count || 0) + row.count
            });
        }
    }
    const rows = new Map(
        [...saved].map(([key, row]) => [
            key,
            { location: row.location, count: 0, saved: row.count }
        ])
    );
    for (const row of app.unnumbered) {
        const key = normalizeLocation(row.location);
        rows.set(key, { ...row, saved: saved.get(key)?.count || 0 });
    }
    const scroll = list.scrollTop;
    list.innerHTML = [...rows.values()]
        .map(
            (row) => `
    <div class="nonumber-row">
      <span><b>${escapeHtml(row.location)}</b>${row.saved ? ` <small class="saved-count">${row.saved} saved</small>` : ""}</span>
      <span class="nonumber-row-actions">
        <button type="button" class="smallbtn" data-nonum-minus="${escapeHtml(row.location)}" aria-label="One less" ${row.count ? "" : "disabled"}>−</button>
        <strong class="new-count">${row.count}</strong>
        <button type="button" class="smallbtn" data-nonum-plus="${escapeHtml(row.location)}" aria-label="One more">+</button>
      </span>
    </div>`
        )
        .join("");

    list.scrollTop = scroll;
    list.querySelectorAll("[data-nonum-minus]").forEach((button) => {
        button.onclick = () => changeNoNumberCount(button.dataset.nonumMinus, -1);
    });
    list.querySelectorAll("[data-nonum-plus]").forEach((button) => {
        button.onclick = () => addNoNumberCameras(button.dataset.nonumPlus, 1);
    });
}

function setupNoNumberCameras() {
    const select = getElement("noNumLocation");
    const customWrap = getElement("noNumCustomWrap");
    const customInput = getElement("noNumCustom");
    const countInput = getElement("noNumCount");

    select.innerHTML =
        '<option value="">Choose a location…</option>' +
        NO_NUMBER_LOCATIONS.map(
            (name) => `<option value="${escapeHtml(name)}">${escapeHtml(name)}</option>`
        ).join("") +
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
    const app = window.ppmcamera,
        section = getElement("editSelected"),
        list = getElement("editSelectedList");
    section.classList.toggle("hidden", !app.editingSession);
    if (!app.editingSession) {
        list.innerHTML = "";
        return;
    }
    const rows = [];
    for (const camera of app.cameras) {
        if (!app.selectedCameraIds.has(camera.id)) continue;
        const station = app.stations.find((s) => s.id === camera.stationId);
        rows.push({
            name: camera.cameraNo || camera.name,
            station: station?.name || "",
            remove: () => app.selectedCameraIds.delete(camera.id)
        });
    }
    for (const entry of app.editingSession.keep) {
        for (const name of entry.names)
            rows.push({
                name,
                station: entry.stationName,
                remove: () => {
                    entry.names = entry.names.filter((n) => n !== name);
                    entry.removed = [...new Set([...(entry.removed || []), name])];
                }
            });
    }
    const offsets = new Map(
        [...list.querySelectorAll(".edit-station-scroll")].map((el) => [
            el.dataset.station,
            el.scrollLeft
        ])
    );
    const verticalOffset = list.scrollTop;
    const groups = new Map();
    rows.forEach((row, index) => {
        if (!groups.has(row.station)) groups.set(row.station, []);
        groups.get(row.station).push({ ...row, index });
    });
    getElement("editSelectedCount").textContent = `(${rows.length})`;
    list.innerHTML =
        [...groups]
            .map(
                ([station, cameras]) =>
                    `<section class="edit-station-row"><div class="edit-station-heading"><strong>${escapeHtml(station)}</strong><small>${cameras.length} selected</small></div><div class="edit-station-scroll" data-station="${escapeHtml(station)}" tabindex="0" aria-label="Selected cameras in ${escapeHtml(station)}">${cameras.map((r) => `<button type="button" class="edit-camera-chip" data-remove-selected="${r.index}" aria-label="Remove ${escapeHtml(r.station + " " + r.name)}"><strong>${escapeHtml(r.name)}</strong><span aria-hidden="true">×</span></button>`).join("")}</div></section>`
            )
            .join("") || '<span class="muted">No numbered cameras selected.</span>';
    list.querySelectorAll(".edit-station-scroll").forEach((el) => {
        el.scrollLeft = offsets.get(el.dataset.station) || 0;
    });
    list.scrollTop = verticalOffset;
    list.querySelectorAll("[data-remove-selected]").forEach(
        (button) =>
            (button.onclick = () => {
                rememberChecklistSelection();
                rows[Number(button.dataset.removeSelected)].remove();
                renderCameraChecklist();
                refreshOpenReportPreview();
            })
    );
}

// Quick edit stages removals separately from the cleaning draft.
let quickStation = null;
let quickEdit = false,
    quickRemoved = new Set(),
    quickSnapshot = null,
    quickDate = null,
    quickBusy = false;
function renderQuickEdit() {
    const app = window.ppmcamera;
    if (app.editingSession || (quickEdit && quickDate !== getTodayDate())) cancelQuickEdit(false);
    document.querySelectorAll(".quick-edit-start").forEach((button) => {
        button.hidden = quickEdit || !!app.editingSession;
    });
    getElement("quickEditActions").hidden = !quickEdit;
    getElement("quickEditApply").textContent = `Apply (${quickRemoved.size})`;
    getElement("quickEditApply").disabled = quickBusy || !quickRemoved.size;
}
function cancelQuickEdit(render = true) {
    quickStation = null;
    quickEdit = false;
    quickRemoved.clear();
    quickSnapshot = null;
    quickDate = null;
    if (render) renderCameraChecklist();
}
async function startQuickEdit(event) {
    const station = event?.currentTarget?.closest(".camera-block")?.dataset.station;
    const app = window.ppmcamera;
    if (app.editingSession || reportSaveInProgress || quickBusy) return;
    try {
        const snapshot = await getAll("sessions");
        if (app.editingSession || reportSaveInProgress) return;
        if (
            JSON.stringify([...app.sessions].sort((a, b) => a.id.localeCompare(b.id))) !==
            JSON.stringify([...snapshot].sort((a, b) => a.id.localeCompare(b.id)))
        ) {
            await app.refreshData();
            renderCameraChecklist();
            showToast("History refreshed. Tap Edit again.");
            return;
        }
        quickStation = station;
        quickSnapshot = snapshot;
        quickDate = getTodayDate();
        quickEdit = true;
        quickRemoved.clear();
        renderCameraChecklist();
    } catch (e) {
        console.error(e);
        showToast("Unable to open quick edit.");
    }
}
async function applyQuickEdit() {
    if (!quickEdit || quickBusy || !quickRemoved.size) return;
    const app = window.ppmcamera;
    quickBusy = true;
    try {
        const cameras = app.cameras.filter((c) => quickRemoved.has(c.id));
        if (
            !(await appConfirm(
                `Remove ${cameras.length} saved cameras from today's history?\n${cameras.map((c) => c.cameraNo || c.name).join(", ")}`,
                "Confirm history correction"
            ))
        )
            return;
        if (!quickEdit || quickDate !== getTodayDate() || app.editingSession) return;
        const updates = [];
        for (const session of quickSnapshot.filter((s) => s.date === quickDate)) {
            const groups = getSessionGroups(session).map((g) => ({
                ...g,
                cameraNames: g.cameraNames.filter(
                    (name) =>
                        !cameras.some((c) => {
                            const station = app.stations.find((s) => s.id === c.stationId);
                            return (
                                (c.cameraNo || c.name) === name &&
                                getStationIdentityKeys(g).some((k) =>
                                    getStationIdentityKeys({
                                        stationId: c.stationId,
                                        stationName: station?.name
                                    }).includes(k)
                                )
                            );
                        })
                )
            }));
            if (JSON.stringify(groups) === JSON.stringify(getSessionGroups(session))) continue;
            const remaining = groups.filter((g) => g.cameraNames.length);
            updates.push({
                ...session,
                stations: remaining,
                cameraNames: [...new Set(remaining.flatMap((g) => g.cameraNames))],
                stationId: remaining.length === 1 ? remaining[0].stationId : "",
                stationName: (remaining.length
                    ? remaining.map((g) => g.stationName)
                    : getSessionUnnumbered(session).map((r) => r.location)
                ).join(" + "),
                updatedAt: new Date().toISOString()
            });
        }
        await new Promise((resolve, reject) => {
            const tx = database.transaction("sessions", "readwrite"),
                store = tx.objectStore("sessions");
            tx.oncomplete = resolve;
            tx.onabort = () => reject(tx.error || new Error("History changed"));
            const req = store.getAll();
            req.onsuccess = () => {
                if (JSON.stringify(req.result) !== JSON.stringify(quickSnapshot)) {
                    tx.abort();
                    return;
                }
                for (const record of updates) {
                    if (record.cameraNames.length || getSessionUnnumbered(record).length)
                        store.put(record);
                    else store.delete(record.id);
                }
            };
        });
        cameras.forEach((c) => app.selectedCameraIds.delete(c.id));
        cancelQuickEdit(false);
        clearChecklistUndo();
        closeCleaningReport();
        await app.refreshData();
        renderCameraChecklist();
        showToast("History corrected.");
    } catch (e) {
        console.error(e);
        cancelQuickEdit(false);
        await app.refreshData();
        renderCameraChecklist();
        showToast("History correction failed or history changed. Check history before retrying.");
    } finally {
        quickBusy = false;
        renderQuickEdit();
    }
}
