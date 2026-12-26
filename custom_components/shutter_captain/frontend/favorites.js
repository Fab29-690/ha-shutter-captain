// Favourites page and quick actions. Both lists belong to one user, see views.js.
import { roomName } from "./rooms.js?v=4.13.0";
import { sharing } from "./views.js?v=4.13.0";

const AREAS = ["living", "sleep", "children"];
const QUICK = ["cmd:open:all", "cmd:sun_protect:all", "cmd:close:all", "flag:vacation_home", "flag:vacation"];
const INFOS = ["scenes", "connect", "alerts", "history", "trips", "sun", "weather"];
const LEGACY = [null, "scenes", "connect", "alerts", "history"]; // module numbers up to 4.6
const LIMIT = 100;

const statusOf = (panel, sid) => panel._shutterStates().find(s => s.attributes.subentry_id === sid);
const unique = list => [...new Set(list)].slice(0, LIMIT);

/** Quick actions of this user. A missing or damaged list falls back to the standard ones. */
export function quickList(pref) {
  if (!Array.isArray(pref.quick)) return [...QUICK];
  return unique(pref.quick.filter(id => typeof id === "string" && /^(cmd|flag|scene):./.test(id)));
}

/** Tiles of this user. Without a saved list, the former modules and all devices appear. */
export function tileList(panel, pref) {
  if (Array.isArray(pref.favs)) {
    const seen = new Set();
    return pref.favs.filter(x => typeof x?.id === "string" && /^(dev|cover|info):./.test(x.id) && !seen.has(x.id) && seen.add(x.id))
      .slice(0, LIMIT).map(x => ({id: x.id, wide: x.wide === true}));
  }
  const order = Array.isArray(pref.order) ? pref.order : [];
  const hidden = Array.isArray(pref.hidden) ? pref.hidden : [];
  const rank = sid => order.includes(sid) ? order.indexOf(sid) : order.length;
  const devices = panel._shutterStates().map(s => s.attributes.subentry_id).filter(Boolean).sort((a,b) => rank(a)-rank(b));
  const modules = Array.isArray(pref.modules) ? pref.modules : [0,1,2,3,4];
  return modules.filter(i => !hidden.includes(i)).flatMap(i => i === 0 ? devices.map(sid => "dev:"+sid) : LEGACY[i] ? ["info:"+LEGACY[i]] : [])
    .map(id => ({id, wide: false}));
}

/** Label, icon and state of a quick action; null when it does not exist. */
export function quickInfo(panel, id) {
  const de = panel.lang === "de", t = (a,b) => de ? a : b;
  const [kind, key, area] = id.split(":");
  const hub = panel._hub();
  if (kind === "scene") return {label: id.slice(6), hint: t("Eigene Szene","Own scene"), icon: "mdi:star", art: "own"};
  if (kind === "flag") {
    const f = {vacation_home: ["vacation_home","mdi:home-heart","home"], vacation: ["sc_vacation","mdi:airplane","beach"], school_holiday: ["school_holiday","mdi:school-outline","plain"], master: ["master","mdi:power","plain"]}[key];
    if (!f) return null;
    const state = hub ? panel._flagOn(hub, key) : {on: false};
    return {label: key === "master" ? t("Automatik ein/aus","Automation on/off") : panel.t(f[0]), hint: {vacation_home: t("Du hast frei und bist da: Zeiten für freie Tage","You are off and at home: day-off times"), vacation: t("Niemand ist zu Hause","Nobody is home")}[key] || t("Ein- und ausschalten","Switch on and off"), icon: f[1], art: f[2], on: state.on, entity: state.id};
  }
  const verb = {open: ["sc_morning","mdi:weather-sunset-up","morning","mdi:arrow-up"], sun_protect: ["sc_sun","mdi:white-balance-sunny","sun","mdi:white-balance-sunny"],
    close: ["sc_evening","mdi:weather-night","night","mdi:arrow-down"], auto: ["auto","mdi:autorenew","plain","mdi:autorenew"], stop: ["stop","mdi:stop","plain","mdi:stop"]}[key];
  if (!verb || kind !== "cmd" || (area !== "all" && (!AREAS.includes(area) || key === "stop"))) return null;
  if (area !== "all") return {label: panel.t(area)+" · "+panel.t(key), hint: t("Zeitprofil","Schedule"), icon: verb[3], art: verb[2]};
  const hint = {open: t("Alle öffnen","Open all"), sun_protect: t("Alle in den Sonnenschutz","All to sun protection"), close: t("Alle schließen","Close all"),
    auto: t("Alle zurück in die Automatik","All back to automatic"), stop: t("Alle anhalten","Stop all")}[key];
  const label = {auto: t("Alle auf Automatik","All to automatic"), stop: hint}[key] || panel.t(verb[0]);
  return {label, hint, icon: verb[1], art: verb[2]};
}

/** The quick actions as buttons. Own scenes are reserved for administrators by the backend. */
export function quickButtons(panel, esc, ids) {
  return ids.filter(id => panel._config?.is_admin || !id.startsWith("scene:")).map(id => {
    const x = quickInfo(panel, id);
    return x ? `<button type="button" class="scene s-${x.art} ${x.on ? "active" : ""}" data-quick="${esc(id)}" title="${esc(x.hint)}" ${id.startsWith("flag:") ? `aria-pressed="${!!x.on}"` : ""}><ha-icon icon="${x.icon}"></ha-icon><span>${esc(x.label)}</span></button>` : "";
  }).join("");
}

export async function runQuick(panel, id) {
  const de = panel.lang === "de";
  const x = quickInfo(panel, id), [kind, key, area] = id.split(":");
  if (!x) return;
  try {
    if (kind === "scene") {
      const name = id.slice(6);
      if (!confirm(name+(de ? " · Rollläden jetzt bewegen?" : " · Move shutters now?"))) return;
      const {result} = await panel._hass.callWS({type: "shutter_captain/operations", entry_id: panel._config.entry_id, action: "run", data: {name}});
      panel._toast(result.map(z => z.name+(z.sent ? " ✓" : " –")).join(" · "));
    } else if (kind === "flag") {
      if (x.entity) await panel._hass.callService("switch", "toggle", {entity_id: x.entity});
    } else if (key === "stop") {
      const ids = panel._shutterStates().filter(s => (s.attributes.device_type || "shutter") === "shutter").map(s => s.attributes.cover_entity).filter(Boolean);
      if (ids.length) await panel._hass.callService("cover", "stop_cover", {entity_id: ids});
    } else await panel._hass.callService("shutter_captain", "command", {action: key, area});
  } catch (error) {
    panel._toast(x.label+" · "+(de ? "Nicht ausgeführt" : "Not carried out")+(error?.message ? ": "+error.message : ""), true);
  }
}

/** The favourites page. `infos` supplies the text blocks, `scenes` the names of the saved scenes. */
export function favorites(panel, box, esc, {pref, persist, infos, scenes}) {
  const de = panel.lang === "de", t = (a,b) => de ? a : b;
  let editing = !!panel._editFavorites, cards = new Map(), shown = "", drag = null;
  panel._editFavorites = false;
  const lists = {quick: () => quickList(pref).map(id => ({id})), favs: () => tileList(panel, pref)};
  const infoNames = {scenes: [t("Szenenliste","Scene list"),"mdi:star"], connect: ["Captain Connect","mdi:link-variant"], alerts: [t("Hinweise","Alerts"),"mdi:alert-outline"],
    history: [t("Protokoll","History"),"mdi:history"], trips: [t("Nächste Fahrten","Next trips"),"mdi:clock-outline"],
    sun: [panel.t("sun_pos"),"mdi:white-balance-sunny"], weather: [panel.t("weather_hints"),"mdi:weather-partly-rainy"]};
  const deviceIcon = {awning: "mdi:awning-outline", garage: "mdi:garage-variant", roof_window: "mdi:window-open-variant"};

  function info(id) {
    const at = id.indexOf(":"), kind = id.slice(0, at), key = id.slice(at+1);
    if (kind === "dev") {
      const s = statusOf(panel, key), a = s?.attributes;
      return a ? {label: a.name, hint: [panel.t("type_"+(a.device_type || "shutter")), roomName(panel, a.cover_entity)].filter(Boolean).join(" · "), icon: deviceIcon[a.device_type] || "mdi:window-shutter"} : null;
    }
    if (kind === "cover") return panel._hass.states[key] ? {label: panel._friendly(key), hint: panel._coverCategory(key) === "groups" ? t("Gruppe","Group") : t("Ohne Automatik","Not automated"), icon: "mdi:window-shutter-cog"} : null;
    if (kind === "info") return infoNames[key] ? {label: infoNames[key][0], hint: t("Anzeige","Display"), icon: infoNames[key][1]} : null;
    if (kind === "scene" && !scenes().includes(key)) return null;
    return quickInfo(panel, id);
  }

  function catalogue() {
    const managed = new Set([...panel._shutterStates().map(s => s.attributes.cover_entity), ...(panel._config.shutters || []).map(r => r.data.cover_entity)]);
    const covers = Object.keys(panel._hass.states).filter(id => id.startsWith("cover.") && !managed.has(id)).sort((a,b) => panel._friendly(a).localeCompare(panel._friendly(b)));
    const group = id => panel._coverCategory(id) === "groups";
    return {
      quick: [[t("Alle Rollläden","All shutters"), ["open","sun_protect","close","stop","auto"].map(k => "cmd:"+k+":all")],
        [t("Zeitprofile","Schedules"), AREAS.flatMap(a => ["open","sun_protect","close","auto"].map(k => "cmd:"+k+":"+a))],
        [t("Schalter","Switches"), ["flag:vacation_home","flag:vacation","flag:school_holiday","flag:master"]],
        [t("Eigene Szenen","Own scenes"), scenes().map(n => "scene:"+n)]],
      favs: [[t("Geräte","Devices"), panel._shutterStates().filter(s => s.attributes.subentry_id).map(s => "dev:"+s.attributes.subentry_id)],
        [t("Gruppen","Groups"), covers.filter(group).map(id => "cover:"+id)],
        [t("Weitere Cover ohne Automatik","Other covers, not automated"), covers.filter(id => !group(id)).map(id => "cover:"+id)],
        [t("Anzeigen","Displays"), INFOS.map(k => "info:"+k)]],
    };
  }

  const act = (list, n, what, icon, label, off = false, on = false) =>
    `<button type="button" class="btn icon ${on ? "primary" : ""}" data-fav="${what}" data-list="${list}" data-n="${n}" title="${esc(label)}" aria-label="${esc(label)}" ${off ? "disabled" : ""}><ha-icon icon="${icon}"></ha-icon></button>`;

  function editor(list, title, help) {
    const items = lists[list](), used = new Set(items.map(x => x.id));
    const rows = items.map((x,n) => {
      const i = info(x.id), name = i?.label || x.id.slice(x.id.indexOf(":")+1);
      return `<li class="favrow" data-row="${n}"><span class="grip" data-grip title="${t("Ziehen zum Verschieben","Drag to move")}"><ha-icon icon="mdi:drag"></ha-icon></span>
        <ha-icon icon="${i?.icon || "mdi:help-circle-outline"}"></ha-icon>
        <span class="name">${esc(name)}<small>${esc(i ? i.hint : t("Nicht mehr vorhanden","No longer available"))}</small></span>
        <span class="acts">${list === "favs" ? act(list, n, "wide", "mdi:arrow-expand-horizontal", name+" · "+t("Breite Kachel","Wide tile"), false, x.wide) : ""}${act(list, n, "up", "mdi:arrow-up", name+" · "+t("Nach oben","Move up"), !n)}${act(list, n, "down", "mdi:arrow-down", name+" · "+t("Nach unten","Move down"), n === items.length-1)}${act(list, n, "remove", "mdi:close", name+" · "+t("Entfernen","Remove"))}</span></li>`;
    }).join("");
    const adding = catalogue()[list].map(([name, ids]) => [name, ids.filter(id => !used.has(id) && info(id))]).filter(([,ids]) => ids.length)
      .map(([name, ids]) => `<div class="favadd"><b>${esc(name)}</b><div class="opbar">${ids.map(id => {
        const i = info(id);
        return `<button type="button" class="btn" data-fav="add" data-list="${list}" data-id="${esc(id)}" title="${esc(i.hint)}"><ha-icon icon="mdi:plus"></ha-icon>${esc(i.label)}</button>`;
      }).join("")}</div></div>`).join("");
    return `<section data-favlist="${list}"><h3>${title}</h3><p class="scdim">${help}</p>
      ${rows ? `<ol class="favrows">${rows}</ol>` : `<p>${t("Noch nichts ausgewählt.","Nothing selected yet.")}</p>`}
      <h3>${t("Hinzufügen","Add")}</h3>${adding || `<p class="scdim">${t("Alles ist ausgewählt.","Everything is selected.")}</p>`}</section>`;
  }

  const columns = () => [1,2,3].includes(pref.columns) ? pref.columns : 2;
  function toolbar() {
    return `<div class="opbar favbar"><button type="button" class="btn ${editing ? "primary" : ""}" data-fav="edit">${editing ? t("Fertig","Done") : t("Anpassen","Customize")}</button>`+
      (editing ? `<span class="segment favcols" role="group" aria-label="${t("Spalten","Columns")}">${[1,2,3].map(n => `<button type="button" class="${columns() === n ? "active" : ""}" aria-pressed="${columns() === n}" data-fav="cols" data-n="${n}">${n} ${n === 1 ? t("Spalte","column") : t("Spalten","columns")}</button>`).join("")}</span>
        <button type="button" class="btn" data-fav="reset">${t("Standard wiederherstellen","Restore defaults")}</button>`
        : `<button type="button" class="btn" data-do="wall">${t("Wandtablet","Wall display")}</button>`)+`</div>`;
  }

  /** Tiles that exist right now. A change rebuilds the page, everything else updates in place. */
  const visible = () => tileList(panel, pref).filter(x => info(x.id));
  const signature = () => JSON.stringify([visible(), columns()]);

  function render() {
    cards = new Map();
    drag = null;
    if (editing) {
      box.innerHTML = toolbar()+`<p class="scdim">${sharing(panel) ? t("Gilt für dich auf allen Geräten. Änderungen sind sofort gespeichert.","Applies to you on all devices. Changes are saved at once.") : t("Gilt für dich in diesem Browser. Änderungen sind sofort gespeichert.","Applies to you in this browser. Changes are saved at once.")}</p>`+
        editor("quick", t("Schnellwahl","Quick actions"), t("Knöpfe für einen Befehl. Sie stehen hier oben und in der Übersicht.","One-tap buttons, shown at the top of this page and on the overview."))+
        editor("favs", t("Favoriten","Favorites"), t("Kacheln in dieser Reihenfolge. Ziehe am Griff oder nutze die Pfeile.","Tiles in this order. Drag the handle or use the arrows."));
      return;
    }
    panel._controlCss();
    const tiles = visible();
    shown = signature();
    box.innerHTML = toolbar()+`<div class="scenes favquick"></div>`+(tiles.length ? `<div class="favgrid" style="--cols:${columns()}"></div>`
      : `<section><p>${t("Keine Favoriten ausgewählt. Tippe auf „Anpassen“.","No favorites selected. Press Customize.")}</p></section>`);
    for (const x of tiles) {
      const cell = document.createElement("div");
      cell.className = "favtile"+(x.wide ? " wide" : "");
      cell.dataset.tile = x.id;
      box.querySelector(".favgrid").append(cell);
      cards.set(x.id, cell);
    }
    fill();
  }

  function put(el, html) {
    if (el._html === html) return;
    el._html = html;
    el.innerHTML = html;
  }

  function fill() {
    const quick = box.querySelector(".favquick");
    if (quick) {
      const html = quickButtons(panel, esc, quickList(pref).filter(info));
      quick.hidden = !html;
      put(quick, html);
    }
    const hub = panel._hub();
    for (const [id, cell] of cards) {
      const at = id.indexOf(":"), kind = id.slice(0, at), key = id.slice(at+1);
      if (kind === "dev") {
        const s = statusOf(panel, key);
        if (!s) continue;
        if (!cell.firstElementChild) cell.append(panel._createCard(s));
        panel._updateCard(cell.firstElementChild, s);
      } else if (kind === "cover") {
        if (!panel._dragging) put(cell, panel._controlTile(key, panel._coverCategory(key), false));
      } else if (key === "sun" || key === "weather") put(cell, hub ? panel[key === "sun" ? "_sunCard" : "_weatherCard"](hub) : "");
      else put(cell, `<section><h3>${infoNames[key][0]}</h3>${infos[key]()}</section>`);
    }
  }

  const save = (list, items) => { pref[list] = list === "quick" ? items.map(x => x.id) : items; persist(); render(); };
  function move(list, from, to) {
    const items = lists[list]();
    if (to < 0 || to >= items.length || from === to) return;
    items.splice(to, 0, ...items.splice(from, 1));
    save(list, items);
  }

  box.onclick = e => {
    const quick = e.target.closest("[data-quick]");
    if (quick) { runQuick(panel, quick.dataset.quick); return; }
    const cover = e.target.closest("[data-cact]");
    if (cover) { panel._controlAction(cover.dataset.id, cover.dataset.cact); return; }
    const b = e.target.closest("[data-fav]");
    if (!b) return;
    const what = b.dataset.fav, list = b.dataset.list, n = Number(b.dataset.n);
    if (what === "edit") { editing = !editing; render(); return; }
    if (what === "cols") { pref.columns = n; persist(); render(); return; }
    if (what === "reset") {
      if (!confirm(t("Schnellwahl und Favoriten auf den Standard zurücksetzen?","Reset quick actions and favorites to the defaults?"))) return;
      Object.assign(pref, {quick: undefined, favs: undefined, modules: [0,1,2,3,4], hidden: [], columns: 2});
      persist(); render(); return;
    }
    const items = lists[list]();
    if (what === "add") { save(list, [...items, {id: b.dataset.id, wide: false}]); return; }
    if (what === "remove") save(list, items.filter((_,i) => i !== n));
    if (what === "wide") { items[n].wide = !items[n].wide; save(list, items); }
    const to = what === "up" ? n-1 : what === "down" ? n+1 : n;
    if (what === "up" || what === "down") move(list, n, to);
    // Keep the keyboard focus on the entry that was just changed.
    const row = box.querySelectorAll(`[data-favlist=${list}] .favrow`)[Math.min(to, lists[list]().length-1)];
    (row?.querySelector(`[data-fav=${what}]:not(:disabled)`) || row?.querySelector("[data-fav]:not(:disabled)"))?.focus();
  };

  box.onchange = e => {
    const range = e.target.closest("input[data-cpos]");
    if (!range) return;
    panel._dragging = false;
    const id = range.dataset.cpos, now = Number(panel._hass.states[id]?.attributes?.current_position ?? 100);
    if (Number(range.value) < now && !panel._okToClose(id)) { range.value = now; return; }
    panel._hass.callService("cover", "set_cover_position", {entity_id: id, position: Number(range.value)});
  };

  // The dragged row stays in the document until it is dropped, otherwise touch loses the pointer.
  function target(e) {
    const rows = [...drag.row.parentNode.children];
    let to = rows.findIndex(r => { const a = r.getBoundingClientRect(); return e.clientY < a.top+a.height/2; });
    if (to < 0) to = rows.length;
    return {rows, to};
  }
  const clear = rows => rows.forEach(r => r.classList.remove("before", "after"));
  box.onpointerdown = e => {
    if (e.target.closest("input[data-cpos]")) { panel._dragging = true; return; }
    const grip = e.target.closest("[data-grip]");
    if (!grip || e.button) return;
    e.preventDefault();
    const row = grip.closest(".favrow");
    drag = {row, list: grip.closest("[data-favlist]").dataset.favlist, id: e.pointerId, y: e.clientY, moved: false};
    grip.setPointerCapture(e.pointerId);
  };
  box.onpointermove = e => {
    if (!drag || e.pointerId !== drag.id || (!drag.moved && Math.abs(e.clientY-drag.y) < 4)) return;
    drag.moved = true;
    drag.row.classList.add("dragging");
    const {rows, to} = target(e);
    clear(rows);
    if (to < rows.length) rows[to].classList.add("before"); else rows.at(-1).classList.add("after");
  };
  const end = drop => e => {
    if (e.target.closest?.("input[data-cpos]")) { panel._dragging = false; return; }
    if (!drag || e.pointerId !== drag.id) return;
    const {rows, to} = target(e), {row, list, moved} = drag, from = rows.indexOf(row);
    drag = null;
    row.classList.remove("dragging");
    clear(rows);
    if (drop && moved) move(list, from, to > from ? to-1 : to);
  };
  box.onpointerup = end(true);
  box.onpointercancel = end(false);

  return {
    render,
    /** New states from Home Assistant. The editor stays untouched while it is open. */
    update() {
      if (editing) return;
      if (signature() !== shown) render(); else fill();
    },
  };
}
