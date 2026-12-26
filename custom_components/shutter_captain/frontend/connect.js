import {roomList} from "./rooms.js?v=4.13.0";
import {deviationsView,followView} from "./captain-deviations.js?v=4.13.0";

const switches={
  details:["Status, Fensterkontakt, Sperren und Zeitprofil teilen","Share status, contact, locks and schedule"],
  daylight:["Lux und Tageslichtschätzung teilen","Share lux and estimated daylight"],
  heating:["Heating Captain · gekoppeltes Thermostat lesen","Heating Captain · read paired thermostat"],
  lighting:["Light Captain · Lichtdaten und Empfehlungen lesen","Light Captain · read light and advice"],
  geometry:["3D Captain · Fenster und Grundriss lesen","3D Captain · read window and floor plan"],
  automatic:["Partnerempfehlungen automatisch ausführen","Act on partner advice automatically"],
  control:["Positionsbefehle über die Admin-API erlauben","Allow position commands via admin API"]
};

function words(t){
  return {heating:"Heating Captain",lighting:"Light Captain",geometry:"3D Captain",
    control:t("Positionsbefehl","Position command"),conflict:t("Widerspruch","Conflict"),hold:t("Haltezeit","Hold"),
    gain:t("Sonnenwärme","Solar gain"),shade:t("Beschattung","Shade"),night:t("Nachtschutz","Night insulation"),
    light_open:t("Licht · öffnen","Light · open"),light_close:t("Licht · schließen","Light · close"),
    light_shade:t("Licht · beschatten","Light · shade"),light_hold:t("Licht · halten","Light · hold"),
    shadow:t("Gebäudeschatten","Building shadow"),idle:t("Keine Anforderung","No request"),
    away_open:t("Verreist · öffnen","Travelling · open"),away_close:t("Verreist · schließen","Travelling · close"),
    local:t("Lokale Regel","Local rule"),heat:t("Hitzeschutz","Heat protection"),disabled:t("Automatik aus","Automatic disabled"),
    feedback:t("Keine sichere Position","No reliable feedback"),permission:t("Freigabe fehlt","Permission required"),
    blocked:t("Gesperrt","Blocked"),cancelled:t("Verworfen","Cancelled"),delay:t("Verzögert","Delayed"),
    sent:t("Gesendet","Sent"),reached:t("Im Zielbereich","Within target range"),
    manual:t("Handbetrieb","Manual"),door:t("Fenster oder Tür","Window or door"),lock:t("Sperre","Lock"),
    stale:t("Veraltet","Stale"),invalid:t("Ungültige Daten","Invalid data"),offline:"Offline",alarm:"Alarm",frost:"Frost",
    window:t("Fenster prüfen","Check window"),room:t("Raum prüfen","Check room"),missing:t("Keine Daten","No data"),
    legacy:t("Ältere API","Legacy API"),incompatible:t("Inkompatibel","Incompatible"),test:t("Testmodus","Test mode"),
    recent:t("Mindestabstand","Minimum interval"),master:t("Hauptschalter aus","Master disabled"),
    range:t("Außerhalb Fahrbereich","Outside travel limits"),privacy:t("Sichtschutz","Privacy"),busy:t("Fahrt läuft","Moving"),
    deviation:t("Abweichung zwischen den Plugins","Difference between the plugins"),paused:t("Heating Captain gibt gerade nichts frei","Heating Captain is holding"),
    area:t("Gruppenautomatik","Group automation"),condition:t("Bedingung","Condition"),summer:t("Sommersperre","Summer lock"),
    temperature:t("Ist","Actual"),target:t("Soll","Target"),demand:t("Heizen","Heating"),cooling:t("Kühlen","Cooling"),
    outdoor:t("Außen","Outside"),vacation:t("Verreist","Travelling"),mode:t("Betrieb","Mode"),action:t("Anforderung","Request"),
    level:t("Öffnung","Opening"),scene:t("Szene","Scene"),width:t("Breite","Width"),height:t("Höhe","Height"),
    area_size:t("Fläche","Area"),overhang:t("Überstand","Overhang"),obstruction:t("Verdeckung","Occlusion"),
    building_azimuth:t("Gebäudedrehung","Building rotation"),floor_area:t("Raumfläche","Floor area"),window_id:t("Fenster","Window")};
}

export function decision(result,t){
  const w=words(t),label=k=>w[k]||k;
  const requests=(result.requests||[]).map(([k,x])=>label(k)+(x==null?"":" "+x+" %"));
  const lines=[requests.join(" / ")||label(result.reason||"idle")];
  for(const [partner,issue] of Object.entries(result.errors||{}))lines.push(label(partner)+" · "+label(issue));
  if(result.blocks?.length)lines.push(result.blocks.map(label).join(" · "));
  if(result.solar)lines.push(result.solar.direction+"° · "+Math.round(result.solar.sunlit*100)+" % "+t("besonnt","sunlit")+
    (result.solar.lit_area==null?"":" · "+result.solar.lit_area+" m²"));
  if(result.outcome){
    if(result.level!=null)lines.push(result.level+" %");
    lines.push(label(result.outcome));
  }
  return lines.join(" — ");
}

function detail(b,index,t,esc,row,button){
  const w=words(t),p=b.policy||{},r=b.preview||{};
  const units={temperature:"°C",target:"°C",outdoor:"°C",demand:"%",cooling:"%",lux:"lx",overhang:"m",
    area:"m²",floor_area:"m²",level:"%",width:"m",height:"m",azimuth:"°",building_azimuth:"°",obstruction:"%",x:"%",y:"%",z:"m"};
  const enabled=Object.keys(switches).filter(k=>p[k]).map(k=>t(...switches[k]));
  const details=Object.entries(r.inputs||{}).map(([key,obj])=>row(w[key],Object.entries(obj).filter(([k])=>k!=="polygon").map(([k,v])=>
    esc((k==="area"?w.area_size:w[k]||k)+" "+(typeof v==="boolean"?(v?t("Ja","Yes"):t("Nein","No")):v)+(typeof v==="boolean"?"":units[k]||""))).join(" · "))).join("");
  const issues=Object.entries(r.errors||{}).map(([key,x])=>row(w[key],esc(w[x]||x))).join("");
  return `<details class="cc-detail"><summary>${t("Zuordnung und Anforderungen","Mapping and requests")} · ${esc(decision(r,t))}</summary>
    ${row(t("Geräteraum","Physical room"),esc(b.source.area_id||"—"))}
    ${row(t("Steuergruppe","Control group"),esc(b.group||"—"))}
    ${row(t("Zeitprofil auf / ab","Up / down schedule"),esc((b.up_profile||"—")+" / "+(b.down_profile||"—")))}
    ${row(t("Beschattungszone","Shade zone"),esc(p.zone||"—"))}
    ${row(t("Fenster-ID","Window ID"),esc(p.window_id||"—"))}
    ${row(t("Optionen","Options"),esc(enabled.join(" · ")||"—"))}
    ${details}${issues}
    ${b.active?`<div class="cc-sim">
      <label>${t("Uhrzeit","Time")}<input form="cc-simulation-only" type="time" value="12:00" required></label>
      <label>${t("Innen","Inside")} °C<input form="cc-simulation-only" type="number" step=".1" value="23" required></label>
      <label>${t("Außen","Outside")} °C<input form="cc-simulation-only" type="number" step=".1" value="25" required></label>
      <label>Lux<input form="cc-simulation-only" type="number" value="30000" required></label>
      ${button("ccsim:"+index,t("Simulieren · keine Fahrt","Simulate · no movement"))}
      <output aria-live="polite"></output></div>`:""}</details>`;
}

export function centralPlan(info,esc,t){
  const floors=new Map();
  for(const b of info?.bindings||[]){
    const g=b.preview?.inputs?.geometry;
    if(!g||!Number.isFinite(g.x)||!Number.isFinite(g.y))continue;
    const floor=b.floor_id||t("Ohne Etage","No floor");
    if(!floors.has(floor))floors.set(floor,[]);
    floors.get(floor).push([b,g]);
  }
  if(!floors.size)return t("Keine freigegebenen Fensterkoordinaten. Unter Captain Connect eine Fenster-ID verknüpfen.","No shared window coordinates. Link a window ID under Captain Connect.");
  return Array.from(floors,([floor,items])=>`<h3>${esc(floor)}</h3><svg viewBox="0 0 100 100" style="width:100%;max-height:420px;background:var(--sp-bg)">
    ${items.map(([,g])=>g.polygon?`<polygon points="${esc(g.polygon.map(pt=>pt.join(",")).join(" "))}" stroke="currentColor" stroke-width=".4" fill="none"/>`:"").join("")}
    ${items.map(([,g],i)=>`<circle cx="${Number(g.x)}" cy="${Number(g.y)}" r="3" fill="#d2a447"/><text x="${Number(g.x)}" y="${Number(g.y)+1}" font-size="3" text-anchor="middle">${i+1}</text>`).join("")}</svg>
    ${items.map(([b,g],i)=>`<p>${i+1} · ${esc(g.window_id)} · ${esc(b.source.entity_id)}</p>`).join("")}`).join("");
}

export function connectView(panel, info, esc, {row,group,button,t}) {
  const status={
    not_installed:t("Nicht installiert","Not installed"), not_loaded:t("Nicht geladen","Not loaded"),
    connected:t("Verbunden","Connected"),permission_required:t("Freigabe erforderlich","Permission required"),
    limited:t("Eingeschränkt kompatibel","Limited compatibility"), incompatible:t("Inkompatibel","Incompatible"),
    error:t("Kommunikationsfehler","Communication error")
  };
  if(!info?.manifest)return group("Captain Connect",status.error);
  const open=(info.deviations||[]).filter(d=>!d.accepted).length;
  const errors={
    invalid_response:t("Antwort ungültig oder Zugriff verweigert","Invalid response or permission denied"),
    stale:t("Veraltete Daten","Stale data"),partial:t("Einzelne Werte fehlen","Some values are missing"),unknown_area:t("Unbekannter Raum","Unknown room"),
    conflict:t("Abweichende Raumzuordnung","Room mismatch"),offline:t("Gerät offline","Device offline")
  };
  const names={heating_captain:"Heating Captain",light_captain:"Light Captain",captain_3d:"3D Captain",fab3d:"3D Captain"};
  const area=id=>esc(panel._hass.areas?.[id]?.name||id||t("Ohne Raum","No room"));
  const partners=info.partners.map(p=>{
    const title=esc(names[p.plugin_id]||p.plugin_id)+" · "+esc(p.plugin_version||"—")+" · API "+esc(p.connect_version||"—");
    return row(title,status[p.status]||status.error)+
      (p.error?row(t("Diagnose","Diagnostics"),errors[p.error]||status.error):"")+
      (p.capabilities.length?row(t("Funktionen","Capabilities"),esc(p.capabilities.join(", "))):"")+
      p.rooms.map(r=>row(area(r.area_id),esc(r.entities.join(", ")||"—"))).join("")+
      (p.last?row(t("Letzte Kommunikation","Last communication"),esc(new Date(p.last).toLocaleString(panel.locale))):"");
  }).join("");
  const grants=info.bindings.map((b,i)=>{
    const state=b.active?t("Freigegeben","Shared")+(b.share_temp?" · "+esc(b.temperature.entity_id):""):
      b.share?t("Pausiert · Zuordnung prüfen","Paused · check assignment"):t("Privat","Private");
    const location=area(b.area_id)+(b.floor_id?" · "+esc(panel._hass.floors?.[b.floor_id]?.name||b.floor_id):"");
    return row("<strong>"+esc(b.source.entity_id)+"</strong><br>"+location+
      (b.conflict?" · "+errors.conflict+" (HA · "+area(b.source.area_id)+")":"")+
      (!b.known?" · "+errors.unknown_area:"")+
      (b.quality==="unavailable"?" · "+errors.offline:b.quality==="stale"?" · "+errors.stale:"")+
      "<br>"+state+(b.confirmed?" · ✓":""),button("grant:"+i,t("Freigabe","Sharing")))+detail(b,i,t,esc,row,button);
  }).join("");
  return group(t("Abweichungen","Differences")+(open?" ("+open+")":""),deviationsView(info.deviations,{self:"shutter_captain",
      hass:panel._hass,en:t("de","en")==="en",esc,button:(signature,accept,label)=>button((accept?"ccaccept:":"ccreport:")+esc(signature),label)}))+
    (info.follow?group(t("Hausmodus","House mode"),followView(info.follow,{en:t("de","en")==="en",esc,
      about:t("Umgestellt werden nur die beiden Urlaubsschalter von Shutter Captain. „Urlaub zu Hause“: Du bist da, die Rollläden fahren nach den Zeiten für freie Tage. „Verreist“: Niemand ist da. Dann gelten zusätzlich die Urlaubsfahrten, wenn du sie unter Automatik → Regeln eingeschaltet hast.","Only the two holiday switches of Shutter Captain change. Holiday at home: you are there and the shutters use the times for days off. Travelling: nobody is there. Vacation moves then run as well if you switched them on under Automation → Rules."),
      actions:[["vacation:home",t("Urlaub zu Hause einschalten","Switch holiday at home on")],["vacation:on",t("Verreist einschalten","Switch travelling on")],["vacation:off",t("Beides ausschalten","Switch both off")]]})+
      button("ccfollow",t("Hausmodus speichern","Save house mode"),true)):"")+
    group("Captain Connect · Shutter Captain "+esc(info.manifest.plugin_version),
    row(t("Aktive Freigaben","Active sharing"),esc(info.manifest.capabilities.join(", ")||"—"))+
    "<p>"+t("Leserechte, Automatik und Positionsbefehle getrennt freigeben. Die bisherige Heizkopplung bleibt separat.",
            "Allow reading, automation and position commands separately. Existing heating links remain separate.")+"</p>"+grants)+
    group(t("Entscheidungsprotokoll","Decision log"),(info.decisions||[]).slice(0,25).map(d=>row(
      esc(new Date(d.at).toLocaleString(panel.locale)+" · "+(info.bindings.find(b=>b.sid===d.sid)?.source.entity_id||"—")),esc(decision(d,t)))).join("")||"—")+
    group(t("Partner und Diagnose","Partners and diagnostics"),partners);
}

export function grantDialog(panel,b,api,refresh,t) {
  const dialog=document.createElement("dialog");
  dialog.className="ha-room";
  dialog.innerHTML=`<form><h2></h2><label>${t("Raum nur für Connect","Room for Connect only")}<select></select></label>
    <label><input type="checkbox" style="display:inline;width:auto"> ${t("Rollladenstatus und Position freigeben","Share shutter state and position")}</label>
    <label><input type="checkbox" style="display:inline;width:auto"> <span></span></label>
    <small>${t("Speichern bestätigt die Zuordnung. Lesefreigaben gelten für alle lokalen Connect-Partner.","Saving confirms the assignment. All local Connect partners can read shared data.")}</small>
    <div class="cc-fields"></div>
    <p>${t("Automatik und Admin-Befehle können echte Fahrten auslösen. Heizdaten benötigen ein gekoppeltes Thermostat.","Automation and admin commands can move real shutters. Heating data requires a paired thermostat.")}</p>
    <div role="alert"></div><footer><button type="button" class="btn">${t("Abbrechen","Cancel")}</button>
    <button class="btn primary" type="submit">${t("Speichern","Save")}</button></footer></form>`;
  const q=s=>dialog.querySelector(s),select=q("select"),[share,temp]=dialog.querySelectorAll("input");
  q("h2").textContent=b.source.entity_id;
  select.add(new Option("Home Assistant · "+(panel._hass.areas?.[b.source.area_id]?.name||"—"),""));
  for(const a of roomList(panel))select.add(new Option(a.name,a.area_id));
  select.value=b.known?b.override||"":"";
  share.checked=b.active;temp.checked=b.share_temp;
  if(!b.source.entity_registry_id){
    share.disabled=true;
    q("[role=alert]").textContent=t("Freigabe erfordert einen registrierten Rollladen.","Sharing requires a registered shutter.");
  }
  q("span").textContent=t("Temperatur freigeben · ","Share temperature · ")+(b.temperature?.entity_id||"—");
  const fields=q(".cc-fields"),options=b.policy||{};
  for(const [k,de,en,kind,min,max] of [
    ["zone","Beschattungszone","Shade zone","text"],["window_id","3D-Fenster-ID","3D window ID","text"],
    ["hold","Mindesthaltezeit (Min.)","Minimum hold (min)","number",1,120],
    ["transmission","Lichtdurchlass bei offenem Rollladen (%)","Transmission when open (%)","number",0,100],
    ["tilt_span","Lamellenweg ab 0° (Grad)","Slat span from 0° (degrees)","number",1,180],
    ...Object.entries(switches).map(([k,labels])=>[k,...labels,"checkbox"])
  ]){
    const label=document.createElement("label"),input=document.createElement("input");
    input.type=kind;input.name=k;label.textContent=t(de,en);
    if(kind==="checkbox"){input.checked=!!options[k];label.prepend(input)}
    else{
      if(kind==="number"){input.min=min;input.max=max;input.step=k==="hold"?1:"any";input.required=k==="hold"}
      else{input.pattern="[a-zA-Z0-9._\\-]{0,80}";input.maxLength=80}
      input.value=options[k]??(k==="hold"?10:"");label.append(input);
    }
    fields.append(label);
  }
  const sync=()=>{
    for(const input of fields.querySelectorAll("input[type=checkbox]")){
      input.disabled=!share.checked;
      if(input.disabled)input.checked=false;
    }
    q("[name=window_id]").required=q("[name=geometry]").checked;
    temp.disabled=!share.checked||!b.temperature||(select.value||b.source.area_id)!==b.area_id;
    if(temp.disabled)temp.checked=false;
  };
  fields.onchange=share.onchange=sync;
  select.onchange=()=>{
    for(const el of fields.querySelectorAll("input[type=checkbox]"))el.checked=false;
    sync();
  };sync();
  let pending=false;
  q("button").onclick=()=>dialog.close();
  dialog.oncancel=e=>{if(pending)e.preventDefault()};
  dialog.onclose=()=>dialog.remove();
  q("form").onsubmit=async e=>{
    e.preventDefault();
    if(pending)return;
    pending=true;
    for(const el of dialog.querySelectorAll("button,input,select"))el.disabled=true;
    try{
      const policy=Object.fromEntries(Array.from(fields.querySelectorAll("input"),el=>[el.name,
        el.type==="checkbox"?el.checked:el.type==="number"?(el.value===""?null:el.valueAsNumber):el.value.trim()]));
      await api("connect_share",{sid:b.sid,source:b.source,override:select.value||null,share:share.checked,
        policy,temperature:temp.checked?b.temperature:null});
      dialog.close();
      await refresh();
    }catch{
      const message=t("Zuordnung prüfen und aktualisieren.","Check the assignment and refresh.");
      if(dialog.open)q("[role=alert]").textContent=message;else panel._toast(message,true);
    }finally{
      pending=false;
      for(const el of dialog.querySelectorAll("button,input,select"))el.disabled=false;
      share.disabled=!b.source.entity_registry_id;
      sync();
    }
  };
  panel.shadowRoot.append(dialog);
  dialog.showModal();
}
