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

function resetCameraSearch() {
    const search = getElement("cameraSearch");
    search.value = "";
    search.dispatchEvent(new Event("camera-search-reset"));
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
    const input = document.createElement("input");
    input.id = "cameraSearchEntry";
    input.type = "search";
    input.className = search.className;
    input.autocomplete = "off";
    input.enterKeyHint = "done";
    input.placeholder = "Camera or description";
    input.setAttribute("aria-label", "Search camera");
    input.value = search.value;
    const suggestions = document.createElement("div");
    suggestions.className = "camera-prefix-suggestions";
    suggestions.hidden = true;
    search.before(wrapper);
    wrapper.append(chip, input, suggestions, search);
    search.hidden = true;
    document.querySelector('label[for="cameraSearch"]')?.setAttribute("for", input.id);
    let prefix = "";

    function publish() {
        search.value = composeCameraSearch(prefix, input.value);
        search.dispatchEvent(new Event("input", { bubbles: true }));
    }

    function reset() {
        prefix = "";
        chip.hidden = true;
        input.inputMode = "text";
        input.value = "";
        input.placeholder = "Camera or description";
        suggestions.hidden = true;
        search.value = "";
    }

    function clearPrefix() {
        reset();
        publish();
        input.focus();
    }

    function choosePrefix(value) {
        prefix = value;
        chip.textContent = value + " ×";
        chip.setAttribute("aria-label", "Remove prefix " + value);
        chip.hidden = false;
        input.inputMode = "numeric";
        input.placeholder = "Camera number";
        input.value = "";
        suggestions.hidden = true;
        publish();
        input.focus();
    }

    function acceptPrefixShortcut() {
        if (prefix) return false;
        const query = input.value.trim().toUpperCase();
        if (!/^[A-Z]+$/.test(query)) return false;
        const app = window.ppmcamera;
        const matches = getCameraPrefixes(app.cameras, app.selectedStationIds)
            .filter((value) => value.startsWith(query));
        const match = matches.find((value) => value === query)
            || (matches.length === 1 ? matches[0] : null);
        if (!match) return false;
        choosePrefix(match);
        return true;
    }

    search.addEventListener("camera-search-reset", reset);
    search.addEventListener("camera-search-selected", () => {
        if (!prefix || !input.value) return;
        input.value = "";
        search.value = composeCameraSearch(prefix, "");
        suggestions.hidden = true;
    });
    chip.addEventListener("click", clearPrefix);
    input.addEventListener("keydown", (event) => {
        if ((event.key === " " || event.key === "Enter") && acceptPrefixShortcut()) {
            event.preventDefault();
            event.stopImmediatePropagation();
            return;
        }
        if (prefix && event.key === "Backspace" && !input.value) {
            event.preventDefault();
            clearPrefix();
        }
    });
    input.addEventListener("beforeinput", (event) => {
        if (event.inputType === "insertText" && event.data === " " && acceptPrefixShortcut()) {
            event.preventDefault();
            return;
        }
        if (prefix && event.inputType === "deleteContentBackward" && !input.value) {
            event.preventDefault();
            clearPrefix();
        }
    });
    input.addEventListener("input", () => {
        if (prefix) input.value = input.value.replace(/\D/g, "");
        const query = input.value.trim().toUpperCase();
        suggestions.replaceChildren();
        if (prefix || !/^[A-Z]+$/.test(query)) {
            suggestions.hidden = true;
        } else {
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
        }
        publish();
    });
    document.addEventListener("click", (event) => {
        if (!wrapper.contains(event.target)) suggestions.hidden = true;
    });
}
