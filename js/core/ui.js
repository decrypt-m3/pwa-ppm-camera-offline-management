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
