/* Shared interface utilities. */

function getElement(id) {
    return document.getElementById(id);
}

function showToast(message) {
    const toast = getElement("toast");
    toast.textContent = message;
    toast.classList.add("show");
    window.setTimeout(() => toast.classList.remove("show"), 2300);
}

function escapeHtml(value) {
    return String(value).replace(
        /[&<>"']/g,
        (character) =>
            ({
                "&": "&amp;",
                "<": "&lt;",
                ">": "&gt;",
                '"': "&quot;",
                "'": "&#39;"
            })[character]
    );
}

function getTodayDate() {
    const date = new Date();
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const day = String(date.getDate()).padStart(2, "0");
    return `${year}-${month}-${day}`;
}

function navigateTo(viewName) {
    if (viewName !== "clean") setCleaningMode(false);
    document.querySelectorAll(".view").forEach((view) => {
        view.classList.toggle("active", view.id === viewName);
    });

    document.querySelectorAll("[data-view]").forEach((button) => {
        button.classList.toggle("active", button.dataset.view === viewName);
    });

    if (viewName === "clean") {
        renderStationPicker();
        renderCameraChecklist();
    }
    if (viewName === "history") renderHistory();
    if (viewName === "dashboard") renderDashboard();
    if (viewName === "analytics") renderAnalytics();

    window.scrollTo({ top: 0, left: 0, behavior: "instant" });
    updateScrollTopButton();
}

function setCleaningMode(active) {
    document.body.classList.toggle("cleaning-mode", active);
    const toggle = getElement("cleaningModeToggle");
    if (toggle) {
        toggle.textContent = active ? "Exit Cleaning Mode" : "Cleaning Mode";
        toggle.setAttribute("aria-pressed", String(active));
    }
    const fullscreen = getElement("cleaningFullscreen");
    if (fullscreen) fullscreen.hidden = !active || !document.fullscreenEnabled;
    if (!active && document.fullscreenElement && fullscreen?.dataset.owned === "true") {
        document.exitFullscreen().catch(() => {});
    }
    if (active) navigateTo("clean");
}

function setupCleaningMode(autoStart = true) {
    const toggle = getElement("cleaningModeToggle");
    if (!toggle) return;
    toggle.addEventListener("click", () => {
        setCleaningMode(!document.body.classList.contains("cleaning-mode"));
    });
    const fullscreen = getElement("cleaningFullscreen");
    if (fullscreen) {
        fullscreen.addEventListener("click", async () => {
            try {
                if (document.fullscreenElement) {
                    await document.exitFullscreen();
                } else {
                    await document.documentElement.requestFullscreen();
                    fullscreen.dataset.owned = "true";
                }
            } catch {
                showToast("Fullscreen unavailable.");
            }
        });
        document.addEventListener("fullscreenchange", () => {
            fullscreen.textContent = document.fullscreenElement ? "Exit fullscreen" : "Fullscreen";
            if (!document.fullscreenElement) delete fullscreen.dataset.owned;
        });
    }
    const mobile = navigator.userAgentData?.mobile ||
        /Android|iPhone|iPad|iPod/i.test(navigator.userAgent) ||
        (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    if (autoStart && mobile) setCleaningMode(true);
}
