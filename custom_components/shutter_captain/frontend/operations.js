// Standalone panel section. No service is called by the simulator or the house view.
export async function cockpit(panel, root, esc, reasons) {
  const de = panel.lang === "de";
  const t = (a,b) => de ? a : b;
  const labels = [t("Haus","House"),t("24 Stunden","24 hours"),"Simulator",t("Szenen","Scenes"),"Captain Connect",t("Protokoll","History"),t("Wartung","Maintenance")];
  const why = {recent:t("Zuletzt gefahren","Recently moved"),master:t("Hauptschalter aus","Master off"), manual:t("Handbetrieb oder Pause","Manual or paused"),
    alarm:t("Alarm / Notfall","Alarm / emergency"),lock:t("Antrieb gesperrt","Drive locked"),frost:t("Frostsperre","Frost lock"),
    offline:t("Position unbekannt","Unknown position"),area:t("Bereich inaktiv","Area disabled"),disabled:t("Richtung deaktiviert","Direction disabled"),
    door:t("Aussperrschutz","Door protection"),summer:t("Sommersperre","Summer mode"),condition:t("Bedingung blockiert","Condition blocked")};
  const text = list => list.length ? list.map(x=>why[x]||x).join(" · ") : t("Keine aktuelle Sperre","No current block");
  const checks = {azimuth:t("Ausrichtung","Orientation"),sun_up:t("Sonnenhöhe","Sun elevation"),in_temp:t("Innen","Inside"),out_temp:t("Außen","Outside"),light:t("Helligkeit","Light"),month:t("Monat","Month"),forecast:t("Vorhersage","Forecast"),weather:t("Wetter","Weather"),conditions:t("Bedingungen","Conditions")};
  const chips = obj => Object.entries(obj||{}).filter(([k,v])=>checks[k]&&typeof v==="boolean").map(([k,v])=>`<span class="op-check">${v?"✓":"–"} ${checks[k]}</span>`).join("");
  const stamp = iso => new Date(iso).toLocaleString(panel.locale,{weekday:"short",hour:"2-digit",minute:"2-digit"});
  let page=panel._scenePage?3:0, selected=panel._cockpitSid||"", data, busy=false;
  panel._cockpitSid="";panel._scenePage=false;
  const entry=panel._config?.entry_id;
  if(!panel._config?.is_admin){root.textContent=t("Für dieses Cockpit ist ein Administratorkonto erforderlich.","This cockpit requires an administrator account.");return}
  const rpc=(action,payload={})=>panel._hass.callWS({type:"shutter_captain/operations",entry_id:entry,action,data:payload});
  const btn=(act,name,cls="")=>`<button type="button" class="btn ${cls}" data-op="${act}">${name}</button>`;
  root.innerHTML=`<div class="ops"><div class="opbar"></div><div role="status" class="opmsg"></div><div class="opbody"></div></div>`;
  const scope=root.querySelector(".ops"), q=x=>scope.querySelector(x), msg=q(".opmsg"), body=q(".opbody");
  const refresh=async()=>{data=await rpc("read");render()};
  const field=(label,key,value,min,max)=>`<label>${label}<input type="number" name="${key}" value="${value}" min="${min}" max="${max}" required step="any"></label>`;
  const line=(left,right)=>`<div class="opline"><div>${left}</div><div>${right}</div></div>`;
  function render(){
    q(".opbar").innerHTML=labels.map((n,i)=>btn("tab"+i,n,page===i?"primary":"")).join("")+btn("refresh",t("Aktualisieren","Refresh"));
    const rows=data.rows, c=rows.find(x=>x.sid===selected)||rows[0];
    const empty=t("Keine Rollläden eingerichtet.","No shutters configured.");
    if(!c && page!==5){body.textContent=empty;return}
    if(c)selected=c.sid;
    const select=()=>`<select aria-label="${t("Rollladen","Shutter")}" data-pick>${rows.map(x=>`<option value="${esc(x.sid)}" ${x.sid===selected?"selected":""}>${esc(x.name)}</option>`).join("")}</select>`;
    const diagram=()=>`<div class="op-house">${rows.map((x,j)=>`<button type="button" data-op="pick${j}" aria-pressed="${x.sid===selected}"><span class="op-glass"><i style="height:${x.position==null?0:100-x.position}%"></i></span><b>${esc(x.name)}</b>${x.position==null?"—":x.position+" %"}</button>`).join("")}</div>`;
    let html="";
    if(page===0){
      const windows={closed:t("Geschlossen","Closed"),open:t("Offen","Open"),tilted:t("Gekippt","Tilted"),unknown:"?"};
      html=diagram()+`<section><h2>${esc(c.name)} · ${t("Diagnose","Diagnostics")}</h2>
      ${line(t("Kontakt","Contact"),windows[c.window]||"—")}
      ${line("↑ "+t("Öffnen","Open"),text(c.up))}${line("↓ "+t("Schließen","Close"),text(c.down))}
      ${line(t("Letzter Grund","Last reason"),esc(reasons[c.reason]||c.reason||"—"))}
      ${line(t("Sonnenschutz","Sun protection"),c.auto_sun?t("Aktiv","Active"):t("Aus","Off"))}
      <div class="opbar">${chips(c.sun)}</div></section>`;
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
      <section><h2>${labels[3]}</h2><p>${t("Ausführen bewegt echte Rollläden und aktiviert Handbetrieb. Gesperrte und manuell gehaltene Geräte werden übersprungen.","Running a scene moves real shutters into manual mode. Locked and manual devices are skipped.")}</p>
      ${Object.entries(data.scenes).map(([name,map],i)=>line(`<b>${esc(name)}</b><br>${Object.entries(map).map(([id,p])=>esc(rows.find(x=>x.sid===id)?.name||"—")+" "+p+" %").join(" · ")}`,btn("run"+i,t("Ausführen","Run"))+btn("delete"+i,t("Löschen","Delete")))).join("")}</section>`;
    }else if(page===4){
      const climates=Object.values(panel._hass.states).filter(x=>x.entity_id.startsWith("climate."));
      html=`<section><h2>Captain Connect</h2><p>${t("Nur für gekoppelte Rollläden. In Heating Captain unter Raumanalyse aktivieren und am Rollladen einen Sonnenmodus einschalten. Bei Sonne vor dem Fenster unter 15 °C außen Heizwärme nutzen, ab 1 °C über Soll oder im Kühlbetrieb verschatten. Hitzeschutz hat Vorrang.","Enable under Heating Captain room analysis and select a sun mode on the shutter. In direct sun, use solar gains below 15 °C outdoors and shade at 1 °C above target or during cooling. Heat protection takes priority.")}</p>
      ${rows.map((x,i)=>line(`<b>${esc(x.name)}</b><br>${x.climate?(x.climate.eco?"Eco · ":"")+x.climate.temp+" °C / "+x.climate.target+" °C · "+({gain:t("Sonnenwärme","Solar gain"),shade:t("Beschattung","Shade")}[x.decision]||t("Bereit","Ready")):x.pair?t("Inaktiv oder gesperrt","Inactive or blocked"):"—"}`,`<select data-pair="${i}" aria-label="${esc(x.name)}"><option value="">${t("Nicht gekoppelt","Unpaired")}</option>${climates.map(z=>`<option value="${esc(z.entity_id)}" ${x.pair===z.entity_id?"selected":""}>${esc(z.attributes.friendly_name||z.entity_id)}</option>`).join("")}</select>${btn("pair"+i,t("Speichern","Save"))}`)).join("")}</section>`;
    }else if(page===5){
      html=`<section><h2>${t("Letzte 250 Fahrbefehle und Prüfungen","Last 250 commands and checks")}</h2>${data.events.map(x=>line(stamp(x.at)+" · "+esc(x.name),esc(reasons[x.reason]||x.reason||"—")+" · "+x.target+" % · "+({sent:t("Gesendet","Sent"),retry:t("Wiederholt","Retry"),failed:t("Ziel verfehlt","Missed")}[x.kind]||"—"))).join("")||t("Noch keine Fahrbefehle.","No commands yet.")}</section>`;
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
    if(key.startsWith("tab")){page=i;render();return}
    if(key.startsWith("pick")){selected=row.sid;render();return}
    busy=true;button.disabled=true;
    try{
      if(key==="simulate"){
        const f=q("form");if(!f.reportValidity())return;
        const r=await rpc("simulate",{sid:selected,...Object.fromEntries(new FormData(f))});
        q(".opresult").innerHTML=`<h3>${r.heat?t("Hitzeschutz","Heat protection"):r.shade?t("Beschattung angefordert","Shade requested"):t("Keine Beschattung","No shade")}</h3>Azimut ${r.az}° · ${t("Höhe","Elevation")} ${r.elevation}°<p>${text(r.blocks)} · ${r.auto?t("Sonnenautomatik an","Solar on"):t("Sonnenautomatik aus","Solar off")}</p><div class="opbar">${chips(r.checks)}</div>`;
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
      if(key.startsWith("pair"))await rpc("pair",{sid:row.sid,entity:q('[data-pair="'+i+'"]').value});
      if(key.startsWith("run")||key.startsWith("delete")){
        const name=Object.keys(data.scenes)[i];
        if(!confirm(name+" · "+button.textContent+"?"))return;
        const result=await rpc(key.startsWith("run")?"run":"delete",{name});
        if(result.result)msg.textContent=result.result.map(x=>x.name+" · "+(x.sent?t("Übernommen","Applied"):t("Übersprungen","Skipped"))).join(" / ");
      }
      await refresh();
      if(!msg.textContent)msg.textContent=t("Aktualisiert","Updated");
    }catch(error){msg.textContent=error.message||String(error)}
    finally{busy=false;button.disabled=false}
  };
  try{await refresh()}catch(e){msg.textContent=e.message||String(e)}
}
