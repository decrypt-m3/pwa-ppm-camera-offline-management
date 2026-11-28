/* HISTORY: display locally saved cleaning sessions and copy old reports. */
function renderHistory() {
    const app = window.ppmcamera;
    const searchText = (getElement("historySearch")?.value || "").toLowerCase();

    const matchingSessions = app.sessions.filter((session) => {
        const searchableText = `${session.stationName} ${session.cameraNames.join(" ")}`;
        return searchableText.toLowerCase().includes(searchText);
    });

    getElement("historyList").innerHTML = matchingSessions.map((session) => `
        <div class="history-item">
            <div>
                <b>${escapeHtml(session.stationName)} · ${escapeHtml(session.date)}</b>
                <small>${session.cameraNames.map(escapeHtml).join(", ")}</small>
            </div>
            <div>
                <span class="tag">${session.cameraNames.length} cameras</span>
                <button class="smallbtn" data-copy-session="${session.id}">Copy</button>
            </div>
        </div>
    `).join("") || '<div class="empty">No matching cleaning history.</div>';

    document.querySelectorAll("[data-copy-session]").forEach((button) => {
        button.onclick = async () => {
            const session = app.sessions.find(
                (item) => item.id === button.dataset.copySession
            );

            await copyText(formatCleaningReport(session));
            showToast("Saved report copied.");
        };
    });
}

async function copyText(text) {
    try {
        await navigator.clipboard.writeText(text);
    } catch (error) {
        const temporaryInput = document.createElement("textarea");
        temporaryInput.value = text;
        document.body.appendChild(temporaryInput);
        temporaryInput.select();
        document.execCommand("copy");
        temporaryInput.remove();
    }
}
