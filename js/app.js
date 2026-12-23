/* Application navigation and event bindings. */

let isAdminLoggedIn = false;

function requireAdminAccess() {
    if (isAdminLoggedIn) {
        return Promise.resolve(true);
    }

    const dialog = getElement("adminLoginDialog");
    const form = getElement("adminLoginForm");
    const pinInput = getElement("adminPin");
    const cancelButton = getElement("cancelAdminLogin");
    return new Promise((resolve) => {
        function finishAccess(allowed) {
            dialog.close();

            form.removeEventListener("submit", handleSubmit);
            cancelButton.removeEventListener("click", handleCancel);
            dialog.removeEventListener("cancel", handleCancel);

            resolve(allowed);
        }

        function handleSubmit(event) {
            event.preventDefault();

            const enteredPin = pinInput.value;

            if (enteredPin === "Gsoc2022") {
                isAdminLoggedIn = true;

                showToast("Success.");

                finishAccess(true);
            } else {
                showToast("Incorrect PIN.");

                pinInput.value = "";
                pinInput.focus();
            }
        }

        function handleCancel() {
            finishAccess(false);
        }

        form.addEventListener("submit", handleSubmit);
        cancelButton.addEventListener("click", handleCancel);
        dialog.addEventListener("cancel", handleCancel);

        pinInput.value = "";

        dialog.showModal();

        pinInput.focus();
    });
}

function connectNavigation() {
    document.querySelectorAll("[data-view]").forEach((button) => {
        button.addEventListener("click", async () => {
            const viewName = button.dataset.view;
            if (viewName === "manage" || viewName === "backup") {
                const allowed = await requireAdminAccess();
                if (!allowed) {
                    return;
                }
            }
            navigateTo(viewName);
        });
    });
    document.querySelectorAll("[data-go]").forEach((button) => {
        button.addEventListener("click", async () => {
            const viewName = button.dataset.go;

            if (viewName === "manage" || viewName === "backup") {
                const allowed = await requireAdminAccess();

                if (!allowed) {
                    return;
                }
            }

            navigateTo(viewName);
        });
    });
}

// Keep search results in view after the mobile keyboard closes.
function setupCameraSearchDismissal() {
    const search = getElement("cameraSearchEntry") || getElement("cameraSearch");
    const viewport = window.visualViewport || window;
    const height = () => window.visualViewport?.height || window.innerHeight;
    const isEditing = (element) =>
        element?.closest(
            "input, textarea, select, [contenteditable]:not([contenteditable='false'])"
        );
    let baseline = height();
    let session = false;
    let keyboardOpen = false;
    let timer;

    function cancel() {
        clearTimeout(timer);
        session = false;
        keyboardOpen = false;
    }

    function finish() {
        if (!session) return;
        clearTimeout(timer);
        // Wait for viewport resize and native focus/click handling to settle.
        timer = setTimeout(() => {
            if (!session) return;
            if (keyboardOpen && baseline - height() > 80) return;
            const active = document.activeElement;
            if (
                !getElement("clean").classList.contains("active") ||
                document.querySelector("dialog[open]") ||
                (active !== search && isEditing(active))
            ) {
                cancel();
                return;
            }
            cancel();
            search.blur();
            requestAnimationFrame(() => {
                if (
                    getElement("clean").classList.contains("active") &&
                    !document.querySelector("dialog[open]") &&
                    !isEditing(document.activeElement)
                ) {
                    getElement("cameraCarousel").scrollIntoView({
                        behavior: "auto",
                        block: "start",
                        inline: "nearest"
                    });
                }
            });
        }, 300);
    }

    search.addEventListener("focus", () => {
        cancel();
        baseline = Math.max(baseline, height());
        session = true;
    });
    search.addEventListener("keydown", (event) => {
        if (event.key === "Enter" && !event.isComposing) {
            event.preventDefault();
            search.blur();
            finish();
        }
    });
    search.addEventListener("blur", finish);
    document.addEventListener("focusin", (event) => {
        if (event.target !== search && isEditing(event.target)) cancel();
    });
    document.addEventListener("click", (event) => {
        if (!session || search.contains(event.target) || event.target.closest(".smart-camera-search")) return;
        if (isEditing(event.target) || event.target.closest("label, [data-view], [data-go]")) {
            cancel();
            return;
        }
        search.blur();
        finish();
    });
    viewport.addEventListener("resize", () => {
        if (!session) {
            baseline = height();
            return;
        }
        const difference = baseline - height();
        if (difference > 120) keyboardOpen = true;
        if (keyboardOpen && difference <= 80) {
            keyboardOpen = false;
            finish();
        }
    });
    window.addEventListener("orientationchange", () => {
        cancel();
        baseline = height();
    });
}

function connectChecklistButtons() {
    getElement("quickEditApply").onclick = applyQuickEdit;
    getElement("quickEditCancel").onclick = () => {
        if (!quickBusy) cancelQuickEdit();
    };
    getElement("cleanDate").readOnly = true;

    getElement("cancelEdit").addEventListener("click", async () => {
        if (
            reportSaveInProgress ||
            !(await appConfirm(
                "Discard unsaved edits? Original history will remain unchanged.",
                "Cancel edit?"
            ))
        )
            return;
        exitEditMode();
        renderStationPicker();
        renderCameraChecklist();
        showToast("Edit cancelled.");
    });

    getElement("cameraSearch").addEventListener("input", () => {
        selectSearchLocations();
        renderCameraChecklist();
        refreshOpenReportPreview();
    });
    getElement("searchAllLocations").addEventListener("change", () => {
        selectSearchLocations();
        renderCameraChecklist();
        refreshOpenReportPreview();
    });
    setupSmartCameraSearch();
    setupCameraSearchDismissal();

    setupCameraCarousel();
    setupNoNumberCameras();
    getElement("selectAll").addEventListener("click", selectAllVisibleCameras);
    getElement("clearAll").addEventListener("click", clearCameraSelection);
    getElement("clearLocations").addEventListener("click", () => {
        const app = window.ppmcamera;

        if (app.editingSession) {
            showToast("Finish or cancel editing first.");
            return;
        }

        if (!app.selectedStationIds.size && !app.selectedCameraIds.size && !app.unnumbered.length) {
            return;
        }

        if (
            (app.selectedCameraIds.size || app.unnumbered.length) &&
            !window.confirm("Clear all selected locations and cameras?")
        ) {
            return;
        }

        rememberChecklistSelection();

        resetCameraSearch();

        app.selectedStationIds.clear();
        app.selectedCameraIds.clear();
        app.unnumbered = [];

        renderStationPicker();
        renderCameraChecklist();
        refreshOpenReportPreview();
    });
    getElement("undoSelection").addEventListener("click", undoChecklistSelection);
    getElement("generate").addEventListener("click", generateCleaningReport);
}

function connectReportButtons() {
    getElement("copyReport").addEventListener("click", copyCleaningReport);
    getElement("sendReport").addEventListener("click", shareCleaningReport);
    getElement("closeReport").addEventListener("click", closeCleaningReport);
    getElement("saveReport").addEventListener("click", () => saveCleaningReport("numbered"));
    getElement("saveNoNumberReport").addEventListener("click", () => saveCleaningReport("unnumbered"));
}

function connectManagementButtons() {
    getElement("addStation").addEventListener("click", addStation);
    getElement("manageSearch").addEventListener("input", applyManageSearch);
    getElement("historySearch").addEventListener("input", renderHistory);
    getElement("historyFrom").addEventListener("change", renderHistory);
    getElement("historyTo").addEventListener("change", renderHistory);
    getElement("clearHistoryFilters").addEventListener("click", clearHistoryFilters);
}

function connectBackupButtons() {
    getElement("exportBackup").addEventListener("click", downloadBackup);
    getElement("importBackup").addEventListener("click", restoreBackup);
    getElement("exportHistoryBackup").addEventListener("click", downloadCleaningHistoryBackup);
    getElement("importHistoryBackup").addEventListener("click", restoreCleaningHistoryBackup);
    getElement("resetHistoryData").addEventListener("click", resetCleaningHistoryOnly);
    getElement("resetData").addEventListener("click", resetApplicationData);
    const storageStatus = getElement("storageStatus");
    const protect = getElement("protectStorage");
    async function paintStorageStatus() {
        try {
            if (!navigator.storage?.persisted || !navigator.storage?.persist) {
                storageStatus.textContent = "Storage protection is unavailable in this browser.";
                protect.disabled = true;
                return;
            }
            const granted = await navigator.storage.persisted();
            storageStatus.textContent = granted
                ? "Persistent storage granted. Keep external backups too."
                : "Persistent storage not granted. Keep external backups.";
            protect.disabled = granted;
        } catch {
            storageStatus.textContent = "Could not check storage protection.";
        }
    }
    protect.addEventListener("click", async () => {
        protect.disabled = true;
        try {
            await navigator.storage.persist();
        } catch (error) {
            console.warn("Storage protection:", error);
        } finally {
            protect.disabled = false;
            await paintStorageStatus();
        }
    });
    paintStorageStatus();
}

function setupBackButton() {
    let isLeavingApp = false;
    history.replaceState({ page: "PPM Camera Management" }, "", location.href);
    history.pushState({ page: "PPM Camera Management" }, "", location.href);
    window.addEventListener("popstate", async () => {
        if (isLeavingApp) return;

        const shouldExit = await appConfirm("Do you want to exit the app?", "Exit app?");

        if (shouldExit) {
            isLeavingApp = true;
            history.back();
        } else {
            history.pushState({ page: "PPM Camera Management" }, "", location.href);
        }
    });
}

function updateChecklistClock() {
    const app = window.ppmcamera;
    const date = getElement("cleanDate");
    if (
        date &&
        date.value &&
        date.value !== getTodayDate() &&
        !app.editingSession &&
        !app.selectedCameraIds.size &&
        !app.unnumbered.length
    ) {
        date.value = getTodayDate();
        renderCameraChecklist();
    }
    const label = getElement("cleanDayLabel");
    if (label && date?.value)
        label.textContent = new Date(date.value + "T12:00:00").toLocaleDateString(undefined, {
            weekday: "short",
            day: "numeric",
            month: "short",
            year: "numeric"
        });
    const clock = getElement("cleanTime");
    if (!clock) return;

    const now = new Date();
    clock.textContent = new Intl.DateTimeFormat(undefined, {
        hour: "2-digit",
        minute: "2-digit",
        hour12: false
    }).format(now);
}

async function startApplication() {
    try {
        await openDatabase();
        const inventoryStatus = await seedDemoData();
        await runHistoryMigration();

        getElement("cleanDate").value = getTodayDate();
        updateChecklistClock();
        window.setInterval(updateChecklistClock, 30000);

        connectNavigation();
        setupSwipeNavigation();
        setupBackButton();

        connectChecklistButtons();
        connectReportButtons();
        connectQuickMerge();
        connectManagementButtons();
        connectBackupButtons();
        setupAnalytics();
        setupHistoryCalendars();
        setupScrollControls();

        await window.ppmcamera.refreshData();
        renderCameraChecklist();

        if (inventoryStatus === "missing-inventory") {
            await showAppDialog({
                title: "Local inventory missing",
                message:
                    "Your saved inventory is unexpectedly empty or incomplete. Restore a known-good full backup through Manage & Backup. Do not reset or import an empty backup.",
                buttons: [{ label: "OK", value: true, className: "primary" }]
            });
        } else if (inventoryStatus === "new-local-inventory") {
            showToast(
                "New local inventory loaded. If you used PPM before, restore your saved full backup."
            );
        }

        if (inventoryStatus !== "missing-inventory") setupCleaningMode();

        if ("serviceWorker" in navigator && location.protocol !== "file:") {
            setupAppUpdates().catch(console.error);
        }
    } catch (error) {
        console.error("PPM Camera Management startup error:", error);
        document.querySelector("main").innerHTML = `
            <section class="panel">
                <h2>PPM Camera Management could not start</h2>
                <p class="muted">
                    Open this project through an HTTPS address or a local web server.
                    IndexedDB and offline service workers may not work when opening
                    the HTML file directly.
                </p>
            </section>
        `;
    }
}

startApplication();
