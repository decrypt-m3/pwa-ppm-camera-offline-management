/* Dashboard metrics derived from local saved history. */
function renderDashboard() {
    const app = window.ppmcamera,
        today = getTodayDate();
    const now = new Date(),
        monday = new Date(now);
    monday.setDate(now.getDate() - ((now.getDay() + 6) % 7));
    const days = Array.from({ length: 5 }, (_, i) => {
        const d = new Date(monday);
        d.setDate(d.getDate() + i);
        return analyticsDate(d);
    });
    const entries = analyticsEntries(app.sessions);
    const sum = (rows) => rows.reduce((n, e) => n + e.count, 0);
    const week = days.map((date) => sum(entries.filter((e) => e.date === date && date <= today)));
    const month = entries.filter(
        (e) => e.date.slice(0, 7) === today.slice(0, 7) && e.date <= today && e.name !== null
    );
    const cleaned = new Set(
        month.map((e) => JSON.stringify([analyticsKey(e.station), analyticsKey(e.name)]))
    );
    const rows = app.stations.map((s) => {
        const inventory = new Set(
            app.cameras
                .filter((c) => c.stationId === s.id)
                .map((c) => analyticsKey(c.cameraNo || c.name))
        );
        return {
            s,
            total: inventory.size,
            done: [...inventory].filter((n) =>
                cleaned.has(JSON.stringify([analyticsKey(s.name), n]))
            ).length
        };
    });
    const total = rows.reduce((n, r) => n + r.total, 0),
        done = rows.reduce((n, r) => n + r.done, 0);
    getElement("statStations").textContent = app.stations.length + " locations";
    getElement("statCameras").textContent = app.cameras.length;
    getElement("statToday").textContent = sum(entries.filter((e) => e.date === today));
    getElement("statWeek").textContent = sum(
        entries.filter((e) => e.date >= analyticsDate(monday) && e.date <= today)
    );
    getElement("statCoverage").textContent = total ? Math.round((done / total) * 100) + "%" : "—";
    getElement("statReports").textContent = `${done} / ${total} unique cameras`;
    const peak = Math.max(1, ...week);
    getElement("dashTrend").innerHTML = week
        .map((n, i) => {
            const locations = new Map();
            for (const e of entries.filter((e) => e.date === days[i] && e.date <= today)) {
                const key = analyticsKey(e.station);
                const row = locations.get(key) || { label: e.station, count: 0 };
                row.count += e.count;
                locations.set(key, row);
            }
            const detail = [...locations.values()]
                .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label))
                .map((r) => `<li>${escapeHtml(r.label)}: <b>${r.count}</b></li>`)
                .join("");
            const dateLabel = new Date(days[i] + "T12:00:00").toLocaleDateString("en-GB", {
                day: "2-digit",
                month: "short"
            });
            return `<details class="weekly-day${days[i] === today ? " weekly-today" : ""}"><summary class="weekly-row"><span class="weekly-label"><b>${["Mon", "Tue", "Wed", "Thu", "Fri"][i]}</b><small>${dateLabel}</small></span><span class="weekly-track" aria-hidden="true"><span style="width:${(n / peak) * 100}%"></span></span><b class="weekly-count">${n}</b><span class="weekly-chevron" aria-hidden="true">⌄</span></summary><ul class="weekly-locations">${detail || "<li>No saved activity</li>"}</ul></details>`;
        })
        .join("");
    getElement("dashProgress").innerHTML =
        rows
            .map(
                (r) =>
                    `<div class="dash-progress-row"><div><b>${escapeHtml(r.s.name)}</b><span>${r.done}/${r.total} · ${r.total ? Math.round((r.done / r.total) * 100) : 0}%</span></div><progress max="${r.total || 1}" value="${r.done}"></progress></div>`
            )
            .join("") || "No locations.";
    getElement("stationTiles").innerHTML =
        rows
            .map(
                (r) =>
                    `<button class="station-tile" data-station="${escapeHtml(r.s.id)}"><b>${escapeHtml(r.s.name)}</b><small>${r.total} cameras</small><span class="tile-arrow" aria-hidden="true">›</span></button>`
            )
            .join("") || "No locations.";
    getElement("stationTiles")
        .querySelectorAll("[data-station]")
        .forEach(
            (b) =>
                (b.onclick = () => {
                    exitEditMode();
                    app.selectedStationIds.add(b.dataset.station);
                    navigateTo("clean");
                })
        );
    getElement("recent").innerHTML =
        [...app.sessions]
            .sort(
                (a, b) =>
                    String(b.date).localeCompare(String(a.date)) ||
                    String(b.createdAt || "").localeCompare(String(a.createdAt || ""))
            )
            .slice(0, 6)
            .map(
                (s) =>
                    `<article><div><b>${escapeHtml(
                        getSessionGroups(s)
                            .map((g) => g.stationName)
                            .join(", ") ||
                            s.stationName ||
                            "Cleaning"
                    )}</b><small>${escapeHtml(s.date)}</small></div><strong>+${countSessionCameras(s)}</strong></article>`
            )
            .join("") || "No saved cleaning reports yet.";
}
