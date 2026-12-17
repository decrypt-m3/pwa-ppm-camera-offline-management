/* Analytics derived from saved reports; no database changes. */
const analyticsKey = (s) =>
    String(s || "")
        .trim()
        .toLowerCase();
function analyticsDate(d) {
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
function analyticsEntries(sessions) {
    const entries = [];
    for (const s of sessions) {
        for (const g of getSessionGroups(s))
            for (const name of new Set(g.cameraNames || []))
                entries.push({
                    date: s.date,
                    station: g.stationName || "Unknown",
                    name: String(name),
                    count: 1
                });
        for (const r of getSessionUnnumbered(s))
            if (Number(r.count) > 0)
                entries.push({
                    date: s.date,
                    station: r.location || "Unknown",
                    name: null,
                    count: Number(r.count)
                });
    }
    return entries;
}
function setupAnalytics() {
    const period = getElement("analyticsPeriod");
    function dates() {
        const end = new Date(),
            start = new Date(end);
        switch (period.value) {
            case "week":
                start.setDate(start.getDate() - ((start.getDay() + 6) % 7));
                break;
            case "month":
                start.setDate(1);
                break;
            case "year":
                start.setMonth(0, 1);
                break;
            case "custom":
                return;
        }
        getElement("analyticsFrom").value = analyticsDate(start);
        getElement("analyticsTo").value = analyticsDate(end);
    }
    dates();
    period.onchange = () => {
        dates();
        renderAnalytics();
    };
    for (const id of ["analyticsFrom", "analyticsTo"])
        getElement(id).onchange = () => {
            period.value = "custom";
            renderAnalytics();
        };
    getElement("analyticsStation").onchange = renderAnalytics;
    getElement("analyticsExport").onclick = () => {
        const d = analyticsData();
        const csv = (v) =>
            '"' +
            String(v)
                .replace(/^[=+\-@\t\r]/, "'$&")
                .replace(/"/g, '""') +
            '"';
        const rows = [
            ["From", "To", "Station", "Cleaning occurrences", "Unique numbered cameras"],
            ...d.rows.map((r) => [d.from, d.to, r.label, r.total, r.unique.size])
        ];
        const url = URL.createObjectURL(
            new Blob(["\ufeff" + rows.map((r) => r.map(csv).join(",")).join("\r\n")], {
                type: "text/csv;charset=utf-8"
            })
        );
        const a = document.createElement("a");
        a.href = url;
        a.download = "PPM-Analytics.csv";
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
    };
    getElement("analyticsCopy").onclick = async () => {
        const d = analyticsData();
        await copyText(
            [
                "PPM CLEANING ANALYTICS",
                `${d.from} to ${d.to}`,
                ...d.rows.map((r) => `*${r.label}*: ${r.total}`),
                `Total cleaning occurrences: ${d.total}`
            ].join("\n")
        );
        showToast("Analytics copied.");
    };
}
function analyticsData() {
    const app = window.ppmcamera,
        all = analyticsEntries(app.sessions),
        select = getElement("analyticsStation"),
        old = select.value;
    const names = new Map();
    for (const s of app.stations) names.set(analyticsKey(s.name), s.name);
    for (const e of all)
        if (!names.has(analyticsKey(e.station))) names.set(analyticsKey(e.station), e.station);
    select.innerHTML =
        '<option value="">All stations / locations</option>' +
        [...names]
            .sort((a, b) => a[1].localeCompare(b[1]))
            .map(([k, v]) => `<option value="${escapeHtml(k)}">${escapeHtml(v)}</option>`)
            .join("");
    select.value = names.has(old) ? old : "";
    let from = getElement("analyticsFrom").value || getTodayDate(),
        to = getElement("analyticsTo").value || getTodayDate();
    if (from > to) [from, to] = [to, from];
    const entries = all.filter(
        (e) =>
            e.date >= from &&
            e.date <= to &&
            (!select.value || analyticsKey(e.station) === select.value)
    );
    const map = new Map(
        [...names]
            .filter(([k]) => !select.value || k === select.value)
            .map(([k, label]) => [k, { key: k, label, total: 0, unique: new Set(), unnumbered: 0 }])
    );
    for (const e of entries) {
        const r = map.get(analyticsKey(e.station));
        r.total += e.count;
        if (e.name !== null) r.unique.add(analyticsKey(e.name));
        else r.unnumbered += e.count;
    }
    const rows = [...map.values()].sort(
        (a, b) => b.total - a.total || a.label.localeCompare(b.label)
    );
    return { from, to, entries, rows, total: rows.reduce((n, r) => n + r.total, 0) };
}
function renderAnalytics() {
    const d = analyticsData(),
        app = window.ppmcamera,
        max = Math.max(1, ...d.rows.map((r) => r.total));
    const stats = [
        ["Cleaning occurrences", d.total],
        ["Unique numbered cameras", d.rows.reduce((n, r) => n + r.unique.size, 0)],
        ["Stations / locations serviced", d.rows.filter((r) => r.total).length],
        ["Unnumbered occurrences", d.rows.reduce((n, r) => n + r.unnumbered, 0)]
    ];
    getElement("analyticsStats").innerHTML = stats
        .map(
            ([label, n]) =>
                `<div class="panel"><small>${label}</small><h2>${n.toLocaleString()}</h2></div>`
        )
        .join("");
    const bar = (label, n, m) =>
        `<div class="analytics-bar"><div><b>${escapeHtml(label)}</b><span>${n.toLocaleString()}</span></div><progress value="${n}" max="${m}"></progress></div>`;
    getElement("analyticsRows").innerHTML =
        d.rows.map((r) => bar(r.label, r.total, max)).join("") || "No stations.";
    const days = (Date.parse(d.to) - Date.parse(d.from)) / 86400000 + 1,
        trend = new Map();
    for (const e of d.entries) {
        const k = days > 62 ? e.date.slice(0, 7) : e.date;
        trend.set(k, (trend.get(k) || 0) + e.count);
    }
    const peak = Math.max(1, ...trend.values());
    getElement("analyticsTrend").innerHTML =
        [...trend]
            .sort()
            .map(([k, n]) => bar(k, n, peak))
            .join("") || "No saved cleaning activity in this period.";
    getElement("analyticsCoverage").innerHTML =
        d.rows
            .map((r) => {
                const ids = new Set(
                    app.stations.filter((s) => analyticsKey(s.name) === r.key).map((s) => s.id)
                );
                const inventory = new Set(
                    app.cameras.filter((c) => ids.has(c.stationId)).map((c) => analyticsKey(c.name))
                );
                if (!inventory.size) return "";
                const cleaned = [...inventory].filter((n) => r.unique.has(n)).length;
                return `<details class="analytics-bar"><summary>${escapeHtml(r.label)} — ${cleaned}/${inventory.size} (${Math.round((cleaned / inventory.size) * 100)}%)</summary><p>${inventory.size - cleaned} not recorded as cleaned in this period.</p><div class="analytics-missing">${
                    [...inventory]
                        .filter((n) => !r.unique.has(n))
                        .map(escapeHtml)
                        .join(", ") || "All covered."
                }</div></details>`;
            })
            .join("") || "No numbered inventory for this selection.";
}
