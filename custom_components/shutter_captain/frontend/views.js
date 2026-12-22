// Personal views: overview, favourites, quick actions, rooms, menu, contacts and confirmed hints.
// Home Assistant keeps one copy per user, so every device shows the same. Each browser also keeps its own
// earlier choice. It applies again when sharing is switched off on that device.
// An update never replaces a choice: a device whose earlier view differs keeps it until the user joins it.
// Pictures, floor plans, start page, design, language and the closed menu always stay in the browser.
const FAV = ["quick", "favs", "columns", "modules", "hidden", "order"];
const SECTIONS = ["fav", "rooms", "menu", "contacts", "hints", "home"];
const MENU_KEY = "shutter-captain-menu";
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const object = v => v && typeof v === "object" && !Array.isArray(v) ? v : {};

export const storage = panel => "sc4."+panel._config.entry_id+"."+panel._hass.user.id;
const user = panel => panel._hass?.user?.id || "";
const remoteKey = panel => "shutter_captain_"+panel._config.entry_id;
const cacheKey = panel => "shutter-captain-views."+user(panel);
const offKey = panel => "shutter-captain-views-off."+user(panel);
const joinedKey = panel => "shutter-captain-views-joined."+user(panel);

function load(key) {
  try { return JSON.parse(localStorage.getItem(key)); } catch { return null; }
}
function store(key, value) {
  try {
    if (value === null) localStorage.removeItem(key); else localStorage.setItem(key, JSON.stringify(value));
  } catch { /* private mode: this session only */ }
}

/* ------------------------------------------------- this browser's copy */
const contactsKey = panel => "shutter-captain-contacts:"+panel._config.entry_id+":"+panel._hass.user?.id;
const homeKey = panel => "shutter-captain-home."+panel._config.entry_id+"."+user(panel);
const hintsKey = panel => "shutter-captain-hints."+panel._config.entry_id+"."+user(panel);

/** Defaults are left out, so an untouched browser never overrides a customised one. */
function favSection(pref) {
  const out = {};
  for (const k of ["quick", "favs"]) if (Array.isArray(pref[k])) out[k] = pref[k];
  if ([1, 3].includes(pref.columns)) out.columns = pref.columns;
  if (Array.isArray(pref.modules) && !same(pref.modules, [0, 1, 2, 3, 4])) out.modules = pref.modules;
  for (const k of ["hidden", "order"]) if (Array.isArray(pref[k]) && pref[k].length) out[k] = pref[k];
  return out;
}
function roomSection(pref) {
  const v = object(pref.roomView);
  return Object.values(v).some(x => x && Object.keys(x).length) ? v : {};
}
const isEmpty = v => !v || !Object.keys(v).length;

function localSection(panel, section) {
  if (section === "menu") {
    const off = object(load(`${MENU_KEY}.${user(panel)}`)).off;
    return Array.isArray(off) && off.length ? { off } : {};
  }
  if (!panel._config) return {};
  if (section === "contacts") { const v = load(contactsKey(panel)); return Array.isArray(v) ? v : []; }
  if (section === "hints") return object(load(hintsKey(panel)));
  if (section === "home") { const v = load(homeKey(panel)); return Array.isArray(v?.cards) ? { cards: v.cards } : {}; }
  const pref = object(load(storage(panel)));
  return section === "fav" ? favSection(pref) : roomSection(pref);
}

/* ------------------------------------------------------ shared copy */
export const sharing = panel => load(offKey(panel)) !== true;

function shared(panel) {
  if (!sharing(panel)) return null;
  if (!panel._views) {
    const cache = object(load(cacheKey(panel)));
    panel._views = { data: object(cache.data), entry: cache.entry, queue: Promise.resolve() };
  }
  // The menu is drawn before the configuration has arrived.
  return !panel._config || panel._views.entry === panel._config.entry_id ? panel._views : null;
}
const keep = panel => store(cacheKey(panel), { entry: panel._views.entry, data: panel._views.data });

const fetchRemote = async panel => object((await panel._hass.callWS({ type: "frontend/get_user_data", key: remoteKey(panel) }))?.value);

/** Read the shared copy. Sections nobody has shared yet are filled from this browser. Returns whether something changed. */
export async function loadViews(panel) {
  if (!panel._config || !panel._hass?.user || !sharing(panel)) return false;
  const before = shared(panel)?.data;
  let data;
  try {
    await panel._views?.queue;
    data = await fetchRemote(panel);
  } catch { return false; } // Not reachable: the cached or local copy stays in use.
  const own = SECTIONS.filter(k => !isEmpty(localSection(panel, k)));
  if (load(joinedKey(panel)) !== true && SECTIONS.some(k => k in data) && own.some(k => !same(localSection(panel, k), data[k]))) {
    store(offKey(panel), true);
    store(cacheKey(panel), null);
    panel._views = null;
    panel._toast(panel.lang === "de" ? "Dieses Gerät behält seine eigene Ansicht. Ändern unter Einstellungen → Menü." : "This device keeps its own view. Change it under Settings → Menu.");
    return true;
  }
  store(joinedKey(panel), true);
  const missing = own.filter(k => !(k in data));
  panel._views = { data, entry: panel._config.entry_id, queue: Promise.resolve() };
  for (const k of missing) data[k] = localSection(panel, k);
  keep(panel);
  if (missing.length) push(panel, missing);
  return !same(before, data);
}

/** Only the changed sections are replaced, so two devices can edit different things. */
function push(panel, sections) {
  const views = panel._views;
  const changes = Object.fromEntries(sections.map(k => [k, views.data[k]]));
  views.queue = views.queue.then(async () => {
    const value = { ...await fetchRemote(panel), ...changes };
    await panel._hass.callWS({ type: "frontend/set_user_data", key: remoteKey(panel), value });
  }).catch(() => panel._toast(panel.lang === "de" ? "Ansicht nur in diesem Browser gespeichert" : "View saved in this browser only", true));
  return views.queue;
}

export function readView(panel, section) {
  const s = shared(panel);
  return s && section in s.data ? s.data[section] : localSection(panel, section);
}

function writeLocal(panel, section, value) {
  if (section === "menu") store(`${MENU_KEY}.${user(panel)}`, { ...object(load(`${MENU_KEY}.${user(panel)}`)), ...value });
  else if (section === "contacts") store(contactsKey(panel), value);
  else if (section === "hints") store(hintsKey(panel), value);
  else if (section === "home") store(homeKey(panel), isEmpty(value) ? null : value);
}

export function writeView(panel, section, value) {
  if (!sharing(panel) || !panel._config) { writeLocal(panel, section, value); return; }
  if (!shared(panel)) panel._views = { data: {}, entry: panel._config.entry_id, queue: Promise.resolve() };
  if (same(panel._views.data[section], value)) return;
  panel._views.data = { ...panel._views.data, [section]: JSON.parse(JSON.stringify(value)) };
  keep(panel);
  push(panel, [section]);
}

/* ------------------------------------------- favourites and rooms page */
/** Everything the studio pages need: the shared sections on top of what belongs to this browser. */
export function preferences(panel) {
  const pref = object(load(storage(panel)));
  const s = shared(panel);
  if (s && "fav" in s.data) {
    for (const k of FAV) delete pref[k];
    Object.assign(pref, JSON.parse(JSON.stringify(object(s.data.fav))));
  }
  if (s && "rooms" in s.data) pref.roomView = JSON.parse(JSON.stringify(object(s.data.rooms)));
  return pref;
}

export function savePreferences(panel, pref) {
  if (!sharing(panel)) { localStorage.setItem(storage(panel), JSON.stringify(pref)); return; }
  const own = object(load(storage(panel))), local = { ...pref };
  for (const k of [...FAV, "roomView"]) if (k in own) local[k] = own[k]; else delete local[k];
  localStorage.setItem(storage(panel), JSON.stringify(local));
  for (const [section, value] of [["fav", favSection(pref)], ["rooms", roomSection(pref)]]) {
    const known = shared(panel)?.data[section];
    if (known === undefined ? !isEmpty(value) : !same(known, value)) writeView(panel, section, value);
  }
}

/* -------------------------------------------------- Settings → Menu */
export async function setSharing(panel, on) {
  store(offKey(panel), on ? null : true);
  if (on) store(joinedKey(panel), true);
  panel._views = null;
  if (on) await loadViews(panel);
}

/** Is there an earlier choice in this browser that differs from the shared one? */
export const hasOwnView = panel => sharing(panel) && SECTIONS.some(k => {
  const own = localSection(panel, k);
  return !isEmpty(own) && !same(own, readView(panel, k));
});

export function shareOwnView(panel) {
  for (const k of SECTIONS) if (!isEmpty(localSection(panel, k))) writeView(panel, k, localSection(panel, k));
  return panel._views?.queue;
}
