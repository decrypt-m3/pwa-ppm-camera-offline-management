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
            if (
                viewName === "manage" ||
                viewName === "backup"
            ) {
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

            if (
                viewName === "manage" ||
                viewName === "backup"
            ) {
                const allowed = await requireAdminAccess();

                if (!allowed) {
                    return;
                }
            }

            navigateTo(viewName);
        });
    });
}

function connectChecklistButtons() {
    getElement("cleanDate").readOnly = true;

    getElement("cancelEdit").addEventListener("click", () => {
        exitEditMode();
        renderStationPicker();
        renderCameraChecklist();
        showToast("Edit cancelled.");
    });

    getElement("cameraSearch").addEventListener("input", () => {
        renderCameraChecklist();
        refreshOpenReportPreview();
    });
    getElement("cleanerName").addEventListener("input", refreshOpenReportPreview);
    setupCameraCarousel();
    setupNoNumberCameras();
    getElement("selectAll").addEventListener("click", selectAllVisibleCameras);
    getElement("clearAll").addEventListener("click", clearCameraSelection);
    getElement("undoSelection").addEventListener("click", undoChecklistSelection);
    getElement("generate").addEventListener("click", () => generateCleaningReport());
}

function connectReportButtons() {
    getElement("copyReport").addEventListener("click", copyCleaningReport);
    getElement("sendReport").addEventListener("click", shareCleaningReport);
    getElement("closeReport").addEventListener("click", closeCleaningReport);
    getElement("saveReport").addEventListener("click", saveCleaningReport);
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

}

function setupBackButton() {

    let isLeavingApp = false;
    history.replaceState(
        { page: "PPM Camera Management" },
        "",
        location.href
    );
    history.pushState(
        { page: "PPM Camera Management" },
        "",
        location.href
    );
    window.addEventListener("popstate", async () => {
        if (isLeavingApp) return;

        const shouldExit = await appConfirm(
            "Do you want to exit the app?",
            "Exit app?"
        );

        if (shouldExit) {

            isLeavingApp = true;
            history.back();

        } else {
            history.pushState(
                { page: "PPM Camera Management" },
                "",
                location.href
            );
        }
    });
}

function updateChecklistClock() {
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
        await seedDemoData();

        getElement("cleanDate").value = getTodayDate();
        updateChecklistClock();
        window.setInterval(updateChecklistClock, 30000);

        connectNavigation();
        setupSwipeNavigation();
        setupBackButton();

        connectChecklistButtons();
        connectReportButtons();
        connectManagementButtons();
        connectBackupButtons();
        setupAnalytics();
        setupScrollControls();

        await window.ppmcamera.refreshData();
        renderCameraChecklist();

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
