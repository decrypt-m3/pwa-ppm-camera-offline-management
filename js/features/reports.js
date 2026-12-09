/* Cleaning report generation and storage. */

function getSessionGroups(session) {
  if (
    Array.isArray(session.stations) &&
    (session.stations.length || getSessionUnnumbered(session).length)
  ) {
    return session.stations;
  }

  return [
    {
      stationId: session.stationId || "",
      stationName: session.stationName,
      cameraNames: session.cameraNames,
    },
  ];
}
function getSessionUnnumbered(session) {
  return Array.isArray(session.unnumbered) ? session.unnumbered : [];
}
function countSessionCameras(session) {
  return getSessionGroups(session).reduce((sum, group) => sum + group.cameraNames.length, 0) +
    getSessionUnnumbered(session).reduce((sum, row) => sum + row.count, 0);
}
function splitUnnumbered(groups, unnumbered) {
  const perGroup = groups.map(() => 0);
  const separate = [];

  unnumbered.forEach((row) => {
    const index = groups.findIndex(
      (group) =>
        normalizeLocation(group.stationName) ===
        normalizeLocation(row.location),
    );
    if (index >= 0) perGroup[index] += row.count;
    else separate.push(row);
  });

  return { perGroup, separate };
}
function buildReportGroups() {
  const app = window.ppmcamera;
  const keep = app.editingSession ? app.editingSession.keep : [];
  const groups = [];

  app.stations.forEach((station) => {
    const names = app.cameras
      .filter(
        (camera) =>
          camera.stationId === station.id &&
          app.selectedCameraIds.has(camera.id),
      )
      .map((camera) => camera.cameraNo || camera.name);
    keep
      .filter((item) => item.stationId === station.id)
      .forEach((item) => names.push(...item.names));

    if (names.length) {
      groups.push({
        stationId: station.id,
        stationName: station.name,
        cameraNames: [...new Set(names)].sort((first, second) =>
          first.localeCompare(second, undefined, { numeric: true }),
        ),
      });
    }
  });
  keep
    .filter(
      (item) => !app.stations.some((station) => station.id === item.stationId),
    )
    .forEach((item) =>
      groups.push({
        stationId: item.stationId,
        stationName: item.stationName,
        cameraNames: [...item.names],
      }),
    );

  return groups;
}

function generateCleaningReport(showPreview = true, refreshPreview = false) {
  const app = window.ppmcamera;
  app.currentReport = null;

  const unnumbered = app.unnumbered.map((row) => ({
    location: row.location,
    count: row.count,
  }));

  const groups = buildReportGroups();
  // Preview only: an empty draft can display today's saved history.
  // Never use this fallback in saveCleaningReport or history editing.
  if ((showPreview || refreshPreview) && !app.editingSession && !groups.length && !unnumbered.length) {
    if (quickEdit || quickBusy) return showToast("Apply or cancel quick edit first.");
    const date = getElement("cleanDate").value || getTodayDate();
    const sessions = app.sessions.filter(session => session.date === date);
    if (!sessions.length) {
      getElement("reportText").value = "";
      getElement("reportPanel").classList.add("hidden");
      return showToast("No saved cleaning history for this date.");
    }
    const stations = mergeSessionGroups([], sessions.flatMap(getSessionGroups));
    const counts = new Map();
    for (const row of sessions.flatMap(getSessionUnnumbered)) {
      const key = normalizeLocation(row.location);
      const previous = counts.get(key);
      counts.set(key, { location: previous?.location || row.location, count: (previous?.count || 0) + row.count });
    }
    const names = [...new Set(sessions.map(session => (session.preparedBy || "").trim()).filter(Boolean))];
    app.currentReport = {
      date,
      stationName: stations.map(group => group.stationName).join(" + "),
      stations,
      unnumbered: [...counts.values()],
      preparedBy: getElement("cleanerName").value.trim() || names.join(", "),
    };
    getElement("reportText").value = formatCleaningReport(app.currentReport);
    const panel = getElement("reportPanel");
    panel.classList.remove("hidden");
    if (showPreview) panel.scrollIntoView({ behavior: "smooth", block: "start" });
    return;
  }
  if (groups.length === 0 && getSelectedStations().length === 0 && unnumbered.length === 0) {
    return showToast("Please choose at least one station.");
  }

  if (groups.length === 0 && unnumbered.length === 0) {
    return showToast("Select at least one cleaned camera.");
  }

  const editing = app.editingSession;
  const reportDate = getElement("cleanDate").value || getTodayDate();
  const typedName = getElement("cleanerName").value.trim();
  const reportGroups = groups;

  app.currentReport = {
    id: editing ? editing.id : createId(),
    stationId: reportGroups.length === 1 ? reportGroups[0].stationId : "",
    stationName: (reportGroups.length
      ? reportGroups.map((group) => group.stationName)
      : unnumbered.map((row) => row.location)
    ).join(" + "),
    date: reportDate,
    preparedBy: typedName,
    cameraNames: [
      ...new Set(reportGroups.flatMap((group) => group.cameraNames)),
    ],
    stations: reportGroups,
    unnumbered,
    createdAt: editing ? editing.createdAt : new Date().toISOString(),
  };

  if (editing) app.currentReport.updatedAt = new Date().toISOString();

  getElement("reportText").value = formatCleaningReport(app.currentReport);
  if (showPreview) {
    getElement("reportPanel").classList.remove("hidden");
    getElement("reportPanel").scrollIntoView({
      behavior: "smooth",
      block: "start",
    });
  } else {
    getElement("reportPanel").classList.add("hidden");
  }
}

function formatCleaningReport(session) {
  const groups = getSessionGroups(session);
  const { perGroup, separate } = splitUnnumbered(
    groups,
    getSessionUnnumbered(session),
  );
  const noNumberLine = (count) => `Cameras without number: ${count}`;
  const separateTotal = separate.reduce((sum, row) => sum + row.count, 0);
  if (groups.length === 1 && separate.length === 0) {
    const total = groups[0].cameraNames.length + perGroup[0];
    return [
      "DEWA CAMERA CLEANING",
      "",
      `Station: *${session.stationName}*`,
      `Date: ${session.date}`,
      ...(session.preparedBy ? [`Name: ${session.preparedBy}`] : []),
      "",
      "Cleaned Cameras:",
      ...groups[0].cameraNames,
      ...(perGroup[0] ? [noNumberLine(perGroup[0])] : []),
      "",
      `Total Cleaned: ${total} Cameras`,
    ].join("\n");
  }
  const lines = [
    "DEWA CAMERA CLEANING",
    "",
    `Date: ${session.date}`,
    ...(session.preparedBy ? [`Name: ${session.preparedBy}`] : []),
    "",
  ];

  groups.forEach((group, index) => {
    lines.push(
      `Station: *${group.stationName}*`,
      "Cleaned Cameras:",
      ...group.cameraNames,
      ...(perGroup[index] ? [noNumberLine(perGroup[index])] : []),
      `Subtotal: ${group.cameraNames.length + perGroup[index]} Cameras`,
      "",
    );
  });

  if (separate.length) {
    lines.push(
      "Cameras without number:",
      ...separate.map(
        (row) =>
          `*${row.location}*: ${row.count} Camera${row.count === 1 ? "" : "s"}`,
      ),
      ...(separate.length > 1 ? [`Subtotal: ${separateTotal} Cameras`] : []),
      "",
    );
  }

  const total =
    groups.reduce(
      (sum, group, index) => sum + group.cameraNames.length + perGroup[index],
      0,
    ) + separateTotal;
  lines.push(
    `Total Cleaned: ${total} Cameras${groups.length > 1 ? ` (${groups.length} Stations)` : ""}`,
  );

  return lines.join("\n");
}

async function copyCleaningReport() {
  const report = getElement("reportText").value;

  try {
    await navigator.clipboard.writeText(report);
    showToast("Report copied. Paste it into WhatsApp.");
  } catch (error) {
    getElement("reportText").select();
    document.execCommand("copy");
    showToast("Report copied. Paste it into WhatsApp.");
  }
}

async function shareCleaningReport() {
  const report = getElement("reportText").value;
  try {
    if (navigator.share) {
      await navigator.share({
        text: report,
        title: "DEWA Camera Cleaning",
      });
    } else {
      const whatsappUrl = `https://wa.me/?text=${encodeURIComponent(report)}`;
      window.open(whatsappUrl, "_blank", "noopener");
    }
  } catch (error) {
    if (error.name !== "AbortError") {
      const whatsappUrl = `https://wa.me/?text=${encodeURIComponent(report)}`;
      window.open(whatsappUrl, "_blank", "noopener");
    }
  }
}

function closeCleaningReport() {
  getElement("reportPanel").classList.add("hidden");
}

function normalizeStationKey(group) {
  return String(group.stationId || group.stationName || "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ");
}

function mergeSessionGroups(targetGroups, incomingGroups) {
  const merged = new Map();

  [...targetGroups, ...incomingGroups].forEach((group) => {
    const key = normalizeStationKey(group);
    if (!key) return;

    if (!merged.has(key)) {
      merged.set(key, {
        stationId: group.stationId || "",
        stationName: group.stationName || "Unknown station",
        cameraNames: [],
      });
    }

    const existing = merged.get(key);
    if (!existing.stationId && group.stationId)
      existing.stationId = group.stationId;
    if (
      (!existing.stationName || existing.stationName === "Unknown station") &&
      group.stationName
    ) {
      existing.stationName = group.stationName;
    }
    existing.cameraNames.push(...(group.cameraNames || []));
  });

  return [...merged.values()]
    .map((group) => ({
      ...group,
      cameraNames: [...new Set(group.cameraNames.map(String))].sort((a, b) =>
        a.localeCompare(b, undefined, { numeric: true }),
      ),
    }))
    .sort((a, b) => a.stationName.localeCompare(b.stationName));
}

function getStationIdentityKeys(group) {
  const keys = [];
  if (group.stationId)
    keys.push(`id:${String(group.stationId).trim().toLowerCase()}`);
  if (group.stationName) {
    keys.push(
      `name:${String(group.stationName).trim().toLowerCase().replace(/\s+/g, " ")}`,
    );
  }
  return keys;
}

function sessionOverlapsGroups(
  session,
  incomingGroups,
  incomingUnnumbered = [],
) {
  const existingKeys = new Set(
    getSessionGroups(session).flatMap(getStationIdentityKeys),
  );
  const stationOverlap = incomingGroups.some((group) =>
    getStationIdentityKeys(group).some((key) => existingKeys.has(key)),
  );
  const existingLocations = new Set([
    ...getSessionGroups(session).map(group => normalizeLocation(group.stationName)),
    ...getSessionUnnumbered(session).map(row => normalizeLocation(row.location)),
  ].filter(Boolean));
  const incomingLocations = [
    ...incomingGroups.map(group => normalizeLocation(group.stationName)),
    ...incomingUnnumbered.map(row => normalizeLocation(row.location)),
  ];
  return stationOverlap || incomingLocations.some(key => key && existingLocations.has(key));
}
function saveMergedSession(record, duplicateIds, snapshot) {
  return new Promise((resolve, reject) => {
    const transaction = database.transaction("sessions", "readwrite");
    const store = transaction.objectStore("sessions");
    transaction.oncomplete = () => resolve(record);
    transaction.onabort = () => reject(transaction.error || new Error("History changed or save aborted. Retry after refreshing."));
    const request = store.getAll();
    request.onsuccess = () => {
      if (JSON.stringify(request.result) !== JSON.stringify(snapshot)) {
        transaction.abort();
        return;
      }
      try {
        store.put(record);
        for (const id of duplicateIds) {
          if (id !== record.id) store.delete(id);
        }
      } catch (error) {
        transaction.abort();
      }
    };
  });
}

let reportSaveInProgress = false;

async function saveCleaningReport() {
  if (quickEdit || quickBusy) return showToast("Apply or cancel quick edit first.");
  if (reportSaveInProgress) return;
  reportSaveInProgress = true;
  try {
    const app = window.ppmcamera;
    generateCleaningReport(false);
    const report = app.currentReport;
    if (!report) return;
    const editing = app.editingSession;
    const sessions = await getAll("sessions");
    const matchingSessions = [];
    if (!editing) {
      const candidates = sessions.filter(session => session.date === report.date);
      let changed;
      do {
        changed = false;
        for (const session of candidates) {
          if (matchingSessions.includes(session)) continue;
          const sources = [report, ...matchingSessions];
          if (sources.some(source => sessionOverlapsGroups(session, getSessionGroups(source), getSessionUnnumbered(source)))) {
            matchingSessions.push(session);
            changed = true;
          }
        }
      } while (changed);
      // A no-number-only draft belongs to today's cleaning record even
      // when its free-text location does not match a registered location.
      if (!getSessionGroups(report).length && getSessionUnnumbered(report).length && !matchingSessions.length && candidates.length) {
        if (candidates.length === 1) {
          matchingSessions.push(candidates[0]);
        } else {
          const target = await showAppDialog({
            title: "Merge with today's report",
            message: "Choose the existing cleaning record for these unnumbered cameras.",
            buttons: [
              { label: "Cancel", value: false },
              ...candidates.map((session, index) => ({
                label: `${session.stationName || "Cleaning record"} · ${countSessionCameras(session)} cameras (#${index + 1})`,
                value: session.id,
              })),
            ],
          });
          const chosen = candidates.find(session => session.id === target);
          if (!chosen) return;
          matchingSessions.push(chosen);
        }
      }
    }
    const preferred = editing ? sessions.find(session => session.id === editing.id) : matchingSessions[0];
    if (editing && !preferred) {
      showToast("Original report not found.");
      return;
    }
    if (editing) {
      const loaded = app.sessions.find(session => session.id === editing.id);
      if (JSON.stringify(loaded) !== JSON.stringify(preferred)) {
        showToast("Report changed. Reopen it before editing.");
        return;
      }
    }
    const hidden = getSessionGroups(report).filter(group => !app.selectedStationIds.has(group.stationId));
    if (hidden.length && !await appConfirm(`These hidden locations are included in the save:\n${hidden.map(group => `${group.stationName}: ${group.cameraNames.length} cameras`).join("\n")}`, "Include hidden cameras?")) return;
    if (editing) {
      const incoming = getSessionGroups(report);
      const removed = getSessionGroups(preferred).flatMap(group => {
        const keys = getStationIdentityKeys(group);
        const names = new Set(incoming.filter(row => getStationIdentityKeys(row).some(key => keys.includes(key))).flatMap(row => row.cameraNames));
        return group.cameraNames.filter(name => !names.has(name)).map(name => `${group.stationName}: ${name}`);
      });
      const reduced = getSessionUnnumbered(preferred).filter(row => getSessionUnnumbered(report).filter(item => normalizeLocation(item.location) === normalizeLocation(row.location)).reduce((sum,item) => sum + item.count,0) < row.count);
      if ((removed.length || reduced.length) && !await appConfirm(`${removed.length} saved numbered cameras would be removed${reduced.length ? `; ${reduced.length} unnumbered location counts would decrease` : ""}.\n${removed.slice(0,12).join("\n")}${removed.length > 12 ? "\n…" : ""}\nContinue with permanent changes to this report?`, "Warning: saved history will decrease")) return;
    }
    if (!window.confirm(editing ? "Save changes to this report?" : matchingSessions.length ? "Merge with existing cleaning report?" : "Save cleaning report to history?")) return;
    let groups = getSessionGroups(report);
    let unnumbered = getSessionUnnumbered(report);
    if (matchingSessions.length) {
      groups = mergeSessionGroups(matchingSessions.flatMap(getSessionGroups), groups);
      const counts = new Map();
      for (const row of matchingSessions.flatMap(getSessionUnnumbered)) {
        const key = normalizeLocation(row.location);
        const previous = counts.get(key);
        counts.set(key, { location: row.location, count: (previous?.count || 0) + row.count });
      }
      for (const row of unnumbered) {
        const key = normalizeLocation(row.location);
        const previous = counts.get(key);
        if (!previous) counts.set(key, { ...row });
        else if (window.confirm(`${row.location}: ${previous.count} unnumbered cameras already saved. Add ${row.count} additional cameras?\nOK = Add; Cancel = Do not add.`)) previous.count += row.count;
        else if (!window.confirm("Keep the previous unnumbered count and continue saving?")) return;
      }
      unnumbered = [...counts.values()];
    }
    const record = {
      ...report,
      id: preferred?.id || report.id,
      stationId: groups.length === 1 ? groups[0].stationId : "",
      stationName: (groups.length ? groups.map(group => group.stationName) : unnumbered.map(row => row.location)).join(" + "),
      preparedBy: editing ? report.preparedBy : report.preparedBy || preferred?.preparedBy || "",
      cameraNames: [...new Set(groups.flatMap(group => group.cameraNames))],
      stations: groups,
      unnumbered,
      createdAt: preferred?.createdAt || report.createdAt,
      updatedAt: new Date().toISOString(),
    };
    await saveMergedSession(record, matchingSessions.map(session => session.id), sessions);
    app.currentReport = record;
    clearChecklistUndo();
    getElement("reportText").value = formatCleaningReport(record);
    if (editing) {
      exitEditMode();
      await app.refreshData();
      navigateTo("history");
      showToast("Saved report updated.");
      return;
    }
    await app.refreshData();
    app.selectedCameraIds.clear();
    app.unnumbered = [];
    renderNoNumberList();
    renderCameraChecklist();
    showToast(matchingSessions.length ? "Cleaning report merged successfully." : "Cleaning report saved on this device.");
  } catch (error) {
    console.error("Cleaning report save failed:", error);
    showToast("Unable to complete report saving. Check history before retrying.");
  } finally {
    reportSaveInProgress = false;
  }
}
function refreshOpenReportPreview() {
  const panel = getElement("reportPanel");
  if (!panel || panel.classList.contains("hidden")) return;

  generateCleaningReport(false, true);
  if (window.ppmcamera.currentReport) {
    getElement("reportText").value = formatCleaningReport(
      window.ppmcamera.currentReport,
    );
    panel.classList.remove("hidden");
  } else {
    panel.classList.add("hidden");
  }
}
function exitEditMode() {
  clearChecklistUndo();
  const app = window.ppmcamera;

  app.editingSession = null;
  app.currentReport = null;
  app.selectedStationIds.clear();
  app.selectedCameraIds.clear();
  app.unnumbered = [];

  getElement("reportPanel").classList.add("hidden");
  getElement("cleanDate").value = getTodayDate();
  getElement("cleanerName").value = "";
}
