/*
 * SCROLL CONTROLS
 * 1. Tapping the header scrolls the page back to the top.
 * 2. A floating "↑" button appears on every application page once the
 *    user has scrolled down a little.
 */

// Keep this list in sync with the application views in index.html.
const SCROLL_TOP_VIEWS = ["dashboard", "clean", "history", "manage", "backup"];

// How far (in pixels) the user must scroll before the button appears.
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

    // "hidden" is the existing helper class (display: none).
    button.classList.toggle("hidden", !(isAllowedView && hasScrolledDown));
}

function setupScrollControls() {
    const header = getElement("appHeader");

    header.addEventListener("click", scrollToTop);

    // Keyboard support, because the header acts like a button.
    header.addEventListener("keydown", (event) => {
        if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            scrollToTop();
        }
    });

    getElement("scrollTopButton").addEventListener("click", scrollToTop);

    // passive: true tells the browser we never block scrolling (smoother on phones).
    window.addEventListener("scroll", updateScrollTopButton, { passive: true });

    updateScrollTopButton();
}
