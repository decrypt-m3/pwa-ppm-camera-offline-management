// Tracks whether the administrator has signed in.
let isAdminLoggedIn = false;

function requireAdminAccess() {

    // Already signed in?
    if (isAdminLoggedIn) {
        return Promise.resolve(true);
    }

    const dialog = getElement("adminLoginDialog");
    const form = getElement("adminLoginForm");
    const pinInput = getElement("adminPin");
    const cancelButton = getElement("cancelAdminLogin");

    // Return a Promise so navigation waits for login.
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

/*
 * APPLICATION ENTRY POINT
 * This file connects buttons to the functions in each feature module.
 */

function connectNavigation() {

    // Connect navigation buttons that use data-view.
    document.querySelectorAll("[data-view]").forEach((button) => {

        button.addEventListener("click", async () => {

            const viewName = button.dataset.view;

            // Require administrator access for protected pages.
            if (
                viewName === "manage" ||
                viewName === "backup"
            ) {
                const allowed = await requireAdminAccess();

                // Stop here if the login was cancelled or denied.
                if (!allowed) {
                    return;
                }
            }

            // Navigate only after access is granted.
            navigateTo(viewName);
        });
    });

    // Connect navigation buttons that use data-go.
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
    // A report goes out of date if the date changes, so hide it until regenerated.
    // Cleaning date is intentionally read-only; it is set automatically.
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
    getElement("selectAll").addEventListener("click", selectAllVisibleCameras);
    getElement("clearAll").addEventListener("click", clearCameraSelection);
    getElement("generate").addEventListener("click", generateCleaningReport);
}

function connectReportButtons() {
    getElement("copyReport").addEventListener("click", copyCleaningReport);
    getElement("sendReport").addEventListener("click", shareCleaningReport);
    getElement("closeReport").addEventListener("click", closeCleaningReport);
    getElement("saveReport").addEventListener("click", saveCleaningReport);
}

function connectManagementButtons() {
    getElement("addStation").addEventListener("click", addStation);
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

    // Set the current application history.
    history.replaceState(
        { page: "PPM Camera Management" },
        "",
        location.href
    );

    // Add a history entry to detect Back.
    history.pushState(
        { page: "PPM Camera Management" },
        "",
        location.href
    );

    // Listen for the mobile or browser Back action.
    window.addEventListener("popstate", async () => {

        // Don't ask again while leaving.
        if (isLeavingApp) return;

        const shouldExit = await appConfirm(
            "Do you want to exit the app?",
            "Exit app?"
        );

        if (shouldExit) {

            isLeavingApp = true;

            // Continue Back navigation.
            history.back();

        } else {

            // Restore the Back-button protection.
            history.pushState(
                { page: "PPM Camera Management" },
                "",
                location.href
            );
        }
    });
}

async function startApplication() {
    try {
        await openDatabase();
        await seedDemoData();

        getElement("cleanDate").value = getTodayDate();

        connectNavigation();
        setupBackButton();

        connectChecklistButtons();
        connectReportButtons();
        connectManagementButtons();
        connectBackupButtons();
        setupScrollControls();

        await window.ppmcamera.refreshData();
        renderCameraChecklist();

        if ("serviceWorker" in navigator && location.protocol !== "file:") {
            navigator.serviceWorker.register("./service-worker.js").catch(console.error);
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
