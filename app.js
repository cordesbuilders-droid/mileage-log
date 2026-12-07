(function () {
  "use strict";

  const STORAGE_KEY = "mileage-log-v1";
  const TZ = "America/New_York";
  const SEED = {
    id: "seed-2026-12-07",
    datetime: "2026-12-07T12:00:00-05:00",
    miles: 206,
    note: "Home (Napoleon OH) to Tru by Hilton Indianapolis Lawrence",
    flag: "Start of trip tracking",
    odometer: null,
    dateOnly: true
  };

  const els = {
    totalMiles: document.getElementById("totalMiles"),
    entryCount: document.getElementById("entryCount"),
    entryList: document.getElementById("entryList"),
    logTripBtn: document.getElementById("logTripBtn"),
    exportBtn: document.getElementById("exportBtn"),
    formOverlay: document.getElementById("formOverlay"),
    formTitle: document.getElementById("formTitle"),
    modeTrip: document.getElementById("modeTrip"),
    modeOdo: document.getElementById("modeOdo"),
    tripFields: document.getElementById("tripFields"),
    odoFields: document.getElementById("odoFields"),
    milesInput: document.getElementById("milesInput"),
    odoInput: document.getElementById("odoInput"),
    lastOdoHint: document.getElementById("lastOdoHint"),
    odoMilesPreview: document.getElementById("odoMilesPreview"),
    datetimeFields: document.getElementById("datetimeFields"),
    dateInput: document.getElementById("dateInput"),
    timeInput: document.getElementById("timeInput"),
    noteInput: document.getElementById("noteInput"),
    formError: document.getElementById("formError"),
    saveBtn: document.getElementById("saveBtn"),
    cancelBtn: document.getElementById("cancelBtn"),
    deleteOverlay: document.getElementById("deleteOverlay"),
    deleteDetail: document.getElementById("deleteDetail"),
    confirmDeleteBtn: document.getElementById("confirmDeleteBtn"),
    cancelDeleteBtn: document.getElementById("cancelDeleteBtn")
  };

  let state = loadState();
  let mode = "trip"; // "trip" | "odo"
  let editingId = null;
  let pendingDeleteId = null;

  function defaultState() {
    return { entries: [Object.assign({}, SEED)] };
  }

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return defaultState();
      const data = JSON.parse(raw);
      if (!data || !Array.isArray(data.entries)) return defaultState();
      return data;
    } catch (err) {
      return defaultState();
    }
  }

  function saveState() {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  }

  function uid() {
    return "t-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 8);
  }

  function toNumber(value) {
    if (value == null || value === "") return NaN;
    const n = Number(String(value).replace(/,/g, "").trim());
    return Number.isFinite(n) ? n : NaN;
  }

  function formatMiles(n) {
    const rounded = Math.round(n * 10) / 10;
    return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
  }

  function partsInTZ(iso) {
    const d = new Date(iso);
    const fmt = new Intl.DateTimeFormat("en-US", {
      timeZone: TZ,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
      weekday: "short"
    });
    const map = {};
    for (const part of fmt.formatToParts(d)) {
      if (part.type !== "literal") map[part.type] = part.value;
    }
    return map;
  }

  function formatEntryWhen(entry) {
    const p = partsInTZ(entry.datetime);
    const months = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
    const month = months[Number(p.month) - 1];
    const date = month + " " + Number(p.day) + ", " + p.year;
    if (entry.dateOnly) return date;
    let hour = Number(p.hour);
    const ampm = hour >= 12 ? "PM" : "AM";
    hour = hour % 12;
    if (hour === 0) hour = 12;
    return date + " · " + hour + ":" + p.minute + " " + ampm;
  }

  function nowLocalParts() {
    return partsInTZ(new Date().toISOString());
  }

  function isoFromLocalInputs(dateStr, timeStr) {
    // Interpret the typed date/time as Eastern Time (Phil's zone).
    const time = timeStr && timeStr.length ? timeStr : "12:00";
    const [year, month, day] = dateStr.split("-").map(Number);
    const [hour, minute] = time.split(":").map(Number);
    // Use a formatter probe to get the correct offset on that calendar day (EST vs EDT).
    const probe = new Date(Date.UTC(year, month - 1, day, 12, 0, 0));
    const offsetName = new Intl.DateTimeFormat("en-US", {
      timeZone: TZ,
      timeZoneName: "shortOffset"
    }).formatToParts(probe).find(function (p) { return p.type === "timeZoneName"; });
    // shortOffset like "GMT-5" or "GMT-05:00"
    let offset = "-05:00";
    if (offsetName && offsetName.value) {
      const m = offsetName.value.match(/GMT([+-])(\d{1,2})(?::?(\d{2}))?/);
      if (m) {
        offset = m[1] + String(m[2]).padStart(2, "0") + ":" + (m[3] || "00");
      }
    }
    const iso = year + "-" + String(month).padStart(2, "0") + "-" + String(day).padStart(2, "0") +
      "T" + String(hour).padStart(2, "0") + ":" + String(minute).padStart(2, "0") + ":00" + offset;
    return iso;
  }

  function sortedEntries() {
    return state.entries.slice().sort(function (a, b) {
      return new Date(b.datetime) - new Date(a.datetime);
    });
  }

  function lastOdometer(excludeId) {
    const list = state.entries
      .filter(function (e) { return e.odometer != null && e.id !== excludeId; })
      .sort(function (a, b) { return new Date(b.datetime) - new Date(a.datetime); });
    return list.length ? list[0].odometer : null;
  }

  function totalMiles() {
    return state.entries.reduce(function (sum, e) { return sum + (Number(e.miles) || 0); }, 0);
  }

  function render() {
    els.totalMiles.textContent = formatMiles(totalMiles());
    const n = state.entries.length;
    els.entryCount.textContent = n === 1 ? "1 trip" : n + " trips";
    const list = sortedEntries();
    if (!list.length) {
      els.entryList.innerHTML = '<p class="footer-note">No trips yet. Tap Log a trip to add one.</p>';
      return;
    }
    els.entryList.innerHTML = list.map(function (e) {
      const note = e.note ? '<p class="entry-note"></p>' : "";
      const flag = e.flag ? '<p class="entry-flag"></p>' : "";
      const odo = e.odometer != null ? '<p class="entry-odo"></p>' : "";
      return (
        '<article class="entry" data-id="' + escapeAttr(e.id) + '">' +
          '<div class="entry-top">' +
            '<p class="entry-date"></p>' +
            '<p class="entry-miles"></p>' +
          '</div>' +
          flag + note + odo +
          '<div class="entry-actions">' +
            '<button class="btn btn-secondary js-edit" type="button">Edit</button>' +
            '<button class="btn btn-ghost js-delete" type="button">Delete</button>' +
          '</div>' +
        '</article>'
      );
    }).join("");

    Array.prototype.forEach.call(els.entryList.querySelectorAll(".entry"), function (node) {
      const entry = state.entries.find(function (e) { return e.id === node.getAttribute("data-id"); });
      if (!entry) return;
      node.querySelector(".entry-date").textContent = formatEntryWhen(entry);
      node.querySelector(".entry-miles").textContent = formatMiles(entry.miles) + " mi";
      const flagEl = node.querySelector(".entry-flag");
      if (flagEl) flagEl.textContent = entry.flag;
      const noteEl = node.querySelector(".entry-note");
      if (noteEl) noteEl.textContent = entry.note;
      const odoEl = node.querySelector(".entry-odo");
      if (odoEl) odoEl.textContent = "Odometer " + formatMiles(entry.odometer);
    });
  }

  function escapeAttr(s) {
    return String(s).replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
  }

  function setMode(next) {
    mode = next;
    els.modeTrip.setAttribute("aria-pressed", next === "trip" ? "true" : "false");
    els.modeOdo.setAttribute("aria-pressed", next === "odo" ? "true" : "false");
    els.tripFields.hidden = next !== "trip";
    els.odoFields.hidden = next !== "odo";
    updateOdoPreview();
  }

  function updateOdoPreview() {
    const last = lastOdometer(editingId);
    if (last == null) {
      els.lastOdoHint.textContent = "No previous odometer reading yet. Enter the current reading and the trip miles will be calculated next time, or switch to Trip miles.";
    } else {
      els.lastOdoHint.textContent = "Last odometer: " + formatMiles(last);
    }
    const current = toNumber(els.odoInput.value);
    if (last == null || !Number.isFinite(current)) {
      els.odoMilesPreview.textContent = "—";
      return;
    }
    const miles = Math.round((current - last) * 10) / 10;
    els.odoMilesPreview.textContent = miles > 0 ? formatMiles(miles) + " mi" : "—";
  }

  function clearError() {
    els.formError.textContent = "";
  }

  function openOverlay(el) {
    el.hidden = false;
    el.classList.add("open");
    document.body.style.overflow = "hidden";
  }

  function closeOverlay(el) {
    el.classList.remove("open");
    el.hidden = true;
    if (!els.formOverlay.classList.contains("open") && !els.deleteOverlay.classList.contains("open")) {
      document.body.style.overflow = "";
    }
  }

  function fillDateTimeInputs(iso, dateOnly) {
    const p = partsInTZ(iso || new Date().toISOString());
    els.dateInput.value = p.year + "-" + p.month + "-" + p.day;
    els.timeInput.value = dateOnly ? "" : (p.hour + ":" + p.minute);
  }

  function openLogForm() {
    editingId = null;
    els.formTitle.textContent = "Log a trip";
    els.saveBtn.textContent = "Save trip";
    els.datetimeFields.hidden = true;
    els.milesInput.value = "";
    els.odoInput.value = "";
    els.noteInput.value = "";
    clearError();
    setMode("trip");
    openOverlay(els.formOverlay);
    setTimeout(function () { els.milesInput.focus(); }, 50);
  }

  function openEditForm(id) {
    const entry = state.entries.find(function (e) { return e.id === id; });
    if (!entry) return;
    editingId = id;
    els.formTitle.textContent = "Edit trip";
    els.saveBtn.textContent = "Save changes";
    els.datetimeFields.hidden = false;
    els.milesInput.value = String(entry.miles);
    els.odoInput.value = "";
    els.noteInput.value = entry.note || "";
    fillDateTimeInputs(entry.datetime, entry.dateOnly);
    clearError();
    setMode("trip");
    openOverlay(els.formOverlay);
    setTimeout(function () { els.milesInput.focus(); }, 50);
  }

  function saveForm() {
    clearError();
    let miles = NaN;
    let odometer = null;

    if (!editingId && mode === "odo") {
      const current = toNumber(els.odoInput.value);
      const last = lastOdometer(null);
      if (!Number.isFinite(current) || current < 0) {
        els.formError.textContent = "Enter the current odometer reading.";
        els.odoInput.focus();
        return;
      }
      if (last == null) {
        els.formError.textContent = "There is no previous odometer reading yet. Use Trip miles for this entry, or this reading will be saved as a baseline with 0 miles.";
        // Allow saving as a baseline (0 miles) only if they confirm by... actually better not surprise them.
        // Keep it simple: require trip miles if no previous odo.
        return;
      }
      miles = Math.round((current - last) * 10) / 10;
      if (miles <= 0) {
        els.formError.textContent = "Current odometer must be higher than the last reading (" + formatMiles(last) + ").";
        els.odoInput.focus();
        return;
      }
      odometer = current;
    } else {
      miles = toNumber(els.milesInput.value);
      if (!Number.isFinite(miles) || miles <= 0) {
        els.formError.textContent = "Enter the miles driven for this trip.";
        els.milesInput.focus();
        return;
      }
      miles = Math.round(miles * 10) / 10;
    }

    const note = (els.noteInput.value || "").trim();

    if (editingId) {
      const entry = state.entries.find(function (e) { return e.id === editingId; });
      if (!entry) return;
      if (!els.dateInput.value) {
        els.formError.textContent = "Enter a date.";
        return;
      }
      entry.miles = miles;
      entry.note = note;
      entry.datetime = isoFromLocalInputs(els.dateInput.value, els.timeInput.value);
      entry.dateOnly = !els.timeInput.value;
      saveState();
      render();
      closeOverlay(els.formOverlay);
      return;
    }

    const now = nowLocalParts();
    const dateStr = now.year + "-" + now.month + "-" + now.day;
    const timeStr = now.hour + ":" + now.minute;
    state.entries.push({
      id: uid(),
      datetime: isoFromLocalInputs(dateStr, timeStr),
      miles: miles,
      note: note,
      flag: null,
      odometer: odometer,
      dateOnly: false
    });
    saveState();
    render();
    closeOverlay(els.formOverlay);
  }

  function openDelete(id) {
    const entry = state.entries.find(function (e) { return e.id === id; });
    if (!entry) return;
    pendingDeleteId = id;
    const label = formatMiles(entry.miles) + "-mile trip on " + formatEntryWhen(entry);
    els.deleteDetail.textContent = "Delete the " + label + (entry.note ? " (“" + entry.note + "”)" : "") + "?";
    openOverlay(els.deleteOverlay);
  }

  function confirmDelete() {
    if (!pendingDeleteId) return;
    state.entries = state.entries.filter(function (e) { return e.id !== pendingDeleteId; });
    pendingDeleteId = null;
    saveState();
    render();
    closeOverlay(els.deleteOverlay);
  }

  function exportCsv() {
    const header = ["Date", "Time", "Miles", "Odometer", "Note", "Flag"];
    const rows = sortedEntries().map(function (e) {
      const p = partsInTZ(e.datetime);
      const date = p.year + "-" + p.month + "-" + p.day;
      const time = e.dateOnly ? "" : p.hour + ":" + p.minute;
      return [date, time, formatMiles(e.miles), e.odometer == null ? "" : formatMiles(e.odometer), e.note || "", e.flag || ""];
    });
    const csv = [header].concat(rows).map(function (row) {
      return row.map(function (cell) {
        const s = String(cell);
        return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
      }).join(",");
    }).join("\r\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    const p = nowLocalParts();
    a.href = url;
    a.download = "mileage-log-" + p.year + "-" + p.month + "-" + p.day + ".csv";
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  }

  // Events
  els.logTripBtn.addEventListener("click", openLogForm);
  els.cancelBtn.addEventListener("click", function () { closeOverlay(els.formOverlay); });
  els.saveBtn.addEventListener("click", saveForm);
  els.modeTrip.addEventListener("click", function () {
    setMode("trip");
    els.milesInput.focus();
  });
  els.modeOdo.addEventListener("click", function () {
    setMode("odo");
    els.odoInput.focus();
  });
  els.odoInput.addEventListener("input", updateOdoPreview);
  els.exportBtn.addEventListener("click", exportCsv);
  els.cancelDeleteBtn.addEventListener("click", function () {
    pendingDeleteId = null;
    closeOverlay(els.deleteOverlay);
  });
  els.confirmDeleteBtn.addEventListener("click", confirmDelete);

  els.entryList.addEventListener("click", function (ev) {
    const btn = ev.target.closest("button");
    if (!btn) return;
    const article = ev.target.closest(".entry");
    if (!article) return;
    const id = article.getAttribute("data-id");
    if (btn.classList.contains("js-edit")) openEditForm(id);
    if (btn.classList.contains("js-delete")) openDelete(id);
  });

  els.formOverlay.addEventListener("click", function (ev) {
    if (ev.target === els.formOverlay) closeOverlay(els.formOverlay);
  });
  els.deleteOverlay.addEventListener("click", function (ev) {
    if (ev.target === els.deleteOverlay) {
      pendingDeleteId = null;
      closeOverlay(els.deleteOverlay);
    }
  });

  document.addEventListener("keydown", function (ev) {
    if (ev.key !== "Enter") return;
    if (!els.formOverlay.classList.contains("open")) return;
    if (document.activeElement === els.noteInput) return;
    ev.preventDefault();
    saveForm();
  });

  render();

  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("./sw.js").catch(function () { /* offline register can wait */ });
  }
})();
