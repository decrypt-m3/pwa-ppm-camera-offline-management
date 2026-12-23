function getCameraPrefixes(cameras, stationIds = new Set()) {
    const prefixes = new Set();
    for (const camera of cameras) {
        if (stationIds.size && !stationIds.has(camera.stationId)) continue;
        const name = String(camera.cameraNo || camera.name || "").trim();
        const match = name.match(/^([a-z]+)[\s-]*\d/i);
        if (match) prefixes.add(match[1].toUpperCase());
    }
    return [...prefixes].sort((a, b) => a.localeCompare(b));
}

function normalizeCameraSearch(value) {
    const query = String(value || "").trim();
    return /^[a-z]+[\s-]*\d+$/i.test(query)
        ? query.replace(/[\s-]/g, "")
        : query;
}

function composeCameraSearch(prefix, value) {
    return prefix
        ? prefix + String(value || "").replace(/\D/g, "")
        : normalizeCameraSearch(value);
}

function setupSmartCameraSearch() {
    const search = getElement("cameraSearch");
    if (!search || search.dataset.smartSearch) return;
    search.dataset.smartSearch = "true";
    const wrapper = document.createElement("div");
    wrapper.className = "smart-camera-search";
    const chip = document.createElement("button");
    chip.type = "button";
    chip.className = "camera-prefix-chip";
    chip.hidden = true;
    const suggestions = document.createElement("div");
    suggestions.className = "camera-prefix-suggestions";
    suggestions.hidden = true;
    search.before(wrapper);
    wrapper.append(chip, search, suggestions);
    let prefix = "";

    function clearPrefix() {
        prefix = "";
        chip.hidden = true;
        search.inputMode = "text";
        search.value = "";
        search.placeholder = "Camera or description";
        search.dispatchEvent(new Event("input", { bubbles: true }));
        search.focus();
    }

    function choosePrefix(value) {
        prefix = value;
        chip.textContent = value + " ×";
        chip.setAttribute("aria-label", "Remove prefix " + value);
        chip.hidden = false;
        search.inputMode = "numeric";
        search.value = value;
        suggestions.hidden = true;
        search.focus();
        if (search.type === "search" || search.type === "text") {
            search.setSelectionRange(value.length, value.length);
        }
        search.dispatchEvent(new Event("input", { bubbles: true }));
    }

    chip.addEventListener("click", clearPrefix);
    search.addEventListener("keydown", (event) => {
        if (prefix && event.key === "Backspace" && search.value === prefix) {
            event.preventDefault();
            clearPrefix();
        }
    });
    search.addEventListener("beforeinput", (event) => {
        if (prefix && event.inputType === "deleteContentBackward" && search.value === prefix) {
            event.preventDefault();
            clearPrefix();
        }
    });
    search.addEventListener("input", () => {
        if (prefix && !search.value.toUpperCase().startsWith(prefix)) {
            prefix = "";
            chip.hidden = true;
            search.inputMode = "text";
        }
        suggestions.replaceChildren();
        const query = search.value.trim().toUpperCase();
        if (prefix || !/^[A-Z]+$/.test(query)) {
            suggestions.hidden = true;
            return;
        }
        const app = window.ppmcamera;
        const matches = getCameraPrefixes(app.cameras, app.selectedStationIds)
            .filter((value) => value.startsWith(query));
        for (const value of matches) {
            const button = document.createElement("button");
            button.type = "button";
            button.textContent = value;
            button.addEventListener("pointerdown", (event) => event.preventDefault());
            button.addEventListener("click", () => choosePrefix(value));
            suggestions.append(button);
        }
        suggestions.hidden = !matches.length;
    });
    document.addEventListener("click", (event) => {
        if (!wrapper.contains(event.target)) suggestions.hidden = true;
    });
}
