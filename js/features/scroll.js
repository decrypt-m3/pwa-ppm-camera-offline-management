/* Scroll navigation controls. */

const SCROLL_TOP_VIEWS = ["dashboard", "clean", "history", "manage", "backup"];
const SCROLL_TOP_AFTER = 300;

function scrollToTop() {
    window.scrollTo({ top: 0, behavior: "smooth" });
}

function updateScrollTopButton() {
    const button = getElement("scrollTopButton");
    if (!button) return;

    const activeView = document.querySelector(".view.active");
    const isAllowedView = Boolean(activeView) && SCROLL_TOP_VIEWS.includes(activeView.id);
    const hasScrolledDown = window.scrollY > SCROLL_TOP_AFTER;
    button.classList.toggle("hidden", !(isAllowedView && hasScrolledDown));
}

function setupScrollControls() {
    const header = getElement("appHeader");

    header.addEventListener("click", scrollToTop);
    header.addEventListener("keydown", (event) => {
        if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            scrollToTop();
        }
    });

    getElement("scrollTopButton").addEventListener("click", scrollToTop);
    window.addEventListener("scroll", updateScrollTopButton, { passive: true });

    updateScrollTopButton();
}
