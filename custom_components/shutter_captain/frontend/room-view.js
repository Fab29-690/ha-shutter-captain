// Rooms page: one card per Home Assistant room, filled with widgets each user can pick and sort.
// Captain Connect only names the devices of a room. Values and switching use Home Assistant itself.
import { coverRoom, roomList, editRoom } from "./rooms.js?v=4.10.0-r2";
import { sharing } from "./views.js?v=4.10.0-r2";

const TOGGLES = ["light", "switch", "input_boolean", "fan"];
const PARTNERS = { heating_captain: "Heating Captain", light_captain: "Light Captain", fab3d: "3D Captain", captain_3d: "3D Captain" };
const domain = id => id.split(".")[0];
const strings = v => Array.isArray(v) ? [...new Set(v.filter(x => typeof x === "string"))] : [];
const flags = v => Object.fromEntries(Object.entries(v && typeof v === "object" ? v : {}).filter(([, on]) => typeof on === "boolean"));

const CSS = `
.rv-rooms{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,440px),1fr));gap:16px;align-items:start}
.rv-room{background:var(--sp-card);border:1px solid var(--sp-line);border-radius:18px;padding:16px;display:grid;gap:12px}
.sc4 .rv-room>img{aspect-ratio:auto;height:120px}
.rv-head{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.rv-head h3{margin:0;flex:1 1 130px;font-size:19px}
.rv-head small{flex:none}
.rv-tiles{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,150px),1fr));gap:10px}
.rv-tile{background:var(--sp-bg);border:1px solid var(--sp-line);border-radius:14px;padding:12px;display:flex;flex-direction:column;gap:8px;--mdc-icon-size:20px}
.rv-tile.wide{grid-column:1/-1}
.rv-tile header{display:flex;gap:8px;align-items:flex-start;font-weight:600;line-height:1.3}
.rv-tile header ha-icon{flex:none;color:var(--sp-accent)}
.rv-tile header button{all:unset;cursor:pointer;overflow-wrap:anywhere}
.rv-tile header button:focus-visible{outline:2px solid var(--sp-accent);outline-offset:3px;border-radius:4px}
.rv-tile b{font-size:21px;font-variant-numeric:tabular-nums}
.rv-tile input[type=range]{width:100%;min-height:0;padding:0;accent-color:var(--sp-accent)}
.rv-tile.on{border-color:var(--sp-accent)}
.rv-acts{display:flex;gap:6px;flex-wrap:wrap;margin-top:auto}
.rv-acts .btn{flex:1 1 34px;justify-content:center;padding:8px 4px}
.rv-tile.wide .rv-acts .btn{flex:1 0 auto;padding:8px 10px}
.rv-tiles .rv-list>.btn{justify-content:center}
.rv-rooms+.rv-room{margin-top:16px}
.rv-list{display:grid;gap:6px}
.rv-row{display:flex;align-items:center;gap:8px;padding:6px 8px;border:1px solid var(--sp-line);border-radius:12px;background:var(--sp-bg)}
.rv-row label{flex:1;display:flex;align-items:center;gap:10px;margin:0;min-height:44px;flex-wrap:nowrap}
.rv-row label small{display:block}
.rv-row .btn,.rv-head .btn.icon{flex:none;min-width:42px;padding:6px;justify-content:center}
.rv-grip{all:unset;cursor:grab;touch-action:none;display:grid;place-items:center;width:32px;min-height:44px;color:var(--sp-muted);flex:none}
.rv-moving{outline:2px solid var(--sp-accent);outline-offset:1px}
.rv-tools{display:flex;gap:8px;flex-wrap:wrap;align-items:center}
.rv-tools input[type=text],.rv-tools input[list]{flex:1 1 180px}
@container (max-width:480px){.rv-tile{padding:10px}.rv-tile header{gap:5px;font-size:14px}.rv-room{padding:12px}.rv-row{gap:4px;padding:4px}.rv-row .btn,.rv-head .btn.icon{min-width:38px}.rv-grip{width:26px}}
`;

export function roomView(panel, esc, { pref, persist, api, say, partners, storageKey, isEditing }) {
  const t = (de, en) => panel.lang === "de" ? de : en;
  let root = null, shown = "", dragging = false;

  /* ---------------------------------------------------------- choices */
  // {order:[area], show:{area:bool}, rooms:{area:{order:[key], show:{key:bool}, add:[entity]}}}
  function layout() {
    const v = pref.roomView && typeof pref.roomView === "object" ? pref.roomView : {};
    const rooms = v.rooms && typeof v.rooms === "object" ? v.rooms : {};
    return pref.roomView = { order: strings(v.order), show: flags(v.show), rooms: Object.fromEntries(Object.entries(rooms).map(([area, r]) =>
      [area, { order: strings(r?.order), show: flags(r?.show), add: strings(r?.add).filter(id => /^[a-z0-9_]+\.[a-z0-9_]+$/.test(id)).slice(0, 40) }])) };
  }
  function change(edit) {
    edit(layout());
    persist();
  }
  const own = (v, area) => Object.hasOwn(v.rooms, area) ? v.rooms[area] : v.rooms[area] = { order: [], show: {}, add: [] };
  const sorted = (items, order, key) => {
    const rank = x => { const i = order.indexOf(key(x)); return i < 0 ? order.length : i; };
    return [...items].sort((a, b) => rank(a) - rank(b));
  };

  /* ------------------------------------------------------------- data */
  const state = id => panel._hass.states[id];
  const online = id => !!state(id) && !["unknown", "unavailable"].includes(state(id).state);
  const name = id => state(id)?.attributes?.friendly_name || id;
  const status = id => Object.values(panel._hass.states).find(s => s.attributes.shutter_captain === "shutter" && s.attributes.cover_entity === id);
  const managed = () => (panel._config?.shutters || []).filter(s => s.data?.cover_entity).map(s => ({
    id: s.data.cover_entity, sid: s.subentry_id, name: s.title, type: s.data.device_type || "shutter",
    handOnly: [s.data.up_mode, s.data.down_mode].includes("manual") }));
  const shutters = area => managed().filter(c => c.type === "shutter" && coverRoom(panel._hass, c.id) === area);
  const kindOf = id => {
    const dc = state(id)?.attributes?.device_class;
    if (domain(id) === "climate") return "temperature";
    if (domain(id) === "sensor" && ["temperature", "humidity", "illuminance", "power"].includes(dc)) return dc;
    if (domain(id) === "binary_sensor" && ["occupancy", "motion", "presence"].includes(dc)) return "motion";
    return "";
  };

  /** Everything this room can show. `on` is the default until the user decides. */
  function widgets(area) {
    const h = panel._hass, found = new Map(), covers = managed();
    const put = (key, item) => { if (!found.has(key)) found.set(key, { key, ...item }); };
    const lights = [], values = [];
    for (const p of partners() || []) {
      for (const id of p.rooms?.find(r => r.area_id === area)?.entities || []) {
        if (p.plugin_id === "light_captain" && domain(id) === "light") lights.push(id);
        else if (kindOf(id)) values.push({ id, kind: kindOf(id), from: PARTNERS[p.plugin_id] || p.plugin_id });
      }
    }
    const here = covers.filter(c => coverRoom(h, c.id) === area);
    if (here.some(c => c.type === "shutter")) put("act", { kind: "act", name: t("Alle Rollläden im Raum", "All shutters in this room"), on: true });
    const heated = values.some(v => domain(v.id) === "climate");
    for (const v of values.filter(v => v.kind === "temperature")) {
      put(v.id, { ...v, name: heated && domain(v.id) !== "climate" ? name(v.id) : t("Temperatur", "Temperature"), on: !heated || domain(v.id) === "climate" });
    }
    if (lights.length) put("light", { kind: "lights", ids: [...new Set(lights)], name: t("Licht", "Lights"), from: PARTNERS.light_captain, on: true });
    for (const c of here) put(c.id, { ...c, kind: "cover", on: true });
    for (const v of values) put(v.id, { ...v, name: name(v.id), on: false });
    for (const id of lights) put(id, { id, kind: "entity", name: name(id), from: PARTNERS.light_captain, on: false });
    const taken = new Set(covers.map(c => c.id));
    for (const id of Object.keys(h.states)) {
      if (domain(id) === "cover" && !taken.has(id) && coverRoom(h, id) === area && h.entities?.[id]?.platform !== "shutter_captain")
        put(id, { id, kind: "cover", type: "other", name: name(id), from: t("ohne Automatik", "not automated"), on: false });
    }
    const mine = layout().rooms[area] || { order: [], show: {}, add: [] };
    for (const id of mine.add) put(id, { id, kind: domain(id) === "cover" ? "cover" : kindOf(id) || "entity", type: "other", name: name(id), added: true, on: true });
    return sorted([...found.values()].map(w => ({ ...w, on: mine.show[w.key] ?? w.on })), mine.order, w => w.key);
  }

  function rooms() {
    const v = layout();
    return sorted(roomList(panel).map(a => {
      const items = widgets(a.area_id);
      return { id: a.area_id, name: a.name, items, on: v.show[a.area_id] ?? items.some(w => w.on) };
    }), v.order, r => r.id);
  }

  /* ------------------------------------------------------------ tiles */
  const icon = i => `<ha-icon icon="${i}"></ha-icon>`;
  const button = (act, arg, label, inner, extra = "") => `<button type="button" class="btn" data-rv="${act}" data-arg="${esc(arg)}" aria-label="${esc(label)}" title="${esc(label)}" ${extra}>${inner}</button>`;
  const tile = (w, ico, body, cls = "", title = esc(w.name)) => `<div class="rv-tile ${cls}" data-widget="${esc(w.key)}"><header>${icon(ico)}<span>${title}</span></header>${body}</div>`;
  const number = (v, digits = 1) => Number(v).toLocaleString(panel.locale, { maximumFractionDigits: digits });
  const numeric = v => v !== null && v !== "" && Number.isFinite(Number(v));

  function cover(w) {
    const st = state(w.id), a = st?.attributes || {}, ok = online(w.id), info = status(w.id);
    const pos = ok && numeric(a.current_position) ? Number(a.current_position) : null;
    const words = { open: t("Offen", "Open"), closed: t("Geschlossen", "Closed"), opening: t("Öffnet …", "Opening …"), closing: t("Schließt …", "Closing …"),
      ...(w.type === "awning" ? { open: panel.t("st_extended"), closed: panel.t("st_retracted"), opening: t("Fährt aus …", "Extending …"), closing: t("Fährt ein …", "Retracting …") } : {}) };
    const moving = ["opening", "closing"].includes(st?.state);
    const label = !ok ? "Offline" : !moving && info ? panel._stateLabel(info.state, w.type) : words[st.state] || st.state;
    const contact = { open: t("Fenster offen", "Window open"), tilted: t("Fenster gekippt", "Window tilted") }[info?.attributes.window];
    const awning = w.type === "awning", off = ok ? "" : "disabled";
    const icons = { awning: "mdi:awning-outline", garage: "mdi:garage-variant", roof_window: "mdi:window-closed-variant" };
    const steer = (service, ico, text) => button(service, w.id, `${w.name} · ${text}`, icon(ico), off);
    const slider = pos !== null && w.type !== "garage" && Number(a.supported_features ?? 4) & 4
      ? `<input type="range" min="0" max="100" value="${pos}" data-pos="${esc(w.id)}" aria-label="${esc(w.name)} · ${t("Position", "Position")}">` : "";
    return tile(w, icons[w.type] || "mdi:window-shutter",
      `<div><b>${pos === null ? "—" : pos + " %"}</b> <small>${esc([label, contact].filter(Boolean).join(" · "))}</small></div>${slider}
      <div class="rv-acts">${steer("open_cover", "mdi:arrow-up", awning ? t("Ausfahren", "Extend") : t("Öffnen", "Open"))}${steer("stop_cover", "mdi:stop", t("Stopp", "Stop"))}${steer("close_cover", "mdi:arrow-down", awning ? t("Einfahren", "Retract") : t("Schließen", "Close"))}</div>`,
      "", w.sid && w.type === "shutter" ? `<button type="button" data-rv="diagnose" data-arg="${esc(w.sid)}" title="${t("Diagnose öffnen", "Open diagnostics")}">${esc(w.name)}</button>` : esc(w.name));
  }

  function roomActions(w, area) {
    const all = shutters(area), hand = all.filter(c => c.handOnly), off = hand.length === all.length ? "disabled" : "";
    const act = (key, ico, text) => button("room", `${key}:${area}`, text, `${icon(ico)} ${text}`, off);
    return tile(w, "mdi:window-shutter-cog", `<div class="rv-acts">${act("open", "mdi:arrow-up", t("Öffnen", "Open"))}${act("close", "mdi:arrow-down", t("Schließen", "Close"))}${act("sun_protect", "mdi:weather-sunny", t("Sonnenschutz", "Sun protection"))}</div>` +
      (hand.length ? `<small>${esc(t("Bleibt stehen, weil auf „Nur manuell“ gestellt: ", "Stays put because it is set to manual only: ") + hand.map(c => c.name).join(", "))}</small>` : ""), "wide");
  }

  function lights(w) {
    const usable = w.ids.filter(online), on = usable.filter(id => state(id).state === "on").length;
    const text = !usable.length ? "Offline" : on ? t(`${on} von ${usable.length} an`, `${on} of ${usable.length} on`) : t("Aus", "Off");
    const act = (key, label) => button("lights", `${key}:${w.area}`, `${t("Licht", "Lights")} · ${label}`, label, usable.length ? "" : "disabled");
    return tile(w, on ? "mdi:lightbulb-on" : "mdi:lightbulb-outline", `<div><b>${text}</b></div><div class="rv-acts">${act("on", t("An", "On"))}${act("off", t("Aus", "Off"))}</div>`, on ? "on" : "");
  }

  function reading(w) {
    const st = state(w.id), a = st?.attributes || {}, ok = online(w.id);
    const icons = { temperature: "mdi:thermometer", humidity: "mdi:water-percent", illuminance: "mdi:brightness-5", power: "mdi:flash", motion: "mdi:motion-sensor" };
    if (w.kind === "motion") return tile(w, icons.motion, `<div><b>${!ok ? "—" : st.state === "on" ? t("Belegt", "Occupied") : t("Frei", "Clear")}</b></div>`, ok && st.state === "on" ? "on" : "");
    if (domain(w.id) === "climate") {
      const unit = panel._hass.config?.unit_system?.temperature || "°C", temp = ok && numeric(a.current_temperature);
      const heating = a.hvac_action === "heating" ? t("heizt", "heating") : "";
      const target = ok && numeric(a.temperature) ? `${t("Soll", "Target")} ${number(a.temperature)} ${unit}` : "";
      return tile(w, icons.temperature, `<div><b>${temp ? `${number(a.current_temperature)} ${esc(unit)}` : "—"}</b></div><small>${esc([target, heating].filter(Boolean).join(" · "))}</small>`, heating ? "on" : "");
    }
    return tile(w, icons[w.kind], `<div><b>${ok && numeric(st.state) ? `${number(st.state)} ${esc(a.unit_of_measurement || "")}` : "—"}</b></div>`);
  }

  function entity(w) {
    const st = state(w.id), ok = online(w.id), on = ok && st.state === "on";
    if (TOGGLES.includes(domain(w.id))) return tile(w, domain(w.id) === "light" ? "mdi:lightbulb-outline" : "mdi:toggle-switch-outline",
      `<div><b>${!ok ? "Offline" : on ? t("An", "On") : t("Aus", "Off")}</b></div><div class="rv-acts">${button("toggle", w.id, `${w.name} · ${on ? t("Ausschalten", "Turn off") : t("Einschalten", "Turn on")}`, on ? t("Ausschalten", "Turn off") : t("Einschalten", "Turn on"), ok ? "" : "disabled")}</div>`, on ? "on" : "");
    const text = !ok ? "—" : panel._hass.formatEntityState?.(st) ?? `${st.state} ${st.attributes.unit_of_measurement || ""}`;
    return tile(w, "mdi:information-outline", `<div><b>${esc(text)}</b></div>`);
  }

  const draw = (w, area) => w.kind === "act" ? roomActions(w, area) : w.kind === "lights" ? lights({ ...w, area }) : w.kind === "cover" ? cover(w) : w.kind === "entity" ? entity(w) : reading(w);

  /* ------------------------------------------------------------ views */
  const picture = r => {
    const read = key => { const v = localStorage.getItem(key); return v?.startsWith("data:image/jpeg;base64,") ? v : ""; };
    // Pictures chosen per shutter before this page was rebuilt keep working.
    return read(`${storageKey}.room.${r.id}`) || shutters(r.id).map(c => read(`${storageKey}.pic.${c.sid}`)).find(Boolean) || "";
  };
  const image = r => { const src = picture(r); return src ? `<img alt="" src="${esc(src)}">` : ""; };

  function view() {
    const list = rooms().filter(r => r.on);
    const lost = managed().filter(c => !panel._hass.areas?.[coverRoom(panel._hass, c.id)]);
    const count = r => { const n = r.items.filter(w => w.kind === "cover" && w.on).length; return n ? `<small>${n} ${n === 1 ? t("Gerät", "device") : t("Geräte", "devices")}</small>` : ""; };
    return `<div class="rv-rooms">${list.map(r => `<article class="rv-room" data-room="${esc(r.id)}">${image(r)}
        <div class="rv-head"><h3>${esc(r.name)}</h3>${count(r)}</div>
        <div class="rv-tiles">${r.items.filter(w => w.on).map(w => draw(w, r.id)).join("") || `<small>${t("Noch nichts ausgewählt. Unter „Anpassen“ festlegen.", "Nothing selected yet. Use Customise.")}</small>`}</div></article>`).join("")}
      ${lost.length ? `<article class="rv-room" data-room=""><div class="rv-head"><h3>${t("Ohne Raum", "Without a room")}</h3></div>
        <div class="rv-tiles">${lost.map(c => `<div class="rv-list">${cover({ ...c, key: c.id })}${button("assign", c.id, `${c.name} · ${t("Raum zuordnen", "Assign room")}`, t("Raum zuordnen", "Assign room"))}</div>`).join("")}</div></article>` : ""}
      </div>${list.length || lost.length ? "" : `<p class="scdim">${t("Noch keine Räume. Lege einen Raum an oder blende unter „Anpassen“ einen ein.", "No rooms yet. Add one, or show one under Customise.")}</p>`}`;
  }

  const grip = label => `<button type="button" class="rv-grip" data-grip aria-label="${esc(label)}" title="${esc(label)}">${icon("mdi:drag-vertical")}</button>`;
  const arrows = label => button("up", "", `${label} · ${t("nach oben", "move up")}`, icon("mdi:chevron-up")).replace('class="btn"', 'class="btn icon"') +
    button("down", "", `${label} · ${t("nach unten", "move down")}`, icon("mdi:chevron-down")).replace('class="btn"', 'class="btn icon"');

  function editor() {
    const all = rooms(), waiting = (partners() || []).filter(p => p.status === "permission_required" && PARTNERS[p.plugin_id]);
    const row = w => `<div class="rv-row" data-key="${esc(w.key)}">${grip(`${w.name} · ${t("ziehen", "drag")}`)}
      <label><input type="checkbox" data-show ${w.on ? "checked" : ""}><span>${esc(w.name)}<small>${esc(w.from || (w.added ? w.id : w.kind === "act" ? t("Öffnen, Schließen, Sonnenschutz", "Open, close, sun protection") : panel.t(`type_${w.type}`)))}</small></span></label>
      ${w.kind === "cover" ? button("assign", w.id, `${w.name} · ${t("Raum ändern", "Change room")}`, icon("mdi:home-edit-outline")) : ""}${w.added ? button("drop", w.id, `${w.name} · ${t("entfernen", "remove")}`, icon("mdi:close")) : ""}${arrows(w.name)}</div>`;
    return `<p class="scdim">${t("Häkchen blenden Bausteine ein. Sortieren per Griff oder Pfeil.", "Tick what to show. Sort with the handle or the arrows.")} ${sharing(panel) ? t("Gilt für dich auf allen Geräten, Raumbilder nur in diesem Browser.", "Applies to you on all devices, room pictures only in this browser.") : t("Gilt für dich in diesem Browser.", "Applies to you in this browser.")}</p>
      ${waiting.map(p => `<div class="notice">${PARTNERS[p.plugin_id]}: ${t("Freigabe für Captain Connect fehlt. Sie wird dort eingeschaltet.", "Captain Connect sharing is off. Enable it there.")}</div>`).join("")}
      <datalist id="rv-entities">${Object.values(panel._hass.states).map(s => `<option value="${esc(s.entity_id)}">${esc(s.attributes.friendly_name || "")}</option>`).join("")}</datalist>
      <div class="rv-rooms" data-sort="rooms">${all.filter(r => r.on).map(r => `<article class="rv-room" data-key="${esc(r.id)}" data-room="${esc(r.id)}">
        <div class="rv-head">${grip(`${r.name} · ${t("ziehen", "drag")}`)}<h3>${esc(r.name)}</h3>${button("hide", r.id, `${r.name} · ${t("Raum ausblenden", "Hide room")}`, icon("mdi:eye-off-outline")).replace('class="btn"', 'class="btn icon"')}${arrows(r.name)}</div>
        <div class="rv-list" data-sort="widgets">${r.items.map(row).join("")}</div>
        <div class="rv-tools"><input type="text" list="rv-entities" data-add autocomplete="off" aria-label="${esc(r.name)} · ${t("Entität hinzufügen", "Add entity")}" placeholder="${t("Weitere Entität hinzufügen", "Add another entity")}">${button("add", r.id, `${r.name} · ${t("hinzufügen", "add")}`, icon("mdi:plus"))}</div>
        <div class="rv-tools"><label>${t("Raumbild", "Room picture")} <input type="file" data-photo accept="image/png,image/jpeg,image/webp"></label>${picture(r) ? button("nophoto", r.id, `${r.name} · ${t("Bild entfernen", "Remove picture")}`, t("Bild entfernen", "Remove picture")) : ""}</div></article>`).join("")}</div>
      ${all.some(r => !r.on) ? `<div class="rv-room"><div class="rv-head"><h3>${t("Ausgeblendete Räume", "Hidden rooms")}</h3></div><div class="rv-tools">${all.filter(r => !r.on).map(r => button("unhide", r.id, `${r.name} · ${t("einblenden", "show")}`, `${icon("mdi:plus")} ${esc(r.name)}`)).join("")}</div></div>` : ""}
      <div class="rv-tools">${button("reset", "", t("Auswahl und Reihenfolge zurücksetzen", "Reset selection and order"), t("Auswahl und Reihenfolge zurücksetzen", "Reset selection and order"))}</div>`;
  }

  function render() {
    if (!root) return;
    const html = isEditing() ? editor() : view();
    if (html === shown) return;
    const active = panel.shadowRoot.activeElement, focus = root.contains(active) ? active.dataset : null;
    shown = html;
    root.innerHTML = `<style>${CSS}</style>${html}`;
    if (focus?.rv || focus?.pos) [...root.querySelectorAll("[data-rv],[data-pos]")].find(b => b.dataset.rv === focus.rv && b.dataset.arg === focus.arg && b.dataset.pos === focus.pos)?.focus();
  }

  /* ---------------------------------------------------------- actions */
  /** Store the order that is on screen. */
  function saveOrder(list) {
    const keys = [...list.children].map(el => el.dataset.key);
    change(v => {
      if (list.dataset.sort === "rooms") v.order = keys;
      else own(v, list.closest("[data-room]").dataset.room).order = keys;
    });
  }

  function startDrag(e) {
    const handle = e.target.closest("[data-grip]");
    if (!handle || e.button) return;
    e.preventDefault();
    const item = handle.closest("[data-key]"), list = item.parentElement;
    dragging = true;
    item.classList.add("rv-moving");
    // Neighbours move around the dragged item, so it never leaves the document and keeps the pointer.
    const move = ev => {
      const items = [...list.children], from = items.indexOf(item);
      const to = items.findIndex(el => { const r = el.getBoundingClientRect(); return el !== item && ev.clientX >= r.left && ev.clientX <= r.right && ev.clientY >= r.top && ev.clientY <= r.bottom; });
      if (to < 0) return;
      const r = items[to].getBoundingClientRect(), box = item.getBoundingClientRect();
      // Wait until the swap keeps the pointer on the dragged item. Otherwise unequal heights flicker.
      if (r.top !== box.top && (to > from ? ev.clientY < r.bottom - box.height : ev.clientY > r.top + box.height)) return;
      if (to > from) for (const el of items.slice(from + 1, to + 1)) list.insertBefore(el, item);
      else for (const el of items.slice(to, from).reverse()) item.after(el);
    };
    const end = () => {
      for (const [type, fn] of [["pointermove", move], ["pointerup", end], ["pointercancel", end]]) window.removeEventListener(type, fn);
      dragging = false;
      item.classList.remove("rv-moving");
      if (list.isConnected) saveOrder(list);
    };
    for (const [type, fn] of [["pointermove", move], ["pointerup", end], ["pointercancel", end]]) window.addEventListener(type, fn);
  }

  const service = async (...args) => { await panel._hass.callService(...args); };

  async function run(b) {
    const act = b.dataset.rv, arg = b.dataset.arg, area = b.closest("[data-room]")?.dataset.room;
    if (act === "up" || act === "down") {
      const item = b.closest("[data-key]"), next = act === "up" ? item.previousElementSibling : item.nextElementSibling;
      if (!next) return;
      if (act === "up") item.after(next); else item.before(next);
      saveOrder(item.parentElement);
      return;
    }
    if (act === "diagnose") return panel._setView("analysis", arg);
    if (act === "assign") return editRoom(panel, arg, () => { shown = ""; render(); });
    if (act.endsWith("_cover")) return panel._controlAction(arg, act);
    if (act === "toggle") return service("homeassistant", "toggle", { entity_id: arg });
    if (act === "lights" || act === "room") {
      const split = arg.indexOf(":"), key = arg.slice(0, split), room = arg.slice(split + 1);
      if (act === "lights") {
        const ids = (widgets(room).find(w => w.key === "light")?.ids || []).filter(online);
        if (ids.length) await service("light", key === "on" ? "turn_on" : "turn_off", { entity_id: ids });
        return;
      }
      const { count } = await api("room", { action: key, covers: shutters(room).map(c => c.id) });
      say(t(`Befehl für ${count} ${count === 1 ? "Rollladen" : "Rollläden"} angenommen`, `Command accepted for ${count} shutter${count === 1 ? "" : "s"}`));
      return;
    }
    if (act === "add") {
      const id = b.parentElement.querySelector("[data-add]").value.trim();
      if (!state(id)) return say(t("Bitte eine vorhandene Entität auswählen.", "Choose an existing entity."));
      change(v => { const r = own(v, area); if (!r.add.includes(id)) r.add.push(id); r.show[id] = true; });
    }
    if (act === "drop") change(v => { const r = own(v, area); r.add = r.add.filter(id => id !== arg); delete r.show[arg]; });
    if (act === "hide" || act === "unhide") change(v => { v.show[arg] = act === "unhide"; });
    if (act === "nophoto") {
      localStorage.removeItem(`${storageKey}.room.${arg}`);
      for (const c of shutters(arg)) localStorage.removeItem(`${storageKey}.pic.${c.sid}`);
    }
    if (act === "reset") {
      if (!confirm(t("Auswahl und Reihenfolge aller Räume zurücksetzen?", "Reset the selection and order of all rooms?"))) return;
      change(v => { v.order = []; v.show = {}; v.rooms = {}; });
    }
    render();
  }

  async function photo(area, file) {
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type) || file.size > 15000000) throw Error("JPG, PNG, WebP · 15 MB");
    const source = await createImageBitmap(file), canvas = document.createElement("canvas");
    canvas.width = 720; canvas.height = 240;
    const scale = Math.max(720 / source.width, 240 / source.height);
    canvas.getContext("2d").drawImage(source, (720 - source.width * scale) / 2, (240 - source.height * scale) / 2, source.width * scale, source.height * scale);
    source.close();
    localStorage.setItem(`${storageKey}.room.${area}`, canvas.toDataURL("image/jpeg", .8));
    shown = "";
    render();
  }

  function mount(el) {
    root = el;
    shown = "";
    const guard = job => Promise.resolve().then(job).catch(error => say(error?.message || String(error)));
    el.onclick = e => { const b = e.target.closest("[data-rv]"); if (b) guard(() => run(b)); };
    el.oninput = e => e.stopPropagation(); // Nothing here waits for a save.
    el.onkeydown = e => { if (e.key === "Enter" && e.target.matches("[data-add]")) { e.preventDefault(); e.target.nextElementSibling.click(); } };
    el.onpointerdown = e => {
      if (e.target.matches("[data-pos]")) {
        dragging = true;
        const free = () => { dragging = false; for (const type of ["pointerup", "pointercancel"]) window.removeEventListener(type, free); };
        for (const type of ["pointerup", "pointercancel"]) window.addEventListener(type, free);
      } else startDrag(e);
    };
    el.onchange = e => {
      const f = e.target;
      e.stopPropagation();
      if (f.matches("[data-show]")) {
        change(v => { own(v, f.closest("[data-room]").dataset.room).show[f.closest("[data-key]").dataset.key] = f.checked; });
      } else if (f.matches("[data-pos]")) {
        const id = f.dataset.pos, now = Number(state(id)?.attributes.current_position ?? 100), position = Number(f.value);
        if (position < now && !panel._okToClose(id)) { f.value = now; return; }
        guard(() => service("cover", "set_cover_position", { entity_id: id, position }));
      } else if (f.matches("[data-photo]") && f.files[0]) guard(() => photo(f.closest("[data-room]").dataset.room, f.files[0]));
    };
    render();
  }

  return {
    mount,
    /** New Home Assistant states. The editor stays untouched until rooms or devices change. */
    update(registryChanged) {
      if (!root?.isConnected || dragging) return;
      if (isEditing() ? registryChanged : true) render();
    },
  };
}
