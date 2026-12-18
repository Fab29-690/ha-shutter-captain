import { connectView, grantDialog, centralPlan, decision } from "./connect.js?v=4.3.0";
import { coverRoom, roomName, roomList, editRoom } from "./rooms.js?v=4.2.0-rooms";
// The dashboard works entirely with Shutter Captain. Partner readings are optional.
const views = ["Favoriten","Räume","Automatik","Testlauf","Statistik","Wartung","Connect","Sicherung"];
const blocks = ["Favoriten","Szenen","Captain Connect","Hinweise","Protokoll"];
const clock = n => [Math.floor(n/60),n%60].map(v=>String(v).padStart(2,"0")).join(":");
const storage = panel => "sc4."+panel._config.entry_id+"."+panel._hass.user.id;
function preferences(panel) {
  try {return JSON.parse(localStorage.getItem(storage(panel)))||{}} catch {return {}}
}
export function startPage(panel) {
  const pref = preferences(panel);
  return panel._config?.is_admin && pref.start ? pref.tab ?? 0 : null;
}
export async function studio(panel,root,esc,page,requestedSid) {
  const de=panel.lang==="de", t=(a,b)=>de?a:b;
  if(!panel._config?.is_admin){root.textContent=t("Nur für Administratoren","Administrators only");return}
  const labels=de?views:["Favorites","Rooms","Automation","Dry run","Statistics","Maintenance","Connect","Backup"];
  const modules=de?blocks:["Favorites","Scenes","Captain Connect","Alerts","History"];
  const issues={missing:t("Entität fehlt","Entity missing"),offline:"Offline",failed:t("Ziel mehrfach verfehlt","Repeated missed targets"),slow:t("Vollfahrten über 18 % langsamer","Full trips over 18% slower")};
  const reasons={master:"Master",manual:t("Handbetrieb","Manual"),alarm:"Alarm",lock:t("Sperre","Lock"),frost:"Frost",offline:"Offline",area:t("Bereich","Area"),disabled:t("Deaktiviert","Disabled"),door:t("Kontakt","Contact"),summer:"Summer",condition:t("Bedingung","Condition"),privacy:t("Sichtschutz","Privacy"),heat:t("Hitzeschutz","Heat protection"),wake:t("Aufwachen","Wake up"),cinema:"TV",learned:t("Gelernt","Learned"),night:t("Dämmung","Insulation"),sun:t("Sonnenschutz","Shading"),away_open:t("Urlaub auf","Vacation open"),away_close:t("Urlaub zu","Vacation close"),scheduled_open:t("Öffnen","Open"),scheduled_close:t("Schließen","Close")};
  const api=(action,data={})=>panel._hass.callWS({type:"shutter_captain/operations",entry_id:panel._config.entry_id,action,data});
  const pref={floors:["EG","OG"],floor:0,points:{},order:[],hidden:[],modules:[0,1,2,3,4],columns:2,mode:0,tab:0,...preferences(panel)};
  const id=storage(panel);
  const persist=()=>localStorage.setItem(id,JSON.stringify(pref));
  let sid=requestedSid || pref.sid,report=[],period=1,data,busy=false,editing=false,dirty=false;
  panel._canLeave = () => !dirty || confirm(t("Ungespeicherte Eingaben verwerfen?","Discard unsaved changes?"));
  root.innerHTML=`<div class="ops sc4"><div class="opbar"></div><div class="opmsg" role="status"></div><div class="scbody"></div></div>`;
  const host=root.querySelector(".sc4"),q=s=>host.querySelector(s),msg=q(".opmsg"),body=q(".scbody");
  const button=(key,label,on=false)=>`<button type="button" class="btn ${on?'primary':''}" data-do="${key}">${label}</button>`;
  const row=(a,b)=>`<div class="opline"><div>${a}</div><div>${b}</div></div>`;
  const group=(title,html)=>`<section><h3>${title}</h3>${html}</section>`;
  const bar=html=>`<div class="opbar">${html}</div>`;
  const check=(key,label,v)=>`<label><input type="checkbox" name="${key}" ${v?"checked":""}> ${label}</label>`;
  const num=(key,label,v,min,max)=>row(`<label for="sc-${key}">${label}</label>`,`<input id="sc-${key}" type="number" required name="${key}" min="${min}" max="${max}" value="${v}">`);
  const select=(key,opts,value)=>`<select aria-label="${key==="ha-room"?t("Raum in Home Assistant","Home Assistant room"):key}" name="${key}">${opts.map(([k,v])=>`<option value="${esc(k)}" ${k===value?"selected":""}>${esc(v)}</option>`).join("")}</select>`;
  const file=(key,accept,label)=>`<label>${label}<input type="file" data-file="${key}" accept="${accept}"></label>`;
  const entityOpts=(filter,cur)=>[["","—"],...Object.keys(panel._hass.states).filter(k=>filter.test(k)).map(k=>[k,k]),...(cur&&!panel._hass.states[cur]?[[cur,cur+" · offline"]]:[])];
  const ordered=()=>[...data.rows].sort((a,b)=>rank(a)-rank(b));
  const rank=c=>pref.order.includes(c.sid)?pref.order.indexOf(c.sid):9999;
  const current=()=>data.rows.find(x=>x.sid===sid)||data.rows[0];
  const picker=()=>select("room",ordered().map(x=>[x.sid,x.name]),sid);
  const grid=html=>`<div class="scgrid ${pref.columns===1?'one':''}">${html}</div>`;
  let roomFilter="*";
  function room(x,n){
    const pic=localStorage.getItem(id+".pic."+x.sid);
    const image=pref.mode===0&&pic?.startsWith("data:image/jpeg;base64,")?`<img alt="" src="${esc(pic)}">`:"";
    return group(esc(x.name),dimText(esc(roomName(panel,x.cover)))+image+row(`<strong data-live="${esc(x.sid)}">${x.position??"—"} %</strong>`,esc(issues[x.issue]||(de?({open:"Offen",closed:"Geschlossen",unknown:"Unbekannt",tilted:"Gekippt"}[x.window]||"—"):x.window)))+
      `<div class="track"><div style="width:${x.position??0}%"></div></div>`+
      bar(button("move:"+n+":0",t("Zu","Close"))+button("move:"+n+":50","50 %")+button("move:"+n+":100",t("Auf","Open")))+
      bar(button("assign:"+n,t("Raum zuordnen","Assign room"))+button("device:"+n,t("Diagnose","Diagnostics"))+button("policy:"+n,t("Regeln","Rules"))+
      (editing?button("front:"+n,t("Nach vorn","Move first")):""))+
      (editing?file("photo:"+n,"image/png,image/jpeg,image/webp",t("Raumbild","Room picture"))+button("clear:"+n,t("Bild entfernen","Remove image")):""));
  }
  function climate(x){
    const a=x.energy;
    return row(esc(x.name)+(x.pair?" → "+esc(x.pair):""),a?`${a.temp??"—"}° → ${a.target??"—"}° · ${a.load==null?"—":Math.round(a.load)} min`:x.pair?t("Keine Freigabe oder offline","Unavailable or not shared"):"—");
  }
  function connectionStatus(){
    const c=data.connections;
    const state=!data.partner?t("Heating Captain nicht geladen","Heating Captain not loaded"):
      !data.sharing?t("Keine bestätigte Freigabe","No confirmed sharing"):c?.test?t("Testmodus","Test mode"):
      c?.active===false?t("Automatik aus","Automation off"):
      c?.links?.length?t("Verbunden","Connected"):t("Keine Zuordnung","No pairing");
    return row(state,String(c?.links?.length||0)+t(" Zuordnungen"," pairings"));
  }
  function dashboard(){
    const items=[
      ()=>picker()+(current()?room(current(),ordered().indexOf(current())):""),
      ()=>Object.keys(data.scenes).map((name,i)=>row(esc(name),button("scene:"+i,t("Ausführen","Run")))).join("")+button("scenes",t("Szenen bearbeiten","Edit scenes")),
      ()=>connectionStatus()+button("connect",t("Details","Details")),
      ()=>ordered().filter(x=>x.issue||x.missing.length).map(x=>row(esc(x.name),esc(issues[x.issue]||x.missing.join(", ")))).join("")||t("Keine Auffälligkeiten","No issues"),
      ()=>data.events.slice(0,6).map(e=>row(esc(e.name),new Date(e.at).toLocaleTimeString()+" · "+e.target+" % · "+esc(e.kind))).join("")||"—"];
    return bar(button("edit",editing?t("Fertig","Done"):t("Anpassen","Customize"),editing)+button("cols",pref.columns===1?"▥ 2":"▯ 1")+button("wall",t("Wandtablet","Wall display")))+
      (editing?bar(modules.map((m,i)=>button("hide:"+i,m,!pref.hidden.includes(i))).join("")):"")+
      grid(pref.modules.filter(i=>!pref.hidden.includes(i)).map(i=>group(modules[i],(editing?button("first:"+i,t("Nach oben","Move first")):"")+items[i]())).join(""));
  }
  function policy(x){
    const g=data.settings,p=x?.policy,a=x?.suggestion;
    const play=entityOpts(/^(media_player|input_boolean|binary_sensor|switch)\./,g.player);
    return grid(group(t("Für alle Rollläden","All shutters"),check("learn",t("Manuelle Positionen lernen · 7 Tage lokal","Learn manual positions · 7 days locally"),g.learn)+
      num("threshold",t("Mindestzahl gleicher Tage","Minimum matching days"),g.threshold,2,7)+
      check("holiday",t("Urlaub · variable Fahrzeiten und optionale Heizkopplung","Vacation · varied times and optional heating link"),g.holiday)+
      row(t("TV oder Beamer","TV or projector"),select("player",play,g.player))+
      row(t("Szene bei Wiedergabe","Playback scene"),select("cinema",[["","—"],...Object.keys(data.scenes).map(k=>[k,k])],g.cinema))+
      check("test",t("Neue Regeln pausieren · bestehende Zeitpläne bleiben aktiv","Pause new rules · existing schedules stay active"),g.test)+
      `<small>${t("Vorrang haben Sperren, dann TV, Urlaub, bestätigte Zeit, Aufwachen und Nacht. Testlauf sendet keine Befehle.","Locks first, then TV, vacation, accepted time, wake and night. Dry runs never send commands.")}</small>`)+
      (p?group(picker(),(a?row(clock(a.at)+" · "+a.level+" % · "+a.days+t(" Tage"," days"),button("accept",t("Übernehmen","Accept"),true)+button("dismiss",t("Ablehnen","Dismiss"))):t("Kein neuer Lernvorschlag","No new suggestion"))+
      check("enabled",t("Tägliche Regel aktiv","Daily rule active"),p.enabled)+
      row(t("Uhrzeit","Time"),`<input aria-label="Time" type="time" required name="at" value="${clock(p.at)}">`)+num("level",t("Öffnung %","Open %"),p.level,0,100)+
      num("wake",t("Sanft öffnen ab Morgenfahrt · Minuten, 0 aus","Gradual opening from morning schedule · minutes, 0 off"),p.wake,0,90)+
      check("angle",t("Höhe nach Sonnenstand","Height by solar elevation"),p.angle)+check("forecast",t("Vorausschauend verschatten","Forecast shading"),p.forecast)+
      num("heat",t("Tagesmaximum ab °C","Daily maximum from °C"),p.heat,15,50)+
      check("night",t("Mit Heating Captain nachts unter 15 °C schließen","Close at night below 15 °C with Heating Captain"),p.night)+
      `<small>${t("Sonnenmodus und Wetterquelle in Einstellungen konfigurieren. Zweite Öffnungsstufe hat Vorrang.","Configure sun mode and weather source first. A configured second opening stage takes priority.")}</small>`):""))+button("save",t("Regeln speichern","Save rules"),true);
  }
  let inputs={time:"13:00",outside:28,inside:24,lux:30000,movie:false,vacation:false};
  function dry(){
    return group(t("Simulation für heute · keine Fahrbefehle","Today’s simulation · no commands"),bar(`<input aria-label="Time" required type="time" name="time" value="${inputs.time}">`+check("movie","TV",inputs.movie)+check("vacation",t("Urlaub","Vacation"),inputs.vacation))+
      num("outside",t("Außen °C","Outside °C"),inputs.outside,-80,65)+num("inside",t("Innen °C","Inside °C"),inputs.inside,-20,70)+num("lux","Lux",inputs.lux,0,200000)+button("simulate",t("Alle Rollläden prüfen","Check all shutters"),true)+
      report.map(r=>row(esc(data.rows.find(x=>x.sid===r.sid)?.name||"—")+(r.conflict?" · "+t("Konflikt","Conflict"):""),(r.choices.map(([a,v])=>esc(reasons[a]||a)+" "+v+" %").join(" / ")||"—")+" "+esc(r.blocked.map(k=>reasons[k]||k).join(", ")))).join("")+
      `<small>${t("Aktuelle Kontakte und Wetterdaten. Bei Konflikten steht der erste Vorschlag vorn. Zeitplanfahrten werden für die gewählte Minute angezeigt.","Live contacts and weather. Highest priority first. Scheduled moves are shown for the selected minute.")}</small>`);
  }
  function stats(){
    let total=0,runs=0;
    const rows=ordered().map(x=>{
      const a=x.days[period],kwh=a.seconds*x.policy.watts/3600000;
      total+=kwh;runs+=a.runs;
      return group(esc(x.name),row(t("Fahrten / Befehle","Trips / commands"),a.runs+" / "+a.sent)+row(t("Motorlaufzeit","Runtime"),(a.seconds/3600).toFixed(2)+" h")+row(t("Manuell / Fehler","Manual / failures"),a.manual+" / "+a.failed)+row(t("Beschattet","Shaded"),a.shade+" min")+row(t("Strom geschätzt","Estimated electricity"),kwh.toFixed(3)+" kWh · "+(kwh*data.settings.price/100).toFixed(2)+" €"));
    });
    return bar((de?["Heute","7 Tage","30 Tage","365 Tage"]:["Today","7 days","30 days","365 days"]).map((n,i)=>button("period:"+i,n,period===i)).join(""))+
      group(runs+t(" Fahrten"," trips"),`<strong>${total.toFixed(3)} kWh · ${(total*data.settings.price/100).toFixed(2)} €</strong><br>${t("Nur gemeldete Motorlaufzeit × eingestellte Leistung. Fehlende Bewegungsmeldungen werden nicht geschätzt.","Only reported motion times × configured power. Missing movements are excluded.")}`)+grid(rows.join(""))+
      group(t("Berechnung","Calculation"),picker()+num("price","ct/kWh",data.settings.price,0,999)+(current()?num("watts","W",current().policy.watts,1,3000):"")+button("save",t("Speichern","Save"),true));
  }
  function maintenance(){
    const g=data.settings,services=Object.keys(panel._hass.services.notify||{}).map(k=>["notify."+k,k]);
    return group(t("Diagnose","Diagnostics"),ordered().map((x,i)=>row(esc(x.name)+"<br>"+esc(x.missing.join(", ")),esc(issues[x.issue]||"OK")+" · "+(x.stats.failed||0)+" "+t("Fehler","failures")+button("device:"+i,t("Prüfen","Check")))).join("")+
      `<small>${t("Laufzeitprüfung ab acht vollständigen Fahrten. Die letzten drei werden mit den vorherigen verglichen.","After eight full trips the latest three are compared with earlier runs.")}</small>`)+
      group(t("Meldungen","Notifications"),check("reminder",t("Monatliche Erinnerung und Hinweise in Home Assistant","Monthly reminder and Home Assistant alerts"),g.reminder)+row("Push",select("notify",[["","—"],...services],g.notify))+button("save",t("Speichern","Save"),true));
  }
  function matchesFor(c){
    if(!data.settings.connect_match || !c || c.pair)return [];
    const h=panel._hass, area=coverRoom(h,c.cover);
    return Object.entries(data.rooms||{}).filter(([id,a])=>area && area===a && h.states[id]
      && !["unknown","unavailable"].includes(h.states[id].state)).map(([id])=>id);
  }
  function connect(){
    const x=current(), choices=entityOpts(/^climate\./,x?.pair);
    const proposed=ordered().map((c,i)=>{
      const ids=matchesFor(c);
      if(!ids.length)return "";
      return row(esc(c.name),ids.length===1 ? button("match:"+i,esc(ids[0])+" · "+t("Koppeln","Pair")) :
        t("Mehrere Thermostate – bitte einzeln auswählen","Multiple thermostats – please select manually"));
    }).join("");
    const g=data.settings, f=x?.outlook;
    const weather=f?.low!=null ? f.low+"–"+f.high+" °C · "+
      (f.sun_in!=null?t("Sonne in ","Sun in ")+f.sun_in+" min":t("Keine direkte Sonne erwartet","No direct sun expected")) :
      t("Keine aktuelle Stundenprognose. Wetter-Entität prüfen oder aktualisieren.","No hourly data. Check weather entity or refresh.");
    const a=ordered().reduce((n,c)=>n+c.days[0].gain,0),b=ordered().reduce((n,c)=>n+c.days[0].night,0);
    const heat=(a*.2+b*.02)/60;
    const c=data.connections;
    const forecast={off:t("Aus","Off"),missing:t("Wetter-Entität fehlt oder offline","Weather entity missing or offline"),
      stale:t("Veraltet","Stale"),empty:t("Keine Stundenwerte","No hourly readings"),ok:t("Aktuell","Current")};
    const diagnostics=connectionStatus()+row(t("Stundenprognose","Hourly forecast"),
      (forecast[c?.forecast]||"—")+(c?.age!=null && ["ok","stale"].includes(c.forecast)?" · "+c.age+" min":""))+
      (c?.links||[]).filter(l=>!l.online).map(l=>row(esc(l.cover+" → "+l.thermostat),t("Gerät fehlt oder offline","Device missing or offline"))).join("")+
      ordered().filter(x=>x.pair&&x.missing?.length).map(x=>row(esc(x.name),esc(x.missing.join(", ")))).join("");
    return connectView(panel,data.connect3,esc,{row,group,button,t})+
      group("Captain Connect 2 · "+(data.partner?t("Partner verfügbar","Partner available"):t("Eigenständiger Betrieb","Standalone mode")),
      diagnostics+`<p>${t("Optional in Heating Captain unter Captain Connect freigeben. Urlaub muss auf beiden Seiten aktiviert sein. Die Heizregelung bleibt bei Heating Captain.","Optionally enable in Heating Captain → Captain Connect. Vacation sharing needs both switches. Heating Captain controls the heating.")}</p>`+
      check("connect_weather",t("Stundenprognose gemeinsam nutzen","Use shared hourly forecast"),g.connect_weather)+
      dimText(t("Gekoppelte Fenster bei Sonne ab 28 °C Prognose früher beschatten, bis 5 °C Wärme nutzen. Heizabsenkung separat in Heating Captain.","Paired windows can shade sooner at forecast highs of 28 °C and capture heat at lows of 5 °C. Enable heating setback separately."))+
      check("connect_match",t("Raumzuordnung vorschlagen","Suggest room pairings"),g.connect_match)+
      bar(button("save",t("Optionen speichern","Save options"),true))+
      (g.connect_match?group(t("Gleicher Raum","Same room"),proposed||dimText(t("Keine neuen Treffer. Freigabe und Räume prüfen.","No new matches. Check sharing and rooms."))):"")+
      (x?picker()+(g.connect_weather?row(t("Nächste 3 Stunden","Next 3 hours"),esc(weather)):"")+
      row("Thermostat",select("pair",choices,x.pair))+bar(button("pair",t("Zuordnung speichern","Save pairing"),true)):"")+
      row(t("Urlaubsschalter","Vacation switch"),button("vacation",data.vacation?t("Ausschalten","Disable"):t("Einschalten","Enable")))+
      dimText(t("Urlaub effektiv","Effective vacation")+" · "+(data.away?"✓":"—")))+
      group(t("Raumtemperatur → Soll · Heizlast heute","Room → target · load today"),ordered().map(climate).join(""))+
      group(t("Wärmemodell heute","Today’s thermal model"),row(t("Sonnengewinn","Solar gain"),a+" min")+row(t("Nachtdämmung","Night insulation"),b+" min")+
      `<strong>≈ ${heat.toFixed(2)} kWh · ${(heat*data.settings.tariff/100).toFixed(2)} €</strong>`+
      dimText(t("Modell je Fenster mit 200 W Sonnengewinn und 20 W vermiedenem Wärmeverlust. Keine gemessene Einsparung.","Model per window assuming 200 W solar gain and 20 W avoided losses. Not measured savings."))+
      num("tariff",t("Wärmepreis ct/kWh","Heat price ct/kWh"),data.settings.tariff,0,999)+button("save",t("Speichern","Save")));
  }
  const dimText=v=>`<p class="scdim">${v}</p>`;
  function backup(){
    return group(t("Sicherungen","Backups"),check("backup",t("Vor Konfigurationsänderungen sichern","Back up before changes"),data.settings.backup)+button("save",t("Speichern","Save"))+
      bar(button("backup",t("Jetzt sichern","Back up now"))+button("export","JSON export")+(data.saved?button("restore",t("Letzte Sicherung einspielen","Restore last backup")):""))+
      file("import",".json","JSON import")+dimText(t("Für dieselbe Installation und Gerätezuordnung. Enthält Regeln, Szenen, Kopplungen und Einstellungen. Lokale Bilder und Verlauf bleiben getrennt.","Same installation and devices only. Includes rules, scenes, pairs and settings. Device images and history are separate.")))+
      group(t("Dieses Gerät","This device"),check("start",t("Eigene Startseite verwenden","Use custom start page"),pref.start)+select("startTab",labels.map((n,i)=>[i,n]),pref.tab)+button("home",t("Startseite speichern","Save start page")));
  }
  let central=false;
  function floorPlan(){
    const n=pref.floor,src=localStorage.getItem(id+".floor."+n);
    const tabs=pref.floors.map((name,i)=>button("floor:"+i,esc(name),i===n)).join("");
    const sun=panel._hass.states["sun.sun"]?.attributes;
    const markers=ordered().map((x,i)=>{
      const p=pref.points[x.sid];
      if(!p||p.floor!==n)return "";
      return `<button type="button" class="scpin btn" data-do="pin:${i}" style="left:${Number(p.x)}%;top:${Number(p.y)}%;touch-action:${editing?"none":"auto"}" aria-label="${esc(x.name)}">${i+1} · ${x.position??"—"}%</button>`;
    }).join("");
    if(central)return group("3D Captain",bar(button("central",t("Lokaler Grundriss","Local floor plan")))+centralPlan(data.connect3,esc,t));
    return group(t("Grundriss","Floor plan"),bar(button("central","3D Captain")+tabs+(editing?button("newfloor","+ "+t("Etage","Floor")):""))+
      (editing?file("floor","image/png,image/jpeg,image/webp",t("Grundriss auf diesem Gerät","Floor plan on this device"))+picker()+
        bar(button("place",t("Hier platzieren","Place here"))+button("unplace",t("Entfernen","Remove")))+
        dimText(t("Markierung ziehen oder mit Pfeiltasten verschieben.","Drag a marker or use the arrow keys.")):"")+
      (src?.startsWith("data:image/jpeg;base64,")?`<div class="scplan"><img src="${esc(src)}" alt="${esc(pref.floors[n])}">${markers}</div>`:dimText(t("Unter Sortieren & Bilder einen Grundriss auswählen.","Choose an image under Order & pictures.")))+
      (sun?dimText(t("Sonnenstand","Sun position")+" · "+Math.round(sun.azimuth)+"° / "+Math.round(sun.elevation)+"°"):"")+
      ordered().map((x,i)=>pref.points[x.sid]?.floor===n?row(button("device:"+i,(i+1)+" · "+esc(x.name)),esc(x.window)+" · "+(x.position??"—")+" %"):"").join(""));
  }
  let drag=null,skip=false;
  function place(el,x,y){
    const c=ordered()[Number(el.dataset.do.split(":")[1])];
    const a=pref.points[c.sid];
    a.x=Math.max(0,Math.min(100,x));a.y=Math.max(0,Math.min(100,y));
    el.style.left=a.x+"%";el.style.top=a.y+"%";
  }
  host.onpointerdown=e=>{
    skip=false;
    const el=e.target.closest(".scpin");if(!editing||!el)return;
    drag={el,r:el.parentNode.getBoundingClientRect(),x:e.clientX,y:e.clientY};
    el.setPointerCapture(e.pointerId);
  };
  host.onpointermove=e=>{
    if(!drag||Math.hypot(drag.x-e.clientX,drag.y-e.clientY)<4)return;
    skip=true;const {r,el}=drag;
    place(el,100*(e.clientX-r.left)/r.width,100*(e.clientY-r.top)/r.height);
  };
  host.onpointerup=host.onpointercancel=()=>{if(drag){drag=null;persist()}};
  host.onkeydown=e=>{
    if(!editing||!e.target.matches(".scpin")||!e.key.startsWith("Arrow"))return;
    e.preventDefault();const p=pref.points[ordered()[Number(e.target.dataset.do.split(":")[1])].sid];
    place(e.target,p.x+(e.key==="ArrowLeft"?-2:e.key==="ArrowRight"?2:0),p.y+(e.key==="ArrowUp"?-2:e.key==="ArrowDown"?2:0));persist();
  };
  function render(){
    q(".opbar").innerHTML=button("refresh",t("Aktualisieren","Refresh"));
    const x=current();sid=x?.sid;
    function roomGrid(){
      const all=ordered();
      const rooms=roomList(panel);
      const opts=[["*",t("Alle Räume","All rooms")],...rooms.map(a=>[a.area_id,a.name]),["",t("Ohne Raum","Unassigned")]];
      if(!opts.some(([key])=>key===roomFilter))roomFilter="*";
      const shown=all.map((r,n)=>({r,n})).filter(({r})=>roomFilter==="*"||coverRoom(panel._hass,r.cover)===roomFilter);
      return bar(`<label>${t("Raum in Home Assistant","Home Assistant room")} ${select("ha-room",opts,roomFilter)}</label>`+
        button("addroom","+ "+t("Raum hinzufügen","Add room")))+
        dimText(t("Räume stammen aus Home Assistant. Die Zeitprofile bleiben unabhängig.","Rooms come from Home Assistant. Schedules are separate."))+
        (shown.length?`<div class="scgrid mode${pref.mode}">${shown.map(({r,n})=>room(r,n)).join("")}</div>`:
        dimText(t("Keine zugeordneten Rollläden. Wähle „Alle Räume“, um Geräte zuzuordnen.","No assigned shutters. Select All rooms to assign devices.")));
    }
    const rooms=()=>bar((de?["Komfort","Kompakt","Liste","Grundriss"]:["Comfort","Compact","List","Floor plan"]).map((n,i)=>button("mode:"+i,n,pref.mode===i)).join("")+button("edit",editing?t("Fertig","Done"):t("Sortieren & Bilder","Order & pictures"))+button("wall",t("Wandtablet","Wall display")))+
      (pref.mode===3?floorPlan():roomGrid());
    body.innerHTML=`<form>${[dashboard,rooms,()=>policy(x),dry,stats,maintenance,connect,backup][page]()}</form>`;
    dirty=false;
  }
  const refresh=async()=>{
    data=await api("dashboard");
    if(page===6||central)data.connect3=await api("connect_status").catch(()=>null);
    render();
  };
  const field=k=>q('[name="'+k+'"]');
  function get(k){
    const e=field(k);
    if(e.type==="time"){const [h,m]=e.value.split(":").map(Number);return h*60+m}
    return e.type==="checkbox"?e.checked:e.type==="number"?e.valueAsNumber:e.value;
  }
  function read(obj){
    const result={...obj};
    for(const k of Object.keys(result))if(field(k))result[k]=get(k);
    return result;
  }
  const ask=()=>confirm(t("Konfiguration wiederherstellen? Gespeicherte Regeln können reale Fahrten auslösen.","Restore configuration? Saved rules may trigger real movement."));
  async function restore(b){
    if(!ask())return;
    if(b?.display){
      const p=b.display;
      if(!Array.isArray(p.modules)||p.modules.length!==5||new Set(p.modules).size!==5||!p.modules.every(i=>Number.isInteger(i)&&i>=0&&i<5)||
        !Array.isArray(p.hidden)||!Array.isArray(p.order)||![1,2].includes(p.columns)||![0,1,2,3].includes(p.mode)||!Array.isArray(p.floors)||p.floors.length>12||!p.floors.every(n=>typeof n==="string")||!p.floors[p.floor]||!p.points||typeof p.points!=="object"||Object.hasOwn(p,"__proto__")||!labels[p.tab]||!Number.isInteger(p.tab))throw Error("Invalid layout");
    }
    await api("restore",b?{backup:b}:{});
    if(b?.display){Object.assign(pref,b.display);persist()}
    msg.textContent=t("Wiederhergestellt · Panel neu laden","Restored · reload panel");
  }
  host.onsubmit=e=>e.preventDefault();
  host.oninput=e=>{if(!e.target.closest(".cc-sim")&&!["room","ha-room"].includes(e.target.name))dirty=true};
  host.onchange=async e=>{
    const f=e.target;
    if(f.name==="ha-room"){roomFilter=f.value;render();return}
    if(f.name==="room"&&dirty&&!confirm(t("Ungespeicherte Eingaben verwerfen?","Discard unsaved changes?"))){f.value=sid;return}
    if(f.name==="room"){sid=f.value;pref.sid=sid;persist();render();return}
    if(!f.dataset.file||!f.files[0])return;
    const file=f.files[0];
    try{
      if(f.dataset.file==="import"){
        if(file.size>3000000)throw Error("Max 3 MB");
        await restore(JSON.parse(await file.text()));return
      }
      if(!["image/jpeg","image/png","image/webp"].includes(file.type)||file.size>15000000)throw Error("JPG, PNG, WebP · 15 MB");
      const image=await createImageBitmap(file),canvas=document.createElement("canvas");
      if(f.dataset.file==="floor"){
        const ratio=Math.min(1,1400/Math.max(image.width,image.height));
        canvas.width=Math.max(1,image.width*ratio);canvas.height=Math.max(1,image.height*ratio);
        const ctx=canvas.getContext("2d");ctx.fillStyle="#fff";ctx.fillRect(0,0,canvas.width,canvas.height);
        ctx.drawImage(image,0,0,canvas.width,canvas.height);image.close();
        localStorage.setItem(id+".floor."+pref.floor,canvas.toDataURL("image/jpeg",.85));render();return;
      }
      canvas.width=480;canvas.height=240;
      const scale=Math.max(480/image.width,240/image.height);
      canvas.getContext("2d").drawImage(image,(480-image.width*scale)/2,(240-image.height*scale)/2,image.width*scale,image.height*scale);
      image.close();
      localStorage.setItem(id+".pic."+ordered()[Number(f.dataset.file.split(":")[1])].sid,canvas.toDataURL("image/jpeg",.78));render();
    }catch(error){msg.textContent=error.message}
  };
  host.onclick=async e=>{
    const b=e.target.closest("[data-do]");
    if(!b||busy||!data)return;
    const [key,arg]=b.dataset.do.split(":"),i=Number(arg),x=current(),r=ordered()[i];
    if(dirty&&key==="refresh"&&!confirm(t("Ungespeicherte Eingaben verwerfen?","Discard unsaved changes?")))return;
    msg.textContent="";busy=true;
    try{
      if(key==="central"){
        if(!central)data.connect3=await api("connect_status");
        central=!central;render();return;
      }
      if(key==="ccsim"){
        const box=b.closest(".cc-sim"),[time,inside,outside,lux]=box.querySelectorAll("input");
        if(![time,inside,outside,lux].every(el=>el.reportValidity()))return;
        const result=await api("connect_simulate",{sid:data.connect3.bindings[i].sid,time:time.value,
          inside:inside.valueAsNumber,outside:outside.valueAsNumber,lux:lux.valueAsNumber});
        box.querySelector("output").textContent=decision(result,t);
        return;
      }
      if(key==="grant"){
        if(dirty&&!confirm(t("Ungespeicherte Eingaben verwerfen?","Discard unsaved changes?")))return;
        grantDialog(panel,data.connect3.bindings[i],api,refresh,t);
        return;
      }
      if(key==="addroom"||key==="assign"){
        editRoom(panel,key==="assign"?r.cover:null,()=>{roomFilter="*";render()});
        return;
      }
      if(key==="connect"){panel._setView("connect");return}
      if(key==="mode")pref.mode=i;
      if(key==="floor")pref.floor=i;
      if(key==="newfloor"&&pref.floors.length<12){pref.floor=pref.floors.length;pref.floors.push(t("Etage ","Floor ")+pref.floor)}
      if(key==="place"&&x)pref.points[x.sid]={floor:pref.floor,x:50,y:50};
      if(key==="unplace"&&x)delete pref.points[x.sid];
      if(key==="pin"){if(skip){skip=false;return}sid=r.sid;pref.sid=sid;if(!editing){panel._setView("analysis",sid);return}}
      if(key==="period")period=i;
      if(key==="cols")pref.columns=3-pref.columns;
      if(key==="edit")editing=!editing;
      if(key==="first")pref.modules=[i,...pref.modules.filter(k=>k!==i)];
      if(key==="hide")pref.hidden=pref.hidden.includes(i)?pref.hidden.filter(k=>k!==i):[...pref.hidden,i];
      if(key==="front")pref.order=[r.sid,...ordered().filter(k=>k!==r).map(k=>k.sid)];
      if(key==="clear")localStorage.removeItem(id+".pic."+r.sid);
      if(key==="policy"){panel._setView("automation",r.sid);return}
      if(key==="wall"){
        if(document.fullscreenElement)await document.exitFullscreen();
        else if(host.classList.contains("tablet"))host.classList.remove("tablet");
        else try{await host.requestFullscreen()}catch{host.classList.add("tablet")}
        b.textContent=document.fullscreenElement||host.classList.contains("tablet")?t("Beenden","Exit"):t("Wandtablet","Wall display");
        return;
      }
      if(key==="move"){
        const level=Number(b.dataset.do.split(":")[2]);
        if(!confirm(r.name+" · "+level+" % · "+t("Jetzt fahren und Handbetrieb aktivieren?","Move now and enter manual mode?")))return;
        await api("position",{sid:r.sid,level});await refresh();
        msg.textContent=t("Befehl gesendet","Command sent");return;
      }
      if(key==="device"){panel._setView("analysis",r.sid);return}
      if(key==="scenes"){panel._setView("scenes");return}
      if(key==="home"){pref.start=get("start");pref.tab=Number(get("startTab"))}
      if(key==="export"){
        const backup=await api("export");
        const a=document.createElement("a");a.href=URL.createObjectURL(new Blob([JSON.stringify({...backup,display:pref},null,2)],{type:"application/json"}));
        a.download="shutter-captain-4.json";a.click();setTimeout(()=>URL.revokeObjectURL(a.href),3000);return;
      }
      if(key==="restore"){await restore();return}
      if(key==="simulate"){
        if(!q("form").reportValidity())return;
        const params=read(inputs);inputs={...params,time:clock(params.time)};
        report=await api("preview",params);
      }
      if(key==="match"){
        const ids=matchesFor(r);
        if(dirty){msg.textContent=t("Bitte zuerst Änderungen speichern.","Save changes first.");return}
        if(ids.length!==1||!confirm(r.name+" ↔ "+ids[0]+"\n"+t("Jetzt verbinden? Aktive Regeln können Geräte steuern.","Pair now? Active rules can control devices.")))return;
        await api("pair",{sid:r.sid,entity:ids[0],suggested:true});
        await refresh();msg.textContent=t("Gekoppelt","Paired");return;
      }
      if(key==="pair")await api("pair",{sid,entity:get("pair")});
      if(key==="vacation"&&confirm(t("Urlaubsmodus für diese Installation ändern?","Change vacation mode for this installation?")))await api("vacation",{value:!data.vacation});
      if(key==="backup")await api("save_backup");
      if(key==="scene"){
        const name=Object.keys(data.scenes)[i];
        if(!confirm(name+t(" · Rollläden jetzt bewegen?"," · Move shutters now?")))return;
        const a=await api("run",{name});
        msg.textContent=a.result.map(z=>z.name+(z.sent?" ✓":" –")).join(" · ");
      }
      if(["save","accept","dismiss"].includes(key)){
        if(!q("form").reportValidity())return;
        const p=read(x?.policy||{}),cfg=read(data.settings);
        if(key==="accept")Object.assign(p,{at:x.suggestion.at,level:x.suggestion.level,enabled:true});
        if(key!=="save")p.ignore=x.suggestion.at+"/"+x.suggestion.level;
        if((page===2||(page===6&&cfg.connect_weather&&!data.settings.connect_weather))&&key!=="dismiss"&&!confirm(t("Speichern? Aktive Regeln können reale Rollläden bewegen.","Save? Active rules can move real shutters.")))return;
        await api("configure",{settings:cfg,sid,policy:p});
      }
      persist();
      if(["refresh","save","pair","accept","dismiss","scene","backup","vacation"].includes(key)){
        await refresh();if(!msg.textContent)msg.textContent=t("Aktualisiert","Updated");
      }else render();
    }catch(error){msg.textContent=error.message||String(error)}
    finally{busy=false}
  };
  panel._studioUpdate=registryChanged=>{
    if(registryChanged&&page===1&&host.isConnected&&data&&!busy&&!dirty&&!drag){render();return}
    if(!host.isConnected||!data||busy||dirty||editing||page>1)return;
    for(const el of host.querySelectorAll("[data-live]")){
      const x=data.rows.find(r=>r.sid===el.dataset.live);
      const st=panel._hass.states[x?.cover];
      const p=st?.attributes?.current_position;
      if(!st||["unknown","unavailable"].includes(st.state)){el.textContent="—";continue}
      if(Number.isFinite(p)){
        el.textContent=p+" %";el.closest("section").querySelector(".track div").style.width=p+"%";
      }
    }
  };
  try{await refresh()}catch(e){msg.textContent=e.message||String(e)}
}
