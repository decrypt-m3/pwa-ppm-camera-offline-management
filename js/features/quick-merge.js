/* Offline, additive import of camera lists and generated reports. */
function parseQuickReport(text, date) {
    const tokens = [],
        counts = new Map(),
        errors = [];
    let station = "",
        separate = false;
    const clean = (value) =>
        value
            .trim()
            .replace(/^\*+|\*+$/g, "")
            .trim();
    function add(location, count) {
        location = clean(location);
        count = Number(count);
        if (!location || !Number.isSafeInteger(count) || count < 1 || count > 10000) {
            errors.push("Invalid unnumbered entry: " + location);
            return;
        }
        const k = normalizeLocation(location);
        if (counts.has(k)) {
            errors.push("Repeated unnumbered area: " + location);
            return;
        }
        counts.set(k, { location, count });
    }
    for (const raw of text.split(/\r?\n/)) {
        const line = clean(raw.replace(/^\s*(?:[-•]\s+|\*\s+)/, ""));
        if (!line) continue;
        let m;
        // Accept ISO report dates and day/month/year headers from pasted lists.
        if (
            (m = line.match(
                /^Date\s*:?\s*\**(\d{4}-\d{2}-\d{2}|\d{1,2}[/-]\d{1,2}[/-]\d{4})\**(?=\s|$)/i
            ))
        ) {
            const rawDate = m[1];
            const parts = rawDate.split(/[/-]/);
            const reportDate =
                parts[0].length === 4
                    ? rawDate
                    : parts[2] + "-" + parts[1].padStart(2, "0") + "-" + parts[0].padStart(2, "0");
            if (reportDate !== date) {
                errors.push("Report date does not match selected date: " + rawDate);
            }
        } else if (/^Date(?:\s*:|\s+\d{1,4}[/-])/i.test(line)) {
            errors.push("Invalid report date: " + line);
        } else if ((m = line.match(/^(?:Station|Location):\s*(.+)$/i))) {
            station = clean(m[1]);
            separate = false;
        } else if ((m = line.match(/^Cameras without number:\s*(\d+)\s*(?:Cameras?)?$/i))) {
            add(station, m[1]);
            separate = false;
        } else if (/^Cameras without number:\s*$/i.test(line)) {
            separate = true;
        } else if (/^(?:Subtotal|Total(?: Cleaned)?)(?:\s*:|\s+\d|$)/i.test(line)) {
            separate = false;
        } else if (
            /^(?:DEWA CAMERA CLEANING|PPM CAMERA CLEANING|Cleaned Cameras:|Name:.*)$/i.test(line)
        ) {
            continue;
        } else if (separate) {
            m = line.match(/^(.+?):\s*(\d+)\s+Cameras?$/i);
            if (m) add(m[1], m[2]);
            else errors.push(line);
        } else {
            tokens.push({ name: line, station });
        }
    }
    return { tokens, counts: [...counts.values()], errors };
}
function planQuickMerge(text, date, stations, cameras, sessions) {
    const key = (value) =>
        String(value || "")
            .trim()
            .toUpperCase();
    // Only separators are ignored; preserve all letters, digits and leading zeros.
    // The matched inventory record, not the pasted spelling, supplies the saved name.
    const cameraKey = (value) => key(value).replace(/[^\p{L}\p{N}]/gu, "");
    const inventory = new Map();
    for (const camera of cameras) {
        const name = camera.cameraNo || camera.name;
        const station = stations.find((row) => row.id === camera.stationId);
        if (!station || !cameraKey(name)) continue;
        const matches = inventory.get(cameraKey(name)) || [];
        if (!matches.some((m) => m.station.id === station.id && key(m.name) === key(name))) {
            matches.push({ station, name });
        }
        inventory.set(cameraKey(name), matches);
    }
    const groups = new Map(),
        unknown = [],
        ambiguous = [];
    let duplicates = 0;
    const today = sessions.filter((row) => row.date === date);
    const seen = new Set();
    const parsed = parseQuickReport(text, date);
    unknown.push(...parsed.errors);
    // Build patterns from registered names, not company-specific camera prefixes.
    // A flexible gap is allowed at letter/number transitions or where the
    // registered name already contains a separator. Preserve older dash variants
    // elsewhere, but do not join arbitrary spaced words or split digits.
    const escapeName = (name) => name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const flexibleGap = "[^\\p{L}\\p{N}\\r\\n]*";
    const dashGap = "[-\\u2010-\\u2015]*";
    const alphanumeric = /[\p{L}\p{N}]/u;
    const letter = /\p{L}/u;
    const patterns = new Set();
    const knownPrefixes = new Set();

    for (const [normalized, matches] of inventory) {
        const prefix = normalized.match(/^\p{L}+/u);
        if (prefix) knownPrefixes.add(prefix[0]);

        for (const { name } of matches) {
            // The common prefix+number shape is handled by one generic pattern.
            // Only compound or specially separated inventory names need a custom pattern.
            if (/^\p{L}+[^\p{L}\p{N}\r\n]*\p{N}+$/u.test(key(name))) {
                continue;
            }

            let previous = "";
            let separated = false;
            let result = "";

            for (const char of key(name)) {
                if (!alphanumeric.test(char)) {
                    separated = true;
                    continue;
                }

                if (previous) {
                    const differentType = letter.test(previous) !== letter.test(char);
                    result += separated || differentType ? flexibleGap : dashGap;
                }

                result += escapeName(char);
                previous = char;
                separated = false;
            }

            if (result) patterns.add(result);
        }
    }

    // Do not match a prefix of a longer unknown code (e.g. KF01 in KF010).
    // Keep dash/underscore boundaries for legacy compound camera identifiers.
    const boundary = "[\\p{L}\\p{N}_\\-\\u2010-\\u2015]";
    // Match unknown codes as whole candidates too, rather than matching only
    // known names. This removes the thousands-of-alternatives regex for ordinary
    // prefix+number camera inventories and keeps mobile previews responsive.
    const genericCode =
        "\\p{L}(?:" +
        dashGap +
        "\\p{L})*" +
        flexibleGap +
        "\\p{N}(?:" +
        dashGap +
        "\\p{N})*" +
        "(?:\\p{L}[\\p{L}\\p{N}]*)?";
    const alternatives = [...patterns].sort((a, b) => b.length - a.length);
    alternatives.push(genericCode);
    const pattern = new RegExp(
        "(?<!" + boundary + ")(?:" + alternatives.join("|") + ")(?!" + boundary + ")",
        "giu"
    );

    const extracted = [];
    const unmatched = new Map();

    function addPossibleUnmatched(raw, fragment) {
        const normalized = cameraKey(raw);
        const prefix = normalized.match(/^\p{L}+/u)?.[0];

        if (knownPrefixes.has(prefix) || !/\s/u.test(raw) || fragment.trim() === raw) {
            if (!unmatched.has(normalized)) unmatched.set(normalized, raw);
        }
    }

    function reviewUnmatched(fragment) {
        // Inspect gaps for compound or malformed tokens the extractor skipped.
        const candidates = fragment.matchAll(
            /(?<![\p{L}\p{N}])\p{L}+[^\p{L}\p{N}\r\n]*\p{N}+[\p{L}\p{N}]*/gu
        );

        for (const candidate of candidates) {
            addPossibleUnmatched(candidate[0], fragment);
        }
    }

    for (const entry of parsed.tokens) {
        let previousEnd = 0;
        const matches = pattern ? entry.name.matchAll(pattern) : [];

        for (const match of matches) {
            reviewUnmatched(entry.name.slice(previousEnd, match.index));
            if (inventory.has(cameraKey(match[0]))) {
                extracted.push({ name: match[0], station: entry.station });
            } else {
                addPossibleUnmatched(match[0], entry.name);
            }
            previousEnd = match.index + match[0].length;
        }

        reviewUnmatched(entry.name.slice(previousEnd));
    }

    for (const entry of extracted) {
        const token = entry.name;
        const all = inventory.get(cameraKey(token)) || [];
        const scoped = all.filter((m) => key(m.station.name) === key(entry.station));
        const matches = scoped.length ? scoped : all;
        if (!matches.length) continue;
        if (matches.length !== 1) {
            if (!ambiguous.includes(token)) ambiguous.push(token);
            continue;
        }
        const { station, name } = matches[0];
        const identity = JSON.stringify([station.id, key(name)]);
        const saved = today.some((session) =>
            getSessionGroups(session).some(
                (group) =>
                    getStationIdentityKeys(group).some((k) =>
                        getStationIdentityKeys({
                            stationId: station.id,
                            stationName: station.name
                        }).includes(k)
                    ) && group.cameraNames.some((n) => cameraKey(n) === cameraKey(name))
            )
        );
        if (saved || seen.has(identity)) {
            duplicates++;
            continue;
        }
        seen.add(identity);
        if (!groups.has(station.id))
            groups.set(station.id, {
                stationId: station.id,
                stationName: station.name,
                cameraNames: []
            });
        groups.get(station.id).cameraNames.push(name);
    }
    return {
        groups: [...groups.values()],
        unknown,
        unmatched: [...unmatched.values()],
        ambiguous,
        duplicates,
        added: seen.size,
        unnumbered: parsed.counts
    };
}

function connectQuickMerge() {
    const input = getElement("quickMergeText");
    const date = getElement("quickMergeDate");
    const button = getElement("quickMergePreview");
    date.value = date.max = getTodayDate();
    button.onclick = async () => {
        if (button.disabled) return;
        if (
            !input.value.trim() ||
            input.value.length > 100000 ||
            !date.value ||
            date.value > getTodayDate()
        ) {
            showToast("Enter a camera list and a valid cleaning date.");
            return;
        }
        button.disabled = true;
        try {
            const selectedDate = date.value;
            const text = input.value;
            const sessions = await getAll("sessions");
            const stations = await getAll("stations");
            const cameras = await getAll("cameras");
            const plan = planQuickMerge(text, selectedDate, stations, cameras, sessions);
            const summary =
                `${selectedDate}\nNew cameras: ${plan.added}\nAlready saved or repeated: ${plan.duplicates}\n` +
                plan.groups.map((g) => `${g.stationName}: ${g.cameraNames.join(", ")}`).join("\n") +
                `\nPossible unmatched camera codes (not saved): ${plan.unmatched.join(", ") || "None"}\nExcluded ambiguous cameras: ${plan.ambiguous.join(", ") || "None"}\nReport issues: ${plan.unknown.join(", ") || "None"}`;
            if ((!plan.added && !plan.unnumbered.length) || plan.unknown.length) {
                await showAppDialog({
                    title: "Review camera list",
                    message:
                        summary +
                        "\nNo new matching cameras, or report date/unnumbered entries require correction.",
                    buttons: [{ label: "Close", value: false }]
                });
                return;
            }
            const candidates = sessions.filter((s) => s.date === selectedDate);
            const target = candidates[0];
            const existingCounts = await reviewDailyCounts(candidates);
            if (!existingCounts) return;
            const additions = [];
            for (const row of plan.unnumbered) {
                const existing = existingCounts
                    .filter(
                        (r) => normalizeLocation(r.location) === normalizeLocation(row.location)
                    )
                    .reduce((n, r) => n + r.count, 0);
                if (existing) {
                    const choice = await showAppDialog({
                        title: "Review unnumbered cameras",
                        message: `${row.location}\nAlready saved: ${existing}\nReceived: ${row.count}\nOnly add if these are different physical cameras.`,
                        buttons: [
                            { label: "Cancel import", value: "cancel" },
                            { label: "Keep existing", value: "keep" },
                            { label: "Add received", value: "add" }
                        ]
                    });
                    if (!choice || choice.value === "cancel") return;
                    if (choice.value !== "add") continue;
                }
                additions.push(row);
            }
            const extra = additions.reduce((n, r) => n + r.count, 0);
            if (!plan.added && !extra) return showToast("No new cameras to merge.");
            if (
                !(await appConfirm(
                    summary +
                        "\nUnnumbered additions: " +
                        extra +
                        "\n" +
                        additions.map((r) => `${r.location}: +${r.count}`).join("\n") +
                        "\nExisting records will be preserved.",
                    "Confirm quick merge"
                ))
            )
                return;
            if (input.value !== text || date.value !== selectedDate)
                return showToast("List changed. Preview again.");
            const groups = mergeSessionGroups([], candidates.flatMap(getSessionGroups));
            for (const incoming of plan.groups) {
                const match = groups.find((g) =>
                    getStationIdentityKeys(g).some((k) =>
                        getStationIdentityKeys(incoming).includes(k)
                    )
                );
                if (match) match.cameraNames.push(...incoming.cameraNames);
                else groups.push(incoming);
            }
            const unnumbered = existingCounts;
            for (const row of additions) {
                const match = unnumbered.find(
                    (r) => normalizeLocation(r.location) === normalizeLocation(row.location)
                );
                if (match) match.count += row.count;
                else unnumbered.push({ ...row });
            }
            const now = new Date().toISOString();
            const record = {
                ...target,
                id: target?.id || createId(),
                date: selectedDate,
                stationId: groups.length === 1 ? groups[0].stationId : "",
                stationName: (groups.length
                    ? groups.map((g) => g.stationName)
                    : unnumbered.map((r) => r.location)
                ).join(" + "),
                cameraNames: [...new Set(groups.flatMap((g) => g.cameraNames))],
                stations: groups,
                unnumbered,
                createdAt: target?.createdAt || now,
                updatedAt: now
            };
            await saveMergedSession(
                record,
                candidates.map((s) => s.id),
                sessions
            );
            input.value = "";
            await window.ppmcamera.refreshData();
            renderCameraChecklist();
            showToast(`${plan.added + extra} cameras merged into history.`);
        } catch (error) {
            console.error("Quick merge failed", error);
            showToast("Unable to finish merge. Check history before retrying.");
        } finally {
            button.disabled = false;
        }
    };
}
