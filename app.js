(() => {
  const STORAGE_KEY = "berichtsheft_app_v3";
  const LEGACY_KEYS = ["berichtsheft_app_v2", "berichtsheft_app_v1"];
  const API_KEY_STORAGE = "berichtsheft_gemini_api_key";
  const THEME_STORAGE = "berichtsheft_theme";
  const WEEKLY_TARGET_HOURS = 40;

  const LUNCH_START_MIN = 12 * 60; // 12:00 Uhr
  const LUNCH_END_MIN = 13 * 60;   // 13:00 Uhr

  const DAY_KEYS = ["SO", "MO", "DI", "MI", "DO", "FR", "SA"];
  const EXPORT_DAY_ORDER = ["MO", "DI", "MI", "DO", "FR", "SA", "SO"];
  const WEEKDAYS_SHORT = ["So", "Mo", "Di", "Mi", "Do", "Fr", "Sa"];

  const els = {
    traineeName: document.getElementById("traineeName"),
    profession: document.getElementById("profession"),
    weekType: document.getElementById("weekType"),
    trainingYear: document.getElementById("trainingYear"),
    calendarWeek: document.getElementById("calendarWeek"),
    weekStart: document.getElementById("weekStart"),
    weekEnd: document.getElementById("weekEnd"),
    toggleAiSettingsBtn: document.getElementById("toggleAiSettingsBtn"),
    aiSettingsPanel: document.getElementById("aiSettingsPanel"),
    geminiApiKey: document.getElementById("geminiApiKey"),
    daysList: document.getElementById("daysList"),
    dayTemplate: document.getElementById("dayTemplate"),
    entryTemplate: document.getElementById("entryTemplate"),
    totalHoursDecimal: document.getElementById("totalHoursDecimal"),
    weeklyProgressFill: document.getElementById("weeklyProgressFill"),
    weeklyProgressLabel: document.getElementById("weeklyProgressLabel"),
    themeToggleBtn: document.getElementById("themeToggleBtn"),
    improveAllAiBtn: document.getElementById("improveAllAiBtn"),
    totalHoursFormatted: document.getElementById("totalHoursFormatted"),
    totalEntries: document.getElementById("totalEntries"),
    jsonPreview: document.getElementById("jsonPreview"),
    saveStatus: document.getElementById("saveStatus"),
    addDayBtn: document.getElementById("addDayBtn"),
    fillWeekBtn: document.getElementById("fillWeekBtn"),
    exportJsonBtn: document.getElementById("exportJsonBtn"),
    copyJsonBtn: document.getElementById("copyJsonBtn"),
    importJsonInput: document.getElementById("importJsonInput"),
    resetAllBtn: document.getElementById("resetAllBtn"),
    toast: document.getElementById("toast"),
  };

  let toastTimer = null;

  function showToast(message) {
    els.toast.textContent = message;
    els.toast.classList.add("is-visible");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      els.toast.classList.remove("is-visible");
    }, 2800);
  }

  function makeId() {
    return crypto.randomUUID
      ? crypto.randomUUID()
      : String(Date.now() + Math.random());
  }

  function toIsoDate(date) {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const day = String(date.getDate()).padStart(2, "0");
    return `${year}-${month}-${day}`;
  }

  function getNextWorkday(date) {
    const d = new Date(date);
    d.setHours(0, 0, 0, 0);
    while (d.getDay() === 0 || d.getDay() === 6) {
      d.setDate(d.getDate() + 1);
    }
    return d;
  }

  function getMondayOfWeek(referenceDate = new Date()) {
    const d = new Date(referenceDate);
    d.setHours(0, 0, 0, 0);
    const day = d.getDay();
    const diff = day === 0 ? -6 : 1 - day;
    d.setDate(d.getDate() + diff);
    return d;
  }

  function getIsoWeek(date) {
    const target = new Date(date.valueOf());
    target.setHours(0, 0, 0, 0);
    target.setDate(target.getDate() + 3 - ((target.getDay() + 6) % 7));
    const firstThursday = new Date(target.getFullYear(), 0, 4);
    firstThursday.setDate(
      firstThursday.getDate() + 3 - ((firstThursday.getDay() + 6) % 7)
    );
    return 1 + Math.round((target - firstThursday) / 604800000);
  }

  function parseTimeToMinutes(timeStr) {
    if (!timeStr || !/^\d{2}:\d{2}$/.test(timeStr)) return null;
    const [hours, minutes] = timeStr.split(":").map(Number);
    return hours * 60 + minutes;
  }

  function formatMinutesAsHHMM(totalMinutes) {
    const safe = Math.max(0, Math.round(totalMinutes));
    const h = Math.floor(safe / 60);
    const m = safe % 60;
    return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
  }

  function formatDecimalDE(hours) {
    return hours.toFixed(2).replace(".", ",");
  }

  function escapeHtml(text) {
    return String(text)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;");
  }

  /**
   * Konvertiert Klartext / Stichpunkte (- ...) in das FISASP-HTML-Format
   * (<p>...</p> und <ul><li><p>...</p></li></ul>).
   */
  function formatDescriptionAsHtml(title, description) {
    const cleanTitle = (title || "").trim();
    const cleanDesc = (description || "").trim();

    const parts = [];
    if (cleanTitle) {
      parts.push(`<p>${escapeHtml(cleanTitle)}</p>`);
    }

    if (cleanDesc) {
      const lines = cleanDesc
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean);

      let listBuffer = [];
      const flushList = () => {
        if (listBuffer.length > 0) {
          const items = listBuffer
            .map((item) => `<li><p>${escapeHtml(item)}</p></li>`)
            .join("");
          parts.push(`<ul>${items}</ul>`);
          listBuffer = [];
        }
      };

      lines.forEach((line) => {
        if (/^[-*•]\s+/.test(line)) {
          listBuffer.push(line.replace(/^[-*•]\s+/, "").trim());
        } else {
          flushList();
          parts.push(`<p>${escapeHtml(line)}</p>`);
        }
      });
      flushList();
    }

    return parts.join("") || "<p></p>";
  }

  /**
   * Wandelt FISASP-HTML (<p>, <ul><li><p>) beim JSON-Import wieder in Klartext/Stichpunkte um.
   */
  function htmlToEditorText(html) {
    if (!html) return { title: "", description: "" };
    const doc = new DOMParser().parseFromString(String(html), "text/html");
    const lines = [];

    doc.body.childNodes.forEach((node) => {
      if (node.nodeType === Node.ELEMENT_NODE) {
        const tag = node.tagName.toLowerCase();
        if (tag === "ul" || tag === "ol") {
          node.querySelectorAll("li").forEach((li) => {
            const t = li.textContent.trim();
            if (t) lines.push(`- ${t}`);
          });
        } else {
          const t = node.textContent.trim();
          if (t) lines.push(t);
        }
      } else if (node.nodeType === Node.TEXT_NODE) {
        const t = node.textContent.trim();
        if (t) lines.push(t);
      }
    });

    if (lines.length === 0) return { title: "", description: "" };
    if (lines.length === 1 && !lines[0].startsWith("- ")) {
      return { title: lines[0], description: "" };
    }
    if (!lines[0].startsWith("- ")) {
      return { title: lines[0], description: lines.slice(1).join("\n") };
    }
    return { title: "", description: lines.join("\n") };
  }

  function getActionTimeSlots(action) {
    if (Array.isArray(action.timeSlots) && action.timeSlots.length > 0) {
      return action.timeSlots;
    }
    return [
      {
        startTime: action.startTime || "08:00",
        endTime: action.endTime || "16:30",
      },
    ];
  }

  /**
   * Berechnet die Netto-Dauer einer Aktion (über alle Zeitslots) und zieht
   * automatisch eine bis zu 60-minütige Mittagspause im Zeitfenster 12:00–13:00 Uhr ab.
   */
  function calculateActionDuration(action) {
    const slots = getActionTimeSlots(action);
    let totalNetMinutes = 0;
    let totalLunchDeducted = 0;

    for (const slot of slots) {
      const startMin = parseTimeToMinutes(slot.startTime);
      const endMin = parseTimeToMinutes(slot.endTime);

      if (startMin === null || endMin === null) {
        continue;
      }

      if (endMin < startMin) {
        return {
          valid: false,
          minutes: 0,
          hoursDecimal: 0,
          formatted: "00:00",
          lunchDeductedMinutes: 0,
          warning: "Endzeit liegt vor der Startzeit.",
        };
      }

      const grossMinutes = endMin - startMin;
      const overlapStart = Math.max(startMin, LUNCH_START_MIN);
      const overlapEnd = Math.min(endMin, LUNCH_END_MIN);
      const lunchDeducted = Math.max(0, overlapEnd - overlapStart);
      const netMinutes = Math.max(0, grossMinutes - lunchDeducted);

      totalNetMinutes += netMinutes;
      totalLunchDeducted += lunchDeducted;
    }

    const hoursDecimal = Math.round((totalNetMinutes / 60) * 100) / 100;

    return {
      valid: true,
      minutes: totalNetMinutes,
      hoursDecimal,
      formatted: formatMinutesAsHHMM(totalNetMinutes),
      lunchDeductedMinutes: totalLunchDeducted,
      warning: "",
    };
  }

  function createDefaultAction(
    startTime = "08:00",
    endTime = "16:30",
    defaultCategory = "Betrieb"
  ) {
    return {
      id: makeId(),
      title: "",
      category: defaultCategory,
      subject: 13,
      startTime,
      endTime,
      timeSlots: [{ startTime, endTime }],
      description: "",
    };
  }

  function createDay(dateStr, actions = null) {
    const fallback = toIsoDate(getNextWorkday(new Date()));
    return {
      id: makeId(),
      date: dateStr || fallback,
      actions: actions && actions.length ? actions : [createDefaultAction()],
    };
  }

  function buildWeekDays(startIso) {
    const rawBase = startIso ? new Date(`${startIso}T00:00:00`) : getMondayOfWeek();
    const base = getMondayOfWeek(
      Number.isNaN(rawBase.getTime()) ? new Date() : rawBase
    );
    const list = [];
    for (let i = 0; i < 5; i += 1) {
      const d = new Date(base);
      d.setDate(base.getDate() + i);
      list.push(createDay(toIsoDate(d)));
    }
    return list;
  }

  function createInitialState() {
    const monday = getMondayOfWeek();
    const friday = new Date(monday);
    friday.setDate(monday.getDate() + 4);

    return {
      meta: {
        traineeName: "",
        profession: "",
        weekType: "FIRMA",
        trainingYear: "1",
        calendarWeek: String(getIsoWeek(monday)),
        weekStart: toIsoDate(monday),
        weekEnd: toIsoDate(friday),
      },
      days: buildWeekDays(toIsoDate(monday)),
    };
  }

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && Array.isArray(parsed.days)) {
          if (parsed.meta && parsed.meta.weekType === "BETRIEB") {
            parsed.meta.weekType = "FIRMA";
          }
          return parsed;
        }
      }
      for (const oldKey of LEGACY_KEYS) {
        const oldRaw = localStorage.getItem(oldKey);
        if (oldRaw) {
          const oldParsed = JSON.parse(oldRaw);
          if (oldParsed && Array.isArray(oldParsed.days)) {
            return {
              meta: {
                ...createInitialState().meta,
                ...(oldParsed.meta || {}),
              },
              days: oldParsed.days,
            };
          }
        }
      }
      return createInitialState();
    } catch {
      return createInitialState();
    }
  }

  let state = loadState();

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      els.saveStatus.textContent = "Automatisch gespeichert";
    } catch {
      els.saveStatus.textContent = "Speichern im Browser nicht möglich";
    }
  }

  function getDayKey(dateStr) {
    if (!dateStr) return "MO";
    const parsed = new Date(`${dateStr}T00:00:00`);
    if (Number.isNaN(parsed.getTime())) return "MO";
    return DAY_KEYS[parsed.getDay()];
  }

  function getWeekdayShort(dateStr) {
    if (!dateStr) return "—";
    const parsed = new Date(`${dateStr}T00:00:00`);
    if (Number.isNaN(parsed.getTime())) return "—";
    return WEEKDAYS_SHORT[parsed.getDay()];
  }

  function computeSummaryTotals() {
    let totalMinutes = 0;
    let totalActions = 0;
    state.days.forEach((day) => {
      day.actions.forEach((action) => {
        totalMinutes += calculateActionDuration(action).minutes;
        totalActions += 1;
      });
    });
    const totalHoursDecimal = Math.round((totalMinutes / 60) * 100) / 100;
    return {
      totalMinutes,
      totalHoursDecimal,
      totalHoursFormatted: formatMinutesAsHHMM(totalMinutes),
      totalDays: state.days.length,
      totalActions,
    };
  }

  /**
   * Baut exakt das Berichtsheft_FISASP JSON-Format mit MO..SO,
   * work_entries & school_subjects (ohne Pausen-Felder).
   */
  function buildExportPayload() {
    const entries = {};
    EXPORT_DAY_ORDER.forEach((key) => {
      entries[key] = {
        work_entries: [],
        school_subjects: [],
      };
    });

    let nextId = 1;
    const isSchoolWeek = state.meta.weekType === "SCHULE";

    state.days.forEach((day) => {
      const dayKey = getDayKey(day.date);
      if (!entries[dayKey] || dayKey === "SA" || dayKey === "SO") {
        return;
      }

      day.actions.forEach((action) => {
        const calc = calculateActionDuration(action);
        const hoursStr = calc.hoursDecimal.toFixed(2);
        const htmlContent = formatDescriptionAsHtml(
          action.title,
          action.description
        );
        const isSchoolAction =
          isSchoolWeek || action.category === "Berufsschule";

        if (isSchoolAction) {
          entries[dayKey].school_subjects.push({
            id: nextId++,
            subject: Math.max(1, Number(action.subject) || 13),
            topic_description: htmlContent,
            hours: hoursStr,
          });
        } else {
          entries[dayKey].work_entries.push({
            id: nextId++,
            ticket_name: (action.title || "").trim(),
            description: formatDescriptionAsHtml("", action.description),
            hours: hoursStr,
          });
        }
      });
    });

    return {
      app: "Berichtsheft_FISASP",
      version: "1.0",
      week_type: state.meta.weekType || "FIRMA",
      entries,
    };
  }

  function updateSummaryAndPreview() {
    const totals = computeSummaryTotals();
    els.totalHoursDecimal.textContent = `${formatDecimalDE(
      totals.totalHoursDecimal
    )} Std.`;
    if (els.weeklyProgressFill && els.weeklyProgressLabel) {
      const pct = Math.min(
        100,
        Math.round((totals.totalHoursDecimal / WEEKLY_TARGET_HOURS) * 100)
      );
      els.weeklyProgressFill.style.width = `${pct}%`;
      els.weeklyProgressLabel.textContent = `${pct} % von ${formatDecimalDE(
        WEEKLY_TARGET_HOURS
      )} Std.`;
    }
    els.totalHoursFormatted.textContent = `${totals.totalHoursFormatted} h`;
    els.totalEntries.textContent = `${totals.totalActions} / ${totals.totalDays}`;

    const payload = buildExportPayload();
    els.jsonPreview.textContent = JSON.stringify(payload, null, 2);
  }

  function updateDayTotalsUI(dayEl, day) {
    const weekdayEl = dayEl.querySelector('[data-role="weekday"]');
    const decimalEl = dayEl.querySelector('[data-role="dayTotalDecimal"]');
    const hhmmEl = dayEl.querySelector('[data-role="dayTotalHhmm"]');

    weekdayEl.textContent = getWeekdayShort(day.date);

    let dayMinutes = 0;
    day.actions.forEach((action) => {
      dayMinutes += calculateActionDuration(action).minutes;
    });

    const dayDecimal = Math.round((dayMinutes / 60) * 100) / 100;
    decimalEl.textContent = `${formatDecimalDE(dayDecimal)} Std.`;
    hhmmEl.textContent = `${formatMinutesAsHHMM(dayMinutes)} h`;
  }

  function updateActionCalculationUI(rowEl, action) {
    const hoursBox = rowEl.querySelector('[data-role="hoursDisplay"]');
    const decimalEl = hoursBox.querySelector(".hours-decimal");
    const hhmmEl = hoursBox.querySelector(".hours-hhmm");
    const lunchNoteEl = rowEl.querySelector('[data-role="lunchNote"]');
    const warningEl = rowEl.querySelector('[data-role="warning"]');

    const calc = calculateActionDuration(action);
    decimalEl.textContent = `${formatDecimalDE(calc.hoursDecimal)} Std.`;
    hhmmEl.textContent = `${calc.formatted} h`;

    if (calc.valid && calc.lunchDeductedMinutes > 0) {
      lunchNoteEl.textContent = `-${calc.lunchDeductedMinutes} Min. Mittagspause`;
      lunchNoteEl.hidden = false;
    } else {
      lunchNoteEl.textContent = "";
      lunchNoteEl.hidden = true;
    }

    hoursBox.classList.toggle("is-invalid", !calc.valid);
    if (!calc.valid && calc.warning) {
      warningEl.textContent = calc.warning;
      warningEl.hidden = false;
    } else {
      warningEl.textContent = "";
      warningEl.hidden = true;
    }
  }

  function improveLocally(action) {
    const rawTitle = (action.title || "").trim();
    const rawDesc = (action.description || "").trim();
    const category = action.category || "Betrieb";

    const capitalizeFirst = (txt) =>
      txt ? txt.charAt(0).toUpperCase() + txt.slice(1) : "";

    let improvedTitle = rawTitle;
    let improvedDesc = rawDesc;

    if (!improvedTitle && improvedDesc) {
      const firstSentence = improvedDesc.split(/[.!?\n]/)[0].trim();
      improvedTitle = capitalizeFirst(
        firstSentence.length > 52 ? `${firstSentence.slice(0, 49)}...` : firstSentence
      );
    } else if (improvedTitle) {
      improvedTitle = capitalizeFirst(improvedTitle.replace(/[.]+$/, ""));
    } else {
      improvedTitle =
        category === "Berufsschule"
          ? "Teilnahme am Berufsschulunterricht"
          : "Bearbeitung betrieblicher Aufgaben";
    }

    if (!improvedDesc) {
      if (category === "Berufsschule") {
        improvedDesc = [
          `- Teilnahme am Unterricht zum Thema „${improvedTitle}“`,
          "- Mitschriften und Fachbegriffe strukturiert dokumentiert",
          "- Übungsaufgaben bearbeitet und nachbereitet",
        ].join("\n");
      } else {
        improvedDesc = [
          `- Einarbeitung und Umsetzung von „${improvedTitle}“`,
          `- Abstimmung und Prüfung im Bereich ${category}`,
          "- Ergebnisse und nächste Schritte dokumentiert",
        ].join("\n");
      }
    } else {
      const normalized = improvedDesc
        .replace(/\r\n/g, "\n")
        .replace(/([.!?])\s+/g, "$1\n")
        .replace(/;\s+/g, "\n")
        .replace(
          /,\s*(?:und\s+)?(?:danach|anschließend|außerdem|zudem|zusätzlich|darüber hinaus|des Weiteren|schließlich)\s+/gi,
          "\n"
        )
        .replace(
          /\s+(?:und\s+danach|und\s+anschließend|und\s+außerdem|sowie)\s+/gi,
          "\n"
        );

      const rawLines = normalized
        .split(/\n+/)
        .flatMap((line) => {
          const trimmed = line.trim();
          if (!trimmed) return [];
          const parts = trimmed.split(/\s+und\s+(?=[A-Za-zÄÖÜäöüß]{3,})/);
          return parts.length > 1 && parts.every((p) => p.trim().split(/\s+/).length >= 3)
            ? parts
            : [trimmed];
        });

      const bullets = rawLines
        .map((seg) =>
          seg
            .replace(/^[-*•]\s*/, "")
            .replace(
              /^(?:ich habe(?:\s+heute)?|heute habe ich|danach habe ich|außerdem habe ich|anschließend habe ich|danach|außerdem|anschließend|und)\s+/i,
              ""
            )
            .replace(/[.]+$/, "")
            .trim()
        )
        .filter(Boolean)
        .map((clean) => `- ${capitalizeFirst(clean)}`);

      improvedDesc = bullets.join("\n");
    }

    return { title: improvedTitle, description: improvedDesc };
  }

  async function improveWithGeminiApi(action, apiKey) {
    const prompt = [
      "Du bist ein Assistent für deutsche Ausbildungsnachweise (IHK-Berichtsheft).",
      "Verbessere die Überschrift und die Tätigkeitsbeschreibung so, dass sie klar, sachlich, professionell und grammatikalisch korrekt im Berichtsheft-Stil klingen.",
      "WICHTIG: Formatiere die Tätigkeitsbeschreibung (description) IMMER als prägnante Stichpunkte (jeweils mit '- ' am Zeilenanfang, durch '\\n' getrennt), auch wenn die Eingabe ein Fließtext ist.",
      "Antworte ausschließlich als valides JSON-Objekt mit genau zwei Feldern: {\"title\": \"...\", \"description\": \"...\"}.",
      `Bereich: ${action.category || "Betrieb"}`,
      `Aktuelle Überschrift: ${action.title || "(leer)"}`,
      `Aktuelle Beschreibung: ${action.description || "(leer)"}`,
    ].join("\n");

    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(
        apiKey
      )}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: {
            temperature: 0.4,
            responseMimeType: "application/json",
          },
        }),
      }
    );

    if (!response.ok) {
      throw new Error(`API-Fehler (${response.status})`);
    }

    const data = await response.json();
    const rawText =
      data?.candidates?.[0]?.content?.parts?.[0]?.text || "";
    const parsed = JSON.parse(rawText);

    if (!parsed || typeof parsed.description !== "string") {
      throw new Error("Unerwartete KI-Antwort");
    }

    return {
      title: (parsed.title || action.title || "").trim(),
      description: parsed.description.trim(),
    };
  }

  async function handleImproveAction(action, rowEl, buttonEl) {
    const apiKey = (els.geminiApiKey.value || "").trim();
    const originalLabel = buttonEl.textContent;
    buttonEl.disabled = true;
    buttonEl.textContent = "Wird verbessert...";

    try {
      let result;
      let usedExternalAi = false;

      if (apiKey) {
        try {
          result = await improveWithGeminiApi(action, apiKey);
          usedExternalAi = true;
        } catch {
          result = improveLocally(action);
          showToast("KI-API nicht erreichbar – lokale Optimierung angewendet.");
        }
      } else {
        result = improveLocally(action);
      }

      action.title = result.title;
      action.description = result.description;

      const titleInput = rowEl.querySelector('[data-field="title"]');
      const descInput = rowEl.querySelector('[data-field="description"]');
      if (titleInput) titleInput.value = action.title;
      if (descInput) descInput.value = action.description;

      saveState();
      updateSummaryAndPreview();

      if (usedExternalAi) {
        showToast("Eintrag mit Gemini KI verbessert.");
      } else if (!apiKey) {
        showToast("Eintrag in Stichpunkte optimiert.");
      }
    } finally {
      buttonEl.disabled = false;
      buttonEl.textContent = originalLabel;
    }
  }

  async function handleImproveAllActions() {
    const btn = els.improveAllAiBtn;
    if (!btn) return;

    const allActions = [];
    state.days.forEach((day) => {
      day.actions.forEach((action) => allActions.push(action));
    });

    if (allActions.length === 0) {
      showToast("Keine Einträge zum Verbessern vorhanden.");
      return;
    }

    const apiKey = (els.geminiApiKey.value || "").trim();
    const originalLabel = btn.textContent;
    btn.disabled = true;

    let count = 0;
    try {
      for (const action of allActions) {
        count += 1;
        btn.textContent = `Wird verbessert (${count}/${allActions.length})...`;

        let result;
        if (apiKey) {
          try {
            result = await improveWithGeminiApi(action, apiKey);
          } catch {
            result = improveLocally(action);
          }
        } else {
          result = improveLocally(action);
        }

        action.title = result.title;
        action.description = result.description;
      }

      saveState();
      renderDays();
      updateSummaryAndPreview();
      showToast(`Alle ${allActions.length} Einträge in Stichpunkte optimiert.`);
    } finally {
      btn.disabled = false;
      btn.textContent = originalLabel;
    }
  }

  function addActionToDay(dayId, focusNewTitle = false) {
    const day = state.days.find((d) => d.id === dayId);
    if (!day) return;

    const lastAction = day.actions[day.actions.length - 1];
    const nextStart = lastAction && lastAction.endTime ? lastAction.endTime : "08:00";
    const defaultCategory =
      state.meta.weekType === "SCHULE" ? "Berufsschule" : "Betrieb";
    const newAction = createDefaultAction(nextStart, nextStart, defaultCategory);
    day.actions.push(newAction);

    saveState();
    renderDays();
    updateSummaryAndPreview();

    if (focusNewTitle) {
      const targetRow = els.daysList.querySelector(
        `[data-action-id="${newAction.id}"]`
      );
      const titleInput = targetRow?.querySelector('[data-field="title"]');
      if (titleInput) {
        titleInput.focus();
        targetRow.scrollIntoView({ behavior: "smooth", block: "nearest" });
      }
    }
  }

  function renderDays() {
    els.daysList.innerHTML = "";

    state.days.forEach((day) => {
      const dayFragment = els.dayTemplate.content.cloneNode(true);
      const dayEl = dayFragment.querySelector(".day-group");
      dayEl.dataset.dayId = day.id;

      const dayDateInput = dayEl.querySelector('[data-role="dayDate"]');
      const dayEntriesEl = dayEl.querySelector('[data-role="dayEntries"]');
      const toggleDayBtn = dayEl.querySelector('[data-action="toggle-day"]');
      const addActionBtn = dayEl.querySelector('[data-action="add-action"]');
      const addActionBottomBtn = dayEl.querySelector(
        '[data-action="add-action-bottom"]'
      );
      const removeDayBtn = dayEl.querySelector('[data-action="remove-day"]');

      const isCollapsed = day.collapsed !== false;
      day.collapsed = isCollapsed;
      dayEl.classList.toggle("is-collapsed", isCollapsed);
      if (toggleDayBtn) {
        toggleDayBtn.setAttribute("aria-expanded", String(!isCollapsed));
        toggleDayBtn.addEventListener("click", () => {
          const willOpen = day.collapsed !== false;
          state.days.forEach((d) => {
            d.collapsed = willOpen ? d.id !== day.id : true;
          });
          saveState();
          renderDays();
        });
      }

      dayDateInput.value = day.date || "";
      dayDateInput.addEventListener("input", () => {
        if (dayDateInput.value) {
          const picked = new Date(`${dayDateInput.value}T00:00:00`);
          if (
            !Number.isNaN(picked.getTime()) &&
            (picked.getDay() === 0 || picked.getDay() === 6)
          ) {
            const workday = getNextWorkday(picked);
            dayDateInput.value = toIsoDate(workday);
            showToast(
              "Nur Montag bis Freitag erlaubt – auf nächsten Werktag verschoben."
            );
          }
        }
        day.date = dayDateInput.value;
        updateDayTotalsUI(dayEl, day);
        saveState();
        updateSummaryAndPreview();
      });

      addActionBtn.addEventListener("click", () => addActionToDay(day.id, true));
      if (addActionBottomBtn) {
        addActionBottomBtn.addEventListener("click", () =>
          addActionToDay(day.id, true)
        );
      }

      removeDayBtn.addEventListener("click", () => {
        state.days = state.days.filter((d) => d.id !== day.id);
        saveState();
        renderDays();
        updateSummaryAndPreview();
      });

      day.actions.forEach((action) => {
        const entryFragment = els.entryTemplate.content.cloneNode(true);
        const rowEl = entryFragment.querySelector(".entry-row");
        rowEl.dataset.actionId = action.id;

        const subjectField = rowEl.querySelector(".field-subject");
        if (subjectField) {
          subjectField.hidden = state.meta.weekType !== "SCHULE";
        }

        action.timeSlots = getActionTimeSlots(action);
        const timeSlotsContainer = rowEl.querySelector(
          '[data-role="timeSlotsContainer"]'
        );
        const addSlotBtn = rowEl.querySelector('[data-action="add-timeslot"]');

        const renderTimeSlots = () => {
          timeSlotsContainer.innerHTML = "";
          action.timeSlots.forEach((slot, slotIdx) => {
            const slotRow = document.createElement("div");
            slotRow.className = "time-slot-row";

            const startField = document.createElement("div");
            startField.className = "field";
            const startLabel = document.createElement("label");
            startLabel.textContent =
              action.timeSlots.length > 1
                ? `Startzeit ${slotIdx + 1}`
                : "Startzeit";
            const startInput = document.createElement("input");
            startInput.type = "time";
            startInput.value = slot.startTime || "";
            startInput.addEventListener("input", () => {
              slot.startTime = startInput.value;
              if (slotIdx === 0) action.startTime = slot.startTime;
              updateActionCalculationUI(rowEl, action);
              updateDayTotalsUI(dayEl, day);
              saveState();
              updateSummaryAndPreview();
            });
            startField.append(startLabel, startInput);

            const endField = document.createElement("div");
            endField.className = "field";
            const endLabel = document.createElement("label");
            endLabel.textContent =
              action.timeSlots.length > 1
                ? `Endzeit ${slotIdx + 1}`
                : "Endzeit";
            const endInput = document.createElement("input");
            endInput.type = "time";
            endInput.value = slot.endTime || "";
            endInput.addEventListener("input", () => {
              slot.endTime = endInput.value;
              if (slotIdx === action.timeSlots.length - 1) {
                action.endTime = slot.endTime;
              }
              updateActionCalculationUI(rowEl, action);
              updateDayTotalsUI(dayEl, day);
              saveState();
              updateSummaryAndPreview();
            });
            endField.append(endLabel, endInput);

            slotRow.append(startField, endField);

            if (action.timeSlots.length > 1) {
              const removeSlotBtn = document.createElement("button");
              removeSlotBtn.type = "button";
              removeSlotBtn.className = "btn-icon remove-btn";
              removeSlotBtn.title = "Zeitslot entfernen";
              removeSlotBtn.setAttribute("aria-label", "Zeitslot entfernen");
              removeSlotBtn.innerHTML = "&times;";
              removeSlotBtn.addEventListener("click", () => {
                action.timeSlots.splice(slotIdx, 1);
                action.startTime = action.timeSlots[0]?.startTime || "";
                action.endTime =
                  action.timeSlots[action.timeSlots.length - 1]?.endTime || "";
                renderTimeSlots();
                updateActionCalculationUI(rowEl, action);
                updateDayTotalsUI(dayEl, day);
                saveState();
                updateSummaryAndPreview();
              });
              slotRow.appendChild(removeSlotBtn);
            }

            timeSlotsContainer.appendChild(slotRow);
          });
        };

        renderTimeSlots();

        if (addSlotBtn) {
          addSlotBtn.addEventListener("click", () => {
            const lastSlot = action.timeSlots[action.timeSlots.length - 1];
            const nextStart = lastSlot && lastSlot.endTime ? lastSlot.endTime : "09:00";
            action.timeSlots.push({ startTime: nextStart, endTime: "" });
            renderTimeSlots();
            saveState();
            const inputs = timeSlotsContainer.querySelectorAll('input[type="time"]');
            if (inputs.length >= 2) {
              inputs[inputs.length - 1].focus();
            }
          });
        }

        const fields = rowEl.querySelectorAll("[data-field]");
        fields.forEach((input) => {
          const key = input.dataset.field;
          input.value = action[key] ?? "";

          input.addEventListener("input", () => {
            action[key] =
              key === "subject" ? Math.max(1, Number(input.value) || 1) : input.value;
            updateActionCalculationUI(rowEl, action);
            updateDayTotalsUI(dayEl, day);
            saveState();
            updateSummaryAndPreview();
          });
        });

        const improveBtn = rowEl.querySelector('[data-action="improve-ai"]');
        improveBtn.addEventListener("click", () => {
          handleImproveAction(action, rowEl, improveBtn);
        });

        const removeBtn = rowEl.querySelector('[data-action="remove"]');
        removeBtn.addEventListener("click", () => {
          day.actions = day.actions.filter((a) => a.id !== action.id);
          if (day.actions.length === 0) {
            state.days = state.days.filter((d) => d.id !== day.id);
          }
          saveState();
          renderDays();
          updateSummaryAndPreview();
        });

        updateActionCalculationUI(rowEl, action);
        dayEntriesEl.appendChild(entryFragment);
      });

      updateDayTotalsUI(dayEl, day);
      els.daysList.appendChild(dayFragment);
    });
  }

  function renderMeta() {
    els.traineeName.value = state.meta.traineeName || "";
    els.profession.value = state.meta.profession || "";
    els.weekType.value = state.meta.weekType || "FIRMA";
    els.trainingYear.value = state.meta.trainingYear || "1";
    els.calendarWeek.value = state.meta.calendarWeek || "";
    els.weekStart.value = state.meta.weekStart || "";
    els.weekEnd.value = state.meta.weekEnd || "";
  }

  function bindMetaEvents() {
    const mapping = [
      ["traineeName", els.traineeName],
      ["profession", els.profession],
      ["weekType", els.weekType],
      ["trainingYear", els.trainingYear],
      ["calendarWeek", els.calendarWeek],
      ["weekStart", els.weekStart],
      ["weekEnd", els.weekEnd],
    ];

    mapping.forEach(([key, el]) => {
      el.addEventListener("input", () => {
        state.meta[key] = el.value;
        if (key === "weekStart" && el.value) {
          const startDate = new Date(`${el.value}T00:00:00`);
          if (!Number.isNaN(startDate.getTime())) {
            state.meta.calendarWeek = String(getIsoWeek(startDate));
            els.calendarWeek.value = state.meta.calendarWeek;
          }
        }
        if (key === "weekType") {
          renderDays();
        }
        saveState();
        updateSummaryAndPreview();
      });
    });
  }

  function exportJsonFile() {
    const payload = buildExportPayload();
    const jsonText = JSON.stringify(payload, null, 2);
    const blob = new Blob([jsonText], { type: "application/json;charset=utf-8" });
    const url = URL.createObjectURL(blob);

    const kwPart = state.meta.calendarWeek
      ? `kw${String(state.meta.calendarWeek).padStart(2, "0")}`
      : "aktuell";
    const yearPart = state.meta.weekStart
      ? state.meta.weekStart.slice(0, 4)
      : String(new Date().getFullYear());

    const link = document.createElement("a");
    link.href = url;
    link.download = `berichtsheft-${kwPart}-${yearPart}.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    showToast("JSON-Datei wurde exportiert.");
  }

  async function copyJsonToClipboard() {
    const payload = buildExportPayload();
    const jsonText = JSON.stringify(payload, null, 2);
    try {
      await navigator.clipboard.writeText(jsonText);
      showToast("JSON in Zwischenablage kopiert.");
    } catch {
      showToast("Kopieren fehlgeschlagen. Bitte JSON-Vorschau manuell kopieren.");
    }
  }

  function hoursToEndTime(startTime, hoursFloat) {
    const startMin = parseTimeToMinutes(startTime) ?? 8 * 60;
    const netMin = Math.max(0, Math.round(hoursFloat * 60));
    let endMin = startMin + netMin;
    // Falls die Spanne über 12:00-13:00 läuft, die automatische Mittagspause berücksichtigen
    if (startMin < LUNCH_END_MIN && endMin > LUNCH_START_MIN) {
      const potentialOverlap = Math.min(endMin + 60, LUNCH_END_MIN) - Math.max(startMin, LUNCH_START_MIN);
      endMin += Math.max(0, potentialOverlap);
    }
    return formatMinutesAsHHMM(Math.min(endMin, 23 * 60 + 59));
  }

  function importJsonFile(event) {
    const file = event.target.files && event.target.files[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = () => {
      try {
        const data = JSON.parse(String(reader.result));
        if (!data || !data.entries || typeof data.entries !== "object") {
          throw new Error("Ungültiges Berichtsheft_FISASP JSON-Format.");
        }

        const monday = state.meta.weekStart
          ? getMondayOfWeek(new Date(`${state.meta.weekStart}T00:00:00`))
          : getMondayOfWeek();

        const dayOffsets = { MO: 0, DI: 1, MI: 2, DO: 3, FR: 4 };
        const importedDays = [];

        ["MO", "DI", "MI", "DO", "FR"].forEach((key) => {
          const dayObj = data.entries[key];
          if (!dayObj) return;

          const d = new Date(monday);
          d.setDate(monday.getDate() + dayOffsets[key]);
          const dateIso = toIsoDate(d);

          const actions = [];
          let currentStart = "08:00";

          (dayObj.work_entries || []).forEach((w) => {
            const parsedText = htmlToEditorText(w.description || w.topic_description || "");
            const hrs = parseFloat(w.hours) || 0;
            const endTime = hoursToEndTime(currentStart, hrs);
            actions.push({
              id: makeId(),
              title: w.ticket_name || w.title || parsedText.title,
              category: "Betrieb",
              subject: 13,
              startTime: currentStart,
              endTime,
              description: parsedText.description,
            });
            currentStart = endTime;
          });

          (dayObj.school_subjects || []).forEach((s) => {
            const parsedText = htmlToEditorText(s.topic_description || "");
            const hrs = parseFloat(s.hours) || 0;
            const endTime = hoursToEndTime(currentStart, hrs);
            actions.push({
              id: makeId(),
              title: parsedText.title,
              category: "Berufsschule",
              subject: Number(s.subject) || 13,
              startTime: currentStart,
              endTime,
              description: parsedText.description,
            });
            currentStart = endTime;
          });

          if (actions.length > 0) {
            importedDays.push(createDay(dateIso, actions));
          }
        });

        state.meta.weekType =
          data.week_type === "BETRIEB" ? "FIRMA" : (data.week_type || "FIRMA");
        if (importedDays.length > 0) {
          state.days = importedDays;
        }

        saveState();
        renderMeta();
        renderDays();
        updateSummaryAndPreview();
        showToast("JSON-Datei erfolgreich importiert.");
      } catch (err) {
        showToast(`Import fehlgeschlagen: ${err.message}`);
      } finally {
        els.importJsonInput.value = "";
      }
    };
    reader.readAsText(file);
  }

  function init() {
    try {
      els.geminiApiKey.value = localStorage.getItem(API_KEY_STORAGE) || "";
    } catch {
      els.geminiApiKey.value = "";
    }

    els.geminiApiKey.addEventListener("input", () => {
      try {
        localStorage.setItem(API_KEY_STORAGE, els.geminiApiKey.value.trim());
      } catch {
        // Ignorieren, falls localStorage blockiert ist
      }
    });

    els.toggleAiSettingsBtn.addEventListener("click", () => {
      els.aiSettingsPanel.hidden = !els.aiSettingsPanel.hidden;
    });

    const applyTheme = (theme) => {
      document.documentElement.dataset.theme = theme;
      if (els.themeToggleBtn) {
        els.themeToggleBtn.textContent = theme === "dark" ? "☀️" : "🌙";
      }
    };

    try {
      const savedTheme = localStorage.getItem(THEME_STORAGE) || "light";
      applyTheme(savedTheme);
    } catch {
      applyTheme("light");
    }

    if (els.themeToggleBtn) {
      els.themeToggleBtn.addEventListener("click", () => {
        const nextTheme =
          document.documentElement.dataset.theme === "dark" ? "light" : "dark";
        applyTheme(nextTheme);
        try {
          localStorage.setItem(THEME_STORAGE, nextTheme);
        } catch {
          // Ignorieren
        }
      });
    }

    // Tastenkombination Strg + Enter (bzw. Cmd + Enter) zum schnellen Hinzufügen einer Aktion
    document.addEventListener("keydown", (event) => {
      if ((event.ctrlKey || event.metaKey) && event.key === "Enter") {
        event.preventDefault();
        const activeDayEl = document.activeElement?.closest?.(".day-group");
        const targetDayId =
          activeDayEl?.dataset?.dayId ||
          state.days[state.days.length - 1]?.id;
        if (targetDayId) {
          addActionToDay(targetDayId, true);
          showToast("Neue Aktion hinzugefügt (Strg + Enter).");
        }
      }
    });

    renderMeta();
    renderDays();
    updateSummaryAndPreview();
    bindMetaEvents();

    els.addDayBtn.addEventListener("click", () => {
      const lastDay = state.days[state.days.length - 1];
      let nextDateObj = new Date();
      if (lastDay && lastDay.date) {
        const d = new Date(`${lastDay.date}T00:00:00`);
        if (!Number.isNaN(d.getTime())) {
          d.setDate(d.getDate() + 1);
          nextDateObj = d;
        }
      }
      const nextWorkday = getNextWorkday(nextDateObj);
      state.days.push(createDay(toIsoDate(nextWorkday)));
      saveState();
      renderDays();
      updateSummaryAndPreview();
    });

    els.fillWeekBtn.addEventListener("click", () => {
      const rawStart = state.meta.weekStart
        ? new Date(`${state.meta.weekStart}T00:00:00`)
        : new Date();
      const monday = getMondayOfWeek(
        Number.isNaN(rawStart.getTime()) ? new Date() : rawStart
      );
      const friday = new Date(monday);
      friday.setDate(monday.getDate() + 4);

      state.meta.weekStart = toIsoDate(monday);
      state.meta.weekEnd = toIsoDate(friday);
      state.meta.calendarWeek = String(getIsoWeek(monday));
      state.days = buildWeekDays(state.meta.weekStart);

      saveState();
      renderMeta();
      renderDays();
      updateSummaryAndPreview();
      showToast("Mo–Fr Vorlage angelegt.");
    });

    els.exportJsonBtn.addEventListener("click", exportJsonFile);
    els.copyJsonBtn.addEventListener("click", copyJsonToClipboard);
    els.importJsonInput.addEventListener("change", importJsonFile);
    if (els.improveAllAiBtn) {
      els.improveAllAiBtn.addEventListener("click", handleImproveAllActions);
    }

    els.resetAllBtn.addEventListener("click", () => {
      state = createInitialState();
      saveState();
      renderMeta();
      renderDays();
      updateSummaryAndPreview();
      showToast("Alle Daten zurückgesetzt.");
    });
  }

  function initNotebook() {
    const NOTES_KEY = "berichtsheft_notebook_notes_v1";
    const toggleBtn = document.getElementById("notebookToggleBtn");
    const closeBtn = document.getElementById("notebookCloseBtn");
    const backdrop = document.getElementById("notebookBackdrop");
    const drawer = document.getElementById("notebookDrawer");
    const newNoteBtn = document.getElementById("newNoteBtn");
    const searchInput = document.getElementById("noteSearchInput");
    const foldersList = document.getElementById("noteFoldersList");
    const notesList = document.getElementById("notesList");
    const form = document.getElementById("notebookForm");
    const titleInput = document.getElementById("noteTitleInput");
    const folderSelect = document.getElementById("noteFolderSelect");
    const pinBtn = document.getElementById("notePinBtn");
    const bodyInput = document.getElementById("noteBodyInput");
    const deleteBtn = document.getElementById("noteDeleteBtn");
    const transferBtn = document.getElementById("noteTransferBtn");

    if (!toggleBtn || !drawer || !form || !notesList) return;

    const FOLDERS = ["Alle", "Betrieb", "Berufsschule", "Übungen", "Allgemein"];
    let activeFolder = "Alle";
    let searchQuery = "";
    let activeNoteId = null;
    let draftPinned = false;

    let notes = [];
    try {
      const raw = localStorage.getItem(NOTES_KEY);
      notes = raw ? JSON.parse(raw) : [];
      if (!Array.isArray(notes)) notes = [];
    } catch {
      notes = [];
    }

    const saveNotes = () => {
      try {
        localStorage.setItem(NOTES_KEY, JSON.stringify(notes));
      } catch {
        // Ignore storage quota errors
      }
    };

    const updatePinBtnUI = (pinned) => {
      if (!pinBtn) return;
      pinBtn.classList.toggle("btn-primary", pinned);
      pinBtn.classList.toggle("btn-secondary", !pinned);
      pinBtn.textContent = pinned ? "📌 Angeheftet" : "📌 Anheften";
    };

    const loadNoteIntoEditor = (note) => {
      if (!note) {
        activeNoteId = null;
        titleInput.value = "";
        bodyInput.value = "";
        if (folderSelect) folderSelect.value = activeFolder === "Alle" ? "Betrieb" : activeFolder;
        draftPinned = false;
        updatePinBtnUI(false);
        if (deleteBtn) deleteBtn.hidden = true;
        return;
      }
      activeNoteId = note.id;
      titleInput.value = note.title || "";
      bodyInput.value = note.body || "";
      if (folderSelect) folderSelect.value = note.folder || "Allgemein";
      draftPinned = Boolean(note.pinned);
      updatePinBtnUI(draftPinned);
      if (deleteBtn) deleteBtn.hidden = false;
    };

    const openDrawer = () => {
      drawer.hidden = false;
      if (backdrop) backdrop.hidden = false;
      renderFolders();
      renderNotes();
      titleInput.focus();
    };

    const closeDrawer = () => {
      drawer.hidden = true;
      if (backdrop) backdrop.hidden = true;
    };

    const transferToReport = (title, body, folder) => {
      if (!state.days || state.days.length === 0) {
        state.days = buildWeekDays(state.meta.weekStart);
      }
      let targetDay = state.days.find((d) => d.collapsed === false);
      if (!targetDay) {
        targetDay = state.days[0];
      }
      state.days.forEach((d) => {
        d.collapsed = d.id !== targetDay.id;
      });

      const defaultCategory =
        folder === "Berufsschule" || state.meta.weekType === "SCHULE"
          ? "Berufsschule"
          : "Betrieb";
      const lastAction = targetDay.actions[targetDay.actions.length - 1];
      const nextStart =
        lastAction && lastAction.endTime ? lastAction.endTime : "08:00";

      const newAction = createDefaultAction(nextStart, "", defaultCategory);
      newAction.title = title || "";
      newAction.description = body || "";
      targetDay.actions.push(newAction);

      saveState();
      renderDays();
      updateSummaryAndPreview();
      closeDrawer();
      showToast("Notiz ins Berichtsheft übernommen.");
    };

    const renderFolders = () => {
      if (!foldersList) return;
      foldersList.innerHTML = "";
      FOLDERS.forEach((folder) => {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "note-folder-pill" + (activeFolder === folder ? " is-active" : "");
        btn.textContent = folder;
        btn.addEventListener("click", () => {
          activeFolder = folder;
          renderFolders();
          renderNotes();
        });
        foldersList.appendChild(btn);
      });
    };

    const renderNotes = () => {
      notesList.innerHTML = "";
      const q = searchQuery.trim().toLowerCase();
      const filtered = notes
        .filter((n) => activeFolder === "Alle" || (n.folder || "Allgemein") === activeFolder)
        .filter(
          (n) =>
            !q ||
            (n.title || "").toLowerCase().includes(q) ||
            (n.body || "").toLowerCase().includes(q)
        )
        .sort((a, b) => Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)));

      if (filtered.length === 0) {
        const empty = document.createElement("p");
        empty.className = "card-hint";
        empty.textContent = q
          ? "Keine passenden Notizen gefunden."
          : "Noch keine Notizen in diesem Ordner.";
        notesList.appendChild(empty);
        return;
      }

      filtered.forEach((note) => {
        const card = document.createElement("article");
        card.className = "note-card" + (note.id === activeNoteId ? " is-active" : "");

        const header = document.createElement("div");
        header.className = "note-card-header";

        const h3 = document.createElement("h3");
        h3.className = "note-card-title";
        h3.textContent = (note.pinned ? "📌 " : "") + (note.title || "Ohne Titel");

        const dateSpan = document.createElement("span");
        dateSpan.className = "note-card-date";
        dateSpan.textContent = `${note.folder || "Allgemein"} · ${note.createdAt || ""}`;

        header.append(h3);

        const body = document.createElement("p");
        body.className = "note-card-body";
        const preview = (note.body || "").trim();
        body.textContent = preview.length > 90 ? preview.slice(0, 90) + "…" : preview;

        card.append(header, dateSpan, body);
        card.addEventListener("click", () => {
          loadNoteIntoEditor(note);
          renderNotes();
        });
        notesList.appendChild(card);
      });
    };

    toggleBtn.addEventListener("click", openDrawer);
    if (closeBtn) closeBtn.addEventListener("click", closeDrawer);
    if (backdrop) backdrop.addEventListener("click", closeDrawer);

    if (newNoteBtn) {
      newNoteBtn.addEventListener("click", () => {
        loadNoteIntoEditor(null);
        renderNotes();
        titleInput.focus();
      });
    }

    if (searchInput) {
      searchInput.addEventListener("input", () => {
        searchQuery = searchInput.value;
        renderNotes();
      });
    }

    if (pinBtn) {
      pinBtn.addEventListener("click", () => {
        draftPinned = !draftPinned;
        updatePinBtnUI(draftPinned);
      });
    }

    if (deleteBtn) {
      deleteBtn.addEventListener("click", () => {
        if (!activeNoteId) return;
        notes = notes.filter((n) => n.id !== activeNoteId);
        saveNotes();
        loadNoteIntoEditor(null);
        renderNotes();
        showToast("Notiz gelöscht.");
      });
    }

    if (transferBtn) {
      transferBtn.addEventListener("click", () => {
        const title = titleInput.value.trim();
        const body = bodyInput.value.trim();
        if (!title && !body) {
          showToast("Bitte zuerst Titel oder Text eingeben.");
          return;
        }
        transferToReport(title, body, folderSelect ? folderSelect.value : "Betrieb");
      });
    }

    form.addEventListener("submit", (e) => {
      e.preventDefault();
      const title = titleInput.value.trim();
      const body = bodyInput.value.trim();
      if (!title && !body) return;

      const folder = folderSelect ? folderSelect.value : "Allgemein";
      const nowStr = new Date().toLocaleString("de-DE", {
        day: "2-digit",
        month: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
      });

      if (activeNoteId) {
        const existing = notes.find((n) => n.id === activeNoteId);
        if (existing) {
          existing.title = title || "Notiz";
          existing.body = body;
          existing.folder = folder;
          existing.pinned = draftPinned;
          existing.createdAt = nowStr;
        }
      } else {
        const newNote = {
          id: makeId(),
          title: title || "Notiz",
          body,
          folder,
          pinned: draftPinned,
          createdAt: nowStr,
        };
        notes.unshift(newNote);
        activeNoteId = newNote.id;
        if (deleteBtn) deleteBtn.hidden = false;
      }

      saveNotes();
      renderNotes();
      showToast("Notiz gespeichert.");
    });

    loadNoteIntoEditor(null);
    renderFolders();
    renderNotes();
  }

  initNotebook();
  init();
})();
