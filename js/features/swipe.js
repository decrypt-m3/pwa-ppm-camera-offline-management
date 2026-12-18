function setupSwipeNavigation() {
    const main = document.querySelector("main");
    let start = null;
    const blocked =
        "button,input,textarea,select,label,a,dialog,[contenteditable],.edit-station-scroll,svg,canvas";
    main.addEventListener(
        "touchstart",
        (e) => {
            start = null;
            if (
                !matchMedia("(max-width: 800px)").matches ||
                e.touches.length !== 1 ||
                document.querySelector("dialog[open]") ||
                e.target.closest(blocked)
            )
                return;
            const t = e.touches[0];
            if (t.clientX < 20 || t.clientX > innerWidth - 20) return;
            for (let el = e.target; el && el !== main; el = el.parentElement) {
                if (
                    el.scrollWidth > el.clientWidth + 4 &&
                    /auto|scroll/.test(getComputedStyle(el).overflowX)
                )
                    return;
            }
            start = { x: t.clientX, y: t.clientY, time: Date.now(), axis: null };
        },
        { passive: true }
    );
    main.addEventListener(
        "touchmove",
        (e) => {
            if (!start) return;
            if (e.touches.length !== 1) {
                start = null;
                return;
            }
            const t = e.touches[0],
                dx = t.clientX - start.x,
                dy = t.clientY - start.y;
            if (!start.axis && Math.max(Math.abs(dx), Math.abs(dy)) > 12) {
                if (Math.abs(dx) > 1.4 * Math.abs(dy)) start.axis = "x";
                else {
                    start = null;
                    return;
                }
            }
            if (start.axis === "x" && e.cancelable) e.preventDefault();
        },
        { passive: false }
    );
    main.addEventListener("touchcancel", () => (start = null), { passive: true });
    main.addEventListener(
        "touchend",
        (e) => {
            if (!start) return;
            const s = start;
            start = null;
            const t = e.changedTouches[0];
            if (!t) return;
            const dx = t.clientX - s.x,
                dy = t.clientY - s.y;
            if (
                Date.now() - s.time > 1200 ||
                Math.abs(dx) < 55 ||
                Math.abs(dx) < 1.4 * Math.abs(dy)
            )
                return;
            const current = document.querySelector(".view.active")?.id;
            const buttons = [...document.querySelectorAll(".mobile-nav [data-view]")];
            const i = buttons.findIndex((b) => b.dataset.view === current);
            if (i >= 0) buttons[i + (dx < 0 ? 1 : -1)]?.click();
        },
        { passive: true }
    );
}
