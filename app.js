(function () {
  "use strict";

  const DATA = window.KUCHNIA_DATA;
  const Doc = window.KuchniaDoc;
  if (!DATA || !Doc) return;

  const DOC_KEY = "kuchnia_state_v3"; // wspólne dla urządzeń
  const PREFS_KEY = "kuchnia_prefs"; // tylko to urządzenie
  const LEGACY_KEY = "kuchnia_state_v2";
  const VIEWS = ["diet", "shopping", "movement", "knowledge"];

  const AISLE_ORDER = [
    "Mięso",
    "Nabiał i jaja",
    "Warzywa i świeże zioła",
    "Zamrażarka",
    "Suche, puszki i orzechy",
    "Sprawdź w domu"
  ];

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
      beefFirst: Boolean(raw.beefFirst !== undefined ? raw.beefFirst : def.beefFirst)
    };
  }

  function generateId(prefix) {
    return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
  }

  // --- Pamięć lokalna ---
  function readJson(key) {
    try {
      return JSON.parse(window.localStorage.getItem(key) || "null");
    } catch {
      return null;
    }
  }

  function writeJson(key, value) {
    try {
      window.localStorage.setItem(key, JSON.stringify(value));
    } catch {
      // Tryb prywatny lub brak miejsca: stan żyje do zamknięcia karty
    }
  }

  // Dane sprzed synchronizacji dostają najstarszy możliwy czas, więc nie nadpiszą nowszych.
  function migrateLegacy() {
    const old = readJson(LEGACY_KEY);
    const plan = old && old.plan;
    const doc = Doc.empty();
    if (!plan || typeof plan !== "object") return doc;
    if (plan.selection) doc.sel = { v: normalizeSelection(plan.selection), t: 1 };
    doc.day = { v: plan.activeDay, t: 1 };
    for (const [id, on] of Object.entries(plan.checkedIngredients || {})) {
      if (on) doc.checks[id] = { v: true, t: 1 };
    }
    (Array.isArray(plan.customItems) ? plan.customItems : []).forEach((item, i) => {
      if (item && item.name) {
        doc.custom[item.id || generateId("c")] = {
          name: String(item.name), amount: item.amount || "", checked: Boolean(item.checked), at: i + 1, t: 1
        };
      }
    });
    return Doc.sanitize(doc);
  }

  const storedDoc = readJson(DOC_KEY);
  let doc = storedDoc ? Doc.sanitize(storedDoc) : migrateLegacy();
  if (!storedDoc) writeJson(DOC_KEY, doc);

  const oldState = readJson(LEGACY_KEY) || {};
  const prefs = Object.assign(
    { theme: oldState.theme || "auto", view: oldState.view || "diet", hideChecked: false },
    readJson(PREFS_KEY)
  );
  if (!["auto", "light", "dark"].includes(prefs.theme)) prefs.theme = "auto";
  if (!VIEWS.includes(prefs.view)) prefs.view = "diet";

  const session = {
    meal: new Date().getHours() < 13 ? "breakfast" : "lunch",
    moveTab: "gym",
    openItems: new Set(),
    draft: null
  };

  let sync = null;
  let renderPending = false;

  const savePrefs = () => writeJson(PREFS_KEY, prefs);

  // Zmiana wspólnego stanu: zapis lokalny od razu, wysyłka w tle.
  function change(mutate) {
    const latest = readJson(DOC_KEY);
    const next = latest ? Doc.merge(doc, latest) : Doc.sanitize(doc);
    const now = Math.max(Date.now(), Doc.maxTime(next) + 1);
    mutate(next, now);
    doc = Doc.sanitize(next);
    writeJson(DOC_KEY, doc);
    if (sync) sync.changed();
  }

  function applyRemote(next) {
    doc = next;
    writeJson(DOC_KEY, doc);
    refreshFromOutside();
  }

  function refreshFromOutside() {
    const active = document.activeElement;
    // Nie wyrywaj pola spod palców podczas pisania
    if (active && active.matches("#workspace input[type=text]") && active.value) {
      renderPending = true;
      return;
    }
    renderPending = false;
    render();
  }

  // Widok planu w kształcie, którego używa agregacja zakupów
  function getPlan() {
    const checkedIngredients = {};
    for (const [id, c] of Object.entries(doc.checks)) {
      if (c.v) checkedIngredients[id] = true;
    }
    return {
      selection: normalizeSelection(doc.sel.v),
      activeDay: doc.day.v,
      checkedIngredients,
      customItems: Object.entries(doc.custom)
        .filter(([, c]) => !c.del)
        .map(([id, c]) => ({ id, ...c }))
        .sort((a, b) => a.at - b.at || a.id.localeCompare(b.id))
    };
  }

  const setCheck = (id, value) => change((d, t) => { d.checks[id] = { v: value, t }; });

  // --- Day meal mapping ---
  function getMealsForDay(plan, dayIndex) {
    const sel = plan.selection;
    const breakfast =
      dayIndex === 0 || dayIndex === 2
        ? getBreakfast(sel.breakfastA)
        : getBreakfast(sel.breakfastB);

    const isFirstHalf = dayIndex === 0 || dayIndex === 1;
    const useBeef = sel.beefFirst ? isFirstHalf : !isFirstHalf;
    const lunchBlock = useBeef ? getBeefBlock(sel.beefBlock) : getPoultryBlock(sel.poultryBlock);
    const isBlockDay1 = dayIndex % 2 === 0;
    const lunchDay = isBlockDay1 ? lunchBlock.day1 : lunchBlock.day2;

    return {
      breakfast,
      lunchBlock,
      lunchDay,
      isBlockDay1,
      proteinKind: useBeef ? "beef" : "poultry"
    };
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

    const sources = [
      { mult: 2, label: bA.shortTitle || bA.title, items: bA.shopping || [] },
      { mult: 2, label: bB.shortTitle || bB.title, items: bB.shopping || [] },
      { mult: 1, label: poultry.title, items: poultry.shopping || [] },
      { mult: 1, label: beef.title, items: beef.shopping || [] }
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

  const ICONS = {
    diet: '<path d="M7 3v7a2.5 2.5 0 0 0 5 0V3M9.5 3v18M17 21v-7M17 14c-2 0-3-2-3-5s1.300-6 3-6z"/>',
    shopping: '<path d="M4 8h16l-1.500 12h-13zM8.500 8V7a3.500 3.500 0 0 1 7 0v1"/>',
    movement: '<path d="M3 12h2M19 12h2M9 12h6M5 8.500v7M19 8.500v7M9 6v12M15 6v12"/>',
    knowledge: '<path d="M12 6.500C10 5 7 4.500 4 5v13.500c3-.5 6 0 8 1.500 2-1.500 5-2 8-1.500V5c-3-.5-6 0-8 1.500zM12 6.500V20"/>',
    devices: '<path d="M4 16V6a1 1 0 0 1 1-1h12a1 1 0 0 1 1 1v2M2.500 19H12M15 11h5.500v9H15z"/>',
    close: '<path d="M6 6l12 12M18 6L6 18"/>',
    chevron: '<path d="M6 9.500l6 6 6-6"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    trash: '<path d="M5 7h14M10 7V4.500h4V7M7 7l1 13h8l1-13"/>',
    swap: '<path d="M4 9h14l-3.500-3.500M20 15H6l3.500 3.500"/>',
    clock: '<circle cx="12" cy="12" r="8.500"/><path d="M12 7.500V12l3 2"/>'
  };

  function icon(name) {
    const span = document.createElement("span");
    span.className = "icon";
    span.setAttribute("aria-hidden", "true");
    span.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.750" stroke-linecap="round" stroke-linejoin="round">${ICONS[name]}</svg>`;
    return span;
  }

  const button = (className, label, onClick, iconName, attrs) =>
    el("button", { type: "button", className, onClick, ...attrs }, iconName ? icon(iconName) : null, label);

  let dom = {};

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

  function openDialog(dialog, title, ...content) {
    clearNode(dialog);
    const headingId = `${dialog.id}-title`;
    dialog.appendChild(
      el("div", { className: "dialog-shell" },
        el("div", { className: "dialog-head" },
          el("h2", { id: headingId }, title),
          button("round-btn", null, () => closeDialog(dialog), "close", { "aria-label": "Zamknij" })
        ),
        el("div", { className: "dialog-body" }, content)
      )
    );
    if (!dialog.open) dialog.showModal();
  }

  // --- Segmenty (dni, posiłki, rodzaje ruchu) ---
  function segments(label, items, activeId, onPick, className = "") {
    return el("div", { className: `segments ${className}`, role: "group", "aria-label": label },
      items.map((item) =>
        el("button", {
          type: "button",
          className: "segment",
          "aria-pressed": String(item.id === activeId),
          dataset: { focus: `${label}-${item.id}` },
          onClick: () => onPick(item.id)
        }, el("strong", null, item.label), item.sub ? el("span", null, item.sub) : null)
      )
    );
  }

  // --- Przepis ---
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

  function renderIngredients(recipe) {
    const { cleanItems, subs } = parseIngredientsAndSubs(recipe.ingredientsList);
    return el("section", { className: "recipe-ingredients" },
      el("h3", null, "Składniki"),
      recipe.fromFridge
        ? el("p", { className: "note note-sage" }, el("strong", null, "Z lodówki: "), recipe.fromFridge)
        : null,
      el("ul", { className: "plain-list" }, cleanItems.map((item) => el("li", null, item))),
      subs.length
        ? el("details", { className: "fold fold-small" },
            el("summary", null, `Zamienniki (${subs.length})`, icon("chevron")),
            el("ul", { className: "plain-list" },
              subs.map((s) => el("li", null, el("strong", null, s.label), `: ${s.sub}`)))
          )
        : null
    );
  }

  // stepKey: gdy podany, kroki da się odhaczać i postęp widać na każdym urządzeniu
  function renderSteps(recipe, basePrep, stepKey) {
    const phases = [];
    if (basePrep && basePrep.steps && basePrep.steps.length) {
      phases.push({ title: "Najpierw baza na dziś i jutro", steps: basePrep.steps });
      phases.push({ title: "Potem dzisiejsze danie", steps: recipe.steps || [] });
    } else {
      phases.push({ title: "", steps: recipe.steps || [] });
    }
    let n = 0;
    const keys = [];
    const lists = phases.map((phase) => [
      phase.title ? el("h4", null, phase.title) : null,
      el("ol", { className: stepKey ? "steps is-checkable" : "steps", start: String(n + 1) },
        phase.steps.map((text) => {
          n += 1;
          if (!stepKey) return el("li", null, text);
          const key = `${stepKey}:${n}`;
          keys.push(key);
          return el("li", null,
            el("label", { className: "step" },
              el("input", {
                type: "checkbox",
                className: "sr-only",
                checked: Boolean(doc.checks[key] && doc.checks[key].v),
                dataset: { focus: key },
                onChange: (e) => {
                  setCheck(key, e.target.checked);
                  render();
                }
              }),
              el("span", { className: "step-num", "aria-hidden": "true" }, String(n)),
              el("span", null, text)
            )
          );
        })
      )
    ]);
    const done = keys.filter((k) => doc.checks[k] && doc.checks[k].v);
    return el("section", { className: "recipe-steps" },
      el("div", { className: "row-between" },
        el("h3", null, "Krok po kroku"),
        done.length
          ? button("link-btn", "Zacznij od nowa", () => {
              change((d, t) => { for (const k of done) d.checks[k] = { v: false, t }; });
              render();
            })
          : stepKey ? el("span", { className: "muted small" }, "Dotknij kroku, gdy gotowy") : null
      ),
      lists,
      recipe.gordonTip
        ? el("p", { className: "note" }, el("strong", null, "Wskazówka Gordona: "), recipe.gordonTip)
        : null
    );
  }

  function renderRecipe(recipe, { basePrep = null, stepKey = "", heading = "h1", meta = "", olive = "" } = {}) {
    const oliveText = recipe.oliveOilTip || olive;
    return el("article", { className: "recipe" },
      el("header", { className: "recipe-head" },
        el("img", { className: "recipe-photo", src: recipe.image, alt: "", width: "640", height: "480" }),
        el("div", { className: "recipe-intro" },
          el(heading, null, recipe.title),
          el("p", { className: "recipe-meta" }, icon("clock"), [recipe.prepTime || recipe.time, meta].filter(Boolean).join(" · ")),
          recipe.tagline ? el("p", { className: "muted" }, recipe.tagline) : null,
          oliveText ? el("p", { className: "note note-olive" }, oliveText) : null
        )
      ),
      el("div", { className: "recipe-grid" }, renderIngredients(recipe), renderSteps(recipe, basePrep, stepKey))
    );
  }

  function openRecipeDialog(title, parts) {
    openDialog(dom.dialogRecipe, title, parts);
    dom.dialogRecipe.scrollTop = 0;
  }

  // --- Dieta ---
  function renderDiet() {
    if (session.draft) return renderEditor();
    const plan = getPlan();
    const day = plan.activeDay;
    const meals = getMealsForDay(plan, day);
    const beefFirst = plan.selection.beefFirst;
    const isLunch = session.meal === "lunch";
    const recipe = isLunch ? meals.lunchDay : meals.breakfast;

    const mealTab = (id, label, meal) =>
      el("button", {
        type: "button",
        className: "meal-tab",
        "aria-pressed": String(session.meal === id),
        dataset: { focus: `meal-${id}` },
        onClick: () => {
          session.meal = id;
          render();
        }
      },
      el("img", { src: meal.image, alt: "", width: "120", height: "90" }),
      el("span", null, el("strong", null, label), el("span", null, meal.shortTitle || meal.title)));

    return el("div", { className: "stack" },
      el("div", { className: "diet-nav" },
        segments("Dzień", [0, 1, 2, 3].map((i) => ({
          id: i,
          label: `Dzień ${i + 1}`,
          sub: (i < 2) === beefFirst ? "wołowina" : "drób"
        })), day, (id) => {
          change((d, t) => { d.day = { v: id, t }; });
          render();
        }),
        el("div", { className: "meal-tabs", role: "group", "aria-label": "Posiłek" },
          mealTab("breakfast", "Śniadanie", meals.breakfast),
          mealTab("lunch", "Obiad", meals.lunchDay))
      ),
      renderRecipe(recipe, {
        basePrep: isLunch && meals.isBlockDay1 ? meals.lunchBlock.basePrep : null,
        stepKey: `krok:${day}:${isLunch ? meals.lunchBlock.id : meals.breakfast.id}`,
        meta: isLunch ? (meals.isBlockDay1 ? "gotujesz bazę na 2 dni" : "baza czeka w lodówce") : "",
        olive: isLunch ? "+ 1–2 łyżki oliwy Extra Virgin wlewane na zimno na mój talerz" : ""
      }),
      el("div", { className: "page-actions" },
        button("btn", "Zmień zestaw", openEditor, "swap"),
        button("btn", "Rytm dnia i suplementy", openRhythm, "clock"))
    );
  }

  function rhythmLists() {
    return [
      el("section", { className: "block" },
        el("h3", null, "Rytm dnia"),
        el("dl", { className: "timeline" },
          (DATA.dailyRhythm || []).map((s) =>
            el("div", null, el("dt", null, s.time), el("dd", null, el("strong", null, s.title), el("p", null, s.text)))))),
      el("section", { className: "block" },
        el("h3", null, "Suplementy"),
        el("ul", { className: "plain-list" },
          (DATA.supplements || []).map((s) =>
            el("li", null,
              el("div", { className: "row-between" }, el("strong", null, s.name), el("span", { className: "qty" }, s.dose)),
              el("p", { className: "muted small" }, s.timing)))))
    ];
  }

  const openRhythm = () => openDialog(dom.dialogInfo, "Rytm dnia i suplementy", rhythmLists());

  // --- Zmiana zestawu ---
  function openEditor() {
    session.draft = getPlan().selection;
    goTo("diet");
  }

  function renderEditor() {
    const sel = session.draft;
    const rerender = () => render();

    function choice({ type, name, id, checked, photos, title, sub, badge, onPick, onPreview }) {
      return el("div", { className: "choice" },
        el("label", null,
          el("input", { type, name, className: "sr-only", checked, onChange: onPick, dataset: { focus: `wybor-${id}` } }),
          el("span", { className: "choice-photos" }, photos.map((src) => el("img", { src, alt: "", loading: "lazy", width: "160", height: "120" }))),
          el("span", { className: "choice-text" },
            el("strong", null, title),
            sub ? el("span", { className: "muted small" }, sub) : null,
            badge ? el("span", { className: "tag" }, badge) : null)
        ),
        button("link-btn", "Przepis", onPreview, null, { "aria-label": `Przepis: ${title}` })
      );
    }

    const breakfasts = el("section", { className: "block" },
      el("div", { className: "row-between" },
        el("h2", null, "Dwa śniadania na zmianę"),
        button("link-btn", "Zamień kolejność", () => {
          [sel.breakfastA, sel.breakfastB] = [sel.breakfastB, sel.breakfastA];
          rerender();
        })),
      el("div", { className: "choices" }, DATA.breakfasts.map((b) => {
        const role = sel.breakfastA === b.id ? "Dni 1 i 3" : sel.breakfastB === b.id ? "Dni 2 i 4" : "";
        return choice({
          type: "checkbox", name: "sniadanie", id: b.id, checked: Boolean(role), photos: [b.image],
          title: b.shortTitle || b.title, sub: b.prepTime, badge: role,
          onPick: () => {
            if (role) {
              [sel.breakfastA, sel.breakfastB] = [sel.breakfastB, sel.breakfastA];
            } else {
              sel.breakfastA = sel.breakfastB;
              sel.breakfastB = b.id;
            }
            rerender();
          },
          onPreview: () => openRecipeDialog(b.shortTitle || b.title, renderRecipe(b, { heading: "h3" }))
        });
      })));

    const blockSection = (kind, title, key) => {
      const days = (kind === "beef") === sel.beefFirst ? "Dni 1 i 2" : "Dni 3 i 4";
      return el("section", { className: "block" },
        el("h2", null, title),
        el("div", { className: "choices" }, DATA.lunchBlocks[kind].map((b) => choice({
          type: "radio", name: key, id: b.id, checked: sel[key] === b.id, photos: [b.day1.image, b.day2.image],
          title: b.title, sub: `${b.day1.shortTitle}, potem ${b.day2.shortTitle}`,
          badge: sel[key] === b.id ? days : "",
          onPick: () => {
            sel[key] = b.id;
            rerender();
          },
          onPreview: () => openRecipeDialog(b.title, [
            renderRecipe(b.day1, { basePrep: b.basePrep, heading: "h3", meta: "pierwszy dzień" }),
            renderRecipe(b.day2, { heading: "h3", meta: "drugi dzień" })
          ])
        }))));
    };

    const poultry = blockSection("poultry", "Drób na dwa dni", "poultryBlock");
    const beef = blockSection("beef", "Wołowina na dwa dni", "beefBlock");

    return el("div", { className: "stack" },
      el("header", { className: "page-head" },
        el("h1", null, "Zmień zestaw na 4 dni"),
        el("p", { className: "muted" }, "Zapisanie nowego zestawu czyści odhaczone zakupy i kroki.")),
      breakfasts,
      segments("Kolejność obiadów", [
        { id: "poultry", label: "Najpierw drób" }, { id: "beef", label: "Najpierw wołowina" }
      ], sel.beefFirst ? "beef" : "poultry", (id) => {
        sel.beefFirst = id === "beef";
        rerender();
      }),
      sel.beefFirst ? [beef, poultry] : [poultry, beef],
      el("div", { className: "save-bar" },
        button("btn", "Anuluj", () => {
          session.draft = null;
          render();
        }),
        button("btn btn-primary", "Zapisz zestaw", saveDraft))
    );
  }

  function saveDraft() {
    const next = normalizeSelection(session.draft);
    session.draft = null;
    if (Doc.same(next, getPlan().selection)) {
      render();
      return;
    }
    const before = doc;
    change((d, t) => {
      d.sel = { v: next, t };
      d.day = { v: 0, t };
      d.resetAt = t;
    });
    goTo("shopping");
    showToast("Zapisano zestaw. Lista zakupów jest gotowa.", { label: "Cofnij", onClick: () => restore(before) });
  }

  // Cofnięcie jest nową zmianą, więc zadziała też na drugim urządzeniu
  function restore(before) {
    change((d, t) => {
      if (before.sel.v) d.sel = { v: before.sel.v, t };
      d.day = { v: before.day.v, t };
      for (const [id, c] of Object.entries(before.checks)) if (c.v) d.checks[id] = { v: true, t };
      for (const [id, c] of Object.entries(before.custom)) if (!c.del) d.custom[id] = { ...c, t };
    });
    render();
  }

  // --- Zakupy ---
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

  function formatMissingListForClipboard(plan, list) {
    const lines = ["Zakupy Carrefour (zestaw 4-dniowy):"];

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

    const missingCustom = (plan.customItems || []).filter((i) => !i.checked);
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

  function shareUrl(plan) {
    const s = plan.selection;
    const url = new URL(window.location.origin + window.location.pathname);
    url.searchParams.set("plan", [s.breakfastA, s.breakfastB, s.poultryBlock, s.beefBlock, s.beefFirst ? "1" : "0"].join("|"));
    url.searchParams.set("view", "shopping");
    const custom = plan.customItems.filter((i) => !i.checked).map((i) => ({ n: i.name, a: i.amount }));
    if (custom.length) url.searchParams.set("custom", JSON.stringify(custom));
    return url.toString();
  }

  function importFromUrl() {
    const params = new URLSearchParams(window.location.search);
    let parts = (params.get("plan") || "").split("|");
    if (parts.length < 5) return false;
    // Starsze linki miały dodatkowe pola (data, wieczorny blender)
    if (parts.length > 5) {
      parts = parts.slice(parts.length >= 7 ? 1 : 0);
      parts.splice(4, 1);
    }
    let custom = [];
    try {
      custom = JSON.parse(params.get("custom") || "[]");
    } catch {
      custom = [];
    }
    const selection = normalizeSelection({
      breakfastA: parts[0], breakfastB: parts[1], poultryBlock: parts[2], beefBlock: parts[3], beefFirst: parts[4] === "1"
    });
    const names = new Set(getPlan().customItems.map((i) => i.name.toLowerCase()));
    change((d, t) => {
      d.sel = { v: selection, t };
      d.day = { v: 0, t };
      d.resetAt = t;
      (Array.isArray(custom) ? custom : []).forEach((item, i) => {
        if (!item || typeof item.n !== "string" || names.has(item.n.trim().toLowerCase())) return;
        d.custom[generateId("c")] = { name: item.n, amount: String(item.a || ""), checked: false, at: t + i, t };
      });
    });
    if (VIEWS.includes(params.get("view"))) prefs.view = params.get("view");
    window.history.replaceState({}, "", window.location.pathname);
    return true;
  }

  function shopRow({ id, name, qty, checked, spot, details, onToggle, onRemove }) {
    const open = session.openItems.has(id);
    return el("li", { className: checked ? "shop-row is-checked" : "shop-row" },
      el("div", { className: "shop-main" },
        el("label", null,
          el("input", { type: "checkbox", checked, dataset: { focus: `p-${id}` }, onChange: (e) => { onToggle(e.target.checked); render(); } }),
          el("span", { className: "shop-text" },
            el("span", { className: "shop-name" }, name),
            spot ? el("span", { className: "shop-spot" }, spot) : null),
          qty ? el("span", { className: "qty" }, qty) : null),
        details
          ? button("round-btn", null, () => {
              if (open) session.openItems.delete(id);
              else session.openItems.add(id);
              render();
            }, "chevron", { "aria-label": `Szczegóły: ${name}`, "aria-expanded": String(open), dataset: { focus: `d-${id}` } })
          : button("round-btn", null, onRemove, "trash", { "aria-label": `Usuń: ${name}` })),
      open && details
        ? el("dl", { className: "shop-details" }, details.filter(([, v]) => v).map(([k, v]) => el("div", null, el("dt", null, k), el("dd", null, v))))
        : null
    );
  }

  function renderShopping() {
    const plan = getPlan();
    const list = buildShoppingList(plan);
    const custom = plan.customItems;
    const total = list.totalBuyCount + custom.length;
    const bought = list.checkedBuyCount + custom.filter((i) => i.checked).length;
    const visible = (item) => !(prefs.hideChecked && item.checked);

    const group = (title, items, toRow, hint) => {
      const shown = items.filter(visible);
      if (!shown.length) return null;
      const left = items.filter((i) => !i.checked).length;
      return el("section", { className: "aisle" },
        el("div", { className: "row-between" },
          el("h2", null, title),
          el("span", { className: "muted small" }, left ? hint || `zostało ${left}` : "komplet")),
        el("ul", { className: "shop-list" }, shown.map(toRow)));
    };

    const ingredientRow = (item) => shopRow({
      id: item.id, name: item.name, qty: item.formattedQty, checked: item.checked, spot: item.location,
      details: [["Opakowanie", item.packHint], ["Do czego", item.usedIn.join(", ")], ["Uwaga", item.notes], ["Zamiennik", item.substitute]],
      onToggle: (v) => setCheck(item.id, v)
    });

    const customRow = (item) => shopRow({
      id: item.id, name: item.name, qty: item.amount, checked: item.checked,
      onToggle: (v) => change((d, t) => { if (d.custom[item.id] && !d.custom[item.id].del) d.custom[item.id] = { ...d.custom[item.id], checked: v, t }; }),
      onRemove: () => {
        const before = doc.custom[item.id];
        change((d, t) => { d.custom[item.id] = { del: true, t }; });
        render();
        showToast(`Usunięto: ${item.name}`, {
          label: "Cofnij",
          onClick: () => {
            change((d, t) => { d.custom[item.id] = { ...before, t }; });
            render();
          }
        });
      }
    });

    const groups = [
      group("Twoje dopiski", custom, customRow),
      ...list.aisles.map((a) => group(a.name, a.items, ingredientRow)),
      group("Sprawdź w domu", list.pantryItems, ingredientRow, "nie wlicza się do zakupów")
    ].filter(Boolean);

    const addForm = el("form", {
      className: "add-form",
      onSubmit: (e) => {
        e.preventDefault();
        const input = e.target.elements.produkt;
        const name = input.value.trim();
        if (!name) return;
        change((d, t) => { d.custom[generateId("c")] = { name, amount: "", checked: false, at: t, t }; });
        input.value = "";
        render();
      }
    },
    el("input", {
      type: "text", name: "produkt", "aria-label": "Dopisz produkt", placeholder: "Dopisz produkt", autocomplete: "off",
      enterkeyhint: "done", maxlength: "200", dataset: { focus: "dopisz", draft: "dopisz" },
      onBlur: () => { if (renderPending) window.setTimeout(refreshFromOutside, 150); }
    }),
    el("button", { type: "submit", className: "btn" }, icon("plus"), "Dodaj"));

    return el("div", { className: "stack shopping" },
      el("header", { className: "shop-head" },
        el("div", { className: "row-between" },
          el("h1", null, total && bought === total ? "Wszystko kupione" : "Zakupy"),
          el("span", { className: "qty" }, `${bought} z ${total}`)),
        el("progress", { value: bought, max: String(total || 1), "aria-label": "Postęp zakupów" }),
        el("div", { className: "row-between" },
          el("label", { className: "switch" },
            el("input", {
              type: "checkbox", checked: prefs.hideChecked, dataset: { focus: "ukryj" },
              onChange: (e) => { prefs.hideChecked = e.target.checked; savePrefs(); render(); }
            }), "Ukryj kupione"),
          bought || list.pantryItems.some((i) => i.checked)
            ? button("link-btn", "Wyczyść odhaczenia", () => {
                const before = doc;
                const ids = [...list.aisles.flatMap((a) => a.items), ...list.pantryItems].map((i) => i.id);
                change((d, t) => {
                  for (const id of ids) if (d.checks[id]) d.checks[id] = { v: false, t };
                  for (const [id, c] of Object.entries(d.custom)) if (!c.del && c.checked) d.custom[id] = { ...c, checked: false, t };
                });
                render();
                showToast("Wyczyszczono odhaczenia.", { label: "Cofnij", onClick: () => restore(before) });
              })
            : null)),
      addForm,
      groups.length ? el("div", { className: "aisles" }, groups) : el("p", { className: "empty" }, "Wszystko odhaczone. Wyłącz „Ukryj kupione”, żeby zobaczyć listę."),
      el("div", { className: "page-actions" },
        button("btn", "Zmień zestaw", openEditor, "swap"),
        button("btn", "Kopiuj brakujące", async () => {
          const ok = await copyTextToClipboard(formatMissingListForClipboard(getPlan(), buildShoppingList(getPlan())));
          showToast(ok ? "Skopiowano brakujące produkty." : "Nie udało się skopiować listy.");
        }),
        window.location.protocol.startsWith("http")
          ? button("btn", "Kopiuj link do listy", async () => {
              const ok = await copyTextToClipboard(shareUrl(getPlan()));
              showToast(ok ? "Skopiowano link. Otwiera kopię tej listy, bez synchronizacji." : "Nie udało się skopiować linku.");
            })
          : null)
    );
  }

  // --- Ruch ---
  const bullets = (items) => el("ul", { className: "bullets" }, (items || []).map((i) => el("li", null, i)));

  const exercises = (items, doseKey) =>
    el("ul", { className: "plain-list" }, items.map((ex) =>
      el("li", null,
        el("div", { className: "row-between" }, el("strong", null, ex.name), el("span", { className: "qty" }, ex[doseKey])),
        el("p", { className: "muted small" }, ex.note))));

  function renderMovement() {
    const mov = DATA.movement;
    const { gymPlan: gym, matPlan: mat, runningPlan: run } = mov;
    const head = (title, meta) => el("header", { className: "page-head" }, el("h1", null, title), el("p", { className: "muted" }, meta));

    const panels = {
      gym: () => [
        head("Siłownia, potem cardio", `${gym.frequency}. ${gym.duration}`),
        el("p", { className: "note" }, gym.orderRule),
        el("div", { className: "two-col" },
          el("section", { className: "block" }, el("h2", null, "Siła, 30–35 min"), exercises(gym.strengthExercises, "sets"), el("p", { className: "muted small" }, gym.strengthNote)),
          el("div", { className: "stack" },
            el("section", { className: "block" }, el("h2", null, "Cardio, 15–20 min"), el("p", null, gym.cardioBlock.equipment),
              el("ul", { className: "bullets" }, gym.cardioBlock.phases.map((p) => el("li", null, el("strong", null, `${p.stage}: `), p.desc)))),
            el("section", { className: "block" }, el("h2", null, "Kiedy iść"), bullets(gym.bestWindows))))
      ],
      mat: () => [
        head("Mata i stabilizacja L5-S1", mat.frequency),
        el("p", { className: "note note-sage" }, mat.timingRule),
        el("section", { className: "block" }, exercises(mat.exercises, "dose"))
      ],
      run: () => [
        head("Spokojny bieg", `${run.frequency}. ${run.duration}`),
        el("div", { className: "two-col" },
          el("section", { className: "block" }, el("h2", null, "Zasady zimą i przy T1D"), bullets(run.rules)),
          el("section", { className: "block" }, el("h2", null, "Ruch w ciągu dnia"), bullets(mov.dailyHabits)))
      ],
      pump: () => [
        head("Pompa 780G przy ruchu", "Zanim wyjdziesz i po powrocie"),
        el("section", { className: "block" }, el("dl", { className: "timeline" }, mov.pumpSafety.map((s) =>
          el("div", null, el("dt", null, s.label), el("dd", null, s.text)))))
      ],
      places: () => [
        head("Gdzie ćwiczyć", "Pieszo spod Galerii Krakowskiej"),
        el("section", { className: "block" }, el("ul", { className: "plain-list" }, mov.places.map((p) =>
          el("li", null, el("div", { className: "row-between" }, el("strong", null, p.name), el("span", { className: "tag" }, p.rank)),
            el("p", null, p.address), el("p", { className: "muted small" }, p.terms), el("p", { className: "muted small" }, p.note))))),
        el("p", { className: "muted small" }, mov.excludedNote)
      ]
    };

    return el("div", { className: "stack" },
      segments("Rodzaj ruchu", [
        { id: "gym", label: "Siłownia", sub: "2× w tyg." }, { id: "mat", label: "Mata", sub: "5× w tyg." },
        { id: "run", label: "Bieg", sub: "opcjonalnie" }, { id: "pump", label: "Pompa", sub: "780G" }, { id: "places", label: "Miejsca", sub: "4 adresy" }
      ], session.moveTab, (id) => {
        session.moveTab = id;
        render();
      }, "is-scroll"),
      panels[session.moveTab]()
    );
  }

  // --- Baza ---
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

  function renderKnowledge() {
    const kb = DATA.knowledgeBase;
    const fold = (title, summary, ...body) =>
      el("details", { className: "fold", name: "baza" },
        el("summary", null, el("span", null, el("strong", null, title), summary ? el("span", { className: "muted small" }, summary) : null), icon("chevron")),
        el("div", { className: "fold-body" }, body));

    return el("div", { className: "stack" },
      el("header", { className: "page-head" },
        el("h1", null, "Baza wiedzy"),
        el("p", { className: "muted" }, `Założenia diety, ruchu i bezpieczników. Stan na ${kb.updatedAt}.`)),
      el("div", { className: "page-actions" },
        button("btn btn-primary", "Kopiuj bazę dla AI", async () => {
          const ok = await copyTextToClipboard(buildKnowledgeMarkdown());
          showToast(ok ? "Skopiowano bazę wiedzy. Wklej ją do Muse AI." : "Nie udało się skopiować. Otwórz zdrowie.md obok.");
        }),
        el("a", { className: "btn", href: kb.markdownUrl || "zdrowie.md", target: "_blank", rel: "noopener" }, "Otwórz zdrowie.md")),
      el("div", { className: "folds" },
        fold("Profil i cele", "", el("dl", { className: "timeline" }, kb.profileItems.map((i) => el("div", null, el("dt", null, i.label), el("dd", null, i.value))))),
        kb.pillars.map((p) => fold(p.title, p.summary, bullets(p.points))),
        fold("Rytm dnia i suplementy", "Posiłki od rana do kolacji i 5 suplementów", rhythmLists()),
        fold("Checklista tygodniowa dla Muse AI", `${kb.museAuditChecklist.length} pytań kontrolnych`,
          el("ol", { className: "plain-list" }, kb.museAuditChecklist.map((r) =>
            el("li", null, el("div", { className: "row-between" }, el("strong", null, r.area), el("span", { className: "tag" }, r.target)), el("p", { className: "muted small" }, r.question))))))
    );
  }

  // --- Ustawienia i synchronizacja ---
  const STATUS_LABEL = { off: "Połącz urządzenia", syncing: "Zapisuję…", ok: "Zsynchronizowano", offline: "Offline", auth: "Połącz ponownie", error: "Błąd zapisu" };

  function updateStatus() {
    const { kind } = sync.status;
    dom.btnSync.dataset.status = kind;
    dom.syncLabel.textContent = STATUS_LABEL[kind];
    dom.btnSync.setAttribute("aria-label", `Synchronizacja: ${STATUS_LABEL[kind]}`);
    const live = dom.dialogInfo.querySelector("[data-sync-live]");
    if (live) live.textContent = syncSentence();
  }

  function syncSentence() {
    const { kind, message } = sync.status;
    if (message) return message;
    if (kind === "ok") return "To urządzenie jest połączone. Zmiany z drugiego pojawiają się w kilkanaście sekund.";
    if (kind === "syncing") return "Zapisuję zmiany…";
    return "Teraz każde urządzenie pamięta stan osobno.";
  }

  function openSettings(prefill = "") {
    const connected = Boolean(sync.token) && sync.status.kind !== "auth";
    const error = el("p", { className: "form-error", role: "alert" });

    const connectForm = el("form", {
      className: "stack-small",
      onSubmit: async (e) => {
        e.preventDefault();
        const form = e.target;
        const submit = form.querySelector("[type=submit]");
        error.textContent = "";
        submit.disabled = true;
        submit.textContent = "Łączę…";
        try {
          await sync.connect(form.elements.kod.value);
          openSettings();
          showToast("Połączono. Stan jest wspólny.");
        } catch (err) {
          error.textContent = err.message;
          submit.disabled = false;
          submit.textContent = "Połącz";
        }
      }
    },
    el("label", { for: "kod" }, "Kod lub link z drugiego urządzenia"),
    el("div", { className: "add-form" },
      el("input", { id: "kod", name: "kod", type: "password", required: true, autocomplete: "off", autocapitalize: "off", spellcheck: "false", placeholder: "github_pat_…", value: prefill }),
      el("button", { type: "submit", className: "btn btn-primary" }, "Połącz")),
    error,
    el("details", { className: "fold fold-small" },
      el("summary", null, "Nie mam jeszcze kodu", icon("chevron")),
      el("ol", { className: "bullets" },
        el("li", null, "Otwórz ", el("a", { href: window.KuchniaSync.tokenUrl, target: "_blank", rel: "noopener" }, "tworzenie kodu na GitHubie"), "."),
        el("li", null, "W „Repository access” wybierz „Only select repositories” i zaznacz kuchnia-dane."),
        el("li", null, "Kliknij „Generate token”, skopiuj kod i wklej go tutaj."),
        el("li", null, "Na telefonie wklej ten sam kod."))));

    openDialog(dom.dialogInfo, "Synchronizacja i wygląd",
      el("section", { className: "stack-small" },
        el("h3", null, "Telefon i Mac"),
        el("p", { className: "muted", dataset: { syncLive: "" }, role: "status" }, syncSentence()),
        connected
          ? [
              el("div", { className: "page-actions" },
                button("btn btn-primary", "Kopiuj link do drugiego urządzenia", async () => {
                  const ok = await copyTextToClipboard(`${window.location.protocol.startsWith("http") ? window.location.origin + window.location.pathname : "https://huskyytrzadki.github.io/kuchnia/"}#polacz=${sync.token}`);
                  showToast(ok ? "Skopiowano. Wyślij link tylko sobie, daje dostęp do Twojej listy." : "Nie udało się skopiować linku.");
                }),
                button("btn", "Synchronizuj teraz", () => sync.run()),
                button("btn", "Odłącz to urządzenie", () => {
                  sync.disconnect();
                  openSettings();
                })),
              el("p", { className: "muted small" }, "Używasz ikony na ekranie początkowym iPhone'a? Otwórz ją i wklej link w tym oknie, bo ikona ma osobną pamięć niż Safari.")
            ]
          : connectForm),
      el("section", { className: "stack-small" },
        el("h3", null, "Wygląd"),
        segments("Motyw", [{ id: "auto", label: "Jak system" }, { id: "light", label: "Jasny" }, { id: "dark", label: "Ciemny" }], prefs.theme, (id) => {
          prefs.theme = id;
          savePrefs();
          applyTheme();
          openSettings();
        }))
    );
  }

  function applyTheme() {
    document.documentElement.dataset.theme = prefs.theme;
  }

  // --- Render ---
  const RENDERERS = { diet: renderDiet, shopping: renderShopping, movement: renderMovement, knowledge: renderKnowledge };

  function render() {
    const root = dom.workspace;
    const focusKey = root.contains(document.activeElement) ? document.activeElement.dataset.focus : "";
    const input = root.querySelector("[data-draft]");
    const typed = input ? input.value : "";
    const scrolled = root.querySelector(".is-scroll");
    const left = scrolled ? scrolled.scrollLeft : 0;

    const next = RENDERERS[prefs.view]();
    root.replaceChildren(next);

    const freshInput = root.querySelector("[data-draft]");
    if (freshInput && typed) freshInput.value = typed;
    const freshScroll = root.querySelector(".is-scroll");
    if (freshScroll) freshScroll.scrollLeft = left;
    if (focusKey) {
      const target = root.querySelector(`[data-focus="${CSS.escape(focusKey)}"]`);
      if (target) target.focus({ preventScroll: true });
    }

    for (const btn of dom.nav) {
      if (btn.dataset.view === prefs.view) btn.setAttribute("aria-current", "page");
      else btn.removeAttribute("aria-current");
    }
    const plan = getPlan();
    const list = buildShoppingList(plan);
    const remaining = list.totalBuyCount - list.checkedBuyCount + plan.customItems.filter((i) => !i.checked).length;
    dom.badge.textContent = remaining || "";
    dom.badge.hidden = !remaining;
  }

  function goTo(view) {
    prefs.view = view;
    savePrefs();
    render();
    window.scrollTo(0, 0);
  }

  function takePairingCode() {
    const match = window.location.hash.match(/^#polacz=(.+)$/);
    if (!match) return "";
    // Kod nie zostaje w pasku adresu ani w historii
    window.history.replaceState({}, "", window.location.pathname + window.location.search);
    return window.KuchniaSync.parseCode(decodeURIComponent(match[1]));
  }

  async function pair(code) {
    try {
      await sync.connect(code);
      showToast("Połączono. Stan jest wspólny.");
    } catch (err) {
      showToast(err.message, { label: "Ustawienia", onClick: () => openSettings() });
    }
  }

  function init() {
    dom = {
      workspace: document.getElementById("workspace"),
      nav: Array.from(document.querySelectorAll("[data-view]")),
      badge: document.getElementById("nav-badge"),
      btnSync: document.getElementById("btn-sync"),
      syncLabel: document.getElementById("sync-label"),
      dialogRecipe: document.getElementById("dialog-recipe"),
      dialogInfo: document.getElementById("dialog-info"),
      toastRegion: document.getElementById("toast-region")
    };
    setupDialog(dom.dialogRecipe);
    setupDialog(dom.dialogInfo);

    const code = takePairingCode();
    sync = window.KuchniaSync.create({ getDoc: () => doc, applyDoc: applyRemote, onStatus: updateStatus });

    for (const btn of dom.nav) {
      btn.prepend(icon(btn.dataset.view));
      btn.addEventListener("click", () => {
        session.draft = null;
        goTo(btn.dataset.view);
      });
    }
    dom.btnSync.prepend(icon("devices"));
    dom.btnSync.addEventListener("click", () => openSettings());

    const imported = importFromUrl();
    applyTheme();
    render();
    updateStatus();
    if (imported) showToast("Wczytano zestaw z linku.");

    // Druga karta w tej samej przeglądarce
    window.addEventListener("storage", (e) => {
      if (e.key !== DOC_KEY || !e.newValue) return;
      const merged = Doc.merge(doc, readJson(DOC_KEY));
      if (Doc.same(merged, doc)) return;
      doc = merged;
      refreshFromOutside();
    });

    sync.start();
    if (code) pair(code);
    window.addEventListener("hashchange", () => {
      const next = takePairingCode();
      if (next) pair(next);
    });

    if ("serviceWorker" in navigator && window.location.protocol === "https:") {
      navigator.serviceWorker.register("sw.js").catch(() => {});
    }
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
