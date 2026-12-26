import { manualText } from "./hand.js?v=4.13.0";
import { roomName } from "./rooms.js?v=4.13.0";
// Standalone panel section. No service is called by the simulator or the house view.
export async function cockpit(panel, root, esc, reasons, page, initialSid) {
  const de = panel.lang === "de";
  const t = (a,b) => de ? a : b;
  const why = {recent:t("Zuletzt gefahren","Recently moved"),master:t("Hauptschalter aus","Master off"), manual:t("Handbetrieb oder Pause","Manual or paused"),
    alarm:t("Alarm / Notfall","Alarm / emergency"),lock:t("Antrieb gesperrt","Drive locked"),frost:t("Frostsperre","Frost lock"),
    offline:t("Position unbekannt","Unknown position"),area:t("Bereich inaktiv","Area disabled"),disabled:t("Richtung deaktiviert","Direction disabled"),
    door:t("Aussperrschutz","Door protection"),summer:t("Sommersperre","Summer mode"),condition:t("Bedingung blockiert","Condition blocked")};
  const text = list => list.length ? list.map(x=>why[x]||x).join(" · ") : t("Keine aktuelle Sperre","No current block");
  const checks = {azimuth:t("Ausrichtung","Orientation"),sun_up:t("Sonnenhöhe","Sun elevation"),in_temp:t("Innen","Inside"),out_temp:t("Außen","Outside"),light:t("Helligkeit","Light"),month:t("Monat","Month"),forecast:t("Vorhersage","Forecast"),weather:t("Wetter","Weather"),conditions:t("Bedingungen","Conditions")};
  const chips = obj => Object.entries(obj||{}).filter(([k,v])=>checks[k]&&typeof v==="boolean").map(([k,v])=>`<span class="op-check">${v?"✓":"–"} ${checks[k]}</span>`).join("");
  const stamp = iso => new Date(iso).toLocaleString(panel.locale,{timeZone:panel._hass.config?.time_zone,weekday:"short",hour:"2-digit",minute:"2-digit"});
  let selected=initialSid||"", data, busy=false;
  const entry=panel._config?.entry_id;
  if(!panel._config?.is_admin){root.textContent=t("Für diese Ansicht ist ein Administratorkonto erforderlich.","This page requires an administrator account.");return}
  const rpc=(action,payload={})=>panel._hass.callWS({type:"shutter_captain/operations",entry_id:entry,action,data:payload});
  const btn=(act,name,cls="")=>`<button type="button" class="btn ${cls}" data-op="${act}">${name}</button>`;
  root.innerHTML=`<div class="ops"><div class="opbar"></div><div role="status" class="opmsg"></div><div class="opbody"></div></div>`;
  const scope=root.querySelector(".ops"), q=x=>scope.querySelector(x), msg=q(".opmsg"), body=q(".opbody");
  const errorText=e=>e?.message||e?.error?.message||t("Daten nicht verfügbar. Bitte Verbindung prüfen und aktualisieren.","Data unavailable. Check your connection and refresh.");
  const refresh=async()=>{
    q(".opbar").innerHTML=btn("refresh",t("Aktualisieren","Refresh"));
    data=await rpc(page===0?"dashboard":"read");
    if(scope.isConnected)render();
  };
  const field=(label,key,value,min,max)=>`<label>${label}<input type="number" name="${key}" value="${value}" min="${min}" max="${max}" required step="any"></label>`;
  const line=(left,right)=>`<div class="opline"><div>${left}</div><div>${right}</div></div>`;
  function diagnostics(rows) {
    const cfg=panel._config, opts=cfg.options||{};
    const windows={closed:t("Geschlossen","Closed"),open:t("Offen","Open"),tilted:t("Gekippt","Tilted"),unknown:t("Unbekannt","Unknown")};
    const report=(key,value)=>line(key,esc(String(value??"—")));
    const clock=v=>String(v||"—").slice(0,5);
    const pct=v=>v==null?"—":v+" %";
    const option=(k,v)=>panel._optionLabel(k,v)||"—";
    const name=id=>id?panel._friendly(id):t("Kein Sensor","No sensor");
    const detail=(x,index)=>{
      const d=cfg.shutters.find(s=>s.subentry_id===x.sid)?.data;
      if(!d)return "";
      const policy=x.policy||{}, sun=x.sun||{};
      const events=data.plan.filter(e=>e.sid===x.sid);
      const timed=dir=>{
        const up=dir==="up",key=dir+"_mode",mode=d[key]||"off";
        const stops=x[dir]||[],moves=events.filter(e=>e.direction===dir);
        const title=up?t("Öffnen","Open"):t("Schließen","Close");
        const enabled=!["off","manual"].includes(mode);
        let when=option(key,mode), source="";
        if(enabled){
          when=moves.map(e=>stamp(e.time)).join(" · ")||t("Keine Zeit in 24 h","No time in 24 h");
          source=mode==="sun"?(up?t("Sonnenaufgang","Sunrise"):t("Sonnenuntergang","Sunset")):option(key,mode);
          if(mode==="elevation")source+=" "+d.elevation+"°";
          if(mode==="brightness"){
            when=(up?"≥ "+opts.brightness_open:"≤ "+opts.brightness_close)+" lx";
            const span=up?clock(opts.brightness_open_from)+"–"+clock(opts.brightness_close_from)+" · "+t("Sonnenhöhe","Elevation")+" > −6°":t("ab ","from ")+clock(opts.brightness_close_from);
            source=name(opts.brightness_entity)+" · "+span+" · "+opts.brightness_delay+" min";
          }
          const level=up?(d.open2_enabled?d.open1_level:d.open_level):(d.intermediate?d.intermediate_level:d.close_level);
          source+=" · "+(d[up?"open_keep_height":"close_keep_height"]?t("Höhe halten","Keep height"):pct(level));
        }
        return `<div><small>${up?"↑":"↓"} ${title}</small><strong>${esc(when)}</strong>
          <small>${esc(source)}</small>${enabled&&stops.length?`<small class="blocked">${esc(text(stops))}</small>`:""}</div>`;
      };
      const extra=[];
      const add=(k,v)=>extra.push(report(k,v));
      if(x.solar)for(const [key,value] of panel._solarRows(x.solar))add(key,value);
      if(x.day_control)for(const [key,value] of panel._dayRows(x.day_control))add(key,value);
      if(x.close_delay)for(const [key,value] of panel._delayRows(x.close_delay,d))add(key,value);
      if(x.physical_area)add(t("Raum in Home Assistant","Home Assistant room"),panel._hass.areas?.[x.physical_area]?.name||x.physical_area);
      if(x.group)add(t("Steuergruppe","Control group"),option("area",x.group));
      const hasContact=d.window_entity||d.tilt_entity;
      const contact=hasContact?windows[panel._contactStatus(d.window_entity,d.tilt_entity)]:t("Nicht verknüpft","Not linked");
      if(hasContact){
        add(t("Kontakt","Contact"),name(hasContact)+" · "+option("window_action",d.window_action));
        add(t("Aussperrschutz","Lockout"),option("lockout",d.lockout));
        if(d.window_action!=="off")add(t("Offen / gekippt","Open / tilted"),pct(d.window_open_level)+" / "+pct(d.window_tilt_level));
      }
      const mode=d.sun_mode||"off";
      const triggers={in_out_temp:["in","out"],azimuth:["az"],all:["in","out","az"],out_temp_azimuth:["out","az"],out_temp:["out"],in_temp:["in"]}[mode]||[];
      const marker=k=>sun[k]===true?"✓ ":sun[k]===false?"✕ ":"? ";
      if(!x.solar&&mode!=="off"){
        add(t("Sonnenhöhe","Elevation"),marker("sun_up")+"≥ "+opts.sun_end_elevation+"°");
        if(triggers.includes("az")||x.pair)add(t("Ausrichtung","Orientation"),marker("azimuth")+d.azimuth+"° ± "+d.azimuth_range+"°");
        for(const k of ["in","out","light"]){
          const field=k==="light"?k:k+"_temp",unit=k==="light"?" lx":" °C";
          if(k==="light"?!d.light_entity:!triggers.includes(k))continue;
          const val=sun[k+"_value"];
          add(checks[field],marker(field)+(val==null?"—":val+unit)+" / ≥ "+d[field+"_setpoint"]+unit+" · "+name(d[field+"_entity"]));
        }
        if(d.sun_month_from!==1||d.sun_month_to!==12)add(checks.month,marker("month")+d.sun_month_from+"–"+d.sun_month_to);
        if(d.forecast_temp)add(checks.forecast,marker("forecast")+"≥ "+d.forecast_temp+" °C");
        if(d.weather_conditions?.length)add(checks.weather,marker("weather")+d.weather_conditions.map(v=>option("weather_conditions",v)).join(", "));
        if(d.sun_start_delay||d.sun_end_delay)add(t("Start / Ende","Start / end"),d.sun_start_delay+" / "+d.sun_end_delay+" min");
        if(d.keep_sun)add(t("Halten","Hold"),t("Bis abends","Until evening"));
        if(d.up_mode==="off")add(t("Ohne Öffnungszeit","No opening time"),t("Offene Position und geschlossener Kontakt erforderlich","Requires reported open position and closed contact"));
      }
      if(!x.solar&&d.heat_protection)add(t("Hitzeschutz","Heat protection"),"≥ "+d.heat_temp+" °C → "+pct(d.close_level));
      if(d.cond_mode&&d.cond_mode!=="off"){
        const rules=[1,2].filter(n=>d["cond"+n+"_entity"]).map(n=>{
          const k="cond"+n,op=d[k+"_op"];
          return name(d[k+"_entity"])+" "+option(k+"_op",op)+(["on","off"].includes(op)?"":" "+(d[k+"_value"]||""));
        });
        add(option("cond_mode",d.cond_mode),rules.join(d.cond_logic==="or"?t(" oder "," or "):t(" und "," and "))||"—");
      }
      if(d.close1_entity)add(t("Schließsignal","Closing signal"),name(d.close1_entity)+" · "+t("ab ","from ")+clock(d.close1_from));
      for(const k of ["open2","close2"]){
        if(!d[k+"_enabled"])continue;
        const up=k==="open2",items=[];
        if(d[k+"_lux"])items.push((up?"≥ ":"≤ ")+d[k+"_lux"]+" lx · "+d[k+"_lux_minutes"]+" min");
        if(d[k+"_entity"])items.push(name(d[k+"_entity"]));
        if(d[k+"_from"]&&clock(d[k+"_from"])!=="00:00")items.push(clock(d[k+"_from"]));
        add(up?t("Öffnen · Stufe 2","Open · stage 2"):t("Schließen · Stufe 2","Close · stage 2"),
          (items.join(d[k+"_logic"]==="or"?t(" oder "," or "):t(" und "," and "))||"—")+" → "+pct(up?d.open_level:d.close2_level));
      }
      if(d.late_close)add(t("Spätschließung","Late close"),clock(opts.late_close_time)+" · "+t("ohne Aussperrschutz","bypasses lockout"));
      if(d.intermediate)add(t("Ganz schließen","Fully close"),clock(opts.intermediate_close_time));
      if(d.summer_no_close)add(t("Sommermodus","Summer mode"),t("Abends nicht schließen","Skip evening close"));
      if(d.lock_entity)add(t("Antriebssperre","Drive lock"),name(d.lock_entity));
      if(d.privacy_entity)add(t("Sichtschutz","Privacy"),name(d.privacy_entity));
      if(policy.enabled)add(t("Lernregel","Learned rule"),String(Math.floor(policy.at/60)).padStart(2,"0")+":"+String(policy.at%60).padStart(2,"0")+" → "+pct(policy.level));
      if(policy.wake)add(t("Sanft öffnen","Gradual opening"),policy.wake+" min");
      if(policy.forecast)add(t("Prognose","Forecast"),"≥ "+policy.heat+" °C");
      if(policy.angle)add(t("Sonnenhöhe","Elevation"),t("Variable Beschattungshöhe","Adaptive shade position"));
      if(x.missing?.length)add(t("Fehlende Geräte","Missing devices"),x.missing.join(", "));
      if(policy.night)add(t("Nachtdämmung","Night insulation"),t("Bei Dunkelheit unter 15 °C","In darkness below 15 °C"));
      if(x.pair)add("Captain Connect",name(x.pair)+" · "+(x.climate?x.climate.temp+" °C → "+x.climate.target+" °C":t("Inaktiv","Inactive")));
      const last=data.events.find(e=>e.sid===x.sid&&e.kind==="sent");
      if(last)add(t("Letzter Befehl","Last command"),stamp(last.at)+" → "+pct(last.target));
      const editing=t("Einstellungen","Settings")+" · "+x.name;
      const shade=x.solar?(panel._solarSummary(x.solar)||t("Inaktiv","Inactive")):mode==="off"?t("Aus","Off"):option("sun_mode",mode)+" · "+pct(d.sun_level)+(!x.auto_sun?t(" · deaktiviert"," · disabled"):"");
      const open=expanded.has(x.sid)||(!body.firstElementChild&&initialSid===x.sid);
      return `<section class="drive" data-sid="${esc(x.sid)}" ${initialSid===x.sid?"data-selected":""}>
        <div class="drive-head"><h3>${esc(x.name)}</h3><b>${pct(x.position)}</b>
        <button type="button" class="btn icon" data-op="edit${index}" title="${esc(editing)}" aria-label="${esc(editing)}"><ha-icon icon="mdi:cog-outline"></ha-icon></button></div>
        <small>${esc(roomName(panel,x.cover))}</small>
        <div class="drive-times">${timed("up")}${timed("down")}</div>
        ${report(t("Kontakt","Contact"),contact)}${report(t("Sonnenschutz","Shading"),shade)}
        ${report(t("Letzter Grund","Last reason"),reasons[x.reason]||x.reason||"—")}${x.manual_info?report(t("Handbetrieb","Manual mode"),manualText(panel,x.manual_info)):""}
        <details ${open?"open":""}><summary>${t("Bedingungen & Einstellungen","Conditions & settings")}</summary>
        ${report(t("Öffnung / Schluss","Open / closed"),pct(d.open_level)+" / "+pct(d.close_level))}
        ${report("↑ "+t("Sperren","Blocks"),text(x.up))}${report("↓ "+t("Sperren","Blocks"),text(x.down))}
        ${extra.join("")}</details></section>`;
    };
    const expanded=new Set(Array.from(body.querySelectorAll("details[open]"),el=>el.closest("[data-sid]").dataset.sid));
    const cards=rows.map(detail);
    const focus=rows.findIndex(x=>x.sid===initialSid);
    if(focus>0)cards.unshift(...cards.splice(focus,1));
    return `<p class="drive-note">${t("Nächste 24 Stunden ab","Next 24 hours from")} ${stamp(data.now)} · ${t("Planzeiten inklusive Versatz. Sperren gelten jetzt. Letzte Sonnenprüfung · ✓ erfüllt, ✕ nicht erfüllt, ? unbekannt.","Times include offsets. Blocks apply now. Last solar check · ✓ met, ✕ unmet, ? unknown.")}</p><div class="drive-grid">${cards.join("")}</div>`;
  }
  function render(){
    const rows=data.rows, c=rows.find(x=>x.sid===selected)||rows[0];
    const empty=t("Keine Rollläden eingerichtet.","No shutters configured.");
    if(!c && page!==5){body.textContent=empty;return}
    if(c){selected=c.sid;if(scope.isConnected)panel._analysisSid=selected;}
    const select=()=>`<select aria-label="${t("Rollladen","Shutter")}" data-pick>${rows.map(x=>`<option value="${esc(x.sid)}" ${x.sid===selected?"selected":""}>${esc(x.name)}</option>`).join("")}</select>`;
    let html="";
    if(page===0){
      html=diagnostics(rows);
    }else if(page===1){
      html=`<section><h2>${t("Fahrplan ab","Schedule from")} ${stamp(data.now)}</h2><p>${t("Geplante Öffnungs- und Schließzeiten mit Staffelung und Zufallsversatz. Sperren zeigen den aktuellen Zustand. Sensorfahrten sind nicht vorhersagbar.","Timed opening and closing including stagger and random offsets. Blocks show current conditions. Sensor events are not predictable.")}</p>${data.plan.map(e=>line(`<b>${stamp(e.time)} · ${e.direction==="up"?"↑":"↓"} ${esc(e.name)}</b>`,esc(e.mode)+" · "+text(e.blocks))).join("")||t("Keine festen Fahrzeiten.","No timed moves.")}</section>`;
    }else if(page===2){
      html=`<section><h2>${t("Sonnenschutz testen","Test shading")}</h2><p>${t("Nur Berechnung für heute. Kontakte, Vorhersage und Zusatzbedingungen bleiben live. Keine Fahrt.","Today only. Live contacts, forecast and extra conditions. No movement.")}</p>${select()}
      <form class="opbar"><label>${t("Ortszeit","Local time")}<input type="time" name="time" value="13:00" required></label>
      ${field(t("Außen °C","Outside °C"),"outside",28,-80,65)}${field(t("Innen °C","Inside °C"),"inside",24,-20,70)}${field("Lux","lux",35000,0,200000)}${btn("simulate",t("Simulieren","Simulate"),"primary")}</form><div class="opresult" aria-live="polite"></div></section>`;
    }else if(page===3){
      html=`<section><h2>${t("Positionen speichern","Save positions")}</h2><input name="name" maxlength="60" placeholder="${t("Szenenname","Scene name")}" aria-label="${t("Szenenname","Scene name")}">
      ${rows.map((x,j)=>line(`<label><input type="checkbox" data-use="${j}"> ${esc(x.name)}</label>`,`<input type="number" aria-label="${esc(x.name)} %" data-pos="${j}" min="0" max="100" value="${x.position??100}"> %`)).join("")}
      ${btn("save",t("Szene speichern","Save scene"),"primary")}</section>
      <section><h2>${t("Szenen","Scenes")}</h2><p>${t("Ausführen bewegt echte Rollläden und aktiviert Handbetrieb. Gesperrte und manuell gehaltene Geräte werden übersprungen.","Running a scene moves real shutters into manual mode. Locked and manual devices are skipped.")}</p>
      ${Object.entries(data.scenes).map(([name,map],i)=>line(`<b>${esc(name)}</b><br>${Object.entries(map).map(([id,p])=>esc(rows.find(x=>x.sid===id)?.name||"—")+" "+p+" %").join(" · ")}`,btn("run"+i,t("Ausführen","Run"))+btn("delete"+i,t("Löschen","Delete")))).join("")}</section>`;
    }else if(page===4){
      html=`<section><h2>Captain Connect</h2><p>${t("Nur für gekoppelte Rollläden. In Heating Captain unter Einstellungen → Captain Connect aktivieren und am Rollladen einen Sonnenmodus einschalten. Bei Sonne vor dem Fenster unter 15 °C außen Heizwärme nutzen, ab 1 °C über Soll oder im Kühlbetrieb verschatten. Hitzeschutz hat Vorrang.","Enable under Heating Captain → Settings → Captain Connect and select a sun mode on the shutter. In direct sun, use solar gains below 15 °C outdoors and shade at 1 °C above target or during cooling. Heat protection takes priority.")}</p>
      ${rows.map((x,i)=>line(`<b>${esc(x.name)}</b><br>${x.climate?(x.climate.eco?"Eco · ":"")+x.climate.temp+" °C / "+x.climate.target+" °C · "+({gain:t("Sonnenwärme","Solar gain"),shade:t("Beschattung","Shade")}[x.decision]||t("Bereit","Ready")):x.pair?t("Inaktiv oder gesperrt","Inactive or blocked"):"—"}`,esc(x.pair || t("Nicht gekoppelt","Unpaired")))).join("")}</section>`;
    }else if(page===5){
      html=`<section><h2>${t("Letzte 250 Fahrbefehle und Prüfungen","Last 250 commands and checks")}</h2>${data.events.map(x=>line(stamp(x.at)+" · "+esc(x.name),esc(reasons[x.reason]||x.reason||"—")+" · "+x.target+" % · "+({sent:t("Gesendet","Sent"),retry:t("Wiederholt","Retry"),failed:t("Ziel verfehlt","Missed"),manual:t("Von Hand","By hand")}[x.kind]||"—"))).join("")||t("Noch keine Fahrbefehle.","No commands yet.")}</section>`;
    }else{
      html=`<section><h2>${t("Wartung seit Aktivierung","Maintenance since activation")}</h2><p>${t("Befehle sind keine bestätigten Motorfahrten. Fehlversuche setzen die Fahrtprüfung voraus.","Commands are not confirmed motor movements. Failure counts require position verification.")}</p>${rows.map(x=>line(`<b>${esc(x.name)}</b><br>${x.stats.last?stamp(x.stats.last):"—"}`,`${x.stats.sent||0} ${t("Befehle","commands")} · ${x.stats.retry||0} ${t("Wiederholungen","retries")} · ${x.stats.failed||0} ${t("Fehler","failures")}<br>${x.stats.runs||0} ${t("gemeldete Fahrten","reported runs")} · ${((x.stats.seconds||0)/60).toFixed(1)} min`)).join("")}</section>`;
    }
    body.innerHTML=html;
  }
  scope.onchange=e=>{if(e.target.matches("[data-pick]")){selected=e.target.value;render()}};
  scope.onsubmit=e=>e.preventDefault();
  scope.onclick=async e=>{
    const button=e.target.closest("[data-op]");
    if(!button||busy)return;
    const key=button.dataset.op, i=Number(key.match(/[0-9]+$/)?.[0]), row=data.rows[i];
    msg.textContent="";
    if(key.startsWith("edit")&&row&&panel._config?.is_admin){
      panel._analysisSid=row.sid;
      panel._setView("shutters");
      await panel._openEditor("edit",[row.sid],null,true);
      return;
    }
    busy=true;button.disabled=true;
    try{
      if(key==="simulate"){
        const f=q("form");if(!f.reportValidity())return;
        const r=await rpc("simulate",{sid:selected,...Object.fromEntries(new FormData(f))});
        q(".opresult").innerHTML=`<h3>${r.heat?t("Hitzeschutz","Heat protection"):r.shade?t("Beschattung angefordert","Shade requested"):t("Keine Beschattung","No shade")}</h3>Azimut ${r.az}° · ${t("Höhe","Elevation")} ${r.elevation}°<p>${text(r.blocks)} · ${r.auto?t("Sonnenautomatik an","Solar on"):t("Sonnenautomatik aus","Solar off")}</p><div class="opbar">${chips(r.checks)}</div>`;
        if(r.solar){
          const result=q(".opresult");
          const title=[r.heat&&t("Hitzeschutz","Heat protection"),r.shade&&t("Blendschutz","Glare protection")].filter(Boolean);
          if(title.length)result.querySelector("h3").textContent=title.join(" + ")+" → "+r.level+" %";
          result.querySelector(".opbar").innerHTML=panel._solarRows(r.solar).slice(1,-1).map(([k,v])=>line(esc(k),esc(v))).join("");
        }
        return;
      }
      if(key==="save"){
        const name=q("[name=name]").value.trim(),targets={};
        for(const box of scope.querySelectorAll("[data-use]:checked")){
          const j=box.dataset.use;targets[data.rows[j].sid]=q('[data-pos="'+j+'"]').valueAsNumber;
        }
        if(!name||!Object.keys(targets).length)throw Error(t("Name und Geräte auswählen.","Choose a name and devices."));
        if(Object.hasOwn(data.scenes,name)&&!confirm(t("Szene ersetzen?","Replace scene?")))return;
        await rpc("save",{name,targets});
      }
      if(key.startsWith("run")||key.startsWith("delete")){
        const name=Object.keys(data.scenes)[i];
        if(!confirm(name+" · "+button.textContent+"?"))return;
        const result=await rpc(key.startsWith("run")?"run":"delete",{name});
        if(result.result)msg.textContent=result.result.map(x=>x.name+" · "+(x.sent?t("Übernommen","Applied"):t("Übersprungen","Skipped"))).join(" / ");
      }
      await refresh();
      if(!msg.textContent)msg.textContent=t("Aktualisiert","Updated");
    }catch(error){msg.textContent=errorText(error)}
    finally{busy=false;button.disabled=false}
  };
  try{await refresh()}catch(e){msg.textContent=errorText(e)}
}
