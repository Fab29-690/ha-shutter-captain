// The server supplies field defaults, valid ranges and entity domains.
const kinds = ["heat","glare"];
const labels = {
  heat:["Hitzeschutz","Heat protection"], glare:["Blendschutz","Glare protection"],
  global:["Global","Global"], living:["Wohnen","Living"], sleep:["Schlafen","Sleeping"],
  children:["Kinder","Children"], shutter:["Rollladen","Shutter"], defaults:["Standard","Default"],
  enabled:["Aktiviert","Enabled"], target:["Ziel · %","Target · %"], direction:["Sonnenrichtung","Sun direction"],
  facing:["Ausrichtung · °","Facing · °"], width:["Öffnungswinkel · °","Opening angle · °"],
  start:["Azimut von · °","Start azimuth · °"], end:["Azimut bis · °","End azimuth · °"],
  low:["Mindesthöhe · °","Min elevation · °"], high:["Maximalhöhe · °","Max elevation · °"],
  outdoor:["Außentemperatur","Outdoor temperature"], outside:["Außen ab · °C","Outdoor min · °C"],
  indoor:["Innentemperatur","Indoor temperature"], inside:["Innen ab · °C","Indoor min · °C"],
  temp_band:["Temperaturhysterese · °C","Temperature hysteresis · °C"],
  lux:["Helligkeit","Brightness"], brightness:["Helligkeit ab · lx","Min brightness · lx"],
  lux_band:["Helligkeitshysterese · lx","Brightness hysteresis · lx"],
  presence:["Anwesenheit / Bewegung","Presence / motion"], radiation:["Einstrahlung","Irradiance"],
  irradiance:["Einstrahlung ab · W/m²","Min irradiance · W/m²"], clouds:["Bewölkung","Cloud cover"],
  cloud_limit:["Bewölkung bis · %","Max cloud cover · %"], weather:["Wetter","Weather"],
  conditions:["Erlaubte HA-Zustände (Komma)","Allowed HA states (comma-separated)"],
  forecast:["Prognose verwenden","Use forecast"], forecast_temp:["Tagesmaximum prüfen","Check forecast high"],
  forecast_min:["Prognose ab · °C","Forecast min · °C"], forecast_radiation:["Strahlungsprognose","Irradiance forecast"],
  forecast_flux:["Prognose ab · W/m²","Forecast min · W/m²"],
  on_delay:["Einschaltverzögerung · min","Start delay · min"], off_delay:["Ausschaltverzögerung · min","End delay · min"],
  interval:["Fahrpause · min","Movement interval · min"], max_age:["Max. Sensoralter · min","Max sensor age · min"],
  release:["Rückkehr","Return"], custom:["Eigene Position · %","Custom position · %"],
  active:["Aktiv","Active"], disabled:["Aus","Off"], azimuth:["Sonne außerhalb des Fensters","Sun outside window"],
  elevation:["Sonnenhöhe außerhalb des Bereichs","Elevation outside range"], unavailable:["Sensor nicht verfügbar","Sensor unavailable"],
  manual:["Manuelle Übersteuerung","Manual override"], alarm:["Alarm","Alarm"], frost:["Frost","Frost"],
  lock:["Sperre","Lock"], door:["Aussperrschutz","Lockout"], schedule:["Zeitsteuerung","Schedule"],
  privacy:["Sichtschutz","Privacy"], automation:["Automatik aus","Automation off"], night:["Nacht / Schließzeit","Night / closing time"],
  drive:["Antrieb nicht bereit","Drive unavailable"], busy:["Fahrt läuft","Drive busy"], feedback:["Position fehlt","Missing feedback"],
  dispatch:["Befehl nicht gesendet","Command not sent"], condition:["Zusatzbedingung","Additional condition"],
  temperature:["Temperatursensor fehlt","Temperature sensor missing"], test:["Testmodus","Test mode"],
  return:["Rückkehr","Return"], priority:["Priorität","Priority"], blocked:["Blockiert","Blocked"],
};
const word=(p,k)=>labels[k]?.[p.lang==="de"?0:1]||"—";
const pct=v=>v==null?"—":v+" %";
const angle=v=>Number.isFinite(v)?Math.round(v*10)/10+"°":"—";

export function solarRows(p,d){
  if(!d?.rules)return [];
  const w=k=>word(p,k), de=p.lang==="de";
  const rows=[[de?"Azimut · Höhe":"Azimuth · elevation",angle(d.azimuth)+" · "+angle(d.elevation)]];
  for(const k of kinds){
    const r=d.rules[k];
    let status=w(r.status);
    if(r.due)status=(de?"Wartet · ":"Waiting · ")+status.split(" · ")[0];
    else if(r.status==="unavailable")status+=" · "+w(r.missing);
    else if(r.failed&&!["azimuth","elevation"].includes(r.failed))status+=" · "+(de?"nicht erfüllt":"not met");
    else if(r.active)status+=" · "+(de?"Bedingungen erfüllt":"conditions met");
    rows.push([w(k),(r.active?"✓ "+pct(r.target)+" · ":"")+status]);
    for(const [field,v] of Object.entries(r.values)){
      const unit=({outdoor:" °C",indoor:" °C",lux:" lx",radiation:" W/m²",clouds:" %",forecast_radiation:" W/m²",forecast_temp:" °C"})[field]||"";
      rows.push([w(k)+" · "+w(field),v==null?"—":typeof v==="boolean"?(v?"✓":"✕"):v+unit]);
    }
  }
  rows.push([w("priority"),w(d.priority)+" · "+pct(d.target)]);
  if(d.block)rows.push([w("blocked"),w(d.block)]);
  return rows;
}

export function solarSummary(p,d){
  if(!d?.rules)return "";
  const active=kinds.filter(k=>d.rules[k].active).map(k=>word(p,k));
  if(d.block)return word(p,d.block);
  if(active.length)return active.join(" + ");
  const waiting=kinds.find(k=>d.rules[k].due||d.rules[k].missing);
  if(waiting)return word(p,waiting)+" · "+word(p,d.rules[waiting].status).split(" · ")[0];
  return d.owner?word(p,d.owner):"";
}

function layers(data,opts,key){
  const area=data.area&&data.area!=="auto"?data.area:[data.down_mode,data.up_mode]
    .map(v=>v?.replace(/_auto$/,"")).find(v=>["living","sleep","children"].includes(v));
  const names=key==="solar_global"?[]:["global"];
  if(key==="solar_shutter"&&area&&area!=="none")names.push(area);
  return [...names.map(n=>[n,opts["solar_"+n]||{}]),[key.slice(6),data[key]||{}]];
}
export function solarList(p,data){
  if((data.device_type||"shutter")!=="shutter"||solarMode(data,p._config.options)!=="v2")return "";
  const c=resolve(p._config.solar_schema,layers(data,p._config.options,"solar_shutter"));
  return kinds.filter(k=>c[k].enabled).map(k=>word(p,k)+" "+pct(c[k].target)).join(" · ")||word(p,"disabled");
}
export function solarMode(data,options){
  return layers(data,options,"solar_shutter").reduce((mode,[,v])=>v.mode&&v.mode!=="inherit"?v.mode:mode,"legacy");
}
function resolve(schema,entries){
  const result={mode:"legacy",sources:{}};
  for(const k of kinds){
    result[k]={...schema.defaults[k]};
    result.sources[k]={};
  }
  for(const [name,value] of entries){
    if(value.mode&&value.mode!=="inherit")result.mode=value.mode;
    for(const k of kinds)for(const [f,v] of Object.entries(value[k]||{})){
      result[k][f]=v;
      result.sources[k][f]=name;
    }
  }
  return result;
}
// Only fields that nothing but the legacy policy reads. Shared ones (sun_level, sun_tilt, azimuth,
// sensors and delays) also serve the sun protection command and Captain Connect, so they stay.
const legacyFields=["sun_mode","heat_protection","heat_temp","out_temp_entity","out_temp_setpoint","out_temp_hyst",
  "in_temp_setpoint","in_temp_hyst","light_setpoint","light_hyst","sun_month_from","sun_month_to","forecast_temp","weather_conditions"];
const conditionFields=["cond_mode","cond_logic","cond1_entity","cond1_op","cond1_value","cond2_entity","cond2_op","cond2_value","cond_level"];
const conditionEntities=d=>[d.cond1_entity,d.cond2_entity].filter(Boolean);

/** Own conditions still apply in 2.0. A missing entity never satisfies one. */
export function conditionHint(d,states,options){
  if(!d.cond_mode||d.cond_mode==="off")return null;
  const ids=conditionEntities(d), missing=ids.filter(id=>!states[id]);
  const blocked=missing.length===ids.length||missing.length>0&&d.cond_logic!=="or";
  const shading=solarMode(d,options)==="v2"||d.sun_mode&&d.sun_mode!=="off";
  if(d.cond_mode==="sun"&&shading&&blocked)return "h_cond_sun_blocked";
  return missing.length?"h_cond_missing":null;
}
/** Leftovers that can go without changing 2.0. Conditions only if every entity is gone. */
export function legacyLeftovers(d,states,defaults){
  const ids=conditionEntities(d);
  const keys=ids.length&&!ids.some(id=>states[id])?[...legacyFields,...conditionFields]:legacyFields;
  return keys.filter(k=>k in d&&k in defaults&&JSON.stringify(d[k]??"")!==JSON.stringify(defaults[k]??""));
}
const wrap=a=>(a+360)%360;
function sector(r){
  if(r.direction==="all")return [0,360];
  if(r.direction==="bounds")return [r.start,r.end-r.start===360?360:wrap(r.end-r.start)];
  return [wrap(r.facing-r.width/2),r.width];
}
const point=(a,r)=>[120+Math.sin(a*Math.PI/180)*r,120-Math.cos(a*Math.PI/180)*r];
const colors=["#e89518","#16a6b0"];
function compass(p,c,az){
  const headings=p.lang==="de"?["N","NO","O","SO","S","SW","W","NW"]:["N","NE","E","SE","S","SW","W","NW"];
  const line=(a,r,color,width=2)=>{const [x,y]=point(a,r);return `<line x1="120" y1="120" x2="${x}" y2="${y}" stroke="${color}" stroke-width="${width}"/>`};
  return `<svg viewBox="0 0 240 240" role="img" aria-label="${word(p,"direction")}">
    ${headings.map((label,i)=>{const [x,y]=point(i*45,109);return `<text x="${x}" y="${y+4}" font-size="12" text-anchor="middle" fill="currentColor">${label}</text>`}).join("")}
    ${Array.from({length:36},(_,i)=>line(i*10,95,"var(--sp-line)",1)).join("")}
    ${kinds.map((k,i)=>{
      const [a,width]=sector(c[k]),r=84-i*18,color=colors[i];
      return `<circle cx="120" cy="120" r="${r}" fill="none" stroke="var(--sp-line)" stroke-width="12"/>
        <circle cx="120" cy="120" r="${r}" fill="none" stroke="${color}" stroke-width="12" pathLength="360"
        stroke-dasharray="${width} 360" transform="rotate(${a-90} 120 120)" opacity="${c[k].enabled?1:.4}"/>
        ${width<360?line(a+width/2,r,color):""}`;
    }).join("")}
    ${Number.isFinite(az)?line(az,94,"currentColor",2)+`<circle cx="${point(az,94)[0]}" cy="${point(az,94)[1]}" r="6" stroke="currentColor" fill="#ffca42"/>`:""}
    <circle cx="120" cy="120" r="5" fill="currentColor"/></svg>`;
}

export function wireSolar(p,root,data,changed,esc){
  const boxes=[...root.querySelectorAll("[data-solar]")], schema=p._config.solar_schema;
  if(!boxes.length)return;
  if(!schema?.defaults){
    for(const box of boxes)box.textContent=p.lang==="de"?
      "Sonnenschutzdaten fehlen. Bitte nach dem Update Home Assistant neu starten und das Panel neu laden.":
      "Solar settings are missing. Restart Home Assistant after updating and reload the panel.";
    return;
  }
  const scope=p._editing||p._draftGlobal,opts=p._editing?p._config.options:data;
  const de=p.lang==="de", t=(a,b)=>de?a:b, w=k=>word(p,k);
  const modes={legacy:t("Bisherige Steuerung","Legacy control"),v2:t("Sonnenschutz 2.0","Solar protection 2.0")};
  const choices={
    direction:{window:t("Fenster & Winkel","Facing & angle"),bounds:t("Von / bis","Start / end"),all:t("Alle Richtungen","All directions")},
    release:{previous:t("Vorherige Position","Previous position"),open:t("Ganz öffnen","Fully open"),custom:t("Eigene Position","Custom position"),hold:t("Position halten","Hold position"),auto:t("Reguläre Automatik","Regular automation")}
  };
  const options=(values,current)=>Object.entries(values).map(([v,n])=>`<option value="${esc(v)}" ${String(current)===v?"selected":""}>${esc(n)}</option>`).join("");
  const config=key=>resolve(schema,layers(data,opts,key));
  // Bulk edits change only the touched keys. Copy and reset intentionally replace the whole layer.
  const touched=scope.solarTouched??=new Set();
  scope.solarFor=id=>{
    const draft=data.solar_shutter;
    if(scope.replaceSolar)return draft;
    const value=structuredClone(p._config.shutters.find(s=>s.subentry_id===id)?.data.solar_shutter||{version:2});
    for(const path of touched){
      if(path==="mode"){value.mode=draft.mode;continue}
      const [k,f]=path.split(".");
      if(Object.hasOwn(draft[k]||{},f))(value[k]??={})[f]=draft[k][f];
      else if(value[k])delete value[k][f];
    }
    return value;
  };
  function refresh(box){
    const c=config(box.dataset.solar);
    const dial=box.querySelector(".solar-dial");
    if(!dial)return;
    const sun=p._hass.states["sun.sun"];
    const valid=sun&&!["unknown","unavailable"].includes(sun.state)&&Date.now()-Date.parse(sun.last_updated)<=900000;
    const {azimuth,elevation}=valid?sun.attributes:{};
    const svg=compass(p,c,azimuth);
    if(box.svg!==svg||!dial.firstChild){dial.innerHTML=svg;box.svg=svg}
    box.querySelector(".solar-now").textContent=angle(azimuth)+" · "+angle(elevation);
    const rows=[];
    if(p._editing)for(const s of Object.values(p._hass.states)){
      const a=s.attributes;
      if(a?.shutter_captain!=="shutter"||!scope.ids.includes(a.subentry_id))continue;
      rows.push([a.name||a.cover_entity,pct(a.position)+" → "+pct(a.solar?.target)],
        [w("manual"),a.manual||a.paused?t("Ja","Yes"):t("Nein","No")],...solarRows(p,a.solar));
    }
    const live=box.querySelector(".delay-live");
    const html=rows.map(([k,v])=>`<div><small>${esc(k)}</small><strong>${esc(v)}</strong></div>`).join("");
    if(live.last!==html){live.last=html;live.innerHTML=html}
    const alert=box.querySelector("[data-temperature]");
    if(alert)alert.hidden=!c.heat.enabled||!!c.heat.outdoor||!!c.heat.indoor;
  }
  function draw(box){
    const key=box.dataset.solar, name=key.slice(6), c=config(key);
    const local=JSON.parse(JSON.stringify(data[key]||{}));
    const parent=resolve(schema,layers(data,opts,key).slice(0,-1));
    if(p._editing){
      const section=root.querySelector('[data-section="sun"]');
      if(section)section.hidden=c.mode==="v2"&&(data.device_type||"shutter")==="shutter";
    }
    const inherited=t("Übernehmen","Inherit")+" · "+modes[parent.mode];
    const expanded=new Set([...box.querySelectorAll("details[open]")].map(el=>el.dataset.group));
    const select=(attr,values,current)=>`<span class="input"><select ${attr}>${options(values,current)}</select></span>`;
    const field=(k,f)=>{
      const v=c[k][f], path=k+"."+f, id=key+"-"+k+"-"+f;
      const domains=schema.domains[f], bounds=schema.limits[f], own=Object.hasOwn(local[k]||{},f);
      const attr=`id="${id}" data-sf="${path}"`;
      const input=choices[f]?select(attr,choices[f],v):typeof v==="boolean"?select(attr,{true:t("Ein","On"),false:w("disabled")},v):
        domains?`<div class="combo"><div class="input"><input ${attr} data-combo="${domains.join(",")}" autocomplete="off" placeholder="${w("disabled")}" value="${esc(v)}"><ha-icon class="combo-chev" icon="mdi:menu-down"></ha-icon></div><div class="combo-list" role="listbox"></div></div>`:
        `<span class="input"><input ${attr} value="${esc(v)}" ${bounds?`type="number" min="${bounds[0]}" max="${bounds[1]}" step="${["target","custom"].includes(f)?1:"any"}" required`:""}></span>`;
      return `<div class="solar-value"><label for="${id}">${w(f)}</label>${input}
      ${own?`<button type="button" class="chip" data-clear="${path}" aria-label="${w(f)} · ${t("Zurücksetzen","Reset")}">↶ ${t("Individuell","Custom")}</button>`:`<small>↳ ${w(c.sources[k][f]||"defaults")}</small>`}</div>`;
    };
    const grid=(k,keys)=>`<div class="day-grid">${keys.filter(Boolean).map(f=>field(k,f)).join("")}</div>`;
    function group(k,title,html){
      const id=k+title;
      return `<details data-group="${id}" ${expanded.has(id)?"open":""}><summary>${title}</summary>${html}</details>`;
    }
    function rule(k,i){
      const r=c[k], heat=!i;
      const headings=de?["Nord","Nordost","Ost","Südost","Süd","Südwest","West","Nordwest"]:["North","North-east","East","South-east","South","South-west","West","North-west"];
      const presets=Object.fromEntries(headings.map((n,j)=>[j*45,n]));
      presets.custom=t("Benutzerdefiniert","Custom");
      return `<section><b><ha-icon icon="mdi:${heat?"thermometer-high":"weather-sunny"}" style="color:${colors[i]}"></ha-icon> ${w(k)}</b>
        ${grid(k,["enabled","target"])}
        ${heat?`<div role="alert" data-temperature>${w("temperature")}</div>`:""}
        ${group(k,w("direction"),grid(k,["direction"])+(r.direction==="window"?`<label>${t("Fenster","Window")}${select(`data-preset="${k}"`,presets,r.facing%45===0?r.facing%360:"custom")}</label>`:"")+
          grid(k,[...(r.direction==="window"?["facing","width"]:r.direction==="bounds"?["start","end"]:[]),"low","high"]))}
        ${group(k,t("Sensoren","Sensors"),grid(k,[...(heat?["outdoor","outside","indoor","inside","temp_band"]:["presence"]),"lux","brightness","lux_band"]))}
        ${group(k,t("Wetter & Prognose","Weather & forecast"),grid(k,["radiation","irradiance","clouds","cloud_limit","weather","conditions","forecast",...(r.forecast?["forecast_temp","forecast_min","forecast_radiation","forecast_flux"]:[])]))}
        ${group(k,w("release"),grid(k,["release",r.release==="custom"&&"custom"]))}
        ${group(k,t("Erweitert","Advanced"),grid(k,["on_delay","off_delay","interval","max_age"]))}</section>`;
    }

    const leftovers=c.mode==="v2"&&p._editing?.mode==="edit"&&p._config.is_admin?
      legacyLeftovers(data,p._hass.states,p._config.shutter_defaults||{}):[];
    const copies=Object.fromEntries(p._config.shutters.filter(s=>(s.data.device_type||"shutter")==="shutter").map(s=>[s.subentry_id,s.title]));
    box.innerHTML=`<div class="day-head"><label>${w(name)} · ${t("Steuerung","Control mode")}${select("data-mode",{inherit:inherited,...modes},local.mode||"inherit")}</label>
      ${c.mode!=="v2"&&p._config.is_admin?`<button class="btn primary" type="button" data-start-solar>${t("Sonnenschutz 2.0 einrichten","Set up solar protection 2.0")}</button>`:""}
      <div class="chips"><button type="button" class="btn" data-reset>↶ ${t("Alle Abweichungen löschen","Clear all overrides")}</button>
      ${name==="shutter"?`<label>${t("Regeln kopieren von","Copy rules from")}${select("data-copy",{"":"—",...copies},"")}</label>`:""}</div></div>
      ${c.mode==="v2"?`<section class="solar-sky"><div class="solar-dial"></div><div>
      <b>${w("direction")} · <span class="solar-now"></span></b>
      <p>${t("Azimut und Höhe der Sonne. Grenze auswählen und auf den Kompass tippen oder Zahlen eingeben.","Solar azimuth and elevation. Choose a boundary and tap the compass or enter numbers below.")}</p>
      <label>${t("Grenze bearbeiten","Edit boundary")}${select("data-handle",Object.fromEntries(kinds.flatMap((k,i)=>["start","end"].map(f=>[k+"."+f,(i?"② ":"① ")+w(k)+" · "+w(f)]))),box.handle||"heat.start")}</label>
      <p>① ${w("heat")} · ${t("außen","outer")} &nbsp; ② ${w("glare")} · ${t("innen","inner")}</p>
      <b>${w("priority")}</b>
      <p>${t("Sicherheit, Handbetrieb und Schließzeiten haben Vorrang. Bei zwei Anforderungen gilt der kleinere Prozentwert.","Safety, manual control and closing times take priority. The lower of two requests wins.")}</p>
      </div></section>
      <div class="help">${t("Leere Sensorfelder schalten die jeweilige Prüfung aus. Die Temperaturprognose nutzt die globale Wettervorhersage.","Clear a sensor to disable its check. Temperature forecast uses the global forecast provider.")}</div>
      ${p._editing?`<div class="help">${t("Eigene Bedingungen des Rollladens gelten auch für Sonnenschutz 2.0.","The shutter's own conditions also apply to solar protection 2.0.")}</div>`:""}
      ${leftovers.length?`<div class="help">${t("Aus der bisherigen Steuerung sind noch Werte gespeichert. Zurücksetzen entfernt sie samt Bedingungen, deren Entitäten alle fehlen. Danach speichern.","Settings from the legacy control are still stored. Reset removes them, along with conditions whose entities are all missing. Save afterwards.")}
      <button type="button" class="btn" data-reset-legacy>↶ ${t("Alte Sonnenschutzwerte zurücksetzen","Reset legacy sun settings")}</button></div>`:""}
      <div class="solar-pair">${kinds.map(rule).join("")}</div><div class="delay-live" aria-live="polite"></div>`:
      `<div class="help">${t("Die bisherigen Sonnenschutzeinstellungen gelten weiter.","The existing sun protection settings remain in effect.")}</div>`}`;
    function save(value=local,rebuild=true){
      if(!p._config.is_admin)return;
      if(value!==local)scope.replaceSolar=true;
      data[key]={version:2,...value};
      changed.add(key);
      box.closest(".field").classList.add("changed");
      p._showSavebar(true);
      if(rebuild)draw(box);else refresh(box);
      if(name==="global")boxes.filter(b=>b!==box).forEach(draw);
    }
    const changeMode=mode=>{
      touched.add("mode");
      local.mode=mode;
      save();
      if(mode==="v2")box.querySelector('[data-sf="heat.enabled"]')?.focus({preventScroll:true});
    };
    box.querySelector("[data-mode]").onchange=e=>changeMode(e.target.value);
    const start=box.querySelector("[data-start-solar]");
    if(start)start.onclick=()=>{
      changeMode("v2");
      box.querySelector(".solar-pair")?.scrollIntoView({block:"start"});
    };
    box.querySelector("[data-reset]").onclick=()=>save({});
    const copy=box.querySelector("[data-copy]");
    if(copy)copy.onchange=()=>{
      const src=p._config.shutters.find(s=>s.subentry_id===copy.value);
      if(src){
        const {mode,heat,glare}=resolve(schema,layers(src.data,opts,"solar_shutter"));
        save({mode,heat,glare});
      }
    };
    if(c.mode!=="v2")return;
    const legacy=box.querySelector("[data-reset-legacy]");
    if(legacy)legacy.onclick=()=>{
      for(const k of legacyLeftovers(data,p._hass.states,p._config.shutter_defaults)){
        data[k]=structuredClone(p._config.shutter_defaults[k]);
        changed.add(k);
      }
      p._renderEditor();
      const section=root.querySelector('[data-section="solar"]');
      if(section){section.open=true;section.scrollIntoView({block:"start"});}
    };
    box.querySelector("[data-handle]").onchange=e=>box.handle=e.target.value;
    box.querySelector(".solar-dial").onclick=e=>{
      const rect=e.currentTarget.getBoundingClientRect();
      const [k,f]=(box.handle||"heat.start").split(".");
      const [a,width]=sector(c[k]);
      const value=wrap(Math.round(Math.atan2(e.clientX-rect.left-rect.width/2,rect.top+rect.height/2-e.clientY)*180/Math.PI));
      for(const field of ["direction","start","end"])touched.add(k+"."+field);
      local[k]={...local[k],direction:"bounds",start:a,end:wrap(a+width),[f]:value};
      if(width===360&&f==="start")local[k].end=360;
      save();
    };
    for(const el of box.querySelectorAll("[data-clear]"))el.onclick=()=>{
      const [k,f]=el.dataset.clear.split(".");
      touched.add(el.dataset.clear);delete local[k][f];save();
    };
    for(const el of box.querySelectorAll("[data-preset]"))el.onchange=()=>{
      const k=el.dataset.preset;
      if(el.value==="custom"){box.querySelector('[data-sf="'+k+'.facing"]').focus();return;}
      touched.add(k+".facing");local[k]={...local[k],facing:+el.value};save();
    };
    for(const el of box.querySelectorAll("[data-sf]")){
      const [k,f]=el.dataset.sf.split(".");
      if(el.dataset.combo)p._wireCombo(el,()=>[]);
      const update=()=>{
        touched.add(el.dataset.sf);
        (local[k]??={})[f]=el.type==="number"?el.valueAsNumber:typeof c[k][f]==="boolean"?el.value==="true":el.value.trim();
        save(local,el.tagName==="SELECT");
        if(el.isConnected&&el.tagName==="SELECT")return;
        if(el.tagName==="SELECT")box.querySelector('[data-sf="'+k+'.'+f+'"]')?.focus({preventScroll:true});
      };
      if(el.tagName==="SELECT")el.onchange=update;
      else {
        el.oninput=update;
        el.onchange=()=>{
          update();
          const holder=el.closest(".solar-value");
          const fresh=document.createElement("div");
          fresh.innerHTML=field(k,f);
          const reset=holder.querySelector(":scope > small");
          if(reset){
            const button=fresh.querySelector("button");
            button.onclick=()=>{delete local[k][f];save()};
            reset.replaceWith(button);
          }
          if(f==="facing")box.querySelector('[data-preset="'+k+'"]').value=el.valueAsNumber%45===0?el.valueAsNumber%360:"custom";
        };
      }
    }
    refresh(box);
  }
  boxes.forEach(draw);
  scope.refreshSolar=()=>boxes.forEach(refresh);
  scope.redrawSolar=()=>boxes.forEach(draw);
  scope.solarError=()=>{
    for(const box of boxes){
      const c=config(box.dataset.solar);
      if(box.querySelector("input:invalid")||kinds.some(k=>c[k].low>c[k].high))
        return t("Sonnenschutz – Wertebereiche und Sonnenhöhen prüfen.","Solar protection – check ranges and elevation limits.");
    }
  };
}
