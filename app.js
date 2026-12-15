(function () {
  "use strict";

  const DATA = window.KUCHNIA_DATA;
  if (!DATA) return;

  const STORAGE_KEY = "kuchnia_state_v2";
  const VALID_VIEWS = ["calendar", "planner", "shopping", "movement", "knowledge"];

  const AISLE_ORDER = [
    "Mięso",
    "Nabiał i jaja",
    "Warzywa i świeże zioła",
    "Zamrażarka",
    "Suche, puszki i orzechy",
    "Sprawdź w domu"
  ];

  const MONTHS_PL_NOMINATIVE = [
    "Styczeń",
    "Luty",
    "Marzec",
    "Kwiecień",
    "Maj",
    "Czerwiec",
    "Lipiec",
    "Sierpień",
    "Wrzesień",
    "Październik",
    "Listopad",
    "Grudzień"
  ];

  const MONTHS_PL_GENITIVE = [
    "stycznia",
    "lutego",
    "marca",
    "kwietnia",
    "maja",
    "czerwca",
    "lipca",
    "sierpnia",
    "września",
    "października",
    "listopada",
    "grudnia"
  ];

  const MONTHS_PL_SHORT = [
    "sty",
    "lut",
    "mar",
    "kwi",
    "maj",
    "cze",
    "lip",
    "sie",
    "wrz",
    "paź",
    "lis",
    "gru"
  ];

  const WEEKDAYS_PL_LONG = [
    "niedziela",
    "poniedziałek",
    "wtorek",
    "środa",
    "czwartek",
    "piątek",
    "sobota"
  ];

  const WEEKDAYS_PL_SHORT = ["nd", "pn", "wt", "śr", "cz", "pt", "sb"];
  const CAL_WEEKDAYS = ["Pn", "Wt", "Śr", "Cz", "Pt", "So", "Nd"];

  const THEME_CYCLE = ["auto", "light", "dark"];
  const THEME_META = {
    auto: { icon: "◐", label: "Auto", aria: "Motyw: automatyczny (kliknij, aby zmienić)" },
    light: { icon: "☀", label: "Jasny", aria: "Motyw: jasny (kliknij, aby zmienić)" },
    dark: { icon: "☾", label: "Ciemny", aria: "Motyw: ciemny (kliknij, aby zmienić)" }
  };

  // --- Date helpers (strictly local time) ---
  function pad2(n) {
    return String(n).padStart(2, "0");
  }

  function formatISO(date) {
    return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
  }

  function getTodayISO() {
    return formatISO(new Date());
  }

  function parseISO(iso) {
    if (typeof iso !== "string") return new Date();
    const parts = iso.split("-").map(Number);
    if (parts.length !== 3 || parts.some(Number.isNaN)) return new Date();
    return new Date(parts[0], parts[1] - 1, parts[2], 12, 0, 0, 0);
  }

  function addDaysISO(iso, days) {
    const d = parseISO(iso);
    d.setDate(d.getDate() + days);
    return formatISO(d);
  }

  function diffDaysISO(startISO, endISO) {
    const a = parseISO(startISO);
    const b = parseISO(endISO);
    return Math.round((b.getTime() - a.getTime()) / 86400000);
  }

  function isValidISO(iso) {
    return typeof iso === "string" && /^\d{4}-\d{2}-\d{2}$/.test(iso);
  }

  function getMondayISO(iso) {
    const d = parseISO(isValidISO(iso) ? iso : getTodayISO());
    const jsDay = d.getDay();
    const mondayOffset = (jsDay + 6) % 7;
    d.setDate(d.getDate() - mondayOffset);
    return formatISO(d);
  }

  function formatDateShortPL(iso) {
    const d = parseISO(iso);
    return `${d.getDate()} ${MONTHS_PL_SHORT[d.getMonth()]}`;
  }

  function formatDateWithWeekdayShortPL(iso) {
    const d = parseISO(iso);
    return `${WEEKDAYS_PL_SHORT[d.getDay()]}, ${d.getDate()} ${MONTHS_PL_SHORT[d.getMonth()]}`;
  }

  function formatDateLongPL(iso) {
    const d = parseISO(iso);
    return `${WEEKDAYS_PL_LONG[d.getDay()]}, ${d.getDate()} ${MONTHS_PL_GENITIVE[d.getMonth()]} ${d.getFullYear()}`;
  }

  function formatMonthYearPL(year, monthIndex) {
    return `${MONTHS_PL_NOMINATIVE[monthIndex]} ${year}`;
  }

  // --- Data lookups ---
  function getBreakfast(id) {
    return DATA.breakfasts.find((b) => b.id === id) || DATA.breakfasts[0];
  }

  function getPoultryBlock(id) {
    return DATA.lunchBlocks.poultry.find((b) => b.id === id) || DATA.lunchBlocks.poultry[0];
  }

  function getBeefBlock(id) {
    return DATA.lunchBlocks.beef.find((b) => b.id === id) || DATA.lunchBlocks.beef[0];
  }

  function getBlender(id) {
    return DATA.blenders.find((b) => b.id === id) || DATA.blenders[0];
  }

  function normalizeSelection(sel) {
    const def = DATA.defaultSelection || {};
    const raw = sel && typeof sel === "object" ? sel : {};
    const breakfastA = getBreakfast(raw.breakfastA || def.breakfastA).id;
    let breakfastB = getBreakfast(raw.breakfastB || def.breakfastB).id;
    if (breakfastA === breakfastB && DATA.breakfasts.length > 1) {
      const alt = DATA.breakfasts.find((b) => b.id !== breakfastA);
      if (alt) breakfastB = alt.id;
    }
    return {
      breakfastA,
      breakfastB,
      poultryBlock: getPoultryBlock(raw.poultryBlock || def.poultryBlock).id,
      beefBlock: getBeefBlock(raw.beefBlock || def.beefBlock).id,
      blender: getBlender(raw.blender || def.blender).id,
      beefFirst: Boolean(raw.beefFirst !== undefined ? raw.beefFirst : def.beefFirst)
    };
  }

  function generateId(prefix) {
    return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
  }

  function createCycle(startDate, selection) {
    return {
      id: generateId("cycle"),
      startDate: isValidISO(startDate) ? startDate : getTodayISO(),
      createdAt: getTodayISO(),
      selection: normalizeSelection(selection),
      checkedIngredients: {},
      customItems: []
    };
  }

  // --- Persistence ---
  function readRawStorage() {
    try {
      return window.localStorage.getItem(STORAGE_KEY);
    } catch {
      return null;
    }
  }

  function writeStorage(value) {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(value));
    } catch {
      // Ignore storage errors (e.g., private browsing quota)
    }
  }

  function sanitizeBooleanSlots(raw, len) {
    const arr = Array.isArray(raw) ? raw : [];
    const out = [];
    for (let i = 0; i < len; i++) {
      out.push(Boolean(arr[i]));
    }
    return out;
  }

  function sanitizeMovementLog(raw) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
    const out = {};
    for (const [weekKey, val] of Object.entries(raw)) {
      if (!isValidISO(weekKey) || !val || typeof val !== "object") continue;
      out[weekKey] = {
        gym: sanitizeBooleanSlots(val.gym, 2),
        mat: sanitizeBooleanSlots(val.mat, 5),
        run: sanitizeBooleanSlots(val.run, 2)
      };
    }
    return out;
  }

  function loadState() {
    const today = getTodayISO();
    const raw = readRawStorage();
    if (raw !== null) {
      try {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === "object" && Array.isArray(parsed.cycles)) {
          const cycles = parsed.cycles
            .filter((c) => c && typeof c === "object" && isValidISO(c.startDate))
            .map((c) => ({
              id: typeof c.id === "string" && c.id ? c.id : generateId("cycle"),
              startDate: c.startDate,
              createdAt: isValidISO(c.createdAt) ? c.createdAt : today,
              selection: normalizeSelection(c.selection),
              checkedIngredients:
                c.checkedIngredients && typeof c.checkedIngredients === "object"
                  ? c.checkedIngredients
                  : {},
              customItems: Array.isArray(c.customItems)
                ? c.customItems
                    .filter((item) => item && typeof item.name === "string" && item.name.trim())
                    .map((item) => ({
                      id: typeof item.id === "string" && item.id ? item.id : generateId("item"),
                      name: item.name.trim(),
                      amount: typeof item.amount === "string" ? item.amount.trim() : "",
                      checked: Boolean(item.checked)
                    }))
                : []
            }))
            .sort((a, b) => a.startDate.localeCompare(b.startDate));

          const theme = THEME_CYCLE.includes(parsed.theme) ? parsed.theme : "auto";
          const view = VALID_VIEWS.includes(parsed.view)
            ? parsed.view
            : "calendar";
          let selectedDate = isValidISO(parsed.selectedDate) ? parsed.selectedDate : today;
          const activeExists = cycles.some((c) => c.id === parsed.activeShoppingCycleId);
          const activeShoppingCycleId = activeExists
            ? parsed.activeShoppingCycleId
            : cycles[0]
              ? cycles[0].id
              : null;

          let startShift14Applied = Boolean(parsed.startShift14Applied);
          let migrated = false;
          if (!startShift14Applied) {
            if (cycles.length === 1 && cycles[0].startDate === "2026-12-13") {
              cycles[0].startDate = "2026-12-14";
              if (selectedDate === "2026-12-13") {
                selectedDate = "2026-12-14";
              }
            }
            startShift14Applied = true;
            migrated = true;
          }

          const loadedState = {
            theme,
            view,
            selectedDate,
            activeShoppingCycleId,
            startShift14Applied,
            cycles,
            movementLog: sanitizeMovementLog(parsed.movementLog)
          };
          if (migrated) {
            writeStorage(loadedState);
          }
          return loadedState;
        }
      } catch {
        // Corrupted JSON falls back to initial seed
      }
    }

    const initialStart = addDaysISO(today, 1);
    const initialCycle = createCycle(initialStart, DATA.defaultSelection);
    const initialState = {
      theme: "auto",
      view: "calendar",
      selectedDate: initialStart,
      activeShoppingCycleId: initialCycle.id,
      startShift14Applied: true,
      cycles: [initialCycle],
      movementLog: {}
    };
    writeStorage(initialState);
    return initialState;
  }

  const state = loadState();
  const initialSelectedObj = parseISO(state.selectedDate);
  let calendarMonth = {
    year: initialSelectedObj.getFullYear(),
    monthIndex: initialSelectedObj.getMonth()
  };

  function getSuggestedNextStartDate() {
    if (!state.cycles || state.cycles.length === 0) return getTodayISO();
    const sorted = [...state.cycles].sort((a, b) => a.startDate.localeCompare(b.startDate));
    const last = sorted[sorted.length - 1];
    return addDaysISO(last.startDate, 4);
  }

  let plannerDraft = {
    startDate: getSuggestedNextStartDate(),
    selection: normalizeSelection(DATA.defaultSelection)
  };

  let shoppingSearch = "";
  let shoppingHideChecked = false;
  let movementWeekOffset = 0;

  function getMovementWeekRecord(weekISO) {
    if (!state.movementLog || typeof state.movementLog !== "object") {
      state.movementLog = {};
    }
    if (!state.movementLog[weekISO]) {
      state.movementLog[weekISO] = {
        gym: [false, false],
        mat: [false, false, false, false, false],
        run: [false, false]
      };
    } else {
      state.movementLog[weekISO] = {
        gym: sanitizeBooleanSlots(state.movementLog[weekISO].gym, 2),
        mat: sanitizeBooleanSlots(state.movementLog[weekISO].mat, 5),
        run: sanitizeBooleanSlots(state.movementLog[weekISO].run, 2)
      };
    }
    return state.movementLog[weekISO];
  }

  function saveState() {
    writeStorage(state);
  }

  // --- Cycle mapping ---
  function getCycleForDate(isoDate) {
    for (const cycle of state.cycles) {
      const endISO = addDaysISO(cycle.startDate, 3);
      if (isoDate >= cycle.startDate && isoDate <= endISO) {
        return {
          cycle,
          dayIndex: diffDaysISO(cycle.startDate, isoDate)
        };
      }
    }
    return null;
  }

  function getMealsForCycleDay(cycle, dayIndex) {
    const sel = cycle.selection;
    const breakfast =
      dayIndex === 0 || dayIndex === 2
        ? getBreakfast(sel.breakfastA)
        : getBreakfast(sel.breakfastB);

    const isFirstHalf = dayIndex === 0 || dayIndex === 1;
    const useBeef = sel.beefFirst ? isFirstHalf : !isFirstHalf;
    const lunchBlock = useBeef ? getBeefBlock(sel.beefBlock) : getPoultryBlock(sel.poultryBlock);
    const isBlockDay1 = dayIndex % 2 === 0;
    const lunchDay = isBlockDay1 ? lunchBlock.day1 : lunchBlock.day2;
    const blender = getBlender(sel.blender);

    return {
      breakfast,
      lunchBlock,
      lunchDay,
      isBlockDay1,
      proteinKind: useBeef ? "beef" : "poultry",
      blender
    };
  }

  function getActiveShoppingCycle() {
    if (state.cycles.length === 0) return null;
    return (
      state.cycles.find((c) => c.id === state.activeShoppingCycleId) ||
      state.cycles[0]
    );
  }

  // --- DOM helpers ---
  function el(tag, attrs, ...children) {
    const node = document.createElement(tag);
    if (attrs) {
      for (const [key, val] of Object.entries(attrs)) {
        if (val === undefined || val === null || val === false) continue;
        if (key === "className") {
          node.className = val;
        } else if (key === "checked") {
          node.checked = Boolean(val);
        } else if (key === "value") {
          node.value = String(val);
        } else if (key === "dataset") {
          for (const [dk, dv] of Object.entries(val)) {
            if (dv !== undefined && dv !== null) node.dataset[dk] = String(dv);
          }
        } else if (key.startsWith("on") && typeof val === "function") {
          node.addEventListener(key.slice(2).toLowerCase(), val);
        } else if (val === true) {
          node.setAttribute(key, "");
        } else {
          node.setAttribute(key, String(val));
        }
      }
    }
    for (const child of children.flat(Infinity)) {
      if (child === undefined || child === null || child === false) continue;
      node.appendChild(
        typeof child === "string" || typeof child === "number"
          ? document.createTextNode(String(child))
          : child
      );
    }
    return node;
  }

  function clearNode(node) {
    if (!node) return;
    while (node.firstChild) {
      node.removeChild(node.firstChild);
    }
  }

  // --- Shopping aggregation ---
  function formatNumberPL(num) {
    const rounded = Math.round(num * 100) / 100;
    return String(rounded).replace(".", ",");
  }

  function formatQtyPL(qty, unit) {
    if (unit === "g" && qty >= 1000) {
      return `${formatNumberPL(qty / 1000)} kg`;
    }
    if (unit === "ml" && qty >= 1000) {
      return `${formatNumberPL(qty / 1000)} L`;
    }
    return `${formatNumberPL(qty)} ${unit || ""}`.trim();
  }

  function buildPackHint(ing, qty) {
    if (!ing.packSize || ing.packSize <= 0) return "";
    const count = Math.ceil(qty / ing.packSize);
    if (ing.packLabel) {
      return count === 1 ? ing.packLabel : `${count} × ${ing.packLabel}`;
    }
    return `${count} × ${formatQtyPL(ing.packSize, ing.unit)}`;
  }

  function buildShoppingList(cycle) {
    if (!cycle) {
      return {
        aisles: [],
        pantryItems: [],
        totalBuyCount: 0,
        checkedBuyCount: 0
      };
    }

    const sel = cycle.selection;
    const bA = getBreakfast(sel.breakfastA);
    const bB = getBreakfast(sel.breakfastB);
    const poultry = getPoultryBlock(sel.poultryBlock);
    const beef = getBeefBlock(sel.beefBlock);
    const blender = getBlender(sel.blender);

    const sources = [
      { mult: 2, label: bA.shortTitle || bA.title, items: bA.shopping || [] },
      { mult: 2, label: bB.shortTitle || bB.title, items: bB.shopping || [] },
      { mult: 1, label: poultry.title, items: poultry.shopping || [] },
      { mult: 1, label: beef.title, items: beef.shopping || [] },
      { mult: 4, label: blender.shortTitle || blender.title, items: blender.shopping || [] }
    ];

    const map = new Map();

    for (const src of sources) {
      for (const entry of src.items) {
        const meta = DATA.ingredients[entry.id];
        if (!meta) continue;
        if (!map.has(entry.id)) {
          map.set(entry.id, {
            id: entry.id,
            name: meta.name,
            category: meta.category || "Suche, puszki i orzechy",
            unit: meta.unit || "szt.",
            pantry: Boolean(meta.pantry),
            note: meta.note || "",
            substitute: meta.substitute || "",
            location: meta.location || "",
            packSize: meta.packSize || null,
            packLabel: meta.packLabel || "",
            qty: 0,
            usedIn: new Set(),
            entryNotes: new Set()
          });
        }
        const agg = map.get(entry.id);
        agg.qty += (Number(entry.qty) || 0) * src.mult;
        agg.usedIn.add(src.label);
        if (entry.note) agg.entryNotes.add(entry.note);
      }
    }

    const grouped = new Map();
    for (const aisle of AISLE_ORDER) {
      grouped.set(aisle, []);
    }

    const checkedMap = cycle.checkedIngredients || {};
    let totalBuyCount = 0;
    let checkedBuyCount = 0;

    for (const item of map.values()) {
      const cat = grouped.has(item.category) ? item.category : "Suche, puszki i orzechy";
      const isChecked = Boolean(checkedMap[item.id]);
      const formattedQty = item.pantry ? "" : formatQtyPL(item.qty, item.unit);
      const packHint = item.pantry ? "" : buildPackHint(item, item.qty);
      const notes = [item.note, ...item.entryNotes].filter(Boolean).join(" · ");

      const row = {
        id: item.id,
        name: item.name,
        category: cat,
        pantry: item.pantry,
        qty: item.qty,
        unit: item.unit,
        formattedQty,
        packHint,
        notes,
        substitute: item.substitute,
        location: item.location,
        usedIn: Array.from(item.usedIn),
        checked: isChecked
      };

      grouped.get(cat).push(row);
      if (!item.pantry) {
        totalBuyCount += 1;
        if (isChecked) checkedBuyCount += 1;
      }
    }

    const aisles = [];
    let pantryItems = [];

    for (const aisleName of AISLE_ORDER) {
      const items = grouped.get(aisleName);
      if (!items || items.length === 0) continue;
      items.sort((a, b) => a.name.localeCompare(b.name, "pl"));
      if (aisleName === "Sprawdź w domu") {
        pantryItems = items;
      } else {
        aisles.push({ name: aisleName, items });
      }
    }

    return {
      aisles,
      pantryItems,
      totalBuyCount,
      checkedBuyCount
    };
  }

  function getRemainingShoppingCount(cycle) {
    if (!cycle) return 0;
    const summary = buildShoppingList(cycle);
    const customRemaining = (cycle.customItems || []).filter((item) => !item.checked).length;
    return Math.max(0, summary.totalBuyCount - summary.checkedBuyCount) + customRemaining;
  }

  // --- DOM refs ---
  let dom = {};

  function cacheDom() {
    dom = {
      btnTheme: document.getElementById("btn-theme"),
      btnRhythm: document.getElementById("btn-rhythm"),
      navButtons: Array.from(document.querySelectorAll(".nav-btn[data-view]")),
      navShoppingBadge: document.getElementById("nav-shopping-badge"),
      viewCalendar: document.getElementById("view-calendar"),
      viewPlanner: document.getElementById("view-planner"),
      viewShopping: document.getElementById("view-shopping"),
      viewMovement: document.getElementById("view-movement"),
      viewKnowledge: document.getElementById("view-knowledge"),
      viewPanels: Array.from(document.querySelectorAll("[data-view-panel]")),
      dialogRecipe: document.getElementById("dialog-recipe"),
      dialogRhythm: document.getElementById("dialog-rhythm"),
      toastRegion: document.getElementById("toast-region")
    };
  }

  // --- Toast notifications ---
  function showToast(message, action) {
    if (!dom.toastRegion) return;
    const toast = el(
      "div",
      { className: "toast" },
      el("span", null, message),
      action
        ? el(
            "button",
            {
              type: "button",
              onClick: () => {
                toast.remove();
                action.onClick();
              }
            },
            action.label
          )
        : null
    );
    dom.toastRegion.appendChild(toast);
    window.setTimeout(() => {
      if (toast.parentNode) toast.remove();
    }, 4500);
  }

  // --- Dialogs & Safari closedby="any" fallback ---
  function setupDialog(dialog) {
    if (!dialog) return;

    dialog.addEventListener("close", () => {
      dialog.returnValue = "";
    });

    if (!("closedBy" in HTMLDialogElement.prototype)) {
      let pointerDownOutside = false;

      const isOutsideDialog = (e) => {
        const rect = dialog.getBoundingClientRect();
        return (
          e.clientX < rect.left ||
          e.clientX > rect.right ||
          e.clientY < rect.top ||
          e.clientY > rect.bottom
        );
      };

      dialog.addEventListener("pointerdown", (e) => {
        pointerDownOutside = e.target === dialog && isOutsideDialog(e);
      });

      dialog.addEventListener("pointerup", (e) => {
        if (pointerDownOutside && e.target === dialog && isOutsideDialog(e)) {
          dialog.returnValue = "";
          dialog.close();
        }
        pointerDownOutside = false;
      });

      dialog.addEventListener("pointercancel", () => {
        pointerDownOutside = false;
      });
    }
  }

  function closeDialog(dialog) {
    if (!dialog || !dialog.open) return;
    dialog.returnValue = "";
    dialog.close();
  }

  function openRhythmDialog() {
    const dialog = dom.dialogRhythm;
    if (!dialog) return;
    clearNode(dialog);

    const rhythmItems = (DATA.dailyRhythm || []).map((step) =>
      el(
        "li",
        null,
        el("span", { className: "meal-kicker" }, step.time),
        el("strong", null, step.title),
        el("p", { className: "step-meta" }, step.text)
      )
    );

    const suppItems = (DATA.supplements || []).map((supp) =>
      el(
        "div",
        { style: "display: grid; gap: 0.3rem; align-content: start;" },
        el("strong", null, supp.name),
        el("span", { className: "choice-badge" }, supp.dose),
        el("p", { className: "step-meta" }, supp.timing)
      )
    );

    const shell = el(
      "div",
      { className: "dialog-shell" },
      el(
        "div",
        { className: "dialog-head" },
        el("h2", { id: "dialog-rhythm-title" }, "Rytm dnia i suplementacja"),
        el(
          "button",
          {
            type: "button",
            className: "dialog-close-btn",
            "aria-label": "Zamknij okno",
            onClick: () => closeDialog(dialog)
          },
          "✕"
        )
      ),
      el(
        "div",
        { className: "dialog-body" },
        el(
          "div",
          { className: "dialog-section" },
          el("h3", null, "Codzienny rytm (780G i stabilna glikemia)"),
          el("ul", { className: "rhythm-list" }, rhythmItems)
        ),
        el(
          "div",
          { className: "dialog-section" },
          el("h3", null, "Suplementacja"),
          el("div", { className: "supplements-grid" }, suppItems)
        )
      )
    );

    dialog.appendChild(shell);
    dialog.returnValue = "";
    dialog.showModal();
  }

  /**
   * Oddziela czyste nazwy składników od dopisków "(... zamiennik: ...)".
   * @param {string[]} ingredientsList
   * @returns {{ cleanItems: string[], subs: Array<{ label: string, sub: string }> }}
   */
  function parseIngredientsAndSubs(ingredientsList) {
    const cleanItems = [];
    const subs = [];
    const subRegex = /\s*\(([^()]*?;\s*|opcjonalnie,\s*)?zamiennik:\s*([^)]+)\)/gi;

    for (const rawEntry of ingredientsList || []) {
      const raw = String(rawEntry || "").trim();
      if (!raw) continue;

      subRegex.lastIndex = 0;
      let match;
      while ((match = subRegex.exec(raw)) !== null) {
        const beforeClean = raw
          .slice(0, match.index)
          .replace(/\s*—\s*na 2 dni[^(+]*/i, "")
          .trim();
        const sepParts = beforeClean.split(/(?:\+|,\s+|:\s+)/);
        const label = (sepParts[sepParts.length - 1] || beforeClean).trim();
        const sub = String(match[2] || "").trim();
        if (label && sub) {
          subs.push({ label, sub });
        }
      }

      const cleaned = raw
        .replace(subRegex, (_, prefix) => {
          if (!prefix) return "";
          const cleanPrefix = prefix.replace(/[;,\s]+$/g, "").trim();
          return cleanPrefix ? ` (${cleanPrefix})` : "";
        })
        .replace(/\s+,/g, ",")
        .replace(/\s{2,}/g, " ")
        .trim();

      if (cleaned) {
        cleanItems.push(cleaned);
      }
    }

    return { cleanItems, subs };
  }

  function renderIngredientsSection(recipe) {
    const { cleanItems, subs } = parseIngredientsAndSubs(recipe.ingredientsList || []);

    return el(
      "section",
      { className: "recipe-col recipe-ingredients" },
      el("h3", { className: "recipe-section-title" }, "Składniki"),
      recipe.fromFridge
        ? el(
            "div",
            { className: "fridge-banner" },
            el("strong", null, "Z lodówki (z wczoraj): "),
            recipe.fromFridge
          )
        : null,
      cleanItems.length
        ? el(
            "ul",
            { className: "ingredients-list" },
            cleanItems.map((item) => el("li", null, item))
          )
        : null,
      subs.length
        ? el(
            "details",
            { className: "subs-details" },
            el("summary", null, `Zamienniki składników (${subs.length})`),
            el(
              "ul",
              { className: "subs-list" },
              subs.map((s) => el("li", null, el("strong", null, s.label), ` → ${s.sub}`))
            )
          )
        : null
    );
  }

  function renderStepsSection(recipe, options = {}) {
    const { isBlockDay1 = false, basePrep = null } = options;
    const hasBaseSteps = isBlockDay1 && basePrep && Array.isArray(basePrep.steps) && basePrep.steps.length > 0;
    const dishSteps = Array.isArray(recipe.steps) ? recipe.steps : [];

    let stepsContent = null;
    if (hasBaseSteps) {
      stepsContent = [
        el(
          "div",
          { className: "steps-phase" },
          el(
            "div",
            { className: "steps-phase-label is-base" },
            "Etap 1 · Baza na dziś i jutro ",
            el("span", null, "(1 garnek + 1 patelnia)")
          ),
          el(
            "ol",
            { className: "steps-list" },
            basePrep.steps.map((step) => el("li", null, step))
          )
        ),
        dishSteps.length
          ? el(
              "div",
              { className: "steps-phase" },
              el("div", { className: "steps-phase-label is-dish" }, "Etap 2 · Dzisiejsze danie"),
              el(
                "ol",
                { className: "steps-list", start: String(basePrep.steps.length + 1) },
                dishSteps.map((step) => el("li", null, step))
              )
            )
          : null
      ];
    } else if (dishSteps.length) {
      stepsContent = el(
        "ol",
        { className: "steps-list" },
        dishSteps.map((step) => el("li", null, step))
      );
    }

    return el(
      "section",
      { className: "recipe-col recipe-steps" },
      el("h3", { className: "recipe-section-title" }, "Krok po kroku"),
      stepsContent,
      recipe.gordonTip
        ? el(
            "div",
            { className: "gordon-tip" },
            el("strong", null, "Wskazówka Gordona: "),
            recipe.gordonTip
          )
        : null
    );
  }

  function renderRecipeDialogPart(kicker, recipe, options = {}) {
    const prep = recipe.prepTime || recipe.time;
    const fullKicker = [kicker, prep].filter(Boolean).join(" · ");

    return el(
      "div",
      null,
      recipe.image
        ? el("img", {
            className: "dialog-hero",
            src: recipe.image,
            alt: recipe.title,
            loading: "lazy"
          })
        : null,
      el(
        "div",
        { className: "dialog-body" },
        fullKicker ? el("div", { className: "meal-kicker" }, fullKicker) : null,
        kicker ? el("h3", { className: "dish-title" }, recipe.title) : null,
        recipe.tagline ? el("p", { className: "meal-tagline" }, recipe.tagline) : null,
        recipe.oliveOilTip
          ? el("div", { className: "olive-strip" }, recipe.oliveOilTip)
          : null,
        el(
          "div",
          { className: "dialog-recipe-grid" },
          renderIngredientsSection(recipe),
          renderStepsSection(recipe, options)
        )
      )
    );
  }

  function openRecipeDialog(kind, item) {
    const dialog = dom.dialogRecipe;
    if (!dialog || !item) return;
    clearNode(dialog);

    const isBlock = kind === "block";

    const contentNodes = isBlock
      ? [
          renderRecipeDialogPart("Dzień 1 bloku (gotujesz bazę)", item.day1, {
            isBlockDay1: true,
            basePrep: item.basePrep
          }),
          renderRecipeDialogPart("Dzień 2 bloku (z lodówki)", item.day2, {
            isBlockDay1: false
          })
        ]
      : [renderRecipeDialogPart(item.badge || "", item)];

    const shell = el(
      "div",
      { className: "dialog-shell" },
      el(
        "div",
        { className: "dialog-head" },
        el("h2", { id: "dialog-recipe-title" }, item.title),
        el(
          "button",
          {
            type: "button",
            className: "dialog-close-btn",
            "aria-label": "Zamknij okno",
            onClick: () => closeDialog(dialog)
          },
          "✕"
        )
      ),
      contentNodes
    );

    dialog.appendChild(shell);
    dialog.returnValue = "";
    dialog.showModal();
  }

  // --- Theme & Navigation ---
  function applyTheme() {
    document.documentElement.dataset.theme = state.theme;
    const meta = THEME_META[state.theme] || THEME_META.auto;
    if (dom.btnTheme) {
      dom.btnTheme.textContent = `${meta.icon} ${meta.label}`;
      dom.btnTheme.setAttribute("aria-label", meta.aria);
      dom.btnTheme.title = meta.aria;
    }
  }

  function cycleTheme() {
    const idx = THEME_CYCLE.indexOf(state.theme);
    state.theme = THEME_CYCLE[(idx + 1) % THEME_CYCLE.length];
    saveState();
    applyTheme();
  }

  function updateNavAndBadge() {
    for (const btn of dom.navButtons) {
      const isCurrent = btn.dataset.view === state.view;
      if (isCurrent) {
        btn.setAttribute("aria-current", "page");
      } else {
        btn.removeAttribute("aria-current");
      }
    }

    for (const panel of dom.viewPanels) {
      if (panel.dataset.viewPanel === state.view) {
        panel.removeAttribute("hidden");
      } else {
        panel.setAttribute("hidden", "");
      }
    }

    if (dom.navShoppingBadge) {
      const activeCycle = getActiveShoppingCycle();
      const remaining = getRemainingShoppingCount(activeCycle);
      if (remaining > 0) {
        dom.navShoppingBadge.textContent = String(remaining);
        dom.navShoppingBadge.removeAttribute("hidden");
      } else {
        dom.navShoppingBadge.textContent = "";
        dom.navShoppingBadge.setAttribute("hidden", "");
      }
    }
  }

  function switchView(view) {
    if (!VALID_VIEWS.includes(view)) return;
    state.view = view;
    saveState();
    const imported = importCycleFromUrl();
    renderAll();
    if (imported) {
      showToast(
        `Zaimportowano cykl (${formatDateShortPL(imported.startDate)} – ${formatDateShortPL(addDaysISO(imported.startDate, 3))})!`
      );
    }
  }

  // --- Calendar View ---
  function buildCalendarMonthGrid() {
    const { year, monthIndex } = calendarMonth;
    const firstOfMonth = new Date(year, monthIndex, 1, 12, 0, 0, 0);
    const jsDay = firstOfMonth.getDay();
    const mondayOffset = (jsDay + 6) % 7;
    const gridStart = new Date(year, monthIndex, 1 - mondayOffset, 12, 0, 0, 0);
    const todayISO = getTodayISO();

    const cells = [];
    for (let i = 0; i < 42; i++) {
      const cellDate = new Date(
        gridStart.getFullYear(),
        gridStart.getMonth(),
        gridStart.getDate() + i,
        12,
        0,
        0,
        0
      );
      const iso = formatISO(cellDate);
      const isOutside = cellDate.getMonth() !== monthIndex;
      const cycleInfo = getCycleForDate(iso);

      const classes = ["cal-cell"];
      if (isOutside) classes.push("is-outside");
      if (iso === todayISO) classes.push("is-today");
      if (iso === state.selectedDate) classes.push("is-selected");
      if (cycleInfo) {
        classes.push("is-in-cycle");
        if (cycleInfo.dayIndex === 0) classes.push("is-cycle-start");
        if (cycleInfo.dayIndex === 3) classes.push("is-cycle-end");
      }

      cells.push(
        el(
          "button",
          {
            type: "button",
            className: classes.join(" "),
            "aria-label": formatDateLongPL(iso),
            "aria-pressed": iso === state.selectedDate ? "true" : "false",
            onClick: () => {
              state.selectedDate = iso;
              if (isOutside) {
                calendarMonth = {
                  year: cellDate.getFullYear(),
                  monthIndex: cellDate.getMonth()
                };
              }
              if (cycleInfo) {
                state.activeShoppingCycleId = cycleInfo.cycle.id;
              }
              saveState();
              renderCalendarView();
              updateNavAndBadge();
            }
          },
          el("span", null, String(cellDate.getDate())),
          cycleInfo ? el("span", { className: "cal-dot", "aria-hidden": "true" }) : null
        )
      );
    }
    return cells;
  }

  function renderSavedCyclesCard() {
    const activeCycleInfo = getCycleForDate(state.selectedDate);
    const activeId = activeCycleInfo ? activeCycleInfo.cycle.id : state.activeShoppingCycleId;

    const listContent =
      state.cycles.length === 0
        ? el("p", { className: "step-meta" }, "Brak zapisanych cykli. Kliknij dzień w kalendarzu, aby zaplanować 4 dni.")
        : el(
            "div",
            { className: "cycles-list" },
            state.cycles.map((cycle) => {
              const endISO = addDaysISO(cycle.startDate, 3);
              const isActive = cycle.id === activeId;
              const poultry = getPoultryBlock(cycle.selection.poultryBlock);
              const beef = getBeefBlock(cycle.selection.beefBlock);
              return el(
                "div",
                { className: isActive ? "cycle-item is-active" : "cycle-item" },
                el(
                  "div",
                  null,
                  el(
                    "strong",
                    null,
                    `${formatDateShortPL(cycle.startDate)} – ${formatDateShortPL(endISO)}`
                  ),
                  el(
                    "div",
                    { className: "step-meta" },
                    `${poultry.title} · ${beef.title}`
                  )
                ),
                el(
                  "div",
                  { style: "display: flex; flex-wrap: wrap; gap: 0.25rem 0.5rem;" },
                  el(
                    "button",
                    {
                      type: "button",
                      className: "text-btn",
                      onClick: () => {
                        state.selectedDate = cycle.startDate;
                        state.activeShoppingCycleId = cycle.id;
                        const d = parseISO(cycle.startDate);
                        calendarMonth = { year: d.getFullYear(), monthIndex: d.getMonth() };
                        saveState();
                        renderCalendarView();
                        updateNavAndBadge();
                      }
                    },
                    "Pokaż"
                  ),
                  el(
                    "button",
                    {
                      type: "button",
                      className: "text-btn",
                      onClick: () => {
                        plannerDraft = {
                          startDate: getSuggestedNextStartDate(),
                          selection: normalizeSelection(cycle.selection)
                        };
                        switchView("planner");
                      }
                    },
                    "Powtórz ten cykl"
                  ),
                  el(
                    "button",
                    {
                      type: "button",
                      className: "text-btn-danger",
                      onClick: () => {
                        state.cycles = state.cycles.filter((c) => c.id !== cycle.id);
                        if (state.activeShoppingCycleId === cycle.id) {
                          state.activeShoppingCycleId = state.cycles[0] ? state.cycles[0].id : null;
                        }
                        saveState();
                        renderCalendarView();
                        updateNavAndBadge();
                        showToast(`Usunięto plan (${formatDateShortPL(cycle.startDate)} – ${formatDateShortPL(endISO)}).`);
                      }
                    },
                    "Usuń"
                  )
                )
              );
            })
          );

    return el(
      "section",
      { className: "cycles-card" },
      el("h3", null, "Zapisane cykle 4-dniowe"),
      listContent
    );
  }

  function renderMealCard(kicker, meal, options = {}) {
    const { isHero = false, isLunch = false, isBlockDay1 = false, basePrep = null } = options;
    const prep = meal.prepTime || meal.time;

    const imgAttrs = {
      className: "meal-photo",
      src: meal.image,
      alt: meal.title
    };
    if (isHero) {
      imgAttrs.fetchpriority = "high";
    } else {
      imgAttrs.loading = "lazy";
    }

    const oliveText =
      meal.oliveOilTip ||
      (isLunch ? "+ 1–2 łyżki oliwy Extra Virgin wlewane na zimno na mój talerz" : "");

    return el(
      "article",
      { className: "meal-card" },
      el(
        "header",
        { className: "meal-header" },
        el("div", { className: "meal-photo-wrap" }, el("img", imgAttrs)),
        el(
          "div",
          { className: "meal-intro" },
          el("div", { className: "meal-kicker" }, [kicker, prep].filter(Boolean).join(" · ")),
          el("h2", { className: "dish-title" }, meal.title),
          meal.tagline ? el("p", { className: "meal-tagline" }, meal.tagline) : null,
          oliveText ? el("div", { className: "olive-strip" }, oliveText) : null
        )
      ),
      el(
        "div",
        { className: "meal-recipe-grid" },
        renderIngredientsSection(meal),
        renderStepsSection(meal, { isBlockDay1, basePrep })
      )
    );
  }

  function renderDayStage() {
    const cycleInfo = getCycleForDate(state.selectedDate);

    if (!cycleInfo) {
      return el(
        "div",
        { className: "day-stage" },
        el(
          "div",
          { className: "empty-day-card" },
          el("div", { className: "meal-kicker" }, formatDateLongPL(state.selectedDate)),
          el("h2", { className: "dish-title" }, "Ten dzień nie ma jeszcze planu"),
          el(
            "p",
            null,
            "Ułóż nowy blok 4-dniowy: wybierz 2 śniadania na zmianę, 1 blok drobiowy, 1 blok wołowy oraz wieczorny blender."
          ),
          el(
            "button",
            {
              type: "button",
              className: "btn-primary",
              onClick: () => {
                plannerDraft = {
                  startDate: state.selectedDate,
                  selection: normalizeSelection(DATA.defaultSelection)
                };
                switchView("planner");
              }
            },
            `Zaplanuj 4 dni od ${formatDateShortPL(state.selectedDate)}`
          )
        )
      );
    }

    const { cycle, dayIndex } = cycleInfo;
    const meals = getMealsForCycleDay(cycle, dayIndex);
    const nextCycleStart = addDaysISO(cycle.startDate, 4);

    const pills = [0, 1, 2, 3].map((idx) => {
      const dISO = addDaysISO(cycle.startDate, idx);
      const isActive = idx === dayIndex;
      return el(
        "button",
        {
          type: "button",
          className: isActive ? "cycle-day-pill is-active" : "cycle-day-pill",
          onClick: () => {
            state.selectedDate = dISO;
            const d = parseISO(dISO);
            calendarMonth = { year: d.getFullYear(), monthIndex: d.getMonth() };
            saveState();
            renderCalendarView();
          }
        },
        el("strong", null, `Dzień ${idx + 1}`),
        el("span", null, formatDateWithWeekdayShortPL(dISO))
      );
    });

    const cycleStrip = el(
      "div",
      { className: "cycle-strip" },
      el("div", { className: "cycle-day-pills" }, pills),
      el(
        "div",
        { className: "stage-actions" },
        el(
          "button",
          {
            type: "button",
            className: "ghost-btn",
            onClick: () => {
              state.activeShoppingCycleId = cycle.id;
              switchView("shopping");
            }
          },
          "Lista zakupów"
        ),
        el(
          "button",
          {
            type: "button",
            className: "ghost-btn",
            onClick: () => {
              plannerDraft = {
                startDate: nextCycleStart,
                selection: normalizeSelection(cycle.selection)
              };
              switchView("planner");
            }
          },
          "Zaplanuj kolejne 4 dni"
        )
      )
    );

    const lunchKicker = `Obiad · ${meals.proteinKind === "beef" ? "Wołowina <10%" : "Drób"} · ${
      meals.isBlockDay1 ? "Dzień 1 z 2 (gotujesz bazę)" : "Dzień 2 z 2 (z lodówki)"
    }`;

    const feed = el(
      "div",
      { className: "meals-feed" },
      renderMealCard(`Śniadanie · ${formatDateLongPL(state.selectedDate)}`, meals.breakfast, {
        isHero: true
      }),
      renderMealCard(lunchKicker, meals.lunchDay, {
        isLunch: true,
        isBlockDay1: meals.isBlockDay1,
        basePrep: meals.lunchBlock.basePrep
      }),
      renderMealCard(`Wieczorny blender · ${meals.blender.kcal || "~900 kcal"}`, meals.blender)
    );

    return el("div", { className: "day-stage" }, cycleStrip, feed);
  }

  function renderCalendarView() {
    if (!dom.viewCalendar) return;
    clearNode(dom.viewCalendar);

    const calendarCard = el(
      "section",
      { className: "calendar-card" },
      el(
        "div",
        { className: "cal-header" },
        el(
          "h2",
          { className: "cal-month-title" },
          formatMonthYearPL(calendarMonth.year, calendarMonth.monthIndex)
        ),
        el(
          "div",
          { className: "cal-nav-group" },
          el(
            "button",
            {
              type: "button",
              className: "cal-nav-btn",
              "aria-label": "Poprzedni miesiąc",
              onClick: () => {
                const d = new Date(calendarMonth.year, calendarMonth.monthIndex - 1, 1, 12, 0, 0, 0);
                calendarMonth = { year: d.getFullYear(), monthIndex: d.getMonth() };
                renderCalendarView();
              }
            },
            "‹"
          ),
          el(
            "button",
            {
              type: "button",
              className: "cal-nav-btn",
              onClick: () => {
                const today = getTodayISO();
                state.selectedDate = today;
                const d = parseISO(today);
                calendarMonth = { year: d.getFullYear(), monthIndex: d.getMonth() };
                const cInfo = getCycleForDate(today);
                if (cInfo) state.activeShoppingCycleId = cInfo.cycle.id;
                saveState();
                renderCalendarView();
                updateNavAndBadge();
              }
            },
            "Dzisiaj"
          ),
          el(
            "button",
            {
              type: "button",
              className: "cal-nav-btn",
              "aria-label": "Następny miesiąc",
              onClick: () => {
                const d = new Date(calendarMonth.year, calendarMonth.monthIndex + 1, 1, 12, 0, 0, 0);
                calendarMonth = { year: d.getFullYear(), monthIndex: d.getMonth() };
                renderCalendarView();
              }
            },
            "›"
          )
        )
      ),
      el(
        "div",
        { className: "cal-weekdays", "aria-hidden": "true" },
        CAL_WEEKDAYS.map((wd) => el("span", null, wd))
      ),
      el("div", { className: "cal-grid" }, buildCalendarMonthGrid())
    );

    const sidebar = el("aside", { className: "calendar-sidebar" }, calendarCard, renderSavedCyclesCard());
    const layout = el("div", { className: "calendar-layout" }, sidebar, renderDayStage());

    dom.viewCalendar.appendChild(layout);
  }

  // --- Planner View ---
  function getOverlappingCycles(startDate) {
    const endDate = addDaysISO(startDate, 3);
    return state.cycles.filter((c) => {
      const cEnd = addDaysISO(c.startDate, 3);
      return c.startDate <= endDate && startDate <= cEnd;
    });
  }

  function renderPlannerView() {
    if (!dom.viewPlanner) return;
    clearNode(dom.viewPlanner);

    const sel = plannerDraft.selection;
    const endDate = addDaysISO(plannerDraft.startDate, 3);
    const overlaps = getOverlappingCycles(plannerDraft.startDate);

    const header = el(
      "div",
      { className: "planner-header" },
      el("h1", null, "Ułóż plan na 4 dni"),
      el(
        "p",
        null,
        "Wybierz 2 śniadania (na zmianę), 1 blok drobiowy (2 dni), 1 blok wołowy (2 dni) i wieczorny blender."
      ),
      el(
        "div",
        { className: "date-row" },
        el(
          "label",
          { className: "swap-toggle-row" },
          el("strong", null, "Data startu cyklu:"),
          el("input", {
            type: "date",
            className: "date-input",
            value: plannerDraft.startDate,
            onChange: (e) => {
              if (isValidISO(e.target.value)) {
                plannerDraft.startDate = e.target.value;
                renderPlannerView();
              }
            }
          })
        ),
        el(
          "label",
          { className: "toggle-label" },
          el("input", {
            type: "checkbox",
            checked: sel.beefFirst,
            onChange: (e) => {
              sel.beefFirst = e.target.checked;
              renderPlannerView();
            }
          }),
          el("span", null, "Najpierw wołowina (Dni 1–2)")
        )
      )
    );

    // Step 1: 4 Breakfasts
    const breakfastCards = DATA.breakfasts.map((b) => {
      const isA = sel.breakfastA === b.id;
      const isB = sel.breakfastB === b.id;
      const isChecked = isA || isB;
      const roleLabel = isA ? "Dni 1 i 3" : isB ? "Dni 2 i 4" : "";

      return el(
        "label",
        { className: "choice-card" },
        el("input", {
          type: "checkbox",
          className: "choice-input",
          checked: isChecked,
          onChange: () => {
            if (b.id === sel.breakfastA || b.id === sel.breakfastB) {
              // Keep 2 selected at all times; clicking an active card swaps Dni 1/3 <-> 2/4
              const tmp = sel.breakfastA;
              sel.breakfastA = sel.breakfastB;
              sel.breakfastB = tmp;
            } else {
              // Slide queue: [selected[1], newId]
              sel.breakfastA = sel.breakfastB;
              sel.breakfastB = b.id;
            }
            renderPlannerView();
          }
        }),
        el("span", { className: "choice-check", "aria-hidden": "true" }),
        el("img", {
          className: "choice-photo",
          src: b.image,
          alt: b.title,
          loading: "lazy"
        }),
        el(
          "div",
          { className: "choice-body" },
          roleLabel
            ? el("span", { className: "choice-badge" }, roleLabel)
            : b.badge
              ? el("span", { className: "choice-badge" }, b.badge)
              : null,
          el("h3", null, b.title),
          b.tagline ? el("p", { className: "step-meta" }, b.tagline) : null,
          el(
            "div",
            { className: "choice-actions" },
            b.prepTime ? el("span", { className: "step-meta" }, b.prepTime) : null,
            el(
              "button",
              {
                type: "button",
                className: "preview-btn",
                style: "margin-inline-start: auto;",
                onClick: (e) => {
                  e.stopPropagation();
                  e.preventDefault();
                  openRecipeDialog("single", b);
                }
              },
              "Zobacz przepis"
            )
          )
        )
      );
    });

    const stepBreakfasts = el(
      "section",
      { className: "planner-step" },
      el(
        "div",
        { className: "step-heading" },
        el(
          "div",
          null,
          el("h2", null, "1. Wybierz 2 śniadania"),
          el(
            "p",
            { className: "step-meta" },
            "Kliknięcie 3. śniadania płynnie przesuwa kolejkę — zawsze masz wybraną parę na 4 dni."
          )
        ),
        el(
          "button",
          {
            type: "button",
            className: "swap-order-btn",
            onClick: () => {
              const tmp = sel.breakfastA;
              sel.breakfastA = sel.breakfastB;
              sel.breakfastB = tmp;
              renderPlannerView();
            }
          },
          "Zamień Dni 1/3 ↔ 2/4"
        )
      ),
      el("div", { className: "choice-grid" }, breakfastCards)
    );

    function renderBlockStep(stepNumber, heading, daysHint, nameAttr, blocks, selectedId, onSelect) {
      const cards = blocks.map((block) => {
        const isChecked = block.id === selectedId;
        return el(
          "label",
          { className: "choice-card" },
          el("input", {
            type: "radio",
            name: nameAttr,
            className: "choice-input",
            checked: isChecked,
            onChange: () => {
              onSelect(block.id);
              renderPlannerView();
            }
          }),
          el("span", { className: "choice-check", "aria-hidden": "true" }),
          el(
            "div",
            { className: "block-photos" },
            el(
              "div",
              { className: "block-photo-slot" },
              el("img", {
                src: block.day1.image,
                alt: block.day1.title,
                loading: "lazy"
              }),
              el("span", { className: "block-photo-label" }, "Dzień 1")
            ),
            el(
              "div",
              { className: "block-photo-slot" },
              el("img", {
                src: block.day2.image,
                alt: block.day2.title,
                loading: "lazy"
              }),
              el("span", { className: "block-photo-label" }, "Dzień 2")
            )
          ),
          el(
            "div",
            { className: "choice-body" },
            el("span", { className: "choice-badge" }, daysHint),
            el("h3", null, block.title),
            el("p", { className: "step-meta" }, `${block.day1.title} + ${block.day2.title}`),
            el(
              "div",
              { className: "choice-actions" },
              el(
                "button",
                {
                  type: "button",
                  className: "preview-btn",
                  onClick: (e) => {
                    e.stopPropagation();
                    e.preventDefault();
                    openRecipeDialog("block", block);
                  }
                },
                "Zobacz przepisy"
              )
            )
          )
        );
      });

      return el(
        "section",
        { className: "planner-step" },
        el(
          "div",
          { className: "step-heading" },
          el(
            "div",
            null,
            el("h2", null, `${stepNumber}. ${heading}`),
            el("p", { className: "step-meta" }, `Zaplanowane na: ${daysHint}`)
          )
        ),
        el("div", { className: "choice-grid-blocks" }, cards)
      );
    }

    const poultryDaysHint = sel.beefFirst ? "Dni 3–4" : "Dni 1–2";
    const beefDaysHint = sel.beefFirst ? "Dni 1–2" : "Dni 3–4";

    const stepPoultry = renderBlockStep(
      sel.beefFirst ? 3 : 2,
      "Blok drobiowy (2 dni)",
      poultryDaysHint,
      "poultryBlock",
      DATA.lunchBlocks.poultry,
      sel.poultryBlock,
      (id) => {
        sel.poultryBlock = id;
      }
    );

    const stepBeef = renderBlockStep(
      sel.beefFirst ? 2 : 3,
      "Blok wołowy <10% tł. (2 dni)",
      beefDaysHint,
      "beefBlock",
      DATA.lunchBlocks.beef,
      sel.beefBlock,
      (id) => {
        sel.beefBlock = id;
      }
    );

    // Step 4: Blenders
    const blenderCards = DATA.blenders.map((bl) => {
      const isChecked = bl.id === sel.blender;
      return el(
        "label",
        { className: "choice-card" },
        el("input", {
          type: "radio",
          name: "blender",
          className: "choice-input",
          checked: isChecked,
          onChange: () => {
            sel.blender = bl.id;
            renderPlannerView();
          }
        }),
        el("span", { className: "choice-check", "aria-hidden": "true" }),
        el("img", {
          className: "choice-photo",
          src: bl.image,
          alt: bl.title,
          loading: "lazy"
        }),
        el(
          "div",
          { className: "choice-body" },
          el("span", { className: "choice-badge" }, "Codziennie wieczorem"),
          el("h3", null, bl.title),
          bl.tagline ? el("p", { className: "step-meta" }, bl.tagline) : null,
          el(
            "div",
            { className: "choice-actions" },
            el("span", { className: "step-meta" }, bl.prepTime || "3 min"),
            el(
              "button",
              {
                type: "button",
                className: "preview-btn",
                style: "margin-inline-start: auto;",
                onClick: (e) => {
                  e.stopPropagation();
                  e.preventDefault();
                  openRecipeDialog("single", bl);
                }
              },
              "Zobacz przepis"
            )
          )
        )
      );
    });

    const stepBlender = el(
      "section",
      { className: "planner-step" },
      el(
        "div",
        { className: "step-heading" },
        el(
          "div",
          null,
          el("h2", null, "4. Wieczorny blender"),
          el("p", { className: "step-meta" }, "Na wszystkie 4 wieczory cyklu.")
        )
      ),
      el("div", { className: "choice-grid" }, blenderCards)
    );

    const bA = getBreakfast(sel.breakfastA);
    const bB = getBreakfast(sel.breakfastB);
    const pBlock = getPoultryBlock(sel.poultryBlock);
    const bfBlock = getBeefBlock(sel.beefBlock);
    const blObj = getBlender(sel.blender);

    const plannerBar = el(
      "div",
      { className: "planner-bar" },
      el(
        "div",
        { className: "planner-bar-summary" },
        el(
          "strong",
          null,
          `${formatDateShortPL(plannerDraft.startDate)} – ${formatDateShortPL(endDate)}`
        ),
        el(
          "span",
          { className: "step-meta" },
          `${bA.shortTitle || bA.title} / ${bB.shortTitle || bB.title} · ${
            sel.beefFirst ? `${bfBlock.title} → ${pBlock.title}` : `${pBlock.title} → ${bfBlock.title}`
          } · ${blObj.shortTitle || blObj.title}`
        ),
        overlaps.length > 0
          ? el("span", { className: "planner-overlap-note" }, "Zastąpi istniejący plan w tych dniach")
          : null
      ),
      el(
        "button",
        {
          type: "button",
          className: "btn-primary",
          onClick: () => {
            const newCycle = createCycle(plannerDraft.startDate, sel);
            const overlapIds = new Set(getOverlappingCycles(newCycle.startDate).map((c) => c.id));
            state.cycles = state.cycles
              .filter((c) => !overlapIds.has(c.id))
              .concat(newCycle)
              .sort((a, b) => a.startDate.localeCompare(b.startDate));
            state.selectedDate = newCycle.startDate;
            state.activeShoppingCycleId = newCycle.id;
            const d = parseISO(newCycle.startDate);
            calendarMonth = { year: d.getFullYear(), monthIndex: d.getMonth() };
            state.view = "calendar";
            saveState();
            renderAll();
            showToast(
              `Zapisano plan na ${formatDateShortPL(newCycle.startDate)} – ${formatDateShortPL(addDaysISO(newCycle.startDate, 3))}.`,
              {
                label: "Przejdź do zakupów",
                onClick: () => switchView("shopping")
              }
            );
          }
        },
        "Zapisz plan na 4 dni"
      )
    );

    const shell = el(
      "div",
      { className: "planner-shell" },
      header,
      stepBreakfasts,
      sel.beefFirst ? [stepBeef, stepPoultry] : [stepPoultry, stepBeef],
      stepBlender,
      plannerBar
    );

    dom.viewPlanner.appendChild(shell);
  }

  // --- Shopping View ---
  function copyTextToClipboard(text) {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
      return navigator.clipboard.writeText(text).then(
        () => true,
        () => fallbackCopy(text)
      );
    }
    return Promise.resolve(fallbackCopy(text));
  }

  function fallbackCopy(text) {
    try {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.setAttribute("readonly", "");
      ta.style.position = "fixed";
      ta.style.left = "-9999px";
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand("copy");
      ta.remove();
      return ok;
    } catch {
      return false;
    }
  }

  function formatMissingListForClipboard(cycle, list) {
    const startShort = formatDateShortPL(cycle.startDate);
    const endShort = formatDateShortPL(addDaysISO(cycle.startDate, 3));
    const lines = [`Zakupy Carrefour (${startShort} – ${endShort}):`];

    for (const aisle of list.aisles) {
      const missing = aisle.items.filter((i) => !i.checked);
      if (missing.length === 0) continue;
      lines.push("");
      lines.push(`— ${aisle.name} —`);
      for (const item of missing) {
        const hint = item.packHint ? ` (${item.packHint})` : "";
        lines.push(`[ ] ${item.name}: ${item.formattedQty}${hint}`);
        if (item.location) lines.push(`    Gdzie: ${item.location}`);
        if (item.substitute) lines.push(`    Zamiennik: ${item.substitute}`);
      }
    }

    const missingCustom = (cycle.customItems || []).filter((i) => !i.checked);
    if (missingCustom.length > 0) {
      lines.push("");
      lines.push("— Własne pozycje —");
      for (const item of missingCustom) {
        lines.push(`[ ] ${item.name}${item.amount ? `: ${item.amount}` : ""}`);
      }
    }

    const missingPantry = list.pantryItems.filter((i) => !i.checked);
    if (missingPantry.length > 0) {
      lines.push("");
      lines.push("— Sprawdź w domu —");
      for (const item of missingPantry) {
        lines.push(`[ ] ${item.name}`);
        if (item.location) lines.push(`    Gdzie: ${item.location}`);
        if (item.substitute) lines.push(`    Zamiennik: ${item.substitute}`);
      }
    }

    return lines.join("\n");
  }

  function buildShareCycleUrl(cycle) {
    if (!cycle) return null;
    if (window.location.protocol !== "http:" && window.location.protocol !== "https:") {
      return null;
    }
    const sel = normalizeSelection(cycle.selection);
    const url = new URL(window.location.origin + window.location.pathname);
    url.searchParams.set(
      "plan",
      [
        cycle.startDate,
        sel.breakfastA,
        sel.breakfastB,
        sel.poultryBlock,
        sel.beefBlock,
        sel.blender,
        sel.beefFirst ? "1" : "0"
      ].join("|")
    );
    url.searchParams.set("view", "shopping");

    const custom = (cycle.customItems || [])
      .filter((item) => item && item.name && !item.checked)
      .map((item) => ({ n: item.name, a: item.amount || "" }));
    if (custom.length > 0) {
      url.searchParams.set("custom", JSON.stringify(custom));
    }
    return url.toString();
  }

  function importCycleFromUrl() {
    const params = new URLSearchParams(window.location.search);
    const rawPlan = params.get("plan");
    if (!rawPlan) return null;

    const parts = rawPlan.split("|");
    if (parts.length < 7) return null;
    const [startDate, breakfastA, breakfastB, poultryBlock, beefBlock, blender, beefFirstFlag] = parts;
    if (!isValidISO(startDate)) return null;

    const selection = normalizeSelection({
      breakfastA,
      breakfastB,
      poultryBlock,
      beefBlock,
      blender,
      beefFirst: beefFirstFlag === "1"
    });

    let importedCustom = [];
    const rawCustom = params.get("custom");
    if (rawCustom) {
      try {
        const parsed = JSON.parse(rawCustom);
        if (Array.isArray(parsed)) {
          importedCustom = parsed
            .filter((item) => item && typeof item.n === "string" && item.n.trim())
            .map((item) => ({
              id: generateId("item"),
              name: item.n.trim(),
              amount: typeof item.a === "string" ? item.a.trim() : "",
              checked: false
            }));
        }
      } catch {
        // Ignoruj uszkodzony parametr custom
      }
    }

    let target = state.cycles.find((c) => c.startDate === startDate);
    if (target) {
      target.selection = selection;
      if (importedCustom.length > 0) {
        const existingNames = new Set((target.customItems || []).map((i) => i.name.toLowerCase()));
        if (!Array.isArray(target.customItems)) target.customItems = [];
        for (const item of importedCustom) {
          if (!existingNames.has(item.name.toLowerCase())) {
            target.customItems.push(item);
          }
        }
      }
    } else {
      target = createCycle(startDate, selection);
      target.customItems = importedCustom;
      state.cycles.push(target);
      state.cycles.sort((a, b) => a.startDate.localeCompare(b.startDate));
    }

    state.activeShoppingCycleId = target.id;
    state.selectedDate = target.startDate;
    const targetView = params.get("view");
    if (["calendar", "planner", "shopping"].includes(targetView)) {
      state.view = targetView;
    }
    saveState();

    try {
      window.history.replaceState({}, "", window.location.pathname);
    } catch {
      // Ignoruj błędy historii
    }

    return target;
  }

  function renderShoppingView() {
    if (!dom.viewShopping) return;
    clearNode(dom.viewShopping);

    const cycle = getActiveShoppingCycle();
    if (!cycle) {
      dom.viewShopping.appendChild(
        el(
          "div",
          { className: "shopping-shell" },
          el(
            "div",
            { className: "empty-state" },
            el("p", null, "Brak zapisanych cykli — ułóż najpierw 4-dniowy plan w zakładce „Nowy plan”."),
            el(
              "button",
              {
                type: "button",
                className: "btn-primary",
                style: "margin-block-start: 1rem;",
                onClick: () => switchView("planner")
              },
              "Przejdź do planera"
            )
          )
        )
      );
      return;
    }

    state.activeShoppingCycleId = cycle.id;
    const list = buildShoppingList(cycle);
    const customItems = cycle.customItems || [];
    const customChecked = customItems.filter((i) => i.checked).length;

    const totalCount = list.totalBuyCount + customItems.length;
    const checkedCount = list.checkedBuyCount + customChecked;
    const pct = totalCount > 0 ? Math.round((checkedCount / totalCount) * 100) : 0;

    const cycleOptions = state.cycles.map((c) => {
      const label = `${formatDateShortPL(c.startDate)} – ${formatDateShortPL(addDaysISO(c.startDate, 3))}`;
      return el(
        "option",
        { value: c.id, selected: c.id === cycle.id },
        label
      );
    });

    const header = el(
      "div",
      { className: "shopping-header" },
      el(
        "div",
        { style: "display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 0.75rem;" },
        el("h1", null, "Lista zakupów · Carrefour"),
        el(
          "select",
          {
            className: "shopping-cycle-select",
            "aria-label": "Wybierz cykl do zakupów",
            onChange: (e) => {
              state.activeShoppingCycleId = e.target.value;
              saveState();
              renderShoppingView();
              updateNavAndBadge();
            }
          },
          cycleOptions
        )
      ),
      el(
        "div",
        { style: "display: flex; align-items: center; gap: 0.85rem;" },
        el(
          "div",
          {
            className: "progress-track",
            role: "progressbar",
            "aria-valuenow": String(pct),
            "aria-valuemin": "0",
            "aria-valuemax": "100"
          },
          el("div", { className: "progress-fill", style: `inline-size: ${pct}%` })
        ),
        el("span", { className: "shopping-count" }, `${checkedCount} / ${totalCount}`)
      )
    );

    const searchInput = el("input", {
      type: "search",
      className: "search-input",
      placeholder: "Szukaj produktu lub dania…",
      value: shoppingSearch,
      onInput: (e) => {
        shoppingSearch = e.target.value;
        const pos = e.target.selectionStart;
        renderShoppingView();
        const fresh = dom.viewShopping.querySelector(".search-input");
        if (fresh) {
          fresh.focus();
          if (typeof pos === "number") fresh.setSelectionRange(pos, pos);
        }
      }
    });

    const toolbar = el(
      "div",
      { className: "shopping-toolbar" },
      searchInput,
      el(
        "label",
        { className: "toggle-label" },
        el("input", {
          type: "checkbox",
          checked: shoppingHideChecked,
          onChange: (e) => {
            shoppingHideChecked = e.target.checked;
            renderShoppingView();
          }
        }),
        el("span", null, "Ukryj kupione")
      ),
      el(
        "button",
        {
          type: "button",
          className: "ghost-btn",
          onClick: async () => {
            const text = formatMissingListForClipboard(cycle, list);
            const ok = await copyTextToClipboard(text);
            showToast(ok ? "Skopiowano brakujące produkty do schowka." : "Nie udało się skopiować listy.");
          }
        },
        "Kopiuj brakujące"
      ),
      el(
        "button",
        {
          type: "button",
          className: "ghost-btn",
          onClick: async () => {
            const shareUrl = buildShareCycleUrl(cycle);
            if (!shareUrl) {
              showToast("Ten przycisk zadziała w wersji online (Vercel) — tutaj użyj „Kopiuj brakujące”.");
              return;
            }
            const ok = await copyTextToClipboard(shareUrl);
            showToast(
              ok
                ? "Skopiowano link z tym planem — wklej go w Safari na iPhonie!"
                : "Nie udało się skopiować linku."
            );
          }
        },
        "Wyślij na telefon"
      ),
      el(
        "button",
        {
          type: "button",
          className: "text-btn",
          onClick: () => {
            cycle.checkedIngredients = {};
            cycle.customItems = (cycle.customItems || []).map((i) => ({ ...i, checked: false }));
            saveState();
            renderShoppingView();
            updateNavAndBadge();
            showToast("Wyczyszczono odznaczenia zakupów.");
          }
        },
        "Wyczyść odznaczenia"
      )
    );

    const query = shoppingSearch.trim().toLowerCase();

    function matchesSearch(name, usedIn = [], substitute = "", location = "") {
      if (!query) return true;
      if (name.toLowerCase().includes(query)) return true;
      if (substitute && substitute.toLowerCase().includes(query)) return true;
      if (location && location.toLowerCase().includes(query)) return true;
      return usedIn.some((u) => u.toLowerCase().includes(query));
    }

    const aisleCards = [];
    for (const aisle of list.aisles) {
      const visibleItems = aisle.items.filter((item) => {
        if (shoppingHideChecked && item.checked) return false;
        return matchesSearch(item.name, item.usedIn, item.substitute, item.location);
      });
      if (visibleItems.length === 0) continue;

      aisleCards.push(
        el(
          "section",
          { className: "aisle-card" },
          el("h2", { className: "aisle-title" }, aisle.name),
          el(
            "ul",
            { className: "shop-list" },
            visibleItems.map((item) =>
              el(
                "li",
                { className: "shop-row" },
                el(
                  "label",
                  { className: "shop-item" },
                  el("input", {
                    type: "checkbox",
                    checked: item.checked,
                    onChange: (e) => {
                      if (!cycle.checkedIngredients) cycle.checkedIngredients = {};
                      if (e.target.checked) {
                        cycle.checkedIngredients[item.id] = true;
                      } else {
                        delete cycle.checkedIngredients[item.id];
                      }
                      saveState();
                      renderShoppingView();
                      updateNavAndBadge();
                    }
                  }),
                  el(
                    "div",
                    { style: "flex: 1; min-inline-size: 0;" },
                    el(
                      "div",
                      { style: "display: flex; flex-wrap: wrap; justify-content: space-between; gap: 0.25rem 0.6rem;" },
                      el("span", null, item.name),
                      el(
                        "span",
                        { className: "shop-qty" },
                        item.formattedQty,
                        item.packHint
                          ? el("span", { className: "shop-hint" }, ` (${item.packHint})`)
                          : null
                      )
                    ),
                    el(
                      "span",
                      { className: "shop-used-in" },
                      item.usedIn.join(" · "),
                      item.notes ? ` — ${item.notes}` : ""
                    ),
                    item.location
                      ? el(
                          "span",
                          { className: "shop-spot" },
                          el("strong", null, "Gdzie w Carrefourze: "),
                          item.location
                        )
                      : null,
                    item.substitute
                      ? el(
                          "span",
                          { className: "shop-sub" },
                          el("strong", null, "Zamiennik: "),
                          item.substitute
                        )
                      : null
                  )
                )
              )
            )
          )
        )
      );
    }

    // Custom items card (if any visible custom items exist)
    const visibleCustom = customItems.filter((item) => {
      if (shoppingHideChecked && item.checked) return false;
      return matchesSearch(item.name);
    });

    if (visibleCustom.length > 0) {
      aisleCards.push(
        el(
          "section",
          { className: "aisle-card" },
          el("h2", { className: "aisle-title" }, "Własne pozycje"),
          el(
            "ul",
            { className: "shop-list" },
            visibleCustom.map((item) =>
              el(
                "li",
                { className: "shop-row" },
                el(
                  "label",
                  { className: "shop-item" },
                  el("input", {
                    type: "checkbox",
                    checked: item.checked,
                    onChange: (e) => {
                      item.checked = e.target.checked;
                      saveState();
                      renderShoppingView();
                      updateNavAndBadge();
                    }
                  }),
                  el(
                    "div",
                    { style: "display: flex; flex: 1; flex-wrap: wrap; justify-content: space-between; gap: 0.25rem 0.6rem;" },
                    el("span", null, item.name),
                    item.amount ? el("span", { className: "shop-qty" }, item.amount) : null
                  )
                ),
                el(
                  "button",
                  {
                    type: "button",
                    className: "text-btn-danger",
                    style: "align-self: center;",
                    "aria-label": `Usuń ${item.name}`,
                    onClick: () => {
                      cycle.customItems = cycle.customItems.filter((c) => c.id !== item.id);
                      saveState();
                      renderShoppingView();
                      updateNavAndBadge();
                    }
                  },
                  "Usuń"
                )
              )
            )
          )
        )
      );
    }

    let customNameVal = "";
    let customAmountVal = "";
    const customForm = el(
      "form",
      {
        className: "custom-item-form",
        onSubmit: (e) => {
          e.preventDefault();
          const name = customNameVal.trim();
          if (!name) return;
          if (!Array.isArray(cycle.customItems)) cycle.customItems = [];
          cycle.customItems.push({
            id: generateId("custom"),
            name,
            amount: customAmountVal.trim(),
            checked: false
          });
          saveState();
          renderShoppingView();
          updateNavAndBadge();
        }
      },
      el("input", {
        type: "text",
        style: "flex: 2 1 200px;",
        placeholder: "Dodaj własny produkt (np. ręcznik papierowy)…",
        required: true,
        onInput: (e) => {
          customNameVal = e.target.value;
        }
      }),
      el("input", {
        type: "text",
        style: "flex: 1 1 130px;",
        placeholder: "Ilość (opcjonalnie)",
        onInput: (e) => {
          customAmountVal = e.target.value;
        }
      }),
      el("button", { type: "submit", className: "ghost-btn" }, "Dodaj do listy")
    );

    const aislesGrid =
      aisleCards.length > 0
        ? el("div", { className: "aisles-grid" }, aisleCards)
        : el("p", { className: "empty-state" }, "Brak pasujących produktów do wyświetlenia.");

    // Pantry card ("Sprawdź w domu")
    const visiblePantry = list.pantryItems.filter((item) => {
      if (shoppingHideChecked && item.checked) return false;
      return matchesSearch(item.name, item.usedIn, item.substitute, item.location);
    });

    const pantryCard =
      visiblePantry.length > 0
        ? el(
            "section",
            { className: "pantry-card" },
            el("h2", { className: "aisle-title" }, "Sprawdź w domu (baza kuchenna)"),
            el(
              "ul",
              { className: "shop-list" },
              visiblePantry.map((item) =>
                el(
                  "li",
                  { className: "shop-row" },
                  el(
                    "label",
                    { className: "shop-item" },
                    el("input", {
                      type: "checkbox",
                      checked: item.checked,
                      onChange: (e) => {
                        if (!cycle.checkedIngredients) cycle.checkedIngredients = {};
                        if (e.target.checked) {
                          cycle.checkedIngredients[item.id] = true;
                        } else {
                          delete cycle.checkedIngredients[item.id];
                        }
                        saveState();
                        renderShoppingView();
                        updateNavAndBadge();
                      }
                    }),
                    el(
                      "div",
                      { style: "flex: 1; min-inline-size: 0;" },
                      el("span", null, item.name),
                      el(
                        "span",
                        { className: "shop-used-in" },
                        item.usedIn.join(" · "),
                        item.notes ? ` — ${item.notes}` : ""
                      ),
                      item.location
                        ? el(
                            "span",
                            { className: "shop-spot" },
                            el("strong", null, "Gdzie w Carrefourze: "),
                            item.location
                          )
                        : null,
                      item.substitute
                        ? el(
                            "span",
                            { className: "shop-sub" },
                            el("strong", null, "Zamiennik: "),
                            item.substitute
                          )
                        : null
                    )
                  )
                )
              )
            )
          )
        : null;

    const shell = el(
      "div",
      { className: "shopping-shell" },
      header,
      toolbar,
      customForm,
      aislesGrid,
      pantryCard
    );
    dom.viewShopping.appendChild(shell);
  }

  // --- Movement View ---
  function renderMovementView() {
    clearNode(dom.viewMovement);
    const mov = DATA.movement;
    if (!mov) return;

    const currentMonday = getMondayISO(getTodayISO());
    const activeWeekISO = addDaysISO(currentMonday, movementWeekOffset * 7);
    const activeWeekEndISO = addDaysISO(activeWeekISO, 6);
    const weekRecord = getMovementWeekRecord(activeWeekISO);

    const header = el(
      "header",
      { className: "section-header" },
      el(
        "div",
        null,
        el("h1", null, mov.title),
        el("p", { className: "section-subtitle" }, mov.subtitle)
      ),
      el(
        "div",
        { className: "week-nav-bar" },
        el(
          "button",
          {
            type: "button",
            className: "icon-btn",
            "aria-label": "Poprzedni tydzień",
            onClick: () => {
              movementWeekOffset -= 1;
              renderMovementView();
            }
          },
          "‹"
        ),
        el(
          "span",
          { className: "week-range-label" },
          `${formatDateShortPL(activeWeekISO)} – ${formatDateShortPL(activeWeekEndISO)}`
        ),
        movementWeekOffset !== 0
          ? el(
              "button",
              {
                type: "button",
                className: "text-btn",
                onClick: () => {
                  movementWeekOffset = 0;
                  renderMovementView();
                }
              },
              "Ten tydzień"
            )
          : null,
        el(
          "button",
          {
            type: "button",
            className: "icon-btn",
            "aria-label": "Następny tydzień",
            onClick: () => {
              movementWeekOffset += 1;
              renderMovementView();
            }
          },
          "›"
        )
      )
    );

    const trackerCards = (mov.weeklyTargets || []).map((targetSpec) => {
      const slots = weekRecord[targetSpec.id] || [];
      const doneCount = slots.filter(Boolean).length;
      const isComplete = doneCount >= targetSpec.target;

      return el(
        "div",
        {
          className: `tracker-card${targetSpec.optional ? " is-optional" : ""}${isComplete ? " is-complete" : ""}`
        },
        el(
          "div",
          { className: "tracker-card-head" },
          el(
            "div",
            null,
            el("h2", { className: "tracker-title" }, targetSpec.label),
            el("p", { className: "tracker-hint" }, targetSpec.hint)
          ),
          el(
            "span",
            { className: "tracker-counter" },
            `${doneCount} / ${targetSpec.target}`
          )
        ),
        el(
          "div",
          { className: "tracker-slots", role: "group", "aria-label": targetSpec.label },
          slots.map((checked, idx) =>
            el(
              "button",
              {
                type: "button",
                className: `slot-btn${checked ? " is-done" : ""}`,
                "aria-pressed": checked ? "true" : "false",
                "aria-label": `${targetSpec.label} — sesja ${idx + 1}`,
                onClick: () => {
                  const rec = getMovementWeekRecord(activeWeekISO);
                  rec[targetSpec.id][idx] = !rec[targetSpec.id][idx];
                  saveState();
                  renderMovementView();
                }
              },
              el("span", { className: "slot-check", "aria-hidden": "true" }, checked ? "✓" : ""),
              el("span", null, `#${idx + 1}`)
            )
          )
        )
      );
    });

    const trackerGrid = el("section", { className: "tracker-grid" }, trackerCards);

    const gym = mov.gymPlan;
    const gymCard = el(
      "section",
      { className: "movement-card" },
      el(
        "div",
        { className: "movement-card-head" },
        el("span", { className: "meal-kicker" }, "Medicover Sport · 2× / tydzień"),
        el("h2", null, "Siłownia (Siła → Cardio)"),
        el("p", { className: "step-meta" }, `${gym.frequency} · ${gym.duration}`)
      ),
      el(
        "div",
        { className: "order-callout" },
        el("strong", null, "Zasada kolejności: "),
        gym.orderRule
      ),
      el(
        "div",
        { className: "movement-subblock" },
        el("h3", null, "Najlepsze okna czasowe"),
        el(
          "ul",
          { className: "compact-bullet-list" },
          (gym.bestWindows || []).map((win) => el("li", null, win))
        )
      ),
      el(
        "div",
        { className: "movement-subblock" },
        el("h3", null, "Część 1 · Siła FBW (30–35 min)"),
        el("p", { className: "step-meta" }, gym.strengthNote),
        el(
          "ul",
          { className: "exercise-list" },
          (gym.strengthExercises || []).map((ex) =>
            el(
              "li",
              { className: "exercise-item" },
              el(
                "div",
                { className: "exercise-top" },
                el("strong", null, ex.name),
                el("span", { className: "choice-badge" }, ex.sets)
              ),
              el("p", { className: "exercise-note" }, ex.note)
            )
          )
        )
      ),
      el(
        "div",
        { className: "movement-subblock" },
        el("h3", null, "Część 2 · Cardio pod VO2max (15–20 min)"),
        el("p", { className: "step-meta" }, gym.cardioBlock.equipment),
        el(
          "ul",
          { className: "compact-bullet-list" },
          (gym.cardioBlock.phases || []).map((ph) =>
            el("li", null, el("strong", null, `${ph.stage}: `), ph.desc)
          )
        )
      )
    );

    const mat = mov.matPlan;
    const matCard = el(
      "section",
      { className: "movement-card" },
      el(
        "div",
        { className: "movement-card-head" },
        el("span", { className: "meal-kicker" }, "W domu · dni bez siłowni"),
        el("h2", null, "Mata i stabilizacja L5-S1"),
        el("p", { className: "step-meta" }, mat.frequency)
      ),
      el(
        "div",
        { className: "order-callout is-sage" },
        el("strong", null, "Pora dnia (L5-S1): "),
        mat.timingRule
      ),
      el(
        "ul",
        { className: "exercise-list" },
        (mat.exercises || []).map((ex) =>
          el(
            "li",
            { className: "exercise-item" },
            el(
              "div",
              { className: "exercise-top" },
              el("strong", null, ex.name),
              el("span", { className: "choice-badge" }, ex.dose)
            ),
            el("p", { className: "exercise-note" }, ex.note)
          )
        )
      )
    );

    const run = mov.runningPlan;
    const runAndHabitsCard = el(
      "section",
      { className: "movement-card" },
      el(
        "div",
        { className: "movement-card-head" },
        el("span", { className: "meal-kicker" }, "Opcjonalnie + tło dnia"),
        el("h2", null, "Spokojny bieg i nawyki przy biurku"),
        el("p", { className: "step-meta" }, `${run.frequency} · ${run.duration}`)
      ),
      el(
        "div",
        { className: "movement-subblock" },
        el("h3", null, "Zasady biegania zimą i przy T1D"),
        el(
          "ul",
          { className: "compact-bullet-list" },
          (run.rules || []).map((r) => el("li", null, r))
        )
      ),
      el(
        "div",
        { className: "movement-subblock" },
        el("h3", null, "Nawyki w ciągu dnia (zamiast spacerów bez celu)"),
        el(
          "ul",
          { className: "compact-bullet-list" },
          (mov.dailyHabits || []).map((h) => el("li", null, h))
        )
      )
    );

    const rightColumn = el("div", { className: "movement-side-col" }, matCard, runAndHabitsCard);
    const movementGrid = el("div", { className: "movement-grid" }, gymCard, rightColumn);

    const placesSection = el(
      "section",
      { className: "movement-section-block" },
      el(
        "div",
        { className: "step-heading" },
        el(
          "div",
          null,
          el("h2", null, "Placówki Medicover Sport (pieszo spod Galerii Krakowskiej)"),
          el("p", { className: "step-meta" }, mov.excludedNote)
        )
      ),
      el(
        "div",
        { className: "places-grid" },
        (mov.places || []).map((pl) =>
          el(
            "article",
            { className: "place-card" },
            el("span", { className: "choice-badge" }, pl.rank),
            el("h3", null, pl.name),
            el("p", { className: "place-address" }, pl.address),
            el("p", { className: "place-terms" }, pl.terms),
            el("p", { className: "place-note" }, pl.note)
          )
        )
      )
    );

    const safetySection = el(
      "section",
      { className: "safety-banner" },
      el("h2", null, "Bezpiecznik MiniMed 780G przy ruchu"),
      el(
        "ul",
        { className: "safety-list" },
        (mov.pumpSafety || []).map((item) =>
          el("li", null, el("strong", null, `${item.label}: `), item.text)
        )
      )
    );

    const shell = el(
      "div",
      { className: "movement-shell" },
      header,
      trackerGrid,
      movementGrid,
      placesSection,
      safetySection
    );
    dom.viewMovement.appendChild(shell);
  }

  // --- Knowledge Base View ---
  function buildKnowledgeMarkdown() {
    const kb = DATA.knowledgeBase;
    const mov = DATA.movement;
    if (!kb) return "";

    const lines = [
      `# ${kb.title}`,
      `> Stan na: ${kb.updatedAt}`,
      "",
      "## Profil i parametry bazowe"
    ];

    for (const item of kb.profileItems || []) {
      lines.push(`- **${item.label}:** ${item.value}`);
    }

    for (const pillar of kb.pillars || []) {
      lines.push("", `## ${pillar.title}`, pillar.summary);
      for (const pt of pillar.points || []) {
        lines.push(`- ${pt}`);
      }
    }

    lines.push("", "## Rytm dnia i suplementacja");
    for (const step of DATA.dailyRhythm || []) {
      lines.push(`- **${step.time} — ${step.title}:** ${step.text}`);
    }
    lines.push("", "### Suplementacja bazowa");
    for (const supp of DATA.supplements || []) {
      lines.push(`- **${supp.name}** (${supp.dose}): ${supp.timing}`);
    }

    if (mov) {
      lines.push("", `## ${mov.title}`);
      lines.push(`- **Siłownia (${mov.gymPlan.frequency}):** ${mov.gymPlan.duration}. ${mov.gymPlan.orderRule}`);
      lines.push(`- **Mata w domu (${mov.matPlan.frequency}):** ${mov.matPlan.timingRule}`);
      lines.push(`- **Bieg opcjonalny (${mov.runningPlan.frequency}):** ${mov.runningPlan.duration}.`);
      lines.push(`- **Placówka bazowa:** ${mov.places[0].name}, ${mov.places[0].address} (${mov.places[0].terms})`);
    }

    lines.push("", "## Checklista kontrolna dla Muse AI");
    (kb.museAuditChecklist || []).forEach((row, idx) => {
      lines.push(`${idx + 1}. **${row.area}** (${row.target}) — ${row.question}`);
    });

    return lines.join("\n");
  }

  function renderKnowledgeView() {
    clearNode(dom.viewKnowledge);
    const kb = DATA.knowledgeBase;
    if (!kb) return;

    const header = el(
      "header",
      { className: "section-header" },
      el(
        "div",
        null,
        el("span", { className: "meal-kicker" }, `Stan na ${kb.updatedAt} · Źródło prawdy dla Muse AI`),
        el("h1", null, kb.title),
        el("p", { className: "section-subtitle" }, kb.subtitle)
      ),
      el(
        "div",
        { className: "kb-actions" },
        el(
          "button",
          {
            type: "button",
            className: "btn-primary",
            onClick: () => {
              copyTextToClipboard(buildKnowledgeMarkdown()).then((ok) => {
                showToast(
                  ok
                    ? "Skopiowano bazę wiedzy (Markdown) — wklej do Muse AI"
                    : "Nie udało się skopiować — otwórz zdrowie.md obok"
                );
              });
            }
          },
          "Kopiuj bazę dla AI"
        ),
        el(
          "a",
          {
            href: kb.markdownUrl || "zdrowie.md",
            target: "_blank",
            rel: "noopener",
            className: "ghost-btn"
          },
          "Otwórz zdrowie.md ↗"
        )
      )
    );

    const profileCard = el(
      "section",
      { className: "kb-section-card" },
      el("h2", null, "Profil i parametry bazowe"),
      el(
        "dl",
        { className: "kb-profile-grid" },
        (kb.profileItems || []).map((item) =>
          el(
            "div",
            { className: "kb-profile-item" },
            el("dt", null, item.label),
            el("dd", null, item.value)
          )
        )
      )
    );

    const pillarsGrid = el(
      "section",
      { className: "kb-pillars-grid" },
      (kb.pillars || []).map((pillar) =>
        el(
          "article",
          { className: "kb-pillar-card" },
          el("span", { className: "choice-badge" }, pillar.tag),
          el("h2", null, pillar.title),
          el("p", { className: "kb-pillar-summary" }, pillar.summary),
          el(
            "ul",
            { className: "compact-bullet-list" },
            (pillar.points || []).map((pt) => el("li", null, pt))
          )
        )
      )
    );

    const rhythmAndSuppsCard = el(
      "section",
      { className: "kb-section-card" },
      el("h2", null, "Rytm dnia i suplementacja bazowa"),
      el(
        "div",
        { className: "kb-rhythm-split" },
        el(
          "ul",
          { className: "rhythm-list" },
          (DATA.dailyRhythm || []).map((step) =>
            el(
              "li",
              { className: "rhythm-item" },
              el("span", { className: "meal-kicker" }, step.time),
              el("strong", null, step.title),
              el("p", { className: "step-meta" }, step.text)
            )
          )
        ),
        el(
          "div",
          { className: "supplements-grid" },
          (DATA.supplements || []).map((supp) =>
            el(
              "div",
              { style: "display: grid; gap: 0.3rem; align-content: start;" },
              el("strong", null, supp.name),
              el("span", { className: "choice-badge" }, supp.dose),
              el("p", { className: "step-meta" }, supp.timing)
            )
          )
        )
      )
    );

    const auditCard = el(
      "section",
      { className: "kb-section-card kb-audit-card" },
      el(
        "div",
        { className: "step-heading" },
        el(
          "div",
          null,
          el("h2", null, "Checklista kontrolna dla Muse AI"),
          el(
            "p",
            { className: "step-meta" },
            "Na podstawie tych 7 punktów asystent rozlicza tydzień bez wciskania codziennego cardio ani zbędnych komplikacji."
          )
        )
      ),
      el(
        "ol",
        { className: "audit-list" },
        (kb.museAuditChecklist || []).map((row) =>
          el(
            "li",
            { className: "audit-item" },
            el(
              "div",
              { className: "audit-head" },
              el("strong", null, row.area),
              el("span", { className: "choice-badge" }, row.target)
            ),
            el("p", { className: "audit-question" }, row.question)
          )
        )
      )
    );

    const shell = el(
      "div",
      { className: "kb-shell" },
      header,
      profileCard,
      pillarsGrid,
      rhythmAndSuppsCard,
      auditCard
    );
    dom.viewKnowledge.appendChild(shell);
  }

  function renderAll() {
    applyTheme();
    updateNavAndBadge();
    if (state.view === "calendar") {
      renderCalendarView();
    } else if (state.view === "planner") {
      renderPlannerView();
    } else if (state.view === "shopping") {
      renderShoppingView();
    } else if (state.view === "movement") {
      renderMovementView();
    } else if (state.view === "knowledge") {
      renderKnowledgeView();
    }
  }

  function init() {
    cacheDom();
    setupDialog(dom.dialogRecipe);
    setupDialog(dom.dialogRhythm);

    if (dom.btnTheme) {
      dom.btnTheme.addEventListener("click", cycleTheme);
    }

    if (dom.btnRhythm) {
      dom.btnRhythm.addEventListener("click", openRhythmDialog);
    }

    for (const btn of dom.navButtons) {
      btn.addEventListener("click", () => {
        const targetView = btn.dataset.view;
        if (targetView === "planner" && state.view !== "planner") {
          plannerDraft = {
            startDate: getSuggestedNextStartDate(),
            selection: normalizeSelection(DATA.defaultSelection)
          };
        }
        switchView(targetView);
      });
    }

    const imported = importCycleFromUrl();
    renderAll();
    if (imported) {
      showToast(
        `Zaimportowano cykl (${formatDateShortPL(imported.startDate)} – ${formatDateShortPL(addDaysISO(imported.startDate, 3))})!`
      );
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
