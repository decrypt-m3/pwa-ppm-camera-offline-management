/* Dashboard rendering and activity navigation. */

function setupRecentCarousel() {
    const track = getElement("recent");
    const previous = getElement("recentPrev");
    const next = getElement("recentNext");
    if (!track || track.dataset.carouselReady === "true") return;

    const update = () => {
        const maxScroll = track.scrollWidth - track.clientWidth;
        const hasOverflow = maxScroll > 4;
        const step = Math.max(track.clientWidth * 0.88, 220);
        const current = Math.min(
            Math.max(1, Math.round(track.scrollLeft / step) + 1),
            Math.max(1, Math.ceil(track.scrollWidth / step))
        );
        const total = Math.max(1, Math.ceil(track.scrollWidth / step));

        getElement("recentPager").textContent = hasOverflow
            ? `Activity ${current} of ${total}`
            : "Recent cleaning activity";
        previous.disabled = !hasOverflow || track.scrollLeft <= 4;
        next.disabled = !hasOverflow || track.scrollLeft >= maxScroll - 4;
        getElement("recentCarousel").classList.toggle("has-overflow", hasOverflow);
    };

    previous.addEventListener("click", () => {
        track.scrollBy({ left: -Math.max(track.clientWidth * 0.88, 220), behavior: "smooth" });
    });
    next.addEventListener("click", () => {
        track.scrollBy({ left: Math.max(track.clientWidth * 0.88, 220), behavior: "smooth" });
    });
    track.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    track.dataset.carouselReady = "true";
    update();
}

function renderDashboard() {
    const app = window.ppmcamera;

    getElement("statStations").textContent = app.stations.length;
    getElement("statCameras").textContent = app.cameras.length;

    const cleanedToday = app.sessions
        .filter((session) => session.date === getTodayDate())
        .reduce((total, session) => total + countSessionCameras(session), 0);

    getElement("statToday").textContent = cleanedToday;
    getElement("statReports").textContent = app.sessions.length;

    getElement("stationTiles").innerHTML = app.stations.map((station) => {
        const cameraCount = app.cameras.filter(
            (camera) => camera.stationId === station.id
        ).length;

        return `
            <button class="station-tile" data-station="${station.id}">
                <b>${escapeHtml(station.name)}</b>
                <small>${cameraCount} cameras · Start checklist →</small>
            </button>
        `;
    }).join("") || '<div class="empty">No stations yet. Add one under Manage.</div>';

    document.querySelectorAll("[data-station]").forEach((button) => {
        button.onclick = () => {
            exitEditMode();
            app.selectedStationIds.add(button.dataset.station);
            navigateTo("clean");
        };
    });

    const recentSessions = [...app.sessions].sort((a, b) =>
        String(b.date).localeCompare(String(a.date)) ||
        String(b.createdAt || "").localeCompare(String(a.createdAt || ""))
    );

    getElement("recent").innerHTML = recentSessions.map((session) => `
        <article class="recent-item">
            <div class="recent-item-main">
                <div class="recent-item-heading">
                    <b>${escapeHtml(session.date)}</b>
                    <span>${escapeHtml(session.stationName)}</span>
                </div>
                <small>${[...session.cameraNames, ...getSessionUnnumbered(session).map((row) => `${row.location} ×${row.count}`)].map(escapeHtml).join(", ")}</small>
            </div>
            <span class="tag recent-total">${countSessionCameras(session)} cleaned</span>
        </article>
    `).join("") || '<div class="empty">No cleaning reports saved yet.</div>';

    setupRecentCarousel();
    getElement("recent").scrollLeft = 0;
}
