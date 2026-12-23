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
