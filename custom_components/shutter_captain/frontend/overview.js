// The overview as each user arranges it: which cards, their order, size, shape and colours.
// Without a choice of one's own the standard overview stays exactly as it is. See views.js for storage.
import { readView, writeView, sharing } from "./views.js?v=4.10.0-r2";

const LIMIT = 60, COLUMNS = 12, GAP = 16, STEP = 10, MAX_HEIGHT = 1200;
const SHAPES = ["", "square", "soft", "round", "bare"];
// Smallest and usual width in twelfths.
const BLOCKS = {
  house: { min: 3, w: 12, icon: "mdi:home-switch-outline", de: "Hausmodus", en: "House mode" },
  weather: { min: 3, w: 4, icon: "mdi:weather-partly-cloudy", de: "Wetter und Sonnenzeiten", en: "Weather and sun times" },
  closed: { min: 2, w: 4, icon: "mdi:window-shutter", de: "Rollläden geschlossen", en: "Shutters closed" },
  contacts: { min: 2, w: 4, icon: "mdi:window-closed-variant", de: "Fenster und Türen", en: "Windows and doors" },
  auto: { min: 3, w: 6, icon: "mdi:shield-check", de: "Automatiken", en: "Automations" },
  forecast: { min: 2, w: 6, icon: "mdi:calendar-today", de: "Vorhersage oder Tag", en: "Forecast or day" },
  devices: { min: 4, w: 12, icon: "mdi:view-grid", de: "Alle Geräte mit Filter", en: "All devices with filter" },
  group: { min: 3, w: 3, icon: "mdi:account-group", de: "Gruppensteuerung", en: "Group control" },
  quick: { min: 3, w: 3, icon: "mdi:star", de: "Schnellwahl", en: "Quick actions" },
  sun: { min: 2, w: 3, icon: "mdi:white-balance-sunny", de: "Sonnenstand", en: "Sun position" },
  hints: { min: 3, w: 3, icon: "mdi:weather-partly-rainy", de: "Wetter und Hinweise", en: "Weather and notices" },
};
const DEVICE = { min: 3, w: 4, icon: "mdi:window-shutter" };
const blockOf = id => Object.hasOwn(BLOCKS, id) ? BLOCKS[id] : DEVICE;
const standard = () => Object.entries(BLOCKS).map(([id, b]) => ({ id, w: b.w, h: 0, shape: "", bg: "", accent: "" }));
const clamp = (v, min, max) => Math.min(max, Math.max(min, v));

/** The user's cards, or null for the standard overview. Damaged entries are repaired or left out. */
export function homeCards(panel) {
  const raw = panel._config ? readView(panel, "home")?.cards : null;
  if (!Array.isArray(raw)) return null;
  const seen = new Set(), colour = v => typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v) ? v.toLowerCase() : "";
  return raw.filter(c => typeof c?.id === "string" && (Object.hasOwn(BLOCKS, c.id) || /^(dev|cover):./.test(c.id)) && !seen.has(c.id) && seen.add(c.id))
    .slice(0, LIMIT).map(c => {
      const b = blockOf(c.id);
      return { id: c.id, w: Number.isInteger(c.w) ? clamp(c.w, b.min, COLUMNS) : b.w,
        h: Number.isFinite(c.h) ? clamp(Math.round(c.h), 0, MAX_HEIGHT) : 0,
        shape: SHAPES.includes(c.shape) ? c.shape : "", bg: colour(c.bg), accent: colour(c.accent) };
    });
}

/* ------------------------------------------------------------ colours */
const LIGHT_TEXT = "#f5f5f4", DARK_TEXT = "#1f2328";
const rgb = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
const luminance = hex => {
  const [r, g, b] = rgb(hex).map(v => (v /= 255) <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4);
  return .2126 * r + .7152 * g + .0722 * b;
};
const contrast = (a, b) => { const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p); return (x + .05) / (y + .05); };
const alpha = (hex, a) => `rgba(${rgb(hex).join(",")},${a})`;

/** Size, shape and colours of one card. The text colour follows the background, so it stays readable. */
function dress(cell, card) {
  const ink = card.bg && (contrast(card.bg, LIGHT_TEXT) >= contrast(card.bg, DARK_TEXT) ? LIGHT_TEXT : DARK_TEXT);
  const accent = card.accent || (card.bg ? ["#ffb53e", "#895000"].find(c => contrast(card.bg, c) >= 3) || ink : "");
  const values = {
    "--w": card.w, "--half": card.w <= 6 ? 6 : 12, "--h": card.h ? card.h + "px" : "",
    "--sp-radius": { square: "0px", soft: "10px", round: "34px" }[card.shape] || "",
    "--sp-card": card.bg, "--card-background-color": card.bg, "--sp-card-hi": card.bg && "transparent",
    "--primary-text-color": ink, "--secondary-text-color": ink && alpha(ink, .85), "--sp-muted": ink && alpha(ink, .85),
    "--sp-line": ink && alpha(ink, .2), "--sp-chip": ink && alpha(ink, .08), "--sp-btn": ink && alpha(ink, .1),
    "--sp-accent": accent, "--sp-fill": accent && contrast(accent, "#1b1206") >= 4.5 ? accent : "",
  };
  for (const [name, value] of Object.entries(values)) value === "" ? cell.style.removeProperty(name) : cell.style.setProperty(name, value);
  cell.classList.toggle("bare", card.shape === "bare");
  cell.classList.toggle("tinted", !!card.bg);
  cell.classList.toggle("accented", !!card.accent);
  cell.classList.toggle("inkdark", ink === DARK_TEXT);
  cell.classList.toggle("inklight", ink === LIGHT_TEXT);
}

/* --------------------------------------------------------------- cards */
const statusOf = (panel, sid) => panel._shutterStates().find(s => s.attributes.subentry_id === sid);
const split = id => { const at = id.indexOf(":"); return [id.slice(0, at), id.slice(at + 1)]; };

function label(panel, id) {
  if (Object.hasOwn(BLOCKS, id)) return BLOCKS[id][panel.lang === "de" ? "de" : "en"];
  const [kind, key] = split(id);
  if (kind === "dev") return statusOf(panel, key)?.attributes.name || (panel._config?.shutters || []).find(s => s.subentry_id === key)?.title || key;
  return panel._hass.states[key] ? panel._friendly(key) : key;
}

const BODY = {
  house: "<div data-house></div>",
  contacts: '<section id="contacts"></section>',
  auto: '<div data-slot="auto"></div><div id="autodetails"></div>',
  devices: '<div class="sechead" id="actions"></div><div id="typecard"></div><section class="grid" id="grid"></section><section id="extra"></section>',
};

/** Empty places for the cards. The panel fills them the same way as on the standard overview. */
export function buildOverview(root, cards) {
  root.replaceChildren(...cards.map(card => {
    const cell = document.createElement("div"), body = document.createElement("div");
    cell.className = "ov-cell";
    cell.dataset.card = card.id;
    body.className = "ov-body";
    if (BODY[card.id]) body.innerHTML = BODY[card.id]; else body.dataset.slot = card.id;
    cell.append(body);
    dress(cell, card);
    return cell;
  }));
}

/** Single devices, with the same tiles as on the favourites page. */
export function fillDevices(panel, root) {
  for (const cell of root.querySelectorAll(':scope > [data-card^="dev:"], :scope > [data-card^="cover:"]')) {
    const [kind, key] = split(cell.dataset.card), body = cell.firstElementChild;
    if (kind === "dev") {
      const s = statusOf(panel, key);
      if (!s) { body.replaceChildren(); continue; }
      if (!body.firstElementChild) body.append(panel._createCard(s));
      panel._updateCard(body.firstElementChild, s);
    } else if (!panel._dragging) {
      panel._controlCss();
      const html = panel._hass.states[key] ? panel._controlTile(key, panel._coverCategory(key), false) : "";
      if (body._html !== html) { body._html = html; body.innerHTML = html; }
    }
  }
}

/** Buttons and sliders of the single covers. */
export function wireOverview(panel, root) {
  root.addEventListener("click", e => {
    const b = e.target.closest('[data-card^="cover:"] [data-cact]');
    if (b) panel._controlAction(b.dataset.id, b.dataset.cact);
  });
  const range = e => e.target.closest?.('[data-card^="cover:"] input[data-cpos]');
  root.addEventListener("pointerdown", e => { if (range(e)) panel._dragging = true; });
  for (const type of ["pointerup", "pointercancel"]) root.addEventListener(type, e => { if (range(e)) panel._dragging = false; });
  root.addEventListener("change", e => {
    const r = range(e);
    if (!r) return;
    panel._dragging = false;
    const id = r.dataset.cpos, now = Number(panel._hass.states[id]?.attributes?.current_position ?? 100);
    if (Number(r.value) < now && !panel._okToClose(id)) { r.value = now; return; }
    panel._hass.callService("cover", "set_cover_position", { entity_id: id, position: Number(r.value) });
  });
}

/* -------------------------------------------------------------- editor */
const BACKGROUNDS = [["#202125", "Anthrazit", "Charcoal"], ["#16213a", "Nachtblau", "Night blue"], ["#0f4c4a", "Petrol", "Teal"], ["#24452f", "Waldgrün", "Forest"],
  ["#5a1f3d", "Beere", "Berry"], ["#8a3f24", "Terrakotta", "Terracotta"], ["#f1e4cc", "Sand", "Sand"], ["#cfe6f7", "Himmelblau", "Sky blue"], ["#d9e8d4", "Salbei", "Sage"], ["#ffffff", "Weiß", "White"]];
const ACCENTS = [["#ffb53e", "Bernstein", "Amber"], ["#4aa3e8", "Blau", "Blue"], ["#4ade80", "Grün", "Green"], ["#2dd4bf", "Türkis", "Turquoise"], ["#f87171", "Rot", "Red"], ["#a78bfa", "Violett", "Violet"]];

/** Settings → Customise overview. Shows the real cards. Every change is stored at once and can be undone. */
export function homeEditor(panel, main, esc) {
  const t = (de, en) => panel.lang === "de" ? de : en;
  const icon = name => `<ha-icon icon="${name}"></ha-icon>`;
  let own = homeCards(panel), cards = own || standard(), selected = null, action = null;
  const undo = [];

  main.innerHTML = `<div class="ov-head">
      <h2>${t("Übersicht gestalten", "Customise overview")}</h2>
      <button type="button" class="btn" data-ov="undo">${icon("mdi:undo")}${t("Rückgängig", "Undo")}</button>
      <button type="button" class="btn" data-ov="reset">${icon("mdi:restore")}${t("Standard", "Standard")}</button>
      <button type="button" class="btn primary" data-ov="show">${icon("mdi:eye-outline")}${t("Übersicht ansehen", "View overview")}</button></div>
    <div class="ov-panel card"></div>
    <div class="ov-room" role="status"></div>
    <div id="alarm" hidden></div>
    <div class="ov edit" id="ov"></div>
    <div class="ov-add card"></div>`;
  const grid = main.querySelector("#ov"), tools = main.querySelector(".ov-panel"), adding = main.querySelector(".ov-add");
  const cellOf = id => [...grid.children].find(c => c.dataset.card === id);
  const cardOf = id => cards.find(c => c.id === id);
  /** Twelve columns, as on a wide screen. Below that the widths are rounded, see the styles. */
  const wide = () => grid.clientWidth >= 760;
  const least = card => Math.max(blockOf(card.id).min, grid.clientWidth < 1000 ? 3 : 2);

  /* ---- storing ---- */
  function store() {
    own = cards;
    writeView(panel, "home", { cards });
  }
  function change(edit, rebuild = false) {
    undo.push(own && JSON.stringify(own));
    if (undo.length > 40) undo.shift();
    cards = structuredClone(cards);
    edit();
    store();
    rebuild ? draw() : refresh();
  }

  /* ---- drawing ---- */
  function decorate(cell) {
    const id = cell.dataset.card, name = label(panel, id);
    cell.firstElementChild.inert = true;
    cell.tabIndex = 0;
    cell.setAttribute("role", "button");
    cell.setAttribute("aria-label", name);
    const none = id.includes(":") ? t("Nicht mehr vorhanden", "No longer available")
      : id === "house" ? t("Erscheint, sobald 3D Captain den Hausmodus liefert", "Appears once 3D Captain provides the house mode")
      : id === "contacts" ? t("Erscheint, sobald es Fenster- oder Türkontakte gibt", "Appears once there are window or door contacts") : t("Zurzeit nichts anzuzeigen", "Nothing to show right now");
    cell.insertAdjacentHTML("beforeend", `<div class="ov-none">${icon(blockOf(id).icon)}<b>${esc(name)}</b><small>${none}</small></div>
      <span class="ov-grip" title="${t("Ziehen zum Verschieben", "Drag to move")}">${icon("mdi:drag")}</span>
      <button type="button" class="ov-x" data-ov="hide" data-id="${esc(id)}" title="${t("Ausblenden", "Hide")}" aria-label="${esc(name)} · ${t("Ausblenden", "Hide")}">${icon("mdi:close")}</button>
      <i class="ov-size e" data-size="e" title="${t("Breite ziehen", "Drag the width")}"></i><i class="ov-size s" data-size="s" title="${t("Höhe ziehen", "Drag the height")}"></i><i class="ov-size se" data-size="se" title="${t("Größe ziehen", "Drag the size")}"></i>`);
  }

  function draw() {
    buildOverview(grid, cards);
    for (const cell of grid.children) decorate(cell);
    refresh();
    panel._sig = null;
    panel._fillOverview();
  }

  function swatches(key, list, card) {
    const none = key === "bg" ? t("Standardfarbe", "Standard colour") : t("Automatisch", "Automatic"), custom = card[key] && !list.some(([c]) => c === card[key]);
    return `<button type="button" class="ov-dot none ${card[key] ? "" : "on"}" data-ov="colour" data-key="${key}" data-value="" title="${none}" aria-label="${none}" aria-pressed="${!card[key]}">${icon("mdi:close")}</button>` +
      list.map(([c, de, en]) => `<button type="button" class="ov-dot ${card[key] === c ? "on" : ""}" style="background:${c}" data-ov="colour" data-key="${key}" data-value="${c}" title="${t(de, en)}" aria-label="${t(de, en)}" aria-pressed="${card[key] === c}"></button>`).join("") +
      `<label class="ov-dot own ${custom ? "on" : ""}" title="${t("Eigene Farbe", "Own colour")}"><input type="color" data-colour="${key}" value="${card[key] || (key === "bg" ? "#202125" : "#ffb53e")}" aria-label="${t("Eigene Farbe", "Own colour")}"></label>`;
  }

  function refresh() {
    for (const cell of grid.children) {
      cell.classList.toggle("on", cell.dataset.card === selected);
      dress(cell, cardOf(cell.dataset.card));
    }
    main.querySelector('[data-ov="undo"]').disabled = !undo.length;
    main.querySelector('[data-ov="reset"]').disabled = !own;
    main.querySelector(".ov-room").textContent = wide() ? "" : t("Auf schmalen Bildschirmen stehen die Karten breiter oder untereinander. Die Breite stellst du an einem breiteren Bildschirm ein.", "On narrow screens cards are wider or stacked. Set the width on a wider screen.");
    grid.classList.toggle("narrow", !wide());

    const card = cardOf(selected);
    if (!card) {
      tools.innerHTML = `<p>${icon("mdi:cursor-move")}<span><b>${t("Ziehe eine Karte an ihren neuen Platz.", "Drag a card to its new place.")}</b> ${t("Am Rand oder an der Ecke änderst du die Größe. Klicke eine Karte an, um Form und Farbe zu wählen.", "Drag its edge or corner to resize it. Click a card to choose shape and colour.")}
        <small>${sharing(panel) ? t("Gilt für dich auf allen Geräten. Änderungen sind sofort gespeichert.", "Applies to you on all devices. Changes are saved at once.") : t("Gilt für dich in diesem Browser. Änderungen sind sofort gespeichert.", "Applies to you in this browser. Changes are saved at once.")}</small></span></p>`;
    } else {
      const at = cards.indexOf(card), min = blockOf(card.id).min;
      const shapes = [["", t("Standard", "Standard")], ["square", t("Eckig", "Square")], ["soft", t("Leicht rund", "Slightly round")], ["round", t("Rund", "Round")], ["bare", t("Ohne Rahmen", "No frame")]];
      const widths = [[3, "¼"], [4, "⅓"], [6, "½"], [8, "⅔"], [12, t("Ganz", "Full")]].filter(([w]) => w >= min);
      const segment = (key, list, value) => `<span class="segment">${list.map(([v, name]) => `<button type="button" class="${v === value ? "active" : ""}" aria-pressed="${v === value}" data-ov="${key}" data-value="${v}">${name}</button>`).join("")}</span>`;
      tools.innerHTML = `<div class="ov-title">${icon(blockOf(card.id).icon)}<b>${esc(label(panel, card.id))}</b>
          <button type="button" class="btn icon" data-ov="back" ${at ? "" : "disabled"} title="${t("Nach vorn", "Move forward")}" aria-label="${t("Nach vorn", "Move forward")}">${icon("mdi:arrow-left")}</button>
          <button type="button" class="btn icon" data-ov="next" ${at < cards.length - 1 ? "" : "disabled"} title="${t("Nach hinten", "Move back")}" aria-label="${t("Nach hinten", "Move back")}">${icon("mdi:arrow-right")}</button>
          <button type="button" class="btn" data-ov="hide" data-id="${esc(card.id)}">${icon("mdi:eye-off-outline")}${t("Ausblenden", "Hide")}</button>
          <button type="button" class="btn icon" data-ov="done" title="${t("Auswahl schließen", "Close selection")}" aria-label="${t("Auswahl schließen", "Close selection")}">${icon("mdi:check")}</button></div>
        <div class="ov-opts"><div><small>${t("Breite", "Width")}</small>${segment("width", widths, card.w)}</div>
          <div><small>${t("Höhe", "Height")}</small><button type="button" class="btn" data-ov="height" ${card.h ? "" : "disabled"}>${card.h ? t("Automatisch", "Automatic") : t("Automatisch ✓", "Automatic ✓")}</button></div>
          <div><small>${t("Form", "Shape")}</small>${segment("shape", shapes, card.shape)}</div>
          <div><small>${t("Hintergrund", "Background")}</small><span class="ov-dots">${swatches("bg", BACKGROUNDS, card)}</span></div>
          <div><small>${t("Akzentfarbe", "Accent colour")}</small><span class="ov-dots">${swatches("accent", ACCENTS, card)}</span></div>
          <div><small>&nbsp;</small><button type="button" class="btn" data-ov="all">${icon("mdi:format-paint")}${t("Form und Farbe für alle", "Shape and colours for all")}</button></div></div>`;
    }

    const used = new Set(cards.map(c => c.id)), managed = new Set((panel._config?.shutters || []).map(r => r.data.cover_entity));
    for (const s of panel._shutterStates()) managed.add(s.attributes.cover_entity);
    const byName = ids => ids.sort((a, b) => label(panel, a).localeCompare(label(panel, b)));
    const groups = [[t("Karten", "Cards"), Object.keys(BLOCKS)],
      [t("Einzelne Geräte", "Single devices"), byName(panel._shutterStates().filter(s => s.attributes.subentry_id).map(s => "dev:" + s.attributes.subentry_id))],
      [t("Gruppen und weitere Cover", "Groups and other covers"), byName(Object.keys(panel._hass.states).filter(id => id.startsWith("cover.") && !managed.has(id)).map(id => "cover:" + id))]]
      .map(([name, ids]) => [name, ids.filter(id => !used.has(id))]).filter(([, ids]) => ids.length);
    adding.innerHTML = `<h3>${t("Karten hinzufügen", "Add cards")}</h3>` + (groups.map(([name, ids]) => `<div><small>${name}</small><div class="ov-chips">${ids.map(id =>
      `<button type="button" class="btn" data-ov="add" data-id="${esc(id)}">${icon("mdi:plus")}${esc(label(panel, id))}</button>`).join("")}</div></div>`).join("") || `<p>${t("Alle Karten sind schon auf der Übersicht.", "All cards are already on the overview.")}</p>`);
  }

  const select = id => { selected = id; refresh(); };

  function move(id, to) {
    const from = cards.findIndex(c => c.id === id);
    if (to < 0 || to >= cards.length || to === from) return refresh();
    change(() => {
      cards.splice(to, 0, ...cards.splice(from, 1));
      // Move the neighbours' place, not the content: sliders and pictures stay as they are.
      const cell = cellOf(id);
      grid.insertBefore(cell, to > from ? grid.children[to].nextSibling : grid.children[to]);
    });
  }

  const COMMANDS = {
    show: () => panel._setView("overview"),
    done: () => select(null),
    undo() {
      if (!undo.length) return;
      const before = undo.pop();
      own = before ? JSON.parse(before) : null;
      cards = own || standard();
      writeView(panel, "home", own ? { cards } : {});
      if (!cardOf(selected)) selected = null;
      draw();
    },
    reset() {
      if (!own || !confirm(t("Die Übersicht auf den Standard zurücksetzen?", "Reset the overview to the standard?"))) return;
      undo.push(JSON.stringify(own));
      own = null; cards = standard(); selected = null;
      writeView(panel, "home", {});
      draw();
    },
    add(b) {
      const id = b.dataset.id, look = { shape: "", bg: "", accent: "" };
      if (cards.length >= LIMIT) { panel._toast(t(`Höchstens ${LIMIT} Karten`, `At most ${LIMIT} cards`), true); return; }
      selected = id;
      change(() => cards.push({ id, w: blockOf(id).w, h: 0, ...look }), true);
      cellOf(id).scrollIntoView({ block: "center", behavior: "smooth" });
    },
    hide(b) {
      const id = b.dataset.id;
      if (selected === id) selected = null;
      change(() => { cards = cards.filter(c => c.id !== id); cellOf(id).remove(); });
    },
    back: () => move(selected, cards.findIndex(c => c.id === selected) - 1),
    next: () => move(selected, cards.findIndex(c => c.id === selected) + 1),
    width: b => change(() => { cardOf(selected).w = Number(b.dataset.value); }),
    height: () => change(() => { cardOf(selected).h = 0; }),
    shape: b => change(() => { cardOf(selected).shape = b.dataset.value; }),
    colour: b => change(() => { cardOf(selected)[b.dataset.key] = b.dataset.value; }),
    all: () => change(() => { const { shape, bg, accent } = cardOf(selected); for (const c of cards) Object.assign(c, { shape, bg, accent }); }),
  };

  main.querySelector(".ov-head").onclick = tools.onclick = adding.onclick = e => {
    const b = e.target.closest("[data-ov]");
    if (!b || b.disabled) return;
    const { ov, value, key } = b.dataset;
    COMMANDS[ov](b);
    // The buttons were drawn again: keep the keyboard where it was.
    if (tools.contains(e.currentTarget)) [...tools.querySelectorAll("[data-ov]")].find(x => x.dataset.ov === ov && x.dataset.value === value && x.dataset.key === key && !x.disabled)?.focus({ preventScroll: true });
  };
  // While the colour dialog is open, only show the colour. Store it once it is chosen.
  tools.oninput = e => {
    const key = e.target.dataset?.colour;
    if (key) dress(cellOf(selected), { ...cardOf(selected), [key]: e.target.value });
  };
  tools.onchange = e => {
    const key = e.target.dataset?.colour, value = e.target.value;
    if (key) change(() => { cardOf(selected)[key] = value; });
  };

  /* ---- mouse ---- */
  function scroller() {
    for (let el = grid; el; el = el.parentNode || el.host) {
      if (el instanceof Element && el.scrollHeight > el.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(el).overflowY)) return el;
    }
    return document.scrollingElement;
  }

  /** Where the card would land: before or after the card next to the pointer. */
  function spot(x, y) {
    let best = null, near = Infinity;
    for (const cell of grid.children) {
      if (cell === action.cell) continue;
      const r = cell.getBoundingClientRect(), d = Math.hypot(Math.max(r.left - x, 0, x - r.right), 3 * Math.max(r.top - y, 0, y - r.bottom));
      if (d >= near) continue;
      near = d;
      const full = r.width > grid.clientWidth * .75;
      best = { cell, full, after: full ? y > r.top + r.height / 2 : x > r.left + r.width / 2 };
    }
    return best;
  }
  const unmark = () => { for (const c of grid.children) c.classList.remove("before", "after", "row"); };

  function drag() {
    const { cell, box, from, x, y } = action, top = action.scroller.scrollTop - action.top;
    cell.style.transform = `translate(${x - from.x}px,${y - from.y + top}px)`;
    action.spot = spot(x, y);
    unmark();
    if (action.spot) action.spot.cell.classList.add(action.spot.after ? "after" : "before", ...(action.spot.full ? ["row"] : []));
    return box;
  }

  function size() {
    const { cell, side, box, from, x, y, card, natural } = action;
    const next = { ...card };
    if (side.includes("e") && wide()) {
      const column = (grid.clientWidth + GAP) / COLUMNS;
      next.w = clamp(Math.round((box.width + x - from.x + GAP) / column), least(card), COLUMNS);
    }
    if (side.includes("s")) {
      const h = Math.round((box.height + y - from.y + action.scroller.scrollTop - action.top) / STEP) * STEP;
      next.h = h <= natural ? 0 : Math.min(h, MAX_HEIGHT);
    }
    action.next = next;
    dress(cell, next);
  }

  /** Scroll along when the pointer reaches the upper or lower edge. */
  function follow() {
    if (!action?.moved) return;
    const el = action.scroller, page = el === document.scrollingElement, r = page ? { top: 0, bottom: innerHeight } : el.getBoundingClientRect();
    const before = el.scrollTop, zone = 70;
    if (action.y > r.bottom - zone) {
      // The dragged card itself must not make the page longer and longer.
      const step = Math.min(18, (action.y - r.bottom + zone) / 4);
      el.scrollTop = action.side ? before + step : Math.max(before, Math.min(before + step, action.end));
    }
    else if (action.y < r.top + zone) el.scrollTop -= Math.min(18, (r.top + zone - action.y) / 4);
    if (el.scrollTop !== before) action.side ? size() : drag();
    action.frame = requestAnimationFrame(follow);
  }

  function pointermove(e) {
    if (!action || e.pointerId !== action.id) return;
    action.x = e.clientX; action.y = e.clientY;
    if (!action.moved) {
      if (Math.hypot(action.x - action.from.x, action.y - action.from.y) < 5) return;
      action.moved = true;
      panel._dragging = true;
      action.cell.classList.add(action.side ? "sizing" : "moving");
      action.frame = requestAnimationFrame(follow);
    }
    action.side ? size() : drag();
  }

  function finish(keep) {
    if (!action) return;
    const { cell, card, moved, side, next, spot: place } = action;
    cancelAnimationFrame(action.frame);
    action = null;
    panel._dragging = false;
    for (const [type, fn] of LISTEN) window.removeEventListener(type, fn, true);
    cell.classList.remove("moving", "sizing");
    cell.style.transform = "";
    unmark();
    if (!moved) { if (keep) select(selected === card.id ? null : card.id); return; }
    if (!keep) { dress(cell, card); return; }
    if (side) {
      if (next && (next.w !== card.w || next.h !== card.h)) change(() => Object.assign(cardOf(card.id), next)); else dress(cell, card);
    } else if (place) {
      const from = cards.indexOf(card), to = cards.findIndex(c => c.id === place.cell.dataset.card) + (place.after ? 1 : 0);
      move(card.id, to > from ? to - 1 : to);
    }
  }
  const LISTEN = [["pointermove", pointermove],
    ["pointerup", e => { if (e.pointerId === action?.id) finish(true); }],
    ["pointercancel", e => { if (e.pointerId === action?.id) finish(false); }],
    ["keydown", e => { if (e.key === "Escape" && action) { e.preventDefault(); finish(false); } }]];

  grid.onpointerdown = e => {
    const cell = e.target.closest(".ov-cell");
    if (!cell || e.button || action || e.target.closest(".ov-x")) return;
    const side = e.target.closest("[data-size]")?.dataset.size;
    // With a finger the page has to scroll, so only the handles drag.
    if (e.pointerType === "touch" && !side && !e.target.closest(".ov-grip")) return;
    e.preventDefault();
    cell.focus({ preventScroll: true });
    const el = scroller(), card = cardOf(cell.dataset.card);
    let natural = 0;
    if (side?.includes("s")) {
      // The height the content needs by itself, without the neighbours in the same row.
      const align = cell.style.alignSelf;
      cell.style.setProperty("--h", "0px"); cell.style.alignSelf = "start";
      natural = cell.getBoundingClientRect().height;
      cell.style.alignSelf = align; dress(cell, card);
    }
    action = { cell, side, card, natural, id: e.pointerId, x: e.clientX, y: e.clientY, from: { x: e.clientX, y: e.clientY }, box: cell.getBoundingClientRect(), scroller: el, top: el.scrollTop, end: el.scrollHeight - el.clientHeight };
    for (const [type, fn] of LISTEN) window.addEventListener(type, fn, true);
  };
  grid.onclick = e => {
    const x = e.target.closest(".ov-x");
    if (x) { COMMANDS.hide(x); return; }
    // Mouse clicks are handled on release. This is the tap of a finger.
    const cell = e.target.closest(".ov-cell");
    if (cell && e.pointerType === "touch" && !e.target.closest(".ov-grip,[data-size]")) select(selected === cell.dataset.card ? null : cell.dataset.card);
  };
  grid.ondragstart = e => e.preventDefault();
  grid.onkeydown = e => {
    const cell = e.target;
    if (!cell.matches(".ov-cell")) return;
    if (e.key === "Enter" || e.key === " ") { e.preventDefault(); select(selected === cell.dataset.card ? null : cell.dataset.card); }
    const step = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[e.key];
    if (step) { e.preventDefault(); move(cell.dataset.card, cards.findIndex(c => c.id === cell.dataset.card) + step); cell.focus(); }
  };

  const watch = new ResizeObserver(() => { if (!grid.isConnected) watch.disconnect(); else if (!action && grid.classList.contains("narrow") === wide()) refresh(); });
  watch.observe(grid);
  draw();
}

export const OVERVIEW_CSS = `
.ov { display: grid; grid-template-columns: repeat(12, minmax(0, 1fr)); gap: 16px; align-items: stretch; }
.ov-cell { position: relative; grid-column: span var(--w); min-width: 0; min-height: var(--h, 0); display: grid; color: var(--primary-text-color); }
.ov-cell:hover, .ov-cell:focus-within { z-index: 2; }
.ov-body { container-type: inline-size; min-width: 0; display: grid; align-content: stretch; }
.ov-cell[data-card=devices] > .ov-body { align-content: start; }
.ov-body > .card:not(.stat, .shutter, .ctl) { padding: 18px 20px; container-type: inline-size; }
.ov-body > .ctl { align-content: start; }
.ov-cell[data-card=auto] > .ov-body { grid-template-rows: 1fr auto; }
.ov-body > [data-slot=auto] { display: grid; }
.ov-body > #autodetails:not(:empty) { margin-top: 12px; }
.ov-body .autodet { margin: 0; grid-template-columns: repeat(auto-fit, minmax(min(100%, 280px), 1fr)); }
.ov-body .grid { grid-template-columns: repeat(auto-fill, minmax(min(100%, 310px), 1fr)); }
.ov-body .ctl-grid { grid-template-columns: repeat(auto-fill, minmax(min(100%, 260px), 1fr)); }
.ov-body captain-house-v1 { margin: 0; }
.ov-body .sechead { margin-top: 0; }
.ov:not(.edit) > .ov-cell.open { grid-column: 1 / -1; }
.ov:not(.edit) > .ov-cell:has(> .ov-body:empty), .ov:not(.edit) > .ov-cell:has(> .ov-body > [hidden]:only-child), .ov:not(.edit) > .ov-cell:has(> .ov-body > [data-house]) { display: none; }
.ov-cell.tinted .stat.weather { background: var(--sp-card); color: inherit; border-color: var(--sp-line); }
.ov-cell.bare .stat.weather { color: inherit; }
.ov-cell:is(.tinted, .bare) .stat.weather::after { display: none; }
.ov-cell:is(.tinted, .bare) .stat.weather .lbl { color: var(--sp-muted); }
.ov-cell:is(.tinted, .bare) .stat.weather .vr { background: var(--sp-line); }
.ov-cell:is(.tinted, .bare) .stat.weather ha-icon { color: var(--sp-accent); }
.ov-cell.inkdark .status { color: color-mix(in srgb, var(--state-color) 55%, #000); }
.ov-cell.inklight .status { color: color-mix(in srgb, var(--state-color) 40%, #fff); }
.ov-cell.inkdark .stat .state.ok { color: #14672f; } .ov-cell.inkdark .stat .state.off { color: #a11d1d; }
.ov-cell.inklight .stat .state.ok { color: #86efac; } .ov-cell.inklight .stat .state.off { color: #fecaca; }
.ov-cell.inkdark .contact-list .open { color: #a11d1d; } .ov-cell.inklight .contact-list .open { color: #fecaca; }
.ov-cell.tinted .progress { background: var(--sp-line); }
.ov-cell.accented .progress i { background: var(--sp-accent); box-shadow: none; }
.ov-cell.inkdark .shutter input[type=range] { background: linear-gradient(90deg, #ffb53e 0, #fbbf24 var(--p, 0%), rgba(31,35,40,.2) var(--p, 0%)); }
.ov-cell.inklight .shutter input[type=range] { background: linear-gradient(90deg, #ffb53e 0, #fbbf24 var(--p, 0%), rgba(255,255,255,.22) var(--p, 0%)); }
.ov-cell.inkdark { color-scheme: light; } .ov-cell.inklight { color-scheme: dark; }
.ov-cell.bare .card { background: transparent; border-color: transparent; box-shadow: none; }
.ov-cell.bare captain-house-v1 { --ch-card: transparent; --ch-line: transparent; }
@container (max-width: 300px) {
  .ov-body .sunlbl { grid-template-columns: repeat(3, auto); } .ov-body .sunlbl small { font-size: 10.5px; }
  .ov-body .stat { flex-wrap: wrap; gap: 10px; padding: 14px; }
  .ov-body .stat .bigicon { --mdc-icon-size: 38px; }
  .ov-body .stat .num { font-size: 26px; }
  .ov-body .stat.weather .vr { display: none; }
  .ov-body .suntimes { grid-template-columns: auto auto; font-size: 15px; gap: 12px; }
  .ov-body .suntimes div { gap: 5px; --mdc-icon-size: 18px; }
  .ov-body .fc ha-icon { --mdc-icon-size: 24px; } .ov-body .fc :is(b, span) { font-size: 12.5px; }
}
@container (max-width: 200px) { .ov-body .stat .ttl2 { font-size: 15px; } .ov-body .stat .chev { display: none; } .ov-body .stat { gap: 8px; } .ov-body .wl li { flex-wrap: wrap; } .ov-body .tbtn { padding: 9px 8px; gap: 6px; font-size: 13px; } .ov-body .ctitle { font-size: 15px; flex-wrap: wrap; } .ov-body .sunlbl { grid-template-columns: minmax(0, 1fr); gap: 4px; } .ov-body .sunlbl > div { border: 0; display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: 0 6px; } .ov-body .sunlbl b { font-size: 14px; } }
@container (max-width: 330px) { .ov-body .scenes { grid-template-columns: repeat(2, minmax(0, 1fr)); } .ov-body :is(.gbody, .wbody) { grid-template-columns: minmax(0, 1fr); } .ov-body .wl { border-left: 0; padding-left: 0; } .ov-body .ctitle { flex-wrap: wrap; } }
@container (max-width: 999px) { .ov-cell { grid-column: span max(3, var(--w)); } }
@container (max-width: 759px) { .ov-cell { grid-column: span var(--half); } }
@container (max-width: 519px) { .ov-cell { grid-column: 1 / -1; } }

.ov-head { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; margin-bottom: 12px; }
.ov-head h2 { margin: 0; flex: 1 1 200px; font-size: 22px; }
.ov-head .btn, .ov-panel .btn, .ov-add .btn { min-height: 42px; }
.ov-head .btn:disabled, .ov-panel .btn:disabled { opacity: .45; cursor: default; }
.ov-panel { position: sticky; top: 84px; z-index: 3; padding: 14px 18px; margin-bottom: 16px; min-height: 76px; }
.ov-panel p { margin: 0; display: flex; gap: 14px; align-items: center; line-height: 1.5; --mdc-icon-size: 28px; }
.ov-panel p ha-icon { color: var(--sp-accent); flex: none; }
.ov-panel small, .ov-add small { display: block; color: var(--sp-muted); font-size: 12.5px; }
.ov-title { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; --mdc-icon-size: 22px; }
.ov-title > ha-icon { color: var(--sp-accent); }
.ov-title b { flex: 1 1 140px; font-size: 17px; overflow-wrap: anywhere; }
.ov-title .btn.icon { min-width: 42px; justify-content: center; }
.ov-opts { display: flex; flex-wrap: wrap; gap: 10px 20px; margin-top: 10px; }
.ov-opts > div { min-width: 0; }
.ov-opts small { margin-bottom: 4px; }
.ov-opts .segment { border-radius: 21px; }
.ov-opts .segment button { flex: none; min-height: 34px; padding: 6px 12px; font-size: 13.5px; }
.ov-dots { display: flex; flex-wrap: wrap; gap: 7px; align-items: center; min-height: 42px; }
.ov-dot { width: 30px; height: 30px; padding: 0; border-radius: 50%; border: 1px solid color-mix(in srgb, var(--primary-text-color) 45%, transparent); cursor: pointer; display: grid; place-items: center; color: inherit; background: transparent; --mdc-icon-size: 16px; position: relative; }
.ov-dot.on { outline: 3px solid var(--sp-accent); outline-offset: 2px; }
.ov-dot:focus-visible, .ov-dot:focus-within { outline: 3px solid var(--primary-text-color); outline-offset: 2px; }
.ov-dot.own { background: conic-gradient(#f87171, #fbbf24, #4ade80, #2dd4bf, #4aa3e8, #a78bfa, #f87171); }
.ov-dot.own input { position: absolute; inset: 0; width: 100%; height: 100%; opacity: 0; cursor: pointer; }
.ov-room { font-size: 13px; color: var(--sp-muted); } .ov-room:not(:empty) { margin-bottom: 12px; }
.ov-add { padding: 16px 18px; margin-top: 18px; display: grid; gap: 12px; } .ov-add h3, .ov-add p { margin: 0; }
.ov-chips { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 6px; }

.ov.edit { isolation: isolate; }
.ov.edit > .ov-cell { cursor: grab; border-radius: var(--sp-radius); outline: 2px dashed color-mix(in srgb, var(--sp-accent) 45%, transparent); outline-offset: 3px; user-select: none; -webkit-user-select: none; }
.ov.edit > .ov-cell:hover { outline-color: var(--sp-accent); }
.ov.edit > .ov-cell:is(.on, :focus-visible, .sizing) { outline: 3px solid var(--sp-accent); }
.ov.edit > .ov-cell.moving { cursor: grabbing; z-index: 5; opacity: .82; pointer-events: none; }
.ov.edit #autodetails { display: none; }
.ov.edit > [data-card=devices] > .ov-body { max-height: max(360px, var(--h, 0px)); overflow: hidden; -webkit-mask-image: linear-gradient(#000 75%, transparent); mask-image: linear-gradient(#000 75%, transparent); }
.ov-none { display: none; padding: 18px 20px; border: 1px solid var(--sp-line); border-radius: var(--sp-radius); background: var(--sp-card); align-content: center; gap: 4px; }
.ov-none ha-icon { color: var(--sp-accent); } .ov-none small { color: var(--sp-muted); }
.ov-cell:has(> .ov-body:empty) > .ov-none, .ov-cell:has(> .ov-body > [hidden]:only-child) > .ov-none, .ov-cell:has(> .ov-body > [data-house]) > .ov-none { display: grid; }
.ov.edit > .ov-cell:has(> .ov-body:empty) > .ov-body, .ov.edit > .ov-cell:has(> .ov-body > [hidden]:only-child) > .ov-body, .ov.edit > .ov-cell:has(> .ov-body > [data-house]) > .ov-body { display: none; }
.ov-grip, .ov-x { position: absolute; top: -10px; z-index: 3; width: 34px; height: 34px; border-radius: 50%; display: grid; place-items: center; padding: 0; --mdc-icon-size: 20px;
  background: #2b2d33; color: #fff; border: 1px solid rgba(255,255,255,.35); box-shadow: 0 2px 8px rgba(0,0,0,.4); }
.ov-grip { left: -8px; cursor: grab; touch-action: none; } .ov-x { right: -8px; cursor: pointer; }
.ov-x:hover, .ov-x:focus-visible { background: #b91c1c; }
.ov-size { position: absolute; z-index: 2; touch-action: none; }
.ov-size.e { top: 26px; bottom: 26px; right: -10px; width: 18px; cursor: ew-resize; }
.ov-size.s { left: 26px; right: 26px; bottom: -10px; height: 18px; cursor: ns-resize; }
.ov-size.se { right: -10px; bottom: -10px; width: 28px; height: 28px; cursor: nwse-resize; }
.ov-size.e::after, .ov-size.s::after { content: ""; position: absolute; inset: 0; margin: auto; border-radius: 4px; background: var(--sp-accent); opacity: .75; }
.ov-size.e::after { width: 5px; height: 34px; } .ov-size.s::after { width: 34px; height: 5px; }
.ov-size.se::after { content: ""; position: absolute; right: 5px; bottom: 5px; width: 14px; height: 14px; border: solid var(--sp-accent); border-width: 0 4px 4px 0; border-radius: 0 0 6px 0; }
.ov.narrow .ov-size.e { display: none; } .ov.narrow .ov-size.se { cursor: ns-resize; }
.ov.edit > :is(.before, .after)::before { content: ""; position: absolute; z-index: 4; top: 0; bottom: 0; width: 6px; border-radius: 3px; background: var(--sp-accent); box-shadow: 0 0 12px var(--sp-accent); }
.ov.edit > .before::before { left: -11px; } .ov.edit > .after::before { right: -11px; }
.ov.edit > .row:is(.before, .after)::before { left: 0; right: 0; width: auto; height: 6px; top: -11px; bottom: auto; }
.ov.edit > .row.after::before { top: auto; bottom: -11px; }
@container captain (max-width: 960px) { .ov-panel { top: 0; } }
@container captain (max-width: 640px) { .ov-panel { position: static; } }
@media (max-width: 960px) { .ov-panel { top: 0; } }
`;
