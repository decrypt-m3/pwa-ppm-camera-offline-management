/* Saved-history calendar: read-only data, existing date filters remain authoritative. */
function calendarDate(year, month, day) {
    return `${year}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

function openHistoryCalendar(input) {
    const today = getTodayDate();
    const selected = input.value || today;
    let [year, month] = selected.split("-").map(Number);
    month -= 1;
    const dialog = document.createElement("dialog");
    dialog.className = "ppm-calendar";
    dialog.setAttribute("aria-label", "Saved cleaning calendar");
    const totals = new Map();
    for (const session of window.ppmcamera.sessions) {
        totals.set(session.date, (totals.get(session.date) || 0) + countSessionCameras(session));
    }
    function render() {
        const first = new Date(year, month, 1);
        const offset = (first.getDay() + 6) % 7;
        const days = new Date(year, month + 1, 0).getDate();
        dialog.innerHTML = `<div class="ppm-cal-header"><button type="button" data-month="-1" aria-label="Previous month">‹</button><strong>${first.toLocaleDateString(undefined, { month: "long", year: "numeric" })}</strong><button type="button" data-month="1" aria-label="Next month">›</button></div>
            <div class="ppm-cal-grid">${["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => `<small>${d}</small>`).join("")}${"<span></span>".repeat(offset)}${Array.from(
                { length: days },
                (_, i) => {
                    const date = calendarDate(year, month, i + 1);
                    const saved = totals.has(date);
                    const total = totals.get(date) || 0;
                    const disabled =
                        (input.min && date < input.min) || (input.max && date > input.max);
                    return `<button type="button" data-date="${date}" class="${date === today ? "is-today " : ""}${date === selected ? "is-selected" : ""}" aria-label="${date}, ${saved ? total + " saved cameras" : "no saved records"}" ${disabled ? "disabled" : ""}><span>${i + 1}</span><small class="${saved ? "has-record" : ""}">${saved ? total : "&nbsp;"}</small></button>`;
                }
            ).join(
                ""
            )}</div><p class="ppm-cal-legend">● Saved activity · number = cameras cleaned</p><div class="ppm-cal-footer"><button type="button" data-today>Today</button><button type="button" data-close>Close</button></div>`;
        dialog.querySelectorAll("[data-month]").forEach(
            (button) =>
                (button.onclick = () => {
                    const next = new Date(year, month + Number(button.dataset.month), 1);
                    year = next.getFullYear();
                    month = next.getMonth();
                    render();
                })
        );
        dialog.querySelectorAll("[data-date]").forEach(
            (button) =>
                (button.onclick = () => {
                    input.value = button.dataset.date;
                    input.dispatchEvent(new Event("change", { bubbles: true }));
                    dialog.close();
                })
        );
        dialog.querySelector("[data-today]").onclick = () => {
            [year, month] = today.split("-").map(Number);
            month -= 1;
            render();
        };
        dialog.querySelector("[data-close]").onclick = () => dialog.close();
    }
    dialog.addEventListener("close", () => dialog.remove(), { once: true });
    dialog.addEventListener("click", (event) => {
        if (event.target === dialog) dialog.close();
    });
    render();
    document.body.append(dialog);
    dialog.showModal();
}

function setupHistoryCalendars() {
    for (const id of [
        "historyFrom",
        "historyTo",
        "analyticsFrom",
        "analyticsTo",
        "quickMergeDate"
    ]) {
        const input = getElement(id);
        if (!input) continue;
        const button = document.createElement("button");
        button.type = "button";
        button.className = "ppm-calendar-trigger";
        button.textContent = "▦";
        button.setAttribute("aria-label", `Open ${id} saved cleaning calendar`);
        button.onclick = () => openHistoryCalendar(input);
        const wrapper = document.createElement("span");
        wrapper.className = "ppm-calendar-field";
        input.before(wrapper);
        wrapper.append(input, button);
    }
}
